import {
  budgetDetail,
  balanceDetail,
  accountDetail,
  differenceDetail,
  type Month,
  type BudgetKey,
} from './details.ts'
import { group } from './metric.ts'
import { EmergencyToggle } from './insights.tsx'
import { Metrics, MetricButton, MetricCell, type MetricItem } from './metricDialog.tsx'
import { planningDay } from './model.ts'
import { useState } from 'react'
import { month, shift, newPayment, sum, round } from './model.ts'
import { monthRows, ledger, outlookPlan } from './finance.ts'
import { Section, Row, Chart, Money, Pager, Add, useApp, periodLabel } from './ui.tsx'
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
  type Column = [string, (r: Month) => number, (r: Month) => import('./metric.ts').Detail]
  const budget =
    (key: BudgetKey, sign = 1) =>
    (r: Month) =>
      budgetDetail([r], key, sign)
  const columns: Column[] = [
    ['Einnahmen', (r) => r.income, budget('income')],
    ['Davon Sonderzahlungen', (r) => r.bonus, budget('bonus')],
    ['Fixkosten ohne Kredite', (r) => r.fixed - r.credit, budget('fixed', -1)],
    [
      'Sonstige variable Kosten',
      (r) => round(r.variable - r.leisure),
      (r) => ({ groups: [group('Sonstige variable Kosten', r.lines.variable)] }),
    ],
    ['Freizeit & Konsum', (r) => r.leisure, budget('leisure', -1)],
    ['Davon Anschaffungen', (r) => r.purchases, budget('purchases')],
    ['Kreditraten', (r) => r.credit, budget('credit', -1)],
    ['Davon Sonder- und Schlussraten', (r) => r.special, budget('special')],
    ['Sparrate', (r) => r.saving, budget('saving')],
    ['Zusätzliches Sparpotenzial', (r) => r.potential, budget('potential')],
    ['Frei verfügbar', (r) => r.free, budget('free')],
    ['Notgroschen', (r) => r.emergency, (r) => balanceDetail(projectedPlan, r, r.date, 'emergency')],
    [
      'Notgroschen · Ziel',
      (r) => r.emergencyTarget,
      (r) => ({
        groups: [
          group(
            'Zielbetrag',
            projectedPlan.pots
              .filter((p) => p.emergency)
              .map((p) => ({ name: p.name, amount: p.target, id: p.id, date: r.date })),
          ),
        ],
      }),
    ],
    [
      'Unterdeckung',
      (r) => r.emergencyMissing,
      (r) => ({
        groups: [
          group(
            'Ungedeckt',
            projectedPlan.pots
              .filter((p) => p.emergency)
              .map((p) => ({
                name: p.name,
                amount: r.emergencyShortfalls.get(p.id) ?? 0,
                id: p.id,
                date: r.date,
              })),
          ),
        ],
      }),
    ],
    ['Freie Rücklagen', (r) => r.freeSavings, (r) => balanceDetail(projectedPlan, r, r.date, 'freeSavings')],
    ['Ersparnisse', (r) => r.savings, (r) => balanceDetail(projectedPlan, r, r.date, 'savings')],
    [
      'Guthaben',
      (r) => (selectedAccount ? (r.balances.get(selectedAccount) ?? 0) : r.cash),
      (r) =>
        selectedAccount ? accountDetail(r, selectedAccount) : balanceDetail(projectedPlan, r, r.date, 'cash'),
    ],
    ...accountList
      .filter((a) => !selectedAccount || a.id === selectedAccount)
      .map((a): Column => [a.name, (r) => r.balances.get(a.id) ?? 0, (r) => accountDetail(r, a.id)]),
    ['Nettovermögen', (r) => r.net, (r) => balanceDetail(projectedPlan, r, r.date, 'net')],
  ]
  if (rows.some((r) => r.wealthPurchases))
    columns.splice(6, 0, [wealthTitle, (r) => r.wealthPurchases, budget('wealth', -1)])
  if (rows.some((r) => r.financed))
    columns.splice(6, 0, ['Kreditfinanzierung', (r) => r.financed, budget('financed')])
  const yearDetail = (rs: Month[], i: number) => {
    if (i === 5)
      return differenceDetail(
        balanceDetail(projectedPlan, rs.at(-1)!, rs.at(-1)!.date, 'net'),
        balanceDetail(projectedPlan, rs[0], rs[0].date, 'net'),
        'Jahresende',
        'Erster Monatsendstand',
      )
    const key = (['income', 'expenses', 'saving', 'paidSaving', 'average'] as const)[i]
    return budgetDetail(rs, key, i === 1 || i === 4 ? -1 : 1)
  }
  const firstBalance = columns.findIndex(([label]) => label === 'Notgroschen')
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
          ['Einnahmen', totals, budgetDetail(rows, 'income')],
          ['Ausgaben im Monatsbudget', -expense, budgetDetail(rows, 'expenses')],
          ['Sparraten', sum(rows, (r) => r.saving), budgetDetail(rows, 'saving')],
          ['Frei verfügbar', sum(rows, (r) => r.free), budgetDetail(rows, 'free')],
          ['Tatsächlich gespart', values[3], budgetDetail(rows, 'paidSaving')],
          ['Ø Ausgaben pro Monat', values[4], budgetDetail(rows, 'average', -1)],
          ...(rows[0].known && rows.at(-1)!.known
            ? [['Vermögensänderung', values[5], yearDetail(rows, 5)] as MetricItem]
            : []),
          ...(rows.at(-1)!.known
            ? ([
                [
                  'Guthaben im Dezember',
                  rows.at(-1)!.cash,
                  () => details.show(null, month(rows.at(-1)!.date)),
                ],
                [
                  'Nettovermögen im Dezember',
                  rows.at(-1)!.net,
                  balanceDetail(projectedPlan, rows.at(-1)!, rows.at(-1)!.date, 'net'),
                ],
              ] as MetricItem[])
            : []),
        ]}
      />
      <Section title="Jahresverlauf" tools={<EmergencyToggle />}>
        <Chart
          estimated={rows.map((r) => r.estimated)}
          dates={rows.map((r) => r.date)}
          series={[
            'Einnahmen',
            'Ausgaben',
            'Frei verfügbar',
            ...(data.showEmergency ? ['Notgroschen'] : []),
          ].map((name, i) => ({
            name,
            values: rows.map((r) => [r.income, r.fixed + r.variable, r.free, r.emergency][i]),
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
              {columns.map(([label, value, detail], j) =>
                !r.known && j >= firstBalance ? (
                  <Row key={j} title={label} detail="–" />
                ) : (
                  <MetricButton
                    className="row"
                    key={j}
                    item={[label, value(r), { build: () => detail(r) }]}
                  />
                ),
              )}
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
                  {columns.map(([label, value, detail], j) => (
                    <td key={j}>
                      {!r.known && j >= firstBalance ? (
                        '–'
                      ) : (
                        <MetricCell item={[label, value(r), { build: () => detail(r) }]} />
                      )}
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
                      <td>
                        {a ? (
                          <MetricCell
                            item={[label + ' · ' + year, values[i], { build: () => yearDetail(rows, i) }]}
                          />
                        ) : (
                          '–'
                        )}
                      </td>
                      <td>
                        {b ? (
                          <MetricCell
                            item={[
                              label + ' · ' + reference,
                              prior[i],
                              { build: () => yearDetail(previous, i) },
                            ]}
                          />
                        ) : (
                          '–'
                        )}
                      </td>
                      <td>
                        {a && b ? (
                          <MetricCell
                            item={[
                              label + ' · Differenz',
                              values[i] - prior[i],
                              {
                                build: () =>
                                  differenceDetail(
                                    yearDetail(rows, i),
                                    yearDetail(previous, i),
                                    year,
                                    reference,
                                  ),
                              },
                            ]}
                          />
                        ) : (
                          '–'
                        )}
                      </td>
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
