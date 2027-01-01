import { ledger, type monthRows } from './finance.ts'
import { reserveAccounts } from './savings.ts'
import { month, today, round, sum, type Plan, type Payment, type Pot } from './model.ts'
import { group, line, signed, total, type Detail, type Group } from './metric.ts'

export type Month = ReturnType<typeof monthRows>[number]
export type Snapshot = ReturnType<ReturnType<typeof ledger>['snapshot']>
export type Balance = Omit<Snapshot, 'holdings'> & { estimated?: boolean; date?: string }
export type BudgetKey =
  | 'bonus'
  | 'special'
  | 'purchases'
  | 'income'
  | 'fixed'
  | 'credit'
  | 'variable'
  | 'otherVariable'
  | 'funded'
  | 'leisure'
  | 'saving'
  | 'free'
  | 'potential'
  | 'expenses'
  | 'average'
  | 'paidSaving'
  | 'paidFree'
  | 'incoming'
  | 'outgoing'
  | 'actual'
  | 'wealth'
  | 'financed'
  | 'burden'
export type BalanceKey =
  | 'savings'
  | 'freeSavings'
  | 'bound'
  | 'emergency'
  | 'available'
  | 'reserve'
  | 'gross'
  | 'net'
  | 'debt'
  | 'assets'
  | 'stock'
  | 'other'
  | 'pensionCapital'
  | 'longTerm'
  | 'cash'

function budgetGroups(row: Pick<Month, 'lines'>, key: BudgetKey, sign: number): Group[] {
  const l = row.lines
  const fixed = group(
    'Fixkosten',
    signed(
      l.fixed.filter((e) => !e.loan),
      -1,
    ),
  )
  const credit = group('Kreditraten', signed(l.credit, -1))
  const other = group('Weitere variable Kosten', signed(l.variable, -1))
  const leisure = group('Freizeit & Konsum', signed(l.leisure, -1))
  const expenses = [fixed, credit, other, leisure]
  const groups: Record<BudgetKey, Group[]> = {
    bonus: [group('Sonderzahlungen', l.bonus)],
    special: [group('Sonder- und Schlussraten', l.special)],
    purchases: [group('Anschaffungen', l.purchases)],
    income: [group('Einnahmen', l.income)],
    fixed: [fixed],
    credit: [credit],
    variable: [other, leisure],
    otherVariable: [other],
    funded: [group('Aus Rücklagen gedeckt', l.funded)],
    leisure: [leisure],
    saving: [group('Sparraten', l.saving)],
    free: [
      group('Einnahmen', l.income),
      ...expenses,
      group('Aus Rücklagen gedeckt', l.funded),
      group('Sparraten', signed(l.saving, -1)),
    ],
    potential: [],
    expenses,
    average: expenses,
    burden: expenses,
    paidSaving: [group('Gebuchte Sparraten', l.paidSaving)],
    paidFree: [
      group('Gebuchte Einnahmen', l.paidIncome),
      group('Gebuchte Fixkosten und Raten', signed(l.paidFixed, -1)),
      group('Gebuchte variable Ausgaben', signed([...l.paidOther, ...l.paidLeisure], -1)),
      group('Aus Rücklagen gedeckt', l.paidFunded),
      group('Gebuchte Sparraten', signed(l.paidSaving, -1)),
    ],
    incoming: [group('Zahlungseingänge', l.incoming)],
    outgoing: [group('Zahlungsausgänge', signed(l.outgoing, -1))],
    actual: [group('Zahlungseingänge', l.incoming), group('Zahlungsausgänge', signed(l.outgoing, -1))],
    wealth: [group('Entnahmen aus Vermögen', signed(l.wealth, -1))],
    financed: [group('Kreditfinanzierung', l.financed)],
  }
  groups.potential = groups.free
  const chosen = groups[key]
  return sign === 1 ? chosen : chosen.map((g) => group(g.title, signed(g.lines, sign)))
}

