import {
  cents,
  frequency,
  intervals,
  shift,
  round,
  sum,
  type Loan,
  type Car,
  newLoan,
  today,
} from './model.ts'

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
  const used = new Map<string, number>()
  for (let i = 1; i <= l.months && balance > 0; i++) {
    const interest = Math.round(balance * r + 1e-8)
    const due = balance + interest
    const installment = Math.min(regular, due)
    if (installment < interest) throw Error('Die Rate deckt die Zinsen nicht. Bitte erhöhe die Rate.')
    const requests = l.extras.filter((e) => {
      const step = frequency[intervals.indexOf(e.interval)]
      return i === e.at || (i > e.at && step > 0 && (i - e.at) % step === 0)
    })
    const full = requests.some((e) => e.full)
    const year = shift(l.date, i - 1).slice(0, 4)
    const available = l.annualLimit && !full ? Math.max(0, cents(l.annualLimit) - (used.get(year) || 0)) : due
    const special = Math.min(
      due - installment,
      available,
      requests.reduce((total, e) => total + (e.full ? due : cents(e.amount)), 0),
    )
    used.set(year, (used.get(year) || 0) + special)
    const final = i === l.months ? due - installment - special : 0
    balance = due - installment - special - final
    const fee = round((i === 1 ? l.fee : 0) + (full ? l.redemptionFee || 0 : 0))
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
  if (c.keep || c.price + (c.existingDebt || 0) <= c.capital + c.trade) return null
  return {
    ...newLoan(),
    name: c.name,
    type: 'Autofinanzierung',
    amount: c.price + (c.existingDebt || 0),
    extras: c.extras || [],
    down: round(c.capital + c.trade),
    rate: c.rate,
    months: c.months,
    balloon: c.balloon,
    fee: c.fee,
    date,
  }
}
export function carCosts(c: Car, years = c.years, start = today()) {
  const loan = carLoan(c, '2000-01-01')
  const rows = loan ? schedule(loan).rows.slice(0, years * 12) : []
  const finance = sum(rows, (r) => r.interest + r.fee)
  const annual = round(c.insurance + c.fuel * 12 + c.service + c.tuv + c.warranty + c.tires + c.wear)
  const residual = round(
    c.method === 'Restwert'
      ? c.price + ((c.residual - c.price) * years) / c.years
      : c.price * (1 - c.loss / 100) ** years,
  )
  const loss = round(c.price - Math.max(0, residual))
  const once = sum(
    (c.costs || []).filter((x) => x.date >= start && x.date < shift(start, years * 12)),
    (x) => x.amount,
  )
  const total = round(loss + finance + years * annual + once)
  const cash = round((c.keep ? 0 : c.capital) + sum(rows, (r) => r.total) + years * annual + once)
  return {
    finance,
    once,
    cash,
    annual,
    residual: Math.max(0, residual),
    loss,
    total,
    monthly: round(total / (years * 12)),
    debt: rows.at(-1)?.balance || 0,
  }
}
