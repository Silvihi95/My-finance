import { consumptionDetail } from './details.ts'
import { Metrics, MetricButton } from './metricDialog.tsx'
import { useState } from 'react'
import { ChevronRight, Plus, ShoppingBag } from 'lucide-react'
import { monthRows, outlookPlan, paymentAmount, occurrence, isBooked } from './finance.ts'
import { canConvert, spendingRuleAt } from './spending.ts'
import {
  id,
  month,
  newPayment,
  planMonth,
  planningDay,
  round,
  shift,
  spendingCategory,
  spendingRule,
  suggestedBudget,
  sum,
  today,
  type Plan,
  type Spending,
  type Payment,
} from './model.ts'
import {
  bookingEditor,
  Chart,
  dateLabel,
  Modal,
  Money,
  Pager,
  periodLabel,
  Row,
  Section,
  useApp,
} from './ui.tsx'

type Budget = ReturnType<typeof monthRows>[number]['consumption']
type Category = Spending['categories'][number]
type Rule = Spending['rules'][number]

function BudgetInput({
  label,
  value,
  set,
  optional = false,
}: {
  label: string
  value: string
  set: (value: string) => void
  optional?: boolean
}) {
  const { data } = useApp()
  return (
    <label>
      {label}
      <input
        type={data.private ? 'password' : 'text'}
        inputMode="decimal"
        pattern="[0-9]+([.,][0-9]{1,2})?"
        required={!optional}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}

function CategoryEditor({ category, close }: { category?: Category; close: () => void }) {
  const { data, update } = useApp()
  const { spending } = data.plan
  const [name, setName] = useState(category?.name ?? '')
  const [limit, setLimit] = useState(category?.limit?.toString() ?? '')
  const [archived, setArchived] = useState(category?.archived ?? false)
  const [error, setError] = useState('')
  return (
    <Modal title={category ? 'Kategorie bearbeiten' : 'Neue Kategorie'} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const result = spendingCategory.safeParse({
            name,
            id: category?.id ?? id(),
            limit: limit ? Number(limit.replace(',', '.')) : undefined,
            archived,
          })
          if (!result.success) return setError('Bitte prüfe den Namen und das Teilbudget.')
          if (
            spending.categories.some(
              (c) => c.id !== category?.id && c.name.toLowerCase() === result.data.name.toLowerCase(),
            )
          )
            return setError('Der Kategoriename ist bereits vergeben.')
          const categories = category
            ? spending.categories.map((c) => (c.id === category.id ? result.data : c))
            : [...spending.categories, result.data]
          update({ ...data, plan: { ...data.plan, spending: { ...spending, categories } } })
          close()
        }}
      >
        <label>
          Name der Kategorie
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </label>
        <BudgetInput label="Monatliches Teilbudget (€)" value={limit} set={setLimit} optional />
        <small>Teilbudgets sind Richtwerte innerhalb des Monatsbudgets.</small>
        {category && (
          <label className="check">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
            Kategorie archivieren
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary">Speichern</button>
      </form>
    </Modal>
  )
}

function CategoryDetails({
  category,
  budget,
  period,
  close,
}: {
  category: Budget['categories'][number]
  budget: Budget
  period: string
  close: () => void
}) {
  const { data, edit } = useApp()
  const { plan } = data
  const create = () => {
    close()
    edit({
      kind: 'payments',
      item: {
        ...newPayment(),
        interval: 'Einmalig',
        date: period === planMonth(data) ? planningDay(data) : period + '-01',
        fixed: false,
        variableCategory: category.id,
        account: budget.rule?.account || plan.defaultAccount,
      },
    })
  }
  return (
    <Modal title={category.name} close={close}>
      <div className="accountDetails">
        <div className="sectionHead">
          <b>{periodLabel(period)}</b>
          {!category.archived && (
            <button className="primary" onClick={create}>
              <Plus /> Ausgabe
            </button>
          )}
        </div>
        {category.bookings.length === 0 && <p>Für diesen Monat gibt es keine Buchungen.</p>}
        {category.bookings.map((e) => {
          const item = plan.payments.find((p) => p.id === e.id)!
          const account = plan.assets.find((a) => a.id === item.account)?.name
          return (
            <Row
              key={e.id}
              title={item.name}
              amount={-e.amount}
              detail={[
                dateLabel(e.date),
                e.booked ? 'Gebucht' : 'Geplant',
                account,
                e.amount !== e.charge &&
                  'Aus Monatsbudget ' +
                    (data.private
                      ? '•••• €'
                      : e.charge.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })),
              ]
                .filter(Boolean)
                .join(' · ')}
              click={() => {
                close()
                edit(bookingEditor(plan, e.id, e.date))
              }}
            >
              <ChevronRight />
            </Row>
          )
        })}
      </div>
    </Modal>
  )
}

