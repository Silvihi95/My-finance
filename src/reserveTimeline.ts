import { ledger, monthRows, outlookPlan } from './finance.ts'
import { month, today, shift, round, type Data, type Plan } from './model.ts'
import { reserveAccounts, savingTotals } from './savings.ts'
import { line, subtotal, type Line } from './metric.ts'
import type { Month } from './details.ts'

// Keep both legs of a transfer and any pot allocation together. Only the resulting
// change in coverage counts, even when both accounts belong to the same reserve.
function reserveFlows(plan: Plan, row: Month, opening: number) {
  const balances = new Map(row.openingBalances)
  const pots = new Map(row.openingPots)
  const changes: Line[] = []
  let previous = opening
  const events = new Map<string, { cash: typeof row.movements; pots: typeof row.potMovements }>()
  function event(entry: Line) {
    const key = [entry.date, entry.id, entry.booked].join('|')
    if (!events.has(key)) events.set(key, { cash: [], pots: [] })
    return events.get(key)!
  }
  for (const entry of row.movements) event(entry).cash.push(entry)
  for (const entry of row.potMovements) event(entry).pots.push(entry)
  function record(entry: Line) {
    const covered = savingTotals(plan, balances, pots).emergency
    const amount = round(covered - previous)
    if (amount) changes.push({ ...entry, amount })
    previous = covered
  }
  record(line('Neue Konten und Reservierungen', 0, { date: month(row.date) + '-01' }))
  for (const { cash, pots: entries } of events.values()) {
    for (const e of cash) balances.set(e.account, round((balances.get(e.account) ?? 0) + e.amount))
    for (const e of entries) pots.set(e.pot, round((pots.get(e.pot) ?? 0) + e.amount))
    const entry = cash[0] ?? entries[0]
    record({ ...entry, note: 'Änderung der Deckung' })
  }
  const adjustment = round(row.emergency - previous)
  if (adjustment) changes.push(line('Anpassung der Reservierung', adjustment, { date: row.date }))
  const deposits = changes.filter((e) => e.amount > 0)
  const withdrawals = changes.filter((e) => e.amount < 0)
  return { deposits, withdrawals, incoming: subtotal(deposits), outgoing: -subtotal(withdrawals) }
}

export function reserveTimeline(data: Data, count: number) {
  const now = today()
  const plan = outlookPlan(data.plan, data.outlook)
  const actual = { ...ledger(data.plan).snapshot(now), date: now, estimated: false }
  const months = Array.from({ length: count }, (_, i) => month(shift(now, i)))
  const rows = monthRows(plan, months)
  const first = rows[0]
  const opening = {
    ...actual,
    ...savingTotals(plan, first.openingBalances, first.openingPots),
    balances: first.openingBalances,
    pots: first.openingPots,
    movements: [],
    potMovements: [],
    date: month(now) + '-01',
  }
  const start = opening.emergency
  const accounts = new Set(plan.pots.filter((p) => p.emergency).flatMap(reserveAccounts))
  const periods = rows.map((row, i) => {
    const opening = i ? rows[i - 1].emergency : start
    const credits = row.movements.filter(
      (e) => e.amount > 0 && accounts.has(e.account) && !accounts.has(e.other ?? ''),
    )
    return { row, opening, credits, ...reserveFlows(plan, row, opening) }
  })
  const necessities = [
    'Miete',
    'Strom und Internet',
    'Lebensmittel',
    'Haushalt',
    'Versicherungen',
    'Kfz-Versicherung',
    'Haustiere',
  ]
  const expenses = [
    ...first.lines.fixed.filter((e) => !e.loan),
    ...first.lines.credit,
    ...first.lines.variable.filter((e) => !e.loan && necessities.includes(e.category ?? '')),
  ]
  const costs = subtotal(expenses)
  const reach = costs ? round(actual.emergency / costs) : undefined
  const target = actual.emergencyTarget
  const progress = target ? Math.min(100, round((100 * (target - actual.emergencyGap)) / target)) : 0
  const firstGap = rows.findIndex((r) => r.emergencyGap > 0)
  const recovery = firstGap < 0 ? undefined : rows.slice(firstGap + 1).find((r) => !r.emergencyGap)
  const completion = actual.emergencyGap ? rows.find((r) => !r.emergencyGap) : actual
  return {
    plan,
    actual,
    opening,
    rows,
    periods,
    target,
    progress,
    expenses,
    costs,
    reach,
    completion,
    firstGap,
    recovery,
  }
}
