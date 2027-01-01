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
export const DEFAULT_START = '2027-01-01'
export const planningDay = (data: Pick<Data, 'startDate' | 'asOf'>) =>
  data.asOf || [today(), data.startDate].sort()[1]
export const planMonth = (data: Pick<Data, 'startDate' | 'asOf'>) => month(planningDay(data))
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
  'Kfz-Versicherung',
  'Haustiere',
  'Auto',
  'Studiengebühren',
  'Freizeit',
  'Abonnements',
  'Mobilfunk',
  'Streaming',
  'Mitgliedschaft',
  'Software',
  'Studium',
  'Zusätzliches Gehalt',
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
export const paymentInterval = (p: Pick<Payment, 'interval' | 'intervalMonths'>) =>
  p.interval === 'Individuell' ? p.intervalMonths : frequency[intervals.indexOf(p.interval)]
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
  'Broker-Verrechnungskonto',
  'Altersvorsorge',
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
export const bankColors: Record<string, string> = {
  Sparkasse: '#c92b2d',
  N26: '#286f68',
  'Trade Republic': '#26343d',
  ING: '#b75308',
  DKB: '#0067a8',
  comdirect: '#446357',
  Volksbank: '#13609b',
  LBS: '#c53237',
  'Deutsche Bank': '#164b86',
  Commerzbank: '#9b7915',
  Consorsbank: '#317960',
  'Scalable Capital': '#317875',
  PayPal: '#1749a1',
  Revolut: '#44486a',
}
const shares = z.array(z.object({ account: name, percent: z.number().positive().max(100) })).default([])
const validShares = (list: { account: string; percent: number }[]) =>
  new Set(list.map((s) => s.account)).size === list.length && sum(list, (s) => s.percent) <= 100
const sources = z.array(z.object({ account: name, amount: money.positive() })).default([])
const booking = { account, booked: z.boolean().default(false), bookedUntil: optionalDate.default('') }
export const purposes = [
  'Zahlungsverkehr',
  'Freie Ersparnisse',
  'Zweckgebunden',
  'Gebundenes Vermögen',
] as const
export const symbols = ['Konto', 'Sparen', 'Bargeld', 'Depot', 'Haus', 'Auto', 'Reise'] as const
export const defaultPurpose = (type: string): (typeof purposes)[number] =>
  type === 'Sparkonto' || type === 'Tagesgeld'
    ? 'Freie Ersparnisse'
    : type === 'Festgeld' || type === 'Bausparvertrag'
      ? 'Gebundenes Vermögen'
      : 'Zahlungsverkehr'
export const sections = [
  'Vermögen',
  'Monatsbudget',
  'Konten',
  'Ersparnisse',
  'Verlauf',
  'Budgetverteilung',
  'Zahlungen',
  'Sonderzahlungen',
  'Sparziele',
  'Meilensteine',
  'Variable Ausgaben',
] as const
export const milestones = [
  'Ersparnisse',
  'Notgroschen',
  'Verfügbares Guthaben',
  'Nettovermögen',
  'Vorsorge',
  'Schuldenfrei',
  'Studienende',
  'Anschaffung',
] as const
export const goal = z
  .object({ ...base, type: z.enum(milestones), target: money, deadline: optionalDate, account, pot: account })
  .refine(
    (g) => g.target > 0 || ['Schuldenfrei', 'Studienende'].includes(g.type),
    'Bitte einen Zielbetrag eingeben.',
  )