export function SpendingCard({
  month: period,
  budget,
  full = false,
}: {
  month: string
  budget: Budget
  full?: boolean
}) {
  const { data, go, edit } = useApp()
  const [selected, select] = useState('')
  const category = budget.categories.find((c) => c.id === selected)
  const { rule, limit, actual, planned, transferred, remaining, carry } = budget
  const spent = round(actual + planned + transferred)
  const categories = budget.categories.filter((c) => c.bookings.length || (full && !c.archived))
  const percent = (v: number, max: number) => (max ? Math.min(100, (v / max) * 100) : v ? 100 : 0)
  return (
    <Section
      title={full ? 'Freizeit & Konsum' : 'Variable Ausgaben'}
      tools={
        full ? (
          <small>{periodLabel(period)}</small>
        ) : (
          <button className="link" onClick={() => go('Variable Ausgaben')}>
            Öffnen <ChevronRight />
          </button>
        )
      }
    >
      <div className="spendingMetrics">
        {(
          [
            ['Monatsbudget', 'limit'],
            ['Tatsächlich', 'actual'],
            ['Geplant', 'planned'],
            ['Verbleibend', 'remaining'],
          ] as const
        ).map(([label, key]) => {
          const value = budget[key]
          const inactive = !rule && (key === 'limit' || key === 'remaining')
          return (
            <MetricButton
              key={key}
              className="spendingValue"
              item={[
                label,
                value,
                inactive
                  ? {
                      groups: [],
                      subtitle: period,
                      unconfigured: true,
                      note: 'Für diesen Monat ist noch kein Budget eingerichtet. Unter „Budget planen“ kannst du die Höhe und das Konto festlegen.',
                    }
                  : consumptionDetail([{ date: period + '-01', consumption: budget }], key),
              ]}
            >
              <small>{label}</small>
              <strong>{inactive ? key === 'limit' ? 'Offen' : '–' : <Money value={value} />}</strong>
            </MetricButton>
          )
        })}
      </div>
      {rule ? (
        <>
          <div
            className="spendingTrack"
            role="progressbar"
            aria-label="Budgetauslastung"
            aria-valuenow={Math.round(percent(spent, limit))}
          >
            <span style={{ width: percent(actual, limit) + '%' }} />
            <span style={{ width: percent(planned + transferred, limit) + '%' }} />
          </div>
          <small>
            {carry > 0 && (
              <>
                Übertrag <Money value={carry} /> ·{' '}
              </>
            )}
            {transferred > 0 && (
              <>
                Sparen <Money value={transferred} /> ·{' '}
              </>
            )}
            {remaining < 0 ? 'Budget überschritten' : 'Gebucht und geplant'}
          </small>
        </>
      ) : (
        <p>
          Budget einrichten · Vorschlag <Money value={suggestedBudget} />
        </p>
      )}
      {budget.gross !== round(actual + planned) && (
        <p>
          Gesamtausgaben <Money value={budget.gross} /> · Davon außerhalb des Monatsbudgets{' '}
          <Money value={round(budget.gross - actual - planned)} />
        </p>
      )}
      <div className="spendingCategories">
        {categories.map((c) => {
          const used = round(c.actual + c.planned)
          const max = c.limit ?? limit
          return (
            <button key={c.id} onClick={() => select(c.id)}>
              <span>
                {c.name}
                {c.archived && ' · Archiv'}
              </span>
              <b>
                <Money value={used} />
                {c.limit !== undefined && (
                  <>
                    {' '}
                    / <Money value={c.limit} />
                  </>
                )}
              </b>
              <ChevronRight />
              <span className="spendingTrack" aria-hidden="true">
                <span style={{ width: percent(c.actual, max) + '%' }} />
                <span style={{ width: percent(c.planned, max) + '%' }} />
              </span>
            </button>
          )
        })}
      </div>
      {full && rule && remaining > 0 && period >= month(today()) && !data.plan.closed.includes(period) && (
        <button
          onClick={() =>
            edit({
              kind: 'payments',
              item: {
                ...newPayment(),
                name: 'Restbudget · ' + periodLabel(period),
                type: 'Rücklage',
                category: 'Sparrate',
                amount: remaining,
                date: period === month(today()) ? today() : period + '-01',
                account: rule.account,
                interval: 'Einmalig',
                fixed: false,
                variableTransfer: true,
              },
            })
          }
        >
          Restbudget sparen
        </button>
      )}
      {full &&
        budget.transfers.map((e) => (
          <Row
            key={e.id}
            title="Übertrag ins Sparen"
            detail={e.booked ? 'Gebucht' : 'Geplant'}
            amount={e.amount}
            click={() => edit(bookingEditor(data.plan, e.id, e.date))}
          />
        ))}
      {category && (
        <CategoryDetails category={category} budget={budget} period={period} close={() => select('')} />
      )}
    </Section>
  )
}

