import { savingTotals, potRate, openingDate } from './savings.ts'
import { benefits, advanceRetirement, contribution } from './retirement.ts'
export { contribution } from './retirement.ts'
import {
  today,
  type Plan,
  type Loan,
  type Asset,
  type Payment,
  type Car,
  type Scenario,
  type Pot,
  month,
  shift,
  frequency,
  intervals,
  index,
  round,
  sum,
  endOf,
  newAsset,
  newPayment,
  id,
} from './model.ts'
import { schedule, carLoan, carCosts, loanStart, remaining } from './loans.ts'

export function share(p: Payment) {
  return p.split === 'Prozent'
    ? round((p.amount * p.share) / 100)
    : p.split === 'Festbetrag'
      ? p.share
      : p.amount
}
export function occurrence(p: Payment, m: string) {
  const delta = index(m) - index(p.date)
  const step = frequency[intervals.indexOf(p.interval)]
  if (delta < 0 || (delta > 0 && (!step || delta % step))) return ''
  const date = shift(p.date, delta)
  return (p.end && !p.contract?.renew && date > p.end) || p.skipped.includes(date) ? '' : date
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
export function ledger(plan: Plan) {
  const loans = plan.loans.map((l) => ({ loan: l, ...loanPlan(plan, l) }))
  const template = newPayment()
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben')
  const current = today()
  const hasHistory = (date: string) =>
    plan.assets.some((a) => a.date <= date) ||
    plan.payments.some((p) => p.date <= date && isBooked(p, p.date)) ||
    plan.jobs.some((j) => !j.open && j.date <= date)
  const isPaid = (l: Loan, date: string) =>
    date <= current && (date <= l.bookedUntil || l.paid.includes(date))
  const saleDone = (a: Asset) => a.end && a.end <= current && (a.booked || a.end <= a.bookedUntil)
  const events = (m: string, project = false) => {
    const items: (Omit<Payment, 'type'> & {
      type: Payment['type'] | 'Betriebsausgabe'
      flow: number
      source: 'payment' | 'loan' | 'payout' | 'job' | 'sale' | 'retirement'
      special?: number
    })[] = []
    for (const p of plan.payments) {
      const date = occurrence(p, m)
      if (!date) continue
      const booked = isBooked(p, date)
      const amount = paymentAmount(p, m)
      const flow =
        p.type === 'Abgleich' && p.correction
          ? round(p.correction.after - p.correction.before)
          : p.type === 'Einnahme'
            ? amount
            : p.type === 'Ausgabe'
              ? -amount
              : 0
      items.push({ ...p, date, amount, flow, booked, source: 'payment' })
    }
    for (const j of plan.jobs) {
      if (!j.date.startsWith(m)) continue
      items.push({
        ...template,
        ...j,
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
          category: 'Kreditauszahlung',
          fixed: false,
          type: 'Einnahme',
          source: 'payout',
        })
      }
    }
    for (const a of plan.assets)
      if (a.end && a.end.startsWith(m)) {
        items.push({
          ...template,
          id: a.id,
          name: a.name,
          category: 'Verkauf',
          date: a.end,
          amount: a.sale,
          flow: a.sale,
          account: a.account,
          booked: Boolean(saleDone(a)),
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
    return items.filter((e) => project || e.booked).sort((a, b) => a.date.localeCompare(b.date))
  }
  const plannedPots = (m: string) =>
    plan.pots.filter(
      (p) =>
        !plan.payments.some(
          (x) =>
            x.type === 'Rücklage' && x.pot === p.id && x.date <= endOf(m) && (!x.end || x.end >= m + '-01'),
        ),
    )
  const budget = (m: string, project = false) => {
    const list = events(m, project).filter((e) => e.source !== 'payout' && e.type !== 'Abgleich')
    const recurring = plan.payments.filter(
      (p) =>
        p.interval !== 'Einmalig' &&
        p.date <= endOf(m) &&
        (!p.end || p.contract?.renew || p.end >= m + '-01') &&
        (project || p.status === 'Bestätigt') &&
        !p.skipped.some((d) => d.startsWith(m)),
    )
    const normal = recurring.map((p) => ({
      ...p,
      amount: round(paymentAmount(p, m) / frequency[intervals.indexOf(p.interval)]),
    }))
    const single = list
      .filter((e) => e.source !== 'payment' || e.interval === 'Einmalig')
      .map((e) =>
        e.planned === undefined ? e : { ...e, amount: e.planned, flow: Math.sign(e.flow) * e.planned },
      )
    const plannedList = [...normal, ...single]
    const categories = new Map<string, number>()
    for (const entry of plannedList) {
      if (entry.type === 'Ausgabe' || entry.type === 'Betriebsausgabe')
        categories.set(entry.category, round((categories.get(entry.category) ?? 0) + entry.amount))
    }
    const purchases = categories.get('Anschaffung') ?? 0
    const income = round(
      sum(
        normal.filter((p) => p.type === 'Einnahme'),
        (p) => p.amount,
      ) +
        sum(
          single.filter((p) => p.flow > 0),
          (p) => p.flow,
        ),
    )
    const credit = sum(
      list.filter((e) => e.source === 'loan'),
      (e) => e.amount,
    )
    const fixed = round(
      sum(
        normal.filter((p) => p.type === 'Ausgabe' && p.fixed),
        (p) => p.amount,
      ) +
        sum(
          single.filter((p) => p.flow < 0 && p.fixed),
          (p) => -p.flow,
        ),
    )
    const variable = round(
      sum(
        normal.filter((p) => p.type === 'Ausgabe' && !p.fixed),
        (p) => p.amount,
      ) +
        sum(
          single.filter((p) => p.flow < 0 && !p.fixed),
          (p) => -p.flow,
        ),
    )
    const potSavings = sum(plannedPots(m), (p) => potRate(p, m))
    const saving = round(
      sum(
        normal.filter((p) => p.type === 'Rücklage'),
        (p) => p.amount,
      ) +
        sum(
          single.filter((p) => p.type === 'Rücklage'),
          (p) => p.amount,
        ) +
        potSavings +
        business(plan, m, project).tax +
        sum(
          list.filter((e) => e.allocation === 'Spartopf'),
          allocated,
        ),
    )
    const bonus = sum(
      list.filter(
        (e) =>
          e.flow > 0 &&
          e.category !== 'Rente' &&
          (e.interval !== 'Monatlich' ||
            e.source === 'job' ||
            [
              'Bonuszahlung',
              'Weihnachtsgeld',
              'Urlaubsgeld',
              'Steuerrückerstattung',
              'Zusätzliches Gehalt',
            ].includes(e.category)),
      ),
      (e) => e.flow,
    )
    const special = sum(list, (e) => e.special || 0)
    const actualList = list.filter((e) => e.booked)
    const actualIncome = sum(
      actualList.filter((e) => e.flow > 0),
      (e) => e.flow,
    )
    const actualFixed = sum(
      actualList.filter((e) => e.flow < 0 && e.fixed),
      (e) => -e.flow,
    )
    const actualVariable = sum(
      actualList.filter((e) => e.flow < 0 && !e.fixed),
      (e) => -e.flow,
    )
    const actualSaving = sum(actualList, (e) =>
      e.type === 'Rücklage' ? e.amount : e.allocation === 'Spartopf' ? allocated(e) : 0,
    )
    const actualFree = round(actualIncome - actualFixed - actualVariable - actualSaving)
    const withdrawals = sum(
      list.filter((e) => e.type === 'Entnahme'),
      (e) => e.amount,
    )
    const paid = {
      income: actualIncome,
      fixed: actualFixed,
      variable: actualVariable,
      saving: actualSaving,
      free: actualFree,
    }
    return {
      income,
      categories,
      purchases,
      paid,
      potSavings,
      withdrawals,
      potential: Math.max(0, round(income - fixed - variable - saving)),
      fixed,
      variable,
      saving,
      credit,
      bonus,
      special,
      free: round(income - fixed - variable - saving),
      actual: sum(
        list.filter((e) => e.booked),
        (e) => e.flow,
      ),
    }
  }
  const debt = (date: string, project = false) =>
    sum(loans, ({ loan, rows }) => {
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
          a.type !== 'Guthaben' && a.date <= date && (!a.end || a.end > date || (!project && !saleDone(a))),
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
    e: ReturnType<typeof events>[number],
  ) => {
    const pot = plan.pots.find((p) => p.id === (e.pot || e.destination))
    const assigned = e.allocation === 'Spartopf' ? allocated(e) : e.type === 'Rücklage' ? e.amount : 0
    const release = e.type === 'Entnahme' || e.type === 'Ausgabe' ? e.amount : 0
    if (pot && (assigned || release))
      pots.set(pot.id, Math.max(0, round((pots.get(pot.id) ?? 0) + assigned - release)))
    const account = e.account || (accounts.length === 1 && accounts[0].date <= e.date ? accounts[0].id : '')
    const add = (id: string, v: number) => {
      if (v) balances.set(id, round((balances.get(id) ?? 0) + v))
    }
    if (e.type === 'Entnahme' || e.type === 'Rücklage') {
      const source = e.account || (e.type === 'Entnahme' ? pot?.account : '')
      const destination = e.destination || (e.type === 'Rücklage' ? pot?.account : '')
      if (source && destination && source !== destination) {
        add(source, -e.amount)
        add(destination, e.amount)
      }
      const savedAt = e.type === 'Rücklage' ? destination || source : source
      const savingsAccount = accounts.find((a) => a.id === savedAt)
      return pot ||
        (savingsAccount && ['Freie Ersparnisse', 'Zweckgebunden'].includes(savingsAccount.purpose))
        ? 0
        : assigned - release
    }
    if (e.type === 'Umbuchung') {
      if (!e.destination) return 0
      add(account, -e.amount)
      add(e.destination, e.amount)
    } else {
      const dest =
        e.allocation === 'Spartopf'
          ? plan.pots.find((p) => p.id === e.destination)?.account
          : e.allocation === 'Konto'
            ? e.destination
            : ''
      const routed = dest && accounts.some((a) => a.id === dest && a.date <= e.date) ? allocated(e) : 0
      add(account, e.flow - routed)
      if (dest) add(dest, routed)
    }
    return 0
  }
  const snapshot = (date: string) => {
    const balances = new Map(accounts.filter((a) => a.date <= date).map((a) => [a.id, a.amount]))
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
    const pots = new Map(plan.pots.map((p) => [p.id, p.start && p.start > date ? 0 : p.amount]))
    let other = 0
    for (let i = 0; i <= index(date) - index(from); i++) {
      for (const e of events(month(shift(from, i)))) {
        if (e.date < from || e.date > date) continue
        const account = accounts.find((a) => a.id === e.account)
        if (account && account.date > e.date) continue
        other = Math.max(0, round(other + apply(balances, pots, e)))
      }
    }
    const totals = savingTotals(plan, balances, pots, other)
    const assets = investments(date),
      debtValue = debt(date)
    const pensionCapital = date < current ? 0 : sum(plan.retirement, (p) => p.amount)
    return {
      balances,
      pots,
      other,
      ...totals,
      assets,
      debt: debtValue,
      pensionCapital,
      net: round(totals.cash + assets + pensionCapital - debtValue),
    }
  }
  return { loans, events, budget, debt, investments, snapshot, apply, hasHistory, plannedPots }
}

export function forecast(plan: Plan, count: number) {
  const book = ledger(plan)
  const now = today()
  const { balances, pots, other: initialOther } = book.snapshot(now)
  let other = initialOther
  const values = new Map(plan.retirement.map((p) => [p.id, p.amount]))
  let cost = 0
  const rows = []
  for (let i = 0; i < count; i++) {
    const date = endOf(shift(now, i)),
      m = month(date)
    const budget = book.budget(m, true)
    const future = book.events(m, true).filter((e) => !e.booked)
    const deposits = plan.assets.filter((a) => a.type === 'Guthaben' && a.date > now && a.date.startsWith(m))
    for (const a of deposits) balances.set(a.id, a.amount)
    for (const e of future) other = Math.max(0, round(other + book.apply(balances, pots, e)))
    if (i > 0) {
      for (const a of plan.assets.filter((a) => a.type === 'Guthaben' && a.date < date && a.growth)) {
        const balance = balances.get(a.id) || 0
        balances.set(a.id, round(balance * (1 + a.growth / 100) ** (1 / 12)))
      }
      other = round(other + business(plan, m, true).tax)
    }
    let reduction = 0
    for (const p of book.plannedPots(m)) {
      if (!i && !p.automatic) continue
      const current = pots.get(p.id) ?? 0
      const rate = potRate(p, m)
      const applied = p.automatic ? Math.min(rate, Math.max(0, p.target - current)) : rate
      reduction += rate - applied
      pots.set(p.id, round(current + applied))
    }
    if (reduction) {
      budget.saving = round(budget.saving - reduction)
      budget.free = round(budget.free + reduction)
      budget.potential = Math.max(0, budget.free)
    }
    const totals = savingTotals(plan, balances, pots, other)
    const benefitsThisMonth = benefits(plan, m)
    const pensionCapital = advanceRetirement(values, benefitsThisMonth)
    const pension = sum(benefitsThisMonth, (b) => b.pension)
    const cash = totals.cash
    const assets = book.investments(date, true)
    const debt = book.debt(date, true)
    const installments = book.loans.flatMap((l) =>
      l.rows.filter(
        (r) => r.date.startsWith(m) && future.some((e) => e.source === 'loan' && e.id === l.loan.id),
      ),
    )
    cost = round(cost + sum(installments, (r) => r.fee + r.interest))
    const net = round(cash + assets + pensionCapital - debt)

    const realNet = round(net / (1 + plan.profile.inflation / 100) ** (i / 12))
    rows.push({
      ...budget,
      date,
      balances: new Map(balances),
      assets,
      debt,
      ...totals,
      pots: new Map(pots),
      cost,
      net,
      realNet,
      pensionCapital,
      pension,
      burden: round(budget.fixed + budget.variable),
    })
  }
  return rows
}

export function monthRows(plan: Plan, months: string[]) {
  const book = ledger(plan)
  const now = today()
  const projected = forecast(plan, Math.max(0, index(months.at(-1)!) - index(now) + 1))
  return months.map((m) => {
    const offset = index(m) - index(now)
    if (offset >= 0) return { ...projected[offset], estimated: true, known: true }
    const date = endOf(m)
    return {
      ...book.budget(m, true),
      ...book.snapshot(date),
      date,
      estimated: false,
      known: book.hasHistory(date),
    }
  })
}

export function vehicleScenario(plan: Plan, c: Car, date: string): Scenario {
  const copy = structuredClone(plan)
  const costs = carCosts(c)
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
  return { ...copy, id: id(), name: c.name + ' · ' + date }
}
