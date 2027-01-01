import { savingTotals, potRate, openingDate } from './savings.ts'
import { allocation, fundingAccount, fundingSummary, purchaseLoan } from './funding.ts'
export { share } from './model.ts'
import { benefits, advanceRetirement, contribution } from './retirement.ts'
export { contribution } from './retirement.ts'
import {
  today,
  share,
  type Plan,
  type Data,
  planningDay,
  type Loan,
  netSale,
  saleBooked,
  type Payment,
  type Car,
  type Scenario,
  type Pot,
  month,
  shift,
  paymentInterval,
  index,
  round,
  sum,
  endOf,
  newAsset,
  newPayment,
  id,
} from './model.ts'
import { schedule, carLoan, carCosts, loanStart, remaining } from './loans.ts'
import { consumption, converted, spendingName } from './spending.ts'
import { line, subtotal, type Line } from './metric.ts'

export type AccountMovement = {
  status?: string
  category?: string
  loan?: boolean
  assumption?: boolean
  account: string
  id: string
  name: string
  date: string
  booked: boolean
  amount: number
  group:
    | 'Einnahmen'
    | 'Ausgaben'
    | 'Eingehende Umbuchungen'
    | 'Ausgehende Umbuchungen und Sparraten'
    | 'Einmalige Anschaffungen'
    | 'Kontostandsabgleich'
  other?: string
}
type Journal = { movements: AccountMovement[]; warnings: string[]; potMovements: (Line & { pot: string })[] }

export function occurrence(p: Payment, m: string) {
  const delta = index(m) - index(p.date)
  const step = paymentInterval(p)
  if (delta < 0 || (delta > 0 && (!step || delta % step))) return ''
  const date = shift(p.date, delta)
  return (p.end && !p.contract?.renew && date > p.end) || p.skipped.includes(date) ? '' : date
}

export function isSalary(p: { type: string; category: string; name: string }) {
  return (
    p.type === 'Einnahme' &&
    (p.category === 'Gehalt' || (p.category === 'Sonstiges' && /^Gehalt(?:\s|$)/i.test(p.name.trim())))
  )
}

export function salarySeries(payments: Payment[], single: Payment) {
  if (
    !isSalary(single) ||
    single.interval !== 'Einmalig' ||
    single.original ||
    single.additionalSalary ||
    !single.account
  )
    return []
  const normalize = (name: string) => name.trim().toLocaleLowerCase('de-DE')
  return payments.filter(
    (p) =>
      isSalary(p) &&
      p.interval !== 'Einmalig' &&
      p.account === single.account &&
      normalize(p.name) === normalize(single.name) &&
      occurrence(p, month(single.date)),
  )
}

// Resolve exceptions in memory, preserving the original records and explicit skips.
export function effectivePayments(payments: Payment[]) {
  const skipped = new Map<string, Set<string>>()
  const alreadyBooked = new Set<string>()
  for (const single of payments) {
    if (single.interval !== 'Einmalig') continue
    const candidates = single.original
      ? payments.filter((p) => p.id === single.original && p.interval !== 'Einmalig')
      : salarySeries(payments, single)
    if (candidates.length !== 1) continue
    const series = candidates[0]
    const date = single.originalDate || shift(series.date, index(single.date) - index(series.date))
    // Older moved exceptions already have their original date in the series' skipped list.
    if (single.original && !single.originalDate && series.skipped.length && !series.skipped.includes(date))
      continue
    // An open, unlinked entry must not displace a payment already booked on the series.
    if (!single.original && isBooked(series, date) && !isBooked(single, single.date)) {
      alreadyBooked.add(single.id)
      continue
    }
    const dates = skipped.get(series.id) ?? new Set(series.skipped)
    dates.add(date)
    skipped.set(series.id, dates)
  }
  return payments
    .filter((p) => !alreadyBooked.has(p.id))
    .map((p) => (skipped.has(p.id) ? { ...p, skipped: [...skipped.get(p.id)!] } : p))
}

export function business(plan: Plan, period: string, project = false) {
  const jobs = plan.jobs.filter((j) => j.date.startsWith(period))
  const income = sum(
    jobs.filter((j) => (project || (!j.open && j.date <= today())) && j.type === 'Einnahme'),
    (j) => j.amount,
  )
  const expense = sum(
    jobs.filter((j) => (project || (!j.open && j.date <= today())) && j.type === 'Betriebsausgabe'),
    (j) => j.amount,
  )
  const profit = round(income - expense)
  return {
    income,
    expense,
    profit,
    tax: round((Math.max(0, profit) * plan.tax) / 100),
    open: sum(
      jobs.filter((j) => j.open || j.date > today()),
      (j) => (j.type === 'Einnahme' ? j.amount : -j.amount),
    ),
  }
}
export function targetDate(p: Pot) {
  if (p.amount >= p.target) return today()
  if (p.automatic) return p.deadline && p.deadline >= today() ? p.deadline : ''
  let needs = round(p.target - p.amount)
  const now = today()
  const future = p.changes
    .filter((c) => month(c.date) > month(now))
    .sort((a, b) => a.date.localeCompare(b.date))
  let offset = 1
  let payment = contribution(p, month(now))
  for (const change of future) {
    const months = index(change.date) - index(now) - offset
    if (payment && needs <= months * payment) return shift(now, offset + Math.ceil(needs / payment) - 1)
    needs = round(needs - months * payment)
    offset += months
    payment = change.monthly
  }
  return payment ? shift(now, offset + Math.ceil(needs / payment) - 1) : ''
}

