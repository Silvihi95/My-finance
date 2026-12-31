import { useState } from 'react'
import { today, month, shift, newPayment, sum, round } from './model.ts'
import { monthRows, ledger } from './finance.ts'
import { Section, Row, Chart, Metrics, Money, Pager, Add, useApp, periodLabel } from './ui.tsx'
import { MonthEvents } from './book.tsx'

export function Year() {
  const { data } = useApp()
  const now = today()
  const [year, setYear] = useState(now.slice(0, 4))
  const [selected, select] = useState(month(now))
  const [reference, compare] = useState(String(Number(year) - 1))
  const plan = data.plan
  const book = ledger(plan)
  const months = Array.from({ length: 12 }, (_, i) => month(shift(year + '-01-01', i)))
  const rows = monthRows(plan, months)
  const previous = monthRows(
    plan,
    months.map((m) => reference + m.slice(4)),
  )
  const compareValues = (rs: typeof rows) => [
    sum(rs, (r) => r.income),
    sum(rs, (r) => r.fixed + r.variable),
    sum(rs, (r) => r.saving),
    sum(rs, (r) => r.paid.saving),
    round(sum(rs, (r) => r.fixed + r.variable) / 12),
    rs[11].net - rs[0].net,
  ]
  const labels = [
    'Einnahmen',
    'Ausgaben',
    'Sparraten',
    'Tatsächlich gespart',
    'Ø Ausgaben pro Monat',
    'Vermögensänderung Jan–Dez',
  ]
  const values = compareValues(rows),
    prior = compareValues(previous)
  const totals = sum(rows, (r) => r.income)
  const expense = sum(rows, (r) => r.fixed + r.variable)
  const accountList = plan.assets.filter((a) => a.type === 'Guthaben')
  const accounts = rows.some((r) => r.balances.has(''))
    ? [...accountList, { id: '', name: 'Ohne Zuordnung' }]
    : accountList
  const columns: [string, (r: (typeof rows)[number]) => number][] = [
    ['Einnahmen', (r) => r.income],
    ['Davon Sonderzahlungen', (r) => r.bonus],
    ['Fixkosten ohne Kredite', (r) => r.fixed - r.credit],
    ['Variable Ausgaben', (r) => r.variable],
    ['Davon Anschaffungen', (r) => r.purchases],
    ['Kreditraten', (r) => r.credit],
    ['Davon Sonder- und Schlussraten', (r) => r.special],
    ['Sparrate', (r) => r.saving],
    ['Zusätzliches Sparpotenzial', (r) => Math.max(0, r.free)],
    ['Frei verfügbar', (r) => r.free],
    ['Ersparnisse', (r) => r.savings],
    ['Guthaben', (r) => r.cash],
    ...accounts.map(
      (a) =>
        [a.name, (r: (typeof rows)[number]) => r.balances.get(a.id) ?? 0] as [
          string,
          (r: (typeof rows)[number]) => number,
        ],
    ),
    ['Nettovermögen', (r) => r.net],
  ]
  return (
    <>
      <div className="tools">
        <Pager
          period={year}
          year
          set={(v) => {
            if (+v >= 1900 && +v <= 8999) {
              setYear(v)
              select(v + selected.slice(4))
            }
          }}
        />
      </div>
      <p>
        Monatsbudget mit geplanten und verbuchten Zahlungen. Kontostände und Nettovermögen zeigen bis zum
        Vormonat die verbuchten Werte, danach Schätzungen zum Monatsende. Sonderzahlungen sind in den Summen
        enthalten.
      </p>
      <Metrics
        items={[
          ['Einnahmen', totals],
          ['Ausgaben', -expense],
          ['Sparraten', sum(rows, (r) => r.saving)],
          ['Frei verfügbar', sum(rows, (r) => r.free)],
          ['Tatsächlich gespart', values[3]],
          ['Ø Ausgaben pro Monat', values[4]],
          ...(rows[11].known
            ? ([
                ['Guthaben im Dezember', rows[11].cash],
                ['Nettovermögen im Dezember', rows[11].net],
              ] as [string, number][])
            : []),
        ]}
      />
      <Section title="Jahresverlauf">
        <Chart
          estimated={rows.map((r) => r.estimated)}
          dates={rows.map((r) => r.date)}
          series={['Einnahmen', 'Ausgaben', 'Frei verfügbar'].map((name, i) => ({
            name,
            values: rows.map((r) => [r.income, r.fixed + r.variable, r.free][i]),
          }))}
        />
      </Section>
      <Section title="Monate bearbeiten">
        <div className="mobileMonths">
          {rows.map((r, i) => (
            <details key={r.date}>
              <summary>
                {periodLabel(months[i])} · <Money value={r.free} />
              </summary>
              {columns.map(([label, value], j) => (
                <Row key={j} title={label} detail="" amount={!r.known && j >= 10 ? undefined : value(r)} />
              ))}
              <button onClick={() => select(months[i])}>Monat bearbeiten</button>
            </details>
          ))}
        </div>
        <div className="scroll yearTable">
          <table>
            <thead>
              <tr>
                <th>Monat</th>
                {columns.map(([label], i) => (
                  <th key={i}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.date}>
                  <th>
                    <button aria-pressed={selected === months[i]} onClick={() => select(months[i])}>
                      {periodLabel(months[i])}
                    </button>
                  </th>
                  {columns.map(([, value], j) => (
                    <td key={j}>{!r.known && j >= 10 ? '–' : <Money value={value(r)} />}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section
        title={periodLabel(selected)}
        tools={
          <Add kind="payments" item={{ ...newPayment(), date: selected + '-01', interval: 'Einmalig' }} />
        }
      >
        <MonthEvents book={book} m={selected} />
      </Section>
      <Section title="Jahresvergleich" tools={<Pager period={reference} year set={compare} />}>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Plan</th>
                <th>{year}</th>
                <th>{reference}</th>
                <th>Differenz</th>
              </tr>
            </thead>
            <tbody>
              {labels.map((label, i) => {
                const a = i !== 5 || (rows[0].known && rows[11].known)
                const b = i !== 5 || (previous[0].known && previous[11].known)
                return (
                  <tr key={label}>
                    <th>{label}</th>
                    <td>{a ? <Money value={values[i]} /> : '–'}</td>
                    <td>{b ? <Money value={prior[i]} /> : '–'}</td>
                    <td>{a && b ? <Money value={values[i] - prior[i]} /> : '–'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  )
}
