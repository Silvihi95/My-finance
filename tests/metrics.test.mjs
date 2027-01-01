import assert from 'node:assert/strict'
import test from 'node:test'
import {
  newPayment,
  newLoan,
  empty,
  newAsset,
  newPot,
  newJob,
  newRetirement,
  today,
  month,
  shift,
  round,
  sum,
} from '../src/model.ts'
import { ledger, monthRows, planForecast, atDate } from '../src/finance.ts'
import {
  balanceDetail,
  budgetDetail,
  forecastDetail,
  accountDetail,
  consumptionDetail,
  reviewDetails,
  potDetail,
  savingsForecast,
  differenceDetail,
} from '../src/details.ts'
import { total } from '../src/metric.ts'

const now = today()
const period = (n) => month(shift(now, n))
function fixture() {
  const data = empty()
  data.startDate = shift(now, -2)
  const { plan } = data
  plan.assets = [
    { ...newAsset(), name: 'Giro', id: 'giro', amount: 1500, date: data.startDate },
    {
      ...newAsset(),
      name: 'Sparen',
      id: 'save',
      amount: 2200,
      date: data.startDate,
      purpose: 'Freie Ersparnisse',
      growth: 2,
    },
    {
      ...newAsset(),
      name: 'Zweck',
      id: 'bound',
      amount: 1800,
      date: data.startDate,
      purpose: 'Zweckgebunden',
    },
    {
      ...newAsset(),
      name: 'Festgeld',
      id: 'locked',
      amount: 3000,
      date: data.startDate,
      purpose: 'Gebundenes Vermögen',
    },
    {
      ...newAsset(),
      name: 'ETF',
      id: 'stock',
      type: 'Wertpapierdepot',
      amount: 800,
      date: data.startDate,
      growth: 3,
    },
  ]
  plan.pots = [
    { ...newPot(), id: 'travel', name: 'Reise', account: 'save', amount: 900, target: 2000 },
    {
      ...newPot(),
      id: 'safe',
      name: 'Notgroschen',
      account: 'save',
      amount: 1000,
      emergency: true,
      target: 1500,
      automatic: true,
      sourceAccount: 'giro',
      deadline: shift(now, 3),
    },
  ]
  const pay = (name, amount, fields) => ({
    ...newPayment(),
    name,
    amount,
    date: now,
    account: 'giro',
    ...fields,
  })
  plan.payments = [
    pay('Gehalt', 2900, {
      category: 'Gehalt',
      type: 'Einnahme',
      changes: [{ date: shift(now, 1), monthly: 3300 }],
    }),
    pay('Gehalt', 3100, { category: 'Gehalt', type: 'Einnahme', interval: 'Einmalig', booked: true }),
    pay('Miete', 920, { category: 'Miete', bookedUntil: now }),
    pay('Haftpflicht', 120, { interval: 'Jährlich' }),
    pay('Lebensmittel', 300, { fixed: false }),
    pay('Sparen', 200, {
      type: 'Rücklage',
      destination: 'save',
      changes: [{ date: shift(now, 2), monthly: 350 }],
    }),
    pay('Kamera', 200, {
      fixed: false,
      interval: 'Einmalig',
      variableCategory: 'consumption-1',
      booked: true,
    }),
    pay('Reise', 600, {
      fixed: false,
      interval: 'Einmalig',
      variableCategory: 'consumption-4',
      funding: [{ type: 'Rücklagen', pot: 'travel', amount: 500 }],
    }),
    pay('Bonus', 430, {
      interval: 'Einmalig',
      type: 'Einnahme',
      date: shift(now, 1),
      shares: [{ account: 'save', percent: 20 }],
    }),
  ]
  plan.jobs = [
    { ...newJob(), name: 'Auftrag', type: 'Einnahme', amount: 120, date: now, account: 'giro', open: false },
  ]
  plan.loans = [
    {
      ...newLoan(),
      name: 'Kredit',
      account: 'giro',
      amount: 2800,
      months: 12,
      date: now,
      balloon: 500,
      rate: 2,
      extras: [{ at: 2, amount: 200, interval: 'Einmalig', full: false }],
    },
  ]
  plan.retirement = [
    {
      ...newRetirement(),
      name: 'Vorsorge',
      date: now,
      account: 'giro',
      amount: 2500,
      monthly: 100,
      employer: 15,
    },
  ]
  plan.spending.rules = [
    { month: period(0), account: 'giro', amount: 650, rollover: false },
    { month: period(3), account: 'giro', amount: 450, rollover: false },
  ]
  return data
}

