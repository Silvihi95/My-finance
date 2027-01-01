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

export function savingTotals(plan: Plan, balances: Map<string, number>, pots: Map<string, number>) {
  const covered = new Map<string, { emergency: number; bound: number }>()
  for (const p of plan.pots) {
    if (!balances.has(p.account)) continue
    const assigned = covered.get(p.account) ?? { emergency: 0, bound: 0 }
    assigned[p.emergency ? 'emergency' : 'bound'] += pots.get(p.id) ?? 0
    covered.set(p.account, assigned)
  }
  let savings = 0,
    locked = 0,
    emergency = 0,
    bound = 0,
    reserve = 0,
    savingsAccounts = 0
  const freeBalances = new Map(balances)
  const shortfalls = new Map<string, number>()
  const portions = new Map<
    string,
    { bound: number; emergency: number; free: number; locked: number; reserve: number }
  >()
  for (const a of plan.assets) {
    if (a.type !== 'Guthaben' || !balances.has(a.id)) continue
    const balance = balances.get(a.id)!
    const assigned = covered.get(a.id) ?? { emergency: 0, bound: 0 }
    const reserved = round(assigned.bound + assigned.emergency)
    if (reserved && reserved > balance) shortfalls.set(a.id, round(reserved - balance))
    const funded = Math.max(0, balance)
    const restricted = Math.min(funded, assigned.bound)
    const emergencyFunds = Math.min(funded - restricted, assigned.emergency)
    const remainder = Math.max(0, funded - restricted - emergencyFunds)
    portions.set(a.id, {
      bound: round(restricted + (a.purpose === 'Zweckgebunden' ? remainder : 0)),
      emergency: round(emergencyFunds),
      free: round(emergencyFunds + (a.purpose === 'Freie Ersparnisse' ? remainder : 0)),
      locked: a.purpose === 'Gebundenes Vermögen' ? round(remainder) : 0,
      reserve: round(restricted + emergencyFunds),
    })
    reserve += restricted + emergencyFunds
    emergency += emergencyFunds
    bound += restricted
    // A pot labels funds already held in the account. Count each euro only once.
    savings += restricted + emergencyFunds
    switch (a.purpose) {
      case 'Freie Ersparnisse':
        savingsAccounts += balance
        savings += remainder
        break
      case 'Zweckgebunden':
        savingsAccounts += balance
        savings += remainder
        bound += remainder
        break
      case 'Gebundenes Vermögen':
        locked += remainder
    }
    const free =
      a.purpose === 'Zweckgebunden' || a.purpose === 'Gebundenes Vermögen'
        ? emergencyFunds
        : balance - restricted
    freeBalances.set(a.id, round(free))
  }
  const cash = sum([...balances.values()], (v) => v)
  return {
    portions,
    shortfalls,
    freeBalances,
    cash,
    emergency: round(emergency),
    bound: round(bound),
    locked: round(locked),
    reserve: round(reserve),
    savingsAccounts: round(savingsAccounts),
    savings: round(Math.max(0, savings)),
    freeSavings: round(Math.max(0, savings - bound)),
    available: round(cash - bound - locked),
  }
}
export function openingDate(assets: Asset[]) {
  const dates = assets.map((a) => a.date)
  return dates.sort()[0] || ''
}