export function budgetDetail(
  rows: Pick<Month, 'lines' | 'date' | 'consumption'>[],
  key: BudgetKey,
  sign = 1,
  scenario?: string,
): Detail {
  const first = rows[0],
    last = rows.at(-1)!
  const monthly = rows.length === 1
  const groups = rows.flatMap((r) =>
    budgetGroups(r, key, sign).map((g) => (monthly ? g : { ...g, title: month(r.date) + ' · ' + g.title })),
  )
  const category: Partial<Payment> =
    key === 'income' || key === 'incoming' || key === 'bonus'
      ? { type: 'Einnahme', fixed: false }
      : key === 'saving' || key === 'paidSaving'
        ? { type: 'Rücklage', category: 'Sparrate', fixed: false }
        : {
            fixed: key === 'fixed',
            account: key === 'leisure' ? (last.consumption.rule?.account ?? '') : '',
            variableCategory:
              key === 'leisure' ? last.consumption.categories.find((c) => !c.archived)?.id : undefined,
          }
  const budget = last.consumption
  return {
    groups,
    scenario,
    periods: monthly ? undefined : rows.map((r) => month(r.date)),
    addLoan: key === 'credit' ? last.date : undefined,
    subtitle: monthly ? month(last.date) : month(first.date) + ' – ' + month(last.date),
    divisor: key === 'average' ? rows.length : undefined,
    floor: key === 'potential' ? 0 : undefined,
    note:
      key === 'free' || key === 'potential'
        ? 'Einnahmen abzüglich Fixkosten, Kreditraten, variabler Kosten und Sparraten. Gedeckte Ausgaben werden wieder hinzugerechnet.'
        : key === 'variable' || key === 'leisure'
          ? 'Nur der Anteil aus dem Monatsbudget zählt. Der offene Planwert ergänzt die Einzelbuchungen bis zum Budget.'
          : undefined,
    add:
      key === 'credit' || key === 'financed' || key === 'special'
        ? undefined
        : { ...category, date: last.date, interval: 'Einmalig' },
    budget:
      monthly && ['variable', 'leisure', 'free', 'potential', 'expenses', 'burden'].includes(key)
        ? budget
        : undefined,
  }
}