export function isBooked(p: Payment, date: string) {
  return p.status === 'Bestätigt' && (p.booked || date <= p.bookedUntil) && date <= today()
}
export function paymentAmount(p: Payment, m: string) {
  const amount = contribution({ changes: p.changes, monthly: p.amount }, m)
  return share({ ...p, amount })
}
export function splitAmount(amount: number, list: { account: string; percent: number }[]) {
  const result = new Map<string, number>()
  let prefix = 0,
    previous = 0
  for (const part of list) {
    prefix += part.percent
    const through = round((amount * prefix) / 100)
    result.set(part.account, round(through - previous))
    previous = through
  }
  return result
}
const allocated = (p: Pick<Payment, 'amount' | 'percent'>) => round((p.amount * p.percent) / 100)
export function loanPlan(plan: Plan, l: Loan) {
  const assigned = plan.payments.filter(
    (p) => p.type === 'Einnahme' && p.allocation === 'Sondertilgung' && p.destination === l.id,
  )
  const extras = assigned.flatMap((p) => {
    const result = []
    for (let at = 1; at <= l.months; at++) {
      const m = month(shift(l.date, at - 1))
      if (!occurrence(p, m)) continue
      const amount = allocated({ ...p, amount: paymentAmount(p, m) })
      result.push({ at, amount, interval: 'Einmalig' as const, full: false })
    }
    return result
  })
  return schedule({ ...l, extras: [...l.extras, ...extras] })
}
export function bookInstallments(
  plan: Plan,
  book: ReturnType<typeof ledger>,
  id: string,
  date: string,
): Plan {
  const result = book.loans.find((x) => x.loan.id === id)
  const purchase = plan.payments.find((p) => p.id === id)
  if (!result || date > today() || (purchase && !isBooked(purchase, purchase.date))) return plan
  const paid = result.rows.filter((r) => r.date <= date).map((r) => r.date)
  const payments = plan.payments.map((p) =>
    p.id !== id
      ? p
      : { ...p, funding: p.funding.map((part) => (part.type === 'Kredit' ? { ...part, paid } : part)) },
  )
  const loans = plan.loans.map((l) =>
    l.id !== id ? l : { ...l, paid, bookedUntil: '', booked: l.payout || l.booked },
  )
  return { ...plan, payments, loans }
}
export function ledger(plan: Plan) {
  const effective = effectivePayments(plan.payments)
  const purchaseLoans = effective.flatMap((p) => {
    if (!p.funding.length) return []
    const loan = purchaseLoan(p)
    return loan ? [loan] : []
  })
  const loans = [...plan.loans, ...purchaseLoans].map((l) => ({
    loan: l,
    ...loanPlan({ ...plan, payments: effective }, l),
  }))
  const template = newPayment()
  const redirected = loans
    .flatMap((l) =>
      (l.loan.redirect || []).map((part) => ({
        ...newPayment(),
        id: l.loan.id,
        name: l.loan.name + ' · Sparrate',
        type: 'Rücklage' as const,
        category: 'Sparrate',
        amount: round((l.monthly * part.percent) / 100),
        date: shift(l.last, 1),
        account: l.loan.account,
        destination: part.account,
        fixed: false,
      })),
    )
    .filter((p) => p.amount > 0)
  const payments = [...effective, ...redirected].map((p) =>
    p.variableCategory ? { ...p, category: spendingName(plan.spending, p) } : p,
  )
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben')
  const current = today()
  const reconciled = new Map<string, string>()
  for (const p of plan.payments) {
    if (p.type === 'Abgleich' && isBooked(p, p.date) && p.date > (reconciled.get(p.account) || ''))
      reconciled.set(p.account, p.date)
  }
  const hasHistory = (date: string) =>
    plan.assets.some((a) => a.date <= date) || plan.retirement.some((p) => p.amount > 0 && date >= current)
  const isPaid = (l: Loan, date: string) =>
    date <= current && (date <= l.bookedUntil || l.paid.includes(date))
  const canPostSale = (account: string, date: string) =>
    date > (reconciled.get(account) || '') && accounts.some((a) => a.id === account && a.date <= date)
  const events = (m: string, project = false) => {
    const items: (Omit<Payment, 'type'> & {
      type: Payment['type'] | 'Betriebsausgabe'
      flow: number
      source: 'payment' | 'loan' | 'payout' | 'job' | 'sale' | 'retirement'
      special?: number
    })[] = []
    for (const p of payments) {
      const date = occurrence(p, m)
      if (!date) continue
      const booked = isBooked(p, date)
      if (!booked && converted(plan.spending, p, m)) continue
      const amount = paymentAmount(p, m)
      const flow =
        p.type === 'Wertpapierkauf'
          ? -p.fee
          : p.type === 'Abgleich' && p.correction
            ? round(p.correction.after - p.correction.before)
            : p.type === 'Einnahme'
              ? amount
              : p.type === 'Ausgabe'
                ? -amount
                : 0
      items.push({
        ...p,
        date,
        amount,
        flow,
        booked,
        fixed: p.type === 'Ausgabe' && p.fixed,
        source: 'payment',
      })
    }
    for (const j of plan.jobs) {
      if (!j.date.startsWith(m)) continue
      items.push({
        ...template,
        ...j,
        account: j.account,
        category: 'Nebengewerbe',
        interval: 'Einmalig',
        fixed: false,
        status: j.open ? 'Erwartet' : 'Bestätigt',
        booked: !j.open && j.date <= current,
        flow: j.type === 'Einnahme' ? j.amount : -j.amount,
        source: 'job',
      })
    }
    for (const { loan, rows } of loans) {
      const row = rows.find((r) => r.date.startsWith(m))
      if (row)
        items.push({
          ...template,
          id: loan.id,
          name: loan.name,
          account: loan.account,
          category: row.balance ? 'Kreditrate' : 'Letzte Kreditrate',
          date: row.date,
          flow: -row.total,
          amount: row.total,
          booked: isPaid(loan, row.date),
          source: 'loan',
          special: round(row.special + row.final),
        })
      const date = loanStart(loan)
      if (loan.payout && date.startsWith(m)) {
        const amount = round(loan.amount - loan.down)
        items.push({
          ...template,
          id: loan.id,
          name: loan.name,
          date,
          amount,
          flow: amount,
          account: loan.account,
          booked: date <= current && (loan.booked || date <= loan.bookedUntil),
          category: purchaseLoans.includes(loan) ? 'Kreditfinanzierung' : 'Kreditauszahlung',
          fixed: false,
          type: 'Einnahme',
          source: 'payout',
        })
      }
    }
    for (const a of plan.assets)
      if (a.type !== 'Guthaben' && a.end && a.end.startsWith(m)) {
        items.push({
          ...template,
          id: a.id,
          name: a.name,
          category: 'Verkauf',
          date: a.end,
          amount: netSale(a),
          flow: netSale(a),
          account: a.account,
          booked: saleBooked(a),
          status: saleBooked(a) ? 'Bestätigt' : 'Geschätzt',
          type: 'Einnahme',
          fixed: false,
          source: 'sale',
        })
      }
    if (project && m >= month(current)) {
      for (const { p, own, pension, payout, date } of benefits(plan, m)) {
        const base = {
          ...template,
          id: p.id,
          name: p.name,
          date,
          account: p.account,
          source: 'retirement' as const,
          status: 'Erwartet' as const,
        }
        if (own) items.push({ ...base, amount: own, flow: -own, category: 'Vorsorgebeitrag' })
        if (pension)
          items.push({
            ...base,
            type: 'Einnahme',
            amount: pension,
            flow: pension,
            category: 'Rente',
            fixed: false,
          })
        if (payout)
          items.push({
            ...base,
            type: 'Einnahme',
            amount: payout,
            flow: payout,
            category: 'Kapitalauszahlung',
            fixed: false,
          })
      }
    }
    // A reconciled bank balance closes the day, including entries assigned later.
    return items
      .filter((e) => project || e.booked)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || Number(a.type === 'Abgleich') - Number(b.type === 'Abgleich'),
      )
  }
  const plannedPots = (m: string) => {
    // An explicit contribution replaces the automatic one only in its own month.
    const explicit = new Set(
      payments.filter((p) => p.type === 'Rücklage' && p.pot && occurrence(p, m)).map((p) => p.pot),
    )
    return plan.pots.filter((p) => !explicit.has(p.id))
  }
  const carryHistory = new Map<string, number>()
  function carryAt(m: string) {
    if (!plan.spending.rules.some((r) => r.rollover && r.month < m)) return 0
    const first = plan.spending.rules
      .filter((r) => r.rollover)
      .map((r) => r.month)
      .sort()[0]
    let carry = 0
    for (let period = first; period < m; period = month(shift(period, 1))) {
      if (!carryHistory.has(period)) {
        const previous = budget(
          period,
          period >= month(current) && !plan.closed.includes(period),
          undefined,
          carry,
        )
        carryHistory.set(period, previous.consumption.next)
      }
      carry = carryHistory.get(period)!
    }
    return carry
  }
  const budget = (m: string, project = false, openingPots?: Map<string, number>, carry = carryAt(m)) => {
    const flows = events(m, project).filter((e) => e.type !== 'Abgleich')
    const list = flows.filter((e) => e.source !== 'payout')
    const recurring = payments.filter(
      (p) =>
        p.interval !== 'Einmalig' &&
        !p.variableCategory &&
        !converted(plan.spending, p, m) &&
        p.date <= endOf(m) &&
        (!p.end || p.contract?.renew || p.end >= m + '-01') &&
        (project || p.status === 'Bestätigt') &&
        !p.skipped.some((d) => d.startsWith(m)),
    )
    const normal = recurring.map((p) => {
      const date = occurrence(p, m)
      return {
        ...p,
        date: date || endOf(m),
        booked: Boolean(date && isBooked(p, date)),
        series: !date,
        monthlyShare: paymentInterval(p) > 1 ? paymentAmount(p, m) : undefined,
        amount: round(paymentAmount(p, m) / paymentInterval(p)),
      }
    })
    const single = list
      .filter((e) => e.source !== 'payment' || e.interval === 'Einmalig' || e.variableCategory)
      .map((e) =>
        e.planned === undefined ||
        e.variableCategory ||
        e.funding.length ||
        e.type === 'Rücklage' ||
        isSalary(e)
          ? e
          : { ...e, amount: e.planned, flow: Math.sign(e.flow) * e.planned },
      )
    const plannedList = [...normal, ...single]
    function entryLine(e: (typeof plannedList)[number], amount: number): Line {
      return {
        id: e.id,
        name: e.name,
        amount,
        date: e.date,
        account: e.account,
        category: e.category,
        booked: e.booked,
        status: e.status,
        loan: 'source' in e && e.source === 'loan',
        ...('series' in e && e.series ? { series: true, booked: undefined, note: 'Monatsanteil' } : {}),
        ...('monthlyShare' in e && e.monthlyShare !== undefined
          ? { gross: e.monthlyShare, note: 'Monatsanteil' }
          : {}),
        ...(e.funding.length && e.amount !== amount ? { gross: e.amount } : {}),
      }
    }
    const savingByAccount = new Map<string, number>()
    const savingLines: Line[] = []
    function record(key: string, item: Line) {
      const value = item.amount
      if (!value) return
      savingLines.push({
        ...item,
        destination: key,
        note: key
          ? 'Ziel · ' + (plan.assets.find((a) => a.id === key)?.name ?? 'Ohne Konto')
          : 'Zuordnung prüfen',
      })
      if (key && value) savingByAccount.set(key, round((savingByAccount.get(key) || 0) + value))
    }
    const potAccount = (id: string) => plan.pots.find((p) => p.id === id)?.account || ''
    const saveAccount = (id: string) =>
      accounts.some((a) => a.id === id && ['Freie Ersparnisse', 'Zweckgebunden'].includes(a.purpose))
    function contributions(entry: (typeof plannedList)[number]) {
      const result: [string, number][] = []
      if (entry.type === 'Rücklage') {
        const destination = entry.destination || potAccount(entry.pot)
        result.push([entry.account ? destination : '', entry.amount])
      }
      if (entry.type === 'Wertpapierkauf') result.push([entry.destination, entry.amount])
      if (entry.type === 'Einnahme') {
        for (const [key, value] of splitAmount(entry.amount, entry.shares))
          if (saveAccount(key)) result.push([key, value])
        if (entry.allocation === 'Konto' && saveAccount(entry.destination))
          result.push([entry.destination, allocated(entry)])
        if (entry.allocation === 'Spartopf') result.push([potAccount(entry.destination), allocated(entry)])
      }
      return result
    }
    for (const entry of plannedList)
      for (const [key, value] of contributions(entry)) record(key, entryLine(entry, value))
    for (const p of plannedPots(m)) {
      record(
        p.account,
        line(p.name, potRate(p, m), {
          id: p.id,
          date: endOf(m),
          account: p.sourceAccount,
          category: 'Spartopf',
        }),
      )
    }
    const categories = new Map<string, number>()
    const categoryLines: Line[] = []
    for (const entry of plannedList) {
      if (entry.type === 'Ausgabe' || entry.type === 'Betriebsausgabe') {
        categories.set(entry.category, round((categories.get(entry.category) ?? 0) + entry.amount))
        categoryLines.push(entryLine(entry, entry.amount))
      }
    }
    const charge = (e: (typeof list)[number]) => (e.funding.length ? allocation(e).budget : -e.flow)
    const purchases = sum(
      plannedList.filter((e) => e.type === 'Ausgabe' && e.category === 'Anschaffung' && !e.variableCategory),
      (e) => (e.funding.length ? allocation(e).budget : e.amount),
    )
    const incomeLines = [
      ...normal.filter((e) => e.type === 'Einnahme').map((e) => entryLine(e, e.amount)),
      ...single.filter((e) => e.flow > 0).map((e) => entryLine(e, e.flow)),
    ]
    const creditLines = list
      .filter((e) => e.source === 'loan')
      .map((e) => ({ ...entryLine(e, e.amount), asOf: endOf(m) }))
    const costs = (fixed: boolean) => [
      ...normal.filter((e) => e.type === 'Ausgabe' && e.fixed === fixed).map((e) => entryLine(e, e.amount)),
      ...single
        .filter((e) => e.flow < 0 && e.fixed === fixed && !e.variableCategory)
        .map((e) => entryLine(e, charge(e))),
    ]
    const fixedLines = costs(true)
    const otherLines = costs(false)
    const income = subtotal(incomeLines)
    const credit = subtotal(creditLines)
    const fixed = subtotal(fixedLines)
    const potSavings = sum(plannedPots(m), (p) => potRate(p, m))
    const tax = business(plan, m, project).tax
    if (tax)
      savingLines.push(
        line('Steuerrücklage', tax, {
          date: endOf(m),
          category: 'Nebengewerbe',
          note: plan.tax + ' % vom Gewinn',
        }),
      )
    const saving = subtotal(savingLines)
    const bonuses = list
      .filter(
        (e) =>
          e.flow > 0 &&
          e.category !== 'Rente' &&
          (!isSalary(e) || e.additionalSalary) &&
          (e.interval !== 'Monatlich' ||
            e.source === 'job' ||
            [
              'Bonuszahlung',
              'Weihnachtsgeld',
              'Urlaubsgeld',
              'Steuerrückerstattung',
              'Zusätzliches Gehalt',
            ].includes(e.category)),
      )
      .map((e) => entryLine(e, e.flow))
    const bonus = subtotal(bonuses)
    const specialLines = list.filter((e) => e.special).map((e) => entryLine(e, e.special!))
    const special = subtotal(specialLines)
    const actualList = list.filter((e) => e.booked)
    const bookedFlows = flows.filter((e) => e.booked)
    const inflow = sum(
      bookedFlows.filter((e) => e.flow > 0),
      (e) => e.flow,
    )
    const outflow = sum(
      bookedFlows.filter((e) => e.flow < 0),
      (e) => -e.flow,
    )
    const actualIncome = sum(
      actualList.filter((e) => e.flow > 0),
      (e) => e.flow,
    )
    const actualFixed = sum(
      actualList.filter((e) => e.flow < 0 && e.fixed),
      charge,
    )
    const actualOther = sum(
      actualList.filter((e) => e.flow < 0 && !e.fixed && !e.variableCategory),
      charge,
    )
    const paidSavings = actualList
      .flatMap((entry) =>
        contributions(entry).map(([destination, value]) => ({
          ...entryLine(entry, value),
          destination,
          note: plan.assets.find((a) => a.id === destination)?.name,
        })),
      )
      .filter((e) => e.amount)
    const actualSaving = subtotal(paidSavings)
    const coverage = new Map(plan.pots.map((p) => [p.id, openingPots?.get(p.id) ?? p.amount]))
    // The current forecast starts from the booked balance. Restore this month's withdrawals
    // before distributing the available reserve across all planned payments.
    if (openingPots) {
      for (const e of actualList) {
        if (e.type !== 'Ausgabe') continue
        for (const part of e.funding)
          if (part.type === 'Rücklagen')
            coverage.set(part.pot, round((coverage.get(part.pot) ?? 0) + (part.amount ?? e.amount)))
        if (e.pot) {
          const pot = plan.pots.find((p) => p.id === e.pot)
          if (pot) coverage.set(e.pot, Math.min(pot.amount, (coverage.get(e.pot) ?? 0) + e.amount))
        }
      }
    }
    for (const p of plannedPots(m)) {
      if (p.automatic) coverage.set(p.id, Math.min(p.target, (coverage.get(p.id) ?? 0) + potRate(p, m)))
    }
    function coveredExpenses(entries: typeof plannedList, available: Map<string, number>, planned: boolean) {
      const lines: Line[] = []
      const byEntry = new Map<string, number>()
      // Explicit funding is already excluded from the budget. It cannot cover another expense.
      for (const entry of entries)
        for (const part of entry.funding)
          if (part.type === 'Rücklagen')
            available.set(
              part.pot,
              Math.max(0, round((available.get(part.pot) ?? 0) - (part.amount ?? entry.amount))),
            )
      for (const entry of entries) {
        if (entry.type !== 'Ausgabe' || !entry.pot) continue
        const pot = plan.pots.find((p) => p.id === entry.pot)
        if (!pot) continue
        const balance = available.get(pot.id) ?? 0
        const covered =
          planned && pot.automatic && entry.interval !== 'Einmalig'
            ? Math.min(entry.amount, pot.target / paymentInterval(entry))
            : Math.min(entry.amount, balance)
        if (entry.variableCategory) byEntry.set(entry.id, covered)
        else if (covered) lines.push({ ...entryLine(entry, covered), note: pot.name })
        available.set(pot.id, Math.max(0, round(balance - covered)))
      }
      return { total: subtotal(lines), byEntry, lines }
    }
    const plannedCoverage = coveredExpenses(plannedList, coverage, true)
    const paidCoverage = coveredExpenses(actualList, new Map(plan.pots.map((p) => [p.id, p.amount])), false)
    const funded = plannedCoverage.total
    const paidFunded = paidCoverage.total
    const spending = consumption(plan.spending, m, list, plannedCoverage.byEntry, carry)
    const actualSpending = consumption(plan.spending, m, actualList, paidCoverage.byEntry, carry)
    const actualVariable = round(actualOther + actualSpending.actual)
    const provision = project && !spending.rule?.rollover ? spending.provision : 0
    const leisureLines = spending.categories.flatMap((c) =>
      c.bookings.map((b) => {
        const e = list.find((e) => e.id === b.id)!
        const item = entryLine(e, b.charge)
        return b.charge === b.amount ? item : { ...item, note: 'Anteil am Monatsbudget', gross: b.amount }
      }),
    )
    if (provision)
      leisureLines.push(
        line('Offenes Freizeitbudget', provision, {
          date: endOf(m),
          account: spending.rule?.account,
          category: 'Freizeit & Konsum',
          note: 'Planwert',
        }),
      )
    const variable = round(subtotal(otherLines) + subtotal(leisureLines))
    if (provision) categoryLines.push({ ...leisureLines.at(-1)!, category: 'Offenes Freizeitbudget' })
    if (provision)
      categories.set(
        'Offenes Freizeitbudget',
        round((categories.get('Offenes Freizeitbudget') ?? 0) + provision),
      )
    const actualFree = round(actualIncome - actualFixed - actualVariable - actualSaving + paidFunded)
    const withdrawals = sum(
      list.filter((e) => e.type === 'Entnahme'),
      (e) => e.amount,
    )
    const lines = {
      categories: categoryLines,
      bonus: bonuses,
      special: specialLines,
      purchases: single
        .filter((e) => e.type === 'Ausgabe' && e.category === 'Anschaffung' && !e.variableCategory)
        .map((e) => entryLine(e, charge(e))),
      income: incomeLines,
      fixed: fixedLines,
      credit: creditLines,
      variable: otherLines,
      leisure: leisureLines,
      saving: savingLines,
      funded: plannedCoverage.lines,
      paidSaving: paidSavings,
      paidFunded: paidCoverage.lines,
      paidIncome: actualList.filter((e) => e.flow > 0).map((e) => entryLine(e, e.flow)),
      paidFixed: actualList.filter((e) => e.flow < 0 && e.fixed).map((e) => entryLine(e, charge(e))),
      paidLeisure: actualList
        .filter((e) => e.variableCategory)
        .map((e) => entryLine(e, charge(e) - (paidCoverage.byEntry.get(e.id) ?? 0))),
      paidOther: actualList
        .filter((e) => !e.variableCategory && e.flow < 0 && !e.fixed)
        .map((e) => entryLine(e, charge(e))),
      paidWealth: actualList
        .filter((e) => e.funding.length)
        .map((e) => entryLine(e, allocation(e).wealth))
        .filter((e) => e.amount),
      paidFinanced: actualList
        .filter((e) => e.funding.length)
        .map((e) => entryLine(e, allocation(e).credit?.amount ?? 0))
        .filter((e) => e.amount),

      incoming: bookedFlows.filter((e) => e.flow > 0).map((e) => entryLine(e, e.flow)),
      outgoing: bookedFlows.filter((e) => e.flow < 0).map((e) => entryLine(e, -e.flow)),
      wealth: single
        .filter((e) => e.funding.length)
        .map((e) => entryLine(e, allocation(e).wealth))
        .filter((e) => e.amount),
      financed: single
        .filter((e) => e.funding.length)
        .map((e) => entryLine(e, allocation(e).credit?.amount ?? 0))
        .filter((e) => e.amount),
    }
    const paid = {
      ...fundingSummary(actualList),
      inflow,
      outflow,
      income: actualIncome,
      fixed: actualFixed,
      variable: actualVariable,
      consumption: actualSpending,
      saving: actualSaving,
      credit: sum(
        actualList.filter((e) => e.source === 'loan'),
        (e) => e.amount,
      ),
      free: actualFree,
    }
    return {
      lines,
      income,
      savingByAccount,
      categories,
      purchases,
      ...fundingSummary(single),
      paid,
      potSavings,
      withdrawals,
      funded: round(funded),
      paidFunded: round(paidFunded),
      potential: Math.max(0, round(income - fixed - variable - saving + funded)),
      fixed,
      variable,
      consumption: spending,
      leisure: round(spending.actual + spending.planned + provision),
      saving,
      credit,
      bonus,
      special,
      free: round(income - fixed - variable - saving + funded),
      actual: round(inflow - outflow),
    }
  }
  const debt = (date: string, project = false, loanId?: string) =>
    sum(loans, ({ loan, rows }) => {
      if (loanId && loan.id !== loanId) return 0
      if (
        date < loanStart(loan) ||
        (!project && loan.payout && !loan.booked && loanStart(loan) > loan.bookedUntil)
      )
        return 0
      if (project) return remaining(loan, rows, date)
      return (
        rows.findLast((r) => r.date <= date && isPaid(loan, r.date))?.balance ??
        round(loan.amount - loan.down)
      )
    })
  const investments = (date: string, project = false) =>
    sum(
      plan.assets.filter(
        (a) =>
          a.type !== 'Guthaben' && a.date <= date && (!a.end || a.end > date || (!project && !saleBooked(a))),
      ),
      (a) =>
        a.amount *
        (project
          ? (1 + a.growth / 100) ** (Math.max(0, index(date) - Math.max(index(current), index(a.date))) / 12)
          : 1),
    )
  const apply = (
    balances: Map<string, number>,
    pots: Map<string, number>,
    holdings: Map<string, number>,
    e: ReturnType<typeof events>[number],
    journal?: Journal,
  ) => {
    const active = (key: string) =>
      balances.has(key) && accounts.some((a) => a.id === key && a.date <= e.date)
    if (e.source === 'payout' && purchaseLoans.some((l) => l.id === e.id)) return
    const warn = () => journal?.warnings.push(e.name + ' · Kontozuordnung oder Stichtag prüfen')
    const add = (account: string, amount: number, group: AccountMovement['group'], other?: string) => {
      if (!amount) return
      if (!e.booked && e.date <= (reconciled.get(account) || '')) {
        journal?.warnings.push(
          e.name + ' · Offener Termin bis zum Kontostandsabgleich. Bitte Buchungsstatus prüfen.',
        )
        return
      }
      balances.set(account, round(balances.get(account)! + amount))
      journal?.movements.push({
        account,
        amount,
        group,
        other,
        name: e.name,
        category: e.category,
        status: e.source === 'sale' ? e.status : undefined,
        loan: e.source === 'loan',
        id: e.id,
        date: e.date,
        booked: e.booked,
      })
    }
    const changePot = (pot: string, delta: number) => {
      const before = pots.get(pot) ?? 0
      const after = Math.max(0, round(before + delta))
      pots.set(pot, after)
      if (after !== before)
        journal?.potMovements.push({
          pot,
          id: e.id,
          name: e.name,
          amount: round(after - before),
          date: e.date,
          category: e.category,
          booked: e.booked,
          account: plan.pots.find((p) => p.id === pot)?.account,
        })
    }
    if (e.funding.length) {
      const { parts, budget } = allocation(e)
      if (budget && !active(e.account)) return warn()
      if (
        parts.some(
          (part) =>
            part.type !== 'Kredit' &&
            !active(fundingAccount(plan, part) || '') &&
            !(
              part.type === 'Rücklagen' &&
              plan.pots.find((p) => p.id === part.pot)?.additionalAccounts?.some(active)
            ),
        )
      )
        return warn()
      if (budget) add(e.account, -budget, 'Einmalige Anschaffungen')
      for (const part of parts) {
        if (part.type === 'Kredit') continue
        const key = fundingAccount(plan, part)
        if (!key) continue
        if (
          part.type === 'Rücklagen' &&
          plan.pots.find((p) => p.id === part.pot)?.additionalAccounts?.length
        ) {
          const coverage = savingTotals(plan, balances, pots).emergencyCoverage.get(part.pot)
          let rest = part.amount
          for (const [id, value] of coverage ?? []) {
            const used = Math.min(rest, value)
            if (used) add(id, -used, 'Einmalige Anschaffungen')
            rest = round(rest - used)
          }
          if (rest) {
            journal?.warnings.push(e.name + ' · Notgroschen reicht für die Entnahme nicht aus.')
            if (active(key)) add(key, -rest, 'Einmalige Anschaffungen')
          }
          changePot(part.pot, -part.amount)
          continue
        }
        add(key, -part.amount, 'Einmalige Anschaffungen')
        if (part.type === 'Rücklagen') changePot(part.pot, -part.amount)
      }
      return
    }
    const account = e.account
    if (!active(account)) return warn()
    if (e.type === 'Abgleich' && e.correction) {
      add(account, round(e.correction.after - balances.get(account)!), 'Kontostandsabgleich')
      return
    }
    const pot = plan.pots.find((p) => p.id === (e.pot || (e.allocation === 'Spartopf' ? e.destination : '')))
    const destination = e.destination || (e.type === 'Rücklage' ? pot?.account : '') || ''
    if (['Umbuchung', 'Rücklage', 'Entnahme'].includes(e.type) && !active(destination)) return warn()
    if (
      pot &&
      ['Rücklage', 'Entnahme'].includes(e.type) &&
      (!active(pot.account) || pot.account !== (e.type === 'Rücklage' ? destination : account))
    )
      return warn()
    const assigned = e.allocation === 'Spartopf' ? allocated(e) : e.type === 'Rücklage' ? e.amount : 0
    const release = e.type === 'Entnahme' || e.type === 'Ausgabe' ? e.amount : 0
    if (pot && active(pot.account) && (assigned || release)) changePot(pot.id, assigned - release)
    if (e.type === 'Wertpapierkauf') {
      add(account, -round(e.amount + e.fee), 'Ausgaben', e.destination)
      holdings.set(e.destination, round((holdings.get(e.destination) || 0) + e.amount))
      return
    }
    if (e.type === 'Entnahme' || e.type === 'Rücklage' || e.type === 'Umbuchung') {
      if (account !== destination) {
        add(account, -e.amount, 'Ausgehende Umbuchungen und Sparraten', destination)
        add(destination, e.amount, 'Eingehende Umbuchungen', account)
      }
      return
    }
    if (e.type !== 'Einnahme') {
      add(
        account,
        e.flow,
        e.source === 'payment' && e.interval === 'Einmalig' && e.category === 'Anschaffung'
          ? 'Einmalige Anschaffungen'
          : 'Ausgaben',
      )
    } else {
      const dest =
        e.allocation === 'Spartopf'
          ? plan.pots.find((p) => p.id === e.destination)?.account
          : e.allocation === 'Konto'
            ? e.destination
            : ''
      add(account, e.flow, 'Einnahmen')
      const distribute = (key: string, value: number) => {
        if (!active(key)) return warn()
        if (key === account) return
        add(account, -value, 'Ausgehende Umbuchungen und Sparraten', key)
        add(key, value, 'Eingehende Umbuchungen', account)
      }
      for (const [key, value] of splitAmount(e.amount, e.shares)) distribute(key, value)
      if (e.allocation === 'Konto' || e.allocation === 'Spartopf') distribute(dest || '', allocated(e))
    }
  }
  const valuation = (
    balances: Map<string, number>,
    pots: Map<string, number>,
    assetBalances: Map<string, number>,
    pensionCapital: number,
    debtValue: number,
    unrealized = new Map<string, number>(),
  ) => {
    const totals = savingTotals(plan, balances, pots, unrealized)
    const assets = sum([...assetBalances.values()], (value) => value)
    const gross = round(totals.cash + assets + pensionCapital)
    return {
      ...totals,
      unrealized: new Map(unrealized),
      balances: new Map(balances),
      pots: new Map(pots),
      assetBalances,
      assets,
      debt: debtValue,
      pensionCapital,
      gross,
      net: round(gross - debtValue),
    }
  }
  const snapshot = (date: string) => {
    const balances = new Map(accounts.filter((a) => a.date <= date).map((a) => [a.id, a.amount]))
    const journal: Journal = { movements: [], warnings: [], potMovements: [] }
    let openingBalances = new Map(balances)
    const opening = openingDate(accounts)
    const from =
      opening ||
      [
        ...plan.payments.map((p) => p.date),
        ...plan.jobs.map((j) => j.date),
        ...loans.map((l) => loanStart(l.loan) || l.loan.date),
        ...plan.assets.map((a) => a.end),
      ]
        .filter(Boolean)
        .sort()[0] ||
      date
    const pots = new Map(
      plan.pots
        .filter((p) => !p.start || p.start <= date || !p.autoCover)
        .map((p) => [p.id, p.start && p.start > date ? 0 : p.amount]),
    )
    let openingPots = new Map(pots)
    const holdings = new Map<string, number>()
    for (let i = 0; i <= index(date) - index(from); i++) {
      const m = month(shift(from, i))
      if (m === month(date)) {
        openingBalances = new Map(balances)
        openingPots = new Map(pots)
      }
      for (const e of events(m)) {
        if (e.date < from || e.date > date) continue
        apply(balances, pots, holdings, e, m === month(date) ? journal : undefined)
      }
    }
    const assetBalances = new Map(
      plan.assets
        .filter((a) => a.type !== 'Guthaben' && a.date <= date && (!a.end || a.end > date || !saleBooked(a)))
        .map((a) => [a.id, round(a.amount + (holdings.get(a.id) ?? 0))]),
    )
    const pensionCapital = date < current ? 0 : sum(plan.retirement, (p) => p.amount)
    return {
      pensionValues: new Map(plan.retirement.map((p) => [p.id, date < current ? 0 : p.amount])),
      ...valuation(balances, pots, assetBalances, pensionCapital, debt(date)),
      holdings,
      openingBalances,
      openingPots,
      ...journal,
    }
  }
  return {
    loans,
    payments,
    events,
    canPostSale,
    budget,
    debt,
    investments,
    snapshot,
    apply,
    hasHistory,
    plannedPots,
    valuation,
    template,
    carryAt,
  }
}

