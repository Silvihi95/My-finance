import { useState } from 'react'
import { ChevronRight, ListChecks } from 'lucide-react'
import { assignAccounts, unassigned } from './assignment.ts'
import { dateLabel, Modal, Money, useApp } from './ui.tsx'
import { isBooked } from './finance.ts'

export function UnassignedBookings() {
  const { data, update } = useApp()
  const { plan } = data
  const entries = unassigned(plan)
  const [open, show] = useState(false)
  const [ids, select] = useState<string[]>([])
  const [account, choose] = useState(plan.defaultAccount)
  const [target, chooseTarget] = useState('')
  const [error, setError] = useState('')
  const selectedIds = new Set(ids)
  const selected = entries.filter((entry) => selectedIds.has(entry.id))
  const accounts = plan.assets.filter((a) => a.type === 'Guthaben')
  const options = accounts.map((a) => (
    <option value={a.id} key={a.id}>
      {a.name}
      {a.bank && ' · ' + a.bank}
    </option>
  ))
  const opening = accounts.find((a) => a.id === account)?.date
  const all = entries.length === ids.length
  function close() {
    show(false)
    select([])
    setError('')
    choose(plan.defaultAccount)
    chooseTarget('')
  }
  function submit() {
    try {
      const next = assignAccounts(plan, ids, account, target)
      update({ ...data, plan: next })
      close()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  if (!entries.length) return null
  return (
    <>
      <button className="notice tools" onClick={() => show(true)}>
        <ListChecks />
        <span className="grow">
          Ohne Zuordnung · {entries.length} {entries.length === 1 ? 'Eintrag' : 'Einträge'}
        </span>
        <ChevronRight />
      </button>
      {open && (
        <Modal title="Ohne Zuordnung" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <p>
              Buchungen bleiben im Haushaltsbuch. Erst die Zuordnung wirkt sich auf den Kontostand aus. Bei
              Serien gilt sie für alle Termine.
            </p>
            {!accounts.length && <p>Lege unter Vermögen zuerst ein Konto an.</p>}
            <label className="check">
              <input
                type="checkbox"
                checked={all}
                onChange={() => select(all ? [] : entries.map((entry) => entry.id))}
              />
              Alle auswählen
            </label>
            <div>
              {entries.map((entry) => (
                <label key={entry.id} className="row check">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(entry.id)}
                    onChange={(e) =>
                      select(e.target.checked ? [...ids, entry.id] : ids.filter((id) => id !== entry.id))
                    }
                  />
                  <span className="grow">
                    <b>{entry.name}</b>
                    <small>
                      {entry.date && dateLabel(entry.date) + ' · '}
                      {entry.detail}
                    </small>
                    {entry.kind === 'payments' && (
                      <small>
                        {entry.interval === 'Einmalig'
                          ? isBooked(entry, entry.date)
                            ? 'Gebucht'
                            : 'Geplant'
                          : 'Serie'}
                        {entry.needsTarget && ' · Zielkonto fehlt'}
                      </small>
                    )}
                  </span>
                  {entry.kind !== 'retirement' && (
                    <b>
                      <Money value={entry.amount} />
                    </b>
                  )}
                </label>
              ))}
            </div>
            {accounts.length > 0 && (
              <div className="assignmentActions">
                {(!selected.length || selected.some((entry) => !entry.account)) && (
                  <label>
                    {selected.some((entry) => entry.needsTarget) ? 'Quellkonto' : 'Konto zuordnen'}
                    <select required value={account} onChange={(e) => choose(e.target.value)}>
                      <option value="">Konto wählen</option>
                      {options}
                    </select>
                  </label>
                )}
                {selected.some((entry) => entry.needsTarget) && (
                  <label>
                    Zielkonto
                    <select required value={target} onChange={(e) => chooseTarget(e.target.value)}>
                      <option value="">Konto wählen</option>
                      {options}
                    </select>
                  </label>
                )}
                {opening &&
                  selected.some((entry) => !entry.account && entry.date && entry.date < opening) && (
                    <p>
                      Termine vor dem Kontostichtag {dateLabel(opening)} bleiben im Haushaltsbuch und ändern
                      den Anfangsbestand nicht.
                    </p>
                  )}
                {error && <p role="alert">{error}</p>}
                <button className="primary" disabled={!selected.length}>
                  {selected.length > 1 ? selected.length + ' Einträge zuordnen' : 'Zuordnen'}
                </button>
              </div>
            )}
          </form>
        </Modal>
      )}
    </>
  )
}
