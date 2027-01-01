import { budgetDetail, type BudgetKey } from './details.ts'
import { MetricButton, type MetricItem } from './metricDialog.tsx'
import { planningDay, round } from './model.ts'
import { useState, useMemo } from 'react'
import { month, shift, today, index, type Plan } from './model.ts'
import { monthTimeline, outlookPlan } from './finance.ts'
import { monthsToAge } from './retirement.ts'
import { Chart, Section, Pager, periodLabel, Select, Money, useApp } from './ui.tsx'

const palette = ['#578977', '#b98939', '#a9556b', '#55768e', '#86779e', '#ab734a', '#81a9ad']
export function Ring({ items }: { items: MetricItem[] }) {
  const { data } = useApp()
  const [selected, select] = useState(0)
  const positive = items.filter(([, v]) => v > 0)
  const total = positive.reduce((s, [, v]) => s + v, 0)
  let cursor = 0
  const segments = positive.map(([, v], i) => {
    const start = cursor
    cursor += (100 * v) / total
    return palette[i % palette.length] + ' ' + start + '% ' + cursor + '%'
  })
  const current = positive[selected] || positive[0]
  if (!current) return <p>Für diesen Monat sind noch keine Beträge erfasst.</p>
  return (
    <div className="ringWrap">
      <div
        className="ring"
        style={{ background: data.private ? 'var(--line)' : 'conic-gradient(' + segments.join(',') + ')' }}
      >
        <div>
          <small>{current[0]}</small>
          <b>
            <Money value={current[1]} />
          </b>
        </div>
      </div>
      <div className="ringList">
        {positive.map(([key, v, detail], i) => (
          <MetricButton
            key={key}
            item={[key, v, detail]}
            className={current[0] === key ? 'ringCurrent' : ''}
            onHover={() => select(i)}
          >
            <i style={{ background: palette[i % palette.length] }} />
            {key}
            <b>
              <Money value={v} />
            </b>
          </MetricButton>
        ))}
      </div>
    </div>
  )
}
export function EmergencyToggle() {
  const { data, update } = useApp()
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={!!data.showEmergency}
        onChange={(e) => update({ ...data, showEmergency: e.target.checked })}
      />
      Notgroschen im Diagramm
    </label>
  )
}

