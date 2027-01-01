import { useState } from 'react'
import { allocation, fundingLabels, purchaseLoan } from './funding.ts'
import { schedule } from './loans.ts'
import { type Payment, type Plan, share } from './model.ts'
import { Money, useApp } from './ui.tsx'

type Part = Payment['funding'][number]
const monthly = 'Laufendes Monatsbudget'
const mixed = 'Kombination mehrerer Quellen'

export function FundingEditor({
  payment,
  plan,
  change,
}: {
  payment: Payment
  plan: Plan
  change: (payment: Payment) => void
}) {
  const { data } = useApp()
  const { funding } = payment
  const [combined, combine] = useState(funding.some((part) => part.amount !== undefined))
  const mode = combined ? mixed : (funding[0]?.type ?? monthly)
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben' && a.date <= payment.date)
  const pots = plan.pots.filter((p) => p.start <= payment.date && accounts.some((a) => a.id === p.account))
  const { budget, credit, wealth } = allocation({ ...payment, amount: share(payment) })
  const newPart = (type: Part['type'], amount?: number): Part => {
    if (type === 'Kredit')
      return { type, account: plan.defaultAccount, months: 12, rate: 0, paid: [], amount }
    if (type === 'Rücklagen') return { type, pot: '', amount }
    return { type, account: '', amount }
  }
  function setParts(parts: Part[]) {
    const account = payment.account || plan.defaultAccount
    change({ ...payment, account, funding: parts, pot: '', fixed: funding.length ? payment.fixed : false })
  }
  function update(index: number, part: Part) {
    setParts(funding.map((current, i) => (i === index ? part : current)))
  }
  return (
    <div className="wide fields extra">
      <label className="wide">
        Finanzierungsquelle
        <select
          value={mode}
          onChange={(e) => {
            const value = e.target.value
            combine(value === mixed)
            if (value === monthly) setParts([])
            else if (value === mixed)
              setParts(
                funding.length
                  ? funding.map((p) => ({ ...p, amount: p.amount ?? share(payment) }))
                  : [newPart('Sparguthaben', 0)],
              )
            else setParts([newPart(value as Part['type'])])
          }}
        >
          <option>{monthly}</option>
          {Object.entries(fundingLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
          <option>{mixed}</option>
        </select>
      </label>
      {funding.map((part, i) => (
        <div key={i} className="wide fields">
          {combined && (
            <label>
              Quelle {i + 1}
              <select
                value={part.type}
                onChange={(e) => update(i, newPart(e.target.value as Part['type'], part.amount))}
              >
                {Object.entries(fundingLabels).map(([type, label]) => (
                  <option
                    key={type}
                    value={type}
                    disabled={type === 'Kredit' && part.type !== 'Kredit' && !!credit}
                  >
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {part.type === 'Rücklagen' ? (
            <label>
              Rücklage
              <select required value={part.pot} onChange={(e) => update(i, { ...part, pot: e.target.value })}>
                <option value="">Spartopf wählen</option>
                {pots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ·{' '}
                    {p.additionalAccounts?.length
                      ? 'Mehrere Konten'
                      : accounts.find((a) => a.id === p.account)?.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {part.type === 'Kredit' ? 'Konto für Kreditraten' : 'Sparkonto'}
              <select
                required
                value={part.account}
                onChange={(e) => update(i, { ...part, account: e.target.value })}
              >
                <option value="">Konto wählen</option>
                {accounts
                  .filter(
                    (a) =>
                      part.type === 'Kredit' || a.purpose === 'Freie Ersparnisse' || a.id === part.account,
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.bank && ' · ' + a.bank}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {combined && (
            <label>
              Teilbetrag {i + 1} (€)
              <input
                required
                type={data.private ? 'password' : 'number'}
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={part.amount || ''}
                onChange={(e) => update(i, { ...part, amount: Number(e.target.value.replace(',', '.')) })}
              />
            </label>
          )}
          {part.type === 'Kredit' && (
            <>
              <label>
                Laufzeit (Monate)
                <input
                  type="number"
                  min="1"
                  max="600"
                  required
                  value={part.months || ''}
                  onChange={(e) => update(i, { ...part, months: +e.target.value })}
                />
              </label>
              <label>
                Sollzins pro Jahr (%)
                <input
                  type="number"
                  min="0"
                  max="1000"
                  step="0.01"
                  required
                  value={part.rate}
                  onChange={(e) => update(i, { ...part, rate: +e.target.value })}
                />
              </label>
            </>
          )}
          {combined && funding.length > 1 && (
            <button type="button" onClick={() => setParts(funding.filter((_, n) => n !== i))}>
              Quelle entfernen
            </button>
          )}
        </div>
      ))}
      {combined && (
        <button type="button" onClick={() => setParts([...funding, newPart('Sparguthaben', 0)])}>
          Quelle hinzufügen
        </button>
      )}
      {funding.length > 0 && (
        <p className="wide">
          Aus Vermögen <Money value={wealth} /> · Monatsbudget <Money value={budget} />
          {credit && credit.months > 0 && credit.amount > 0 && (
            <>
              {' '}
              · Kredit <Money value={credit.amount} /> · Rate ab Folgemonat{' '}
              <Money value={schedule(purchaseLoan(payment)!).monthly} />
            </>
          )}
          {budget < 0 && ' · Die Teilbeträge übersteigen deinen Anteil.'}
        </p>
      )}
    </div>
  )
}
