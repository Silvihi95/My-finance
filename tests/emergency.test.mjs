import test from 'node:test'
import assert from 'node:assert/strict'
import {
  empty,
  newAsset,
  newPot,
  newPayment,
  today,
  shift,
  month,
  newPurchase,
  newLoan,
} from '../src/model.ts'
import { ledger, forecast, checkFunding, monthRows, maximumSpecialPayment } from '../src/finance.ts'
import { validate } from '../src/storage.ts'
import { balanceDetail, potDetail } from '../src/details.ts'
import { total } from '../src/metric.ts'
import { purchaseCheck } from '../src/targets.ts'
import { reserveTimeline } from '../src/reserveTimeline.ts'
import { moveBankLinks } from '../src/assignment.ts'

const now = today()
function fixture() {
  const data = empty()
  const plan = data.plan
  const account = (id, amount) => ({
    ...newAsset(),
    name: id,
    id,
    amount,
    date: now,
    purpose: 'Freie Ersparnisse',
  })
  plan.assets = [
    account('A', 1000),
    account('B', 2000),
    { ...account('Depot', 9000), type: 'Wertpapierdepot' },
    { ...account('Giro', 500), purpose: 'Zahlungsverkehr' },
  ]
  plan.pots = [
    {
      ...newPot(),
      id: 'safe',
      name: 'Notgroschen',
      amount: 2200,
      target: 3000,
      account: 'A',
      additionalAccounts: ['B'],
      emergency: true,
    },
    { ...newPot(), name: 'Reise', amount: 200, target: 500, account: 'A' },
  ]
  return data
}
test('Sparkasse und N26 decken 6.000 € dauerhaft, 1.150 € bleiben frei', () => {
  const { plan } = fixture()
  plan.assets = plan.assets.slice(0, 2)
  Object.assign(plan.assets[0], { name: 'Sparkasse', amount: 1200 })
  Object.assign(plan.assets[1], { name: 'N26', amount: 5950 })
  plan.pots = plan.pots.slice(0, 1)
  Object.assign(plan.pots[0], { amount: 6000, target: 6000 })
  const actual = ledger(plan).snapshot(now)
  for (const row of [actual, ...forecast(plan, 12)]) {
    assert.deepEqual(
      [
        row.savings,
        row.emergencyTarget,
        row.emergency,
        row.freeSavings,
        row.emergencyMissing,
        row.repaymentCapacity,
      ],
      [7150, 6000, 6000, 1150, 0, 1150],
    )
    assert.equal(row.gross, 7150)
    assert.equal(row.movements.length, 0)
    assert.deepEqual(
      [...row.emergencyCoverage.get('safe')],
      [
        ['A', 1200],
        ['B', 4800],
      ],
    )
  }
  assert.equal(plan.payments.length, 0)
  plan.loans = [
    {
      ...newLoan(),
      name: 'Kredit',
      id: 'loan',
      account: 'B',
      amount: 5000,
      monthly: 100,
      months: 12,
      date: shift(now, 1),
      balloon: 3800,
    },
  ]
  assert.equal(maximumSpecialPayment(plan, 'loan').amount, 1050)
  plan.loans[0].annualLimit = 800
  assert.equal(maximumSpecialPayment(plan, 'loan').amount, 800)
  plan.loans[0].extras = [{ at: 1, amount: 200, interval: 'Einmalig', full: false }]
  assert.equal(maximumSpecialPayment(plan, 'loan').amount, 600)
  const rows = forecast(plan, 13)
  assert.equal(rows[1].emergency, 6000)
  assert.equal(rows[1].freeSavings, 850)
  assert.equal(rows[12].emergencyTarget, 6000)
  assert.equal(rows[12].emergencyMissing, 3850)
  assert.equal(rows[12].emergency, 2150)
  assert.equal(rows[12].credit, 3700)
  assert.equal(rows[12].debt, 0)
  assert.equal(actual.cash, 7150)
})

