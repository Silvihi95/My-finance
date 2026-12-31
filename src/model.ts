import { z } from 'zod'

export const today = () => {
  const now = new Date()
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
}
export const month = (date: string) => date.slice(0, 7)
export const index = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1
export const shift = (date: string, n: number) => {
  const i = index(date) + n
  const year = Math.floor(i / 12),
    m = (i % 12) + 1
  const day = Math.min(Number(date.slice(8)) || 1, new Date(year, m, 0).getDate())
  return [year, String(m).padStart(2, '0'), String(day).padStart(2, '0')].join('-')
}
export const endOf = (date: string) => shift(month(date) + '-31', 0)
export const cents = (x: number) => Math.round((x + Number.EPSILON) * 100)
export const round = (x: number) => cents(x) / 100
export const sum = <T>(items: T[], value: (item: T) => number) =>
  round(items.reduce((total, x) => total + cents(value(x)), 0) / 100)
export const categories = [
  'Gehalt',
  'Nebengewerbe',
  'Miete',
  'Strom und Internet',
  'Lebensmittel',
  'Haushalt',
  'Versicherungen',
  'Haustiere',
  'Auto',
  'Studiengebühren',
  'Freizeit',
  'Abonnements',
  'Steuerrückerstattung',
  'Weihnachtsgeld',
  'Urlaubsgeld',
  'Bonuszahlung',
  'Gehaltserhöhung',
  'Verkauf',
  'Fahrzeugverkauf',
  'Anschaffung',
  'Sonstiges',
]
export const intervals = ['Einmalig', 'Monatlich', 'Quartalsweise', 'Halbjährlich', 'Jährlich'] as const
export const frequency = [0, 1, 3, 6, 12]
const name = z.string().trim().min(1).max(100)
const money = z
  .number()
  .min(0)
  .max(1e10)
  .refine((v) => round(v) === v)
const rate = z.number().min(-100).max(1000)
const date = z.iso.date().refine((d) => d >= '1900-01-01' && d < '9000-01-01')
const optionalDate = z.union([date, z.literal('')])
const base = { id: name, name }
export const accountTypes = [
  'Girokonto',
  'Tagesgeld',
  'Sparkonto',
  'Festgeld',
  'Bargeld',
  'Bausparvertrag',
  'Sonstiges Konto',
] as const
export const retirementTypes = [
  'Gesetzliche Rente',
  'Betriebliche Altersvorsorge',
  'Private Rentenversicherung',
  'Lebensversicherung',
  'Riester',
  'Rürup',
  'ETF-Sparplan',
  'Aktiensparplan',
  'Sonstige Vorsorge',
] as const
const account = z.string().default('')
const booking = { account, booked: z.boolean().default(false), bookedUntil: optionalDate.default('') }
const changes = z.array(z.object({ date, monthly: money })).default([])
const uniqueMonths = (p: { changes: { date: string }[] }) =>
  new Set(p.changes.map((c) => month(c.date))).size === p.changes.length
export const retirement = z
  .object({
    ...base,
    type: z.enum(retirementTypes),
    amount: money,
    monthly: money,
    employer: money,
    changes,
    date,
    end: optionalDate,
    pension: money,
    payout: money,
    growth: rate,
    tax: rate.min(0).max(100),
    account,
  })
  .refine(uniqueMonths, 'Pro Monat ist eine Änderung möglich.')
  .refine((p) => !p.end || p.end >= p.date, 'Beitragsende vor Beginn')
export const profile = z
  .object({
    birth: date,
    age: z.number().int().min(1).max(100),
    horizon: z.number().int().min(1).max(120),
    inflation: rate.min(0).max(100),
  })
  .refine((p) => p.horizon >= p.age, 'Das Zielalter muss mindestens dem Rentenalter entsprechen.')
  .refine((p) => p.birth <= today(), 'Geburtsdatum liegt in der Zukunft')