export function forecast(plan: Plan, count: number, through?: string) {
  return projectMonths(plan, ledger(plan), count, through)
}

// Additional payment at the next open instalment, after the month's scheduled cash flows.
export function maximumSpecialPayment(plan: Plan, loanId: string, from = today()) {
  const book = ledger(plan)
  const result = book.loans.find((x) => x.loan.id === loanId)
  if (!result) return
  const { loan, rows } = result
  const due = rows.find((r) => r.date >= from && !loan.paid.includes(r.date) && r.date > loan.bookedUntil)
  if (!due) return
  const row = projectMonths(plan, book, index(due.date) - index(today()) + 1).at(-1)
  if (!row || !row.balances.has(loan.account)) return
  const used = sum(
    rows.filter((r) => r.date.slice(0, 4) === due.date.slice(0, 4)),
    (r) => r.special,
  )
  const limit = loan.annualLimit ? Math.max(0, round(loan.annualLimit - used)) : undefined
  const liquid = Math.max(
    0,
    round((row.freeBalances.get(loan.account) ?? 0) - (row.unrealized.get(loan.account) ?? 0)),
  )
  const amount = row.emergencyMissing ? 0 : Math.min(liquid, due.balance, limit ?? Infinity)
  return { date: due.date, amount, liquid, limit, debt: due.balance, account: loan.account }
}

