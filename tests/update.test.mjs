import test from 'node:test'
import assert from 'node:assert/strict'
import {
  today,
  month,
  shift,
  empty,
  newAsset,
  newPot,
  newPurchase,
  newPayment,
  newGoal,
  newLoan,
} from '../src/model.ts'
import { ledger, forecast, monthRows, checkFunding } from '../src/finance.ts'
import { purchasePlan, purchaseCheck, goalProgress } from '../src/targets.ts'
import { potRate, requiredRate } from '../src/savings.ts'
import { validate, backup, restore } from '../src/storage.ts'
import { assignAccounts, unassigned } from '../src/assignment.ts'

const now = today()
const date = (n) => shift(now, n)
const pay = (amount, type, fields = {}) => ({
  ...newPayment(),
  name: type,
  type,
  amount,
  date: now,
  ...fields,
})
const plan = () => {
  const p = empty().plan
  p.assets = [
    { ...newAsset(), name: 'Giro', amount: 5000 },
    { ...newAsset(), name: 'Sparen', amount: 1000, accountType: 'Tagesgeld', purpose: 'Freie Ersparnisse' },
  ]
  return p
}
test('Monthly account statements reconcile independent salaries, overrides, purchases and transfers', () => {
  const p = plan()
  const [giro, savings] = p.assets
  const a = pay(3000, 'Einnahme', {
    name: 'Arbeitgeber A',
    category: 'Gehalt',
    account: giro.id,
    changes: [{ date: date(2), monthly: 3200 }],
  })
  const b = pay(700, 'Einnahme', { name: 'Arbeitgeber B', category: 'Gehalt', account: giro.id })
  const saving = pay(400, 'Rücklage', { account: giro.id, destination: savings.id })
  p.payments = [
    a,
    b,
    saving,
    pay(1200, 'Ausgabe', { name: 'Miete', account: giro.id }),
    pay(2750, 'Einnahme', {
      name: a.name,
      category: 'Gehalt',
      account: giro.id,
      interval: 'Einmalig',
      booked: true,
    }),
    pay(325, 'Rücklage', {
      date: date(1),
      original: saving.id,
      originalDate: date(1),
      planned: 400,
      account: giro.id,
      destination: savings.id,
      interval: 'Einmalig',
    }),
    pay(600, 'Ausgabe', {
      date: date(1),
      interval: 'Einmalig',
      funding: [{ type: 'Sparguthaben', account: savings.id }],
    }),
    pay(80, 'Umbuchung', { date: date(2), interval: 'Einmalig', account: savings.id, destination: giro.id }),
    pay(250, 'Einnahme', {
      date: date(2),
      interval: 'Einmalig',
      category: 'Gehalt',
      account: giro.id,
      name: a.name,
      additionalSalary: true,
    }),
    pay(99, 'Ausgabe', { name: 'Ohne Konto', interval: 'Einmalig', date: date(1) }),
  ]
  const original = structuredClone(p)
  const rows = monthRows(p, [now, date(1), date(2)].map(month))
  assert.deepEqual(
    rows.map((r) => r.income),
    [3450, 3700, 4150],
  )
  assert.deepEqual(
    rows.map((r) => r.saving),
    [400, 325, 400],
  )
  assert.deepEqual(
    rows.map((r) => r.balances.get(giro.id)),
    [6850, 9025, 11655],
  )
  assert.deepEqual(
    rows.map((r) => r.balances.get(savings.id)),
    [1400, 1125, 1445],
  )
  assert.equal(rows[0].paid.income, 2750)
  assert.equal(rows[1].warnings.length, 1)
  assert.match(rows[1].warnings[0], /Ohne Konto/)
  for (const [i, row] of rows.entries()) {
    for (const account of p.assets) {
      const start = row.openingBalances.get(account.id)
      const changes = row.movements.filter((entry) => entry.account === account.id)
      assert.equal(start, i ? rows[i - 1].balances.get(account.id) : account.amount)
      assert.equal(
        start + changes.reduce((value, entry) => value + entry.amount, 0),
        row.balances.get(account.id),
      )
    }
  }
  assert.deepEqual(p, original)
})
test('A booked salary stays in the account when a matching single entry is still open', () => {
  const p = plan()
  const account = p.assets[0].id
  const regular = pay(3000, 'Einnahme', { name: 'Gehalt', account, bookedUntil: now })
  const single = pay(2500, 'Einnahme', { name: 'Gehalt', account, interval: 'Einmalig' })
  p.payments = [regular, single]
  assert.equal(ledger(p).snapshot(now).cash, 9000)
  assert.equal(forecast(p, 1)[0].cash, 9000)
  single.booked = true
  assert.equal(ledger(p).snapshot(now).cash, 8500)
  single.additionalSalary = true
  assert.equal(ledger(p).snapshot(now).cash, 11500)
})
test('A confirmed bank balance prevents replay of earlier open income in the next forecast', () => {
  const p = plan()
  const [giro] = p.assets
  p.payments = [
    pay(2000, 'Einnahme', { account: giro.id, name: 'Gehalt', category: 'Gehalt' }),
    pay(2000, 'Abgleich', {
      account: giro.id,
      interval: 'Einmalig',
      booked: true,
      correction: { before: 5000, after: 7000 },
    }),
  ]
  const rows = forecast(p, 2)
  assert.equal(rows[0].balances.get(giro.id), 7000)
  assert.equal(rows[1].balances.get(giro.id), 9000)
  assert.equal(rows[0].movements.length, 1)
  assert.equal(rows[0].movements[0].group, 'Kontostandsabgleich')
  assert.match(rows[0].warnings[0], /Kontostandsabgleich/)
})
test('Unassigned payments affect the budget only, with zero, one or several accounts', () => {
  for (const count of [0, 1, 2]) {
    const p = plan()
    p.assets = p.assets.slice(0, count)
    p.defaultAccount = p.assets[0]?.id || ''
    p.payments = [
      pay(2800, 'Einnahme', { booked: true }),
      pay(1400, 'Ausgabe', { booked: true }),
      pay(100, 'Einnahme', { date: date(1), interval: 'Einmalig' }),
    ]
    const book = ledger(p)
    const actual = book.snapshot(now)
    const row = forecast(p, 2)[1]
    assert.equal(book.budget(month(now)).paid.free, 1400)
    assert.equal(row.free, 1500)
    for (const view of [actual, row]) {
      assert.equal(view.balances.size, count)
      assert.equal(view.balances.has(''), false)
      assert.equal(view.cash, [0, 5000, 6000][count])
      assert.equal(view.net, view.cash)
      assert.equal(view.savings, count === 2 ? 1000 : 0)
    }
  }
})
test('Single and bulk assignment preserve the series, exceptions, budget and backup', async () => {
  const data = empty()
  const p = (data.plan = plan())
  const [a, b] = p.assets
  p.defaultAccount = a.id
  const series = pay(400, 'Einnahme', { bookedUntil: now, skipped: [date(1)] })
  p.payments = [
    series,
    pay(100, 'Ausgabe', { interval: 'Einmalig', booked: true }),
    pay(50, 'Ausgabe', { account: b.id }),
  ]
  const original = structuredClone(p)
  const one = assignAccounts(p, [series.id], a.id, '')
  assert.equal(ledger(one).snapshot(now).cash, 6400)
  assert.equal(unassigned(one).length, 1)
  assert.deepEqual(p, original)
  data.plan = assignAccounts(
    p,
    unassigned(p).map((x) => x.id),
    a.id,
    '',
  )
  assert.equal(unassigned(data.plan).length, 0)
  assert.equal(ledger(data.plan).snapshot(now).cash, 6300)
  assert.equal(forecast(data.plan, 2)[1].cash, 6200)
  assert.equal(data.plan.payments[2].account, b.id)
  assert.deepEqual(data.plan.payments[0].skipped, series.skipped)
  assert.deepEqual(await restore(await backup(data, ''), ''), data)
  assert.throws(() => assignAccounts(p, [series.id], 'missing', ''))
  assert.throws(() => assignAccounts(p, [series.id, p.payments[2].id], a.id, ''))
  assert.deepEqual(p, original)
})
test('A later assignment respects opening and reconciliation dates, including same-day transactions', () => {
  const p = plan()
  const a = p.assets[0]
  p.payments = [
    pay(100, 'Abgleich', {
      booked: true,
      account: a.id,
      interval: 'Einmalig',
      correction: { before: 5000, after: 5100 },
    }),
    pay(100, 'Einnahme', { booked: true, interval: 'Einmalig' }),
    pay(800, 'Ausgabe', { booked: true, date: date(-1), interval: 'Einmalig' }),
    pay(50, 'Ausgabe', { date: date(1), interval: 'Einmalig' }),
  ]
  const assigned = assignAccounts(
    p,
    unassigned(p).map((x) => x.id),
    a.id,
    '',
  )
  assert.equal(ledger(assigned).snapshot(now).balances.get(a.id), 5100)
  assert.equal(forecast(assigned, 2)[1].balances.get(a.id), 5050)
  assert.equal(ledger(assigned).budget(month(now)).paid.income, 100)
})
test('Partial savings assignments never create money, even with split income or unlinked pots', () => {
  const p = plan()
  const [a, b] = p.assets
  const deposit = pay(400, 'Rücklage', { destination: b.id, booked: true, interval: 'Einmalig' })
  p.payments = [deposit, pay(800, 'Einnahme', { shares: [{ account: b.id, percent: 50 }] })]
  p.pots = [{ ...newPot(), name: 'Frei', amount: 1200, target: 2000 }]
  const before = forecast(p, 1)[0]
  assert.equal(before.savings, 1000)
  assert.equal(before.reserve, 0)
  assert.equal(before.cash, 6000)
  const assigned = assignAccounts(p, [deposit.id], a.id, '')
  const after = forecast(assigned, 1)[0]
  assert.equal(after.balances.get(a.id), 4600)
  assert.equal(after.balances.get(b.id), 1400)
  assert.equal(after.cash, 6000)
  assert.equal(after.savings, 1400)
})
test('Automatic deposits debit the source and credit the target exactly once', () => {
  const p = plan()
  const [a, b] = p.assets
  p.pots = [{ ...newPot(), name: 'Urlaub', account: b.id, sourceAccount: a.id, monthly: 200, target: 2000 }]
  const row = forecast(p, 2)[1]
  assert.equal(row.balances.get(a.id), 4800)
  assert.equal(row.balances.get(b.id), 1200)
  assert.equal(row.cash, 6000)
  assert.equal(row.savings, 1200)
  assert.equal(row.reserve, 200)
})
test('A savings purchase reduces assets once, but only the cash flow reflects the full expense', () => {
  const p = plan()
  const [giro, savings] = p.assets
  p.payments = [
    pay(2300, 'Einnahme', { account: giro.id, booked: true, interval: 'Einmalig' }),
    pay(1100, 'Ausgabe', { account: giro.id, booked: true, interval: 'Einmalig' }),
    pay(600, 'Ausgabe', {
      booked: true,
      interval: 'Einmalig',
      category: 'Anschaffung',
      funding: [{ type: 'Sparguthaben', account: savings.id }],
    }),
  ]
  const book = ledger(p)
  const r = forecast(p, 1)[0]
  assert.equal(r.free, 1200)
  assert.equal(r.paid.free, 1200)
  assert.equal(r.wealthPurchases, 600)
  assert.equal(r.paid.wealthPurchases, 600)
  assert.equal(r.paid.outflow, 1700)
  assert.equal(r.actual, 600)
  assert.equal(r.balances.get(giro.id), 6200)
  assert.equal(r.balances.get(savings.id), 400)
  assert.equal(r.net, 6600)
  assert.equal(book.snapshot(now).net, r.net)
  assert.equal(unassigned(p).length, 0)
})
test('Mixed funding charges only the monthly remainder and accounts for credit and reserves exactly once', async () => {
  const data = empty()
  const p = (data.plan = plan())
  const [giro, savings] = p.assets
  const pot = { ...newPot(), name: 'Reise', account: savings.id, amount: 300, target: 500 }
  p.pots = [pot]
  const purchase = pay(2000, 'Ausgabe', {
    interval: 'Einmalig',
    account: giro.id,
    booked: true,
    split: 'Prozent',
    share: 50,
    fixed: false,
    funding: [
      { type: 'Sparguthaben', account: savings.id, amount: 300 },
      { type: 'Rücklagen', pot: pot.id, amount: 200 },
      { type: 'Kredit', account: giro.id, amount: 400, months: 4, rate: 0, paid: [] },
    ],
  })
  p.payments = [purchase]
  checkFunding(p, purchase)
  const [a, b, , , last] = forecast(p, 5)
  assert.equal(a.free, -100)
  assert.equal(a.paid.free, -100)
  assert.equal(a.wealthPurchases, 500)
  assert.equal(a.financed, 400)
  assert.equal(a.paid.outflow, 1000)
  assert.equal(a.paid.inflow, 400)
  assert.equal(a.actual, -600)
  assert.equal(a.balances.get(giro.id), 4900)
  assert.equal(a.balances.get(savings.id), 500)
  assert.equal(a.pots.get(pot.id), 100)
  assert.equal(a.bound, 100)
  assert.equal(a.debt, 400)
  assert.equal(a.net, 5000)
  assert.equal(b.credit, 100)
  assert.equal(b.free, -100)
  assert.equal(b.debt, 300)
  assert.equal(b.net, 5000)
  assert.equal(last.debt, 0)
  assert.equal(last.cash, 5000)
  assert.equal(ledger(p).snapshot(now).net, 5000)
  assert.deepEqual(await restore(await backup(data, 'Test'), 'Test'), data)
  assert.throws(() => validate({ ...data, plan: { ...p, pots: [] } }))
  purchase.funding[0].amount = 500
  assert.throws(() => validate(data))
})
test('Credit financing starts with the purchase and only repayments burden the monthly budget', () => {
  const p = plan()
  const account = p.assets[0].id
  const expense = pay(1200, 'Ausgabe', {
    interval: 'Einmalig',
    date: date(1),
    funding: [{ type: 'Kredit', account, months: 12, rate: 12, paid: [] }],
  })
  p.payments = [expense]
  const [before, purchase, firstRate] = forecast(p, 3)
  assert.equal(before.debt, 0)
  assert.equal(purchase.debt, 1200)
  assert.equal(purchase.cash, 6000)
  assert.equal(purchase.net, 4800)
  assert.equal(purchase.free, 0)
  assert.equal(purchase.paid.outflow, 0)
  assert.equal(firstRate.free, -firstRate.credit)
  assert.equal(firstRate.net, 4788)
  assert.equal(firstRate.balances.get(account), 5000 - firstRate.credit)
  assert.equal(ledger(p).snapshot(now).debt, 0)
  expense.date = date(-1)
  p.assets[0].date = expense.date
  expense.booked = true
  expense.funding[0].paid = [shift(expense.date, 1)]
  const actual = ledger(p).snapshot(now)
  assert.equal(actual.debt, firstRate.debt)
  assert.equal(actual.cash, firstRate.cash)
  assert.equal(forecast(p, 1)[0].cash, actual.cash)
})
test('Savings rates reach each account once before a future purchase, even after changing a rate', () => {
  const p = plan()
  const [giro, savings] = p.assets
  const second = { ...newAsset(), name: 'Zweites Sparkonto', amount: 0, purpose: 'Freie Ersparnisse' }
  p.assets.push(second)
  p.payments = [
    pay(100, 'Rücklage', {
      account: giro.id,
      destination: savings.id,
      bookedUntil: now,
      changes: [{ date: date(2), monthly: 150 }],
    }),
    pay(50, 'Rücklage', { account: giro.id, destination: second.id, end: date(1) }),
    pay(500, 'Ausgabe', {
      date: date(2),
      interval: 'Einmalig',
      funding: [{ type: 'Sparguthaben', account: savings.id }],
    }),
  ]
  const rows = forecast(p, 3)
  assert.deepEqual(
    rows.map((r) => r.balances.get(savings.id)),
    [1100, 1200, 850],
  )
  assert.deepEqual(
    rows.map((r) => r.balances.get(second.id)),
    [50, 100, 100],
  )
  assert.deepEqual(
    rows.map((r) => r.balances.get(giro.id)),
    [4850, 4700, 4550],
  )
  assert.deepEqual(
    rows.map((r) => r.free),
    [-150, -150, -150],
  )
  assert.deepEqual(
    rows.map((r) => r.net),
    [6000, 6000, 5500],
  )
  assert.equal(rows[2].paid.outflow, 0)
  assert.equal(ledger(p).snapshot(now).balances.get(savings.id), 1100)
})
test('Funding cannot reuse reserved balances or spend an unavailable pot', () => {
  const p = plan()
  const account = p.assets[1].id
  const pot = { ...newPot(), name: 'Zweck', account, amount: 700, target: 800 }
  p.pots = [pot]
  const expense = pay(400, 'Ausgabe', { interval: 'Einmalig', funding: [{ type: 'Sparguthaben', account }] })
  assert.throws(() => checkFunding(p, expense))
  expense.funding = [{ type: 'Rücklagen', pot: pot.id }]
  checkFunding(p, expense)
  p.payments = [{ ...expense, booked: true }]
  const row = forecast(p, 1)[0]
  assert.equal(row.paid.free, 0)
  assert.equal(row.pots.get(pot.id), 300)
  assert.equal(row.balances.get(account), 600)
  assert.equal(row.paid.outflow, 400)
  assert.throws(() => checkFunding(p, { ...expense, id: 'later' }))
  p.payments.push(pay(500, 'Ausgabe', { interval: 'Einmalig', booked: true, account, pot: pot.id }))
  const both = forecast(p, 1)[0]
  assert.equal(both.free, -200)
  assert.equal(both.paid.free, -200)
  assert.equal(both.paid.outflow, 900)
  assert.equal(both.balances.get(account), 100)
  assert.equal(both.pots.get(pot.id), 0)
})
test('Sparrate reduziert das freie Budget einmal und bleibt Vermögen', () => {
  const p = plan()
  const [a, b] = p.assets
  p.payments = [
    pay(2800, 'Einnahme', { account: a.id }),
    pay(1400, 'Ausgabe', { account: a.id }),
    pay(400, 'Rücklage', { account: a.id, destination: b.id }),
  ]
  const r = forecast(p, 1)[0]
  assert.deepEqual([r.income, r.fixed, r.variable, r.saving, r.free], [2800, 1400, 0, 400, 1000])
  assert.equal(r.cash, 7400)
  assert.equal(r.net, 7400)
  assert.equal(r.savings, 1400)
  assert.equal(r.balances.get(a.id), 6000)
  assert.equal(r.balances.get(b.id), 1400)
  assert.equal(ledger(p).snapshot(now).cash, 6000)
})
test('Eine verbuchte Sparzahlung mit Topf und Zielkonto zählt nur einmal', () => {
  const p = plan()
  const [a, b] = p.assets
  const pot = { ...newPot(), name: 'Urlaub', amount: 500, target: 3000, account: b.id, monthly: 200 }
  p.pots = [pot]
  p.payments = [pay(200, 'Rücklage', { account: a.id, pot: pot.id, interval: 'Einmalig', booked: true })]
  const r = forecast(p, 1)[0]
  assert.equal(r.saving, 200)
  assert.equal(r.paid.saving, 200)
  assert.equal(r.cash, 6000)
  assert.equal(r.savings, 1200)
  assert.equal(r.pots.get(pot.id), 700)
  assert.equal(r.bound, 700)
})
test('Umbuchungen zählen nicht zum Budget und Entnahmen reduzieren die Rücklagen', () => {
  const p = plan()
  const [a, b] = p.assets
  const pot = { ...newPot(), name: 'Urlaub', amount: 600, target: 1000, account: b.id }
  p.pots = [pot]
  p.payments = [
    pay(100, 'Umbuchung', { account: a.id, destination: b.id, booked: true, interval: 'Einmalig' }),
    pay(250, 'Entnahme', {
      account: b.id,
      pot: pot.id,
      destination: a.id,
      booked: true,
      interval: 'Einmalig',
    }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.cash, 6000)
  assert.equal(r.saving, 0)
  assert.equal(r.fixed, 0)
  assert.equal(r.pots.get(pot.id), 350)
  assert.equal(r.savings, 850)
})
test('Fällige Ausgabe löst die Zweckbindung und belastet nur einmal das Konto', () => {
  const p = plan()
  p.assets[1].amount = 1200
  const pot = { ...newPot(), name: 'Versicherung', target: 1200, amount: 1200, account: p.assets[1].id }
  p.pots = [pot]
  p.payments = [
    pay(600, 'Ausgabe', { pot: pot.id, account: pot.account, interval: 'Einmalig', booked: true }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.cash, 5600)
  assert.equal(r.bound, 600)
  assert.equal(r.paid.fixed, 600)
  assert.equal(r.paid.saving, 0)
})
test('Automatische Rücklage für jährliche Ausgabe mit Aufrundung und Neuberechnung', () => {
  const pot = { ...newPot(), amount: 200, target: 1200, deadline: date(5), automatic: true }
  assert.equal(potRate(pot, month(now)), 166.67)
  assert.equal(potRate({ ...pot, target: 1400 }, month(now)), 200)
  assert.equal(potRate(pot, month(date(6))), 0)
  assert.equal(requiredRate(1, 2, 3), 0.34)
})
test('Monatswechsel, Erhöhung, Pause und Ende ohne rückwirkende Änderungen', () => {
  const p = plan()
  p.payments = [
    pay(400, 'Rücklage', {
      changes: [
        { date: date(1), monthly: 700 },
        { date: date(2), monthly: 0 },
        { date: date(3), monthly: 350 },
      ],
      end: date(3),
    }),
  ]
  assert.deepEqual(
    forecast(p, 5).map((r) => r.saving),
    [400, 700, 0, 350, 0],
  )
  assert.equal(month(shift('2026-12-31', 1)), '2027-01')
  assert.equal(month(shift('2027-01-31', -1)), '2026-12')
})
test('Einzeltermin ersetzt Serie, Soll bleibt bei der Verbuchung erhalten', () => {
  const p = plan()
  const series = pay(200, 'Ausgabe', { account: p.assets[0].id, skipped: [now] })
  p.payments = [
    series,
    pay(150, 'Ausgabe', {
      account: series.account,
      interval: 'Einmalig',
      original: series.id,
      planned: 200,
      booked: true,
    }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.fixed, 200)
  assert.equal(r.paid.fixed, 150)
  assert.equal(r.cash, 5850)
  assert.equal(r.paid.saving, 0)
})
test('Vertragsänderung und Ende nutzen dieselbe Buchung', () => {
  const p = plan()
  p.payments = [
    pay(25, 'Ausgabe', {
      contract: { start: now, notice: 30, renew: false, notes: '' },
      changes: [{ date: date(1), monthly: 35 }],
      end: date(2),
    }),
  ]
  assert.deepEqual(
    forecast(p, 4).map((r) => r.fixed),
    [25, 35, 35, 0],
  )
  p.payments[0].contract.renew = true
  assert.deepEqual(
    forecast(p, 4).map((r) => r.fixed),
    [25, 35, 35, 35],
  )
})
test('Jahresrücklage endet centgenau bei Fälligkeit', () => {
  const p = plan()
  p.pots = [
    {
      ...newPot(),
      sourceAccount: p.assets[0].id,
      account: p.assets[1].id,
      name: 'Jahresbeitrag',
      target: 1200,
      amount: 200,
      automatic: true,
      deadline: date(5),
    },
  ]
  const rows = forecast(p, 7)
  assert.equal(rows[5].reserve, 1200)
  assert.equal(rows[5].cash, 6000)
  assert.equal(rows[5].balances.get(p.assets[1].id), 2000)
  assert.equal(rows[6].saving, 0)
  assert.equal(rows[5].saving, 166.65)
})
test('Zweckgebundene Konten und gebundene Anlagen werden vom freien Guthaben getrennt', () => {
  const p = plan()
  p.assets[0].purpose = 'Gebundenes Vermögen'
  p.assets[1].purpose = 'Zweckgebunden'
  p.pots = [{ ...newPot(), name: 'Reise', amount: 200, target: 450, account: p.assets[1].id }]
  const snap = ledger(p).snapshot(now)
  assert.equal(snap.available, 0)
  assert.equal(snap.bound, 1000)
  assert.equal(snap.locked, 5000)
  assert.equal(snap.net, 6000)
})
test('Purpose-bound accounts and emergency pots do not double count or exceed the actual balance', () => {
  const p = plan()
  const savings = p.assets[1]
  savings.purpose = 'Zweckgebunden'
  p.pots = [
    { ...newPot(), name: 'Reserve', account: savings.id, amount: 300, target: 500, emergency: true },
    { ...newPot(), name: 'Reise', account: savings.id, amount: 400, target: 900 },
  ]
  const r = ledger(p).snapshot(now)
  assert.equal(r.savings, 1000)
  assert.equal(r.emergency, 300)
  assert.equal(r.bound, 700)
  assert.equal(r.freeSavings, 300)
  assert.equal(r.available, 5300)
  assert.equal(r.freeBalances.get(savings.id), 300)
  p.pots[1].amount = 900
  const shortfall = ledger(p).snapshot(now)
  assert.equal(shortfall.shortfalls.get(savings.id), 200)
  assert.equal(shortfall.emergency, 100)
  assert.equal(shortfall.reserve, 1000)
  assert.equal(shortfall.available, 5100)
  assert.equal(shortfall.gross, 6000)
  assert.equal(shortfall.pots.get(p.pots[0].id), 300)
})
test('Kontostandsabgleich ohne Budgetwirkung, Folgemonat übernimmt Korrektur', () => {
  const p = plan()
  p.payments = [
    pay(70, 'Abgleich', {
      account: p.assets[0].id,
      interval: 'Einmalig',
      booked: true,
      correction: { before: 5000, after: 4930 },
    }),
  ]
  const r = forecast(p, 2)
  assert.equal(r[0].cash, 5930)
  assert.equal(r[1].cash, 5930)
  assert.equal(r[0].income + r[0].fixed + r[0].variable, 0)
})
test('Fehlende Historie und laufende Schätzung sind explizit getrennt', () => {
  const p = plan()
  const rows = monthRows(
    p,
    [-1, 0, 1].map((n) => month(date(n))),
  )
  assert.deepEqual(
    rows.map((r) => r.known),
    [false, true, true],
  )
  assert.deepEqual(
    rows.map((r) => r.estimated),
    [false, true, true],
  )
})
test('Tilgung senkt die Schuld; das Nettovermögen sinkt um die Zinsen', () => {
  const p = plan()
  p.loans = [
    {
      ...newLoan(),
      account: p.assets[0].id,
      name: 'Kredit',
      amount: 1200,
      rate: 12,
      months: 12,
      date: date(1),
    },
  ]
  const rows = forecast(p, 2)
  assert.equal(rows[0].net - rows[1].net, 12)
  assert.equal(rows[1].credit, rows[1].fixed)
})
test('Anschaffung bleibt isoliert; Verkauf und Finanzierung werden einmal erfasst', () => {
  const p = plan()
  const purchase = {
    ...newPurchase(),
    name: 'Reise',
    price: 3000,
    capital: 1000,
    sale: 500,
    trade: 500,
    date: date(1),
    months: 10,
    account: p.assets[0].id,
  }
  const original = structuredClone(p)
  const scenario = purchasePlan(p, purchase)
  const rows = forecast(scenario, 3)
  assert.equal(rows[1].cash, 5000)
  assert.equal(rows[1].debt, 1000)
  assert.equal(rows[2].credit, 100)
  assert.deepEqual(p, original)
  assert.equal(purchaseCheck(p, purchase).possible, false)
})
test('Meilenstein reagiert auf Sonderzahlung', () => {
  const p = plan()
  p.payments = [pay(500, 'Einnahme', { date: date(2), account: p.assets[1].id, interval: 'Einmalig' })]
  const result = goalProgress(p, { ...newGoal(), name: 'Sparziel', target: 1500 })
  assert.equal(month(result.reached), month(date(2)))
  assert.equal(result.missing, 500)
})
test('Migration von Version 2 und Verschlüsselung erhalten Szenarien und UI-Einstellungen', async () => {
  const data = empty()
  data.version = 2
  data.plan = plan()
  data.plan.payments = [pay(55, 'Ausgabe', { booked: true })]
  data.dark = true
  data.scenarios = [{ ...structuredClone(data.plan), id: 'copy', name: 'Kopie' }]
  const v2 = JSON.parse(JSON.stringify(data))
  for (const p of [v2.plan, ...v2.scenarios]) {
    for (const a of p.assets) {
      delete a.purpose
      delete a.symbol
    }
    delete p.goals
    delete p.closed
    delete p.budgets
  }
  delete v2.dashboard
  delete v2.hidden
  const migrated = validate(v2)
  assert.equal(migrated.version, 4)
  assert.equal(migrated.plan.assets[1].purpose, 'Freie Ersparnisse')
  assert.equal(migrated.scenarios[0].payments[0].amount, 55)
  assert.equal(migrated.dark, true)
  migrated.hidden = ['Konten']
  migrated.plan.closed = [month(now)]
  assert.deepEqual(await restore(await backup(migrated, 'Beispiel'), 'Beispiel'), migrated)
})
