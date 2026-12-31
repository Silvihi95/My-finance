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
import { ledger, forecast, monthRows } from '../src/finance.ts'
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
  const pot = { ...newPot(), name: 'Versicherung', target: 1200, amount: 1200, account: p.assets[1].id }
  p.pots = [pot]
  p.payments = [
    pay(600, 'Ausgabe', { pot: pot.id, account: pot.account, interval: 'Einmalig', booked: true }),
  ]
  const r = forecast(p, 1)[0]
  assert.equal(r.cash, 5400)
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
