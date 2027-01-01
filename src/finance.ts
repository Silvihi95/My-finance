import { savingTotals, potRate, openingDate } from './savings.ts'
import { allocation, fundingAccount, fundingSummary, purchaseLoan } from './funding.ts'
export { share } from './model.ts'
import { benefits, advanceRetirement, contribution } from './retirement.ts'
export { contribution } from './retirement.ts'
import {
  today,
  share,
  type Plan,
  type Data,
  planningDay,
  type Loan,
  type Asset,
  type Payment,
  type Car,
  type Scenario,
  type Pot,
  month,
  shift,
  paymentInterval,
  index,
  round,
  sum,
  endOf,
  newAsset,
  newPayment,
  id,
} from './model.ts'
import { schedule, carLoan, carCosts, loanStart, remaining } from './loans.ts'

export function occurrence(p: Payment, m: string) {
  const delta = index(m) - index(p.date)
  const step = paymentInterval(p)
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
export function splitAmount(amount: number, list: { account: string; percent: number }[]) {
  const result = new Map<string, number>()
  let prefix = 0,
    previous = 0
  for (const part of list) {
    prefix += part.percent
    const through = round((amount * prefix) / 100)
    result.set(part.account, round(through - previous))
    previous = through
  }
  return result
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
  const purchaseLoans = plan.payments.flatMap((p) => {
    if (!p.funding.length) return []
    const loan = purchaseLoan(p)
    return loan ? [loan] : []
  })
  const loans = [...plan.loans, ...purchaseLoans].map((l) => ({ loan: l, ...loanPlan(plan, l) }))
  const template = newPayment()
  const redirected = loans
    .flatMap((l) =>
      (l.loan.redirect || []).map((part) => ({
        ...newPayment(),
        name: l.loan.name + ' · Sparrate',
        type: 'Rücklage' as const,
        category: 'Sparrate',
        amount: round((l.monthly * part.percent) / 100),
        date: shift(l.last, 1),
        account: l.loan.account,
        destination: part.account,
        fixed: false,
      })),
    )
    .filter((p) => p.amount > 0)
  const payments = [...plan.payments, ...redirected]
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben')
  const current = today()
  const hasHistory = (date: string) =>
    plan.assets.some((a) => a.date <= date) || plan.retirement.some((p) => p.amount > 0 && date >= current)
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
    for (const p of payments) {
      const date = occurrence(p, m)
      if (!date) continue
      const booked = isBooked(p, date)
      const amount = paymentAmount(p, m)
      const flow =
        p.type === 'Wertpapierkauf'
          ? -p.fee
          : p.type === 'Abgleich' && p.correction
            ? round(p.correction.after - p.correction.before)
            : p.type === 'Einnahme'
              ? amount
              : p.type === 'Ausgabe'
                ? -amount
                : 0
      items.push({
        ...p,
        date,
        amount,
        flow,
        booked,
        fixed: p.type === 'Ausgabe' && p.fixed,
        source: 'payment',
      })
    }
    for (const j of plan.jobs) {
      if (!j.date.startsWith(m)) continue
      items.push({
        ...template,
        ...j,
        account: j.account,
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
          category: purchaseLoans.includes(loan) ? 'Kreditfinanzierung' : 'Kreditauszahlung',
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
    // A reconciled bank balance closes the day, including entries assigned later.
    return items
      .filter((e) => project || e.booked)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || Number(a.type === 'Abgleich') - Number(b.type === 'Abgleich'),
      )
  }
  const plannedPots = (m: string) => {
    // An explicit contribution replaces the automatic one only in its own month.
    const explicit = new Set(
      plan.payments.filter((p) => p.type === 'Rücklage' && p.pot && occurrence(p, m)).map((p) => p.pot),
    )
    return plan.pots.filter((p) => !explicit.has(p.id))
  }
  const budget = (m: string, project = false, openingPots?: Map<string, number>) => {
    const flows = events(m, project).filter((e) => e.type !== 'Abgleich')
    const list = flows.filter((e) => e.source !== 'payout')
    const recurring = payments.filter(
      (p) =>
        p.interval !== 'Einmalig' &&
        p.date <= endOf(m) &&
        (!p.end || p.contract?.renew || p.end >= m + '-01') &&
        (project || p.status === 'Bestätigt') &&
        !p.skipped.some((d) => d.startsWith(m)),
    )
    const normal = recurring.map((p) => ({ ...p, amount: round(paymentAmount(p, m) / paymentInterval(p)) }))
    const single = list
      .filter((e) => e.source !== 'payment' || e.interval === 'Einmalig')
      .map((e) =>
        e.planned === undefined || e.funding.length
          ? e
          : { ...e, amount: e.planned, flow: Math.sign(e.flow) * e.planned },
      )
    const plannedList = [...normal, ...single]
    const savingByAccount = new Map<string, number>()
    function record(key: string, value: number) {
      if (key && value) savingByAccount.set(key, round((savingByAccount.get(key) || 0) + value))
    }
    const potAccount = (id: string) => plan.pots.find((p) => p.id === id)?.account || ''
    const saveAccount = (id: string) =>
      accounts.some((a) => a.id === id && ['Freie Ersparnisse', 'Zweckgebunden'].includes(a.purpose))
    let unassignedSaving = 0
    for (const entry of plannedList) {
      if (entry.type === 'Rücklage') {
        const destination = entry.destination || potAccount(entry.pot)
        if (entry.account && destination) record(destination, entry.amount)
        else unassignedSaving += entry.amount
      }
      if (entry.type === 'Wertpapierkauf') record(entry.destination, entry.amount)
      if (entry.type === 'Einnahme') {
        for (const [key, value] of splitAmount(entry.amount, entry.shares))
          if (saveAccount(key)) record(key, value)
        if (entry.allocation === 'Konto' && saveAccount(entry.destination))
          record(entry.destination, allocated(entry))
        if (entry.allocation === 'Spartopf') {
          const target = potAccount(entry.destination)
          if (target) record(target, allocated(entry))
          else unassignedSaving += allocated(entry)
        }
      }
    }
    for (const p of plannedPots(m)) {
      if (p.account) record(p.account, potRate(p, m))
      else unassignedSaving += potRate(p, m)
    }
    const categories = new Map<string, number>()
    for (const entry of plannedList) {
      if (entry.type === 'Ausgabe' || entry.type === 'Betriebsausgabe')
        categories.set(entry.category, round((categories.get(entry.category) ?? 0) + entry.amount))
    }
    const charge = (e: (typeof list)[number]) => (e.funding.length ? allocation(e).budget : -e.flow)
    const purchases = sum(
      plannedList.filter((e) => e.type === 'Ausgabe' && e.category === 'Anschaffung'),
      (e) => (e.funding.length ? allocation(e).budget : e.amount),
    )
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
          charge,
        ),
    )
    const variable = round(
      sum(
        normal.filter((p) => p.type === 'Ausgabe' && !p.fixed),
        (p) => p.amount,
      ) +
        sum(
          single.filter((p) => p.flow < 0 && !p.fixed),
          charge,
        ),
    )
    const potSavings = sum(plannedPots(m), (p) => potRate(p, m))
    const saving = round(
      sum([...savingByAccount.values()], (v) => v) + unassignedSaving + business(plan, m, project).tax,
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
    const bookedFlows = flows.filter((e) => e.booked)
    const inflow = sum(
      bookedFlows.filter((e) => e.flow > 0),
      (e) => e.flow,
    )
    const outflow = sum(
      bookedFlows.filter((e) => e.flow < 0),
      (e) => -e.flow,
    )
    const actualIncome = sum(
      actualList.filter((e) => e.flow > 0),
      (e) => e.flow,
    )
    const actualFixed = sum(
      actualList.filter((e) => e.flow < 0 && e.fixed),
      charge,
    )
    const actualVariable = sum(
      actualList.filter((e) => e.flow < 0 && !e.fixed),
      charge,
    )
    const actualSaving = sum(actualList, (e) =>
      e.type === 'Rücklage' || e.type === 'Wertpapierkauf'
        ? e.amount
        : e.allocation === 'Spartopf' || (e.allocation === 'Konto' && saveAccount(e.destination))
          ? allocated(e)
          : sum([...splitAmount(e.amount, e.shares)], ([key, value]) => (saveAccount(key) ? value : 0)),
    )
    const coverage = new Map(plan.pots.map((p) => [p.id, openingPots?.get(p.id) ?? p.amount]))
    // The current forecast starts from the booked balance. Restore this month's withdrawals
    // before distributing the available reserve across all planned payments.
    if (openingPots) {
      for (const e of actualList) {
        if (e.type !== 'Ausgabe') continue
        for (const part of e.funding)
          if (part.type === 'Rücklagen')
            coverage.set(part.pot, round((coverage.get(part.pot) ?? 0) + (part.amount ?? e.amount)))
        if (e.pot) {
          const pot = plan.pots.find((p) => p.id === e.pot)
          if (pot) coverage.set(e.pot, Math.min(pot.amount, (coverage.get(e.pot) ?? 0) + e.amount))
        }
      }
    }
    for (const p of plannedPots(m)) {
      if (p.automatic) coverage.set(p.id, Math.min(p.target, (coverage.get(p.id) ?? 0) + potRate(p, m)))
    }
    function coveredExpenses(entries: typeof plannedList, available: Map<string, number>, planned: boolean) {
      let total = 0
      // Explicit funding is already excluded from the budget. It cannot cover another expense.
      for (const entry of entries)
        for (const part of entry.funding)
          if (part.type === 'Rücklagen')
            available.set(
              part.pot,
              Math.max(0, round((available.get(part.pot) ?? 0) - (part.amount ?? entry.amount))),
            )
      for (const entry of entries) {
        if (entry.type !== 'Ausgabe' || !entry.pot) continue
        const pot = plan.pots.find((p) => p.id === entry.pot)
        if (!pot) continue
        const balance = available.get(pot.id) ?? 0
        const covered =
          planned && pot.automatic && entry.interval !== 'Einmalig'
            ? Math.min(entry.amount, pot.target / paymentInterval(entry))
            : Math.min(entry.amount, balance)
        total += covered
        available.set(pot.id, Math.max(0, round(balance - covered)))
      }
      return round(total)
    }
    const funded = coveredExpenses(plannedList, coverage, true)
    const paidFunded = coveredExpenses(actualList, new Map(plan.pots.map((p) => [p.id, p.amount])), false)
    const actualFree = round(actualIncome - actualFixed - actualVariable - actualSaving + paidFunded)
    const withdrawals = sum(
      list.filter((e) => e.type === 'Entnahme'),
      (e) => e.amount,
    )
    const paid = {
      ...fundingSummary(actualList),
      inflow,
      outflow,
      income: actualIncome,
      fixed: actualFixed,
      variable: actualVariable,
      saving: actualSaving,
      credit: sum(
        actualList.filter((e) => e.source === 'loan'),
        (e) => e.amount,
      ),
      free: actualFree,
    }
    return {
      income,
      savingByAccount,
      categories,
      purchases,
      ...fundingSummary(single),
      paid,
      potSavings,
      withdrawals,
      funded: round(funded),
      paidFunded: round(paidFunded),
      potential: Math.max(0, round(income - fixed - variable - saving + funded)),
      fixed,
      variable,
      saving,
      credit,
      bonus,
      special,
      free: round(income - fixed - variable - saving + funded),
      actual: round(inflow - outflow),
    }
  }
  const debt = (date: string, project = false, loanId?: string) =>
    sum(loans, ({ loan, rows }) => {
      if (loanId && loan.id !== loanId) return 0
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
    holdings: Map<string, number>,
    e: ReturnType<typeof events>[number],
  ) => {
    const active = (key: string) =>
      balances.has(key) && accounts.some((a) => a.id === key && a.date <= e.date)
    if (e.source === 'payout' && purchaseLoans.some((l) => l.id === e.id)) return
    if (e.funding.length) {
      const { parts, budget } = allocation(e)
      if (budget && active(e.account)) balances.set(e.account, round(balances.get(e.account)! - budget))
      for (const part of parts) {
        if (part.type === 'Kredit') continue
        const key = fundingAccount(plan, part)
        if (!key || !active(key)) continue
        balances.set(key, round(balances.get(key)! - part.amount))
        if (part.type === 'Rücklagen')
          pots.set(part.pot, Math.max(0, round((pots.get(part.pot) ?? 0) - part.amount)))
      }
      return
    }
    const account = e.account
    if (!active(account)) return
    if (e.type === 'Abgleich' && e.correction) {
      balances.set(account, round(e.correction.after))
      return
    }
    const pot = plan.pots.find((p) => p.id === (e.pot || (e.allocation === 'Spartopf' ? e.destination : '')))
    const destination = e.destination || (e.type === 'Rücklage' ? pot?.account : '') || ''
    if (['Umbuchung', 'Rücklage', 'Entnahme'].includes(e.type) && !active(destination)) return
    if (
      pot &&
      ['Rücklage', 'Entnahme'].includes(e.type) &&
      (!active(pot.account) || pot.account !== (e.type === 'Rücklage' ? destination : account))
    )
      return
    const assigned = e.allocation === 'Spartopf' ? allocated(e) : e.type === 'Rücklage' ? e.amount : 0
    const release = e.type === 'Entnahme' || e.type === 'Ausgabe' ? e.amount : 0
    if (pot && active(pot.account) && (assigned || release))
      pots.set(pot.id, Math.max(0, round((pots.get(pot.id) ?? 0) + assigned - release)))
    const add = (id: string, v: number) => {
      if (v) balances.set(id, round(balances.get(id)! + v))
    }
    if (e.type === 'Wertpapierkauf') {
      add(account, -e.amount - e.fee)
      holdings.set(e.destination, round((holdings.get(e.destination) || 0) + e.amount))
      return
    }
    if (e.type === 'Entnahme' || e.type === 'Rücklage') {
      if (account !== destination) {
        add(account, -e.amount)
        add(destination, e.amount)
      }
      return
    }
    if (e.type === 'Umbuchung') {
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
      const cashShares = e.type === 'Einnahme' ? splitAmount(e.amount, e.shares) : new Map<string, number>()
      for (const key of cashShares.keys()) if (!active(key)) cashShares.delete(key)
      const distributed = sum([...cashShares.values()], (v) => v)
      add(account, e.flow - routed - distributed)
      for (const [key, value] of cashShares) add(key, value)
      if (dest) add(dest, routed)
    }
  }
  const valuation = (
    balances: Map<string, number>,
    pots: Map<string, number>,
    assetBalances: Map<string, number>,
    pensionCapital: number,
    debtValue: number,
  ) => {
    const totals = savingTotals(plan, balances, pots)
    const assets = sum([...assetBalances.values()], (value) => value)
    const gross = round(totals.cash + assets + pensionCapital)
    return {
      ...totals,
      balances: new Map(balances),
      pots: new Map(pots),
      assetBalances,
      assets,
      debt: debtValue,
      pensionCapital,
      gross,
      net: round(gross - debtValue),
    }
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
    const holdings = new Map<string, number>()
    for (let i = 0; i <= index(date) - index(from); i++) {
      for (const e of events(month(shift(from, i)))) {
        if (e.date < from || e.date > date) continue
        apply(balances, pots, holdings, e)
      }
    }
    const assetBalances = new Map(
      plan.assets
        .filter((a) => a.type !== 'Guthaben' && a.date <= date && (!a.end || a.end > date || !saleDone(a)))
        .map((a) => [a.id, round(a.amount + (holdings.get(a.id) ?? 0))]),
    )
    const pensionCapital = date < current ? 0 : sum(plan.retirement, (p) => p.amount)
    return { ...valuation(balances, pots, assetBalances, pensionCapital, debt(date)), holdings }
  }
  return { loans, events, budget, debt, investments, snapshot, apply, hasHistory, plannedPots, valuation }
}

export function forecast(plan: Plan, count: number, through?: string) {
  return projectMonths(plan, ledger(plan), count, through)
}

function projectMonths(plan: Plan, book: ReturnType<typeof ledger>, count: number, through?: string) {
  const now = today()
  const initial = book.snapshot(now)
  const balances = new Map(initial.balances)
  const pots = new Map(initial.pots)
  const holdings = new Map(initial.holdings)
  const values = new Map(plan.retirement.map((p) => [p.id, p.amount]))
  let cost = 0
  const rows = []
  for (let i = 0; i < count; i++) {
    const monthEnd = endOf(shift(now, i))
    const date = through && through < monthEnd ? through : monthEnd,
      m = month(date)
    const fullMonth = monthEnd === date
    const budget = book.budget(m, true, pots)
    if (i === 0 && plan.closed.includes(m)) {
      rows.push({
        ...budget,
        ...initial,
        date: now,
        cost: 0,
        realNet: initial.net,
        pension: 0,
        burden: round(budget.fixed + budget.variable),
      })
      continue
    }
    const future = book.events(m, true).filter((e) => !e.booked && e.date <= date)
    const deposits = plan.assets.filter(
      (a) => a.type === 'Guthaben' && a.date > now && a.date.startsWith(m) && a.date <= date,
    )
    for (const a of deposits) balances.set(a.id, a.amount)
    if (i > 0 && fullMonth)
      for (const a of plan.assets) {
        if (holdings.has(a.id))
          holdings.set(a.id, round(holdings.get(a.id)! * (1 + a.growth / 100) ** (1 / 12)))
      }
    if (i > 0 && fullMonth) {
      for (const a of plan.assets.filter((a) => a.type === 'Guthaben' && month(a.date) < m && a.growth)) {
        const balance = balances.get(a.id) || 0
        balances.set(a.id, round(balance * (1 + a.growth / 100) ** (1 / 12)))
      }
    }
    for (const p of plan.pots)
      if (p.start && p.start > now && p.start.startsWith(m) && p.start <= date) pots.set(p.id, p.amount)
    let reduction = 0
    for (const p of book.plannedPots(m)) {
      if (!fullMonth || (!i && !p.automatic && (!p.start || p.start < now))) continue
      const current = pots.get(p.id) ?? 0
      const rate = p.annual && p.deadline && m > month(p.deadline) ? potRate(p, m, current) : potRate(p, m)
      if (p.annual && p.deadline && m > month(p.deadline)) {
        const change = rate - potRate(p, m)
        budget.saving = round(budget.saving + change)
        budget.free = round(budget.free - change)
        budget.potential = Math.max(0, budget.free)
        if (p.account)
          budget.savingByAccount.set(p.account, round((budget.savingByAccount.get(p.account) ?? 0) + change))
      }
      const applied = p.automatic ? Math.min(rate, Math.max(0, p.target - current)) : rate
      reduction += rate - applied
      if (rate !== applied && p.account)
        budget.savingByAccount.set(
          p.account,
          round((budget.savingByAccount.get(p.account) ?? 0) - rate + applied),
        )
      const source = p.sourceAccount || p.account
      const ready = [source, p.account].every(
        (id) => balances.has(id) && plan.assets.some((a) => a.id === id && a.date <= date),
      )
      if (ready && source !== p.account) {
        balances.set(source, round(balances.get(source)! - applied))
        balances.set(p.account, round(balances.get(p.account)! + applied))
      }
      if (ready) pots.set(p.id, round(current + applied))
    }
    if (reduction) {
      budget.saving = round(budget.saving - reduction)
      budget.free = round(budget.free + reduction)
      budget.potential = Math.max(0, budget.free)
    }
    for (const e of future) book.apply(balances, pots, holdings, e)
    const benefitsThisMonth = benefits(plan, m).map((b) => (balances.has(b.p.account) ? b : { ...b, own: 0 }))
    const pensionCapital = fullMonth
      ? advanceRetirement(values, benefitsThisMonth)
      : sum([...values.values()], (v) => v)
    const pension = sum(benefitsThisMonth, (b) => b.pension)
    const assetBalances = new Map(
      plan.assets
        .filter((a) => a.type !== 'Guthaben' && a.date <= date && (!a.end || a.end > date))
        .map((a) => {
          const months = Math.max(0, index(date) - Math.max(index(now), index(a.date)))
          return [a.id, round(a.amount * (1 + a.growth / 100) ** (months / 12) + (holdings.get(a.id) ?? 0))]
        }),
    )
    const state = book.valuation(balances, pots, assetBalances, pensionCapital, book.debt(date, true))
    const installments = book.loans.flatMap((l) =>
      l.rows.filter(
        (r) => r.date.startsWith(m) && future.some((e) => e.source === 'loan' && e.id === l.loan.id),
      ),
    )
    cost = round(cost + sum(installments, (r) => r.fee + r.interest))
    const realNet = round(state.net / (1 + plan.profile.inflation / 100) ** (i / 12))
    rows.push({
      ...budget,
      date,
      ...state,
      cost,
      realNet,
      pension,
      burden: round(budget.fixed + budget.variable),
    })
  }
  return rows
}

export function checkFunding(plan: Plan, payment: Payment) {
  const { parts, wealth } = allocation({ ...payment, amount: share(payment) })
  if (!wealth) return
  const base = { ...plan, payments: plan.payments.filter((p) => p.id !== payment.id) }
  const date = payment.date
  const balance =
    date < today() || isBooked(payment, date)
      ? ledger(base).snapshot(date)
      : forecast(base, index(date) - index(today()) + 1, date).at(-1)!
  const available = new Map(balance.freeBalances)
  const reserves = new Map(balance.pots)
  const cash = new Map(balance.balances)
  for (const part of parts) {
    if (part.type === 'Kredit') continue
    const account = fundingAccount(plan, part)!
    const value = part.type === 'Rücklagen' ? reserves.get(part.pot) : available.get(account)
    if ((value ?? 0) < part.amount || (cash.get(account) ?? 0) < part.amount)
      throw Error('Der verfügbare Betrag im gewählten Konto oder Spartopf reicht am Zahlungstag nicht aus.')
    cash.set(account, round(cash.get(account)! - part.amount))
    if (part.type === 'Rücklagen') reserves.set(part.pot, round(value! - part.amount))
    else available.set(account, round(value! - part.amount))
  }
}

export function outlookPlan(plan: Plan, mode: Data['outlook']) {
  if (mode === 'Alle') return plan
  return {
    ...plan,
    payments: plan.payments.filter(
      (p) => p.status === 'Bestätigt' || (mode === 'Erwartet' && p.status !== 'Hypothetisch'),
    ),
    jobs: plan.jobs.filter((j) => !j.open || mode === 'Erwartet'),
    retirement: plan.retirement,
  }
}
export function planForecast(data: Data, count: number, plan = data.plan) {
  const first = month(planningDay(data))
  return monthRows(
    outlookPlan(plan, data.outlook),
    Array.from({ length: count }, (_, i) => month(shift(first, i))),
  )
}
export function atDate(data: Data) {
  const date = data.actual ? today() : planningDay(data)
  const book = ledger(data.plan)
  const projected = !data.actual && date > today()
  const snap = projected
    ? forecast(outlookPlan(data.plan, data.outlook), index(date) - index(today()) + 1, date).at(-1)!
    : book.snapshot(date)
  return { date, snap, projected, known: projected || book.hasHistory(date) }
}
export function monthRows(plan: Plan, months: string[]) {
  return monthTimeline(plan, months).rows
}

export function monthTimeline(plan: Plan, months: string[]) {
  const book = ledger(plan)
  const now = today()
  const projected = projectMonths(plan, book, Math.max(0, index(months.at(-1)!) - index(now) + 1))
  const rows = months.map((m) => {
    const offset = index(m) - index(now)
    if (offset >= 0 && !(offset === 0 && plan.closed.includes(m)))
      return { ...projected[offset], estimated: true, known: true }
    const date = offset === 0 ? now : endOf(m)
    const snapshot = book.snapshot(date)
    const budget = book.budget(m, true)
    return {
      ...budget,
      ...snapshot,
      cost: 0,
      pension: 0,
      realNet: snapshot.net,
      burden: round(budget.fixed + budget.variable),
      date,
      estimated: false,
      known: book.hasHistory(date),
    }
  })
  const first = months[0]
  const offset = index(first) - index(now)
  const start = offset === 0 ? now : first + '-01'
  const firstAccount = plan.assets
    .map((a) => a.date)
    .filter((d) => d.startsWith(first))
    .sort()[0]
  const date = !book.hasHistory(start) && firstAccount ? firstAccount : start
  if (!offset && date === now) {
    return { rows, opening: { ...book.snapshot(now), date, known: book.hasHistory(now), estimated: false } }
  }
  const previous =
    offset > 0 ? projected[offset - 1] : book.snapshot(offset === 0 ? now : endOf(shift(first, -1)))
  const balances = new Map(previous.balances)
  const assets = new Map(previous.assetBalances)
  const pots = new Map(previous.pots)
  for (const a of plan.assets) {
    if (a.date !== date) continue
    if (a.type === 'Guthaben') balances.set(a.id, a.amount)
    else assets.set(a.id, a.amount)
  }
  for (const p of plan.pots) if (p.start === date) pots.set(p.id, p.amount)
  const opening = book.valuation(balances, pots, assets, previous.pensionCapital, previous.debt)
  const estimated = offset > 0 && book.hasHistory(endOf(shift(first, -1)))
  return { rows, opening: { ...opening, date, known: book.hasHistory(date), estimated } }
}

export function vehicleScenario(plan: Plan, c: Car, date: string): Scenario {
  const copy = structuredClone(plan)
  const costs = carCosts(c, c.years, date)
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
  for (const cost of c.costs || [])
    if (cost.date >= date)
      copy.payments.push({
        ...newPayment(),
        name: cost.name,
        date: cost.date,
        account: c.account,
        amount: cost.amount,
        category: 'Auto',
        interval: 'Einmalig',
        status: 'Hypothetisch',
        fixed: false,
      })
  return { ...copy, id: id(), name: (c.name + ' · ' + date).slice(0, 100) }
}