function projectMonths(plan: Plan, book: ReturnType<typeof ledger>, count: number, through?: string) {
  const now = today()
  const initial = book.snapshot(now)
  const unrealized = new Map<string, number>()
  const balances = new Map(initial.balances)
  const pots = new Map(initial.pots)
  const holdings = new Map(initial.holdings)
  const values = new Map(plan.retirement.map((p) => [p.id, p.amount]))
  const pending = new Set(initial.warnings)
  const sold = new Set(plan.assets.filter(saleBooked).map((a) => a.id))
  for (const a of plan.assets)
    if (a.type !== 'Guthaben' && a.end && a.end < month(now) && !sold.has(a.id))
      pending.add(a.name + ' · Verkauf überfällig. Bitte Datum und Buchungsstatus prüfen.')
  let cost = 0
  const costs: Line[] = []
  const rows = []
  let carry = book.carryAt(month(now))
  for (let i = 0; i < count; i++) {
    const monthEnd = endOf(shift(now, i))
    const date = through && through < monthEnd ? through : monthEnd,
      m = month(date)
    const fullMonth = monthEnd === date
    const budget = book.budget(m, true, pots, carry)
    carry = budget.consumption.next
    if (i === 0 && plan.closed.includes(m)) {
      carry = budget.paid.consumption.next
      rows.push({
        ...budget,
        ...initial,
        date: now,
        cost: 0,
        costs: [] as Line[],
        realNet: initial.net,
        pension: 0,
        burden: round(budget.fixed + budget.variable),
      })
      continue
    }
    const events = book.events(m, true).filter((e) => e.date <= date)
    const future = events.filter((e) => !e.booked)
    const journal: Journal =
      i === 0
        ? {
            movements: [...initial.movements],
            warnings: [...initial.warnings],
            potMovements: [...initial.potMovements],
          }
        : { movements: [], warnings: [], potMovements: [] }
    const openingBalances = new Map(i === 0 ? initial.openingBalances : balances)
    const openingPots = new Map(i === 0 ? initial.openingPots : pots)
    const salaries = events.filter(isSalary)
    for (const salary of salaries) {
      if (salary.interval !== 'Einmalig' || salary.original || salary.additionalSalary) continue
      const single = plan.payments.find((entry) => entry.id === salary.id)
      if (single && salarySeries(plan.payments, single).length === 1) continue
      if (
        salaries.some(
          (s) =>
            s.id !== salary.id &&
            s.account === salary.account &&
            !s.additionalSalary &&
            (s.interval !== 'Einmalig' || s.name === salary.name),
        )
      )
        journal.warnings.push(
          salary.name + ' · Mehrere Gehaltszahlungen im selben Monat. Bitte Zuordnung zur Serie prüfen.',
        )
    }
    const deposits = plan.assets.filter(
      (a) => a.type === 'Guthaben' && a.date > now && a.date.startsWith(m) && a.date <= date,
    )
    for (const a of deposits) {
      balances.set(a.id, a.amount)
      openingBalances.set(a.id, a.amount)
    }
    if (i > 0 && fullMonth)
      for (const a of plan.assets) {
        if (holdings.has(a.id))
          holdings.set(a.id, round(holdings.get(a.id)! * (1 + a.growth / 100) ** (1 / 12)))
      }
    if (i > 0 && fullMonth) {
      for (const a of plan.assets.filter((a) => a.type === 'Guthaben' && month(a.date) < m && a.growth)) {
        const balance = balances.get(a.id) || 0
        const next = round(balance * (1 + a.growth / 100) ** (1 / 12))
        balances.set(a.id, next)
        if (next !== balance)
          journal.movements.push({
            account: a.id,
            id: a.id,
            name: 'Kontozinsen',
            date,
            booked: false,
            amount: round(next - balance),
            group: next > balance ? 'Einnahmen' : 'Ausgaben',
          })
      }
    }
    for (const p of plan.pots)
      if (p.start && p.start > now && p.start.startsWith(m) && p.start <= date) {
        pots.set(p.id, p.amount)
        openingPots.set(p.id, p.amount)
      }
    let reduction = 0
    for (const p of book.plannedPots(m)) {
      if (!fullMonth || (!i && !p.automatic && (!p.start || p.start < now))) continue
      const current = pots.get(p.id) ?? 0
      const rate = p.annual && p.deadline && m > month(p.deadline) ? potRate(p, m, current) : potRate(p, m)
      if (p.annual && p.deadline && m > month(p.deadline)) {
        const change = rate - potRate(p, m)
        budget.saving = round(budget.saving + change)
        budget.free = round(budget.free - change)
        budget.potential = Math.max(0, budget.free)
        if (p.account)
          budget.savingByAccount.set(p.account, round((budget.savingByAccount.get(p.account) ?? 0) + change))
      }
      const applied = p.automatic ? Math.min(rate, Math.max(0, p.target - current)) : rate
      const item = budget.lines.saving.find((item) => item.id === p.id)
      if (item) item.amount = applied
      else if (applied)
        budget.lines.saving.push(
          line(p.name, applied, {
            id: p.id,
            date,
            account: p.sourceAccount,
            destination: p.account,
            category: 'Spartopf',
          }),
        )
      reduction += rate - applied
      if (rate !== applied && p.account)
        budget.savingByAccount.set(
          p.account,
          round((budget.savingByAccount.get(p.account) ?? 0) - rate + applied),
        )
      if (!applied) continue
      if (!p.sourceAccount) journal.warnings.push(p.name + ' · Quellkonto fehlt')
      book.apply(
        balances,
        pots,
        holdings,
        {
          ...book.template,
          id: p.id,
          name: p.name,
          category: 'Sparrate',
          date,
          amount: applied,
          flow: 0,
          account: p.sourceAccount || p.account,
          destination: p.account,
          pot: p.id,
          type: 'Rücklage',
          source: 'payment',
        },
        journal,
      )
    }
    if (reduction) {
      budget.saving = round(budget.saving - reduction)
      budget.free = round(budget.free + reduction)
      budget.potential = Math.max(0, budget.free)
    }
    for (const e of future) {
      book.apply(balances, pots, holdings, e, journal)
      if (e.source === 'sale' && (!e.amount || book.canPostSale(e.account, e.date))) sold.add(e.id)
      if ((e.source === 'sale' && sold.has(e.id)) || (e.type === 'Einnahme' && e.category === 'Verkauf'))
        unrealized.set(e.account, round((unrealized.get(e.account) ?? 0) + e.amount))
    }
    const { rule, provision } = budget.consumption
    if (fullMonth && rule && !rule.rollover && provision) {
      if (!balances.has(rule.account))
        journal.warnings.push('Variable Ausgaben · Budgetkonto oder Stichtag prüfen')
      else {
        balances.set(rule.account, round(balances.get(rule.account)! - provision))
        journal.movements.push({
          account: rule.account,
          id: 'spending-plan',
          assumption: true,
          name: 'Freizeit & Konsum · offenes Budget',
          date,
          booked: false,
          amount: -provision,
          group: 'Ausgaben',
        })
      }
    }
    const benefitsThisMonth = benefits(plan, m).map((b) => (balances.has(b.p.account) ? b : { ...b, own: 0 }))
    const pensionCapital = fullMonth
      ? advanceRetirement(values, benefitsThisMonth)
      : sum([...values.values()], (v) => v)
    const pension = sum(benefitsThisMonth, (b) => b.pension)
    const assetBalances = new Map(
      plan.assets
        .filter((a) => a.type !== 'Guthaben' && a.date <= date && !sold.has(a.id))
        .map((a) => {
          const months = Math.max(0, index(date) - Math.max(index(now), index(a.date)))
          return [a.id, round(a.amount * (1 + a.growth / 100) ** (months / 12) + (holdings.get(a.id) ?? 0))]
        }),
    )
    for (const warning of journal.warnings) pending.add(warning)
    const state = {
      ...book.valuation(balances, pots, assetBalances, pensionCapital, book.debt(date, true), unrealized),
      pensionValues: new Map(values),
    }
    const installments = book.loans.flatMap((l) =>
      l.rows
        .filter((r) => r.date.startsWith(m) && future.some((e) => e.source === 'loan' && e.id === l.loan.id))
        .map((r) => ({ ...r, loan: l.loan })),
    )
    for (const r of installments)
      costs.push(
        line(r.loan.name, round(r.fee + r.interest), {
          id: r.loan.id,
          date: r.date,
          account: r.loan.account,
          loan: true,
          category: 'Zinsen und Gebühren',
        }),
      )
    cost = round(cost + sum(installments, (r) => r.fee + r.interest))
    const realNet = round(state.net / (1 + plan.profile.inflation / 100) ** (i / 12))
    rows.push({
      ...budget,
      date,
      ...state,
      openingBalances,
      openingPots,
      ...journal,
      warnings: [...pending],
      cost,
      costs: [...costs],
      realNet,
      pension,
      burden: round(budget.fixed + budget.variable),
    })
  }
  return rows
}