function BudgetEditor({
  plan,
  period,
  previous,
  source,
  save,
  close,
}: {
  plan: Plan
  period: string
  previous?: Rule
  source?: Payment
  save: (settings: Spending) => void
  close: () => void
}) {
  const { data } = useApp()
  const settings = plan.spending
  const current = previous ?? spendingRuleAt(settings, period)
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben')
  const [start, setStart] = useState(
    previous?.month ??
      (source
        ? [
            period,
            month(today()),
            month(source.date),
            source.bookedUntil ? month(shift(source.bookedUntil, 1)) : '',
            source.booked ? month(shift(source.date, 1)) : '',
          ]
            .sort()
            .at(-1)!
        : period),
  )
  const [value, setValue] = useState(String(current?.amount ?? suggestedBudget))
  const [account, setAccount] = useState(
    current?.account || plan.defaultAccount || (accounts.length === 1 ? accounts[0].id : ''),
  )
  const [rollover, setRollover] = useState(current?.rollover ?? false)
  const [once, setOnce] = useState(previous?.once ?? false)
  const [error, setError] = useState('')
  const amount = source ? paymentAmount(source, start) : Number(value.replace(',', '.'))
  const chosen = source?.account ?? account
  const accountName = accounts.find((a) => a.id === chosen)?.name
  const remove = () => {
    if (!previous) return
    const rules = settings.rules.filter((r) => r.month !== previous.month)
    save({ ...settings, rules })
  }
  return (
    <Modal title={source ? 'Pauschale umwandeln' : 'Monatsbudget planen'} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const result = spendingRule.safeParse({
            month: start,
            account: chosen,
            amount,
            rollover,
            once,
            source: source?.id ?? previous?.source,
          })
          if (!result.success || !accountName || accounts.find((a) => a.id === chosen)!.date > start + '-31')
            return setError('Bitte Betrag, Monat und Kontostichtag prüfen.')
          if (settings.rules.some((r) => r.month === start && r.month !== previous?.month))
            return setError('Für diesen Monat gibt es bereits eine Regel. Bearbeite sie in der Planung.')
          const rules = [...settings.rules.filter((r) => r.month !== previous?.month), result.data]
          const conversions = [...settings.conversions]
          if (source) {
            if (
              start < month(source.date) ||
              isBooked(source, occurrence(source, start)) ||
              (source.bookedUntil && month(source.bookedUntil) >= start)
            )
              return setError('Wähle einen Monat nach der letzten gebuchten Zahlung.')
            const changes = source.changes.filter((c) => month(c.date) > start)
            if (changes.some((c) => rules.some((r) => r.month === month(c.date))))
              return setError('Eine geplante Änderung überschneidet sich mit einer Budgetregel.')
            rules.push(
              ...changes.map((c) => ({
                ...result.data,
                month: month(c.date),
                amount: paymentAmount(source, month(c.date)),
              })),
            )
            conversions.push({ month: start, payment: source.id })
          }
          save({ ...settings, conversions, rules: rules.sort((a, b) => a.month.localeCompare(b.month)) })
        }}
      >
        <label>
          Startmonat
          <input
            type="month"
            value={start}
            min={
              source
                ? [month(source.date), month(today()), month(data.startDate)].sort().at(-1)
                : month(data.startDate)
            }
            max="8999-12"
            required
            disabled={!!previous}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        {source ? (
          <p>
            {source.name} · <Money value={amount} /> · {accountName}. Ab dem Startmonat gilt der Betrag
            monatlich. Offene Termine dieser Pauschale werden ab dann durch das Budget ersetzt. Frühere
            Buchungen bleiben erhalten.
          </p>
        ) : (
          <>
            <BudgetInput label="Monatsbudget (€)" value={value} set={setValue} />
            <label>
              Budgetkonto
              <select value={account} onChange={(e) => setAccount(e.target.value)} required>
                <option value="">Konto wählen</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {!accounts.length && <p>Lege unter Vermögen zuerst ein Konto an.</p>}
            <label className="check">
              <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} />
              Nur für diesen Monat
            </label>
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={rollover} onChange={(e) => setRollover(e.target.checked)} />
          Rest in den Folgemonat übertragen
        </label>
        <small>
          {rollover
            ? 'Der Rest bleibt auf dem Konto und erhöht das nächste Budget.'
            : 'Die Prognose berücksichtigt das volle Budget. Nur gebuchte Zahlungen verändern den tatsächlichen Kontostand.'}
        </small>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {previous && !previous.source && (
            <button type="button" onClick={remove}>
              Regel entfernen
            </button>
          )}
          <button className="primary" disabled={!accounts.length}>
            {source ? 'Umwandeln' : 'Budget speichern'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function SpendingSettings({
  plan,
  period,
  scenario,
}: {
  plan: Plan
  period: string
  scenario?: string
}) {
  const { data, update } = useApp()
  const [dialog, open] = useState<{ previous?: Rule; source?: Payment }>()
  const { spending } = plan
  const save = (next: Spending) => {
    update(
      scenario
        ? {
            ...data,
            scenarios: data.scenarios.map((s) => (s.id === scenario ? { ...s, spending: next } : s)),
          }
        : { ...data, plan: { ...plan, spending: next } },
    )
    open(undefined)
  }
  return (
    <Section
      title="Budgetplanung"
      tools={
        <button onClick={() => open({})}>
          <Plus /> Budget planen
        </button>
      }
    >
      {spending.rules.map((r) => (
        <Row
          key={r.month}
          title={periodLabel(r.month)}
          detail={[
            r.once ? 'Einmalig' : 'Ab diesem Monat',
            plan.assets.find((a) => a.id === r.account)?.name,
            r.rollover && 'Mit Übertrag',
          ]
            .filter(Boolean)
            .join(' · ')}
          amount={r.amount}
          click={() => open({ previous: r })}
        >
          <ChevronRight />
        </Row>
      ))}
      {spending.conversions.map((c) => (
        <div key={c.payment} className="tools">
          <small>
            {plan.payments.find((p) => p.id === c.payment)?.name} · Umgewandelt ab {periodLabel(c.month)}
          </small>
          <button
            onClick={() => {
              if (confirm('Pauschale wieder einplanen und zugehörige Budgetregeln entfernen?'))
                save({
                  ...spending,
                  conversions: spending.conversions.filter((x) => x !== c),
                  rules: spending.rules.filter((r) => r.source !== c.payment),
                })
            }}
          >
            Umwandlung aufheben
          </button>
        </div>
      ))}
      {!scenario && (
        <details>
          <summary>Pauschale umwandeln</summary>
          <p>
            Wähle die bisherige Pauschale. Falls sie schon verbucht wurde, beginnt das Budget frühestens im
            Folgemonat.
          </p>
          {plan.payments
            .filter((p) => canConvert(p) && !spending.conversions.some((c) => c.payment === p.id))
            .map((p) => (
              <Row
                key={p.id}
                title={p.name}
                detail={p.category}
                amount={paymentAmount(p, period)}
                click={() => open({ source: p })}
              >
                <ChevronRight />
              </Row>
            ))}
        </details>
      )}
      {dialog && (
        <BudgetEditor plan={plan} period={period} {...dialog} save={save} close={() => open(undefined)} />
      )}
    </Section>
  )
}

export function VariableExpenses() {
  const { data, edit } = useApp()
  const { plan } = data
  const [period, setPeriod] = useState(planMonth(data))
  const [yearly, showYear] = useState(false)
  const [category, manage] = useState<{ item?: Category }>()
  const [assign, choose] = useState('')
  const year = period.slice(0, 4)
  const months = yearly
    ? Array.from({ length: 12 }, (_, i) => month(shift(year + '-01-01', i))).filter(
        (m) => m >= month(data.startDate),
      )
    : [period]
  const rows = monthRows(outlookPlan(plan, data.outlook), months)
  const budgets = rows.map((r) => r.consumption)
  const budget = budgets[0]
  const current = (m: string) => {
    setPeriod(m)
    showYear(false)
  }
  const other = plan.payments.filter(
    (p) =>
      p.type === 'Ausgabe' &&
      !p.variableCategory &&
      !plan.spending.conversions.some((c) => c.payment === p.id),
  )
  return (
    <>
      <div className="tools">
        <Pager
          period={yearly ? year : period}
          year={yearly}
          set={(m) => setPeriod(yearly ? [m + period.slice(4), month(data.startDate)].sort()[1] : m)}
        />
        <button aria-pressed={!yearly} onClick={() => showYear(false)}>
          Monat
        </button>
        <button aria-pressed={yearly} onClick={() => showYear(true)}>
          Jahr
        </button>
        <button
          className="primary"
          disabled={plan.spending.categories.every((c) => c.archived)}
          onClick={() =>
            edit({
              kind: 'payments',
              item: {
                ...newPayment(),
                interval: 'Einmalig',
                date: period === planMonth(data) ? planningDay(data) : period + '-01',
                fixed: false,
                account: spendingRuleAt(plan.spending, period)?.account || plan.defaultAccount,
                variableCategory:
                  plan.spending.categories.find((c) => !c.archived && c.name === 'Sonstiges')?.id ??
                  plan.spending.categories.find((c) => !c.archived)?.id,
              },
            })
          }
        >
          <Plus /> Ausgabe
        </button>
      </div>
      {yearly ? (
        <Section title="Freizeit & Konsum">
          <Metrics
            items={[
              ['Jahresbudget', sum(budgets, (b) => b.base), consumptionDetail(rows, 'base')],
              ['Tatsächlich', sum(budgets, (b) => b.actual), consumptionDetail(rows, 'actual')],
              ['Geplant', sum(budgets, (b) => b.planned), consumptionDetail(rows, 'planned')],
              [
                'Übertragen ins Sparen',
                sum(budgets, (b) => b.transferred),
                consumptionDetail(rows, 'transferred'),
              ],
            ]}
          />
          <Chart
            dates={rows.map((r) => r.date)}
            series={['Monatsbudget', 'Tatsächlich', 'Geplant'].map((name, i) => ({
              name,
              values: budgets.map((b) => [b.limit, b.actual, b.planned][i]),
            }))}
          />
          {budgets.map((b, i) => (
            <Row
              key={months[i]}
              title={periodLabel(months[i])}
              detail={b.rule ? 'Verbleibendes Budget' : 'Ohne Budget'}
              amount={b.rule ? b.remaining : undefined}
              click={() => current(months[i])}
            >
              <ChevronRight />
            </Row>
          ))}
        </Section>
      ) : (
        <SpendingCard month={period} budget={budget} full />
      )}
      <SpendingSettings plan={plan} period={period} />
      <Section
        title="Kategorien"
        tools={
          <button onClick={() => manage({})}>
            <Plus /> Kategorie
          </button>
        }
      >
        {plan.spending.categories.map((c) => (
          <Row
            key={c.id}
            title={c.name}
            detail={
              c.archived ? 'Archiviert' : c.limit === undefined ? 'Ohne Teilbudget' : 'Teilbudget pro Monat'
            }
            amount={c.limit}
            icon={<ShoppingBag />}
            click={() => manage({ item: c })}
          >
            <ChevronRight />
          </Row>
        ))}
        {category && <CategoryEditor category={category.item} close={() => manage(undefined)} />}
      </Section>
      <Section title="Bestehende Buchung zuordnen">
        <div className="tools">
          <label>
            Ausgabe
            <select value={assign} onChange={(e) => choose(e.target.value)}>
              <option value="">Ausgabe wählen</option>
              {other.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {dateLabel(p.date)}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!other.some((p) => p.id === assign)}
            onClick={() => {
              edit({ kind: 'payments', item: other.find((p) => p.id === assign)! })
              choose('')
            }}
          >
            Zuordnung bearbeiten
          </button>
        </div>
      </Section>
    </>
  )
}