export const contract = z.object({
  start: date,
  notice: z.number().int().min(0).max(3650),
  renew: z.boolean(),
  notes: z.string().max(2000),
  extension: z.number().int().min(1).max(120).default(12),
})
export const purchase = z
  .object({
    ...base,
    category: z.enum(['Auto', 'Möbel', 'Elektronik', 'Reise', 'Sonstiges']),
    date,
    price: money.positive(),
    capital: money,
    sources,
    balloon: money.default(0),
    sale: money,
    trade: money,
    months: z.number().int().min(1).max(600),
    monthly: money,
    rate: rate.min(0),
    extra: money,
    extraAt: z.number().int().min(1).max(600),
    running: money,
    reserve: money,
    free: money,
    account,
  })
  .refine(
    (p) => p.capital + p.sale + p.trade + p.balloon <= p.price,
    'Eigenkapital und Erlöse übersteigen den Kaufpreis.',
  )
  .refine((p) => !p.extra || p.extraAt <= p.months, 'Sondertilgung liegt außerhalb der Laufzeit.')
  .refine(
    (p) => !p.sources.length || sum(p.sources, (s) => s.amount) === p.capital,
    'Die Quellkonten müssen zusammen dem Eigenkapital entsprechen.',
  )
  .refine(
    (p) => p.monthly === 0 || p.monthly >= round(((p.price - p.capital - p.sale - p.trade) * p.rate) / 1200),
    'Die Rate deckt die Zinsen nicht.',
  )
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
    need: money.default(0),
  })
  .refine((p) => p.horizon >= p.age, 'Das Zielalter muss mindestens dem Rentenalter entsprechen.')
  .refine((p) => p.birth <= today(), 'Geburtsdatum liegt in der Zukunft')
export const defaultProfile = () => ({
  birth: shift(today(), -35 * 12),
  age: 67,
  horizon: 90,
  inflation: 0,
  need: 0,
})
export const asset = z
  .object({
    ...base,
    type: z.enum(['Guthaben', 'Aktien', 'Wertpapierdepot', 'Anlage', 'Fahrzeug', 'Gegenstand']),
    accountType: z.enum(accountTypes).default('Girokonto'),
    bank: z.string().max(100).default(''),
    purpose: z.enum(purposes).default('Zahlungsverkehr'),
    symbol: z.enum(symbols).default('Konto'),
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
    saleTax: money.optional(),
    saleFee: money.optional(),
  })
  .refine((a) => !a.end || a.end >= a.date, 'Verkauf vor dem Startdatum')
  .refine((a) => !a.end || netSale(a) >= 0, 'Steuern und Gebühren übersteigen den Verkaufserlös.')

export function netSale(a: { sale: number; saleTax?: number; saleFee?: number }) {
  return round(a.sale - (a.saleTax ?? 0) - (a.saleFee ?? 0))
}

export function saleBooked(a: Asset) {
  return Boolean(a.end && a.end <= today() && (a.booked || a.end <= a.bookedUntil))
}
const funding = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Sparguthaben'), account: name, amount: money.positive().optional() }),
  z.object({ type: z.literal('Rücklagen'), pot: name, amount: money.positive().optional() }),
  z.object({
    type: z.literal('Kredit'),
    account: name,
    amount: money.positive().optional(),
    months: z.number().int().min(1).max(600),
    rate: rate.min(0),
    paid: z.array(date).default([]),
  }),
])

export function share(p: { amount: number; split: string; share: number }) {
  return p.split === 'Prozent'
    ? round((p.amount * p.share) / 100)
    : p.split === 'Festbetrag'
      ? p.share
      : p.amount
}

