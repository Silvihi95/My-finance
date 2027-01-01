import { budgetDetail, balanceDetail } from './details.ts'
import { Metrics, type MetricItem } from './metricDialog.tsx'
import { planMonth } from './model.ts'
import { useState } from 'react'
import { month, shift, sum } from './model.ts'
import { monthRows, planForecast, outlookPlan } from './finance.ts'
import { wealthTitle } from './funding.ts'
import { useAccountDetails, ForecastWarnings } from './accounts.tsx'
import { Money, Section, Chart, PeriodSwitch, periodLabel, useApp, Row } from './ui.tsx'

const fields = [
  'Einnahmen und Ausgaben',
  'Kontostände',
  'Ersparnisse',
  'Sparraten',
  'Vermögensentwicklung',
  'Restschulden',
  'Sparziele',
  'Diagramme',
  'Aufteilung nach Banken',
  'Zukunftsprognose',
]
export function Reports() {
  const { data } = useApp()
  const [period, set] = useState(planMonth(data))
  const [chosen, select] = useState(fields)
  const months =
    period.length === 4
      ? Array.from({ length: 12 }, (_, i) => month(shift(period + '-01-01', i))).filter(
          (m) => m >= month(data.startDate),
        )
      : [period]
  const rows = monthRows(outlookPlan(data.plan, data.outlook), months)
  const last = rows.at(-1)!
  const details = useAccountDetails(month(last.date))
  const has = (field: string) => chosen.includes(field)
  const metrics: MetricItem[] = []
  if (has(fields[0])) {
    metrics.push(
      ['Einnahmen', sum(rows, (r) => r.income), budgetDetail(rows, 'income')],
      ['Ausgaben im Monatsbudget', -sum(rows, (r) => r.fixed + r.variable), budgetDetail(rows, 'expenses')],
      ['Verbuchte Zahlungsausgänge', -sum(rows, (r) => r.paid.outflow), budgetDetail(rows, 'outgoing')],
    )
    if (rows.some((r) => r.wealthPurchases))
      metrics.push([wealthTitle, -sum(rows, (r) => r.wealthPurchases), budgetDetail(rows, 'wealth')])
    if (rows.some((r) => r.financed))
      metrics.push(['Kreditfinanzierung', sum(rows, (r) => r.financed), budgetDetail(rows, 'financed')])
  }
  if (has(fields[3]))
    metrics.push(
      ['Sparraten', sum(rows, (r) => r.saving), budgetDetail(rows, 'saving')],
      ['Tatsächlich gespart', sum(rows, (r) => r.paid.saving), budgetDetail(rows, 'paidSaving')],
    )
  if (last.known) {
    if (has(fields[2]))
      metrics.push(['Ersparnisse', last.savings, balanceDetail(data.plan, last, last.date, 'savings')])
    if (has(fields[4]))
      metrics.push(['Nettovermögen', last.net, balanceDetail(data.plan, last, last.date, 'net')])
    if (has(fields[5]))
      metrics.push(['Restschulden', last.debt, balanceDetail(data.plan, last, last.date, 'debt')])
  }
  const series = [
    ['Nettovermögen', 'net', 4],
    ['Ersparnisse', 'savings', 2],
    ['Schulden', 'debt', 5],
    ['Sparraten', 'saving', 3, budgetDetail(rows, 'saving')],
    ['Guthaben', 'cash', 1],
    ['Einnahmen', 'income', 0, budgetDetail(rows, 'income')],
  ] as const
  return (
    <>
      <div className="tools noPrint">
        <PeriodSwitch period={period} set={set} />
        <button className="primary" disabled={!chosen.length} onClick={() => window.print()}>
          Drucken / PDF speichern
        </button>
      </div>
      <div className="tools noPrint">
        {fields.map((f) => (
          <label key={f} className="check">
            <input
              type="checkbox"
              checked={has(f)}
              onChange={() => select(has(f) ? chosen.filter((x) => x !== f) : [...chosen, f])}
            />
            {f}
          </label>
        ))}
      </div>
      <article className="report">
        {details.dialog}
        <ForecastWarnings rows={rows} />
        <h2>MyFinance · {periodLabel(period)}</h2>
        <p>
          Monatsbudget und Endstände.{' '}
          {rows.some((r) => r.estimated) ? 'Laufender Monat und Zukunft sind Schätzungen.' : ''}{' '}
          {!last.known && 'Historische Kontostände fehlen.'}
        </p>
        {metrics.length > 0 && <Metrics items={metrics} />}
        {has(fields[1]) && last.known && (
          <Section title="Kontostände">
            {data.plan.assets
              .filter((a) => a.type === 'Guthaben' && last.balances.has(a.id))
              .map((a) => (
                <Row
                  key={a.id}
                  title={a.name}
                  amount={last.balances.get(a.id)}
                  detail={a.accountType}
                  click={() => details.show(a)}
                />
              ))}
          </Section>
        )}
        {has(fields[6]) && (
          <Section title="Sparziele">
            {data.plan.pots.map((p) => (
              <Row key={p.id} title={p.name} detail={p.deadline} amount={last.pots.get(p.id)}>
                <small>
                  Ziel <Money value={p.target} />
                </small>
              </Row>
            ))}
          </Section>
        )}
        {has(fields[8]) && (
          <Section title="Sparraten nach Banken">
            {data.plan.assets
              .filter((a) => a.bank)
              .map((a) => (
                <Row
                  key={a.id}
                  title={a.bank}
                  detail={a.name}
                  amount={sum(rows, (r) => r.savingByAccount.get(a.id) ?? 0)}
                />
              ))}
          </Section>
        )}
        {has(fields[9]) && (
          <Section title="Nächste zwölf Monate · Schätzung">
            {planForecast(data, 12).map((r) => (
              <Row key={r.date} title={periodLabel(month(r.date))} detail="Nettovermögen" amount={r.net} />
            ))}
          </Section>
        )}
        {has(fields[7]) && (
          <Section title="Entwicklung">
            <Chart
              dates={rows.map((r) => r.date)}
              known={rows.map((r) => r.known)}
              estimated={rows.map((r) => r.estimated)}
              series={series
                .filter(([, , i]) => has(fields[i]))
                .map(([name, key]) => ({ name, values: rows.map((r) => r[key]) }))}
            />
          </Section>
        )}
      </article>
    </>
  )
}
