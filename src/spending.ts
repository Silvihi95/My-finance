import { round, sum, type Payment, type Spending } from './model.ts'
import { allocation } from './funding.ts'

export function spendingRuleAt(settings: Spending, m: string) {
  return settings.rules
    .filter((r) => r.month <= m && (!r.once || r.month === m))
    .sort((a, b) => b.month.localeCompare(a.month))[0]
}

export function spendingName(settings: Spending, p: Pick<Payment, 'category' | 'variableCategory'>) {
  return settings.categories.find((c) => c.id === p.variableCategory)?.name ?? p.category
}

export function converted(settings: Spending, p: Payment, m: string) {
  return settings.conversions.some((c) => c.payment === p.id && c.month <= m)
}

export function consumption(
  settings: Spending,
  m: string,
  entries: Pick<
    Payment,
    | 'id'
    | 'name'
    | 'account'
    | 'date'
    | 'amount'
    | 'booked'
    | 'funding'
    | 'variableCategory'
    | 'variableTransfer'
  >[],
  covered: Map<string, number>,
  carry: number,
) {
  const rule = spendingRuleAt(settings, m)
  const base = rule?.amount ?? 0
  const limit = round(base + carry)
  const items = entries
    .filter((e) => e.variableCategory)
    .map((e) => ({ ...e, charge: round(allocation(e).budget - (covered.get(e.id) ?? 0)) }))
  const actual = sum(
    items.filter((e) => e.booked),
    (e) => e.charge,
  )
  const planned = sum(
    items.filter((e) => !e.booked),
    (e) => e.charge,
  )
  const transfers = entries.filter((e) => e.variableTransfer)
  const transferred = sum(transfers, (e) => e.amount)
  const remaining = round(limit - actual - planned - transferred)
  const categories = settings.categories.map((c) => {
    const bookings = items.filter((e) => e.variableCategory === c.id)
    return {
      ...c,
      bookings,
      actual: sum(
        bookings.filter((e) => e.booked),
        (e) => e.charge,
      ),
      planned: sum(
        bookings.filter((e) => !e.booked),
        (e) => e.charge,
      ),
      gross: sum(bookings, (e) => e.amount),
    }
  })
  return {
    rule,
    base,
    carry,
    limit,
    actual,
    planned,
    remaining,
    transferred,
    categories,
    gross: sum(items, (e) => e.amount),
    // A transfer is already included in savings. Only the unused share is a forecast assumption.
    provision: Math.max(remaining, 0),
    next: rule?.rollover ? Math.max(remaining, 0) : 0,
    transfers,
  }
}

export function canConvert(p: Payment) {
  return (
    p.type === 'Ausgabe' &&
    (p.interval === 'Monatlich' || p.interval === 'Einmalig') &&
    !p.variableCategory &&
    !p.pot &&
    !p.contract &&
    !p.original &&
    !p.end &&
    !p.funding.length &&
    Boolean(p.account)
  )
}