export function balanceDetail(
  plan: Plan,
  snap: Balance,
  date: string,
  key: BalanceKey,
  sign = 1,
  scenario?: string,
): Detail {
  const estimated = snap.estimated ?? date > today()
  const accounts = plan.assets.filter((a) => snap.balances.has(a.id))
  const accountLines = (get: (id: string) => number, category?: string) =>
    accounts
      .map((a) => line(a.name, get(a.id), { id: a.id, date, account: a.id, category: category ?? a.purpose }))
      .filter((e) => e.amount)
  const part = (k: 'bound' | 'free' | 'emergency' | 'locked' | 'reserve') =>
    accountLines((id) => snap.portions.get(id)?.[k] ?? 0).map((e) => {
      const id = e.id!
      const entries = plan.pots.filter(
        (p) =>
          reserveAccounts(p).includes(id) &&
          (k === 'reserve' || (p.emergency ? k === 'emergency' : k === 'bound')),
      )
      const allocations = entries.map((p) =>
        line(
          p.name,
          p.emergency ? (snap.emergencyCoverage.get(p.id)?.get(id) ?? 0) : (snap.pots.get(p.id) ?? 0),
          { account: id, detail: potDetail(snap, p, date), date },
        ),
      )
      const base = accountDetail({ ...snap, date }, id)
      const groups = [...base.groups]
      const balance = snap.balances.get(id) ?? 0
      if (balance !== e.amount)
        groups.push(
          group('Übriges Kontoguthaben', [
            line('Andere Anteile', round(e.amount - balance), { date, account: id }),
          ]),
        )
      return { ...e, detail: { ...base, groups, allocations } }
    })
  const free = group('Freie Rücklagen', part('free'))
  const bound = group('Zweckgebunden', part('bound'))
  const cash = group(
    'Kontostände',
    accountLines((id) => snap.balances.get(id)!).map((e) => ({
      ...e,
      detail: accountDetail({ ...snap, date }, e.id!),
    })),
  )
  const assets = plan.assets
    .filter((a) => snap.assetBalances.has(a.id))
    .map((a) => line(a.name, snap.assetBalances.get(a.id)!, { id: a.id, date, category: a.type }))
  const stock = group(
    'Wertpapiere',
    assets.filter((e) => e.category === 'Aktien' || e.category === 'Wertpapierdepot'),
  )
  const other = group(
    'Sonstige Anlagen',
    assets.filter((e) => !stock.lines.includes(e)),
  )
  const pension = group(
    'Vorsorgevermögen',
    plan.retirement.map((p) =>
      line(p.name, snap.pensionValues.get(p.id) ?? 0, {
        id: p.id,
        date,
        category: p.type,
        account: p.account,
      }),
    ),
  )
  const debt = group('Restschuld', [])
  if (key === 'debt' || key === 'net') {
    const book = ledger(plan)
    debt.lines = book.loans
      .map(({ loan: l }) =>
        line(l.name, book.debt(date, estimated, l.id), {
          id: l.id,
          date,
          account: l.account,
          loan: true,
          category: l.type,
        }),
      )
      .filter((e) => e.amount)
  }
  const gross = [cash, stock, other, pension]
  const groups: Record<BalanceKey, Group[]> = {
    cash: [cash],
    assets: [stock, other],
    stock: [stock],
    other: [other],
    pensionCapital: [pension],
    debt: [debt],
    gross,
    net: [...gross, group('Offene Kredite', signed(debt.lines, -1))],
    savings: [free, bound, group('Notgroschen', part('emergency'))],
    freeSavings: [free],
    bound: [bound],
    emergency: [group('Notgroschen', part('emergency'))],
    reserve: [group('Rücklagen in Spartöpfen', part('reserve'))],
    available: [
      cash,
      group('Notgroschen', signed(part('emergency'), -1)),
      group('Zweckgebunden', signed(bound.lines, -1)),
      group('Gebundenes Vermögen', signed(part('locked'), -1)),
    ],
    longTerm: [group('Gebundenes Vermögen', part('locked')), stock, pension],
  }
  const breakdown = groups[key]
  const reserveKeys = ['savings', 'freeSavings', 'bound', 'emergency', 'reserve', 'available']
  return {
    scenario,
    subtitle: date + ' · ' + (estimated ? 'Prognose' : 'Bestand'),
    reserveSummary:
      key === 'emergency'
        ? {
            target: snap.emergencyTarget,
            covered: snap.emergency,
            gap: snap.emergencyGap,
            shortfall: snap.emergencyMissing,
          }
        : undefined,
    addLoan: key === 'debt' ? date : undefined,
    groups: sign === 1 ? breakdown : breakdown.map((g) => group(g.title, signed(g.lines, sign))),
    note: reserveKeys.includes(key)
      ? 'Der Notgroschen reserviert vorhandenes Guthaben und mindert die freien Rücklagen.'
      : undefined,
    allocations: reserveKeys.includes(key)
      ? plan.pots
          .filter((p) => p.emergency || snap.balances.has(p.account))
          .map((p) =>
            line(p.name, p.emergency ? potBalance(snap, p) : (snap.pots.get(p.id) ?? 0), {
              id: p.id,
              category: p.emergency ? 'Notgroschen' : 'Zweckgebunden',
              account: p.account,
              date,
              detail: potDetail(snap, p, date),
            }),
          )
      : undefined,
    add:
      key === 'debt' || key === 'assets' || key === 'stock' || key === 'other' || key === 'pensionCapital'
        ? undefined
        : { date, interval: 'Einmalig', fixed: false },
  }
}

