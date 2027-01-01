import { planningDay } from './model.ts'
import { useState } from 'react'
import { month, shift, newPayment, sum, round } from './model.ts'
import { monthRows, ledger, outlookPlan } from './finance.ts'
import { Section, Row, Chart, Metrics, Money, Pager, Add, useApp, periodLabel } from './ui.tsx'
import { MonthEvents } from './book.tsx'
import { wealthTitle } from './funding.ts'
import { useAccountDetails, ForecastWarnings } from './accounts.tsx'

export function Year() {
  const { data } = useApp()
  const now = planningDay(data)
  const [year, setYear] = useState(now.slice(0, 4))
  const [selected, select] = useState(month(now))
  const details = useAccountDetails(selected)
  const [selectedAccount, choose] = useState('')
  const [compareYears, enableComparison] = useState(false)
  const [reference, compare] = useState(String(Number(year) + 1))
  const plan = data.plan
  const book = ledger(plan)
  const months = Array.from({ length: 12 }, (_, i) => month(shift(year + '-01-01', i))).filter(
    (m) => m >= month(data.startDate),
  )
  const projectedPlan = outlookPlan(plan, data.outlook)
  const rows = monthRows(projectedPlan, months)
  const previous = compareYears
    ? monthRows(
        projectedPlan,
        Array.from({ length: 12 }, (_, i) => month(shift(reference + '-01-01', i))).filter(
          (m) => m >= month(data.startDate),
        ),
      )
    : rows
  const compareValues = (rs: typeof rows) => [
    sum(rs, (r) => r.income),
    sum(rs, (r) => r.fixed + r.variable),
    sum(rs, (r) => r.saving),
    sum(rs, (r) => r.paid.saving),
    round(sum(rs, (r) => r.fixed + r.variable) / rs.length),
    rs.at(-1)!.net - rs[0].net,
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
  const columns: [string, (r: (typeof rows)[number]) => number][] = [
    ['Einnahmen', (r) => r.income],
    ['Davon Sonderzahlungen', (r) => r.bonus],
    ['Fixkosten ohne Kredite', (r) => r.fixed - r.credit],
    ['Sonstige variable Kosten', (r) => round(r.variable - r.leisure)],
    ['Freizeit & Konsum', (r) => r.leisure],
    ['Davon Anschaffungen', (r) => r.purchases],
    ['Kreditraten', (r) => r.credit],
    ['Davon Sonder- und Schlussraten', (r) => r.special],
    ['Sparrate', (r) => r.saving],
    ['Zusätzliches Sparpotenzial', (r) => Math.max(0, r.free)],
    ['Frei verfügbar', (r) => r.free],
    ['Ersparnisse', (r) => r.savings],
    ['Guthaben', (r) => (selectedAccount ? (r.balances.get(selectedAccount) ?? 0) : r.cash)],
    ...accountList
      .filter((a) => !selectedAccount || a.id === selectedAccount)
      .map(
        (a) =>
          [a.name, (r: (typeof rows)[number]) => r.balances.get(a.id) ?? 0] as [
            string,
            (r: (typeof rows)[number]) => number,
          ],
      ),
    ['Nettovermögen', (r) => r.net],
  ]
  if (rows.some((r) => r.wealthPurchases)) columns.splice(6, 0, [wealthTitle, (r) => r.wealthPurchases])
  if (rows.some((r) => r.financed)) columns.splice(6, 0, ['Kreditfinanzierung', (r) => r.financed])
  const firstBalance = columns.findIndex(([label]) => label === 'Ersparnisse')
  return (
    <>
      <div className="tools">
        <Pager
          period={year}
          year
          set={(v) => {
            if (+v >= 1900 && +v <= 8999) {
              setYear(v)
              select([v + selected.slice(4), month(data.startDate)].sort()[1])
            }
          }}
        />
        <select aria-label="Konten" value={selectedAccount} onChange={(e) => choose(e.target.value)}>
          <option value="">Alle Konten</option>
          {accountList.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <p>
        Monatsbudget mit geplanten und verbuchten Zahlungen. Kontostände und Nettovermögen zeigen bis zum
        Vormonat die verbuchten Werte, danach Schätzungen zum Monatsende. Sonderzahlungen sind in den Summen
        enthalten.
      </p>
      <Metrics
        items={[
          ['Einnahmen', totals],
          ['Ausgaben im Monatsbudget', -expense],
          ['Sparraten', sum(rows, (r) => r.saving)],
          ['Frei verfügbar', sum(rows, (r) => r.free)],
          ['Tatsächlich gespart', values[3]],
          ['Ø Ausgaben pro Monat', values[4]],
          ...(rows[0].known && rows.at(-1)!.known
            ? [['Vermögensänderung', values[5]] as [string, number]]
            : []),
          ...(rows.at(-1)!.known
            ? ([
                [
                  'Guthaben im Dezember',
                  rows.at(-1)!.cash,
                  () => details.show(null, month(rows.at(-1)!.date)),
                ],
                ['Nettovermögen im Dezember', rows.at(-1)!.net],
              ] as [string, number, (() => void)?][])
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
                <Row
                  key={j}
                  title={label}
                  detail=""
                  amount={!r.known && j >= firstBalance ? undefined : value(r)}
                />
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
                    <td key={j}>{!r.known && j >= firstBalance ? '–' : <Money value={value(r)} />}</td>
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
          <Add
            kind="payments"
            item={{
              ...newPayment(),
              date: selected === month(data.startDate) ? data.startDate : selected + '-01',
              interval: 'Einmalig',
            }}
          />
        }
      >
        {details.dialog}
        <ForecastWarnings rows={rows} />
        {accountList
          .filter((a) => !selectedAccount || a.id === selectedAccount)
          .map((a) => (
            <Row
              key={a.id}
              title={a.name}
              detail="Monatsendbestand"
              amount={rows.find((r) => month(r.date) === selected)?.balances.get(a.id)}
              click={() => details.show(a)}
            />
          ))}
        <MonthEvents book={book} m={selected} />
      </Section>
      <label className="check">
        <input type="checkbox" checked={compareYears} onChange={(e) => enableComparison(e.target.checked)} />
        Jahre vergleichen
      </label>
      {compareYears && (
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
                  const a = i !== 5 || (rows[0].known && rows.at(-1)!.known)
                  const b = i !== 5 || (previous[0].known && previous.at(-1)!.known)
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
      )}
    </>
  )
}
