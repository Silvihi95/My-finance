import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, ArrowDownLeft, ChevronLeft, ChevronRight, Ellipsis, Plus, X } from 'lucide-react'
import {
  type Data,
  type Plan,
  type Loan,
  type Asset,
  type Payment,
  type Job,
  type Pot,
  type Retirement,
  type Goal,
  type Purchase,
  type Car,
  month,
  shift,
  planningDay,
  planMonth,
} from './model.ts'

export type Entry = Loan | Asset | Payment | Job | Pot | Car | Retirement | Goal | Purchase
export type Kind =
  | keyof Omit<
      Plan,
      'tax' | 'profile' | 'budgets' | 'closed' | 'businessAccount' | 'defaultAccount' | 'spending'
    >
  | 'cars'
  | 'purchases'
export type Editor = { kind: Kind; item: Entry; scenario?: string; occurrence?: string }
export function bookingEditor(plan: Plan, id: string, date: string): Editor | undefined {
  const payment = plan.payments.find((entry) => entry.id === id)
  if (payment)
    return { kind: 'payments', item: payment, occurrence: payment.interval === 'Einmalig' ? undefined : date }
  for (const kind of ['pots', 'loans', 'jobs', 'assets', 'retirement'] as const) {
    const item = plan[kind].find((entry) => entry.id === id)
    if (item) return { kind, item }
  }
}
export const titles = {
  goals: 'Meilensteine',
  purchases: 'Anschaffungen',
  retirement: 'Altersvorsorge',
  assets: 'Vermögen',
  payments: 'Haushaltsbuch',
  loans: 'Kredite',
  pots: 'Spartöpfe',
  jobs: 'Nebengewerbe',
  cars: 'Autokauf',
}
export const labels = {
  goals: 'Meilenstein',
  purchases: 'Anschaffung',
  retirement: 'Vorsorgeprodukt',
  assets: 'Vermögenswert',
  payments: 'Buchung',
  loans: 'Kredit',
  pots: 'Spartopf',
  jobs: 'Geschäftsvorgang',
  cars: 'Fahrzeug',
}
export const context = createContext<{
  data: Data
  update: (d: Data) => void
  edit: (e: Editor | undefined) => void
  go: (page: string) => void
  examples: () => void
  selectScenario: (id: string) => void
  active: string
}>(null!)
export const useApp = () => useContext(context)
const currency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
export const euro = (n: number) => currency.format(n)
export const dateLabel = (date: string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) =>
  new Date(date + 'T12:00:00').toLocaleDateString('de-DE', options)
export const periodLabel = (m: string) =>
  m.length === 4 ? m : dateLabel(m + '-01', { month: 'long', year: 'numeric' })
