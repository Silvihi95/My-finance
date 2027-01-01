import { budgetDetail, balanceDetail, reviewDetails, type ReviewKey } from './details.ts'
import { Metrics, MetricCell } from './metricDialog.tsx'
import { useState } from 'react'
import { today, month, shift, round, categories, newPayment, type Plan, type Asset } from './model.ts'
import { ledger } from './finance.ts'
import { wealthTitle } from './funding.ts'
import { Section, Money, Row, Modal, useApp, dateLabel, periodLabel, bookingEditor } from './ui.tsx'

export function Reconcile({ account, at, close }: { account: Asset; at: string; close: () => void }) {
  const { data, update } = useApp()
  const [date, setDate] = useState(at)
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const plan = data.plan
  const old = ledger(plan).snapshot(date).balances.get(account.id) ?? 0
  const actual = Number(value.replace(',', '.'))
  const delta = round(actual - old)
  return (
    <Modal title={'Kontostandsabgleich · ' + account.name} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const p = {
            ...newPayment(),
            name: note.trim() || 'Kontostandsabgleich',
            type: 'Abgleich' as const,
            category: 'Abgleich',
            date,
            interval: 'Einmalig' as const,
            amount: Math.abs(delta),
            account: account.id,
            booked: true,
            correction: { before: old, after: actual },
          }
          update({ ...data, plan: { ...plan, payments: [...plan.payments, p] } })
          close()
        }}
      >
        <label>
          Stichtag
          <input
            type="date"
            min={account.date}
            max={today()}
            value={date}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Bankkontostand (€)
          <input
            type={data.private ? 'password' : 'text'}
            inputMode="decimal"
            required
            pattern="-?[0-9]+([.,][0-9]{1,2})?"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <label>
          Notiz
          <input maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <p>
          Berechnet <Money value={old} />{' '}
          {value && (
            <>
              · Korrektur <Money value={delta} />
            </>
          )}
        </p>
        <p>
          Die Korrektur bleibt als eigener Eintrag im Verlauf. Sie verändert weder Einnahmen noch Ausgaben.
        </p>
        <button className="primary">Abgleichen</button>
      </form>
    </Modal>
  )
}