export function BudgetRing({ budget: b }: { budget: ReturnType<typeof monthTimeline>['rows'][number] }) {
  const [mode, set] = useState('Budget')
  const view = (key: BudgetKey, sign = 1) => budgetDetail([b], key, sign)
  const items: MetricItem[] =
    mode === 'Budget'
      ? [
          ['Fixkosten', b.fixed - b.credit, view('fixed', -1)],
          ['Kreditraten', b.credit, view('credit', -1)],
          ['Freizeit & Konsum', b.leisure, view('leisure', -1)],
          ['Sonstige variable Kosten', round(b.variable - b.leisure), view('otherVariable', -1)],
          ['Sparrate', b.saving, view('saving')],
          ['Frei', b.free, view('free')],
        ]
      : [...b.categories]
          .sort((a, b) => b[1] - a[1])
          .map(([title, value]) => [
            title,
            value,
            {
              groups: [{ title, lines: b.lines.categories.filter((e) => e.category === title) }],
              subtitle: month(b.date),
            },
          ])
  return (
    <Section
      title="Budgetverteilung"
      tools={
        <Select label="Verteilung" value={mode} set={set} options={['Budget', 'Ausgaben nach Kategorie']} />
      }
    >
      <Ring items={items} />
    </Section>
  )
}
const ranges = [
  'Kommende 3 Monate',
  'Kommende 6 Monate',
  'Kommende 12 Monate',
  'Kommende 2 Jahre',
  'Kommende 5 Jahre',
  'Kommende 10 Jahre',
  'Kommende 20 Jahre',
  'Kalenderjahr',
  'Individuell',
  'Bis Rentenbeginn',
]
const seriesNames = [
  'Ersparnisse',
  'Vermögen',
  'Frei verfügbare Rücklagen',
  'Zweckgebundene Rücklagen',
  'Notgroschen',
  'Verfügbares Guthaben',
  'Alle Sparkonten',
  'Kontostand',
  'Einnahmen und Ausgaben',
  'Sparraten',
  'Restschulden',
  'Altersvorsorge',
]
export function Trends({
  plan,
  account,
  timeline,
}: {
  plan: Plan
  account?: string
  timeline?: ReturnType<typeof monthTimeline>
}) {
  const { data } = useApp()
  const now = planningDay(data)
  const [year, setYear] = useState(now.slice(0, 4))
  const [range, setRange] = useState('Kommende 12 Monate')
  const [series, setSeries] = useState(account ? 'Kontostand' : 'Vermögen')
  const [chosen, setAccount] = useState(account || '')
  const [from, setFrom] = useState(month(now))
  const [to, setTo] = useState(month(shift(now, 11)))
  const count = [3, 6, 12, 24, 60, 120, 240, 12][ranges.indexOf(range)] || 1
  const first =
    range === 'Individuell'
      ? from
      : range === 'Bis Rentenbeginn'
        ? month(now)
        : range === 'Kalenderjahr'
          ? [year + '-01', month(data.startDate)].sort()[1]
          : month(now)
  const last =
    range === 'Individuell'
      ? to
      : range === 'Bis Rentenbeginn'
        ? month(shift(now, Math.max(0, monthsToAge(plan) - 1 - index(now) + index(today()))))
        : range === 'Kalenderjahr'
          ? year + '-12'
          : month(shift(first, count - 1))
  const length = index(last) - index(first) + 1
  const projection = useMemo(
    () =>
      first >= month(data.startDate) && length > 0 && length <= 1440 && index(last) - index(now) < 1440
        ? (range === 'Kommende 12 Monate' && timeline) ||
          monthTimeline(
            outlookPlan(plan, data.outlook),
            Array.from({ length }, (_, i) => month(shift(first, i))),
          )
        : undefined,
    [plan, first, last, length, data.outlook, data.startDate, range, timeline],
  )
  const rows = projection?.rows ?? []
  const opening =
    series !== 'Einnahmen und Ausgaben' && series !== 'Sparraten' ? projection?.opening : undefined
  const points = opening ? [opening, ...rows] : rows
  const names =
    series === 'Vermögen'
      ? ['Gesamtvermögen', 'Nettovermögen', 'Ersparnisse', ...(data.showEmergency ? ['Notgroschen'] : [])]
      : series === 'Einnahmen und Ausgaben'
        ? ['Einnahmen', 'Ausgaben']
        : [series]
  const values = names.map((name) => ({
    name,
    values: points.map((r, i) => {
      const row = rows[opening ? i - 1 : i]
      const b = row?.estimated ? row : row?.paid
      switch (name) {
        case 'Gesamtvermögen':
          return r.gross
        case 'Nettovermögen':
          return r.net
        case 'Einnahmen':
          return b?.income ?? 0
        case 'Ausgaben':
          return b ? b.fixed + b.variable : 0
        case 'Sparraten':
          return b?.saving ?? 0
        case 'Restschulden':
          return r.debt
        case 'Altersvorsorge':
          return r.pensionCapital
        case 'Frei verfügbare Rücklagen':
          return r.freeSavings
        case 'Zweckgebundene Rücklagen':
          return r.bound
        case 'Notgroschen':
          return r.emergency
        case 'Verfügbares Guthaben':
          return r.available
        case 'Alle Sparkonten':
          return r.savingsAccounts
        case 'Kontostand':
          return chosen ? (r.balances.get(chosen) ?? r.assetBalances.get(chosen) ?? 0) : r.cash
        default:
          return r.savings
      }
    }),
  }))
  const known = points.map(
    (r) =>
      r.known &&
      (series !== 'Kontostand' || !chosen || r.balances.has(chosen) || r.assetBalances.has(chosen)) &&
      (series !== 'Altersvorsorge' || r.estimated || r.date >= today()),
  )
  return (
    <Section
      title="Entwicklung"
      tools={<Select label="Diagramm" value={series} set={setSeries} options={seriesNames} />}
    >
      <div className="tools">
        <Select label="Zeitraum" value={range} set={setRange} options={ranges} />
        {series === 'Vermögen' && <EmergencyToggle />}
        {series === 'Kontostand' && (
          <select aria-label="Diagrammkonto" value={chosen} onChange={(e) => setAccount(e.target.value)}>
            <option value="">Alle Konten</option>
            {plan.assets
              .filter((a) => ['Guthaben', 'Aktien', 'Wertpapierdepot'].includes(a.type))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        )}
        {range === 'Kalenderjahr' && <Pager period={year} year set={setYear} />}
        {range === 'Individuell' && (
          <>
            <label>
              Von
              <input
                type="month"
                min={month(data.startDate)}
                value={from}
                onChange={(e) => e.target.value && setFrom(e.target.value)}
              />
            </label>
            <label>
              Bis
              <input
                type="month"
                min={month(data.startDate)}
                value={to}
                onChange={(e) => e.target.value && setTo(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      {rows.length ? (
        <>
          <Chart
            opening={Boolean(opening)}
            dates={points.map((r) => r.date)}
            series={values}
            estimated={points.map((r) => r.estimated)}
            known={known}
          />
          <small>
            {periodLabel(first)} – {periodLabel(last)} · Durchgezogen · Ist　– – Schätzung{' '}
            {known.includes(false) && ' · Historische Daten fehlen teilweise'}
          </small>
        </>
      ) : (
        <p>Zeitraum prüfen. Maximal 120 Jahre.</p>
      )}
    </Section>
  )
}