export const defaultProfile = () => ({ birth: shift(today(), -35 * 12), age: 67, horizon: 90, inflation: 0 })
export const asset = z
  .object({
    ...base,
    type: z.enum(['Guthaben', 'Aktien', 'Wertpapierdepot', 'Anlage', 'Fahrzeug']),
    accountType: z.enum(accountTypes).default('Girokonto'),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .default('#498675'),
    ...booking,
    amount: money,
    date,
    growth: rate,
    end: optionalDate,
    sale: money,
  })
  .refine((a) => !a.end || a.end >= a.date, 'Verkauf vor dem Startdatum')
export const payment = z
  .object({
    ...base,
    type: z.enum(['Ausgabe', 'Einnahme', 'Rücklage', 'Umbuchung']),
    category: name,
    amount: money.positive(),
    date,
    end: optionalDate,
    interval: z.enum(intervals),
    status: z.enum(['Bestätigt', 'Erwartet', 'Geschätzt', 'Hypothetisch']),
    fixed: z.boolean(),
    split: z.enum(['Allein', 'Prozent', 'Festbetrag']),
    share: money,
    skipped: z.array(date).default([]),
    ...booking,
    destination: account,
    allocation: z.enum(['Keine', 'Konto', 'Spartopf', 'Sondertilgung']).default('Keine'),
    percent: rate.min(0).max(100).default(100),
    changes,
  })
  .refine(uniqueMonths, 'Pro Monat ist eine Änderung möglich.')
  .refine((p) => !p.end || p.end >= p.date, 'Enddatum liegt vor dem Beginn')
  .refine(
    (p) => p.split === 'Allein' || p.share <= (p.split === 'Prozent' ? 100 : p.amount),
    'Anteil ist zu hoch',
  )
export const pot = z
  .object({
    ...base,
    amount: money,
    target: money.positive(),
    monthly: money,
    deadline: optionalDate,
    emergency: z.boolean(),
    changes,
    account,
  })
  .refine(
    (p) => new Set(p.changes.map((c) => month(c.date))).size === p.changes.length,
    'Pro Monat ist eine Änderung möglich.',
  )
export const extra = z.object({
  at: z.number().int().min(1).max(600),
  amount: money,
  interval: z.enum(intervals),
  full: z.boolean(),
})
export const loan = z
  .object({
    ...base,
    type: z.enum([
      'Ratenkredit',
      'Autofinanzierung',
      'Schlussratenkredit',
      'Bauspardarlehen',
      'Bestehender Kredit',
    ]),
    amount: money.positive(),
    down: money,
    rate: rate.min(0),
    interest: z.enum(['Sollzins', 'Effektivzins']),
    months: z.number().int().min(1).max(600),
    monthly: money,
    balloon: money,
    fee: money,
    date,
    start: optionalDate.default(''),
    mode: z.enum(['Laufzeit verkürzen', 'Rate reduzieren']),
    extras: z.array(extra),
    payout: z.boolean(),
    ...booking,
    paid: z.array(date).default([]),
  })
  .refine((l) => !l.start || l.start <= l.date, 'Kreditbeginn liegt nach erster Rate')
  .refine((l) => l.amount > l.down && l.balloon <= l.amount - l.down, 'Anzahlung oder Schlussrate zu hoch')
  .refine((l) => l.extras.every((e) => e.at <= l.months), 'Sondertilgung liegt außerhalb der Laufzeit')
export const car = z
  .object({
    ...base,
    account,
    keep: z.boolean(),
    price: money.positive(),
    list: money,
    trade: money,
    capital: money,
    years: z.number().int().min(1).max(10),
    residual: money,
    loss: rate.min(0).max(100),
    method: z.enum(['Restwert', 'Wertverlust pro Jahr']),
    insurance: money,
    fuel: money,
    service: money,
    tuv: money,
    warranty: money,
    tires: money,
    wear: money,
    rate: rate.min(0),
    months: z.number().int().min(1).max(600),
    balloon: money,
    fee: money,
  })
  .refine(
    (c) => c.keep || c.trade + c.capital + c.balloon <= c.price,
    'Anzahlung und Schlussrate übersteigen Kaufpreis',
  )
  .refine((c) => c.method !== 'Restwert' || c.residual <= c.price, 'Restwert übersteigt Fahrzeugwert')