test('Jede Monatskennzahl stimmt centgenau mit ihren Posten überein, auch bei Abweichungen und Rücklagen', () => {
  const data = fixture()
  const rows = planForecast(data, 12)
  for (const r of rows) {
    const values = {
      income: r.income,
      fixed: r.fixed - r.credit,
      credit: r.credit,
      variable: r.variable,
      leisure: r.leisure,
      free: r.free,
      saving: r.saving,
      potential: r.potential,
      paidSaving: r.paid.saving,
      paidFree: r.paid.free,
      incoming: r.paid.inflow,
      outgoing: r.paid.outflow,
      actual: r.actual,
      bonus: r.bonus,
      special: r.special,
      expenses: r.fixed + r.variable,
      wealth: r.wealthPurchases,
    }
    for (const [key, value] of Object.entries(values)) {
      const sign = ['fixed', 'variable', 'leisure', 'credit', 'outgoing', 'expenses', 'wealth'].includes(key)
        ? -1
        : 1
      assert.equal(total(budgetDetail([r], key, sign)), round(value), key + ' ' + r.date)
    }
    for (const key of [
      'cash',
      'savings',
      'bound',
      'emergency',
      'freeSavings',
      'debt',
      'gross',
      'net',
      'assets',
      'pensionCapital',
      'reserve',
      'available',
    ]) {
      assert.equal(total(balanceDetail(data.plan, r, r.date, key)), r[key], key + ' ' + r.date)
    }
    for (const key of ['cost', 'burden', 'pension', 'realNet', 'leisure', 'free', 'saving'])
      assert.equal(total(forecastDetail(data.plan, r, key)), r[key], key)
    for (const [id, balance] of r.balances)
      assert.equal(total(accountDetail(r, id)), balance, id + ' ' + r.date)
    for (const key of ['limit', 'remaining', 'actual', 'planned', 'transferred'])
      assert.equal(total(consumptionDetail([r], key)), r.consumption[key], key)
  }
  const first = rows[0]
  assert.equal(first.lines.income.filter((l) => l.name === 'Gehalt').length, 1)
  assert.equal(first.lines.income.find((l) => l.name === 'Gehalt').amount, 3100)
  assert.equal(first.lines.leisure.find((l) => l.name === 'Reise').amount, 100)
  assert.equal(first.lines.leisure.find((l) => l.name === 'Offenes Freizeitbudget').amount, 350)
  assert.equal(first.lines.fixed.find((l) => l.name === 'Haftpflicht').amount, 10)
  assert.equal(first.lines.credit.length, 1)
  assert.equal(rows[1].special, 200)
  assert.equal(rows[2].lines.saving.find((l) => l.name === 'Sparen').amount, 350)
})

test('Jahreswerte und Monatswechsel, Szenariovergleich und Bearbeitung bleiben getrennt', () => {
  const data = fixture()
  const rows = planForecast(data, 12)
  const variant = structuredClone(data.plan)
  variant.payments[2].amount = 720
  variant.spending.rules[0].amount = 200
  const projected = planForecast(data, 12, variant)
  assert.equal(
    total(budgetDetail(rows, 'free')),
    sum(rows, (r) => r.free),
  )
  assert.equal(total(budgetDetail(rows, 'average', -1)), round(sum(rows, (r) => r.fixed + r.variable) / 12))
  assert.equal(
    total(budgetDetail(projected, 'saving', 1, 'alt')),
    sum(projected, (r) => r.saving),
  )
  assert.equal(budgetDetail(projected, 'saving', 1, 'alt').scenario, 'alt')
  assert.equal(total(budgetDetail([projected[1]], 'fixed', -1)), 830)
  assert.equal(total(budgetDetail([rows[1]], 'fixed', -1)), 1030)
  assert.equal(total(budgetDetail([projected[0]], 'variable', -1)), 600)
  assert.equal(total(budgetDetail([rows[0]], 'variable', -1)), 950)
  assert.equal(
    total(consumptionDetail(rows, 'base')),
    sum(rows, (r) => r.consumption.base),
  )
  assert.equal(total(budgetDetail(monthRows(data.plan, [period(1)]), 'income')), 3730)
  const actual = ledger(data.plan).snapshot(now)
  assert.equal(total(balanceDetail(data.plan, actual, now, 'net')), actual.net)
  data.asOf = shift(now, 4)
  const { snap, date } = atDate(data)
  assert.equal(total(balanceDetail(data.plan, snap, date, 'net')), snap.net)
})