export function Money({ value, negative = false }: { value: number; negative?: boolean }) {
  const { data } = useApp()
  return (
    <span className={value < 0 || negative ? 'negative' : ''}>
      {data.private ? '•••• €' : euro(Math.round(value * 100) === 0 ? 0 : value)}
    </span>
  )
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="dialogHead">
        <h2>{title}</h2>
        <button className="icon" aria-label="Schließen" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Add({ kind, item, scenario }: { kind: Kind; item: Entry; scenario?: string }) {
  const { edit } = useApp()
  return (
    <button className="primary" onClick={() => edit({ kind, item, scenario })}>
      <Plus />
      {labels[kind]} anlegen
    </button>
  )
}
export function Section({
  title,
  children,
  tools,
}: {
  title: string
  children: ReactNode
  tools?: ReactNode
}) {
  return (
    <section className="card">
      <div className="sectionHead">
        <h2>{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  )
}
export function Row({
  title,
  detail,
  amount,
  click,
  icon,
  children,
}: {
  title: string
  detail: string
  amount?: number
  click?: () => void
  icon?: ReactNode
  children?: ReactNode
}) {
  const content = (
    <>
      {icon || (
        <span className={'symbol ' + (amount && amount < 0 ? 'red' : '')}>
          {amount && amount < 0 ? <ArrowUpRight /> : <ArrowDownLeft />}
        </span>
      )}
      <span className="grow">
        <b>{title}</b>
        <small>{detail}</small>
      </span>
      {amount !== undefined && (
        <b>
          <Money value={amount} />
        </b>
      )}
      {children}
    </>
  )
  return click ? (
    <button className="row" onClick={click}>
      {content}
    </button>
  ) : (
    <div className="row">{content}</div>
  )
}
export function Pager({
  period,
  set,
  year = false,
}: {
  period: string
  set: (m: string) => void
  year?: boolean
}) {
  const { data } = useApp()
  const min = year ? data.startDate.slice(0, 4) : month(data.startDate)
  const [picker, open] = useState(false)
  const [draft, change] = useState(period)
  const move = (d: number) => set(year ? String(Number(period) + d) : month(shift(period + '-01', d)))
  const current = year ? planningDay(data).slice(0, 4) : planMonth(data)
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
  return (
    <div className="pager">
      <button
        type="button"
        className="icon"
        aria-label="Zurück"
        disabled={period <= min}
        onClick={() => move(-1)}
      >
        <ChevronLeft />
      </button>
      <button
        type="button"
        className="periodName"
        onClick={() => {
          change(period)
          open(true)
        }}
      >
        {periodLabel(period)}
      </button>
      <button
        type="button"
        className="icon"
        aria-label="Weiter"
        disabled={period >= (year ? '8999' : '8999-12')}
        onClick={() => move(1)}
      >
        <ChevronRight />
      </button>
      {period !== current && (
        <button type="button" onClick={() => set(current)}>
          {year ? 'Dieses Jahr' : 'Dieser Monat'}
        </button>
      )}
      {picker && (
        <Modal title={year ? 'Jahr auswählen' : 'Monat auswählen'} close={() => open(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              set(draft < min ? min : draft)
              open(false)
            }}
          >
            <label>
              Jahr
              <input
                type="number"
                min={data.startDate.slice(0, 4)}
                max="8999"
                required
                value={draft.split('-')[0]}
                onChange={(e) => change(e.target.value + (year ? '' : '-' + draft.split('-')[1]))}
              />
            </label>
            {!year && (
              <div className="monthOptions">
                {months.map((m) => (
                  <button
                    type="button"
                    key={m}
                    disabled={draft.split('-')[0] + '-' + m < min}
                    aria-pressed={draft.endsWith('-' + m)}
                    onClick={() => change(draft.split('-')[0] + '-' + m)}
                  >
                    {dateLabel('2000-' + m + '-01', { month: 'short' })}
                  </button>
                ))}
              </div>
            )}
            <button className="primary">Übernehmen</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p>{text}</p>
      {children}
    </div>
  )
}
export function Select({
  value,
  set,
  options,
  label,
}: {
  value: string
  set: (v: string) => void
  options: string[]
  label: string
}) {
  return (
    <select value={value} onChange={(e) => set(e.target.value)} aria-label={label}>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  )
}
export function PeriodSwitch({ period, set }: { period: string; set: (p: string) => void }) {
  const { data } = useApp()
  const year = period.length === 4
  return (
    <div className="tools">
      <Select
        value={year ? 'Jahr' : 'Monat'}
        options={['Monat', 'Jahr']}
        set={(v) =>
          set(
            v === 'Jahr'
              ? period.slice(0, 4)
              : [period + '-' + planMonth(data).slice(5, 7), month(data.startDate)].sort()[1],
          )
        }
        label="Ansicht"
      />
      <Pager period={period} set={set} year={year} />
    </div>
  )
}
export const more = <Ellipsis size={18} />

const colors = ['#498675', '#c58a38', '#a94c65', '#577ea8', '#8769aa', '#558ca3', '#be673c']
export function Chart({
  series,
  dates,
  estimated,
  known,
  opening = false,
  reference,
  onPoint,
}: {
  series: { name: string; values: number[] }[]
  dates: string[]
  estimated?: boolean[]
  known?: boolean[]
  opening?: boolean
  reference?: number
  onPoint?: (index: number) => void
}) {
  const { data } = useApp()
  const ref = useRef<HTMLCanvasElement>(null)
  const [cursor, setCursor] = useState(-1)
  const [hidden, hide] = useState<string[]>([])
  const visible = series.filter((s) => !hidden.includes(s.name))
  const selected = cursor >= 0 && cursor < dates.length ? cursor : onPoint ? 1 : dates.length - 1
  const label =
    onPoint && selected === 1
      ? dateLabel(dates[selected])
      : opening && !selected
        ? 'Anfangsbestand · ' + dateLabel(dates[selected])
        : periodLabel(month(dates[selected]))
  const values = visible.flatMap((s) => s.values.filter((_, i) => known?.[i] !== false))
  if (reference !== undefined) values.push(reference)
  const min = Math.min(0, ...values),
    max = Math.max(1, ...values)
  const step = 10 ** Math.floor(Math.log10((max - min) / 4))
  const grid = [1, 2, 2.5, 5, 10].find((x) => x * step >= (max - min) / 4)! * step
  const start = Math.floor(min / grid) * grid,
    finish = Math.ceil(max / grid) * grid
  const pad = data.private ? 22 : 66
  const pointAt = (offset: number, width: number) =>
    Math.min(
      dates.length - 1,
      Math.max(0, Math.round(((offset - pad) / (width - pad - 30)) * (dates.length - 1))),
    )
  useEffect(() => {
    const canvas = ref.current!
    const draw = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        scale = window.devicePixelRatio
      canvas.width = w * scale
      canvas.height = h * scale
      const c = canvas.getContext('2d')!
      c.scale(scale, scale)
      c.font = '11px Inter, sans-serif'
      const x = (i: number) => pad + ((w - pad - 30) * i) / Math.max(1, dates.length - 1)
      const y = (v: number) => 12 + ((h - 42) * (finish - v)) / (finish - start)
      const style = getComputedStyle(canvas)
      c.fillStyle = style.getPropertyValue('--muted')
      c.strokeStyle = style.getPropertyValue('--line')
      for (let v = start; v <= finish + grid / 10; v += grid) {
        c.beginPath()
        c.setLineDash([4, 4])
        c.moveTo(pad, y(v))
        c.lineTo(w - 10, y(v))
        c.stroke()
        if (!data.private)
          c.fillText(
            (Math.abs(v) >= 1000
              ? (v / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + 'k'
              : Number(v.toFixed(2)).toLocaleString('de-DE')) + ' €',
            0,
            y(v) + 4,
          )
      }
      c.setLineDash([])
      c.textAlign = 'center'
      const count = Math.min(dates.length, Math.max(2, Math.floor((w - pad) / 75)))
      for (let i = 0; i < count; i++) {
        const j = Math.round((i * (dates.length - 1)) / Math.max(count - 1, 1))
        const tick = opening && j === 0 ? 'Start' : dateLabel(dates[j], { month: 'short', year: '2-digit' })
        c.fillText(tick, x(j), h - 6)
      }
      if (reference !== undefined) {
        c.strokeStyle = style.getPropertyValue('--muted')
        c.lineWidth = 1.5
        c.beginPath()
        c.moveTo(x(0), y(reference))
        c.lineTo(x(dates.length - 1), y(reference))
        c.stroke()
      }
      for (const s of visible) {
        const color = colors[series.indexOf(s) % colors.length]
        c.strokeStyle = color
        c.lineWidth = 2.5
        c.lineJoin = 'round'
        for (const dashed of [false, true]) {
          c.beginPath()
          c.setLineDash(dashed ? [6, 5] : [])
          s.values.forEach((v, i) => {
            if (!i || known?.[i] === false || known?.[i - 1] === false || Boolean(estimated?.[i]) !== dashed)
              return
            c.moveTo(x(i - 1), y(s.values[i - 1]))
            c.lineTo(x(i), y(v))
          })
          c.stroke()
        }
        c.setLineDash([])
        if (
          reference === undefined &&
          data.chart === 'Fläche' &&
          visible.length === 1 &&
          (!estimated || estimated.every((x) => x === estimated[0])) &&
          (!known || known.every(Boolean))
        ) {
          c.beginPath()
          s.values.forEach((v, i) => c.lineTo(x(i), y(v)))
          c.lineTo(x(dates.length - 1), y(0))
          c.lineTo(x(0), y(0))
          const g = c.createLinearGradient(0, 0, 0, h)
          g.addColorStop(0, color + '55')
          g.addColorStop(1, color + '05')
          c.fillStyle = g
          c.fill()
        }
        if (reference !== undefined)
          s.values.forEach((v, i) => {
            c.beginPath()
            c.arc(x(i), y(v), i === selected ? 5 : dates.length > 36 ? 1.8 : 3, 0, Math.PI * 2)
            c.fillStyle = v < reference ? style.getPropertyValue('--reserve-low') : color
            c.fill()
          })
        if (reference !== undefined) continue
        c.beginPath()
        if (known?.[selected] === false) continue
        c.arc(x(selected), y(s.values[selected]), 4, 0, Math.PI * 2)
        c.fillStyle = color
        c.fill()
      }
    }
    const obs = new ResizeObserver(draw)
    obs.observe(canvas)
    draw()
    return () => obs.disconnect()
  })
  return (
    <div className="plot">
      <div className="legend">
        {series.map((s, i) => (
          <button
            key={i}
            aria-pressed={!hidden.includes(s.name)}
            onClick={() =>
              hide(hidden.includes(s.name) ? hidden.filter((x) => x !== s.name) : [...hidden, s.name])
            }
          >
            <i style={{ background: colors[i % colors.length] }} />
            {s.name}
          </button>
        ))}
      </div>
      <canvas
        ref={ref}
        tabIndex={0}
        role="slider"
        aria-label="Diagrammzeitpunkt"
        aria-valuemin={1}
        aria-valuemax={dates.length}
        aria-valuenow={selected + 1}
        aria-valuetext={label}
        style={{ cursor: onPoint ? 'pointer' : undefined }}
        onClick={onPoint && ((e) => onPoint(pointAt(e.nativeEvent.offsetX, e.currentTarget.clientWidth)))}
        onKeyDown={(e) => {
          if (onPoint && ['Enter', ' '].includes(e.key)) {
            e.preventDefault()
            onPoint(selected)
          }
          if (e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            setCursor(e.key === 'Home' ? 0 : dates.length - 1)
          }
          if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
            e.preventDefault()
            setCursor(Math.max(0, Math.min(dates.length - 1, selected + (e.key === 'ArrowRight' ? 1 : -1))))
          }
        }}
        onPointerDown={(e) => setCursor(pointAt(e.nativeEvent.offsetX, e.currentTarget.clientWidth))}
        onPointerMove={(e) => setCursor(pointAt(e.nativeEvent.offsetX, e.currentTarget.clientWidth))}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setCursor(-1)
        }}
      />
      <div className="chartValues">
        <small>
          {label}{' '}
          {known?.[selected] === false
            ? '· Keine historischen Daten'
            : estimated?.[selected]
              ? '· Schätzung'
              : estimated
                ? '· Ist'
                : ''}
        </small>
        {known?.[selected] !== false &&
          visible.map((s, i) => (
            <span key={i}>
              {s.name}{' '}
              <b>
                <Money value={s.values[selected]} />
              </b>
              {onPoint && (
                <button className="link" onClick={() => onPoint(selected)}>
                  Details
                </button>
              )}
            </span>
          ))}
      </div>
    </div>
  )
}