export function potBalance(
  snap: Pick<Balance, 'pots' | 'emergencyShortfalls' | 'emergencyCoverage'>,
  p: Pot,
) {
  if (p.emergency) return sum([...(snap.emergencyCoverage.get(p.id)?.values() ?? [])], (v) => v)
  return snap.pots.get(p.id) ?? 0
}
export function potDetail(snap: Balance, p: Pot, date: string): Detail {
  const entries = snap.potMovements.filter((e) => e.pot === p.id)
  return {
    subtitle: date + ' · ' + (p.emergency ? 'Notgroschen' : 'Zweckgebunden'),
    target: p.target,
    note: p.emergency
      ? 'Die Deckung folgt den verfügbaren Kontoständen. Im Ist zählen gebuchte Verkäufe. Die Prognose berücksichtigt geschätzte Nettoerlöse ab dem Verkaufsdatum.'
      : undefined,
    allocationTitle: p.emergency ? 'Deckung nach Konten' : undefined,
    allocations: p.emergency
      ? reserveAccounts(p).map((account) =>
          line(
            account === p.account ? 'Zielkonto' : 'Weiteres Konto',
            snap.emergencyCoverage.get(p.id)?.get(account) ?? 0,
            { account, date, detail: accountDetail({ ...snap, date }, account) },
          ),
        )
      : undefined,
    groups:
      p.emergency && p.autoCover
        ? [
            group(
              'Reserviertes Guthaben',
              reserveAccounts(p).map((account) =>
                line('Deckung', snap.emergencyCoverage.get(p.id)?.get(account) ?? 0, {
                  account,
                  date,
                  detail: accountDetail({ ...snap, date }, account),
                }),
              ),
            ),
          ]
        : [
            group('Anfangsbestand', [
              line(p.name, snap.openingPots.get(p.id) ?? 0, {
                account: p.account,
                date: month(date) + '-01',
              }),
            ]),
            group('Einzahlungen und Entnahmen', entries),
            ...(snap.emergencyShortfalls.has(p.id)
              ? [group('Unterdeckung', [line('Ungedeckter Betrag', -snap.emergencyShortfalls.get(p.id)!)])]
              : []),
          ],
    action: { kind: 'pots', item: p },
    add: {
      type: 'Rücklage',
      category: 'Sparrate',
      pot: p.id,
      account: p.sourceAccount,
      destination: p.account,
      interval: 'Einmalig',
      date,
      fixed: false,
    },
  }
}

export function differenceDetail(a: Detail, b: Detail, first: string, second: string): Detail {
  return {
    groups: [
      group('Abweichung', [line(first, total(a), { detail: a }), line(second, -total(b), { detail: b })]),
    ],
  }
}

export function accountDetail(row: Balance & { date: string }, account: string): Detail {
  const opening = row.openingBalances.get(account) ?? 0
  return {
    subtitle: row.date + ' · ' + ((row.estimated ?? row.date > today()) ? 'Prognose' : 'Bestand'),
    editAccount: account,
    groups: [
      group('Anfangsbestand', [line('Anfangsbestand', opening, { account, date: month(row.date) + '-01' })]),
      group(
        'Kontobewegungen',
        row.movements
          .filter((e) => e.account === account)
          .map((e) => ({
            ...e,
            id: e.assumption ? undefined : e.id,
            booked: e.assumption ? undefined : e.booked,
            note: e.assumption ? 'Planwert' : undefined,
          })),
      ),
    ],
    add: { date: row.date, account, interval: 'Einmalig' },
  }
}

