import { type Plan, type Pot, type Asset, round, index, month, today, cents, sum, shift } from './model.ts'
import { contribution } from './retirement.ts'

export function requiredRate(amount: number, target: number, months: number) {
  return months > 0 ? Math.ceil(Math.max(0, cents(target - amount)) / months) / 100 : 0
}

export function potRate(p: Pot, m: string, amount = p.amount) {
  if (p.start && month(p.start) > m) return 0
  if (!p.automatic) return contribution(p, m)
  const start = p.start || today()
  if (!p.deadline || m < month(today())) return 0
  if (m > month(p.deadline)) {
    if (!p.annual) return 0
    const cycle = Math.ceil((index(m) - index(p.deadline)) / 12)
    const deadline = shift(p.deadline, cycle * 12)
    const months = index(deadline) - index(m) + 1
    return requiredRate(amount, p.target, months)
  }
  const scheduled = requiredRate(
    amount,
    p.target,
    index(p.deadline) - Math.max(index(start), index(today())) + 1,
  )
  return Math.min(scheduled, Math.max(0, round(p.target - amount)))
}

export function savingTotals(
  plan: Plan,
  balances: Map<string, number>,
  pots: Map<string, number>,
  other: number,
) {
  const covered = new Map<string, number>()
  let loose = other,
    emergency = 0,
    bound = 0
  for (const p of plan.pots) {
    const value = pots.get(p.id) ?? 0
    if (p.emergency) emergency += value
    else bound += value
    if (p.account) covered.set(p.account, (covered.get(p.account) ?? 0) + value)
    else loose += value
  }
  let savings = 0,
    locked = 0,
    unallocated = balances.get('') ?? 0
  const freeBalances = new Map(balances)
  const shortfalls = new Map<string, number>()
  for (const a of plan.assets) {
    if (a.type !== 'Guthaben' || !balances.has(a.id)) continue
    const balance = balances.get(a.id)!
    const reserved = covered.get(a.id) ?? 0
    if (reserved > balance) shortfalls.set(a.id, round(reserved - balance))
    const free =
      balance -
      sum(
        plan.pots.filter((p) => p.account === a.id && !p.emergency),
        (p) => pots.get(p.id) ?? 0,
      )
    switch (a.purpose) {
      case 'Freie Ersparnisse':
        savings += Math.max(0, balance)
        break
      case 'Zweckgebunden':
        savings += Math.max(0, balance)
        bound += Math.max(0, free)
        break
      case 'Gebundenes Vermögen':
        locked += Math.max(0, free)
        break
      default:
        savings += Math.min(reserved, Math.max(0, balance))
        unallocated += Math.max(0, balance - reserved)
    }
    freeBalances.set(
      a.id,
      a.purpose === 'Zweckgebunden' || a.purpose === 'Gebundenes Vermögen' ? 0 : round(free),
    )
  }
  const cash = sum([...balances.values()], (v) => v)
  savings += Math.min(loose, Math.max(0, unallocated))
  const reserve = round(sum([...pots.values()], (v) => v) + other)
  return {
    shortfalls,
    freeBalances,
    cash,
    emergency: round(emergency),
    bound: round(bound),
    locked: round(locked),
    reserve,
    savings: round(Math.max(0, savings)),
    freeSavings: round(Math.max(0, savings - bound)),
    available: round(cash - bound - locked),
  }
}
export function openingDate(assets: Asset[]) {
  const dates = assets.map((a) => a.date)
  return dates.sort()[0] || ''
}
