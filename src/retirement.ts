import { type Plan, type Retirement, shift, month, index, round, today, sum } from './model.ts'

export const retirementDate = (plan: Plan, age = plan.profile.age) => shift(plan.profile.birth, age * 12)
export const monthsToAge = (plan: Plan, age = plan.profile.age) =>
  Math.max(1, index(retirementDate(plan, age)) - index(today()) + 1)

export function contribution(p: Pick<Retirement, 'changes' | 'monthly'>, m: string) {
  return (
    p.changes.filter((c) => month(c.date) <= m).sort((a, b) => b.date.localeCompare(a.date))[0]?.monthly ??
    p.monthly
  )
}

export function benefits(plan: Plan, m: string) {
  const start = retirementDate(plan)
  const retired = m >= month(start)
  return plan.retirement.map((p) => {
    const active = !retired && m >= month(p.date) && (!p.end || m <= month(p.end))
    const own = active ? contribution(p, m) : 0
    const employer = active ? p.employer : 0
    const pension = retired ? round(p.pension * (1 - p.tax / 100)) : 0
    const payout = m === month(start) ? round(p.payout * (1 - p.tax / 100)) : 0
    const date = retired ? shift(start, index(m) - index(start)) : shift(p.date, index(m) - index(p.date))
    return { p, own, employer, pension, payout, date, gross: m === month(start) ? p.payout : 0 }
  })
}

export function advanceRetirement(values: Map<string, number>, payments: ReturnType<typeof benefits>) {
  for (const { p, own, employer, gross } of payments) {
    const value = values.get(p.id) ?? p.amount
    const growth = round(value * (1 + p.growth / 100) ** (1 / 12))
    // At payout, release the gross amount from the contract only once.
    values.set(p.id, Math.max(0, round(growth + own + employer - gross)))
  }
  return sum([...values.values()], (v) => v)
}