export function consumptionDetail(
  rows: { date: string; consumption: Month['consumption'] }[],
  key: 'limit' | 'base' | 'actual' | 'planned' | 'transferred' | 'remaining',
): Detail {
  const groups: Group[] = []
  for (const { date, consumption: b } of rows) {
    const rules = [line('Monatsbudget', b.base, { date, account: b.rule?.account })]
    if (key !== 'base' && b.carry) rules.push(line('Übertrag', b.carry, { date }))
    const purchases = b.categories.flatMap((c) =>
      c.bookings.map((e) => ({ ...e, name: e.name, category: c.name, amount: e.charge, gross: e.amount })),
    )
    const transfers = b.transfers.map((e) => ({ ...e, name: e.name, category: 'Restbudget sparen' }))
    const items =
      key === 'limit' || key === 'base'
        ? rules
        : key === 'transferred'
          ? transfers
          : key === 'remaining'
            ? [...rules, ...signed([...purchases, ...transfers], -1)]
            : purchases.filter((e) => e.booked === (key === 'actual'))
    groups.push(group(month(date), items))
  }
  return {
    groups,
    subtitle: rows.length === 1 ? month(rows[0].date) : rows[0].date.slice(0, 4),
    periods: rows.length > 1 ? rows.map((r) => month(r.date)) : undefined,
    add:
      key === 'actual' || key === 'planned'
        ? {
            date: rows.at(-1)!.date,
            account: rows.at(-1)!.consumption.rule?.account,
            interval: 'Einmalig',
            fixed: false,
            variableCategory: rows.at(-1)!.consumption.categories.find((c) => !c.archived)?.id,
          }
        : undefined,
  }
}

export function forecastDetail(
  plan: Plan,
  row: Month,
  key: BalanceKey | 'cost' | 'realNet' | 'pension' | 'saving' | 'free' | 'burden' | 'leisure',
  scenario?: string,
): Detail {
  if (key === 'cost') return { groups: [group('Kreditkosten bis zum Stichtag', row.costs)], scenario }
  if (key === 'realNet')
    return {
      groups: [
        group('Kaufkraft', [
          line('Nettovermögen', row.net),
          line('Inflationsausgleich', row.realNet - row.net, {
            note: plan.profile.inflation + ' % pro Jahr',
          }),
        ]),
      ],
      scenario,
    }
  if (key === 'pension')
    return {
      groups: [
        group(
          'Monatsrente netto',
          row.lines.income.filter((e) => e.category === 'Rente'),
        ),
      ],
      scenario,
    }
  if (key === 'saving' || key === 'free' || key === 'burden' || key === 'leisure')
    return budgetDetail([row], key, key === 'burden' || key === 'leisure' ? -1 : 1, scenario)
  return balanceDetail(plan, row, row.date, key, 1, scenario)
}

export type ReviewKey =
  | 'income'
  | 'fixed'
  | 'credit'
  | 'otherVariable'
  | 'leisure'
  | 'funded'
  | 'wealth'
  | 'financed'
  | 'saving'
  | 'free'
export function reviewDetails(row: Month, key: ReviewKey) {
  const sign = ['fixed', 'credit', 'otherVariable', 'leisure', 'wealth'].includes(key) ? -1 : 1
  const planned = budgetDetail([row], key, sign)
  const l = row.lines
  const lines: Record<ReviewKey, import('./metric.ts').Line[]> = {
    income: l.paidIncome,
    credit: l.paidFixed.filter((e) => e.loan),
    fixed: l.paidFixed.filter((e) => !e.loan),
    otherVariable: l.paidOther,
    leisure: l.paidLeisure,
    funded: l.paidFunded,
    wealth: l.paidWealth,
    financed: l.paidFinanced,
    saving: l.paidSaving,
    free: [],
  }
  const paid =
    key === 'free'
      ? budgetDetail([row], 'paidFree')
      : { ...planned, budget: undefined, groups: [group('Gebucht', lines[key])] }
  return [planned, paid, differenceDetail(paid, planned, 'Ist', 'Soll')] as const
}

export function savingsForecast(plan: Plan, rows: Month[]): Detail {
  const last = rows.at(-1)!
  const detail = balanceDetail(plan, last, last.date, 'savings')
  return {
    ...detail,
    history: rows.map((r) =>
      line(month(r.date), r.savings, {
        date: r.date,
        detail: { build: () => balanceDetail(plan, r, r.date, 'savings') },
      }),
    ),
  }
}