export function MonthReview({
  m,
  book,
  budget: b,
}: {
  m: string
  book: ReturnType<typeof ledger>
  budget: import('./details.ts').Month
}) {
  const { data, update, edit } = useApp()
  const plan = data.plan
  const [category, choose] = useState('Lebensmittel')
  const [value, setValue] = useState('')
  const [account, setAccount] = useState<Asset>()
  const closed = plan.closed.includes(m)
  const current = month(today())
  const date = m === current ? today() : shift(m + '-31', 0)

  const snapshot = book.snapshot(date)
  const open = book
    .events(m, true)
    .filter((e) => !e.booked && e.source !== 'retirement' && e.date >= data.startDate)
  const budgets = plan.budgets.filter((x) => x.month === m)
  const lines: [string, number, number, ReviewKey][] = [
    ['Kreditraten', b.credit, b.paid.credit, 'credit'],
    ['Aus Rücklagen gedeckt', b.funded, b.paidFunded, 'funded'],
    ['Einnahmen', b.income, b.paid.income, 'income'],
    ['Fixkosten', b.fixed - b.credit, b.paid.fixed - b.paid.credit, 'fixed'],
    [
      'Sonstige variable Kosten',
      round(b.variable - b.leisure),
      round(b.paid.variable - b.paid.consumption.actual),
      'otherVariable',
    ],
    ['Freizeit & Konsum', b.leisure, b.paid.consumption.actual, 'leisure'],
    ...(b.wealthPurchases || b.paid.wealthPurchases
      ? [
          [wealthTitle, b.wealthPurchases, b.paid.wealthPurchases, 'wealth'] as [
            string,
            number,
            number,
            ReviewKey,
          ],
        ]
      : []),
    ...(b.financed || b.paid.financed
      ? [
          ['Kreditfinanzierung', b.financed, b.paid.financed, 'financed'] as [
            string,
            number,
            number,
            ReviewKey,
          ],
        ]
      : []),
    ['Sparrate', b.saving, b.paid.saving, 'saving'],
    ['Frei verfügbar', b.free, b.paid.free, 'free'],
  ] as const
  const actual = book
    .events(m)
    .filter((e) => !e.variableCategory && (e.type === 'Ausgabe' || e.type === 'Betriebsausgabe'))
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben' && a.date <= date)
  const setPlan = (p: Plan) => update({ ...data, plan: p })
  return (
    <Section
      title="Soll und Ist"
      tools={
        <small>
          {closed ? 'Abgeschlossen' : 'Offen'} · {periodLabel(m)}
        </small>
      }
    >
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Monat</th>
              <th>Soll</th>
              <th>Ist</th>
              <th>Abweichung</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([label, planned, paid, key]) => (
              <tr key={label}>
                <th>{label}</th>
                {[planned, paid, round(paid - planned)].map((value, i) => (
                  <td key={i}>
                    <MetricCell
                      item={[
                        label + ' · ' + ['Soll', 'Ist', 'Abweichung'][i],
                        value,
                        { build: () => reviewDetails(b, key)[i] },
                      ]}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Tatsächlicher Zahlungsstrom</h3>
      <Metrics
        items={[
          ['Zahlungseingänge', b.paid.inflow, budgetDetail([b], 'incoming')],
          ['Zahlungsausgänge', -b.paid.outflow, budgetDetail([b], 'outgoing')],
          ['Zahlungssaldo', b.actual, budgetDetail([b], 'actual')],
        ]}
      />
      <details>
        <summary>Kategoriebudgets</summary>
        <form
          className="tools"
          onSubmit={(e) => {
            e.preventDefault()
            const amount = Number(value.replace(',', '.'))
            setPlan({
              ...plan,
              budgets: [
                ...plan.budgets.filter((x) => x.month !== m || x.category !== category),
                { month: m, category, amount },
              ],
            })
            setValue('')
          }}
        >
          <label>
            Kategorie
            <select value={category} onChange={(e) => choose(e.target.value)}>
              {[...new Set([...categories, ...data.categories])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Monatsbudget (€)
            <input
              type={data.private ? 'password' : 'text'}
              inputMode="decimal"
              pattern="[0-9]+([.,][0-9]{1,2})?"
              value={value}
              required
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <button>Budget setzen</button>
        </form>
        {budgets.map((x) => {
          const spent = actual.filter((e) => e.category === x.category).reduce((s, e) => s + e.amount, 0)
          return (
            <div key={x.category} className="row">
              <span className="grow">
                <b>{x.category}</b>
                <small>
                  Geplant <Money value={b.categories.get(x.category) ?? 0} /> · Ist <Money value={spent} /> /{' '}
                  <Money value={x.amount} />
                </small>
              </span>
              <button onClick={() => setPlan({ ...plan, budgets: plan.budgets.filter((y) => y !== x) })}>
                Entfernen
              </button>
            </div>
          )
        })}
      </details>
      <details>
        <summary>Monatsabschluss · {open.length} offene Termine</summary>
        <p>
          Der Endbestand fließt automatisch in den Folgemonat. Der Abschluss markiert den Monat und bleibt
          korrigierbar.
        </p>
        <Metrics
          items={[
            ['Tatsächlich gespart', b.paid.saving, budgetDetail([b], 'paidSaving')],
            ['Frei geblieben', b.paid.free, budgetDetail([b], 'paidFree')],
            ['Kontostand', snapshot.cash, balanceDetail(plan, snapshot, date, 'cash')],
          ]}
        />
        {open.map((e, i) => (
          <Row
            key={i}
            title={e.name}
            detail={dateLabel(e.date)}
            amount={e.flow || e.amount}
            click={() => edit(bookingEditor(plan, e.id, e.date))}
          />
        ))}
        {m <= current && (
          <>
            {accounts.map((a) => (
              <Row
                key={a.id}
                title={a.name}
                amount={snapshot.balances.get(a.id)}
                detail="Kontostand prüfen"
                click={() => setAccount(a)}
              />
            ))}
            <div className="tools">
              {b.paid.free > 0 && accounts.length >= 2 && (
                <button
                  onClick={() =>
                    edit({
                      kind: 'payments',
                      item: {
                        ...newPayment(),
                        date: m === current ? today() : shift(date, 0),
                        name: 'Monatsüberschuss',
                        interval: 'Einmalig',
                        type: 'Rücklage',
                        amount: b.paid.free,
                      },
                    })
                  }
                >
                  Überschuss aufs Sparkonto
                </button>
              )}
              <button
                onClick={() =>
                  setPlan({
                    ...plan,
                    closed: closed ? plan.closed.filter((x) => x !== m) : [...plan.closed, m],
                  })
                }
              >
                {closed ? 'Abschluss aufheben' : 'Monat abschließen'}
              </button>
            </div>
          </>
        )}
      </details>
      {account && (
        <Reconcile
          account={account}
          at={m === current ? today() : shift(date, 0)}
          close={() => setAccount(undefined)}
        />
      )}
    </Section>
  )
}
