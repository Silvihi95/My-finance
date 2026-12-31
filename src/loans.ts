import { cents, frequency, intervals, shift, round, sum, type Loan, type Car, newLoan } from './model.ts'

function annuity(balance: number, balloon: number, rate: number, n: number) {
  if (!rate) return Math.round((balance - balloon) / n)
  const discount = -Math.expm1(-n * Math.log1p(rate))
  return Math.round(((balance - balloon) * rate) / discount + balloon * rate)
}

export function schedule(l: Loan) {
  const r = l.interest === 'Sollzins' ? l.rate / 1200 : Math.expm1(Math.log1p(l.rate / 100) / 12)
  let balance = cents(l.amount - l.down)
  const initial = balance
  const balloon = cents(l.balloon)
  let regular = cents(l.monthly) || annuity(balance, balloon, r, l.months)
  const monthly = regular / 100
  const rows = []
  for (let i = 1; i <= l.months && balance > 0; i++) {
    const interest = Math.round(balance * r + 1e-8)
    const due = balance + interest
    const installment = Math.min(regular, due)
    if (installment < interest) throw Error('Die Rate deckt die Zinsen nicht. Bitte erhöhe die Rate.')
    const requests = l.extras.filter((e) => {
      const step = frequency[intervals.indexOf(e.interval)]
      return i === e.at || (i > e.at && step > 0 && (i - e.at) % step === 0)
    })
    const special = Math.min(
      due - installment,
      requests.reduce((total, e) => total + (e.full ? due : cents(e.amount)), 0),
    )
    const final = i === l.months ? due - installment - special : 0
    balance = due - installment - special - final
    const fee = i === 1 ? l.fee : 0
    rows.push({
      date: shift(l.date, i - 1),
      installment: installment / 100,
      interest: interest / 100,
      special: special / 100,
      final: final / 100,
      fee,
      total: round((installment + special + final) / 100 + fee),
      principal: (installment + special + final - interest) / 100,
      balance: balance / 100,
    })
    if (balance && special && l.mode === 'Rate reduzieren' && i < l.months) {
      regular = annuity(balance, Math.min(balance, balloon), r, l.months - i)
    }
  }
  const total = sum(rows, (r) => r.total)
  return {
    rows,
    monthly,
    total,
    cost: round(total - initial / 100),
    interest: sum(rows, (r) => r.interest),
    last: rows.at(-1)?.date || l.date,
  }
}
export function loanStart(l: Loan) {
  return l.start || (l.payout ? shift(l.date, -1) : '')
}
export function remaining(l: Loan, rows: ReturnType<typeof schedule>['rows'], date: string) {
  if (date < loanStart(l)) return 0
  return rows.findLast((r) => r.date <= date)?.balance ?? round(l.amount - l.down)
}
export function carLoan(c: Car, date: string): Loan | null {
  if (c.keep || c.price <= c.capital + c.trade) return null
  return {
    ...newLoan(),
    name: c.name,
    type: 'Autofinanzierung',
    amount: c.price,
    down: round(c.capital + c.trade),
    rate: c.rate,
    months: c.months,
    balloon: c.balloon,
    fee: c.fee,
    date,
  }
}
export function carCosts(c: Car, years = c.years) {
  const loan = carLoan(c, '2000-01-01')
  const rows = loan ? schedule(loan).rows.slice(0, years * 12) : []
  const finance = sum(rows, (r) => r.interest + r.fee)
  const annual = round(c.insurance + c.fuel * 12 + c.service + c.tuv + c.warranty + c.tires + c.wear)
  const residual = round(
    c.method === 'Restwert'
      ? c.price + ((c.residual - c.price) * years) / c.years
      : c.price * (1 - c.loss / 100) ** years,
  )
  const loss = round(c.price - residual)
  const total = round(loss + finance + years * annual)
  return {
    finance,
    annual,
    residual,
    loss,
    total,
    monthly: round(total / (years * 12)),
    debt: rows.at(-1)?.balance || 0,
  }
}