test('Gemeinsame Deckung, Teilbudgets und echte Unterdeckung ohne zusätzliches Vermögen', () => {
  const { plan } = fixture()
  const snap = ledger(plan).snapshot(now)
  assert.deepEqual(
    [...snap.emergencyCoverage.get('safe')],
    [
      ['A', 800],
      ['B', 1400],
    ],
  )
  assert.equal(snap.emergency, 2200)
  assert.equal(snap.savings, 3000)
  assert.equal(snap.freeSavings, 600)
  assert.equal(snap.available, 1100)
  assert.equal(snap.gross, 12500)
  assert.equal(snap.shortfalls.size, 0)
  for (const key of ['savings', 'emergency', 'freeSavings', 'available', 'bound', 'gross', 'net', 'reserve'])
    assert.equal(total(balanceDetail(plan, snap, now, key)), snap[key])
  plan.pots[0].amount = 3200
  const low = ledger(plan).snapshot(now)
  assert.equal(low.emergency, 2800)
  assert.equal(low.emergencyShortfalls.get('safe'), 400)
  assert.equal(total(potDetail(low, plan.pots[0], now)), 2800)
  assert.equal(low.savings, 3000)
  assert.equal(low.pots.get('safe'), 3200)
  assert.equal(low.freeSavings, 0)
  assert.equal(low.available, 500)
})
test('Geplante Anschaffung, Sparrate und Verkauf werden in jedem Monat neu bewertet', () => {
  const { plan } = fixture()
  const [safe] = plan.pots
  safe.sourceAccount = 'Giro'
  safe.monthly = 100
  plan.assets[2].end = shift(now, 1)
  plan.assets[2].account = 'B'
  plan.assets[2].sale = 1500
  plan.payments = [
    { ...newPayment(), name: 'Kauf', interval: 'Einmalig', account: 'B', date: shift(now, 1), amount: 900 },
  ]
  const rows = forecast(plan, 3)
  assert.equal(rows[1].balances.get('B'), 2600)
  assert.equal(rows[1].emergency, 2300)
  assert.equal(rows[1].emergencyShortfalls.get('safe'), undefined)
  assert.equal(rows[2].emergencyShortfalls.get('safe'), undefined)
  assert.equal(rows[2].savingByAccount.get('A'), 100)
  assert.equal(rows[2].balances.get('A'), 1200)
  assert.equal(rows[2].balances.get('Giro'), 300)
  assert.equal(monthRows(plan, [month(shift(now, 1))])[0].emergency, 2300)
  assert.equal(ledger(plan).snapshot(now).emergency, 2200)
  plan.assets[2].end = now
  plan.assets[2].booked = true
  assert.equal(forecast(plan, 2)[1].emergency, 2300)
})
test('Nettoverkauf ersetzt die Anlage exakt am Termin und erst gebucht im Ist', () => {
  const data = fixture()
  const { plan } = data
  const asset = plan.assets[2]
  Object.assign(asset, { account: 'B', end: shift(now, 1), sale: 1000, saleTax: 130, saleFee: 20 })
  Object.assign(plan.pots[0], { amount: 0, autoCover: true })
  const before = structuredClone(data)
  const { actual, rows, periods, progress, completion } = reserveTimeline(data, 60)
  assert.equal(actual.cash, 3500)
  assert.equal(actual.emergency, 2800)
  assert.equal(actual.emergencyGap, 200)
  assert.equal(progress, 93.33)
  assert.equal(rows[0].assets, 9000)
  assert.equal(rows[0].emergency, 2800)
  assert.equal(rows[1].assets, 0)
  assert.equal(rows[1].cash, 4350)
  assert.equal(rows[1].gross, 4350)
  assert.equal(rows[1].emergency, 3000)
  assert.equal(rows[1].freeSavings, 650)
  assert.equal(rows[1].movements.find((e) => e.id === asset.id).status, 'Geschätzt')
  assert.equal(completion.date, rows[1].date)
  assert.equal(periods[1].incoming, 200)
  assert.equal(periods[1].credits[0].amount, 850)
  assert.equal(rows.at(-1).cash, 4350)
  assert.deepEqual(data, before)
  assert.equal(total(potDetail(rows[1], plan.pots[0], rows[1].date)), 3000)
  asset.end = now
  assert.equal(ledger(plan).snapshot(now).assets, 9000)
  assert.equal(ledger(plan).snapshot(now).cash, 3500)
  asset.booked = true
  const booked = ledger(plan).snapshot(now)
  assert.equal(booked.cash, 4350)
  assert.equal(booked.assets, 0)
  assert.equal(booked.emergency, 3000)
  assert.equal(booked.movements.length, 1)
  assert.equal(forecast(plan, 3).at(-1).cash, 4350)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(data))).plan.assets[2], asset)
  asset.saleTax = 1001
  assert.throws(() => validate(data))
})
test('Entnahme, kontoübergreifender Transfer und Wiederauffüllen durch Gegenstandsverkauf', () => {
  const data = fixture()
  const { plan } = data
  Object.assign(plan.pots[0], { autoCover: true, amount: 0, target: 2600 })
  Object.assign(plan.assets[2], { type: 'Gegenstand', account: 'B', end: shift(now, 2), sale: 700 })
  plan.payments = [
    {
      ...newPayment(),
      name: 'Umzug',
      account: 'A',
      destination: 'B',
      type: 'Umbuchung',
      amount: 200,
      date: shift(now, 1),
      interval: 'Einmalig',
    },
    {
      ...newPayment(),
      name: 'Reparatur',
      account: 'B',
      amount: 800,
      date: shift(now, 1),
      interval: 'Einmalig',
    },
  ]
  const { periods, rows, recovery, firstGap } = reserveTimeline(data, 6)
  assert.equal(firstGap, 1)
  assert.equal(recovery.date, rows[2].date)
  assert.equal(periods[1].incoming, 0)
  assert.equal(periods[1].credits.length, 0)
  assert.equal(periods[1].outgoing, 600)
  assert.equal(periods[2].incoming, 600)
  assert.equal(rows[2].freeSavings, 100)
  assert.equal(rows[2].cash, 3400)
  for (const p of periods) assert.equal(p.opening + p.incoming - p.outgoing, p.row.emergency)
  plan.assets[2].account = 'Giro'
  assert.equal(reserveTimeline(data, 6).recovery, undefined)
  plan.assets[2].account = ''
  assert.equal(forecast(plan, 3)[2].assets, 9000)
})
test('Gebundenes Vermögen und Wertpapiere bleiben bei der automatischen Deckung außen vor', () => {
  const { plan } = fixture()
  Object.assign(plan.pots[0], { amount: 0, autoCover: true })
  plan.assets[1].purpose = 'Gebundenes Vermögen'
  const snap = ledger(plan).snapshot(now)
  assert.equal(snap.emergency, 800)
  assert.equal(snap.emergencyGap, 2200)
  assert.equal(snap.locked, 2000)
  assert.equal(snap.assets, 9000)
  assert.equal(snap.gross, 12500)
  assert.equal(snap.movements.length, 0)
})
test('Kontokorrektur behält Buchungen, Salden, Spartöpfe und Kontoverknüpfungen', () => {
  const data = fixture()
  const { plan } = data
  plan.payments.push({
    ...newPayment(),
    name: 'Zahlung',
    account: 'B',
    amount: 10,
    date: now,
    booked: true,
    interval: 'Einmalig',
  })
  const before = structuredClone(plan)
  plan.assets[1].type = 'Aktien'
  moveBankLinks(plan, 'B', 'A', data)
  assert.deepEqual(plan.payments[0], { ...before.payments[0], account: 'A' })
  assert.equal(plan.pots[0].account, 'A')
  assert.deepEqual(plan.pots[0].additionalAccounts, [])
  assert.equal(ledger(plan).snapshot(now).cash, 1490)
  assert.equal(ledger(plan).snapshot(now).assets, 11000)
  assert.equal(ledger(plan).snapshot(now).emergency, 790)
  assert.deepEqual(validate(data).plan, plan)
})
test('Pauschale und weitere Notgroschen belegen denselben Kontostand nur einmal', () => {
  const { plan } = fixture()
  plan.pots.push({
    ...newPot(),
    name: 'Zweite Reserve',
    id: 'second',
    emergency: true,
    amount: 900,
    target: 1000,
    account: 'B',
  })
  const snap = ledger(plan).snapshot(now)
  assert.equal(snap.emergency, 2800)
  assert.equal(snap.emergencyShortfalls.get('safe'), 300)
  assert.equal(snap.freeSavings, 0)
  assert.equal(snap.reserve, 3000)
  assert.equal(snap.available, 500)
  assert.equal(snap.gross, 12500)
})
test('Einmalige Entnahme vom Notgroschen nutzt die Deckung auf beiden Konten', () => {
  const { plan } = fixture()
  const expense = {
    ...newPayment(),
    name: 'Reparatur',
    interval: 'Einmalig',
    date: now,
    amount: 1200,
    funding: [{ type: 'Rücklagen', pot: 'safe' }],
    booked: true,
  }
  checkFunding(plan, expense)
  assert.throws(() => checkFunding(plan, { ...expense, amount: 2300 }))
  plan.payments.push(expense)
  const snap = ledger(plan).snapshot(now)
  assert.equal(snap.balances.get('A'), 200)
  assert.equal(snap.balances.get('B'), 1600)
  assert.equal(snap.emergency, 1000)
  assert.equal(snap.cash, 2300)
  assert.equal(snap.gross, 11300)
  assert.equal(snap.freeSavings, 600)
  assert.equal(forecast(plan, 1)[0].cash, 2300)
})
test('Bestehende Daten und Sparraten bleiben erhalten, ungültige Zuordnungen werden abgewiesen', () => {
  const data = fixture()
  const safe = data.plan.pots[0]
  delete safe.additionalAccounts
  safe.monthly = 50
  safe.sourceAccount = 'Giro'
  const original = structuredClone(data)
  assert.deepEqual(validate(data), original)
  const old = forecast(data.plan, 2)
  safe.additionalAccounts = ['B']
  const restored = validate(JSON.parse(JSON.stringify(data)))
  const next = forecast(restored.plan, 2)
  assert.equal(old[1].saving, next[1].saving)
  assert.deepEqual(old[1].balances, next[1].balances)
  assert.equal(next[1].emergency, 2250)
  for (const bad of [['Depot'], ['A'], ['B', 'B'], ['unbekannt']]) {
    safe.additionalAccounts = bad
    assert.throws(() => validate(data))
  }
})
test('Anschaffungsplanung schützt den Notgroschen auch bei ausreichendem Gesamtvermögen', () => {
  const data = fixture()
  const purchase = { ...newPurchase(), name: 'Kauf', date: now, price: 700, capital: 700, account: 'B' }
  const result = purchaseCheck(data.plan, purchase)
  assert.equal(result.possible, false)
  assert.equal(result.after.emergencyShortfalls.get('safe'), 100)
  assert.equal(result.after.emergency, 2100)
})
