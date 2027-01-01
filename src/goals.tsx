import { balanceDetail, budgetDetail } from './details.ts'
import { group, line } from './metric.ts'
import { Metrics } from './metricDialog.tsx'
import { planningDay } from './model.ts'
import { useMemo } from 'react'
import { newGoal, newPurchase, id, type Purchase } from './model.ts'
import { planForecast } from './finance.ts'
import { goalProgress, purchaseCheck } from './targets.ts'
import { Section, Add, Row, Money, dateLabel, useApp, Empty } from './ui.tsx'

export function Milestones({ compact = false }: { compact?: boolean }) {
  const { data, edit } = useApp()
  const plan = data.plan
  const rows = useMemo(
    () => (plan.goals.length ? planForecast(data, 120) : []),
    [plan, data.startDate, data.asOf, data.outlook],
  )
  return (
    <Section title="Meilensteine" tools={<Add kind="goals" item={newGoal()} />}>
      {plan.goals.slice(0, compact ? 3 : undefined).map((g) => {
        const result = goalProgress(plan, g, rows, data)
        return (
          <button className="goal" key={g.id} onClick={() => edit({ kind: 'goals', item: g })}>
            <span className="grow">
              <b>{g.name}</b>
              <small>
                {g.type} ·{' '}
                {plan.assets.find((a) => a.id === g.account)?.name ||
                  plan.pots.find((p) => p.id === g.pot)?.name}{' '}
                {g.type === 'Studienende' ? (
                  result.current + ' offene Verpflichtungen'
                ) : (
                  <Money value={result.current} />
                )}{' '}
                {!result.reverse && (
                  <>
                    {' '}
                    / <Money value={g.target} />
                  </>
                )}
              </small>
              <progress value={result.percent} max={100} aria-label={g.name} />
            </span>
            <b>{result.percent} %</b>
            <small className="wide">
              {result.reached === planningDay(data)
                ? 'Erreicht'
                : result.reached
                  ? 'Geschätzt ' + dateLabel(result.reached)
                  : 'Innerhalb von 10 Jahren nicht erreichbar'}
              {g.deadline && ' · Ziel ' + dateLabel(g.deadline)}
            </small>
            {!compact && !result.reverse && (
              <small className="wide">
                Fehlend <Money value={result.missing} /> · Zusätzlich pro Monat{' '}
                {result.months > 0 && result.months < 120 ? <Money value={result.rate} /> : '–'}{' '}
                {!g.deadline && 'für 12 Monate'}
              </small>
            )}
          </button>
        )
      })}
      {!plan.goals.length && (
        <Empty text="Lege ein Ziel für Ersparnisse, Vermögen oder Schuldenfreiheit an." />
      )}
      {!compact && (
        <p>
          Die Schätzung berücksichtigt geplante Sonderzahlungen. Der zusätzliche Monatsbetrag verteilt die
          verbleibende Lücke bis zum Zieltermin. Ohne Termin gilt ein Jahr.
        </p>
      )}
    </Section>
  )
}
function PurchaseDetails({ item: p }: { item: Purchase }) {
  const { data, update, selectScenario, go } = useApp()
  const result = useMemo(() => {
    try {
      return purchaseCheck(data.plan, p, data)
    } catch {
      return null
    }
  }, [data.plan, p, data.asOf, data.startDate, data.outlook])
  if (!result)
    return (
      <p role="alert">Die eingegebene Rate deckt die Kreditkosten nicht. Bitte passe die Finanzierung an.</p>
    )
  const { after, next, base, last, rate, possible, first, scenario, goalImpact, recovery } = result
  return (
    <>
      <p className="notice">
        {possible ? 'Bedingungen erfüllt' : 'Bedingungen nicht erfüllt'} · Frühester Termin laut Schätzung{' '}
        {first ? dateLabel(first) : 'innerhalb von 10 Jahren nicht erreicht'}
      </p>
      <p>
        Eigenkapital {p.capital <= base.available ? 'verfügbar' : 'fehlt'} · Mindestnotgroschen{' '}
        {base.emergency >= p.reserve ? 'erreicht' : 'unterschritten'} · Freies Budget im Folgemonat{' '}
        {next.free >= p.free ? 'ausreichend' : 'zu niedrig'}
      </p>
      <p>
        Notgroschen wieder erreicht · {recovery ? dateLabel(recovery) : 'Im Prognosezeitraum nicht erreicht'}
      </p>
      <Metrics
        items={[
          [
            'Ersparnisse nach Kauf',
            after.savings,
            { ...balanceDetail(scenario, after, after.date, 'savings'), readOnly: true },
          ],
          [
            'Notgroschen',
            after.emergency,
            { ...balanceDetail(scenario, after, after.date, 'emergency'), readOnly: true },
          ],
          [
            'Monatliche Belastung',
            rate + p.running,
            {
              groups: [
                group('Monatliche Kosten', [line('Kreditrate', rate), line('Laufende Kosten', p.running)]),
              ],
              action: { kind: 'purchases', item: p },
            },
          ],
          ['Frei im Folgemonat', next.free, { ...budgetDetail([next], 'free'), readOnly: true }],
          [
            'Nettovermögen nach Kauf',
            after.net,
            { ...balanceDetail(scenario, after, after.date, 'net'), readOnly: true },
          ],
          [
            'Änderung zum Basisplan',
            after.net - base.net,
            {
              groups: [group('Nettovermögen', [line('Nach Kauf', after.net), line('Basisplan', -base.net)])],
              action: { kind: 'purchases', item: p },
            },
          ],
          [
            'Guthaben nach 12 Monaten',
            last.cash,
            { ...balanceDetail(scenario, last, last.date, 'cash'), readOnly: true },
          ],
        ]}
      />
      {data.plan.assets
        .filter((a) => a.type === 'Guthaben')
        .map((a) => (
          <Row
            key={a.id}
            title={a.name}
            detail={'Nach Kauf · ' + (a.bank || a.accountType)}
            amount={after.balances.get(a.id) ?? 0}
          />
        ))}
      {goalImpact.map(({ g, before, after }) => (
        <p key={g.id}>
          {g.name} · {before ? dateLabel(before) : 'Offen'} → {after ? dateLabel(after) : 'Offen'}
        </p>
      ))}
      <button
        onClick={() => {
          update({ ...data, scenarios: [...data.scenarios, scenario] })
          selectScenario(scenario.id)
          go('Szenarien')
        }}
      >
        Als Szenario planen
      </button>
    </>
  )
}
export function Purchases() {
  const { data, edit, go } = useApp()
  return (
    <>
      <div className="tools">
        <Add kind="purchases" item={{ ...newPurchase(), date: planningDay(data) }} />
        <button onClick={() => go('Autokauf')}>Zum Autokauf</button>
      </div>
      <p>
        Schätzung für die nächsten zehn Jahre. Geprüft werden verfügbares Guthaben, Eigenkapital, Notgroschen
        und der freie Betrag nach der ersten Kreditrate. Verkaufserlös und Inzahlungnahme reduzieren die
        Finanzierung. Der Kauf gilt als Ausgabe.
      </p>
      {data.purchases.map((p) => (
        <Section
          key={p.id}
          title={p.name}
          tools={<button onClick={() => edit({ kind: 'purchases', item: p })}>Bearbeiten</button>}
        >
          <Row title={p.category} detail={dateLabel(p.date)} amount={p.price} />
          <details>
            <summary>Auswirkungen und Bedingungen</summary>
            <PurchaseDetails item={p} />
          </details>
          <button
            onClick={() =>
              edit({ kind: 'purchases', item: { ...p, id: id(), name: (p.name + ' (Kopie)').slice(0, 100) } })
            }
          >
            Variante anlegen
          </button>
        </Section>
      ))}
      {!data.purchases.length && (
        <Empty text="Plane eine größere Ausgabe und vergleiche Kaufzeitpunkte und Finanzierung im Szenarienbereich." />
      )}
    </>
  )
}
