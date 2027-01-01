import { group, line, signed } from './metric.ts'
import { budgetDetail, balanceDetail } from './details.ts'
import { Metrics, type MetricItem } from './metricDialog.tsx'
import { planMonth, planningDay } from './model.ts'
import { useState } from 'react'
import { Download, Search } from 'lucide-react'
import { month, shift, today, newPayment, newJob } from './model.ts'
import { business, ledger, outlookPlan, monthRows, occurrence, paymentAmount, isBooked } from './finance.ts'
import { MonthReview } from './monthly.tsx'
import { converted, spendingName } from './spending.ts'
import { useAccountDetails, ForecastWarnings } from './accounts.tsx'
import { BudgetRing } from './insights.tsx'
import { notice } from './contracts.tsx'
import { potRate } from './savings.ts'
import { download } from './storage.ts'
import {
  Add,
  bookingEditor,
  euro,
  Money,
  Section,
  Row,
  Select,
  Empty,
  Pager,
  PeriodSwitch,
  dateLabel,
  more,
  useApp,
} from './ui.tsx'
import { PaymentIcon } from './dashboard.tsx'
import { needsAssignment, transferTarget } from './assignment.ts'
import { allocation, fundingAccount, fundingLabels, wealthTitle } from './funding.ts'

export function Book() {
  const { data, edit, update } = useApp()
  const [m, set] = useState(planMonth(data))
  const details = useAccountDetails(m)
  const [search, find] = useState('')
  const [account, selectAccount] = useState('')
  const [type, filter] = useState('Alle')
  const book = ledger(data.plan)
  const b = monthRows(outlookPlan(data.plan, data.outlook), [m])[0]
  const snap = book.snapshot(today())
  const active = new Map(book.payments.map((p) => [p.id, p]))
  const list = data.plan.payments
    .filter(
      (p) =>
        (!converted(data.plan.spending, p, m) || isBooked(p, occurrence(p, m))) &&
        occurrence(active.get(p.id) ?? p, m) >= data.startDate &&
        (type === 'Alle' || p.type === type) &&
        (!account ||
          (account === 'unassigned'
            ? needsAssignment(data.plan, p)
            : p.account === account ||
              p.destination === account ||
              p.funding.some((part) => fundingAccount(data.plan, part) === account) ||
              transferTarget(data.plan, p) === account)) &&
        (p.name + ' ' + spendingName(data.plan.spending, p)).toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
  const fromWealth = list.filter((p) => allocation(p).wealth > 0)
  return (
    <>
      <div className="tools">
        <Pager period={m} set={set} />
        <select
          aria-label="Prognoseumfang"
          value={data.outlook}
          onChange={(e) => update({ ...data, outlook: e.target.value as typeof data.outlook })}
        >
          <option>Bestätigt</option>
          <option value="Erwartet">Mit erwarteten Beträgen</option>
          <option value="Alle">Alle Ereignisse</option>
        </select>
        <Add
          kind="payments"
          item={{ ...newPayment(), date: m === month(data.startDate) ? data.startDate : m + '-01' }}
        />
      </div>
      {details.dialog}
      <ForecastWarnings rows={[b]} />
      <Metrics
        items={[
          ['Einnahmen', b.income, budgetDetail([b], 'income')],
          ['Fixkosten', -b.fixed + b.credit, budgetDetail([b], 'fixed')],
          ['Variable Kosten', -b.variable, budgetDetail([b], 'variable')],
          ['Sparrate', b.saving, budgetDetail([b], 'saving')],
          ['Frei verfügbar', b.free, budgetDetail([b], 'free')],
          ['Zusätzliches Sparpotenzial', b.potential, budgetDetail([b], 'potential')],
          ['Aktuelle Ersparnisse', snap.savings, balanceDetail(data.plan, snap, today(), 'savings')],
          ['Freie Rücklagen', b.freeSavings, balanceDetail(data.plan, b, b.date, 'freeSavings')],
          ['Zweckgebunden', b.bound, balanceDetail(data.plan, b, b.date, 'bound')],
          ['Kreditraten', b.credit, budgetDetail([b], 'credit', -1)],
          ...(b.known
            ? ([
                [
                  b.estimated ? 'Ersparnisse · Prognose' : 'Ersparnisse · Monatsende',
                  b.savings,
                  balanceDetail(data.plan, b, b.date, 'savings'),
                ],
                [
                  b.estimated ? 'Kontostand · Prognose' : 'Kontostand · Monatsende',
                  b.cash,
                  () => details.show(null),
                ],
              ] as MetricItem[])
            : []),
          ...data.plan.assets
            .filter((a) => a.type === 'Guthaben' && b.balances.has(a.id))
            .map(
              (a) =>
                [a.name + ' · Monatsende', b.balances.get(a.id)!, () => details.show(a)] as [
                  string,
                  number,
                  () => void,
                ],
            ),
        ]}
      />
      {!b.known && <p>Für diesen Monat fehlen historische Kontostände.</p>}
      <Section title="Buchungen">
        <p>
          Das Monatsbudget enthält geplante Beträge und verteilt regelmäßige Beträge gleichmäßig. Der
          Zahlungsstrom enthält die vollständigen verbuchten Zahlungen.
        </p>
        <div className="tools">
          <label className="search">
            <Search />
            <input
              placeholder="Buchung suchen"
              aria-label="Buchung suchen"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <select aria-label="Konto filtern" value={account} onChange={(e) => selectAccount(e.target.value)}>
            <option value="">Alle Konten</option>
            <option value="unassigned">Ohne Zuordnung</option>
            {data.plan.assets
              .filter((a) => a.type === 'Guthaben')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
          <Select
            label="Art"
            value={type}
            set={filter}
            options={[
              'Alle',
              'Ausgabe',
              'Einnahme',
              'Rücklage',
              'Umbuchung',
              'Entnahme',
              'Abgleich',
              'Wertpapierkauf',
            ]}
          />
        </div>
        {list
          .filter((p) => !fromWealth.includes(p))
          .map((p) => (
            <Row
              key={p.id}
              title={p.name}
              detail={[
                spendingName(data.plan.spending, p),
                p.interval,
                dateLabel(occurrence(p, m)),
                p.end && 'bis ' + dateLabel(p.end),
                p.status,
                !active.has(p.id) && 'Bereits über die Gehaltsserie verbucht',
                isBooked(p, occurrence(p, m)) ? 'Gebucht' : 'Geplant',
                p.funding.length
                  ? fundingLabels.Kredit
                  : data.plan.assets.find((a) => a.id === p.account)?.name || 'Ohne Zuordnung',
                data.plan.assets.find((a) => a.id === transferTarget(data.plan, p))?.name,
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={
                p.correction
                  ? p.correction.after - p.correction.before
                  : (p.type === 'Ausgabe' ? -1 : 1) * paymentAmount(p, m)
              }
              icon={<PaymentIcon category={p.category} />}
              click={() =>
                edit({
                  kind: 'payments',
                  item: p,
                  occurrence: p.interval === 'Einmalig' ? undefined : occurrence(p, m),
                })
              }
            >
              {more}
            </Row>
          ))}
        {!list.length && <Empty text="Keine passenden Buchungen." />}
      </Section>
      {fromWealth.length > 0 && (
        <Section title={wealthTitle}>
          {fromWealth.map((p) => {
            const { parts, budget, wealth } = allocation({ ...p, amount: paymentAmount(p, m) })
            const detail = parts.map((part) => {
              const account = data.plan.assets.find((a) => a.id === fundingAccount(data.plan, part))
              return part.type === 'Rücklagen'
                ? data.plan.pots.find((pot) => pot.id === part.pot)?.name
                : part.type === 'Kredit'
                  ? fundingLabels.Kredit
                  : account?.name
            })
            return (
              <Row
                key={p.id}
                title={p.name}
                detail={[dateLabel(p.date), isBooked(p, p.date) ? 'Gebucht' : 'Geplant', ...detail].join(
                  ' · ',
                )}
                amount={-wealth}
                click={() => edit({ kind: 'payments', item: p })}
              >
                {budget !== 0 || parts.some((part) => part.type === 'Kredit') ? (
                  <small>
                    Gesamt <Money value={paymentAmount(p, m)} />
                  </small>
                ) : null}
                {more}
              </Row>
            )
          })}
        </Section>
      )}
      <MonthReview key={m} m={m} book={book} budget={b} />
      <BudgetRing budget={b} />
    </>
  )
}
export function Calendar() {
  const { data } = useApp()
  const [period, set] = useState(planMonth(data))
  const [status, filter] = useState('Alle')
  const year = period.length === 4
  const book = ledger(data.plan)
  const months = year
    ? Array.from({ length: 12 }, (_, i) => month(shift(period + '-01-01', i))).filter(
        (m) => m >= month(data.startDate),
      )
    : [period]
  return (
    <>
      <div className="tools">
        <PeriodSwitch period={period} set={set} />
        <Add
          kind="payments"
          item={{
            ...newPayment(),
            date: months[0] === month(data.startDate) ? data.startDate : months[0] + '-01',
            interval: 'Einmalig',
          }}
        />
      </div>
      <Section
        title="Geplante Zahlungen"
        tools={
          <Select
            label="Status"
            options={['Alle', 'Gebucht', 'Geplant', 'Bestätigt', 'Erwartet', 'Geschätzt', 'Hypothetisch']}
            value={status}
            set={filter}
          />
        }
      >
        {months.map((m) => {
          return (
            <div key={m}>
              {year && <h3>{dateLabel(m + '-01', { month: 'long' })}</h3>}
              <MonthEvents m={m} status={status} book={book} />
            </div>
          )
        })}
      </Section>
    </>
  )
}
export function MonthEvents({
  m,
  status = 'Alle',
  book,
}: {
  m: string
  status?: string
  book: ReturnType<typeof ledger>
}) {
  const { data, edit, update } = useApp()
  const plan = data.plan
  const list = book
    .events(m, true)
    .filter((e) => e.date >= data.startDate)
    .filter((e) => status === 'Alle' || status === e.status || status === (e.booked ? 'Gebucht' : 'Geplant'))
  const pots =
    status === 'Alle' || status === 'Geplant' || status === 'Erwartet'
      ? book.plannedPots(m).filter((p) => potRate(p, m) > 0 || p.changes.some((c) => month(c.date) === m))
      : []
  function change(e: (typeof list)[number]) {
    edit(bookingEditor(plan, e.id, e.date))
  }
  function pay(id: string, date: string) {
    const rows = book.loans.find((x) => x.loan.id === id)!.rows
    const paid = rows.filter((r) => r.date <= date).map((r) => r.date)
    const payments = plan.payments.map((p) =>
      p.id !== id
        ? p
        : { ...p, funding: p.funding.map((part) => (part.type === 'Kredit' ? { ...part, paid } : part)) },
    )
    const loans = plan.loans.map((l) => {
      if (l.id !== id) return l
      return { ...l, paid, bookedUntil: '', booked: l.payout ? true : l.booked }
    })
    update({ ...data, plan: { ...plan, payments, loans } })
  }
  return (
    <>
      {status === 'Alle' &&
        plan.payments
          .filter((p) => notice(p) >= data.startDate && notice(p).startsWith(m))
          .map((p) => (
            <Row
              key={p.id}
              title={p.name}
              detail={'Kündigungsfrist · ' + dateLabel(notice(p))}
              click={() => edit({ kind: 'payments', item: p })}
            />
          ))}
      {list.map((e, i) => (
        <div key={i} className="calendarEvent">
          <Row
            title={e.name}
            detail={[
              dateLabel(e.date),
              e.type === 'Umbuchung' ? 'Umbuchung' : e.category,
              e.status,
              e.booked ? 'Gebucht' : 'Geplant',
              e.funding.length
                ? e.funding.map((part) => fundingLabels[part.type]).join(' · ')
                : plan.assets.find((a) => a.id === e.account)?.name || 'Ohne Zuordnung',
              ['Umbuchung', 'Rücklage', 'Entnahme'].includes(e.type) &&
                plan.assets.find(
                  (a) => a.id === (e.destination || plan.pots.find((x) => x.id === e.pot)?.account),
                )?.name,
            ]
              .filter(Boolean)
              .join(' · ')}
            icon={<PaymentIcon category={e.category} />}
            amount={e.flow || e.amount}
            click={() => change(e)}
          >
            {more}
          </Row>
          {e.source === 'loan' &&
            e.date <= today() &&
            !e.booked &&
            (!plan.payments.some((p) => p.id === e.id) ||
              plan.payments.some((p) => p.id === e.id && isBooked(p, p.date))) && (
              <button
                onClick={() => {
                  if (confirm('Alle Kreditraten bis ' + dateLabel(e.date) + ' als erfolgt verbuchen?'))
                    pay(e.id, e.date)
                }}
              >
                Bis hier verbuchen
              </button>
            )}
          {e.source === 'payment' && !e.booked && plan.payments.some((p) => p.id === e.id) && (
            <div className="tools">
              {e.status !== 'Bestätigt' && (
                <button
                  onClick={() =>
                    update({
                      ...data,
                      plan: {
                        ...plan,
                        payments: plan.payments.map((p) =>
                          p.id === e.id ? { ...p, status: 'Bestätigt' } : p,
                        ),
                      },
                    })
                  }
                >
                  Bestätigen
                </button>
              )}
              <button onClick={() => change(e)}>
                {e.date <= today() ? 'Verbuchen oder verschieben' : 'Verschieben'}
              </button>
            </div>
          )}
        </div>
      ))}
      {pots.map((p) => (
        <Row
          key={p.id}
          title={p.name}
          detail={p.changes.some((c) => month(c.date) === m) ? 'Geänderte Sparrate' : 'Geplante Sparrate'}
          amount={potRate(p, m)}
          click={() => edit({ kind: 'pots', item: p })}
        >
          {more}
        </Row>
      ))}
      {!list.length && !pots.length && <p>Keine Zahlungen</p>}
    </>
  )
}
export function Business() {
  const { data, update, edit } = useApp()
  const [period, set] = useState(planMonth(data))
  const [tax, setTax] = useState(String(data.plan.tax))
  const b = business(data.plan, period)
  const entries = data.plan.jobs
    .filter((j) => j.date.startsWith(period) && j.date >= data.startDate)
    .sort((a, b) => b.date.localeCompare(a.date))
  const jobs = data.plan.jobs
    .filter((j) => j.date.startsWith(period))
    .map((j) => line(j.name, j.amount, { ...j, category: j.type, booked: !j.open && j.date <= today() }))
  const income = jobs.filter((j) => j.booked && j.category === 'Einnahme')
  const expenses = signed(
    jobs.filter((j) => j.booked && j.category === 'Betriebsausgabe'),
    -1,
  )
  const profit = [group('Einnahmen', income), group('Betriebsausgaben', expenses)]
  const taxNote = 'Steuerrücklage · ' + data.plan.tax + ' % vom positiven Gewinn'
  const businessDetail = (groups: import('./metric.ts').Group[]) => ({
    groups,
    subtitle: period,
    action: {
      kind: 'jobs' as const,
      item: { ...newJob(), date: planningDay(data), account: data.plan.businessAccount, open: true },
    },
  })
  function csv() {
    const quote = (s: string) => '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
    const lines = entries.map((j) =>
      [
        j.date,
        quote(j.name),
        j.type,
        j.open || j.date > today() ? 'Offen' : 'Bezahlt',
        j.amount.toFixed(2).replace('.', ','),
      ].join(';'),
    )
    download(
      'Nebengewerbe-' + period + '.csv',
      '\uFEFF' + ['Datum;Auftrag;Art;Status;Betrag (EUR)', ...lines].join('\r\n'),
      'text/csv;charset=utf-8',
    )
  }
  return (
    <>
      <div className="tools">
        <PeriodSwitch period={period} set={set} />
        <label>
          Geschäftskonto
          <select
            value={data.plan.businessAccount}
            onChange={(e) => update({ ...data, plan: { ...data.plan, businessAccount: e.target.value } })}
          >
            <option value="">Ohne Zuordnung</option>
            {data.plan.assets
              .filter((a) => a.type === 'Guthaben')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </label>
        {data.plan.businessAccount && (
          <button
            onClick={() =>
              edit({
                kind: 'payments',
                item: {
                  ...newPayment(),
                  type: 'Umbuchung',
                  account: data.plan.businessAccount,
                  date: planningDay(data),
                  interval: 'Einmalig',
                },
              })
            }
          >
            Privat umbuchen
          </button>
        )}
        <button onClick={csv}>
          <Download />
          CSV
        </button>
        <Add
          kind="jobs"
          item={{ ...newJob(), date: planningDay(data), account: data.plan.businessAccount, open: true }}
        />
      </div>
      <Metrics
        items={[
          ['Einnahmen', b.income, businessDetail([profit[0]])],
          [
            'Erwartete Einnahmen',
            business(data.plan, period, true).income - b.income,
            businessDetail([
              group(
                'Offene Einnahmen',
                jobs.filter((j) => !j.booked && j.category === 'Einnahme'),
              ),
            ]),
          ],
          ['Betriebsausgaben', -b.expense, businessDetail([profit[1]])],
          ['Gewinn', b.profit, businessDetail(profit)],
          [
            'Offener Saldo',
            b.open,
            businessDetail([
              group(
                'Offene Posten',
                jobs
                  .filter((j) => !j.booked)
                  .map((j) => ({ ...j, amount: j.category === 'Einnahme' ? j.amount : -j.amount })),
              ),
            ]),
          ],
          [
            'Steuerrücklage',
            b.tax,
            {
              ...businessDetail([group(taxNote, [line('Gewinn × ' + data.plan.tax + ' %', b.tax)])]),
              note: 'Gewinn vor Steuern · ' + (data.private ? '•••• €' : euro(b.profit)),
            },
          ],
          [
            'Nach Rücklage',
            b.profit - b.tax,
            businessDetail([...profit, group(taxNote, [line('Steuerrücklage', -b.tax)])]),
          ],
        ]}
      />
      <Section title="Aufträge und Ausgaben">
        <form
          className="tools"
          onSubmit={(e) => {
            e.preventDefault()
            update({ ...data, plan: { ...data.plan, tax: +tax } })
          }}
        >
          <label>
            Steuerrücklage (%)
            <input
              type="number"
              step=".01"
              min="0"
              max="100"
              required
              value={tax}
              onChange={(e) => setTax(e.target.value)}
            />
          </label>
          <button>Übernehmen</button>
        </form>
        <p>
          Bezahlt markierte Vorgänge fließen automatisch in das Haushaltsbudget ein. Offene Vorgänge sind in
          der Prognose enthalten. Die Rücklage dient der Planung.
        </p>
        {entries.map((j) => (
          <Row
            key={j.id}
            title={j.name}
            detail={
              dateLabel(j.date) + ' · ' + j.type + ' · ' + (j.open || j.date > today() ? 'Offen' : 'Bezahlt')
            }
            amount={j.type === 'Einnahme' ? j.amount : -j.amount}
            click={() => edit({ kind: 'jobs', item: j })}
          >
            {more}
          </Row>
        ))}
        {!entries.length && <Empty text="Keine Vorgänge in diesem Zeitraum." />}
      </Section>
    </>
  )
}
