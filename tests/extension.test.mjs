import test from 'node:test'
import assert from 'node:assert/strict'
import {
  today,
  shift,
  month,
  newPayment,
  newLoan,
  newPot,
  newAsset,
  newRetirement,
  empty,
  round,
} from '../src/model.ts'
import { ledger, forecast, vehicleScenario } from '../src/finance.ts'
import { restore, validate, backup } from '../src/storage.ts'
import { monthsToAge } from '../src/retirement.ts'

const now = today()
const inMonth = (n) => shift(now, n)
const account = (name, amount) => ({ ...newAsset(), name, date: inMonth(-3), amount })
const payment = (fields = {}) => ({
  ...newPayment(),
  name: 'Test',
  date: now,
  amount: 200,
  interval: 'Einmalig',
  ...fields,
})
const planWithAccounts = () => {
  const plan = empty().plan
  plan.assets = [account('A', 1000), account('B', 2000)]
  return plan
}
test('Independent opening dates, assigned flows and internal transfers', () => {
  const plan = planWithAccounts()
  const [a, b] = plan.assets
  b.date = inMonth(-1)
  plan.payments = [
    payment({ date: inMonth(-2), account: a.id, booked: true }),
    payment({ type: 'Einnahme', account: b.id, booked: true, amount: 500 }),
    payment({ type: 'Umbuchung', account: b.id, destination: a.id, booked: true, amount: 300 }),
    payment({
      type: 'Umbuchung',
      account: a.id,
      destination: b.id,
      interval: 'Monatlich',
      date: inMonth(1),
      end: inMonth(2),
      amount: 100,
    }),
  ]
  const book = ledger(plan)
  assert.equal(book.snapshot(inMonth(-2)).cash, 800)
  const balances = book.snapshot(now).balances
  assert.equal(balances.get(a.id), 1100)
  assert.equal(balances.get(b.id), 2200)
  const rows = forecast(plan, 4)
  assert.deepEqual(
    rows.map((r) => r.cash),
    [3300, 3300, 3300, 3300],
  )
  assert.equal(rows[2].balances.get(a.id), 900)
  assert.equal(rows[2].balances.get(b.id), 2400)
  assert.equal(rows[1].income, 0)
  assert.equal(rows[1].fixed, 0)
})
test('Savings allocation changes the pot without duplicating money', () => {
  const plan = planWithAccounts()
  const [a, b] = plan.assets
  const pot = { ...newPot(), name: 'Topf', account: b.id, amount: 300, target: 1000 }
  plan.pots = [pot]
  plan.payments = [
    payment({
      account: a.id,
      type: 'Einnahme',
      amount: 500,
      allocation: 'Spartopf',
      destination: pot.id,
      percent: 40,
      booked: true,
    }),
  ]
  const snap = ledger(plan).snapshot(now)
  assert.equal(snap.pots.get(pot.id), 500)
  assert.equal(snap.net, 3500)
  assert.equal(snap.available, 3000)
  assert.equal(snap.balances.get(b.id), 2200)
  assert.equal(snap.freeBalances.get(b.id), 1700)
  assert.equal(snap.balances.get(a.id), 1300)
  assert.equal(forecast(plan, 1)[0].reserve, 500)
})
test('Planned confirmed payments, expected and hypothetical events only affect forecasts', () => {
  const plan = planWithAccounts()
  plan.payments = ['Bestätigt', 'Erwartet', 'Hypothetisch'].map((status) =>
    payment({ status, account: plan.assets[0].id }),
  )
  const book = ledger(plan)
  assert.equal(book.snapshot(now).cash, 3000)
  assert.equal(book.budget(month(now), true).actual, 0)
  assert.equal(forecast(plan, 1)[0].cash, 2400)
  plan.payments[0].booked = true
  assert.equal(ledger(plan).snapshot(now).cash, 2800)
  assert.equal(forecast(plan, 1)[0].cash, 2400)
})
test('Income split to account, recurring bonuses, salary changes and fixed end date', () => {
  const plan = planWithAccounts()
  const [a, b] = plan.assets
  plan.payments = [
    payment({
      type: 'Einnahme',
      account: a.id,
      destination: b.id,
      allocation: 'Konto',
      percent: 25,
      amount: 400,
    }),
    payment({
      type: 'Einnahme',
      interval: 'Monatlich',
      account: a.id,
      amount: 1000,
      changes: [{ date: inMonth(2), monthly: 1300 }],
      end: inMonth(3),
    }),
    payment({
      type: 'Einnahme',
      account: a.id,
      interval: 'Quartalsweise',
      amount: 600,
      date: inMonth(1),
      end: inMonth(4),
    }),
  ]
  const rows = forecast(plan, 6)
  assert.equal(rows[0].balances.get(b.id), 2100)
  assert.deepEqual(
    rows.map((r) => r.bonus),
    [400, 600, 0, 0, 600, 0],
  )
  assert.deepEqual(
    rows.map((r) => r.income),
    [1400, 1200, 1500, 1500, 200, 0],
  )
  assert.equal(rows[5].cash, 9200)
})
test('An income-linked extra payment reduces loan principal once', () => {
  const plan = planWithAccounts()
  const l = {
    ...newLoan(),
    name: 'Kredit',
    amount: 1200,
    months: 12,
    date: inMonth(1),
    account: plan.assets[0].id,
  }
  plan.loans = [l]
  plan.payments = [
    payment({
      type: 'Einnahme',
      amount: 400,
      date: l.date,
      allocation: 'Sondertilgung',
      percent: 50,
      destination: l.id,
      account: l.account,
    }),
  ]
  const rows = forecast(plan, 3)
  assert.equal(rows[1].credit, 300)
  assert.equal(rows[1].special, 200)
  assert.equal(rows[1].cash, 3100)
  assert.equal(rows[1].debt, 900)
  assert.equal(rows[1].net, 2200)
  assert.equal(rows[2].debt, 800)
})
test('Retirement contributions, employer support, taxes, capital and pension', () => {
  const plan = planWithAccounts()
  plan.profile = { birth: inMonth(2 - 67 * 12), age: 67, horizon: 90, inflation: 2 }
  const p = {
    ...newRetirement(),
    name: 'Vertrag',
    account: plan.assets[0].id,
    amount: 1000,
    monthly: 100,
    employer: 50,
    changes: [{ date: inMonth(1), monthly: 200 }],
    pension: 500,
    payout: 1000,
    tax: 20,
  }
  plan.retirement = [p]
  assert.equal(ledger(plan).snapshot(now).net, 4000)
  assert.equal(monthsToAge(plan), 3)
  const rows = forecast(plan, 4)
  assert.deepEqual(
    rows.map((r) => r.pensionCapital),
    [1150, 1400, 400, 400],
  )
  assert.deepEqual(
    rows.map((r) => r.cash),
    [2900, 2700, 3900, 4300],
  )
  assert.deepEqual(
    rows.map((r) => r.pension),
    [0, 0, 400, 400],
  )
  assert.equal(rows[2].net, 4300)
  assert.ok(rows[3].realNet < rows[3].net)
})
test('Long-term projections stop contributions and compound returns', () => {
  const plan = planWithAccounts()
  plan.profile = { birth: inMonth(-30 * 12), age: 67, horizon: 110, inflation: 2 }
  plan.retirement = [
    {
      ...newRetirement(),
      account: plan.assets[0].id,
      name: 'ETF',
      amount: 1000,
      monthly: 100,
      end: now,
      growth: 5,
    },
  ]
  const rows = forecast(plan, monthsToAge(plan, 110))
  assert.equal(rows.length, 961)
  assert.equal(rows[1].cash, 2900)
  assert.ok(rows[12].pensionCapital > 1150)
  assert.ok(rows.at(-1).pensionCapital > rows[12].pensionCapital)
})
test('Version 1 migration preserves posted entries and copied scenarios without inferring an account', async () => {
  const data = empty()
  data.version = 1
  data.plan.assets = [account('Girokonto', 500)]
  data.plan.payments = [payment({ date: inMonth(-1) }), payment({ date: inMonth(1) })]
  data.scenarios = [{ ...structuredClone(data.plan), id: 'copy', name: 'Variante' }]
  for (const p of [data.plan, ...data.scenarios]) {
    delete p.profile
    delete p.retirement
    for (const x of [...p.assets, ...p.payments])
      for (const field of [
        'account',
        'booked',
        'bookedUntil',
        'accountType',
        'color',
        'changes',
        'allocation',
        'destination',
        'percent',
      ])
        delete x[field]
  }
  const migrated = await restore(JSON.stringify(data), '')
  assert.equal(migrated.version, 4)
  assert.equal(ledger(migrated.plan).snapshot(now).cash, 500)
  assert.equal(ledger(migrated.scenarios[0]).snapshot(now).cash, 500)
  assert.equal(ledger(migrated.plan).budget(month(inMonth(-1))).paid.fixed, 200)
  assert.equal(forecast(migrated.plan, 2)[1].cash, 500)
  assert.equal(forecast(migrated.plan, 2)[1].fixed, 200)
  assert.deepEqual(validate(migrated), migrated)
  assert.deepEqual(await restore(await backup(migrated, 'test'), 'test'), migrated)
})
test('Scenario changes do not leak to live accounts, contributions or profile', () => {
  const data = empty()
  data.plan = planWithAccounts()
  data.plan.retirement = [{ ...newRetirement(), name: 'Vertrag' }]
  const scenario = vehicleScenario(
    data.plan,
    {
      name: 'Probe',
      price: 10000,
      capital: 1000,
      trade: 0,
      years: 5,
      method: 'Restwert',
      residual: 6000,
      keep: false,
      months: 60,
      rate: 0,
      balloon: 0,
      fee: 0,
      insurance: 0,
      fuel: 0,
      service: 0,
      tuv: 0,
      warranty: 0,
      wear: 0,
      tires: 0,
      account: data.plan.assets[0].id,
    },
    inMonth(2),
  )
  scenario.profile.age = 61
  scenario.retirement[0].monthly = 500
  scenario.retirement[0].account = scenario.assets[0].id
  scenario.assets[0].amount = 123
  assert.equal(data.plan.profile.age, 67)
  assert.equal(data.plan.retirement[0].monthly, 0)
  assert.equal(data.plan.assets[0].amount, 1000)
  assert.equal(forecast(scenario, 3)[2].balances.get(scenario.assets[0].id), -2377)
})
test('Invalid account links are rejected before restore', () => {
  const data = empty()
  data.plan.payments = [payment({ account: 'missing' })]
  assert.throws(() => validate(data))
})