export function checkFunding(plan: Plan, payment: Payment) {
  const { parts, wealth } = allocation({ ...payment, amount: share(payment) })
  if (!wealth) return
  const base = { ...plan, payments: plan.payments.filter((p) => p.id !== payment.id) }
  const date = payment.date
  const balance =
    date < today() || isBooked(payment, date)
      ? ledger(base).snapshot(date)
      : forecast(base, index(date) - index(today()) + 1, date).at(-1)!
  const available = new Map(balance.freeBalances)
  const reserves = new Map(balance.pots)
  const cash = new Map(balance.balances)
  const reserved = new Map(balance.pots)
  for (const part of parts) {
    if (part.type === 'Kredit') continue
    const account = fundingAccount(plan, part)!
    if (part.type === 'Rücklagen' && plan.pots.find((p) => p.id === part.pot)?.emergency) {
      const coverage = savingTotals(plan, cash, reserved, balance.unrealized).emergencyCoverage.get(part.pot)
      let remaining = part.amount
      for (const [key, amount] of coverage ?? []) {
        const used = Math.min(remaining, amount)
        cash.set(key, round((cash.get(key) ?? 0) - used))
        remaining = round(remaining - used)
      }
      if (remaining) throw Error('Der gedeckte Notgroschen reicht am Zahlungstag nicht aus.')
      reserved.set(part.pot, round((reserved.get(part.pot) ?? 0) - part.amount))
      continue
    }
    const value = part.type === 'Rücklagen' ? reserves.get(part.pot) : available.get(account)
    if ((value ?? 0) < part.amount || (cash.get(account) ?? 0) < part.amount)
      throw Error('Der verfügbare Betrag im gewählten Konto oder Spartopf reicht am Zahlungstag nicht aus.')
    cash.set(account, round(cash.get(account)! - part.amount))
    if (part.type === 'Rücklagen') reserves.set(part.pot, round(value! - part.amount))
    else available.set(account, round(value! - part.amount))
  }
}

