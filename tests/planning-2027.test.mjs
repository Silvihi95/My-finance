import test from 'node:test'
import assert from 'node:assert/strict'
import {
  empty,
  newPayment,
  newAsset,
  newLoan,
  newPot,
  newPurchase,
  shift,
  month,
  today,
  planMonth,
  planningDay,
  DEFAULT_START,
} from '../src/model.ts'
import { ledger, atDate, planForecast, forecast, occurrence, monthTimeline } from '../src/finance.ts'
import { backup, restore, validate } from '../src/storage.ts'
import { schedule } from '../src/loans.ts'
import { purchasePlan } from '../src/targets.ts'

const now = today()
const date = (n) => shift(now, n)
const payment = (fields = {}) => ({ ...newPayment(), name: 'Buchung', date: now, amount: 200, ...fields })
const bank = (name, amount, fields = {}) => ({ ...newAsset(), name, date: now, amount, ...fields })
test('Planning begins on 1 January 2027, independently of the clock', () => {
  const data = empty()
  assert.equal(data.startDate, '2027-01-01')
  assert.equal(planningDay(data), now < DEFAULT_START ? DEFAULT_START : now)
  data.startDate = '2028-04-01'
  data.asOf = '2030-07-12'
  assert.equal(planMonth(data), '2030-07')
})
test('Opening balances, day cutoff, payments and later balances are separate', () => {
  const data = empty()
  data.startDate = date(1)
  const a = bank('Sparkasse', 1000, { date: date(1), purpose: 'Freie Ersparnisse' })
  data.plan.assets = [a]
  data.plan.payments = [payment({ account: a.id, date: date(2), type: 'Einnahme', interval: 'Einmalig' })]
  assert.equal(atDate(data).snap.cash, 1000)
  data.actual = true
  assert.equal(atDate(data).snap.cash, 0)
  data.actual = false
  data.asOf = date(2)
  assert.equal(atDate(data).snap.cash, 1200)
  assert.equal(planForecast(data, 2)[1].cash, 1200)
  assert.equal(ledger(data.plan).snapshot(now).cash, 0)
})
test('Opening before a purchase, daily cutoff and the following month use the same balances', () => {
  const data = empty()
  const first = month(date(1))
  data.startDate = first + '-01'
  const a = bank('Sparen', 4000, { date: first + '-03', purpose: 'Freie Ersparnisse' })
  const giro = bank('Giro', 1000, { date: first + '-03' })
  data.plan.assets = [a, giro]
  data.plan.payments = [
    payment({ type: 'Rücklage', account: giro.id, destination: a.id, date: first + '-05', amount: 100 }),
    payment({
      type: 'Ausgabe',
      date: first + '-15',
      interval: 'Einmalig',
      amount: 2000,
      funding: [{ type: 'Sparguthaben', account: a.id }],
    }),
  ]
  const { opening, rows } = monthTimeline(data.plan, [first, month(date(2))])
  assert.equal(opening.date, a.date)
  assert.equal(opening.savings, 4000)
  assert.equal(opening.gross, 5000)
  data.asOf = first + '-14'
  assert.equal(atDate(data).snap.savings, 4100)
  data.asOf = first + '-15'
  assert.equal(atDate(data).snap.savings, 2100)
  assert.deepEqual(
    rows.map((r) => r.savings),
    [2100, 2200],
  )
  assert.deepEqual(
    rows.map((r) => r.gross),
    [3000, 3000],
  )
  assert.deepEqual(
    planForecast(data, 2).map((r) => r.savings),
    [2100, 2200],
  )
})
test('A closed month carries the booked balance forward without replaying open transfers', () => {
  const p = empty().plan
  const a = bank('Giro', 1000)
  const b = bank('Sparen', 2000, { purpose: 'Freie Ersparnisse' })
  p.assets = [a, b]
  p.closed = [month(now)]
  p.payments = [payment({ type: 'Rücklage', account: a.id, destination: b.id })]
  const { rows } = monthTimeline(p, [month(now), month(date(1))])
  assert.deepEqual(
    rows.map((r) => r.savings),
    [2000, 2200],
  )
  assert.deepEqual(
    rows.map((r) => r.balances.get(a.id)),
    [1000, 800],
  )
  assert.deepEqual(
    rows.map((r) => r.gross),
    [3000, 3000],
  )
})
test('Projected balances respect three outlook modes', () => {
  const data = empty()
  data.startDate = date(1)
  data.plan.assets = [bank('Giro', 1000)]
  data.plan.payments = ['Bestätigt', 'Erwartet', 'Hypothetisch'].map((status) =>
    payment({
      type: 'Einnahme',
      account: data.plan.assets[0].id,
      date: date(1),
      interval: 'Einmalig',
      status,
    }),
  )
  for (const [mode, expected] of [
    ['Bestätigt', 1200],
    ['Erwartet', 1400],
    ['Alle', 1600],
  ]) {
    data.outlook = mode
    assert.equal(planForecast(data, 1)[0].cash, expected)
  }
})
test('Savings spread across two banks, pausing and increasing independently', () => {
  const p = empty().plan
  const a = bank('Giro', 5000),
    b = bank('Sparkasse', 0, { purpose: 'Freie Ersparnisse' }),
    c = bank('N26', 0, { purpose: 'Freie Ersparnisse' })
  p.assets = [a, b, c]
  p.payments = [
    payment({ type: 'Einnahme', amount: 2800, account: a.id }),
    payment({ type: 'Ausgabe', amount: 1400, account: a.id }),
    payment({
      type: 'Rücklage',
      account: a.id,
      destination: b.id,
      changes: [{ date: date(2), monthly: 350 }],
    }),
    payment({ type: 'Rücklage', account: a.id, destination: c.id, changes: [{ date: date(2), monthly: 0 }] }),
  ]
  const rows = forecast(p, 3)
  assert.deepEqual(
    rows.map((r) => r.saving),
    [400, 400, 350],
  )
  assert.equal(rows[0].free, 1000)
  assert.equal(rows[0].fixed, 1400)
  assert.equal(rows[0].savingByAccount.get(b.id), 200)
  assert.equal(rows[0].savingByAccount.get(c.id), 200)
  assert.equal(rows[2].savings, 1150)
  assert.equal(rows[2].net, 9200)
})
test('Dividing a bonus between accounts preserves cents', () => {
  const p = empty().plan
  const a = bank('Giro', 0),
    b = bank('Sparkasse', 0, { purpose: 'Freie Ersparnisse' }),
    c = bank('N26', 0, { purpose: 'Freie Ersparnisse' })
  p.assets = [a, b, c]
  p.payments = [
    payment({
      type: 'Einnahme',
      account: a.id,
      amount: 100.01,
      interval: 'Einmalig',
      shares: [
        { account: b.id, percent: 50 },
        { account: c.id, percent: 50 },
      ],
    }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.cash, 100.01)
  assert.equal(r.balances.get(a.id), 0)
  assert.equal(r.savings, 100.01)
  assert.equal(r.saving, 100.01)
})
test('A securities purchase only reduces wealth by fees', () => {
  const p = empty().plan
  const a = bank('Verrechnung', 1000),
    b = bank('Depot', 1000, { type: 'Wertpapierdepot' })
  p.assets = [a, b]
  p.payments = [
    payment({
      type: 'Wertpapierkauf',
      account: a.id,
      destination: b.id,
      amount: 200,
      interval: 'Einmalig',
      fee: 5,
      booked: true,
    }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.cash, 795)
  assert.equal(r.assetBalances.get(b.id), 1200)
  assert.equal(r.net, 1995)
  assert.equal(r.fixed, 0)
  assert.equal(r.variable, 5)
  assert.equal(r.saving, 200)
})
test('Insurance savings accrue for twelve months, finance the bill and restart', () => {
  const p = empty().plan
  const a = bank('Giro', 5000)
  p.assets = [a]
  const pot = {
    ...newPot(),
    name: 'Versicherung',
    target: 840,
    automatic: true,
    annual: true,
    start: date(1),
    deadline: date(12),
    account: a.id,
  }
  p.pots = [pot]
  p.payments = [
    payment({
      type: 'Ausgabe',
      amount: 840,
      interval: 'Jährlich',
      date: date(12),
      pot: pot.id,
      account: a.id,
    }),
  ]
  const rows = forecast(p, 25)
  assert.equal(rows[1].saving, 70)
  assert.equal(rows[11].reserve, 770)
  assert.equal(rows[12].reserve, 0)
  assert.equal(rows[12].cash, 4160)
  assert.equal(rows[12].free, -70)
  assert.equal(rows[13].reserve, 70)
  assert.equal(rows[24].cash, 3320)
  assert.equal(rows[24].reserve, 0)
})
test('A partially funded expense only uses the uncovered budget', () => {
  const p = empty().plan
  const a = bank('Giro', 1000)
  const pot = { ...newPot(), name: 'Versicherung', amount: 200, target: 300, account: a.id }
  p.assets = [a]
  p.pots = [pot]
  p.payments = [
    payment({ type: 'Ausgabe', amount: 300, pot: pot.id, account: a.id, interval: 'Einmalig', booked: true }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.fixed, 300)
  assert.equal(r.free, -100)
  assert.equal(r.paid.free, -100)
  assert.equal(r.cash, 700)
})
test('Custom recurrence, caps, redemption and loan redirection', () => {
  const p = empty().plan
  const a = bank('Giro', 2000),
    b = bank('Sparen', 0, { purpose: 'Freie Ersparnisse' })
  p.assets = [a, b]
  const other = payment({ interval: 'Individuell', intervalMonths: 5 })
  assert.equal(occurrence(other, month(date(5))), date(5))
  assert.equal(occurrence(other, month(date(4))), '')
  const loan = {
    ...newLoan(),
    name: 'Kredit',
    amount: 1200,
    months: 12,
    date: date(1),
    account: a.id,
    annualLimit: 100,
    redemptionFee: 30,
    extras: [
      { at: 1, amount: 400, interval: 'Einmalig', full: false },
      { at: 2, amount: 0, interval: 'Einmalig', full: true },
    ],
    redirect: [{ account: b.id, percent: 100 }],
  }
  p.loans = [loan]
  const s = schedule(loan)
  assert.equal(s.rows[0].special, 100)
  assert.equal(s.rows[1].fee, 30)
  const rows = forecast(p, 4)
  assert.equal(rows[2].debt, 0)
  assert.equal(rows[3].credit, 0)
  assert.equal(rows[3].saving, 100)
  assert.equal(rows[3].cash, 770)
})
test('Version 3 migration and restore preserve historical data and settings', async () => {
  const data = empty()
  data.version = 3
  data.plan.assets = [bank('Giro', 500, { date: '2025-01-01' })]
  data.plan.payments = [payment({ date: '2025-04-02', interval: 'Einmalig', booked: true })]
  data.dark = true
  data.hidden = ['Konten']
  delete data.actual
  delete data.startDate
  delete data.asOf
  delete data.outlook
  const v = validate(data)
  assert.equal(v.version, 4)
  assert.equal(v.startDate, DEFAULT_START)
  assert.equal(v.plan.payments[0].date, '2025-04-02')
  assert.equal(v.plan.payments[0].booked, true)
  assert.equal(v.dark, true)
  assert.deepEqual(v.hidden, ['Konten'])
  v.startDate = '2027-03-01'
  v.asOf = '2028-01-01'
  assert.deepEqual(await restore(await backup(v, 'Test'), 'Test'), v)
})
test('Purchase financed from two accounts and a balloon is independent', () => {
  const p = empty().plan
  const a = bank('Giro', 2000),
    b = bank('Spar', 2000)
  p.assets = [a, b]
  const item = {
    ...newPurchase(),
    name: 'Test',
    date: date(1),
    price: 2500,
    capital: 1000,
    balloon: 500,
    sources: [
      { account: a.id, amount: 300 },
      { account: b.id, amount: 700 },
    ],
  }
  const scenario = purchasePlan(p, item)
  const row = forecast(scenario, 2)[1]
  assert.equal(row.balances.get(a.id), 1700)
  assert.equal(row.balances.get(b.id), 1300)
  assert.equal(row.debt, 1500)
  assert.equal(scenario.loans[0].balloon, 500)
  assert.equal(p.loans.length, 0)
})
