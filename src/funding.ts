import { newLoan, round, share, shift, sum, type Payment, type Plan } from './model.ts'

export const wealthTitle = 'Einmalige Anschaffungen aus Vermögen'
export const fundingLabels = {
  Sparguthaben: 'Vorhandenes Sparguthaben',
  Rücklagen: 'Zweckgebundene Rücklagen',
  Kredit: 'Kreditfinanzierung',
}
export function fundingSummary(entries: Pick<Payment, 'amount' | 'funding'>[]) {
  const amounts = entries.filter((entry) => entry.funding.length).map(allocation)
  return {
    wealthPurchases: sum(amounts, (entry) => entry.wealth),
    financed: sum(amounts, (entry) => entry.credit?.amount ?? 0),
  }
}

export function allocation(payment: Pick<Payment, 'funding' | 'amount'>) {
  const parts = payment.funding.map((part) => ({ ...part, amount: part.amount ?? payment.amount }))
  const credit = parts.find((part) => part.type === 'Kredit')
  const wealth = sum(parts, (part) => (part.type === 'Kredit' ? 0 : part.amount))
  const budget = round(payment.amount - wealth - (credit?.amount ?? 0))
  return { parts, budget, credit, wealth }
}

export function purchaseLoan(payment: Payment) {
  const { credit } = allocation({ ...payment, amount: share(payment) })
  if (!credit) return null
  return {
    ...newLoan(),
    id: payment.id,
    name: payment.name,
    account: credit.account,
    amount: credit.amount,
    months: credit.months,
    rate: credit.rate,
    paid: credit.paid,
    start: payment.date,
    date: shift(payment.date, 1),
    payout: true,
    booked: payment.status === 'Bestätigt' && (payment.booked || payment.bookedUntil >= payment.date),
  }
}

export function fundingAccount(plan: Plan, part: Payment['funding'][number]) {
  return part.type === 'Rücklagen' ? plan.pots.find((p) => p.id === part.pot)?.account : part.account
}