export function outlookPlan(plan: Plan, mode: Data['outlook']) {
  if (mode === 'Alle') return plan
  return {
    ...plan,
    payments: plan.payments.filter(
      (p) => p.status === 'Bestätigt' || (mode === 'Erwartet' && p.status !== 'Hypothetisch'),
    ),
    jobs: plan.jobs.filter((j) => !j.open || mode === 'Erwartet'),
    retirement: plan.retirement,
  }
}
export function planForecast(data: Data, count: number, plan = data.plan) {
  const first = month(planningDay(data))
  return monthRows(
    outlookPlan(plan, data.outlook),
    Array.from({ length: count }, (_, i) => month(shift(first, i))),
  )
}
export function atDate(data: Data) {
  const date = data.actual ? today() : planningDay(data)
  const book = ledger(data.plan)
  const projected = !data.actual && date > today()
  const snap = projected
    ? forecast(outlookPlan(data.plan, data.outlook), index(date) - index(today()) + 1, date).at(-1)!
    : book.snapshot(date)
  return { date, snap, projected, known: projected || book.hasHistory(date) }
}
export function monthRows(plan: Plan, months: string[]) {
  return monthTimeline(plan, months).rows
}

export function monthTimeline(plan: Plan, months: string[]) {
  const book = ledger(plan)
  const now = today()
  const projected = projectMonths(plan, book, Math.max(0, index(months.at(-1)!) - index(now) + 1))
  const rows = months.map((m) => {
    const offset = index(m) - index(now)
    if (offset >= 0 && !(offset === 0 && plan.closed.includes(m)))
      return { ...projected[offset], estimated: true, known: true }
    const date = offset === 0 ? now : endOf(m)
    const snapshot = book.snapshot(date)
    const budget = book.budget(m, true)
    return {
      ...budget,
      ...snapshot,
      cost: 0,
      costs: [] as Line[],
      pension: 0,
      realNet: snapshot.net,
      burden: round(budget.fixed + budget.variable),
      date,
      estimated: false,
      known: book.hasHistory(date),
    }
  })
  const first = months[0]
  const offset = index(first) - index(now)
  const start = offset === 0 ? now : first + '-01'
  const firstAccount = plan.assets
    .map((a) => a.date)
    .filter((d) => d.startsWith(first))
    .sort()[0]
  const date = !book.hasHistory(start) && firstAccount ? firstAccount : start
  if (!offset && date === now) {
    return { rows, opening: { ...book.snapshot(now), date, known: book.hasHistory(now), estimated: false } }
  }
  const previous =
    offset > 0 ? projected[offset - 1] : book.snapshot(offset === 0 ? now : endOf(shift(first, -1)))
  const balances = new Map(previous.balances)
  const assets = new Map(previous.assetBalances)
  const pots = new Map(previous.pots)
  for (const a of plan.assets) {
    if (a.date !== date) continue
    if (a.type === 'Guthaben') balances.set(a.id, a.amount)
    else assets.set(a.id, a.amount)
  }
  for (const p of plan.pots) if (p.start === date) pots.set(p.id, p.amount)
  const opening = book.valuation(
    balances,
    pots,
    assets,
    previous.pensionCapital,
    previous.debt,
    previous.unrealized,
  )
  const estimated = offset > 0 && book.hasHistory(endOf(shift(first, -1)))
  return { rows, opening: { ...opening, date, known: book.hasHistory(date), estimated } }
}

