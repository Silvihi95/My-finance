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

export function reserveAccounts(p: Pot) {
  return [p.account, ...(p.emergency ? (p.additionalAccounts ?? []) : [])].filter(Boolean)
}

export function savingTotals(
  plan: Plan,
  balances: Map<string, number>,
  pots: Map<string, number>,
  unrealized = new Map<string, number>(),
) {
  const boundByAccount = new Map<string, number>()
  const emergencyByAccount = new Map<string, number>()
  const emergencyCoverage = new Map<string, Map<string, number>>()
  const shortfalls = new Map<string, number>()
  const emergencyShortfalls = new Map<string, number>()
  const available = new Map([...balances].map(([id, value]) => [id, Math.max(0, value)]))
  const liquid = new Set(
    plan.assets.filter((a) => a.type === 'Guthaben' && a.purpose !== 'Gebundenes Vermögen').map((a) => a.id),
  )
  // Restricted pots have priority. Each account can fund only its remaining balance.
  for (const p of plan.pots) {
    if (p.emergency || !balances.has(p.account)) continue
    const amount = pots.get(p.id) ?? 0
    const covered = Math.min(amount, available.get(p.account)!)
    boundByAccount.set(p.account, round((boundByAccount.get(p.account) ?? 0) + covered))
    available.set(p.account, round(available.get(p.account)! - covered))
    if (amount > covered)
      shortfalls.set(p.account, round((shortfalls.get(p.account) ?? 0) + amount - covered))
  }
  const reserves = plan.pots
    .filter((p) => p.emergency)
    .sort((a, b) => reserveAccounts(a).length - reserveAccounts(b).length)
  for (const p of reserves) {
    const ids = reserveAccounts(p)
    const parts = new Map<string, number>()
    let missing = p.autoCover && pots.has(p.id) ? p.target : (pots.get(p.id) ?? 0)
    for (const id of ids) {
      const eligible = liquid.has(id) ? (available.get(id) ?? 0) : 0
      const amount = round(Math.min(missing, eligible))
      parts.set(id, amount)
      available.set(id, round((available.get(id) ?? 0) - amount))
      emergencyByAccount.set(id, round((emergencyByAccount.get(id) ?? 0) + amount))
      missing = round(missing - amount)
    }
    emergencyCoverage.set(p.id, parts)
    if (missing > 0) {
      emergencyShortfalls.set(p.id, missing)
      if (ids.length === 1 && balances.has(p.account))
        shortfalls.set(p.account, round((shortfalls.get(p.account) ?? 0) + missing))
    }
  }
  let locked = 0,
    emergency = 0,
    bound = 0,
    reserve = 0,
    savingsAccounts = 0,
    freeSavings = 0
  const freeBalances = new Map(balances)
  const portions = new Map<
    string,
    { bound: number; emergency: number; free: number; locked: number; reserve: number }
  >()
  for (const a of plan.assets) {
    if (a.type !== 'Guthaben' || !balances.has(a.id)) continue
    const balance = balances.get(a.id)!
    const restricted = boundByAccount.get(a.id) ?? 0
    const protectedAmount = emergencyByAccount.get(a.id) ?? 0
    const remaining = available.get(a.id) ?? 0
    const free = a.purpose === 'Freie Ersparnisse' ? remaining : 0
    const tied = round(restricted + (a.purpose === 'Zweckgebunden' ? remaining : 0))
    const blocked = a.purpose === 'Gebundenes Vermögen' ? remaining : 0
    portions.set(a.id, {
      bound: tied,
      emergency: protectedAmount,
      free,
      locked: blocked,
      reserve: round(restricted + protectedAmount),
    })
    reserve += restricted + protectedAmount
    bound += tied
    emergency += protectedAmount
    freeSavings += free
    locked += blocked
    if (a.purpose === 'Freie Ersparnisse' || a.purpose === 'Zweckgebunden') savingsAccounts += balance
    freeBalances.set(a.id, round(balance - tied - blocked - protectedAmount))
  }
  const cash = sum([...balances.values()], (v) => v)
  const emergencyTarget = sum(reserves, (p) => p.target)
  const emergencyMissing = sum([...emergencyShortfalls.values()], (v) => v)
  const repaymentCapacity = emergencyMissing
    ? 0
    : sum(
        plan.assets.filter((a) => a.type === 'Guthaben' && a.purpose === 'Freie Ersparnisse'),
        (a) => Math.max(0, (freeBalances.get(a.id) ?? 0) - (unrealized.get(a.id) ?? 0)),
      )
  const emergencyGap = sum(reserves, (p) =>
    Math.max(0, p.target - sum([...(emergencyCoverage.get(p.id)?.values() ?? [])], (v) => v)),
  )
  return {
    emergencyTarget,
    emergencyMissing,
    repaymentCapacity,
    emergencyGap,
    portions,
    shortfalls,
    emergencyShortfalls,
    emergencyCoverage,
    freeBalances,
    cash,
    emergency: round(emergency),
    bound: round(bound),
    locked: round(locked),
    reserve: round(reserve),
    savingsAccounts: round(savingsAccounts),
    savings: round(freeSavings + bound + emergency),
    freeSavings: round(freeSavings),
    available: round(cash - bound - locked - emergency),
  }
}
export function openingDate(assets: Asset[]) {
  const dates = assets.map((a) => a.date)
  return dates.sort()[0] || ''
}
