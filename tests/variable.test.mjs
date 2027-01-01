import test from 'node:test'
import assert from 'node:assert/strict'
import { empty, month, newAsset, newPayment, newPot, shift, today } from '../src/model.ts'
import { forecast, ledger, monthRows, planForecast } from '../src/finance.ts'
import { backup, restore, validate } from '../src/storage.ts'

const now = today()
const period = (n) => month(shift(now, n))
const rule = (n, amount, fields = {}) => ({
  month: period(n),
  amount,
  account: 'giro',
  rollover: false,
  ...fields,
})
const expense = (amount, fields = {}) => ({
  ...newPayment(),
  name: 'Kauf',
  date: now,
  amount,
  account: 'giro',
  interval: 'Einmalig',
  fixed: false,
  variableCategory: 'consumption-0',
  ...fields,
})
function fixture() {
  const data = empty()
  data.startDate = shift(now, -12)
  const { plan } = data
  plan.assets = [
    { ...newAsset(), name: 'Giro', id: 'giro', date: data.startDate, amount: 10000 },
    {
      ...newAsset(),
      name: 'Sparen',
      id: 'save',
      date: data.startDate,
      amount: 2000,
      purpose: 'Freie Ersparnisse',
    },
  ]
  plan.spending.rules = [rule(0, 650)]
  plan.payments = [
    expense(2500, { type: 'Einnahme', name: 'Gehalt', variableCategory: undefined, interval: 'Monatlich' }),
    expense(800, { fixed: true, variableCategory: undefined, interval: 'Monatlich', category: 'Miete' }),
    expense(300, { variableCategory: undefined, interval: 'Monatlich', category: 'Lebensmittel' }),
    expense(200, {
      type: 'Rücklage',
      variableCategory: undefined,
      interval: 'Monatlich',
      destination: 'save',
    }),
  ]
  return data
}

test('Planwert und offene Ausgaben verändern nur die Prognose, gebuchte Zahlungen nur einmal', () => {
  const { plan } = fixture()
  plan.payments.push(
    expense(123.45, { booked: true }),
    expense(80, { planned: 90 }),
    expense(25, { account: 'save' }),
  )
  const book = ledger(plan)
  const actual = book.snapshot(now)
  assert.equal(actual.cash, 11876.55)
  assert.equal(actual.movements.length, 1)
  const [first, second] = forecast(plan, 2)
  assert.deepEqual(
    [first.consumption.actual, first.consumption.planned, first.consumption.remaining],
    [123.45, 105, 421.55],
  )
  assert.deepEqual([first.fixed, first.variable, first.saving, first.free], [800, 950, 200, 550])
  assert.equal(first.paid.outflow, 123.45)
  assert.equal(first.paid.variable, 123.45)
  assert.equal(first.balances.get('giro'), 10575)
  assert.equal(first.balances.get('save'), 2175)
  assert.equal(first.movements.filter((e) => e.assumption).length, 1)
  assert.equal(second.openingBalances.get('giro'), 10575)
  assert.equal(second.cash, 13500)
  assert.equal(
    forecast(plan, 1, now)[0].movements.some((e) => e.assumption),
    false,
  )
})

test('Überschreitung und Serienausnahme ohne Doppelzählung, 12 Monate mit zwei Budgetänderungen', () => {
  const data = fixture()
  const { plan } = data
  plan.spending.rules.push(rule(1, 500, { once: true }), rule(3, 700))
  const recurring = expense(45, { interval: 'Monatlich' })
  plan.payments.push(recurring, expense(750, { original: recurring.id, originalDate: now, booked: true }))
  const rows = planForecast(data, 12)
  assert.deepEqual(
    rows.map((r) => r.leisure),
    [750, 500, 650, ...Array(9).fill(700)],
  )
  assert.equal(rows[0].consumption.remaining, -100)
  assert.equal(
    rows[0].movements.some((e) => e.assumption),
    false,
  )
  assert.equal(rows[1].consumption.planned, 45)
  assert.equal(rows.at(-1).cash, 12000 + 12 * 1400 - 750 - 500 - 650 - 9 * 700)
  const alt = structuredClone(plan)
  alt.spending.rules = [rule(0, 100)]
  assert.equal(planForecast(data, 2, alt)[1].leisure, 100)
  assert.equal(planForecast(data, 2)[1].leisure, 500)
})

