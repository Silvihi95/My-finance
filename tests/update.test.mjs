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
    pay(250, 'Entnahme', { pot: pot.id, destination: a.id, booked: true, interval: 'Einmalig' }),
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
  const series = pay(200, 'Ausgabe', { skipped: [now] })
  p.payments = [
    series,
    pay(150, 'Ausgabe', { interval: 'Einmalig', original: series.id, planned: 200, booked: true }),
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
    { ...newPot(), name: 'Jahresbeitrag', target: 1200, amount: 200, automatic: true, deadline: date(5) },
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
  p.loans = [{ ...newLoan(), name: 'Kredit', amount: 1200, rate: 12, months: 12, date: date(1) }]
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
