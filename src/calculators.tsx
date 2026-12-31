import { planningDay } from './model.ts'
import { useState } from 'react'
import { Copy, GitCompareArrows } from 'lucide-react'
import { type Car, id, newCar, newLoan, today } from './model.ts'
import { schedule, carLoan, carCosts } from './loans.ts'
import { vehicleScenario, ledger } from './finance.ts'
import { Add, Metrics, Section, Select, Money, Empty, dateLabel, Modal, useApp } from './ui.tsx'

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
                ['Monatsrate', next?.installment ?? 0],
                ['Zinsanteil', next?.interest ?? 0],
                ['Tilgungsanteil', next?.principal ?? 0],
                ['Zinsersparnis', base.interest - result.interest],
                [
                  'Frei nach Kreditende',
                  result.monthly * (1 - l.redirect.reduce((v, s) => v + s.percent, 0) / 100),
                ],
                ['Restschuld', debt],
                ['Zinskosten', result.interest],
                ['Gebühren', l.fee],
                ['Gesamtrückzahlung', result.total],
                ['Letzte Zahlung', result.rows.at(-1)!.total],
              ]}
            />
            <p>
              Vergleich ohne Sondertilgung · Ende {dateLabel(base.last)} ·{' '}
              {base.rows.length - result.rows.length} Monate früher schuldenfrei
            </p>
            <details>
              <summary>Tilgungsplan · {result.rows.length} Monate</summary>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {[
                        'Fälligkeit',
                        'Rate',
                        'Zinsen',
                        'Sondertilgung',
                        'Schlussrate',
                        'Gebühr',
                        'Tilgung',
                        'Gesamt',
                        'Restschuld',
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows
                      .filter((r) => r.date >= data.startDate)
                      .map((r) => (
                        <tr key={r.date}>
                          <td>
                            {dateLabel(r.date)}{' '}
                            {r.date <= today() &&
                              (l.paid.includes(r.date) || r.date <= l.bookedUntil
                                ? ' · Gebucht'
                                : ' · Offen')}
                          </td>
                          {[
                            r.installment,
                            r.interest,
                            r.special,
                            r.final,
                            r.fee,
                            r.principal,
                            r.total,
                            r.balance,
                          ].map((n, i) => (
                            <td key={i}>
                              <Money value={n} />
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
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
                        <Money value={c[k]} />
                      </td>
                    ))}
                  </tr>
                ))}
                {[1, 2, 3, 5, 10].map((y) => (
                  <tr key={y}>
                    <th>Gesamtkosten · {y} J.</th>
                    {cars.map((car) => (
                      <td key={car.id}>
                        <Money value={carCosts(car, y, planningDay(data)).total} />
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
                ['Fahrzeugwert', c.price],
                ['Listenpreis', c.list],
                ['Kreditbetrag', loan ? loan.amount - loan.down : 0],
                ['Kreditrate', loan ? schedule(loan).monthly : 0],
                ['Kosten über Haltedauer', carCosts(c, c.years, planningDay(data)).total],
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
