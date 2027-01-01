import { useState } from 'react'
import { type AccountMovement, monthRows, outlookPlan, atDate } from './finance.ts'
import { month, sum, type Asset, newPayment } from './model.ts'
import { Financing } from './metricDialog.tsx'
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
  const [selected, select] = useState<{
    account: Asset | null
    period: string
    snapshot?: boolean
    scenario?: string
  }>()
  return {
    show: (account: Asset | null, m = period, snapshot = false, scenario?: string) =>
      select({ account, period: m, snapshot, scenario }),
    dialog: selected !== undefined && <AccountDetails {...selected} close={() => select(undefined)} />,
  }
}

export function ForecastWarnings({ rows }: { rows: Pick<Month, 'warnings'>[] }) {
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
  snapshot,
  scenario,
  close,
}: {
  account: Asset | null
  period: string
  snapshot?: boolean
  scenario?: string
  close: () => void
}) {
  const { data, edit } = useApp()
  const plan = data.scenarios.find((s) => s.id === scenario) ?? data.plan
  const [m, set] = useState(period)
  const [loan, openLoan] = useState<AccountMovement>()
  const current = snapshot && m === period ? atDate(data) : undefined
  const row = current
    ? { ...current.snap, date: current.date, estimated: current.projected }
    : monthRows(outlookPlan(plan, data.outlook), [m])[0]
  const open = (id: string, date: string) => {
    const target = bookingEditor(plan, id, date)
    if (target) edit({ ...target, scenario })
  }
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
        {scenario && <p>{data.scenarios.find((s) => s.id === scenario)?.name}</p>}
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
                        entry.assumption
                          ? undefined
                          : entry.loan
                            ? () => openLoan(entry)
                            : () => open(entry.id, entry.date)
                      }
                      detail={[
                        dateLabel(entry.date),
                        entry.category,
                        entry.assumption ? 'Planwert · keine Buchung' : entry.booked ? 'Gebucht' : 'Geplant',
                        name(entry.account),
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
                {current ? 'Bestand am ' + dateLabel(row.date) : 'Berechneter Monatsendbestand'}{' '}
                {!current && !row.estimated && '· Verbucht bis ' + dateLabel(row.date)}
              </span>
              <Money value={closing} />
            </div>
          </>
        )}
        {account && <button onClick={() => open(account.id, row.date)}>Konto bearbeiten</button>}
        <button
          onClick={() =>
            edit({
              kind: 'payments',
              item: {
                ...newPayment(),
                account: account?.id ?? plan.defaultAccount,
                interval: 'Einmalig',
                date: row.date,
              },
              scenario,
            })
          }
        >
          Buchung hinzufügen
        </button>
        {loan && (
          <Financing id={loan.id} date={loan.date} scenario={scenario} close={() => openLoan(undefined)} />
        )}
      </div>
    </Modal>
  )
}
