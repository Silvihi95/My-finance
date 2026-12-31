import {
  type Plan,
  type Purchase,
  type Goal,
  type Scenario,
  shift,
  index,
  today,
  round,
  newLoan,
  newPayment,
  id,
} from './model.ts'
import { forecast, ledger } from './finance.ts'
import { requiredRate } from './savings.ts'
import { schedule } from './loans.ts'

export function goalProgress(plan: Plan, g: Goal, rows = forecast(plan, 120)) {
  const now = today()
  const snap = ledger(plan).snapshot(now)
  const studies = plan.payments.filter(
    (p) => ['Studium', 'Studiengebühren'].includes(p.category) && p.type === 'Ausgabe',
  )
  const outstanding = (date: string) =>
    studies.filter((p) => (p.interval === 'Einmalig' ? p.date > date : !p.end || p.end > date)).length
  const reverse = g.type === 'Schuldenfrei' || g.type === 'Studienende'
  const value = (r: Omit<typeof snap, 'other'>, date: string) => {
    switch (g.type) {
      case 'Schuldenfrei':
        return r.debt
      case 'Studienende':
        return outstanding(date)
      case 'Vorsorge':
        return r.pensionCapital
      case 'Nettovermögen':
        return r.net
      case 'Notgroschen':
        return r.emergency
      case 'Verfügbares Guthaben':
        return r.available
      default:
        return r.savings
    }
  }
  const current = value(snap, now)
  const hit = (n: number) => (reverse ? n <= 0 : n >= g.target)
  const reached = hit(current) ? now : rows.find((r) => hit(value(r, r.date)))?.date
  const missing = reverse ? current : Math.max(0, round(g.target - current))
  const months = g.deadline ? index(g.deadline) - index(now) : 12
  const at = rows[Math.max(0, months)]
  const rate = reverse || !at ? 0 : requiredRate(value(at, at.date), g.target, months)
  const percent = reverse
    ? hit(current)
      ? 100
      : 0
    : Math.min(100, Math.max(0, Math.floor((current / g.target) * 100)))
  return { current, missing, reached, rate, percent, months, reverse }
}

export function purchasePlan(plan: Plan, p: Purchase, date = p.date): Scenario {
  const copy = structuredClone(plan)
  const financed = round(p.price - p.capital - p.sale - p.trade)
  const base = {
    name: p.name,
    account: p.account,
    date,
    status: 'Hypothetisch' as const,
    category: 'Anschaffung',
    interval: 'Einmalig' as const,
  }
  if (p.sale)
    copy.payments.push({
      ...newPayment(),
      ...base,
      amount: p.sale,
      type: 'Einnahme',
      category: 'Verkauf',
      fixed: false,
    })
  if (p.capital + p.sale)
    copy.payments.push({ ...newPayment(), ...base, amount: round(p.capital + p.sale), fixed: false })
  if (p.running)
    copy.payments.push({ ...newPayment(), ...base, interval: 'Monatlich', amount: p.running, fixed: true })
  if (financed > 0)
    copy.loans.push({
      ...newLoan(),
      name: p.name,
      account: p.account,
      amount: financed,
      months: p.months,
      monthly: p.monthly,
      rate: p.rate,
      date: shift(date, 1),
      start: date,
      extras: p.extra ? [{ amount: p.extra, at: p.extraAt, interval: 'Einmalig', full: false }] : [],
    })
  return { ...copy, id: id(), name: (p.name + ' · ' + date).slice(0, 100) }
}
export function purchaseCheck(plan: Plan, p: Purchase) {
  const now = today()
  const offset = Math.max(0, index(p.date) - index(now))
  const scenario = purchasePlan(plan, p)
  const loan = scenario.loans.length > plan.loans.length ? scenario.loans.at(-1) : undefined
  const rate = loan ? schedule(loan).monthly : 0
  const base = forecast(plan, Math.max(121, offset + 13))
  const simulated = forecast(scenario, offset + 13)
  const after = simulated[offset]
  const last = simulated[offset + 12]
  const enough = (m: number) =>
    base[m].available >= p.capital &&
    base[m].emergency >= p.reserve &&
    base[m + 1].free >= p.free + rate + p.running &&
    (!p.account || (base[m].freeBalances.get(p.account) ?? 0) >= p.capital)
  const first = base.slice(0, 120).findIndex((_, i) => enough(i))
  return {
    scenario,
    after,
    last,
    rate,
    base: base[offset],
    next: simulated[offset + 1],
    possible: enough(offset),
    first: first < 0 ? '' : shift(now, first),
    goalImpact: plan.goals.map((g) => ({
      g,
      before: goalProgress(plan, g, base).reached,
      after: goalProgress(scenario, g, simulated).reached,
    })),
  }
}