export const job = z.object({
  ...base,
  type: z.enum(['Einnahme', 'Betriebsausgabe']),
  date,
  amount: money.positive(),
  open: z.boolean(),
  account,
})
export const plan = z.object({
  assets: z.array(asset),
  payments: z.array(payment),
  pots: z.array(pot),
  loans: z.array(loan),
  jobs: z.array(job),
  tax: rate.min(0).max(100),
  retirement: z.array(retirement).default([]),
  profile: profile.default(defaultProfile),
})
export const scenario = plan.extend({ ...base })
export const database = z.object({
  version: z.literal(2),
  plan,
  cars: z.array(car),
  scenarios: z.array(scenario),
  categories: z.array(name),
  reserve: money,
  dark: z.boolean(),
  private: z.boolean(),
  chart: z.enum(['Fläche', 'Linie']),
  demo: z.boolean(),
})
export type Asset = z.infer<typeof asset>
export type Retirement = z.infer<typeof retirement>
export type Loan = z.infer<typeof loan>
export type Payment = z.infer<typeof payment>
export type Car = z.infer<typeof car>
export type Pot = z.infer<typeof pot>
export type Job = z.infer<typeof job>
export type Plan = z.infer<typeof plan>
export type Scenario = z.infer<typeof scenario>
export type Data = z.infer<typeof database>
export const empty = (): Data => ({
  version: 2,
  plan: {
    assets: [],
    payments: [],
    pots: [],
    loans: [],
    jobs: [],
    tax: 25,
    retirement: [],
    profile: defaultProfile(),
  },
  cars: [],
  scenarios: [],
  categories: [],
  reserve: 0,
  dark: false,
  private: false,
  chart: 'Fläche',
  demo: false,
})
export const id = () => crypto.randomUUID()
const newBooking = () => ({ account: '', booked: false, bookedUntil: '' })
export const newRetirement = (): Retirement => ({
  id: id(),
  name: '',
  type: 'Gesetzliche Rente',
  amount: 0,
  monthly: 0,
  employer: 0,
  changes: [],
  date: today(),
  end: '',
  pension: 0,
  payout: 0,
  growth: 0,
  tax: 0,
  account: '',
})
export const newLoan = (): Loan => ({
  ...newBooking(),
  paid: [],
  id: id(),
  name: '',
  type: 'Ratenkredit',
  amount: 0,
  down: 0,
  rate: 0,
  interest: 'Sollzins',
  months: 60,
  monthly: 0,
  balloon: 0,
  fee: 0,
  date: shift(today(), 1),
  start: '',
  mode: 'Laufzeit verkürzen',
  extras: [],
  payout: false,
})
export const newPayment = (): Payment => ({
  ...newBooking(),
  destination: '',
  allocation: 'Keine',
  percent: 100,
  id: id(),
  name: '',
  type: 'Ausgabe',
  category: 'Sonstiges',
  amount: 0,
  date: today(),
  end: '',
  interval: 'Monatlich',
  status: 'Bestätigt',
  fixed: true,
  split: 'Allein',
  share: 0,
  skipped: [],
  changes: [],
})
export const newAsset = (): Asset => ({
  ...newBooking(),
  accountType: 'Girokonto',
  color: '#498675',
  id: id(),
  name: '',
  type: 'Guthaben',
  amount: 0,
  date: today(),
  growth: 0,
  end: '',
  sale: 0,
})
export const newPot = (): Pot => ({
  account: '',
  id: id(),
  name: '',
  amount: 0,
  target: 0,
  monthly: 0,
  deadline: '',
  emergency: false,
  changes: [],
})
export const newCar = (): Car => ({
  account: '',
  id: id(),
  name: '',
  keep: false,
  price: 0,
  list: 0,
  trade: 0,
  capital: 0,
  years: 5,
  residual: 0,
  loss: 0,
  method: 'Restwert',
  insurance: 0,
  fuel: 0,
  service: 0,
  tuv: 0,
  warranty: 0,
  tires: 0,
  wear: 0,
  rate: 0,
  months: 60,
  balloon: 0,
  fee: 0,
})
export const newJob = (): Job => ({
  account: '',
  id: id(),
  name: '',
  type: 'Einnahme',
  date: today(),
  amount: 0,
  open: false,
})
