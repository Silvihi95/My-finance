import { planningDay, bankColors, type Purchase } from './model.ts'
import { useState, type ReactNode } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import {
  asset,
  netSale,
  retirement,
  retirementTypes,
  accountTypes,
  purposes,
  symbols,
  defaultPurpose,
  goal,
  milestones,
  purchase,
  loan,
  car,
  job,
  pot,
  payment,
  categories,
  intervals,
  id,
  today,
  shift,
  type Pot,
  type Loan,
  type Car,
  type Payment,
  type Asset,
  type Job,
} from './model.ts'
import { schedule, carCosts } from './loans.ts'
import {
  share,
  isBooked,
  paymentAmount,
  checkFunding,
  salarySeries,
  isSalary,
  occurrence as dueDate,
} from './finance.ts'
import { potRate } from './savings.ts'
import { checkLinks } from './storage.ts'
import { moveBankLinks } from './assignment.ts'
import { FundingEditor } from './fundingEditor.tsx'
import { allocation } from './funding.ts'
import { Modal, Money, labels, useApp, type Editor, type Entry } from './ui.tsx'

const schemas = {
  assets: asset,
  loans: loan,
  cars: car,
  jobs: job,
  payments: payment,
  pots: pot,
  retirement,
  goals: goal,
  purchases: purchase,
}
export function EditorDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const { data, update } = useApp()
  const { kind, item, scenario, occurrence } = editor
  const plan = scenario ? data.scenarios.find((s) => s.id === scenario)! : data.plan
  const list = kind === 'cars' || kind === 'purchases' ? data[kind] : plan[kind]
  const exists = list.some((x) => x.id === item.id)
  const [single, onlyThis] = useState(Boolean(occurrence))
  const [monthlyDate, useMonth] = useState(false)
  function singleEntry(date: string): Payment {
    const original = item as Payment
    const amount = paymentAmount({ ...original, split: 'Allein' }, date.slice(0, 7))
    return {
      ...original,
      contract: undefined,
      original: original.id,
      originalDate: date,
      planned: paymentAmount(original, date.slice(0, 7)),
      date,
      amount,
      interval: 'Einmalig',
      end: '',
      skipped: [],
      changes: [],
      booked: isBooked(original, date),
      bookedUntil: '',
    }
  }
  const [draft, set] = useState<Entry>(() => {
    if (occurrence) return singleEntry(occurrence)
    if (kind === 'payments') {
      const payment = item as Payment
      if (!exists) {
        const date = payment.date < data.startDate ? planningDay(data) : payment.date
        const account =
          payment.account || (plan.defaultAccount !== payment.destination ? plan.defaultAccount : '')
        return { ...payment, date, account }
      }
      return { ...payment, booked: payment.interval === 'Einmalig' && isBooked(payment, payment.date) }
    }
    if (kind === 'pots' && !exists) return { ...item, sourceAccount: plan.defaultAccount } as Pot
    if (!exists && 'date' in item && item.date < data.startDate) return { ...item, date: planningDay(data) }
    if (kind === 'assets' || kind === 'loans') {
      const entry = item as Asset | Loan
      if ('end' in entry)
        return {
          ...entry,
          saleTax: entry.saleTax ?? 0,
          saleFee: entry.saleFee ?? 0,
          booked: entry.booked || Boolean(entry.end && entry.end <= entry.bookedUntil),
        }
      const date = 'end' in entry ? entry.end : entry.start || shift(entry.date, -1)
      return { ...entry, booked: entry.booked || Boolean(date && date <= entry.bookedUntil) }
    }
    return item
  })
  const [error, setError] = useState('')
  const [replacement, setReplacement] = useState('')
  const [numeric, inputs] = useState<Record<string, string>>({})
  function commit(remove = false) {
    const next = structuredClone(data)
    const copy = scenario ? next.scenarios.find((s) => s.id === scenario)! : next.plan
    const rows = kind === 'cars' || kind === 'purchases' ? next[kind] : copy[kind]
    const index = rows.findIndex((x) => x.id === item.id)
    if (single && !copy.payments[index].skipped.includes(occurrence!))
      copy.payments[index].skipped.push(occurrence!)
    if (kind === 'payments' && !single && exists && copy.payments[index].type === 'Abgleich' && !remove) {
      copy.payments[index].name = p.name
      update(next)
      close()
      return
    }
    if (remove) {
      if (!single) rows.splice(index, 1)
    } else {
      const result = schemas[kind].safeParse(draft)
      if (!result.success) {
        setError(
          result.error.issues[0].code === 'custom'
            ? result.error.issues[0].message
            : 'Bitte prüfe alle Pflichtfelder, Beträge und Zeiträume.',
        )
        return
      }
      if (kind === 'loans') {
        try {
          schedule(result.data as Loan)
        } catch (e) {
          setError((e as Error).message)
          return
        }
      }
      if (
        kind === 'payments' &&
        p.account &&
        (!p.funding.length || allocation({ ...p, amount: share(p) }).budget > 0) &&
        accounts.find((a) => a.id === p.account)!.date > p.date &&
        (!exists || p.date !== (item as Payment).date || p.account !== (item as Payment).account)
      ) {
        setError('Die Buchung liegt vor dem Kontostichtag. Wähle ein anderes Konto oder ändere das Datum.')
        return
      }
      if (kind === 'payments' && ['Rücklage', 'Entnahme'].includes(p.type)) {
        const pot = plan.pots.find((x) => x.id === p.pot)
        const target = p.destination || (p.type === 'Rücklage' ? pot?.account : '')
        if (
          !p.account ||
          !target ||
          (target === p.account && !pot) ||
          (pot && (p.type === 'Rücklage' ? target : p.account) !== pot.account)
        ) {
          setError('Wähle ein Quellkonto und ein passendes Zielkonto oder einen Spartopf mit Konto.')
          return
        }
      }
      if (kind === 'payments' && p.funding.length && !allocation({ ...p, amount: share(p) }).budget)
        (result.data as Payment).account = ''
      if (single) {
        const override = result.data as Payment
        if (!override.booked) delete override.planned
        copy.payments.push({ ...override, id: id() })
      } else if (index < 0) rows.push(result.data as never)
      else rows[index] = result.data as never
      if (
        kind === 'payments' &&
        exists &&
        !single &&
        p.booked &&
        !p.original &&
        p.planned === undefined &&
        p.amount !== (item as Payment).amount
      )
        copy.payments[index].planned = share(item as Payment)
    }
    try {
      if (!remove && reclassifying && replacement)
        moveBankLinks(copy, a.id, replacement, scenario ? undefined : next)
      checkLinks(copy)
      if (!remove && kind === 'payments' && p.funding.length) {
        const saved = single || !exists ? copy.payments.at(-1)! : copy.payments[index]
        checkFunding(copy, saved)
      }
      if (
        !scenario &&
        [...next.cars, ...next.purchases, ...next.purchases.flatMap((x) => x.sources)].some(
          (c) => c.account && !copy.assets.some((a) => a.id === c.account && a.type === 'Guthaben'),
        )
      )
        throw Error('Das Konto ist noch einem Fahrzeug zugeordnet.')
    } catch (e) {
      setError((e as Error).message)
      return
    }
    update(next)
    close()
  }
  function field(
    key: string,
    label: string,
    options?: readonly string[] | 'date' | 'checkbox' | 'integer' | 'rate' | 'optional' | 'text',
  ) {
    const value = (draft as unknown as Record<string, string | number | boolean>)[key]
    const change = (v: unknown) => {
      const next = { ...draft, [key]: v }
      if (kind === 'payments') {
        const p = next as Payment
        if (key === 'type' || key === 'allocation') p.destination = ''
        if (key === 'type') {
          p.variableCategory = undefined
          p.variableTransfer = undefined
          p.pot = ''
          p.shares = []
          p.fee = 0
          p.contract = undefined
          p.planned = undefined
          if (p.type === 'Ausgabe') p.fixed = true
        }
        if (p.type !== 'Ausgabe' || p.interval !== 'Einmalig') p.funding = []
        if (p.type !== 'Einnahme') p.allocation = 'Keine'
        if (p.status !== 'Bestätigt' || p.date > today() || p.interval !== 'Einmalig') p.booked = false
        if (key === 'booked' && !v) p.bookedUntil = ''
        if (p.type !== 'Ausgabe') {
          p.split = 'Allein'
          p.share = 0
          p.fixed = false
        }
        if (p.interval === 'Einmalig') {
          p.contract = undefined
          p.end = ''
          p.changes = []
        } else p.variableTransfer = undefined
      }
      if (kind === 'jobs' && (next as Job).date > today()) (next as Job).open = true
      if (kind === 'pots' && key === 'emergency' && !v) {
        delete (next as Pot).additionalAccounts
        delete (next as Pot).autoCover
      }
      if (kind === 'assets' && key === 'booked' && !v) (next as Asset).bookedUntil = ''
      if (kind === 'assets' && key === 'end' && (!v || String(v) > today())) (next as Asset).booked = false
      if (kind === 'loans' && (next as Loan).type === 'Bestehender Kredit') {
        const l = next as Loan
        l.down = 0
        l.payout = false
      }
      if (kind === 'assets' && (next as Asset).type === 'Guthaben') {
        const a = next as Asset
        if (key === 'accountType') a.purpose = defaultPurpose(a.accountType)
        a.end = ''
        a.sale = 0
        a.saleTax = 0
        a.saleFee = 0
        if (key === 'type') a.growth = 0
      }
      set(next)
    }
    if (options === 'checkbox')
      return (
        <label className="check">
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => change(e.target.checked)} />
          {label}
        </label>
      )
    if (typeof value === 'number' && options !== 'integer')
      return (
        <label>
          {label}
          <input
            type={data.private ? 'password' : 'text'}
            autoComplete="off"
            inputMode="decimal"
            required={options !== 'optional'}
            pattern={options === 'rate' ? '-?[0-9]+([.,][0-9]+)?' : '[0-9]+([.,][0-9]{1,2})?'}
            value={numeric[key] ?? String(value).replace('.', ',')}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const raw = e.target.value
              inputs({ ...numeric, [key]: raw })
              change(Number(raw.replace(',', '.')))
            }}
          />
        </label>
      )
    return (
      <label>
        {label}
        {typeof options === 'object' ? (
          <select value={String(value)} onChange={(e) => change(e.target.value)}>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <input
            type={
              options === 'text' ? 'text' : options === 'date' || options === 'optional' ? 'date' : 'number'
            }
            value={String(value)}
            required={options !== 'optional'}
            step={options === 'integer' ? 1 : options === 'rate' ? 'any' : '0.01'}
            min={
              options === 'rate'
                ? -100
                : options === 'integer'
                  ? 1
                  : typeof value === 'number'
                    ? 0
                    : undefined
            }
            inputMode={typeof value === 'number' ? 'decimal' : undefined}
            maxLength={100}
            onFocus={(e) => {
              if (typeof value === 'number') e.target.select()
            }}
            onChange={(e) => change(typeof value === 'number' ? Number(e.target.value) : e.target.value)}
          />
        )}
      </label>
    )
  }
  const p = draft as Payment,
    l = draft as Loan,
    c = draft as Car,
    a = draft as Asset,
    j = draft as Job,
    s = draft as Pot,
    buy = draft as Purchase
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben')
  const reclassifying =
    kind === 'assets' && exists && (item as Asset).type === 'Guthaben' && a.type !== 'Guthaben'
  const salaryChoices =
    kind === 'payments' && isSalary(p) && p.interval === 'Einmalig' && !p.original && !p.additionalSalary
      ? plan.payments.filter(
          (x) => isSalary(x) && x.interval !== 'Einmalig' && dueDate(x, p.date.slice(0, 7)),
        )
      : []
  function allocations(list: Payment['shares'], setList: (list: Payment['shares']) => void, title: string) {
    return (
      <div className="wide fields extra">
        <div className="wide sectionHead">
          <h3>{title}</h3>
          <button
            type="button"
            onClick={() =>
              setList([...list, { account: '', percent: 100 - list.reduce((v, s) => v + s.percent, 0) }])
            }
          >
            <Plus />
            Konto hinzufügen
          </button>
        </div>
        {list.map((part, i) => (
          <div className="wide fields" key={i}>
            <label>
              Zielkonto
              <select
                required
                value={part.account}
                onChange={(e) =>
                  setList(list.map((s, k) => (i === k ? { ...s, account: e.target.value } : s)))
                }
              >
                <option value="">Wählen</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Anteil (%)
              <input
                type="number"
                step=".01"
                min=".01"
                max="100"
                required
                value={part.percent}
                onChange={(e) =>
                  setList(list.map((s, k) => (i === k ? { ...s, percent: +e.target.value } : s)))
                }
              />
            </label>
            <button type="button" onClick={() => setList(list.filter((_, k) => k !== i))}>
              Entfernen
            </button>
          </div>
        ))}
      </div>
    )
  }
  function link(
    key: 'account' | 'destination' | 'pot' | 'sourceAccount',
    label: string,
    options: { id: string; name: string }[],
    required = false,
  ) {
    const value = key === 'sourceAccount' ? s.sourceAccount : p[key]
    return (
      <label>
        {label}
        <select
          required={required}
          value={value}
          onChange={(e) =>
            set({
              ...draft,
              [key]: e.target.value,
              ...(kind === 'pots' && key === 'account' && s.emergency
                ? { additionalAccounts: (s.additionalAccounts ?? []).filter((id) => id !== e.target.value) }
                : {}),
              ...(kind === 'payments' && key === 'pot' && p.type === 'Rücklage'
                ? { destination: plan.pots.find((x) => x.id === e.target.value)?.account || '' }
                : {}),
              ...(kind === 'payments' && key === 'pot' && p.type === 'Entnahme'
                ? { account: plan.pots.find((x) => x.id === e.target.value)?.account || '' }
                : {}),
              ...(kind === 'goals' && key === 'pot'
                ? { account: '' }
                : kind === 'goals' && key === 'account'
                  ? { pot: '' }
                  : {}),
            })
          }
        >
          <option value="">{required ? 'Bitte wählen' : 'Ohne Zuordnung'}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
    )
  }
  let preview: ReactNode
  if (kind === 'loans' && loan.safeParse(l).success) {
    try {
      const result = schedule(l)
      preview = (
        <p>
          Monatsrate <Money value={result.monthly} /> · Kreditkosten <Money value={result.cost} />
        </p>
      )
    } catch {}
  }
  if (kind === 'cars' && car.safeParse(c).success)
    preview = (
      <p>
        Gesamtkosten für {c.years} Jahre <Money value={carCosts(c, c.years, planningDay(data)).total} />
      </p>
    )
  return (
    <Modal title={labels[kind] + (exists ? ' bearbeiten' : ' anlegen')} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          commit()
        }}
      >
        {scenario && (
          <p className="notice">Szenario · {data.scenarios.find((s) => s.id === scenario)?.name}</p>
        )}
        {occurrence && (
          <label className="check">
            <input
              type="checkbox"
              checked={single}
              onChange={(e) => {
                onlyThis(e.target.checked)
                inputs({})
                set(e.target.checked ? singleEntry(occurrence) : item)
              }}
            />
            Nur diesen Termin bearbeiten
          </label>
        )}
        <div className="fields">
          {field(
            'name',
            kind === 'jobs' ? 'Auftrag oder Beschreibung' : kind === 'cars' ? 'Fahrzeugname' : 'Bezeichnung',
            'text',
          )}
          {kind === 'payments' && (
            <>
              {p.type === 'Abgleich' ? (
                <p className="wide">
                  Korrektur am {p.date} · <Money value={p.correction!.before} /> →{' '}
                  <Money value={p.correction!.after} />
                </p>
              ) : (
                <>
                  {field('type', 'Art', [
                    'Ausgabe',
                    'Einnahme',
                    'Rücklage',
                    'Umbuchung',
                    'Entnahme',
                    'Wertpapierkauf',
                  ])}
                  {!p.variableCategory &&
                    field('category', 'Kategorie', [
                      ...new Set([...categories, ...data.categories, p.category]),
                    ])}
                  {p.type === 'Ausgabe' && (
                    <label>
                      Freizeit & Konsum
                      <select
                        value={p.variableCategory ?? ''}
                        onChange={(e) =>
                          set({
                            ...p,
                            variableCategory: e.target.value || undefined,
                            fixed: e.target.value ? false : p.fixed,
                          })
                        }
                      >
                        <option value="">Ohne Zuordnung</option>
                        {plan.spending.categories
                          .filter((c) => !c.archived || c.id === p.variableCategory)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.archived && ' · Archiv'}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {p.variableTransfer && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked
                        onChange={() => set({ ...p, variableTransfer: undefined })}
                      />
                      Aus Restbudget übertragen
                    </label>
                  )}
                  {field('amount', 'Betrag (€)')}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={monthlyDate}
                      onChange={(e) => {
                        useMonth(e.target.checked)
                        if (e.target.checked) set({ ...p, date: p.date.slice(0, 7) + '-01' })
                      }}
                    />
                    Monat statt Tag wählen
                  </label>
                  {monthlyDate ? (
                    <label>
                      Erster Monat
                      <input
                        type="month"
                        value={p.date.slice(0, 7)}
                        required
                        onChange={(e) => set({ ...p, date: e.target.value + '-01', booked: false })}
                      />
                    </label>
                  ) : (
                    field('date', 'Erste Fälligkeit', 'date')
                  )}
                  {!single && !p.original && field('interval', 'Wiederholung', [...intervals, 'Individuell'])}
                  {p.interval === 'Individuell' && field('intervalMonths', 'Intervall (Monate)', 'integer')}
                  {p.interval !== 'Einmalig' && field('end', 'Ende (optional)', 'optional')}
                  {p.skipped.length > 0 && <p>Ausgenommene Termine · {p.skipped.join(', ')}</p>}
                  {field('status', 'Status', ['Bestätigt', 'Erwartet', 'Geschätzt', 'Hypothetisch'])}
                  {isSalary(p) && p.interval === 'Einmalig' && !p.original && (
                    <>
                      {field('additionalSalary', 'Zusätzliches Gehalt neben der Monatsserie', 'checkbox')}
                      {salarySeries(plan.payments, p).length === 1 && (
                        <p className="wide">
                          Diese Zahlung ersetzt das gleichnamige Gehalt auf diesem Konto für diesen Monat.
                        </p>
                      )}
                      {salaryChoices.length > 0 && (
                        <label className="wide">
                          Gehaltsserie ersetzen
                          <select
                            value=""
                            onChange={(e) => {
                              const series = plan.payments.find((x) => x.id === e.target.value)
                              if (series)
                                set({
                                  ...p,
                                  original: series.id,
                                  originalDate: dueDate(series, p.date.slice(0, 7)),
                                })
                            }}
                          >
                            <option value="">Automatisch nach Name und Konto</option>
                            {salaryChoices.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name} · {accounts.find((a) => a.id === x.account)?.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </>
                  )}
                  {p.original && !single && (
                    <p className="wide">
                      Ersetzt einen Termin der Serie {plan.payments.find((x) => x.id === p.original)?.name}
                    </p>
                  )}
                  {p.type === 'Ausgabe' && p.interval === 'Einmalig' && (
                    <FundingEditor payment={p} plan={plan} change={set} />
                  )}
                  {(!p.funding.length || allocation({ ...p, amount: share(p) }).budget > 0) &&
                    link(
                      'account',
                      p.funding.length
                        ? 'Konto für Monatsbudget'
                        : ['Umbuchung', 'Rücklage', 'Entnahme'].includes(p.type)
                          ? 'Von Konto'
                          : 'Konto',
                      accounts,
                      Boolean(p.variableCategory) ||
                        p.funding.length > 0 ||
                        ['Umbuchung', 'Wertpapierkauf', 'Rücklage', 'Entnahme'].includes(p.type),
                    )}
                  {(['Rücklage', 'Entnahme'].includes(p.type) ||
                    (p.type === 'Ausgabe' && (p.interval !== 'Einmalig' || p.pot))) &&
                    link('pot', 'Spartopf', plan.pots)}
                  {['Rücklage', 'Entnahme'].includes(p.type) &&
                    link(
                      'destination',
                      'Zielkonto',
                      accounts.filter((a) => p.pot || a.id !== p.account),
                      !p.pot || p.type === 'Entnahme',
                    )}
                  {p.type === 'Umbuchung' &&
                    link(
                      'destination',
                      'Auf Konto',
                      accounts.filter((x) => x.id !== p.account),
                      true,
                    )}
                  {p.type === 'Wertpapierkauf' && (
                    <>
                      {link(
                        'destination',
                        'Depot',
                        plan.assets.filter((a) => ['Wertpapierdepot', 'Aktien'].includes(a.type)),
                        true,
                      )}
                      {field('fee', 'Kaufgebühr (€)')}
                    </>
                  )}
                  {p.type === 'Einnahme' && (
                    <>
                      {allocations(
                        p.shares,
                        (shares) => set({ ...p, shares }),
                        'Auf mehrere Konten verteilen',
                      )}
                      {field('allocation', 'Anteil zuweisen', [
                        'Keine',
                        'Konto',
                        'Spartopf',
                        'Sondertilgung',
                      ])}
                      {p.allocation !== 'Keine' && (
                        <>
                          {link(
                            'destination',
                            'Ziel',
                            p.allocation === 'Spartopf'
                              ? plan.pots
                              : p.allocation === 'Sondertilgung'
                                ? plan.loans
                                : accounts.filter((x) => x.id !== p.account),
                            true,
                          )}
                          {field('percent', 'Anteil (%)')}
                        </>
                      )}
                    </>
                  )}
                  {p.status === 'Bestätigt' &&
                    p.date <= today() &&
                    p.interval === 'Einmalig' &&
                    field('booked', 'Als erfolgt verbuchen', 'checkbox')}
                  {p.interval !== 'Einmalig' && (
                    <p className="wide">Einzelne Fälligkeiten im Finanzkalender als erfolgt verbuchen.</p>
                  )}
                  {p.type === 'Ausgabe' && (
                    <>
                      {p.interval !== 'Einmalig' && (
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={!!p.contract}
                            onChange={(e) =>
                              set({
                                ...p,
                                contract: e.target.checked
                                  ? { start: p.date, notice: 30, renew: false, notes: '', extension: 12 }
                                  : undefined,
                              })
                            }
                          />
                          Als Vertrag führen
                        </label>
                      )}
                      {p.contract && (
                        <div className="wide fields extra">
                          <label>
                            Vertragsbeginn
                            <input
                              type="date"
                              required
                              value={p.contract.start}
                              onChange={(e) =>
                                set({ ...p, contract: { ...p.contract!, start: e.target.value } })
                              }
                            />
                          </label>
                          <label>
                            Kündigungsfrist (Tage)
                            <input
                              type="number"
                              min="0"
                              max="3650"
                              required
                              value={p.contract.notice}
                              onChange={(e) =>
                                set({ ...p, contract: { ...p.contract!, notice: +e.target.value } })
                              }
                            />
                          </label>
                          <label className="check">
                            <input
                              type="checkbox"
                              checked={p.contract.renew}
                              onChange={(e) =>
                                set({ ...p, contract: { ...p.contract!, renew: e.target.checked } })
                              }
                            />
                            Automatische Verlängerung
                          </label>
                          {p.contract.renew && (
                            <label>
                              Verlängerung (Monate)
                              <input
                                type="number"
                                min="1"
                                max="120"
                                required
                                value={p.contract.extension}
                                onChange={(e) =>
                                  set({ ...p, contract: { ...p.contract!, extension: +e.target.value } })
                                }
                              />
                            </label>
                          )}
                          <label>
                            Notizen
                            <textarea
                              maxLength={2000}
                              value={p.contract.notes}
                              onChange={(e) =>
                                set({ ...p, contract: { ...p.contract!, notes: e.target.value } })
                              }
                            />
                          </label>
                        </div>
                      )}
                      {!p.variableCategory &&
                        (!p.funding.length || allocation({ ...p, amount: share(p) }).budget > 0) &&
                        field('fixed', 'Fixkosten', 'checkbox')}
                      {field('split', 'Kostenaufteilung', ['Allein', 'Prozent', 'Festbetrag'])}
                      {p.split !== 'Allein' &&
                        field('share', p.split === 'Prozent' ? 'Mein Anteil (%)' : 'Mein Anteil (€)')}
                    </>
                  )}
                </>
              )}
            </>
          )}
          {kind === 'assets' && (
            <>
              <label>
                Bank oder Anbieter
                <select
                  value={Object.hasOwn(bankColors, a.bank) ? a.bank : a.bank ? 'Individuell' : ''}
                  onChange={(e) =>
                    set({ ...a, bank: e.target.value, color: bankColors[e.target.value] ?? a.color })
                  }
                >
                  <option value="">Ohne Anbieter</option>
                  {Object.keys(bankColors).map((key) => (
                    <option key={key}>{key}</option>
                  ))}
                  <option>Individuell</option>
                </select>
              </label>
              {a.bank && !Object.hasOwn(bankColors, a.bank) && (
                <label>
                  Eigener Anbieter
                  <input
                    maxLength={100}
                    value={a.bank}
                    onChange={(e) => set({ ...a, bank: e.target.value })}
                  />
                </label>
              )}
              {field('type', 'Art', [
                'Guthaben',
                'Wertpapierdepot',
                'Aktien',
                'Anlage',
                'Fahrzeug',
                'Gegenstand',
              ])}
              {reclassifying && (
                <label className="wide">
                  Bankkonto für verknüpfte Buchungen und Spartöpfe
                  <select value={replacement} onChange={(e) => setReplacement(e.target.value)}>
                    <option value="">Keine Neuzuordnung</option>
                    {accounts
                      .filter((bank) => bank.id !== a.id)
                      .map((bank) => (
                        <option key={bank.id} value={bank.id}>
                          {bank.name}
                        </option>
                      ))}
                  </select>
                  <small>
                    Der Wert bleibt bei der Anlage. Wähle bei bestehenden Verknüpfungen das zugehörige
                    Bankkonto für die Zahlungen.
                  </small>
                </label>
              )}
              {a.type === 'Guthaben' && field('accountType', 'Kontotyp', accountTypes)}
              {a.type === 'Guthaben' && field('purpose', 'Verwendung', purposes)}
              {field('symbol', 'Symbol', symbols)}
              {field('amount', a.type === 'Guthaben' ? 'Anfangsbestand (€)' : 'Wert (€)')}
              {field('date', 'Stichtag', 'date')}
              <label>
                Farbe
                <input type="color" value={a.color} onChange={(e) => set({ ...a, color: e.target.value })} />
              </label>
              {a.type === 'Guthaben' && field('growth', 'Zinssatz pro Jahr (%)', 'rate')}
              {a.type !== 'Guthaben' && (
                <>
                  {field('growth', 'Wertentwicklung pro Jahr (%)', 'rate')}
                  {field(
                    'end',
                    a.booked ? 'Verkaufsdatum' : 'Erwartetes Verkaufsdatum (optional)',
                    'optional',
                  )}
                  {a.end && (
                    <>
                      {field('sale', 'Verkaufserlös brutto (€)')}
                      {field('saleTax', 'Steuern (€)', 'optional')}
                      {field('saleFee', 'Gebühren (€)', 'optional')}
                      {link(
                        'account',
                        'Erlös auf Konto',
                        accounts.filter((x) => x.id !== a.id && x.date <= a.end),
                        true,
                      )}
                      <p className="wide">
                        {a.booked ? 'Gebuchter' : 'Geschätzter'} Nettoerlös <Money value={netSale(a)} />
                      </p>
                      {a.end <= today() && field('booked', 'Verkauf erfolgt', 'checkbox')}
                    </>
                  )}
                </>
              )}
            </>
          )}
          {kind === 'retirement' && (
            <>
              {field('type', 'Vorsorgeart', retirementTypes)}
              {field('amount', 'Aktueller Vertragswert (€)')}
              {field('monthly', 'Monatlicher Eigenbeitrag (€)')}
              {field('employer', 'Arbeitgeberzuschuss (€)')}
              {field('date', 'Beitragsbeginn', 'date')}
              {field('end', 'Beitragsende (optional)', 'optional')}
              {field('pension', 'Monatliche Bruttorente (€)')}
              {field('payout', 'Einmalige Bruttoauszahlung (€)')}
              {field('growth', 'Wertentwicklung pro Jahr (%)', 'rate')}
              {field('tax', 'Steuer auf Auszahlungen (%)', 'rate')}
              {link('account', 'Konto für Beiträge und Leistungen', accounts)}
            </>
          )}
          {kind === 'pots' && (
            <>
              {!s.autoCover && field('amount', s.emergency ? 'Notgroschen (€)' : 'Aktueller Betrag (€)')}
              {field('target', 'Sparziel (€)')}
              {s.emergency &&
                field('autoCover', 'Guthaben automatisch bis zum Sparziel reservieren', 'checkbox')}
              {s.autoCover && (
                <p className="wide">
                  Die Reservierung folgt dem Kontostand. Nur ausdrücklich eingerichtete Sparraten lösen
                  Umbuchungen aus.
                </p>
              )}
              {field('automatic', 'Rate automatisch berechnen', 'checkbox')}
              {s.automatic && field('annual', 'Jährlich wiederholen', 'checkbox')}
              {field('start', 'Beginn (optional)', 'optional')}
              {s.automatic ? (
                <p>
                  Monatliche Rate <Money value={potRate(s, planningDay(data).slice(0, 7))} />
                </p>
              ) : (
                field('monthly', 'Monatliche Einzahlung (€)')
              )}
              {field('deadline', 'Zieldatum (optional)', 'optional')}
              {field('emergency', 'Notgroschen', 'checkbox')}
              {link(
                'sourceAccount',
                'Quellkonto',
                accounts,
                s.automatic || s.monthly > 0 || s.changes.some((change) => change.monthly > 0),
              )}
              {link(
                'account',
                'Zielkonto',
                accounts,
                s.emergency || s.automatic || s.monthly > 0 || s.changes.some((change) => change.monthly > 0),
              )}
              {s.emergency && (
                <fieldset className="wide reserveAccounts">
                  <legend>Konten für den Notgroschen</legend>
                  <small>
                    Das Zielkonto erhält die Sparrate. Weitere Konten decken den Rest in der gewählten
                    Reihenfolge.
                  </small>
                  {accounts.map((a) => (
                    <label className="check" key={a.id}>
                      <input
                        type="checkbox"
                        checked={s.account === a.id || !!s.additionalAccounts?.includes(a.id)}
                        disabled={s.account === a.id}
                        onChange={(e) => {
                          const others = s.additionalAccounts ?? []
                          if (!s.account) set({ ...s, account: a.id })
                          else
                            set({
                              ...s,
                              additionalAccounts: e.target.checked
                                ? [...others, a.id]
                                : others.filter((id) => id !== a.id),
                            })
                        }}
                      />
                      {a.name}
                      {s.account === a.id ? ' · Zielkonto' : ''}
                    </label>
                  ))}
                </fieldset>
              )}
            </>
          )}
          {kind === 'goals' && (
            <>
              {field('type', 'Zielart', milestones)}
              {link('account', 'Konto oder Depot', plan.assets)}
              {link('pot', 'Spartopf', plan.pots)}
              {!['Schuldenfrei', 'Studienende'].includes((draft as import('./model.ts').Goal).type) &&
                field('target', 'Zielbetrag (€)')}
              {field('deadline', 'Zieldatum (optional)', 'optional')}
            </>
          )}
          {kind === 'purchases' && (
            <>
              {field('category', 'Kategorie', ['Auto', 'Möbel', 'Elektronik', 'Reise', 'Sonstiges'])}
              {field('date', 'Kaufdatum', 'date')}
              {link('account', 'Konto', accounts)}
              {field('price', 'Kaufpreis (€)')}
              {field('capital', 'Eigenkapital (€)')}
              {field('balloon', 'Schlussrate (€)')}
              <div className="wide fields extra">
                <div className="sectionHead wide">
                  <h3>Eigenkapital aufteilen</h3>
                  <button
                    type="button"
                    onClick={() => set({ ...buy, sources: [...buy.sources, { account: '', amount: 0 }] })}
                  >
                    <Plus />
                    Quellkonto
                  </button>
                </div>
                {buy.sources.map((part, i) => (
                  <div key={i} className="wide fields">
                    <label>
                      Quellkonto
                      <select
                        required
                        value={part.account}
                        onChange={(e) =>
                          set({
                            ...buy,
                            sources: buy.sources.map((s, k) =>
                              i === k ? { ...s, account: e.target.value } : s,
                            ),
                          })
                        }
                      >
                        <option value="">Wählen</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Anteil (€)
                      <input
                        type={data.private ? 'password' : 'number'}
                        inputMode="decimal"
                        step=".01"
                        min=".01"
                        required
                        value={part.amount}
                        onChange={(e) =>
                          set({
                            ...buy,
                            sources: buy.sources.map((s, k) =>
                              i === k ? { ...s, amount: +e.target.value } : s,
                            ),
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => set({ ...buy, sources: buy.sources.filter((_, k) => k !== i) })}
                    >
                      Entfernen
                    </button>
                  </div>
                ))}
              </div>
              {field('sale', 'Verkaufserlös (€)')}
              {field('trade', 'Inzahlungnahme (€)')}
              {field('months', 'Kreditlaufzeit (Monate)', 'integer')}
              {field('monthly', 'Monatsrate (€) · 0 = automatisch')}
              {field('rate', 'Sollzins (%)', 'rate')}
              {field('extra', 'Sondertilgung (€)')}
              {field('extraAt', 'Im Ratenmonat', 'integer')}
              {field('reserve', 'Mindestnotgroschen (€)')}
              {field('free', 'Monatlich mindestens frei (€)')}
              {field('running', 'Laufende Kosten pro Monat (€)')}
            </>
          )}
          {((kind === 'pots' && !s.automatic) ||
            kind === 'retirement' ||
            (kind === 'payments' && p.interval !== 'Einmalig')) && (
            <>
              <div className="sectionHead wide">
                <h3>
                  {kind === 'pots'
                    ? 'Sparrate ändern'
                    : kind === 'payments'
                      ? 'Betrag ändern'
                      : 'Eigenbeitrag ändern'}
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    set({
                      ...s,
                      changes: [
                        ...s.changes,
                        {
                          date: shift(planningDay(data), s.changes.length + 1),
                          monthly: kind === 'payments' ? p.amount : s.monthly,
                        },
                      ],
                    })
                  }
                >
                  <Plus />
                  Hinzufügen
                </button>
              </div>
              {s.changes.map((change, i) => {
                const changeRate = (part: Partial<typeof change>) =>
                  set({ ...s, changes: s.changes.map((v, k) => (k === i ? { ...v, ...part } : v)) })
                return (
                  <div key={i} className="wide fields extra">
                    <label>
                      Ab Monat
                      <input
                        type="month"
                        required
                        value={change.date.slice(0, 7)}
                        onChange={(e) => changeRate({ date: e.target.value + '-01' })}
                      />
                    </label>
                    <label>
                      {kind === 'payments' ? 'Neuer Betrag (€)' : 'Neue Rate (€)'}
                      <input
                        type={data.private ? 'password' : 'number'}
                        inputMode="decimal"
                        min="0"
                        step=".01"
                        required
                        value={change.monthly}
                        onChange={(e) => changeRate({ monthly: +e.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => set({ ...s, changes: s.changes.filter((_, k) => k !== i) })}
                    >
                      <X />
                      Entfernen
                    </button>
                  </div>
                )
              })}
            </>
          )}
          {kind === 'jobs' && (
            <>
              {field('type', 'Art', ['Einnahme', 'Betriebsausgabe'])}
              {field('amount', 'Betrag (€)')}
              {field('date', j.open ? 'Voraussichtliche Zahlung' : 'Zahlungstag', 'date')}
              {j.date <= today() ? (
                field('open', 'Zahlung ausstehend', 'checkbox')
              ) : (
                <p>Geplant · Zahlung ausstehend</p>
              )}
              {link('account', 'Konto', accounts)}
            </>
          )}
          {kind === 'loans' && (
            <>
              {field('type', 'Kreditart', [
                'Ratenkredit',
                'Autofinanzierung',
                'Schlussratenkredit',
                'Bauspardarlehen',
                'Bestehender Kredit',
              ])}
              {field('amount', l.type === 'Bestehender Kredit' ? 'Restschuld (€)' : 'Kreditbetrag (€)')}
              {l.type !== 'Bestehender Kredit' && field('down', 'Anzahlung (€)')}
              {field('interest', 'Zinsart', ['Sollzins', 'Effektivzins'])}
              {field('rate', 'Jahreszins (%)', 'rate')}
              {field('months', 'Laufzeit (Monate)', 'integer')}
              {field('date', 'Erste Rate', 'date')}
              {field('monthly', 'Monatsrate (€) · 0 = automatisch')}
              {field('balloon', 'Schlussrate (€)')}
              {field('fee', 'Gebühren (€)')}
              {field('annualLimit', 'Sondertilgung pro Jahr (€) · 0 = unbegrenzt')}
              {field('redemptionFee', 'Ablösegebühr (€)')}
              {allocations(
                l.redirect,
                (redirect) => set({ ...l, redirect }),
                'Rate nach Kreditende umleiten',
              )}
              {field('start', 'Kreditbeginn (optional)', 'optional')}
              {link('account', 'Konto für Kreditraten', accounts)}
              {l.payout &&
                (l.start || shift(l.date, -1)) <= today() &&
                field('booked', 'Auszahlung erfolgt', 'checkbox')}
              {l.type !== 'Bestehender Kredit' &&
                field('payout', 'Auszahlung ins Guthaben buchen', 'checkbox')}
              {field('mode', 'Bei Sondertilgung', ['Laufzeit verkürzen', 'Rate reduzieren'])}
            </>
          )}
          {kind === 'cars' && (
            <>
              {link('account', 'Konto für Kauf und Unterhalt', accounts)}
              {field('keep', 'Bisheriges Fahrzeug behalten', 'checkbox')}
              {field('price', c.keep ? 'Aktueller Fahrzeugwert (€)' : 'Kaufpreis (€)')}
              {field('list', 'Listenpreis (€)')}
              {!c.keep && (
                <>
                  {field('trade', 'Inzahlungnahme (€)')}
                  {field('existingDebt', 'Abzulösende Restschuld (€)')}
                  {field('capital', 'Eigenkapital (€)')}
                  {field('rate', 'Sollzins (%)', 'rate')}
                  {field('months', 'Kreditlaufzeit (Monate)', 'integer')}
                  {field('balloon', 'Schlussrate (€)')}
                  {field('fee', 'Gebühren (€)')}
                </>
              )}
              {field('years', 'Haltedauer (1–10 Jahre)', 'integer')}
              {field('method', 'Wertentwicklung', ['Restwert', 'Wertverlust pro Jahr'])}
              {c.method === 'Restwert'
                ? field('residual', 'Restwert am Ende (€)')
                : field('loss', 'Wertverlust pro Jahr (%)', 'rate')}
              <h3 className="wide">Unterhalt</h3>
              {field('fuel', 'Strom / Kraftstoff monatlich (€)')}
              {field('insurance', 'Versicherung jährlich (€)')}
              {field('service', 'Service jährlich (€)')}
              {field('tuv', 'TÜV jährlich (€)')}
              {field('warranty', 'Garantie jährlich (€)')}
              {field('tires', 'Reifen jährlich (€)')}
              {field('wear', 'Verschleiß jährlich (€)')}
              <div className="wide sectionHead">
                <h3>Einmalige Fahrzeugkosten</h3>
                <button
                  type="button"
                  onClick={() =>
                    set({ ...c, costs: [...c.costs, { name: '', amount: 0, date: planningDay(data) }] })
                  }
                >
                  <Plus />
                  Hinzufügen
                </button>
              </div>
              {c.costs.map((cost, i) => {
                const change = (part: Partial<typeof cost>) =>
                  set({ ...c, costs: c.costs.map((v, k) => (i === k ? { ...v, ...part } : v)) })
                return (
                  <div key={i} className="wide fields extra">
                    <label>
                      Beschreibung
                      <input required value={cost.name} onChange={(e) => change({ name: e.target.value })} />
                    </label>
                    <label>
                      Fälligkeit
                      <input
                        type="date"
                        min={data.startDate}
                        required
                        value={cost.date}
                        onChange={(e) => change({ date: e.target.value })}
                      />
                    </label>
                    <label>
                      Betrag (€)
                      <input
                        type={data.private ? 'password' : 'number'}
                        inputMode="decimal"
                        min=".01"
                        step=".01"
                        required
                        value={cost.amount}
                        onChange={(e) => change({ amount: +e.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => set({ ...c, costs: c.costs.filter((_, k) => k !== i) })}
                    >
                      Entfernen
                    </button>
                  </div>
                )
              })}
            </>
          )}
        </div>
        {kind === 'assets' && a.type === 'Guthaben' && (
          <p>
            Anfangsbestand vor den Buchungen am Stichtag. Zinsen fließen als Schätzung in die Prognose ein.
          </p>
        )}
        {kind === 'payments' && (
          <p>
            Mein Anteil <Money value={share(p)} /> ·{' '}
            {p.type === 'Umbuchung'
              ? 'Interner Transfer ohne Budgetwirkung'
              : p.type === 'Rücklage'
                ? 'Zusätzlich zu Spartöpfen zurückgelegtes Geld'
                : 'Erst verbuchte Zahlungen verändern den Kontostand.'}
          </p>
        )}
        {(kind === 'loans' || (kind === 'cars' && !c.keep)) && (
          <>
            <div className="sectionHead">
              <h3>Sondertilgungen</h3>
              <button
                type="button"
                onClick={() =>
                  set({
                    ...l,
                    extras: [...l.extras, { amount: 0, at: 1, interval: 'Einmalig', full: false }],
                  })
                }
              >
                <Plus />
                Hinzufügen
              </button>
            </div>
            {l.extras.map((x, i) => {
              const change = (part: Partial<typeof x>) =>
                set({ ...l, extras: l.extras.map((v, k) => (k === i ? { ...v, ...part } : v)) })
              return (
                <div key={i} className="fields extra">
                  <label>
                    Ratenmonat
                    <input
                      type="number"
                      min="1"
                      max={l.months}
                      value={x.at}
                      onChange={(e) => change({ at: +e.target.value })}
                    />
                  </label>
                  {!x.full && (
                    <>
                      <label>
                        Betrag (€)
                        <input
                          type={data.private ? 'password' : 'number'}
                          inputMode="decimal"
                          min="0.01"
                          step=".01"
                          required
                          value={x.amount}
                          onChange={(e) => change({ amount: +e.target.value })}
                        />
                      </label>
                      <label>
                        Wiederholung
                        <select
                          value={x.interval}
                          onChange={(e) => change({ interval: e.target.value as typeof x.interval })}
                        >
                          {intervals.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={x.full}
                      onChange={(e) => change({ full: e.target.checked, interval: 'Einmalig' })}
                    />
                    Vollständig ablösen
                  </label>
                  <button
                    type="button"
                    onClick={() => set({ ...l, extras: l.extras.filter((_, k) => k !== i) })}
                  >
                    <X />
                    Entfernen
                  </button>
                </div>
              )
            })}
            <p>
              Ohne Startdatum gilt die Schuld sofort. Bei gewählter Auszahlung gilt stattdessen der Vormonat
              der ersten Rate. Die manuelle Rate bestimmt den tatsächlichen Restbetrag im letzten Monat.
              Gebühren fallen mit der ersten Rate an.
            </p>
          </>
        )}
        {preview}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {exists && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (confirm('Diesen Eintrag löschen?')) commit(true)
              }}
            >
              <Trash2 />
              Löschen
            </button>
          )}
          <button type="submit" className="primary">
            Speichern
          </button>
        </div>
      </form>
    </Modal>
  )
}
