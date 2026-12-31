import { useState, useMemo } from 'react'
import { month, shift, today, index, type Plan } from './model.ts'
import { ledger, monthRows } from './finance.ts'
import { monthsToAge } from './retirement.ts'
import { Chart, Section, Select, Money, useApp } from './ui.tsx'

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
          ['Fixkosten', b.fixed],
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
  'Aktueller Monat',
  '3 Monate',
  '6 Monate',
  '1 Jahr',
  '5 Jahre',
  '10 Jahre',
  'Individuell',
  'Bis Rentenbeginn',
]
const seriesNames = [
  'Ersparnisse',
  'Vermögen',
  'Kontostand',
  'Einnahmen und Ausgaben',
  'Sparraten',
  'Restschulden',
  'Altersvorsorge',
]
export function Trends({ plan, account }: { plan: Plan; account?: string }) {
  const now = today()
  const [range, setRange] = useState('1 Jahr')
  const [series, setSeries] = useState(account ? 'Kontostand' : 'Vermögen')
  const [chosen, setAccount] = useState(account || plan.assets.find((a) => a.type === 'Guthaben')?.id || '')
  const [from, setFrom] = useState(month(shift(now, -6)))
  const [to, setTo] = useState(month(shift(now, 6)))
  const count = [1, 3, 6, 12, 60, 120][ranges.indexOf(range)] || 1
  const first =
    range === 'Individuell'
      ? from
      : range === 'Bis Rentenbeginn'
        ? month(now)
        : month(shift(now, -Math.floor(count / 2)))
  const last =
    range === 'Individuell'
      ? to
      : range === 'Bis Rentenbeginn'
        ? month(shift(now, monthsToAge(plan) - 1))
        : month(shift(first, count - 1))
  const length = index(last) - index(first) + 1
  const rows = useMemo(
    () =>
      length > 0 && length <= 1440 && index(last) - index(now) < 1440
        ? monthRows(
            plan,
            Array.from({ length }, (_, i) => month(shift(first, i))),
          )
        : [],
    [plan, first, last, length],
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
        case 'Kontostand':
          return r.balances.get(chosen) ?? 0
        default:
          return r.savings
      }
    }),
  }))
  const known = rows.map(
    (r) =>
      r.known &&
      (series !== 'Kontostand' || r.balances.has(chosen)) &&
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
            {plan.assets
              .filter((a) => a.type === 'Guthaben')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        )}
        {range === 'Individuell' && (
          <>
            <label>
              Von
              <input type="month" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </label>
            <label>
              Bis
              <input type="month" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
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
            Durchgezogen · Ist　– – Schätzung{' '}
            {known.includes(false) && ' · Historische Daten fehlen teilweise'}
          </small>
        </>
      ) : (
        <p>Zeitraum prüfen. Maximal 120 Jahre.</p>
      )}
    </Section>
  )
}
