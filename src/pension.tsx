import { planningDay, index } from './model.ts'
import { useState } from 'react'
import { type Plan, newRetirement, today, profile, month, shift } from './model.ts'
import { retirementDate, monthsToAge } from './retirement.ts'
import { forecast, ledger } from './finance.ts'
import { Section, Metrics, Chart, Row, Add, more, dateLabel, useApp } from './ui.tsx'

export function Profile({ plan, save }: { plan: Plan; save: (profile: Plan['profile']) => void }) {
  const [draft, set] = useState(plan.profile)
  const [error, warn] = useState('')
  const { data } = useApp()
  function number(key: 'age' | 'horizon' | 'inflation', label: string) {
    return (
      <label>
        {label}
        <input
          type="number"
          min={key === 'inflation' ? 0 : 1}
          max={key === 'horizon' ? 120 : 100}
          step={key === 'inflation' ? '.01' : 1}
          required
          value={draft[key]}
          onChange={(e) => set({ ...draft, [key]: +e.target.value })}
        />
      </label>
    )
  }
  return (
    <form
      className="tools"
      onSubmit={(e) => {
        e.preventDefault()
        const result = profile.safeParse(draft)
        if (!result.success || shift(draft.birth, draft.horizon * 12) < today()) {
          warn('Bitte prüfe Geburtsdatum, Rentenalter und Zielalter.')
          return
        }
        save(result.data)
        warn('')
      }}
    >
      <label>
        Geburtsmonat
        <input
          type="month"
          required
          max={month(today())}
          value={month(draft.birth)}
          onChange={(e) => set({ ...draft, birth: e.target.value + '-01' })}
        />
      </label>
      {number('age', 'Rentenalter')}
      {number('horizon', 'Planung bis Alter')}
      {number('inflation', 'Inflation pro Jahr (%)')}
      <label>
        Monatsbedarf heute (€)
        <input
          type={data.private ? 'password' : 'number'}
          inputMode="decimal"
          min="0"
          step=".01"
          value={draft.need}
          onChange={(e) => set({ ...draft, need: +e.target.value })}
        />
      </label>
      <button>Übernehmen</button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export function Pension() {
  const { data, edit, update } = useApp()
  const { plan } = data
  const snap = ledger(plan).snapshot(today())
  const offset = Math.max(0, index(planningDay(data)) - index(today()))
  const rows = forecast(plan, Math.max(offset + 1, monthsToAge(plan, plan.profile.horizon))).slice(offset)
  const retirement = rows[Math.max(0, monthsToAge(plan) - offset - 1)]
  const last = rows.at(-1)!
  const need = plan.profile.need * (1 + plan.profile.inflation / 100) ** ((monthsToAge(plan) - 1) / 12)
  return (
    <>
      <Section title="Rentenplanung">
        <Profile plan={plan} save={(profile) => update({ ...data, plan: { ...plan, profile } })} />
        <p>
          Die voreingestellten Altersangaben dienen als Beispiel. Die Prognose ist eine Schätzung.
          Rentenansprüche zählen erst bei Auszahlung als Einkommen. Die Steuer wird je Vertrag auf Bruttorente
          und Kapitalauszahlung angewendet.
        </p>
        <Metrics
          items={[
            ['Verfügbares Guthaben heute', snap.available],
            ['Gebundene Vorsorge heute', snap.pensionCapital],
            ['Geschätzte Monatsrente netto', retirement.pension],
          ]}
        />
      </Section>
      <Section title="Vorsorgeprodukte" tools={<Add kind="retirement" item={newRetirement()} />}>
        {plan.retirement.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            detail={p.type + ' · ' + (p.end ? 'Beiträge bis ' + dateLabel(p.end) : 'Bis Rentenbeginn')}
            amount={p.amount}
            click={() => edit({ kind: 'retirement', item: p })}
          >
            {more}
          </Row>
        ))}
        <p>
          Eigenbeiträge mindern das Guthaben. Arbeitgeberzuschüsse erhöhen den Vertragswert. Bei einer
          Kapitalauszahlung sinkt der Vertragswert um den Bruttobetrag, höchstens auf null.
        </p>
      </Section>
      <Section title="Geschätzte Entwicklung">
        <Metrics
          items={[
            ['Monatsbedarf bei Rentenbeginn', need],
            ['Monatliche Einnahmen', retirement.income - retirement.bonus],
            ['Versorgungslücke', Math.max(0, need - retirement.income + retirement.bonus)],
          ]}
        />
        <p>
          Der Bedarf berücksichtigt die Inflation. Die Einnahmen enthalten die Nettorente und laufende
          Einkünfte ohne Sonderzahlungen. Prüfe, wann ein Gehalt endet.
        </p>
        <p>
          Rentenbeginn {dateLabel(retirementDate(plan), { month: 'long', year: 'numeric' })} · Planung bis{' '}
          {dateLabel(last.date)}
        </p>
        <Metrics
          items={[
            ['Vorsorge nach Rentenbeginn', retirement.pensionCapital],
            ['Frei verfügbar bei Rentenbeginn', retirement.available],
            ['Nettovermögen zum Zielalter', last.net],
            ['In heutiger Kaufkraft', last.realNet],
          ]}
        />
        <Chart
          estimated={rows.map(() => true)}
          dates={rows.map((r) => r.date)}
          series={[
            { name: 'Verfügbares Guthaben', values: rows.map((r) => r.available) },
            { name: 'Gebundene Vorsorge', values: rows.map((r) => r.pensionCapital) },
            { name: 'Nettovermögen', values: rows.map((r) => r.net) },
            { name: 'Kaufkraft', values: rows.map((r) => r.realNet) },
          ]}
        />
      </Section>
    </>
  )
}
