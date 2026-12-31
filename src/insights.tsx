import { planningDay } from './model.ts'
import { useState, useMemo } from 'react'
import { month, shift, today, index, type Plan } from './model.ts'
import { ledger, monthRows, outlookPlan } from './finance.ts'
import { monthsToAge } from './retirement.ts'
import { Chart, Section, Pager, periodLabel, Select, Money, useApp } from './ui.tsx'

const palette = ['#578977', '#b98939', '#a9556b', '#55768e', '#86779e', '#ab734a', '#81a9ad']
export function Ring({ items }: { items: [string, number][] }) {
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
        {positive.map(([key, v], i) => (
          <button
            key={key}
            aria-pressed={current[0] === key}
            onClick={() => select(i)}
            onPointerEnter={() => select(i)}
          >
            <i style={{ background: palette[i % palette.length] }} />
            {key}
            <b>
              <Money value={v} />
            </b>
          </button>
        ))}
      </div>
    </div>
  )
}
export function BudgetRing({ plan, m }: { plan: Plan; m: string }) {
  const [mode, set] = useState('Budget')
  const b = ledger(plan).budget(m, true)
  const items: [string, number][] =
    mode === 'Budget'
      ? [
          ['Fixkosten', b.fixed - b.credit],
          ['Kreditraten', b.credit],
          ['Variabel', b.variable],
          ['Sparrate', b.saving],
          ['Frei', b.free],
        ]
      : [...b.categories].sort((a, b) => b[1] - a[1])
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
  'Alle Sparkonten',
  'Kontostand',
  'Einnahmen und Ausgaben',
  'Sparraten',
  'Restschulden',
  'Altersvorsorge',
]
export function Trends({ plan, account }: { plan: Plan; account?: string }) {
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
  const rows = useMemo(
    () =>
      first >= month(data.startDate) && length > 0 && length <= 1440 && index(last) - index(now) < 1440
        ? monthRows(
            outlookPlan(plan, data.outlook),
            Array.from({ length }, (_, i) => month(shift(first, i))),
          )
        : [],
    [plan, first, last, length, data.outlook],
  )
  const names =
    series === 'Vermögen'
      ? ['Gesamtvermögen', 'Nettovermögen']
      : series === 'Einnahmen und Ausgaben'
        ? ['Einnahmen', 'Ausgaben']
        : [series]
  const values = names.map((name) => ({
    name,
    values: rows.map((r) => {
      const b = r.estimated ? r : r.paid
      switch (name) {
        case 'Gesamtvermögen':
          return r.net + r.debt
        case 'Nettovermögen':
          return r.net
        case 'Einnahmen':
          return b.income
        case 'Ausgaben':
          return b.fixed + b.variable
        case 'Sparraten':
          return b.saving
        case 'Restschulden':
          return r.debt
        case 'Altersvorsorge':
          return r.pensionCapital
        case 'Frei verfügbare Rücklagen':
          return r.freeSavings
        case 'Zweckgebundene Rücklagen':
          return r.bound
        case 'Alle Sparkonten':
          return plan.assets
            .filter(
              (a) => a.type === 'Guthaben' && ['Freie Ersparnisse', 'Zweckgebunden'].includes(a.purpose),
            )
            .reduce((v, a) => v + (r.balances.get(a.id) ?? 0), 0)
        case 'Kontostand':
          return chosen ? (r.balances.get(chosen) ?? r.assetBalances.get(chosen) ?? 0) : r.cash
        default:
          return r.savings
      }
    }),
  }))
  const known = rows.map(
    (r) =>
      r.known &&
      (series !== 'Kontostand' || !chosen || r.balances.has(chosen) || r.assetBalances.has(chosen)) &&
      (series !== 'Altersvorsorge' || r.estimated),
  )
  return (
    <Section
      title="Entwicklung"
      tools={<Select label="Diagramm" value={series} set={setSeries} options={seriesNames} />}
    >
      <div className="tools">
        <Select label="Zeitraum" value={range} set={setRange} options={ranges} />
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
            dates={rows.map((r) => r.date)}
            series={values}
            estimated={rows.map((r) => r.estimated)}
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
