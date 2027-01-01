import {
  empty,
  newLoan,
  newAsset,
  newPayment,
  newPot,
  newCar,
  newJob,
  newRetirement,
  id,
  today,
  month,
  suggestedBudget,
  shift,
  type Payment,
} from './model.ts'
import { vehicleScenario } from './finance.ts'

export function demo() {
  const data = empty()
  data.demo = true
  data.reserve = 5000
  const plan = data.plan
  const date = shift(today(), -11).slice(0, 8) + '01'
  const day = (d: number) => date.slice(0, 8) + String(d).padStart(2, '0')
  plan.assets = [
    { ...newAsset(), name: 'Girokonto', bank: 'Sparkasse', date, amount: 3800 },
    {
      ...newAsset(),
      name: 'Tagesgeld',
      date,
      amount: 13500,
      accountType: 'Tagesgeld',
      purpose: 'Freie Ersparnisse',
      symbol: 'Sparen',
      bank: 'N26',
      growth: 1.5,
      color: '#c58a38',
    },
    { ...newAsset(), name: 'Welt-ETF', type: 'Aktien', date, amount: 18400, growth: 4 },
    { ...newAsset(), name: 'Kleinwagen', type: 'Fahrzeug', date, amount: 9200, growth: -9 },
  ]
  plan.defaultAccount = plan.assets[0].id
  const add = (name: string, amount: number, d: number, opts: Partial<Payment> = {}) =>
    plan.payments.push({
      ...newPayment(),
      name,
      category: name,
      date: day(d),
      amount,
      account: plan.assets[0].id,
      bookedUntil: today(),
      ...opts,
    })
  add('Gehalt', 3480, 25, { type: 'Einnahme' })
  add('Miete', 1090, 1)
  add('Strom und Internet', 112, 4)
  add('Lebensmittel', 365, 8, { fixed: false })
  add('Versicherungen', 510, 13, { interval: 'Quartalsweise' })
  add('Studiengebühren', 240, 15, { end: shift(day(15), 16) })
  add('Abonnements', 34.99, 10)
  plan.spending.rules = [
    { month: month(date), amount: suggestedBudget, account: plan.defaultAccount, rollover: false },
  ]
  add('Freizeit', 180, 18, { fixed: false, variableCategory: plan.spending.categories[5].id })
  add('Auto', 145, 19, { fixed: false })
  add('Urlaubsgeld', 900, 20, { type: 'Einnahme', interval: 'Einmalig', date: shift(day(20), 5) })
  add('Anschaffung', 1680, 20, { interval: 'Einmalig', date: shift(day(20), 7) })
  add('Weihnachtsgeld', 1200, 20, { type: 'Einnahme', interval: 'Einmalig', date: shift(day(20), 10) })
  plan.pots = [
    { ...newPot(), name: 'Notgroschen', amount: 6500, monthly: 200, target: 10000, emergency: true },
    { ...newPot(), name: 'Urlaub', amount: 1650, monthly: 150, target: 2800 },
    { ...newPot(), name: 'Autokauf', amount: 3200, monthly: 150, target: 12000 },
  ]
  plan.loans = [
    {
      ...newLoan(),
      name: 'Autokredit',
      account: plan.assets[0].id,
      bookedUntil: today(),
      type: 'Autofinanzierung',
      date,
      rate: 4.2,
      amount: 10500,
      months: 36,
    },
  ]
  plan.jobs = [
    { ...newJob(), date: shift(today(), -2), name: 'Illustration', amount: 560, account: plan.assets[0].id },
    {
      ...newJob(),
      name: 'Website',
      open: true,
      amount: 750,
      date: shift(today(), 1),
      account: plan.defaultAccount,
    },
  ]
  for (const p of plan.pots) {
    p.account = plan.assets[1].id
    p.sourceAccount = plan.defaultAccount
  }
  plan.retirement = [
    { ...newRetirement(), name: 'Gesetzliche Rente', pension: 1650, tax: 12, account: plan.assets[0].id },
    {
      ...newRetirement(),
      name: 'Betriebsrente',
      type: 'Betriebliche Altersvorsorge',
      amount: 4200,
      monthly: 100,
      employer: 60,
      growth: 2.5,
      tax: 15,
      payout: 20000,
      account: plan.assets[0].id,
    },
  ]
  data.cars = [
    {
      ...newCar(),
      name: 'Kleinwagen',
      keep: true,
      price: 9200,
      residual: 4200,
      insurance: 490,
      fuel: 100,
      service: 380,
    },
    {
      ...newCar(),
      name: 'Kompaktwagen',
      price: 24900,
      trade: 9200,
      capital: 4300,
      rate: 4.4,
      residual: 13900,
      insurance: 630,
      service: 210,
      fuel: 80,
    },
  ]
  for (const car of data.cars) car.account = plan.defaultAccount
  data.scenarios = [
    { ...structuredClone(plan), id: id(), name: 'Aktuelles Auto behalten' },
    vehicleScenario(plan, data.cars[1], shift(today(), 1)),
  ]
  return data
}