export const payment = z
  .object({
    ...base,
    type: z.enum(['Ausgabe', 'Einnahme', 'Rücklage', 'Umbuchung', 'Entnahme', 'Abgleich', 'Wertpapierkauf']),
    category: name,
    amount: money,
    date,
    end: optionalDate,
    interval: z.enum([...intervals, 'Individuell']),
    status: z.enum(['Bestätigt', 'Erwartet', 'Geschätzt', 'Hypothetisch']),
    fixed: z.boolean(),
    split: z.enum(['Allein', 'Prozent', 'Festbetrag']),
    share: money,
    skipped: z.array(date).default([]),
    ...booking,
    destination: account,
    shares,
    fee: money.default(0),
    intervalMonths: z.number().int().min(1).max(120).default(1),
    allocation: z.enum(['Keine', 'Konto', 'Spartopf', 'Sondertilgung']).default('Keine'),
    percent: rate.min(0).max(100).default(100),
    changes,
    pot: account,
    contract: contract.optional(),
    correction: z.object({ before: z.number(), after: z.number() }).optional(),
    original: account,
    originalDate: date.optional(),
    additionalSalary: z.boolean().optional(),
    planned: money.optional(),
    variableCategory: name.optional(),
    variableTransfer: z.literal(true).optional(),
    funding: z.array(funding).default([]),
  })
  .refine((p) => !p.variableCategory || (p.type === 'Ausgabe' && !p.fixed))
  .refine((p) => !p.variableTransfer || (p.type === 'Rücklage' && p.interval === 'Einmalig'))
  .refine(uniqueMonths, 'Pro Monat ist eine Änderung möglich.')
  .refine((p) => p.amount > 0 || p.type === 'Abgleich', 'Bitte einen positiven Betrag angeben.')
  .refine((p) => {
    if (!p.funding.length) return true
    if (p.type !== 'Ausgabe' || p.interval !== 'Einmalig' || p.pot || !share(p)) return false
    if (p.funding.filter((part) => part.type === 'Kredit').length > 1) return false
    if (p.funding.length > 1 && p.funding.some((part) => part.amount === undefined)) return false
    const total = sum(p.funding, (part) => part.amount ?? share(p))
    return total <= share(p) && (total === share(p) || Boolean(p.account))
  }, 'Die Finanzierung muss deinen Anteil abdecken. Wähle für den Rest ein Konto und prüfe die Teilbeträge.')
  .refine(
    (p) =>
      validShares(p.shares) &&
      sum(p.shares, (s) => s.percent) + (p.allocation === 'Keine' ? 0 : p.percent) <= 100,
    'Die Verteilung darf höchstens 100 % betragen.',
  )
  .refine(
    (p) => !p.contract || (p.type === 'Ausgabe' && p.interval !== 'Einmalig' && p.contract.start <= p.date),
    'Vertrag benötigt eine regelmäßige Ausgabe ab Vertragsbeginn.',
  )
  .refine(
    (p) => p.type !== 'Abgleich' || Boolean(p.correction && p.account && p.interval === 'Einmalig'),
    'Ungültiger Kontostandsabgleich',
  )
  .refine((p) => !p.end || p.end >= p.date, 'Enddatum liegt vor dem Beginn')
  .refine(
    (p) => p.split === 'Allein' || p.share <= (p.split === 'Prozent' ? 100 : p.amount),
    'Anteil ist zu hoch',
  )
export const pot = z
  .object({
    sourceAccount: account,
    ...base,
    amount: money,
    target: money.positive(),
    monthly: money,
    deadline: optionalDate,
    automatic: z.boolean().default(false),
    annual: z.boolean().default(false),
    start: optionalDate.default(''),
    emergency: z.boolean(),
    autoCover: z.boolean().optional(),
    additionalAccounts: z.array(name).optional(),
    changes,
    account,
  })
  .refine(
    (p) =>
      !p.additionalAccounts?.length ||
      (p.emergency &&
        p.account &&
        !p.additionalAccounts.includes(p.account) &&
        new Set(p.additionalAccounts).size === p.additionalAccounts.length),
    'Bitte verschiedene Bankkonten auswählen.',
  )
  .refine(
    (p) => !p.automatic || Boolean(p.deadline && (!p.start || p.start <= p.deadline)),
    'Bitte eine gültige Fälligkeit für die automatische Rate angeben.',
  )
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
    annualLimit: money.default(0),
    redemptionFee: money.default(0),
    redirect: shares,
  })
  .refine((l) => validShares(l.redirect), 'Die Umleitung darf höchstens 100 % betragen.')
  .refine((l) => !l.start || l.start <= l.date, 'Kreditbeginn liegt nach erster Rate')
  .refine((l) => l.amount > l.down && l.balloon <= l.amount - l.down, 'Anzahlung oder Schlussrate zu hoch')
  .refine((l) => l.extras.every((e) => e.at <= l.months), 'Sondertilgung liegt außerhalb der Laufzeit')
