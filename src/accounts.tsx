import { useState } from 'react'
import { type AccountMovement, monthRows, outlookPlan } from './finance.ts'
import { month, sum, type Asset } from './model.ts'
import { bookingEditor, dateLabel, Modal, Money, more, Pager, Row, useApp } from './ui.tsx'

type Month = ReturnType<typeof monthRows>[number]
const groups: AccountMovement['group'][] = [
  'Einnahmen',
  'Ausgaben',
  'Eingehende Umbuchungen',
  'Ausgehende Umbuchungen und Sparraten',
  'Einmalige Anschaffungen',
  'Kontostandsabgleich',
]

export function useAccountDetails(period: string) {
  const [selected, select] = useState<{ account: Asset | null; period: string }>()
  return {
    show: (account: Asset | null, m = period) => select({ account, period: m }),
    dialog: selected !== undefined && (
      <AccountDetails account={selected.account} period={selected.period} close={() => select(undefined)} />
    ),
  }
}

export function ForecastWarnings({ rows }: { rows: Month[] }) {
  const warnings = [...new Set(rows.flatMap((row) => row.warnings))]
  if (!warnings.length) return null
  return (
    <div className="notice" role="alert">
      <b>Prognose unvollständig</b>
      {warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </div>
  )
}

function AccountDetails({
  account,
  period,
  close,
}: {
  account: Asset | null
  period: string
  close: () => void
}) {
  const { data, edit } = useApp()
  const { plan } = data
  const [m, set] = useState(period)
  const row = monthRows(outlookPlan(plan, data.outlook), [m])[0]
  const movements = row.movements.filter((entry) => !account || entry.account === account.id)
  const opening = account
    ? row.openingBalances.get(account.id)
    : sum([...row.openingBalances.values()], (n) => n)
  const closing = account ? row.balances.get(account.id) : row.cash
  const name = (id: string) => plan.assets.find((a) => a.id === id)?.name
  return (
    <Modal title={'Kontostand · ' + (account?.name || 'Alle Konten')} close={close}>
      <div className="accountDetails">
        <Pager period={m} set={set} />
        <ForecastWarnings rows={[row]} />
        {closing === undefined ? (
          <p>Für diesen Monat liegt kein Anfangsbestand vor.</p>
        ) : (
          <>
            <div className="balanceTotal">
              <span>
                Anfangsbestand {account && month(account.date) === m && '· ' + dateLabel(account.date)}
              </span>
              <Money value={opening ?? 0} />
            </div>
            {groups.map((group) => {
              const entries = movements.filter((entry) => entry.group === group)
              if (!entries.length && group === 'Kontostandsabgleich') return null
              return (
                <section key={group} aria-label={group}>
                  <h3>
                    {group} <Money value={sum(entries, (entry) => entry.amount)} />
                  </h3>
                  {entries.map((entry, i) => (
                    <Row
                      key={i}
                      title={entry.name}
                      amount={entry.amount}
                      click={
                        entry.assumption ? undefined : () => edit(bookingEditor(plan, entry.id, entry.date))
                      }
                      detail={[
                        dateLabel(entry.date),
                        entry.assumption ? 'Planwert · keine Buchung' : entry.booked ? 'Gebucht' : 'Geplant',
                        !account && name(entry.account),
                        entry.other && (entry.amount < 0 ? 'An ' : 'Von ') + name(entry.other),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    >
                      {!entry.assumption && more}
                    </Row>
                  ))}
                </section>
              )
            })}
            <div className="balanceTotal">
              <span>
                Berechneter Monatsendbestand {!row.estimated && '· Verbucht bis ' + dateLabel(row.date)}
              </span>
              <Money value={closing} />
            </div>
          </>
        )}
        {account && (
          <button onClick={() => edit(bookingEditor(plan, account.id, row.date))}>Konto bearbeiten</button>
        )}
      </div>
    </Modal>
  )
}