test('Rücklagen und Mischfinanzierung belasten nur ihren Anteil am laufenden Budget', () => {
  const { plan } = fixture()
  plan.pots.push({ ...newPot(), id: 'trip', name: 'Reise', account: 'save', amount: 1200, target: 1200 })
  plan.payments.push(
    expense(700, { account: '', booked: true, funding: [{ type: 'Rücklagen', pot: 'trip' }] }),
    expense(600, { funding: [{ type: 'Rücklagen', pot: 'trip', amount: 500 }] }),
  )
  const row = forecast(plan, 1)[0]
  assert.equal(row.consumption.gross, 1300)
  assert.equal(row.paid.outflow, 700)
  assert.equal(row.paid.consumption.actual, 0)
  assert.equal(row.consumption.remaining, 550)
  assert.equal(row.wealthPurchases, 1200)
  assert.equal(row.pots.get('trip'), 0)
  assert.equal(row.balances.get('save'), 1000)
  assert.equal(row.balances.get('giro'), 10550)
  assert.equal(row.free, 550)
})

test('Übertrag in den Folgemonat und zweckgebundenes Sparen verwenden das Restbudget genau einmal', () => {
  const { plan } = fixture()
  plan.spending.rules = [rule(0, 650, { rollover: true }), rule(1, 500)]
  plan.payments.push(expense(200, { booked: true }))
  const [first, second, third] = forecast(plan, 3)
  assert.equal(first.consumption.next, 450)
  assert.equal(second.consumption.limit, 950)
  assert.equal(third.consumption.limit, 500)
  assert.equal(first.cash, 13200)
  assert.equal(second.cash, 13650)
  plan.pots.push({ ...newPot(), id: 'balloon', name: 'Schlussrate', account: 'save', target: 1000 })
  plan.payments.push(
    expense(450, {
      variableCategory: undefined,
      type: 'Rücklage',
      destination: 'save',
      pot: 'balloon',
      variableTransfer: true,
    }),
  )
  const [saved, next] = forecast(plan, 2)
  assert.equal(saved.consumption.remaining, 0)
  assert.equal(saved.saving, 650)
  assert.equal(saved.free, 550)
  assert.equal(saved.pots.get('balloon'), 450)
  assert.equal(saved.cash, 13200)
  assert.equal(next.consumption.limit, 500)
  assert.equal(ledger(plan).snapshot(now).pots.get('balloon'), 0)
  plan.payments.at(-1).booked = true
  assert.equal(ledger(plan).snapshot(now).pots.get('balloon'), 450)
  assert.equal(forecast(plan, 1)[0].pots.get('balloon'), 450)
})

test('Altdaten, manuelle Umwandlung, Kategorien und verschlüsseltes Backup bleiben konsistent', async () => {
  const data = fixture()
  const { plan } = data
  const flat = expense(650, {
    name: 'Pauschale',
    date: shift(now, -1),
    interval: 'Monatlich',
    fixed: true,
    variableCategory: undefined,
    bookedUntil: shift(now, -1),
  })
  plan.payments.push(flat)
  delete plan.spending
  data.dashboard = data.dashboard.filter((x) => x !== 'Variable Ausgaben')
  data.hidden = ['Konten']
  data.scenarios = [{ ...structuredClone(plan), name: 'Alt', id: 'scenario' }]
  const migrated = validate(data)
  assert.deepEqual(migrated.plan.payments, plan.payments)
  assert.deepEqual(migrated.hidden, data.hidden)
  assert.equal(migrated.dashboard.at(-1), 'Variable Ausgaben')
  assert.equal(migrated.scenarios[0].spending.rules.length, 0)
  assert.equal(forecast(migrated.plan, 1)[0].fixed, 1450)
  const settings = migrated.plan.spending
  settings.rules = [rule(0, 650, { source: flat.id })]
  settings.conversions = [{ payment: flat.id, month: period(0) }]
  settings.categories[0].name = 'Meine Kleidung'
  settings.categories[0].limit = 100
  settings.categories[0].archived = true
  migrated.plan.payments.push(expense(80))
  const [before, after] = monthRows(migrated.plan, [period(-1), period(0)])
  assert.equal(before.paid.fixed, 650)
  assert.equal(after.fixed, 800)
  assert.equal(after.variable, 950)
  assert.equal(after.consumption.categories[0].planned, 80)
  assert.equal(after.consumption.categories[0].name, 'Meine Kleidung')
  assert.deepEqual(migrated.plan.payments.at(-2), flat)
  const stored = await backup(migrated, 'Testpasswort')
  assert.deepEqual(await restore(stored, 'Testpasswort'), JSON.parse(JSON.stringify(migrated)))
})
