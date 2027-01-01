import { group, line, signed, type Line } from './metric.ts'
import { Metrics, LoanTable, MetricCell } from './metricDialog.tsx'
import { planningDay } from './model.ts'
import { useState } from 'react'
import { Copy, GitCompareArrows } from 'lucide-react'
import { type Car, shift, id, newCar, newLoan, today } from './model.ts'
import { schedule, carLoan, carCosts } from './loans.ts'
import { vehicleScenario, ledger, maximumSpecialPayment, outlookPlan } from './finance.ts'
import { Add, Section, Select, Empty, dateLabel, Modal, useApp, Money } from './ui.tsx'

export function Loans() {
  const { data, edit } = useApp()
  const book = ledger(data.plan)
  return (
    <>
      <div className="tools">
        <Add kind="loans" item={{ ...newLoan(), date: planningDay(data) }} />
      </div>
      <p>
        Der Sollzins wird durch zwölf geteilt. Beim Effektivzins schätzen wir den Monatszins aus dem
        Jahresfaktor. Gebühren und Zahlungszeitpunkte können vom Vertrag abweichen. Die letzte Rate gleicht
        Rundungsdifferenzen aus.
      </p>
      {book.loans.map((result) => {
        const l = result.loan
        const purchase = data.plan.payments.find((p) => p.id === l.id)
        const debt = book.debt(today(), false, l.id)
        const base = schedule({ ...l, extras: [] })
        const next = result.rows.find((r) => r.date >= planningDay(data))
        const capacity = maximumSpecialPayment(outlookPlan(data.plan, data.outlook), l.id, planningDay(data))
        const action = purchase
          ? { kind: 'payments' as const, item: purchase }
          : { kind: 'loans' as const, item: l }
        const part = (name: string, amount: number, date = next?.date ?? result.last) =>
          line(name, amount, {
            date,
            category: l.type,
            account: l.account,
            id: l.id,
            loan: true,
            booked: date <= today() && (l.paid.includes(date) || date <= l.bookedUntil),
          })
        const detail = (title: string, lines: Line[]) => ({
          groups: [group(title, lines)],
          action,
          subtitle: l.name,
        })
        const monthly = [
          part('Zinsen', next?.interest ?? 0),
          part('Reguläre Tilgung', (next?.installment ?? 0) - (next?.interest ?? 0)),
        ]
        const costs = result.rows.map((r) => part('Zinsen', r.interest, r.date))
        const principal = part('Kreditbetrag', l.amount - l.down, l.date)
        const paid = result.rows.filter(
          (r) => r.date <= today() && (l.paid.includes(r.date) || r.date <= l.bookedUntil),
        )
        const repayments = paid.length ? paid.map((r) => part('Tilgung', r.principal, r.date)) : []
        const outstanding = debt || paid.length ? [principal, ...signed(repayments, -1)] : []
        const final = result.rows.at(-1)!
        const redirect = l.redirect.map((s) =>
          part('Weitergeleitete Sparrate', (-result.monthly * s.percent) / 100, result.last),
        )

        return (
          <Section
            key={l.id}
            title={l.name}
            tools={
              <button
                onClick={() =>
                  edit(purchase ? { kind: 'payments', item: purchase } : { kind: 'loans', item: l })
                }
              >
                {purchase ? 'Anschaffung bearbeiten' : 'Bearbeiten'}
              </button>
            }
          >
            <p>
              {l.type} · {l.rate.toLocaleString('de-DE')} % {l.interest} · Schuldenfrei am{' '}
              {dateLabel(result.last)}
            </p>
            <Metrics
              items={[
                ['Monatsrate', next?.installment ?? 0, detail('Reguläre Rate', monthly)],
                ['Zinsanteil', next?.interest ?? 0, detail('Zinsen', [monthly[0]])],
                [
                  'Tilgungsanteil',
                  next?.principal ?? 0,
                  detail('Tilgung', [
                    monthly[1],
                    part('Sondertilgung', next?.special ?? 0),
                    part('Schlussrate', next?.final ?? 0),
                  ]),
                ],
                [
                  'Zinsersparnis',
                  base.interest - result.interest,
                  detail('Zinsvergleich', [
                    part('Ohne Sondertilgung', base.interest),
                    part('Mit Sondertilgung', -result.interest),
                  ]),
                ],
                [
                  'Frei nach Kreditende',
                  result.monthly * (1 - l.redirect.reduce((v, s) => v + s.percent, 0) / 100),
                  detail('Nach Kreditende', [part('Monatsrate', result.monthly, result.last), ...redirect]),
                ],
                ['Restschuld', debt, detail('Restschuld', outstanding)],
                ['Zinskosten', result.interest, detail('Zinsen nach Fälligkeit', costs)],
                ['Gebühren', l.fee, detail('Einmalige Gebühr', [part('Gebühr', l.fee, l.date)])],
                [
                  'Gesamtrückzahlung',
                  result.total,
                  detail(
                    'Alle Zahlungen',
                    result.rows.map((r) => part('Kreditrate', r.total, r.date)),
                  ),
                ],
                [
                  'Letzte Zahlung',
                  final.total,
                  detail('Letzte Rate', [
                    part('Rate', final.installment, final.date),
                    part('Sondertilgung', final.special, final.date),
                    part('Schlussrate', final.final, final.date),
                    part('Gebühr', final.fee, final.date),
                  ]),
                ],
              ]}
            />
            {capacity && (
              <details>
                <summary>
                  Maximale zusätzliche Sondertilgung · <Money value={capacity.amount} />
                </summary>
                <p>
                  Prognose für {dateLabel(capacity.date)} nach den geplanten Zahlungen des Monats. Der
                  Notgroschen und die Rücklagen bleiben reserviert.
                </p>
                <p>
                  Frei auf dem Ratenkonto <Money value={capacity.liquid} /> · Restschuld{' '}
                  <Money value={capacity.debt} />
                  {capacity.limit !== undefined && (
                    <>
                      {' '}
                      · Verbleibendes Jahreslimit <Money value={capacity.limit} />
                    </>
                  )}
                </p>
              </details>
            )}
            <p>
              Vergleich ohne Sondertilgung · Ende {dateLabel(base.last)} ·{' '}
              {base.rows.length - result.rows.length} Monate früher schuldenfrei
            </p>
            <details>
              <summary>Tilgungsplan · {result.rows.length} Monate</summary>
              <LoanTable result={result} start={data.startDate} />
            </details>
          </Section>
        )
      })}
      {!book.loans.length && (
        <Empty text="Lege einen Kredit an, um Raten und Sondertilgungen zu berechnen." />
      )}
    </>
  )
}
export function Cars() {
  const { data, edit, update, go, selectScenario } = useApp()
  const [years, set] = useState('5')
  const [car, choose] = useState<Car>()
  const [date, setDate] = useState(planningDay(data))
  const cars = data.cars
  const cost = cars.map((c) => carCosts(c, +years, planningDay(data)))
  function carDetail(c: Car, years: number, key: keyof ReturnType<typeof carCosts>) {
    const costs = carCosts(c, years, planningDay(data))
    const loan = carLoan(c, planningDay(data))
    const rows = loan ? schedule(loan).rows.slice(0, years * 12) : []
    const finance = rows.map((r) => line('Zinsen und Gebühren', r.interest + r.fee, { date: r.date }))
    const annual = [
      line('Versicherung', c.insurance),
      line('Kraftstoff', c.fuel * 12),
      line('Service', c.service),
      line('TÜV', c.tuv),
      line('Garantie', c.warranty),
      line('Reifen', c.tires),
      line('Verschleiß', c.wear),
    ]
    const once = (c.costs ?? [])
      .filter((x) => x.date >= planningDay(data) && x.date < shift(planningDay(data), years * 12))
      .map((x) => line(x.name, x.amount, { date: x.date }))
    const expenses = [
      group('Unterhalt über ' + years + ' Jahre', [
        line('Unterhalt pro Jahr × ' + years, costs.annual * years),
      ]),
      group('Einmalige Kosten', once),
    ]
    const loss = group('Wertverlust', [line('Kaufpreis', c.price), line('Restwert', -costs.residual)])
    const total = [loss, group('Finanzierung', finance), ...expenses]
    const byKey = {
      residual: [group('Restwert', [line('Kaufpreis', c.price), line('Wertverlust', -costs.loss)])],
      loss: [loss],
      finance: [group('Finanzierung', finance)],
      annual: [group('Laufende Kosten', annual)],
      once: [group('Einmalige Kosten', once)],
      cash: [
        group('Zahlungen', [
          line('Eigenkapital', c.keep ? 0 : c.capital),
          ...rows.map((r) => line('Rate', r.total, { date: r.date })),
        ]),
        ...expenses,
      ],
      debt: [
        group(
          'Restschuld',
          loan
            ? [
                line('Kreditbetrag', loan.amount - loan.down),
                ...rows.map((r) => line('Tilgung', -r.principal, { date: r.date })),
              ]
            : [],
        ),
      ],
      total,
      monthly: total,
    }
    return {
      subtitle: c.name + ' · ' + years + ' Jahre',
      groups: byKey[key],
      divisor: key === 'monthly' ? years * 12 : undefined,
      action: { kind: 'cars' as const, item: c },
    }
  }
  return (
    <>
      <div className="tools">
        <Add kind="cars" item={newCar()} />
        <Select
          label="Vergleichszeitraum"
          value={years + ' Jahre'}
          set={(v) => set(v.split(' ')[0])}
          options={Array.from({ length: 10 }, (_, i) => i + 1 + ' Jahre')}
        />
      </div>
      <p>
        Wertverlust, Zinsen, Gebühren und Unterhalt ergeben die Gesamtkosten. Der Restwert ist eine Annahme.
        Bei festem Restwert verläuft die Abschreibung linear bis zum Ende der Haltedauer und danach weiter bis
        auf null.
      </p>
      {cars.length > 0 && (
        <Section title={'Vergleich über ' + years + ' Jahre'}>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Fahrzeug</th>
                  {cars.map((c) => (
                    <th key={c.id}>{c.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    'residual',
                    'loss',
                    'finance',
                    'annual',
                    'once',
                    'cash',
                    'debt',
                    'total',
                    'monthly',
                  ] as const
                ).map((k, i) => (
                  <tr key={k}>
                    <th>
                      {
                        [
                          'Restwert',
                          'Wertverlust',
                          'Finanzierungskosten',
                          'Unterhalt pro Jahr',
                          'Einmalige Kosten',
                          'Zahlungsabfluss',
                          'Restschuld',
                          'Gesamtkosten',
                          'Kosten pro Monat',
                        ][i]
                      }
                    </th>
                    {cost.map((c, index) => (
                      <td key={index}>
                        <MetricCell
                          item={[cars[index].name, c[k], { build: () => carDetail(cars[index], +years, k) }]}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
                {[1, 2, 3, 5, 10].map((y) => (
                  <tr key={y}>
                    <th>Gesamtkosten · {y} J.</th>
                    {cars.map((car) => (
                      <td key={car.id}>
                        <MetricCell
                          item={[
                            car.name,
                            carCosts(car, y, planningDay(data)).total,
                            { build: () => carDetail(car, y, 'total') },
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
      )}
      {cars.map((c) => {
        const loan = carLoan(c, today())
        const costs = carCosts(c, c.years, planningDay(data))
        const detail = (title: string, lines: Line[]) => ({
          groups: [group(title, lines)],
          subtitle: c.name,
          action: { kind: 'cars' as const, item: c },
        })
        const term = loan ? schedule(loan) : null
        return (
          <Section
            key={c.id}
            title={c.name}
            tools={<button onClick={() => edit({ kind: 'cars', item: c })}>Bearbeiten</button>}
          >
            <p>
              {c.keep ? 'Bestand behalten' : 'Fahrzeugkauf'} · {c.years} Jahre Haltedauer · {c.method}
            </p>
            <Metrics
              items={[
                ['Fahrzeugwert', c.price, detail('Fahrzeug', [line(c.name, c.price)])],
                ['Listenpreis', c.list, detail('Listenpreis', [line(c.name, c.list)])],
                [
                  'Kreditbetrag',
                  loan ? loan.amount - loan.down : 0,
                  detail(
                    'Finanzierung',
                    loan
                      ? [
                          line('Kaufpreis', c.price),
                          line('Altkredit', c.existingDebt ?? 0),
                          line('Eigenkapital', -c.capital),
                          line('Inzahlungnahme', -c.trade),
                        ]
                      : [],
                  ),
                ],
                [
                  'Kreditrate',
                  term?.monthly ?? 0,
                  detail(
                    'Monatsrate',
                    term
                      ? [
                          line('Zinsen', term.rows[0].interest),
                          line('Reguläre Tilgung', term.monthly - term.rows[0].interest),
                        ]
                      : [],
                  ),
                ],
                [
                  'Kosten über Haltedauer',
                  costs.total,
                  detail('Kosten über ' + c.years + ' Jahre', [
                    line('Wertverlust', costs.loss),
                    line('Zinsen und Gebühren', costs.finance),
                    line('Unterhalt', costs.annual * c.years),
                    line('Einmalige Kosten', costs.once),
                  ]),
                ],
              ]}
            />
            <div className="tools">
              <button
                onClick={() => edit({ kind: 'cars', item: { ...c, name: c.name + ' (Kopie)', id: id() } })}
              >
                <Copy />
                Duplizieren
              </button>
              <button onClick={() => choose(c)}>
                <GitCompareArrows />
                Als Szenario planen
              </button>
            </div>
          </Section>
        )
      })}
      {!cars.length && (
        <Empty text="Vergleiche Fahrzeuge mit deinem aktuellen Auto. Wähle dafür beim Anlegen „Bisheriges Fahrzeug behalten“." />
      )}
      {car && (
        <Modal title="Fahrzeug im Szenario" close={() => choose(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const scenario = vehicleScenario(data.plan, car, date)
              update({ ...data, scenarios: [...data.scenarios, scenario] })
              selectScenario(scenario.id)
              go('Szenarien')
            }}
          >
            <label>
              Startdatum
              <input
                type="date"
                min={data.startDate}
                value={date}
                required
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <p>
              Der Plan übernimmt den Unterhalt als Monatsbetrag und die Wertentwicklung als jährliche Rate.
              Bei Kauf ersetzt der Wagen das erste vorhandene Fahrzeug. Die Inzahlungnahme mindert den Kredit.
              Prüfe laufende Kosten und bestehende Kredite im Szenario.
            </p>
            <button className="primary">Szenario erstellen</button>
          </form>
        </Modal>
      )}
    </>
  )
}