export const car = z
  .object({
    ...base,
    account,
    keep: z.boolean(),
    extras: z.array(extra).default([]),
    costs: z.array(z.object({ name, date, amount: money.positive() })).default([]),
    existingDebt: money.default(0),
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
  .refine((c) => c.extras.every((e) => e.at <= c.months), 'Sondertilgung liegt außerhalb der Laufzeit.')
export const job = z.object({
  ...base,
  type: z.enum(['Einnahme', 'Betriebsausgabe']),
  date,
  amount: money.positive(),
  open: z.boolean(),
  account,
})
const spendingMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
export const spendingCategory = z.object({ ...base, limit: money.optional(), archived: z.boolean() })
export const spendingRule = z.object({
  month: spendingMonth,
  amount: money,
  account: name,
  rollover: z.boolean(),
  once: z.boolean().optional(),
  source: name.optional(),
})
export const spending = z.object({
  categories: z
    .array(spendingCategory)
    .refine((items) => new Set(items.map((c) => c.id)).size === items.length),
  rules: z.array(spendingRule).refine((items) => new Set(items.map((r) => r.month)).size === items.length),
  conversions: z.array(z.object({ payment: name, month: spendingMonth })).default([]),
})
export type Spending = z.infer<typeof spending>
export const suggestedBudget = 650
const defaultSpending = (): Spending => ({
  categories: [
    'Kleidung & Schuhe',
    'Kamera & Fotografie',
    'Essen gehen & Café',
    'Bahnfahrten & Mobilität',
    'Urlaub & Reisen',
    'Freizeit & Hobbys',
    'Sport & Snowboard',
    'Beauty & Pflege',
    'Elektronik & Technik',
    'Geschenke',
    'Sonstiges',
  ].map((name, i) => ({ id: 'consumption-' + i, name, archived: false })),
  rules: [],
  conversions: [],
})
export const plan = z.object({
  spending: spending.default(defaultSpending),
  assets: z.array(asset),
  payments: z.array(payment),
  pots: z.array(pot),
  loans: z.array(loan),
  jobs: z.array(job),
  businessAccount: account,
  defaultAccount: account,
  tax: rate.min(0).max(100),
  retirement: z.array(retirement).default([]),
  profile: profile.default(defaultProfile),
  goals: z.array(goal).default([]),
  budgets: z
    .array(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), category: name, amount: money }))
    .default([]),
  closed: z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).default([]),
})
export const scenario = plan.extend({ ...base })
export const database = z.object({
  version: z.literal(4),
  showEmergency: z.boolean().optional(),
  startDate: date.default(DEFAULT_START),
  asOf: optionalDate.default(''),
  actual: z.boolean().default(false),
  outlook: z.enum(['Bestätigt', 'Erwartet', 'Alle']).default('Alle'),
  purchases: z.array(purchase).default([]),
  dashboard: z
    .array(z.enum(sections))
    .default([...sections])
    .transform((s) => (s.includes('Variable Ausgaben') ? s : [...s, 'Variable Ausgaben' as const]))
    .refine((s) => s.length === sections.length && new Set(s).size === sections.length),
  hidden: z.array(z.enum(sections)).default([]),
  reminder: z.number().int().min(0).max(365).default(0),
  lastBackup: optionalDate.default(''),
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
export type Goal = z.infer<typeof goal>
export type Purchase = z.infer<typeof purchase>
export type DashboardSection = (typeof sections)[number]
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
  version: 4,
  startDate: DEFAULT_START,
  asOf: '',
  actual: false,
  outlook: 'Alle',
  dashboard: [...sections],
  hidden: [],
  purchases: [],
  reminder: 0,
  lastBackup: '',
  plan: {
    spending: defaultSpending(),
    assets: [],
    payments: [],
    pots: [],
    loans: [],
    jobs: [],
    businessAccount: '',
    defaultAccount: '',
    tax: 25,
    retirement: [],
    profile: defaultProfile(),
    goals: [],
    budgets: [],
    closed: [],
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
export const newGoal = (): Goal => ({
  id: id(),
  name: '',
  type: 'Ersparnisse',
  target: 0,
  deadline: '',
  account: '',
  pot: '',
})
export const newPurchase = (): Purchase => ({
  sources: [],
  balloon: 0,
  id: id(),
  name: '',
  category: 'Sonstiges',
  date: shift(today(), 1),
  price: 0,
  capital: 0,
  trade: 0,
  sale: 0,
  months: 36,
  monthly: 0,
  rate: 0,
  extra: 0,
  extraAt: 12,
  running: 0,
  reserve: 0,
  free: 0,
  account: '',
})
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
  annualLimit: 0,
  redemptionFee: 0,
  redirect: [],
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
  funding: [],
  shares: [],
  fee: 0,
  intervalMonths: 1,
  pot: '',
  original: '',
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
  bank: '',
  symbol: 'Konto',
  purpose: 'Zahlungsverkehr',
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
  sourceAccount: '',
  annual: false,
  automatic: false,
  start: '',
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
  costs: [],
  extras: [],
  existingDebt: 0,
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
