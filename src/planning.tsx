import { group, line, type Detail } from './metric.ts'
import { EmergencyToggle } from './insights.tsx'
import {
  balanceDetail,
  forecastDetail,
  accountDetail,
  potDetail,
  potBalance,
  savingsForecast,
} from './details.ts'
import { Metrics, MetricCell } from './metricDialog.tsx'
import { planningDay, index } from './model.ts'
import { useState } from 'react'
import { Copy, Plus, Trash2 } from 'lucide-react'
import {
  type Plan,
  type Scenario,
  id,
  month,
  today,
  newPayment,
  newLoan,
  newAsset,
  newPot,
  newJob,
  newRetirement,
} from './model.ts'
import { monthsToAge } from './retirement.ts'
import { Profile } from './pension.tsx'
import { planForecast, contribution, outlookPlan } from './finance.ts'
import { useAccountDetails, ForecastWarnings, ReserveOverview } from './accounts.tsx'
import { Add, Chart, Section, Row, Select, Empty, dateLabel, Modal, useApp, more, titles } from './ui.tsx'

import { SpendingSettings } from './variable.tsx'
const fields = {
  savings: 'Ersparnisse',
  saving: 'Sparrate',
  available: 'Verfügbares Guthaben',
  pensionCapital: 'Vorsorgevermögen',
  pension: 'Monatsrente netto',
  realNet: 'Netto in heutiger Kaufkraft',
  cash: 'Guthaben',
  debt: 'Schulden',
  reserve: 'Rücklagen',
  net: 'Nettovermögen',
  gross: 'Gesamtvermögen',
  assets: 'Anlagen',
  emergency: 'Notgroschen',
  cost: 'Kreditkosten bisher',
  free: 'Frei im Monat',
  burden: 'Belastung im Monat',
  leisure: 'Freizeit & Konsum',
}
type Key = keyof typeof fields
function Duration({
  value,
  set,
  plan,
  current = false,
}: {
  value: number
  set: (n: number) => void
  plan: Plan
  current?: boolean
}) {
  const { data } = useApp()
  const offset = index(planningDay(current ? { ...data, asOf: '' } : data)) - index(today())
  return (
    <label className="duration">
      Monate · 1 bis 1440
      <input
        type="number"
        min="1"
        max="1440"
        value={value || ''}
        onChange={(e) => set(Math.min(1440, Math.max(0, Math.floor(+e.target.value))))}
      />
      <button onClick={() => set(Math.max(1, monthsToAge(plan) - offset))}>Bis Rentenbeginn</button>
      <button onClick={() => set(Math.max(1, monthsToAge(plan, plan.profile.horizon) - offset))}>
        Bis Alter {plan.profile.horizon}
      </button>
    </label>
  )
}
export function Forecast() {
  const { data, update } = useApp()
  const [n, set] = useState(24)
  const rows = planForecast({ ...data, asOf: '' }, n || 1)
  const last = rows.at(-1)!
  const details = useAccountDetails(month(last.date))
  const projectedPlan = outlookPlan(data.plan, data.outlook)
  return (
    <>
      <div className="tools">
        <Duration value={n} set={set} plan={data.plan} current />
        <label>
          Prognoseumfang
          <select
            value={data.outlook}
            onChange={(e) => update({ ...data, outlook: e.target.value as typeof data.outlook })}
          >
            <option>Bestätigt</option>
            <option value="Erwartet">Mit erwarteten Beträgen</option>
            <option value="Alle">Mit hypothetischen Beträgen</option>
          </select>
        </label>
        <small>Bis {dateLabel(last.date)}</small>
      </div>
      <p>
        Die Schätzung beginnt im aktuellen Monat oder am späteren Planungsbeginn. Rücklagen sind Teil des
        Guthabens.
      </p>
      <ForecastWarnings rows={rows} />
      <ReserveOverview snap={last} date={last.date} estimated={last.estimated} />
      {details.dialog}
      <Metrics
        items={[
          ['Gesamtvermögen', last.gross, balanceDetail(projectedPlan, last, last.date, 'gross')],
          ['Nettovermögen', last.net, balanceDetail(projectedPlan, last, last.date, 'net')],
          ['Guthaben', last.cash, () => details.show(null)],
          ['Verfügbar', last.available, balanceDetail(projectedPlan, last, last.date, 'available')],
          [
            'Vorsorgevermögen',
            last.pensionCapital,
            balanceDetail(projectedPlan, last, last.date, 'pensionCapital'),
          ],
          ['Schulden', -last.debt, balanceDetail(projectedPlan, last, last.date, 'debt', -1)],
          ['Ersparnisse', last.savings, { build: () => savingsForecast(projectedPlan, rows) }],
          ['Notgroschen', last.emergency, balanceDetail(projectedPlan, last, last.date, 'emergency')],
          ['Freie Rücklagen', last.freeSavings, balanceDetail(projectedPlan, last, last.date, 'freeSavings')],
          ['Rücklagen', last.reserve, balanceDetail(projectedPlan, last, last.date, 'reserve')],
        ]}
      />
      <Section title="Kontostände" tools={<small>{dateLabel(last.date)}</small>}>
        {data.plan.assets
          .filter((a) => last.balances.has(a.id))
          .map((a) => (
            <Row
              key={a.id}
              title={a.name}
              detail={a.bank || a.accountType}
              amount={last.balances.get(a.id)}
              click={() => details.show(a)}
            />
          ))}
      </Section>
      <Section title="Vermögensentwicklung" tools={<EmergencyToggle />}>
        <Chart
          estimated={rows.map((r) => r.estimated)}
          dates={rows.map((r) => r.date)}
          series={(
            [
              'gross',
              'net',
              'cash',
              'debt',
              'savings',
              'pensionCapital',
              ...(data.showEmergency ? (['emergency'] as const) : []),
            ] as const
          ).map((k) => ({ name: fields[k], values: rows.map((r) => r[k]) }))}
        />
      </Section>
      <Section title="Monatswerte">
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Monat</th>
                {(Object.keys(fields) as Key[]).map((k) => (
                  <th key={k}>{fields[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.date}>
                  <td>{dateLabel(r.date, { month: 'short', year: 'numeric' })}</td>
                  {(Object.keys(fields) as Key[]).map((k) => (
                    <td key={k}>
                      <MetricCell
                        item={[fields[k], r[k], { build: () => forecastDetail(projectedPlan, r, k) }]}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  )
}
const kinds = ['payments', 'assets', 'loans', 'pots', 'jobs', 'retirement'] as const
const create = {
  payments: newPayment,
  assets: newAsset,
  loans: newLoan,
  pots: newPot,
  jobs: newJob,
  retirement: newRetirement,
}
function Details({ scenario: s }: { scenario: Scenario }) {
  const { edit, update, data } = useApp()
  const [kind, set] = useState<(typeof kinds)[number]>('payments')
  const entries = s[kind]
  return (
    <Section title={s.name} tools={<Add kind={kind} scenario={s.id} item={create[kind]()} />}>
      <div className="tools">
        <Select
          label="Bereich"
          options={kinds.map((k) => titles[k])}
          value={titles[kind]}
          set={(v) => set(kinds.find((k) => titles[k] === v)!)}
        />
        {kind === 'jobs' && (
          <label>
            Steuerrücklage (%)
            <input
              type="number"
              min={0}
              max={100}
              value={s.tax}
              onChange={(e) =>
                update({
                  ...data,
                  scenarios: data.scenarios.map((p) =>
                    p.id === s.id ? { ...p, tax: Math.max(0, Math.min(100, +e.target.value)) } : p,
                  ),
                })
              }
            />
          </label>
        )}
      </div>
      <p>
        Für eine Gehaltsänderung kannst du ab einem bestimmten Monat einen neuen Betrag eintragen. Verkäufe
        planst du im Bereich Vermögen.
      </p>
      {kind === 'retirement' && (
        <Profile
          key={s.id}
          plan={s}
          save={(profile) =>
            update({ ...data, scenarios: data.scenarios.map((p) => (p.id === s.id ? { ...p, profile } : p)) })
          }
        />
      )}
      {entries.map((item) => (
        <Row
          key={item.id}
          title={item.name}
          detail={
            'date' in item
              ? dateLabel(item.date) + ('end' in item && item.end ? ' bis ' + dateLabel(item.end) : '')
              : 'Monatliche Einzahlung'
          }
          amount={'target' in item ? contribution(item, month(planningDay(data))) : item.amount}
          click={() => edit({ kind, item, scenario: s.id })}
        >
          {more}
        </Row>
      ))}
      {!entries.length && <Empty text="Hier sind noch keine Einträge vorhanden." />}
    </Section>
  )
}
export function Scenarios() {
  const { data, update, active, selectScenario } = useApp()
  const [n, set] = useState(24)
  const [account, setAccount] = useState('')
  const [k, metric] = useState<Key>('net')
  const [difference, showDifference] = useState(false)
  const [hidden, hide] = useState<string[]>([])
  const [dialog, open] = useState<{ name: string; plan: Plan; id?: string }>()
  const current = data.scenarios.find((s) => s.id === active) || data.scenarios[0]
  const all = [{ ...data.plan, name: 'Aktueller Plan', id: '' }, ...data.scenarios]
  const visible = all.filter((p) => !hidden.includes(p.id))
  const assets = [...new Map(visible.flatMap((p) => p.assets.map((a) => [a.id, a] as const))).values()]
  const pots = [...new Map(visible.flatMap((p) => p.pots.map((a) => [a.id, a] as const))).values()]
  const result = visible.map((p) => planForecast(data, n || 1, p))
  const last = result.map((rows) => rows.at(-1)!)
  const baseline = last[0]
  const delta = (i: number, value: number) => (difference && i > 0 ? value : 0)
  function comparison(i: number, previous: number, detail: Detail) {
    return {
      ...detail,
      scenario: visible[i].id || undefined,
      groups:
        difference && i > 0
          ? [...detail.groups, group('Vergleich mit ' + visible[0].name, [line('Basiswert', -previous)])]
          : detail.groups,
      subtitle: visible[i].name + ' · ' + last[i].date,
    }
  }
  const compare = (id: string) => hide(hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id])
  return (
    <>
      <div className="tools">
        <button className="primary" onClick={() => open({ name: '', plan: data.plan })}>
          <Plus />
          Neues Szenario
        </button>
        <Duration value={n} set={set} plan={current ?? data.plan} />
      </div>
      <p>
        Jedes Szenario erhält eine eigene Kopie der Finanzdaten. Änderungen gelten nur für diese Variante. Der
        aktuelle Plan zeigt deine laufenden Daten.
      </p>
      <Section
        title="Vergleich"
        tools={
          <Select
            label="Kennzahl"
            value={fields[k]}
            options={Object.values(fields)}
            set={(v) => metric((Object.keys(fields) as Key[]).find((key) => fields[key] === v)!)}
          />
        }
      >
        <div className="tools">
          {all.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={!hidden.includes(p.id)}
                disabled={visible.length === 1 && !hidden.includes(p.id)}
                onChange={() => compare(p.id)}
              />
              {p.name}
            </label>
          ))}
        </div>
        <label>
          Kontovergleich
          <select value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">Gesamtansicht</option>
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <Chart
          estimated={result[0].map(() => true)}
          dates={result[0].map((r) => r.date)}
          series={visible.map((p, i) => ({
            name: p.name,
            values: result[i].map((r) =>
              account ? (r.balances.get(account) ?? r.assetBalances.get(account) ?? 0) : r[k],
            ),
          }))}
        />
        {last.length > 1 && (
          <label className="check">
            <input type="checkbox" checked={difference} onChange={(e) => showDifference(e.target.checked)} />
            Abweichungen zu {visible[0].name} in der Tabelle anzeigen
          </label>
        )}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Zum {dateLabel(last[0].date)}</th>
                {visible.map((s, i) => (
                  <th key={s.id}>
                    {difference && i > 0 ? 'Δ ' : ''}
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(fields) as Key[]).map((key) => (
                <tr key={key}>
                  <th>{fields[key]}</th>
                  {last.map((r, i) => (
                    <td key={i}>
                      <MetricCell
                        item={[
                          fields[key],
                          r[key] - delta(i, baseline[key]),
                          {
                            build: () =>
                              comparison(
                                i,
                                baseline[key],
                                forecastDetail(outlookPlan(visible[i], data.outlook), r, key, visible[i].id),
                              ),
                          },
                        ]}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              {assets.map((a) => (
                <tr key={a.id}>
                  <th>{a.name}</th>
                  {last.map((r, i) => (
                    <td key={i}>
                      <MetricCell
                        item={[
                          a.name,
                          (r.balances.get(a.id) ?? r.assetBalances.get(a.id) ?? 0) -
                            delta(i, baseline.balances.get(a.id) ?? baseline.assetBalances.get(a.id) ?? 0),
                          {
                            build: () =>
                              comparison(
                                i,
                                baseline.balances.get(a.id) ?? baseline.assetBalances.get(a.id) ?? 0,
                                a.type === 'Guthaben'
                                  ? accountDetail(r, a.id)
                                  : {
                                      groups: [
                                        group(a.name, [
                                          line(a.name, r.assetBalances.get(a.id) ?? 0, {
                                            id: a.id,
                                            date: r.date,
                                            category: a.type,
                                          }),
                                        ]),
                                      ],
                                    },
                              ),
                          },
                        ]}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              {pots.map((p) => (
                <tr key={p.id}>
                  <th>Spartopf · {p.name}</th>
                  {last.map((r, i) => (
                    <td key={i}>
                      <MetricCell
                        item={[
                          p.name,
                          potBalance(r, p) - delta(i, potBalance(baseline, p)),
                          {
                            build: () =>
                              comparison(
                                i,
                                potBalance(baseline, p),
                                visible[i].pots.some((x) => x.id === p.id)
                                  ? potDetail(
                                      r,
                                      visible[i].pots.find((x) => x.id === p.id)!,
                                      r.date,
                                    )
                                  : { groups: [] },
                              ),
                          },
                        ]}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      {current && (
        <>
          <div className="tools">
            <label>
              Szenario bearbeiten
              <select value={current.id} onChange={(e) => selectScenario(e.target.value)}>
                {data.scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => {
                if (
                  [...data.cars, ...data.purchases].some(
                    (c) =>
                      c.account && !current.assets.some((a) => a.id === c.account && a.type === 'Guthaben'),
                  )
                ) {
                  alert(
                    'Ein Fahrzeug oder eine Anschaffung ist noch mit einem Konto verknüpft, das in diesem Szenario fehlt.',
                  )
                  return
                }
                if (confirm('Den aktuellen Finanzplan durch dieses Szenario ersetzen?')) {
                  const { name, id, ...plan } = structuredClone(current)
                  update({ ...data, plan })
                }
              }}
            >
              Szenario übernehmen
            </button>
            <button onClick={() => open({ name: current.name, plan: current, id: current.id })}>
              Umbenennen
            </button>
            <button onClick={() => open({ name: current.name + ' (Kopie)', plan: current })}>
              <Copy />
              Duplizieren
            </button>
            <button
              className="danger"
              onClick={() => {
                if (confirm('Szenario löschen?')) {
                  update({ ...data, scenarios: data.scenarios.filter((s) => s.id !== current.id) })
                  selectScenario('')
                }
              }}
            >
              <Trash2 />
              Löschen
            </button>
          </div>
          <Details scenario={current} />
          <SpendingSettings plan={current} period={month(planningDay(data))} scenario={current.id} />
        </>
      )}
      {dialog && (
        <Modal title={dialog.id ? 'Szenario umbenennen' : 'Szenario anlegen'} close={() => open(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const name = dialog.name.trim()
              if (!name) return
              const copy = { ...structuredClone(dialog.plan), name, id: dialog.id || id() }
              update({
                ...data,
                scenarios: dialog.id
                  ? data.scenarios.map((s) => (s.id === dialog.id ? copy : s))
                  : [...data.scenarios, copy],
              })
              selectScenario(copy.id)
              open(undefined)
            }}
          >
            <label>
              Name
              <input
                value={dialog.name}
                maxLength={100}
                required
                onChange={(e) => open({ ...dialog, name: e.target.value })}
              />
            </label>
            <button className="primary">Speichern</button>
          </form>
        </Modal>
      )}
    </>
  )
}