test('Gebuchtes Einkommen mit zwei Sparzielen erscheint genau einmal je Anteil', () => {
  const data = fixture()
  const wage = data.plan.payments[1]
  wage.shares = [{ account: 'save', percent: 10 }]
  wage.allocation = 'Spartopf'
  wage.destination = 'travel'
  wage.percent = 20
  const [r] = planForecast(data, 1)
  assert.equal(r.paid.saving, 930)
  assert.equal(total(budgetDetail([r], 'paidSaving')), 930)
  assert.deepEqual(
    r.lines.paidSaving.map((e) => e.amount),
    [310, 620],
  )
  assert.equal(total(budgetDetail([r], 'paidFree')), r.paid.free)
  const cash = balanceDetail(data.plan, r, r.date, 'cash')
  for (const entry of cash.groups[0].lines) assert.equal(total(entry.detail), entry.amount)
})

test('Soll, Ist und Differenz stimmen mit dem Haushaltsbuch für jeden Monat überein', () => {
  const { plan } = fixture()
  const rows = monthRows(plan, [period(-1), period(0), period(1), period(2)])
  for (const r of rows) {
    const values = {
      income: [r.income, r.paid.income],
      fixed: [r.fixed - r.credit, r.paid.fixed - r.paid.credit],
      credit: [r.credit, r.paid.credit],
      otherVariable: [r.variable - r.leisure, r.paid.variable - r.paid.consumption.actual],
      leisure: [r.leisure, r.paid.consumption.actual],
      funded: [r.funded, r.paidFunded],
      wealth: [r.wealthPurchases, r.paid.wealthPurchases],
      financed: [r.financed, r.paid.financed],
      saving: [r.saving, r.paid.saving],
      free: [r.free, r.paid.free],
    }
    for (const [k, [planned, paid]] of Object.entries(values)) {
      assert.deepEqual(
        reviewDetails(r, k).map(total),
        [round(planned), round(paid), round(paid - planned)],
        k + ' ' + r.date,
      )
    }
    for (const [category, amount] of r.categories) {
      assert.equal(
        sum(
          r.lines.categories.filter((e) => e.category === category),
          (e) => e.amount,
        ),
        amount,
        category,
      )
    }
  }
  const first = budgetDetail([rows[1]], 'income')
  const second = budgetDetail([rows[2]], 'income')
  assert.equal(total(differenceDetail(first, second, 'A', 'B')), round(rows[1].income - rows[2].income))
})

test('Spartöpfe und Konten bleiben bis zum einzelnen Zu- und Abgang nachvollziehbar', () => {
  const data = fixture()
  const { plan } = data
  const rows = planForecast(data, 12)
  const view = savingsForecast(plan, rows)
  assert.equal(total(view), rows.at(-1).savings)
  assert.equal(view.history.length, 12)
  for (const [i, r] of rows.entries()) {
    const detail = view.history[i].detail.build()
    assert.equal(total(detail), r.savings)
    for (const p of plan.pots) assert.equal(total(potDetail(r, p, r.date)), r.pots.get(p.id))
    for (const group of detail.groups)
      for (const entry of group.lines) assert.equal(total(entry.detail), entry.amount)
  }
  const trip = potDetail(rows[0], plan.pots[0], rows[0].date)
  assert.equal(trip.groups[0].lines[0].amount, 900)
  assert.equal(trip.groups[1].lines[0].amount, -500)
  assert.equal(total(trip), 400)
  assert.equal(trip.groups[1].lines[0].id, plan.payments.find((p) => p.name === 'Reise').id)
  assert.equal(rows[1].lines.fixed.find((e) => e.name === 'Haftpflicht').gross, 120)
  assert.equal(rows[1].lines.fixed.find((e) => e.name === 'Haftpflicht').series, true)
})
