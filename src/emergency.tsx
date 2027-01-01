import { useMemo, useState } from 'react'
import { reserveTimeline } from './reserveTimeline.ts'
import { accountDetail, balanceDetail, potBalance, potDetail, type Balance } from './details.ts'
import { group, line, subtotal, type Detail } from './metric.ts'
import { MetricButton, MetricCell, MetricDialog } from './metricDialog.tsx'
import { newPot, round } from './model.ts'
import { reserveAccounts } from './savings.ts'
import { Chart, dateLabel, Money, periodLabel, Section, useApp } from './ui.tsx'

type Point = Balance & { date: string }

export function Emergency() {
  const { data, edit, go } = useApp()
  const [count, setCount] = useState(12)
  const [selected, select] = useState<number>()
  const timeline = useMemo(() => reserveTimeline(data, count), [data, count])
  const {
    plan,
    actual,
    opening,
    rows,
    periods,
    target,
    progress,
    expenses,
    costs,
    reach,
    completion,
    firstGap,
    recovery,
  } = timeline
  const pots = plan.pots.filter((p) => p.emergency)
  const ids = new Set(pots.flatMap(reserveAccounts))
  const banks = plan.assets.filter((a) => a.type === 'Guthaben' && ids.has(a.id))
  const add = () =>
    edit({ kind: 'pots', item: { ...newPot(), name: 'Notgroschen', emergency: true, autoCover: true } })
  if (!pots.length)
    return (
      <Section title="Notgroschen einrichten">
        <p>Lege ein Sparziel fest und wähle die Bankkonten aus, die deinen Notgroschen decken sollen.</p>
        <button className="primary" onClick={add}>
          Notgroschen anlegen
        </button>
      </Section>
    )

  const points = [opening, actual, ...rows]
  const label = (p: Point) => (p.estimated ? 'Prognose' : 'Ist') + ' · ' + dateLabel(p.date)
  const covered = (p: Point): Detail => ({
    ...balanceDetail(plan, p, p.date, 'emergency'),
    subtitle: label(p),
    allocationTitle: 'Ausgewählte Konten',
    allocations: banks.map((a) =>
      line(a.name, p.balances.get(a.id) ?? 0, {
        date: p.date,
        account: a.id,
        booked: !p.estimated,
        detail: accountDetail(p, a.id),
      }),
    ),
  })
  const goal = (p: Point, gap = false): Detail => ({
    subtitle: label(p),
    groups: [
      group(
        gap ? 'Fehlbetrag je Sparziel' : 'Sparziele',
        pots.map((pot) =>
          line(pot.name, gap ? Math.max(0, round(pot.target - potBalance(p, pot))) : pot.target, {
            date: p.date,
            detail: potDetail(p, pot, p.date),
          }),
        ),
      ),
    ],
    allocations: covered(p).allocations,
    allocationTitle: 'Kontostände',
    ...(pots.length === 1 && { action: { kind: 'pots' as const, item: pots[0] } }),
  })
  const free = (p: Point) => balanceDetail(plan, p, p.date, 'freeSavings')
  const state = (p: Point) => (p.emergencyGap ? 'reserveLow' : 'reserveFull')
  const point = selected === undefined ? undefined : points[selected]
  const forecast = rows[0]
  const amount = (name: string, value: number, detail: Detail, color = '') => (
    <MetricButton className={'spendingValue ' + color} item={[name, value, detail]} />
  )
  const milestone = (name: string, p: Point | undefined) => (
    <MetricButton
      className="row"
      item={[name, p?.emergency ?? rows.at(-1)!.emergency, covered(p ?? rows.at(-1)!)]}
    >
      <small>{name}</small>
      <b>{p === actual ? 'Heute erreicht' : p ? dateLabel(p.date) : 'Nicht in diesem Zeitraum'}</b>
    </MetricButton>
  )
  const flowDetail = (i: number, incoming: boolean): Detail => {
    const { row, deposits, withdrawals } = periods[i]
    return {
      subtitle: label(row),
      groups: [group(incoming ? 'Einzahlungen' : 'Entnahmen', incoming ? deposits : withdrawals)],
      allocationTitle: 'Kontobewegungen',
      allocations: row.movements.filter((e) => ids.has(e.account)),
    }
  }
  return (
    <>
      <Section
        title="Deckung"
        tools={
          pots.length === 1 && (
            <button className="link" onClick={() => edit({ kind: 'pots', item: pots[0] })}>
              Ziel bearbeiten
            </button>
          )
        }
      >
        <MetricButton
          className={'reserveProgress ' + state(actual)}
          item={['Zielerreichung', actual.emergency, covered(actual)]}
        >
          <strong>{data.private ? '•••' : progress.toLocaleString('de-DE') + ' %'}</strong>
          <span>{actual.emergencyGap ? 'Unterdeckung' : 'Vollständig gedeckt'}</span>
          <progress aria-label="Zielerreichung" value={data.private ? 0 : progress} max={100} />
        </MetricButton>
        <div className="spendingMetrics">
          {amount('Zielbetrag', target, goal(actual))}
          {amount('Ist · ' + dateLabel(actual.date), actual.emergency, covered(actual), state(actual))}
          {amount('Fehlbetrag zum Sparziel', actual.emergencyGap, goal(actual, true), state(actual))}
          {amount(label(forecast), forecast.emergency, covered(forecast), state(forecast))}
          {amount('Freie Rücklagen · Ist', actual.freeSavings, free(actual))}
          {amount('Einzahlungen · ' + periodLabel(forecast.date.slice(0, 7)), subtotal(periods[0].credits), {
            subtitle: label(forecast),
            groups: [group('Eingänge auf ausgewählten Konten', periods[0].credits)],
            note: 'Die Kontoeingänge enthalten auch Beträge oberhalb des Sparziels. Die Monatstabelle zeigt ihren Anteil an der Deckung.',
            allocations: covered(forecast).allocations,
            allocationTitle: 'Kontostände',
          })}
        </div>
        <MetricButton
          className="row"
          item={[
            'Reichweite',
            actual.emergency,
            {
              ...covered(actual),
              note: 'Deckung geteilt durch notwendige Monatsausgaben. Berücksichtigt Fixkosten, Kreditraten sowie Grundbedarf für Wohnen, Lebensmittel, Haushalt und Haustiere.',
              allocationTitle: 'Notwendige Monatsausgaben',
              allocations: expenses,
            },
          ]}
        >
          <small>
            Reichweite · <Money value={costs} /> pro Monat
          </small>
          <b>
            {data.private
              ? '•••'
              : reach === undefined
                ? 'Keine Ausgaben'
                : reach.toLocaleString('de-DE') + ' Monate'}
          </b>
        </MetricButton>
        {milestone('Zielerreichung', completion)}
      </Section>
      <Section
        title="Banken und Konten"
        tools={
          <button className="link" onClick={() => go('Vermögen')}>
            Konten bearbeiten
          </button>
        }
      >
        {banks.map((a) => {
          const value = actual.portions.get(a.id)?.emergency ?? 0
          const balance = actual.balances.get(a.id) ?? 0
          const detail = accountDetail(actual, a.id)
          return (
            <MetricButton
              key={a.id}
              className="row"
              item={[
                a.name,
                value,
                {
                  ...detail,
                  groups: [
                    ...detail.groups,
                    group('Übriges Guthaben', [line('Außerhalb des Notgroschens', round(value - balance))]),
                  ],
                },
              ]}
            >
              <span className="grow">
                <b>{a.name}</b>
                <small>
                  {a.bank && a.bank + ' · '}Kontostand <Money value={balance} />
                </small>
              </span>
              <b>
                <Money value={value} />
              </b>
            </MetricButton>
          )
        })}
        {pots.length > 1 &&
          pots.map((p) => (
            <MetricButton
              key={p.id}
              className="row"
              item={[p.name, potBalance(actual, p), potDetail(actual, p, actual.date)]}
            />
          ))}
      </Section>
      <Section
        title="Prognose"
        tools={
          <select
            aria-label="Prognosezeitraum"
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          >
            {[6, 12, 24, 36, 60].map((n) => (
              <option key={n} value={n}>
                {n} Monate
              </option>
            ))}
          </select>
        }
      >
        <div className="reserveLegend">
          <small>Ist durchgezogen · Prognose gestrichelt</small>
          <MetricButton className="metricCell" item={['Zielbetrag', target, goal(actual)]}>
            Ziel <Money value={target} />
          </MetricButton>
        </div>
        <Chart
          key={count}
          reference={target}
          opening
          dates={points.map((p) => p.date)}
          series={[{ name: 'Notgroschen', values: points.map((p) => p.emergency) }]}
          estimated={points.map((p) => !!p.estimated)}
          onPoint={select}
        />
        {point && (
          <MetricDialog
            title={'Notgroschen · ' + label(point)}
            detail={covered(point)}
            close={() => select(undefined)}
          />
        )}
        {firstGap >= 0 && (
          <>
            <div role="alert">
              <MetricButton
                className="row reserveLow"
                item={[
                  'Unterdeckung ab ' + dateLabel(rows[firstGap].date),
                  rows[firstGap].emergencyGap,
                  goal(rows[firstGap], true),
                ]}
              />
            </div>
            {milestone('Wieder vollständig gedeckt', recovery)}
          </>
        )}
        {[...new Set(rows.flatMap((r) => r.warnings))].map((warning) => (
          <p key={warning} className="notice reserveLow">
            {warning}
          </p>
        ))}
      </Section>
      <Section title="Monatsübersicht">
        <p>
          Einzahlungen und Entnahmen zeigen die Änderungen der Deckung. Die Kontodetails enthalten alle
          Buchungen.
        </p>
        <div className="scroll">
          <table className="reserveTable">
            <thead>
              <tr>
                {[
                  'Monat',
                  'Anfangsbestand',
                  'Einzahlungen',
                  'Entnahmen',
                  'Endbestand',
                  'Zielbetrag',
                  'Unterdeckung',
                  'Freie Rücklagen',
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map(({ row, opening: initial, incoming, outgoing }, i) => {
                const start = i ? rows[i - 1] : opening
                return (
                  <tr key={row.date}>
                    <th>
                      {periodLabel(row.date.slice(0, 7))}
                      <small>{row.estimated ? 'Prognose' : 'Ist'}</small>
                    </th>
                    <td>
                      <MetricCell item={['Anfangsbestand', initial, { build: () => covered(start) }]} />
                    </td>
                    <td>
                      <MetricCell item={['Einzahlungen', incoming, { build: () => flowDetail(i, true) }]} />
                    </td>
                    <td>
                      <MetricCell item={['Entnahmen', -outgoing, { build: () => flowDetail(i, false) }]} />
                    </td>
                    <td className={state(row)}>
                      <MetricCell item={['Endbestand', row.emergency, { build: () => covered(row) }]} />
                    </td>
                    <td>
                      <MetricCell item={['Zielbetrag', target, { build: () => goal(row) }]} />
                    </td>
                    <td className={state(row)}>
                      <MetricCell
                        item={['Unterdeckung', row.emergencyGap, { build: () => goal(row, true) }]}
                      />
                    </td>
                    <td>
                      <MetricCell item={['Freie Rücklagen', row.freeSavings, { build: () => free(row) }]} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  )
}
