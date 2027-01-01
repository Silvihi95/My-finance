import {
  type Plan,
  type Data,
  planningDay,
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
import { forecast, ledger, atDate, planForecast } from './finance.ts'
import { potBalance } from './details.ts'
import { requiredRate } from './savings.ts'
import { schedule } from './loans.ts'

export function goalProgress(plan: Plan, g: Goal, rows = forecast(plan, 120), data?: Data) {
  const now = data ? planningDay(data) : today()
  const snap = data ? atDate({ ...data, plan, actual: false }).snap : ledger(plan).snapshot(now)
  const studies = plan.payments.filter(
    (p) => ['Studium', 'Studiengebühren'].includes(p.category) && p.type === 'Ausgabe',
  )
  const outstanding = (date: string) =>
    studies.filter((p) => (p.interval === 'Einmalig' ? p.date > date : !p.end || p.end > date))
  const reverse = g.type === 'Schuldenfrei' || g.type === 'Studienende'
  const value = (r: Omit<typeof snap, 'other' | 'holdings'>, date: string) => {
    if (g.pot) {
      const pot = plan.pots.find((p) => p.id === g.pot)
      return pot ? potBalance(r, pot) : 0
    }
    if (g.account) return r.balances.get(g.account) ?? r.assetBalances.get(g.account) ?? 0
    switch (g.type) {
      case 'Schuldenfrei':
        return r.debt
      case 'Studienende':
        return outstanding(date).length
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
  return { current, missing, reached, rate, percent, months, reverse, snap, now, studies: outstanding(now) }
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
  if (p.capital + p.sale) {
    const sources = p.sources?.length
      ? p.sources
      : p.account && p.capital
        ? [{ account: p.account, amount: p.capital }]
        : []
    copy.payments.push({
      ...newPayment(),
      ...base,
      amount: round(p.capital + p.sale),
      funding: sources.map((source) => ({ type: 'Sparguthaben', ...source })),
      fixed: false,
    })
  }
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
      balloon: p.balloon || 0,
      rate: p.rate,
      date: shift(date, 1),
      start: date,
      extras: p.extra ? [{ amount: p.extra, at: p.extraAt, interval: 'Einmalig', full: false }] : [],
    })
  return { ...copy, id: id(), name: (p.name + ' · ' + date).slice(0, 100) }
}
export function purchaseCheck(plan: Plan, p: Purchase, data?: Data) {
  const now = data ? planningDay(data) : today()
  const offset = Math.max(0, index(p.date) - index(now))
  const scenario = purchasePlan(plan, p)
  const loan = scenario.loans.length > plan.loans.length ? scenario.loans.at(-1) : undefined
  const rate = loan ? schedule(loan).monthly : 0
  const project = (plan: Plan, n: number) => (data ? planForecast(data, n, plan) : forecast(plan, n))
  const base = project(plan, Math.max(121, offset + 13))
  const simulated = project(scenario, Math.max(120, offset + 13))
  const after = simulated[offset]
  const last = simulated[offset + 12]
  const enough = (m: number) =>
    base[m].available >= p.capital &&
    base[m].emergency >= p.reserve &&
    base[m + 1].free >= p.free + rate + p.running &&
    (p.sources?.length
      ? p.sources.every((s) => (base[m].freeBalances.get(s.account) ?? 0) >= s.amount)
      : !p.account || (base[m].freeBalances.get(p.account) ?? 0) >= p.capital)
  const first = base.slice(0, 120).findIndex((_, i) => enough(i))
  return {
    scenario,
    after,
    recovery: simulated.slice(offset).find((r) => r.emergency >= p.reserve)?.date,
    last,
    rate,
    base: base[offset],
    next: simulated[offset + 1],
    possible: enough(offset),
    first: first < 0 ? '' : shift(now, first),
    goalImpact: plan.goals.map((g) => ({
      g,
      before: goalProgress(plan, g, base, data).reached,
      after: goalProgress(scenario, g, simulated, data).reached,
    })),
  }
}
