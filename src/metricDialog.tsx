import { useState, type ReactNode } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { ledger, outlookPlan, bookInstallments, isBooked } from './finance.ts'
import { month, newPayment, newLoan, today, type Plan } from './model.ts'
import { bookingEditor, dateLabel, Modal, Money, periodLabel, useApp } from './ui.tsx'
import { subtotal, total, type Detail, type Line } from './metric.ts'

type LoanResult = ReturnType<typeof ledger>['loans'][number]
export function LoanTable({ result, start }: { result: LoanResult; start: string }) {
  const l = result.loan
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {[
              'Fälligkeit',
              'Rate',
              'Zinsen',
              'Sondertilgung',
              'Schlussrate',
              'Gebühr',
              'Tilgung',
              'Gesamt',
              'Restschuld',
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows
            .filter((r) => r.date >= start)
            .map((r) => (
              <tr key={r.date}>
                <td>
                  {dateLabel(r.date)} ·{' '}
                  {r.date <= today() && (l.paid.includes(r.date) || r.date <= l.bookedUntil)
                    ? 'Gebucht'
                    : 'Geplant'}
                </td>
                {[r.installment, r.interest, r.special, r.final, r.fee, r.principal, r.total, r.balance].map(
                  (n, i) => (
                    <td key={i}>
                      <Money value={n} />
                    </td>
                  ),
                )}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  )
}

export function Financing({
  id,
  date,
  scenario,
  close,
  readOnly,
  asOf,
}: {
  id: string
  asOf?: string
  date: string
  scenario?: string
  close: () => void
  readOnly?: boolean
}) {
  const { data, edit, update } = useApp()
  const plan = data.scenarios.find((s) => s.id === scenario) ?? data.plan
  const book = ledger((asOf ?? date) > today() ? outlookPlan(plan, data.outlook) : plan)
  const result = book.loans.find((l) => l.loan.id === id)
  const loan = result?.loan
  const payment = plan.payments.find((p) => p.id === id)
  const due = result?.rows.find((r) => month(r.date) === month(date))
  const booked = due && loan && (due.date <= loan.bookedUntil || loan.paid.includes(due.date))
  function pay(date: string) {
    if (!confirm('Alle Kreditraten bis ' + dateLabel(date) + ' als erfolgt verbuchen?')) return
    const next = bookInstallments(plan, book, id, date)
    update(
      scenario
        ? { ...data, scenarios: data.scenarios.map((s) => (s.id === scenario ? { ...s, ...next } : s)) }
        : { ...data, plan: next },
    )
  }
  return (
    <Modal title={'Finanzierung · ' + (loan?.name ?? 'Kredit')} close={close}>
      <div className="accountDetails metricDetails">
        {loan && result ? (
          <>
            <div className="balanceTotal">
              Restschuld · {dateLabel(asOf ?? date)}{' '}
              <Money value={book.debt(asOf ?? date, (asOf ?? date) > today(), id)} />
            </div>
            {due && (
              <section>
                <h3>
                  Rate am {dateLabel(due.date)} <Money value={due.total} />
                </h3>
                <small>
                  {[
                    plan.assets.find((a) => a.id === loan.account)?.name || 'Ohne Konto',
                    booked ? 'Gebucht' : 'Geplant',
                  ].join(' · ')}
                </small>
                <div className="metricPair">
                  Restschuld nach Rate <Money value={due.balance} />
                </div>
                {[
                  ['Tilgung', due.principal],
                  ['Zinsen', due.interest],
                  ['Gebühr', due.fee],
                ].map(([label, value]) => (
                  <div key={label} className="metricPair">
                    {label}
                    <Money value={Number(value)} />
                  </div>
                ))}
                <small>
                  Sondertilgung <Money value={due.special} /> · Schlussrate <Money value={due.final} /> · in
                  der Tilgung enthalten
                </small>
                {!readOnly &&
                  !booked &&
                  due.date <= today() &&
                  (!payment || isBooked(payment, payment.date)) && (
                    <button onClick={() => pay(due.date)}>Bis hier verbuchen</button>
                  )}
              </section>
            )}
            <h3>Tilgungsplan · {result.rows.length} Monate</h3>
            <LoanTable result={result} start="" />
            {!readOnly && (
              <button
                onClick={() =>
                  edit(
                    payment
                      ? { kind: 'payments', item: payment, scenario }
                      : { kind: 'loans', item: loan, scenario },
                  )
                }
              >
                {payment ? 'Anschaffung bearbeiten' : 'Kredit bearbeiten'}
              </button>
            )}
          </>
        ) : (
          <p>Diese Finanzierung ist im gewählten Plan nicht mehr vorhanden.</p>
        )}
      </div>
    </Modal>
  )
}

function DetailLine({
  entry,
  plan,
  scenario,
  openLoan,
  unit,
  readOnly,
}: {
  entry: Line
  plan: Plan
  scenario?: string
  openLoan: (e: Line) => void
  unit?: Detail['unit']
  readOnly?: boolean
}) {
  const { edit } = useApp()
  const [expanded, show] = useState(false)
  const nested = expanded && entry.detail && ('build' in entry.detail ? entry.detail.build() : entry.detail)
  const { id, date, account, category, booked, note } = entry
  const accountName = plan.assets.find((a) => a.id === account)?.name
  const editor = id && !readOnly ? bookingEditor(plan, id, date || today()) : undefined
  const action = entry.detail
    ? () => show(true)
    : entry.loan && !readOnly
      ? () => openLoan(entry)
      : editor
        ? () => edit({ ...editor, scenario, occurrence: entry.series ? undefined : editor.occurrence })
        : undefined
  const content = (
    <>
      <span className="grow">
        <b>{entry.name}</b>
        <small>
          {[
            category,
            date && dateLabel(date),
            accountName || (account === '' ? 'Ohne Konto' : ''),
            booked === undefined ? 'Prognose' : booked ? 'Gebucht' : 'Geplant',
            !booked && entry.status !== 'Bestätigt' && entry.status,
            note,
          ]
            .filter(Boolean)
            .join(' · ')}
          {entry.gross !== undefined && Math.abs(entry.amount) !== entry.gross && (
            <>
              {' '}
              · Buchungsbetrag <Money value={entry.gross} />
            </>
          )}
        </small>
      </span>
      <b>{unit === 'count' ? entry.amount : <Money value={entry.amount} />}</b>
      {action && <ChevronRight />}
    </>
  )
  return action ? (
    <>
      <button className="row metricLine" onClick={action}>
        {content}
      </button>
      {nested && (
        <MetricDialog
          title={entry.name}
          detail={{ ...nested, scenario, readOnly: readOnly || nested.readOnly }}
          close={() => show(false)}
        />
      )}
    </>
  ) : (
    <div className="row metricLine">{content}</div>
  )
}

export function MetricDialog({ title, detail, close }: { title: string; detail: Detail; close: () => void }) {
  const { data, edit } = useApp()
  const { scenario, groups, allocations, budget, readOnly } = detail
  const active = data.scenarios.find((s) => s.id === scenario)
  const plan = active ?? data.plan
  const [loan, open] = useState<Line>()
  const [selectedMonth, selectMonth] = useState('')
  const entries = (lines: Line[]) =>
    lines.map((e, i) => (
      <DetailLine
        key={i}
        entry={e}
        plan={plan}
        scenario={scenario}
        readOnly={readOnly}
        unit={detail.unit}
        openLoan={open}
      />
    ))
  const visible = groups.filter((g) => g.lines.length)
  const base = subtotal(groups.flatMap((g) => g.lines))
  const value = total(detail)
  const display = (n: number) => (detail.unit === 'count' ? n : <Money value={n} />)
  const add = detail.add
  const period = detail.periods?.includes(selectedMonth) ? selectedMonth : detail.periods?.at(-1)
  const newDate = (date: string) => {
    const m = period || month(date)
    return [m === month(today()) ? today() : period ? m + '-01' : date, data.startDate].sort()[1]
  }
  const account = plan.assets.find((a) => a.id === detail.editAccount)
  return (
    <Modal title={title} close={close}>
      <div className="accountDetails metricDetails">
        <div className="balanceTotal">
          <span>
            {active && !detail.subtitle?.startsWith(active.name) && active.name + ' · '}
            {detail.subtitle || title}
          </span>
          {detail.unconfigured ? 'Offen' : display(value)}
        </div>
        {detail.note && <p>{detail.note}</p>}
        {detail.reserveSummary && (
          <div className="metricSummary">
            <div className="metricPair">
              Zielbetrag <Money value={detail.reserveSummary.target} />
            </div>
            <div className="metricPair">
              Deckung <Money value={detail.reserveSummary.covered} />
            </div>
            <div className="metricPair">
              Unterdeckung <Money value={detail.reserveSummary.shortfall} />
            </div>
            {detail.reserveSummary.gap > detail.reserveSummary.shortfall && (
              <div className="metricPair">
                Bis zum Sparziel <Money value={detail.reserveSummary.gap} />
              </div>
            )}
          </div>
        )}
        {detail.target !== undefined && (
          <div className="metricPair">
            Sparziel <Money value={detail.target} />
          </div>
        )}
        {budget?.rule && (
          <div className="metricSummary">
            <div className="metricPair">
              Monatsbudget <Money value={budget.limit} />
            </div>
            {budget.carry > 0 && (
              <div className="metricPair">
                Davon Übertrag <Money value={budget.carry} />
              </div>
            )}
            <div className="metricPair">
              Gebucht <Money value={budget.actual} />
            </div>
            <div className="metricPair">
              Geplant <Money value={budget.planned} />
            </div>
            {budget.transferred > 0 && (
              <div className="metricPair">
                Ins Sparen übertragen <Money value={budget.transferred} />
              </div>
            )}
            <div className="metricPair">
              Verbleibend <Money value={budget.remaining} />
            </div>
          </div>
        )}
        {!detail.unconfigured && visible.length === 0 && <p>Für diesen Zeitraum liegen keine Posten vor.</p>}
        {visible.map((g, i) => (
          <section key={i} aria-label={g.title}>
            <h3>
              {g.title}
              {display(subtotal(g.lines))}
            </h3>
            {entries(g.lines)}
          </section>
        ))}
        {detail.divisor && (
          <div className="metricPair">
            <span>
              <Money value={base} /> ÷ {detail.divisor} Monate
            </span>{' '}
            <Money value={value} />
          </div>
        )}
        {detail.floor !== undefined && (
          <div className="metricPair">
            Frei verfügbar <Money value={base} />
          </div>
        )}
        {visible.length > 1 && (
          <div className="balanceTotal">
            Ergebnis <Money value={value} />
          </div>
        )}
        {detail.history && (
          <details>
            <summary>Monatsendstände</summary>
            {entries(detail.history)}
          </details>
        )}
        {allocations?.length ? (
          <details open={Boolean(detail.allocationTitle)}>
            <summary>{detail.allocationTitle ?? 'Zuordnung zu Spartöpfen'}</summary>
            {entries(allocations)}
          </details>
        ) : null}
        {!readOnly && detail.periods && (add || detail.addLoan) && (
          <label>
            Monat für neue Buchung
            <select value={period} onChange={(e) => selectMonth(e.target.value)}>
              {detail.periods.map((m) => (
                <option key={m} value={m}>
                  {periodLabel(m)}
                </option>
              ))}
            </select>
          </label>
        )}
        {!readOnly && add && (
          <button
            className="primary"
            onClick={() =>
              edit({
                kind: 'payments',
                item: { ...newPayment(), ...add, date: newDate(add.date ?? today()) },
                scenario,
              })
            }
          >
            <Plus /> Buchung hinzufügen
          </button>
        )}
        {!readOnly && detail.action && (
          <button onClick={() => edit({ ...detail.action!, scenario })}>
            {detail.action.kind === 'jobs' ? 'Auftrag hinzufügen' : 'Bearbeiten'}
          </button>
        )}
        {!readOnly && account && (
          <button onClick={() => edit({ kind: 'assets', item: account, scenario })}>Konto bearbeiten</button>
        )}
        {!readOnly && detail.addLoan && (
          <button
            onClick={() =>
              edit({ kind: 'loans', item: { ...newLoan(), date: newDate(detail.addLoan!) }, scenario })
            }
          >
            <Plus /> Kredit hinzufügen
          </button>
        )}
        {loan?.id && (
          <Financing
            id={loan.id}
            date={loan.date ?? today()}
            asOf={loan.asOf}
            scenario={scenario}
            close={() => open(undefined)}
            readOnly={readOnly}
          />
        )}
      </div>
    </Modal>
  )
}

export type MetricItem = [string, number, Detail | { build: () => Detail } | (() => void)]
export function MetricButton({
  item,
  children,
  className = 'card',
  onHover,
}: {
  item: MetricItem
  children?: ReactNode
  className?: string
  onHover?: () => void
}) {
  const [visible, show] = useState(false)
  const [title, value, detail] = item
  return (
    <>
      <button
        className={className + ' metricButton'}
        onPointerEnter={onHover}
        onClick={typeof detail === 'function' ? detail : () => show(true)}
      >
        {children ?? (
          <>
            <small>{title}</small>
            <strong>
              <Money value={value} />
            </strong>
          </>
        )}
        <ChevronRight className="metricArrow" aria-hidden="true" />
      </button>
      {visible && typeof detail !== 'function' && (
        <MetricDialog
          title={title}
          detail={'build' in detail ? detail.build() : detail}
          close={() => show(false)}
        />
      )}
    </>
  )
}
export function Metrics({ items }: { items: MetricItem[] }) {
  return (
    <div className="metrics">
      {items.map((item) => (
        <MetricButton key={item[0]} item={item} />
      ))}
    </div>
  )
}

export function MetricCell({ item }: { item: MetricItem }) {
  return (
    <MetricButton className="metricCell" item={item}>
      <span className="visuallyHidden">{item[0]}</span>
      <Money value={item[1]} />
    </MetricButton>
  )
}
