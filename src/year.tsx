import { useState } from 'react'
import { today, month, shift, index, newPayment, sum, endOf } from './model.ts'
import { forecast, ledger } from './finance.ts'
import { Section, Chart, Metrics, Money, Pager, Add, useApp, periodLabel } from './ui.tsx'
import { MonthEvents } from './book.tsx'

export function Year() {
  const { data } = useApp()
  const now = today()
  const [year, setYear] = useState(now.slice(0, 4))
  const [selected, select] = useState(month(now))
  const plan = data.plan
  const book = ledger(plan)
  const months = Array.from({ length: 12 }, (_, i) => month(shift(year + '-01-01', i)))
  const projected = forecast(plan, Math.max(0, index(months[11]) - index(now) + 1))
  const rows = months.map((m) => {
    const offset = index(m) - index(now)
    if (offset >= 0) return projected[offset]
    const date = endOf(m)
    return { ...book.budget(m, true), ...book.snapshot(date), date }
  })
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
    ['Kreditraten', (r) => r.credit],
    ['Davon Sonder- und Schlussraten', (r) => r.special],
    ['Sparrate', (r) => r.saving],
    ['Zusätzliches Sparpotenzial', (r) => Math.max(0, r.free)],
    ['Frei verfügbar', (r) => r.free],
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
          ['Guthaben im Dezember', rows[11].cash],
          ['Nettovermögen im Dezember', rows[11].net],
        ]}
      />
      <Section title="Jahresverlauf">
        <Chart
          dates={rows.map((r) => r.date)}
          series={['Einnahmen', 'Ausgaben', 'Frei verfügbar'].map((name, i) => ({
            name,
            values: rows.map((r) => [r.income, r.fixed + r.variable, r.free][i]),
          }))}
        />
      </Section>
      <Section title="Monate bearbeiten">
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
                    <td key={j}>
                      <Money value={value(r)} />
                    </td>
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
    </>
  )
}
