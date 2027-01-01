import test from 'node:test'
import assert from 'node:assert/strict'
import {
  today,
  shift,
  month,
  newPayment,
  newLoan,
  newCar,
  newPot,
  newJob,
  newAsset,
  newRetirement,
  empty,
  round,
  sum,
} from '../src/model.ts'
import { schedule, carCosts, carLoan } from '../src/loans.ts'
import { ledger, forecast, share, occurrence, business, vehicleScenario, targetDate } from '../src/finance.ts'
import { backup, restore, validate } from '../src/storage.ts'
import { demo } from '../src/demo.ts'

const loan = { ...newLoan(), name: 'Test', date: '2027-01-31', amount: 12000, months: 12, rate: 6 }
const extra = { at: 3, interval: 'Einmalig', amount: 1500, full: false }
test('Annuity, principal and interest reconcile to the cent', () => {
  const s = schedule(loan)
  assert.equal(s.monthly, 1032.8)
  assert.equal(s.rows[0].interest, 60)
  assert.equal(s.rows[1].date, '2027-02-28')
  assert.equal(s.rows[2].date, '2027-03-31')
  assert.equal(s.rows.at(-1).balance, 0)
  assert.equal(
    sum(s.rows, (r) => r.principal),
    12000,
  )
  assert.equal(s.total, round(12000 + s.interest))
})
test('Zero interest, deposit, balloon and fees', () => {
  const s = schedule({ ...loan, down: 2000, rate: 0, balloon: 4000, fee: 90 })
  assert.equal(s.monthly, 500)
  assert.equal(s.rows.at(-1).final, 4000)
  assert.equal(s.total, 10090)
  assert.equal(s.cost, 90)
})
test('Manual payments and effective interest conversion', () => {
  const s = schedule({ ...loan, monthly: 800, interest: 'Effektivzins' })
  assert.equal(s.rows[0].interest, 58.41)
  assert.ok(s.rows.at(-1).final > 0)
  assert.throws(() => schedule({ ...loan, monthly: 50 }))
})
test('Recurring extras shorten term or reduce future rates', () => {
  const l = { ...loan, extras: [{ ...extra, interval: 'Quartalsweise' }] }
  const shorter = schedule(l)
  const smaller = schedule({ ...l, mode: 'Rate reduzieren' })
  assert.ok(shorter.rows.length < 12)
  assert.equal(shorter.rows[2].special, 1500)
  assert.equal(shorter.rows[5].special, 1500)
  assert.ok(smaller.rows[3].installment < smaller.monthly)
  assert.equal(
    sum(smaller.rows, (r) => r.principal),
    12000,
  )
  assert.ok(shorter.interest < schedule(loan).interest)
})
test('Full redemption never overpays', () => {
  const s = schedule({ ...loan, extras: [{ ...extra, full: true }] })
  assert.equal(s.rows.length, 3)
  assert.equal(s.rows[2].balance, 0)
  assert.equal(s.total, round(loan.amount + s.interest))
})
test('Round to cents and never accumulate floating point drift', () => {
  assert.equal(round(1.005), 1.01)
  assert.equal(
    sum(Array(1000).fill(0.01), (x) => x),
    10,
  )
  const s = schedule({ ...loan, rate: 0, amount: 10, months: 3 })
  assert.equal(s.total, 10)
  assert.equal(s.rows.at(-1).total, 3.34)
})
test('Months, leap years, end dates, skips and all intervals', () => {
  const p = { ...newPayment(), date: '2023-12-31', end: '2024-12-31' }
  assert.equal(occurrence(p, '2024-02'), '2024-02-29')
  assert.equal(occurrence(p, '2025-01'), '')
  assert.equal(occurrence({ ...p, skipped: ['2024-01-31'] }, '2024-01'), '')
  for (const [interval, months] of [
    ['Einmalig', 0],
    ['Monatlich', 1],
    ['Quartalsweise', 3],
    ['Halbjährlich', 6],
    ['Jährlich', 12],
  ]) {
    const next = month(shift(p.date, months))
    assert.ok(occurrence({ ...p, interval }, next))
    if (months !== 1) assert.equal(occurrence({ ...p, interval }, '2024-01'), '')
  }
})
test('Shared expenses are normalized only once', () => {
  const p = {
    ...newPayment(),
    date: '2026-01-01',
    bookedUntil: today(),
    amount: 600,
    interval: 'Quartalsweise',
    split: 'Prozent',
    share: 40,
  }
  assert.equal(share(p), 240)
  assert.equal(share({ ...p, split: 'Festbetrag', share: 50 }), 50)
  const book = ledger({ ...empty().plan, payments: [p] })
  assert.equal(book.budget('2026-02').fixed, 80)
  assert.equal(book.budget('2026-02').actual, 0)
  assert.equal(book.budget('2026-04').actual, -240)
})
test('Transfers, saving allocations and pots do not inflate assets or expenses', () => {
  const plan = empty().plan
  const p = { ...newPayment(), amount: 100 }
  plan.payments = [
    { ...p, type: 'Umbuchung' },
    { ...p, id: crypto.randomUUID(), type: 'Rücklage' },
  ]
  plan.pots = [{ ...newPot(), amount: 250, monthly: 50 }]
  plan.assets = [{ ...newAsset(), amount: 1000 }]
  const book = ledger(plan)
  assert.equal(book.snapshot(today()).net, 1000)
  assert.equal(book.budget(month(today())).saving, 150)
  assert.equal(book.budget(month(today())).free, -150)
})
test('Estimates excluded from real balance and included in forecast', () => {
  const plan = empty().plan
  plan.assets = [{ ...newAsset(), amount: 0 }]
  plan.payments = [
    { ...newPayment(), account: plan.assets[0].id, amount: 200, status: 'Geschätzt', interval: 'Einmalig' },
  ]
  assert.equal(ledger(plan).snapshot(today()).cash, 0)
  assert.equal(forecast(plan, 1)[0].cash, -200)
})
test('Future changes to savings rates adjust the goal date and forecast without a cash expense', () => {
  const plan = empty().plan
  const pot = {
    ...newPot(),
    target: 500,
    account: 'giro',
    monthly: 100,
    emergency: true,
    changes: [{ date: shift(today(), 2), monthly: 200 }],
  }
  plan.assets = [{ ...newAsset(), id: 'giro', amount: 500 }]
  plan.pots = [pot]
  const rows = forecast(plan, 4)
  assert.equal(targetDate(pot), shift(today(), 3))
  assert.equal(rows[3].emergency, 500)
  assert.equal(rows[3].cash, 500)
  assert.equal(rows[3].saving, 200)
})
test('Forecast changes income, stops expenses and pays off loans', () => {
  const plan = empty().plan
  const date = shift(today(), 1)
  plan.payments = [
    { ...newPayment(), amount: 300, type: 'Einnahme', end: today() },
    { ...newPayment(), amount: 500, date, type: 'Einnahme' },
    { ...newPayment(), amount: 100, end: today() },
  ]
  plan.loans = [{ ...loan, date, months: 2, rate: 0 }]
  const rows = forecast(plan, 4)
  assert.equal(rows[0].income, 300)
  assert.equal(rows[1].income, 500)
  assert.equal(rows[1].debt, 6000)
  assert.equal(rows[2].debt, 0)
  assert.equal(rows[3].fixed, 0)
  assert.equal(rows[3].free, 500)
})
test('Borrowing does not create wealth and principal is not an expense of net worth', () => {
  const plan = empty().plan
  plan.assets = [{ ...newAsset(), amount: 0 }]
  plan.loans = [{ ...loan, account: plan.assets[0].id, date: shift(today(), 2), rate: 0, payout: true }]
  const rows = forecast(plan, 4)
  assert.equal(rows[1].cash, 12000)
  assert.equal(rows[1].debt, 12000)
  assert.equal(rows[2].cash, 11000)
  assert.equal(rows[2].net, 0)
})
test('Investment sale releases cash exactly once', () => {
  const plan = empty().plan
  plan.assets = [
    { ...newAsset(), id: 'giro', amount: 0 },
    { ...newAsset(), account: 'giro', type: 'Aktien', amount: 1200, end: shift(today(), 1), sale: 1300 },
  ]
  const rows = forecast(plan, 3)
  assert.equal(rows[0].net, 1200)
  assert.equal(rows[1].assets, 0)
  assert.equal(rows[2].net, 1300)
})
test('Vehicle comparison counts depreciation, financing costs and maintenance once', () => {
  const c = {
    ...newCar(),
    price: 20000,
    capital: 3000,
    trade: 5000,
    rate: 0,
    years: 5,
    months: 60,
    residual: 10000,
    fuel: 100,
    insurance: 500,
  }
  assert.equal(carLoan(c, today()).down, 8000)
  assert.equal(carCosts(c).total, 18500)
  assert.equal(carCosts(c, 1).debt, 9600)
  assert.equal(carCosts({ ...c, keep: true }).debt, 0)
  assert.equal(carCosts({ ...c, method: 'Wertverlust pro Jahr', loss: 10 }, 2).residual, 16200)
})
test('Scenario copies are independent of each other and the live plan', () => {
  const data = demo()
  const live = structuredClone(data.plan)
  const s = vehicleScenario(data.plan, data.cars[1], shift(today(), 4))
  s.payments[0].amount = 100
  s.loans[0].extras.push(extra)
  assert.deepEqual(data.plan, live)
  assert.notEqual(s.payments[0].amount, data.scenarios[0].payments[0].amount)
  assert.equal(forecast(s, 240).length, 240)
})
test('A future vehicle loan starts on the purchase date and preserves opening wealth', () => {
  const plan = empty().plan
  plan.assets = [
    { ...newAsset(), amount: 10000 },
    { ...newAsset(), type: 'Fahrzeug', amount: 4000 },
  ]
  const car = { ...newCar(), account: plan.assets[0].id, price: 20000, capital: 3000, trade: 4000, rate: 4 }
  const rows = forecast(vehicleScenario(plan, car, shift(today(), 2)), 4)
  assert.equal(rows[1].debt, 0)
  assert.equal(rows[1].net, 14000)
  assert.equal(rows[2].debt, 13000)
  assert.equal(rows[2].cash, 7000)
  assert.equal(rows[2].net, 14000)
})
test('Business operating costs and pending payments', () => {
  const plan = empty().plan
  plan.jobs = [
    { ...newJob(), amount: 500 },
    { ...newJob(), type: 'Betriebsausgabe', amount: 100 },
    { ...newJob(), open: true, amount: 250 },
  ]
  assert.deepEqual(business(plan, month(today())), {
    income: 500,
    expense: 100,
    profit: 400,
    tax: 100,
    open: 250,
  })
  assert.equal(ledger(plan).budget(month(today())).free, 300)
})
test('Plain and encrypted backups round trip, reject wrong passwords and invalid data', async () => {
  const data = demo()
  assert.deepEqual(validate(data), data)
  assert.deepEqual(await restore(await backup(data, ''), ''), data)
  const encrypted = await backup(data, 'Testwort')
  assert.ok(!encrypted.includes('Girokonto'))
  assert.deepEqual(await restore(encrypted, 'Testwort'), data)
  await assert.rejects(restore(encrypted, 'Falsch'))
  await assert.rejects(restore('{}', ''))
  data.plan.jobs.push(data.plan.jobs[0])
  assert.throws(() => validate(data))
})