export function vehicleScenario(plan: Plan, c: Car, date: string): Scenario {
  const copy = structuredClone(plan)
  const costs = carCosts(c, c.years, date)
  const loan = carLoan(c, shift(date, 1))
  if (loan) copy.loans.push({ ...loan, start: date, account: c.account })
  const old = copy.assets.find((a) => a.type === 'Fahrzeug' && !a.end)
  if (old && !c.keep) {
    old.end = date
    old.sale = 0
  }
  const growth = c.method === 'Restwert' ? 100 * ((c.residual / c.price) ** (1 / c.years) - 1) : -c.loss
  if (!old || !c.keep)
    copy.assets.push({ ...newAsset(), name: c.name, type: 'Fahrzeug', date, amount: c.price, growth })
  else old.growth = growth
  if (!c.keep && c.capital)
    copy.payments.push({
      ...newPayment(),
      name: c.name,
      date,
      category: 'Auto',
      account: c.account,
      interval: 'Einmalig',
      amount: c.capital,
      status: 'Hypothetisch',
    })
  if (costs.annual)
    copy.payments.push({
      ...newPayment(),
      name: c.name,
      date,
      category: 'Auto',
      account: c.account,
      amount: round(costs.annual / 12),
      status: 'Hypothetisch',
    })
  for (const cost of c.costs || [])
    if (cost.date >= date)
      copy.payments.push({
        ...newPayment(),
        name: cost.name,
        date: cost.date,
        account: c.account,
        amount: cost.amount,
        category: 'Auto',
        interval: 'Einmalig',
        status: 'Hypothetisch',
        fixed: false,
      })
  return { ...copy, id: id(), name: (c.name + ' · ' + date).slice(0, 100) }
}
