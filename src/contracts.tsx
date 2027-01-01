import { group, line, subtotal } from './metric.ts'
import { isBooked } from './finance.ts'
import { Metrics } from './metricDialog.tsx'
import { planningDay } from './model.ts'
import { useState } from 'react'
import { month, shift, today, paymentInterval, newPayment, type Payment } from './model.ts'
import { occurrence, paymentAmount } from './finance.ts'
import { useApp, Section, Row, Add, more, dateLabel, Empty } from './ui.tsx'

export function notice(p: Payment, now = today()) {
  if (!p.contract || !p.end) return ''
  const deadline = (endDate: string) => {
    const end = new Date(endDate + 'T12:00:00Z')
    end.setUTCDate(end.getUTCDate() - p.contract!.notice)
    return end.toISOString().slice(0, 10)
  }
  if (!p.contract.renew) return deadline(p.end)
  let offset = 0
  while (deadline(shift(p.end, offset)) < now) offset += p.contract.extension
  return deadline(shift(p.end, offset))
}
export function nextDue(p: Payment, now = today()) {
  const start = p.date > now ? p.date : now
  const step = paymentInterval(p)
  for (let i = 0; i < step * (p.skipped.length + 2); i++) {
    const date = occurrence(p, month(shift(start, i)))
    if (date && date >= now) return date
  }
  return ''
}
export function Contracts() {
  const { data, edit } = useApp()
  const [link, set] = useState('')
  const plan = data.plan
  const list = plan.payments.filter((p) => p.contract)
  const unlinked = plan.payments.filter(
    (p) => p.type === 'Ausgabe' && p.interval !== 'Einmalig' && !p.contract,
  )
  const now = planningDay(data)
  const active = list
    .filter((p) => p.date <= now && (!p.end || p.end >= now || p.contract?.renew))
    .map((p) =>
      line(p.name, paymentAmount(p, month(now)) / paymentInterval(p), {
        id: p.id,
        series: true,
        category: p.category,
        account: p.account,
        date: now,
        note: 'Monatsanteil',
      }),
    )
  const upcoming = list.flatMap((p) =>
    Array.from({ length: 12 }, (_, i) => month(shift(now, i))).flatMap((m) => {
      const date = occurrence(p, m)
      return date
        ? [
            line(p.name, paymentAmount(p, m), {
              id: p.id,
              date,
              account: p.account,
              category: p.category,
              booked: isBooked(p, date),
            }),
          ]
        : []
    }),
  )
  const detail = (title: string, items: typeof active) => ({
    groups: [group(title, items)],
    add: { date: now, contract: { start: now, notice: 30, renew: false, notes: '', extension: 12 } },
  })
  return (
    <>
      <Metrics
        items={[
          ['Monatlich aktiv', subtotal(active), detail('Monatliche Anteile', active)],
          ['Nächste 12 Monate', subtotal(upcoming), detail('Fälligkeiten', upcoming)],
        ]}
      />
      <Section
        title="Regelmäßige Verpflichtungen"
        tools={
          <Add
            kind="payments"
            item={{
              ...newPayment(),
              date: now,
              contract: { start: now, notice: 30, renew: false, notes: '', extension: 12 },
            }}
          />
        }
      >
        <p>
          Ein Vertrag erweitert eine bestehende Buchung. Mit automatischer Verlängerung laufen Zahlungen
          weiter und die Kündigungsfrist verschiebt sich um den gewählten Zeitraum.
        </p>
        {unlinked.length > 0 && (
          <div className="tools">
            <label>
              Bestehende Buchung
              <select value={link} onChange={(e) => set(e.target.value)}>
                <option value="">Auswählen</option>
                {unlinked.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={!link}
              onClick={() => {
                const p = unlinked.find((p) => p.id === link)!
                edit({
                  kind: 'payments',
                  item: {
                    ...p,
                    contract: { start: p.date, notice: 30, renew: false, notes: '', extension: 12 },
                  },
                })
                set('')
              }}
            >
              Verknüpfen
            </button>
          </div>
        )}
        {list.map((p) => {
          const next = nextDue(p, now),
            deadline = notice(p, now)
          return (
            <div key={p.id}>
              <Row
                title={p.name}
                detail={[
                  p.category,
                  p.interval,
                  next ? 'Nächste Zahlung ' + dateLabel(next) : 'Keine weitere Zahlung',
                  deadline ? 'Kündigung bis ' + dateLabel(deadline) : '',
                  p.contract?.renew ? 'Automatische Verlängerung' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                amount={paymentAmount(p, month(next || now))}
                click={() => edit({ kind: 'payments', item: p })}
              >
                {more}
              </Row>
              {p.contract?.notes && <p>{p.contract.notes}</p>}
            </div>
          )
        })}
        {!list.length && <Empty text="Verknüpfe eine regelmäßige Ausgabe oder lege einen Vertrag an." />}
      </Section>
    </>
  )
}
