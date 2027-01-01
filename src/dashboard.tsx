import { planningDay } from './model.ts'
import { Trends, BudgetRing } from './insights.tsx'
import { Milestones } from './goals.tsx'
import { notice } from './contracts.tsx'
import { Reconcile } from './monthly.tsx'
import { UnassignedBookings } from './unassigned.tsx'
import { ForecastWarnings, useAccountDetails } from './accounts.tsx'
import { wealthTitle } from './funding.ts'
import { potRate } from './savings.ts'
import { useState, type ReactNode } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  Wallet,
  Landmark,
  ChartNoAxesCombined,
  PiggyBank,
  ShieldCheck,
  CarFront,
  University,
  House,
  ReceiptText,
  ShoppingBasket,
  Zap,
  Plane,
  ArrowUp,
  ArrowDown,
  Target,
  Coins,
} from 'lucide-react'
import {
  month,
  shift,
  today,
  sum,
  sections,
  type DashboardSection,
  type Asset,
  newPot,
  newPayment,
  newAsset,
  type Pot,
} from './model.ts'
import { ledger, targetDate, atDate, monthTimeline, outlookPlan, planForecast, isSalary } from './finance.ts'
import { Section, Modal, Empty, Row, Money, Add, dateLabel, useApp, more, Metrics } from './ui.tsx'

const icons: Record<string, typeof House> = {
  Miete: House,
  Auto: CarFront,
  Gehalt: Wallet,
  Studiengebühren: University,
  Versicherungen: ShieldCheck,
  Lebensmittel: ShoppingBasket,
  'Strom und Internet': Zap,
  Kreditrate: Landmark,
}
export function PaymentIcon({ category }: { category: string }) {
  const Icon = icons[category] || ReceiptText
  return (
    <span className="symbol">
      <Icon />
    </span>
  )
}
export function Goal({ pot, amount }: { pot: Pot; amount: number }) {
  const { edit, data } = useApp()
  const account = data.plan.assets.find((a) => a.id === pot.account)
  const percent = Math.min(100, Math.floor((amount / pot.target) * 100))
  const date = targetDate({ ...pot, amount })
  const monthly = potRate(pot, month(planningDay(data)), amount)
  return (
    <button className="goal" onClick={() => edit({ kind: 'pots', item: pot })}>
      <span className="symbol">
        {pot.emergency ? <ShieldCheck /> : pot.name === 'Urlaub' ? <Plane /> : <Target />}
      </span>
      <span className="grow">
        <b>{pot.name}</b>
        <small>
          <Money value={amount} /> / <Money value={pot.target} /> {account && ' · ' + account.name}
        </small>
        <progress value={percent} max={100} aria-label={'Fortschritt ' + pot.name} />
      </span>
      <b>{percent} %</b>
      <small className="wide">
        {percent === 100
          ? 'Ziel erreicht'
          : date
            ? 'Voraussichtlich ' + dateLabel(date)
            : 'Keine monatliche Einzahlung'}{' '}
        {pot.deadline && ' · Ziel ' + dateLabel(pot.deadline)}
        {pot.deadline && ' · ' + (date && date <= pot.deadline ? 'Rechtzeitig' : 'Ziel gefährdet')}
        {' · Rate '}
        <Money value={monthly} />
      </small>
    </button>
  )
}
function Valuation() {
  const { data, update } = useApp()
  const date = planningDay(data)
  return (
    <div className="tools valuation">
      <label>
        Vermögensstand
        <select
          value={data.actual ? 'Ist' : 'Plan'}
          onChange={(e) => update({ ...data, actual: e.target.value === 'Ist' })}
        >
          <option value="Plan">Planung</option>
          <option value="Ist">Heute · Ist</option>
        </select>
      </label>
      {!data.actual && (
        <label>
          Planungsstichtag
          <input
            type="date"
            min={data.startDate}
            max="8999-12-31"
            required
            value={date}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid) update({ ...data, asOf: e.target.value })
            }}
          />
        </label>
      )}
      <small>
        {data.actual
          ? 'Tatsächlicher Bestand · ' + dateLabel(today())
          : date > today()
            ? 'Geplanter Bestand · Schätzung'
            : 'Stand zum ' + dateLabel(date)}
      </small>
      {!data.actual && data.asOf && (
        <button onClick={() => update({ ...data, asOf: '' })}>Aktueller Planungsmonat</button>
      )}
    </div>
  )
}
function SavingsByAccount({ shares }: { shares: Map<string, number> }) {
  const { data } = useApp()
  const { plan } = data
  return (
    <details>
      <summary>Sparraten nach Banken</summary>
      {[...shares].map(([key, v]) => {
        const a = plan.assets.find((a) => a.id === key)
        return <Row key={key} title={a?.name || 'Ohne Konto'} detail={a?.bank || ''} amount={v} />
      })}
    </details>
  )
}
import { SpendingCard } from './variable.tsx'
export function Dashboard() {
  const { data, go, examples, update } = useApp()
  const [settings, configure] = useState(false)
  const { plan } = data
  const projectedPlan = outlookPlan(plan, data.outlook)
  const book = ledger(projectedPlan)
  const now = planningDay(data)
  const { snap, date, known } = atDate(data)
  const details = useAccountDetails(month(date))
  const timeline = monthTimeline(
    projectedPlan,
    Array.from({ length: 12 }, (_, i) => month(shift(now, i))),
  )
  const m = timeline.rows[0]
  const projected = timeline.rows.at(-1)!
  const due = Array.from({ length: 12 }, (_, i) => book.events(month(shift(now, i)), true))
    .flat()
    .filter((e) => e.date >= now && !e.booked)
  const bonuses = due
    .filter(
      (e) =>
        e.flow > 0 &&
        e.category !== 'Rente' &&
        (!isSalary(e) || e.additionalSalary) &&
        (e.interval !== 'Monatlich' || e.source === 'job'),
    )
    .slice(0, 4)
  const deadlines = plan.payments
    .filter((p) => notice(p, now) >= now && notice(p, now) <= shift(now, 3))
    .sort((a, b) => notice(a).localeCompare(notice(b)))
  const blank =
    !plan.assets.length &&
    !plan.payments.length &&
    !plan.loans.length &&
    !plan.jobs.length &&
    !plan.retirement.length
  const stock = sum(
    plan.assets.filter(
      (a) =>
        ['Aktien', 'Wertpapierdepot'].includes(a.type) &&
        a.date <= date &&
        (!a.end || a.end > now || (!a.booked && a.end > a.bookedUntil)),
    ),
    (a) => snap.assetBalances.get(a.id) ?? 0,
  )
  const stats = [
    ['Einnahmen', m.income, ArrowDownLeft],
    ['Fixkosten', m.fixed - m.credit, ArrowUpRight],
    ['Kreditraten', m.credit, Landmark],
    ['Variabel', m.variable, ShoppingBasket],
    ['Sparrate', m.saving, PiggyBank],
    ['Sparpotenzial', m.potential, Target],
    ['Frei verfügbar', m.free, Wallet],
  ] as const
  const move = (i: number, by: number) => {
    const order = [...data.dashboard]
    const [item] = order.splice(i, 1)
    order.splice(i + by, 0, item)
    update({ ...data, dashboard: order })
  }
  const blocks: Record<DashboardSection, ReactNode> = {
    'Variable Ausgaben': <SpendingCard month={month(now)} budget={m.consumption} />,
    Vermögen: (
      <div className="hero">
        <div className="heroLabel">Nettovermögen</div>
        <button className="heroTotal" onClick={() => go('Vermögen')}>
          {known ? <Money value={snap.net} /> : 'Kein Bestand'}
        </button>
        <div className="heroDetails">
          {(
            [
              ['Guthaben', snap.cash, Wallet, 'Vermögen'],
              ['Anlagen', snap.assets, ChartNoAxesCombined, 'Vermögen'],
              ['Offene Kredite', snap.debt, Landmark, 'Kredite'],
            ] as const
          ).map(([label, v, Icon, page]) => (
            <button key={label} onClick={() => (label === 'Guthaben' ? details.show(null) : go(page))}>
              <small>
                <Icon />
                {label}
              </small>
              <b>{known ? <Money value={v} /> : '–'}</b>
            </button>
          ))}
        </div>
      </div>
    ),
    Monatsbudget: (
      <div className="monthlyBlock">
        <div className="sectionHead monthly">
          <h2>Monatsbudget</h2>
          <small>{dateLabel(now, { month: 'long', year: 'numeric' })}</small>
        </div>
        <div className="stats">
          {stats.map(([label, value, Icon], i) => (
            <button
              key={label}
              className="card stat"
              onClick={() => go(i === 4 ? 'Spartöpfe' : i === 2 ? 'Kredite' : 'Haushaltsbuch')}
            >
              <span className="statLabel">
                <span className={'symbol s' + [0, 1, 1, 1, 2, 0, 3][i]}>
                  <Icon />
                </span>
                {label}
              </span>
              <strong>
                <Money value={value} negative={(i === 1 || i === 2 || i === 3) && value > 0} />
              </strong>
            </button>
          ))}
        </div>
        {m.wealthPurchases > 0 && (
          <Row title={wealthTitle} detail="" amount={-m.wealthPurchases} click={() => go('Haushaltsbuch')} />
        )}
      </div>
    ),
    Konten: (
      <Section
        title="Konten"
        tools={
          <button className="link" onClick={() => go('Vermögen')}>
            Alle Konten <ArrowRight />
          </button>
        }
      >
        {snap.shortfalls.size > 0 && (
          <p className="notice">Zugeordnete Rücklagen übersteigen den Kontostand. Prüfe die Spartöpfe.</p>
        )}
        {plan.assets
          .filter((a) => a.type === 'Guthaben')
          .map((a) => (
            <Row
              key={a.id}
              title={a.name}
              detail={[
                a.bank,
                a.accountType,
                a.purpose,
                a.date > date ? 'Geplant ab ' + dateLabel(a.date) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={snap.balances.get(a.id)}
              icon={<AccountIcon asset={a} />}
              click={() => details.show(a)}
            />
          ))}
        <UnassignedBookings />
        {!plan.assets.some((a) => a.type === 'Guthaben') && (
          <Add kind="assets" item={{ ...newAsset(), date: planningDay(data) }} />
        )}
        <Row title="Gesamtvermögen" detail="" amount={snap.gross} click={() => go('Vermögen')} />
        <Row title="Wertpapiere" detail="" amount={stock} click={() => go('Vermögen')} />
        <Row
          title="Altersvorsorge"
          detail=""
          amount={snap.pensionCapital}
          click={() => go('Altersvorsorge')}
        />
      </Section>
    ),
    Ersparnisse: (
      <Section
        title="Ersparnisse"
        tools={
          <button className="link" onClick={() => go('Spartöpfe')}>
            Rücklagen <ArrowRight />
          </button>
        }
      >
        <SavingsByAccount shares={m.savingByAccount} />
        <div className="savingPair">
          <button onClick={() => go('Spartöpfe')}>
            <small>{data.actual ? 'Heute' : dateLabel(date)}</small>
            <strong>
              <Money value={snap.savings} />
            </strong>
          </button>
          <button onClick={() => go('Finanzprognose')}>
            <small>Zum {dateLabel(projected.date)} · Schätzung</small>
            <strong>
              <Money value={projected.savings} />
            </strong>
          </button>
        </div>
        <Row
          title="Frei verfügbare Rücklagen"
          detail=""
          amount={snap.freeSavings}
          click={() => go('Spartöpfe')}
        />
        <Row
          title="Langfristiger Vermögensaufbau"
          detail=""
          amount={snap.locked + stock + snap.pensionCapital}
          click={() => go('Vermögen')}
        />
        <Row title="Zweckgebunden" detail="" amount={snap.bound} click={() => go('Spartöpfe')} />
        <Row title="Notgroschen" detail="" amount={snap.emergency} click={() => go('Spartöpfe')} />
        <Row title="Verfügbares Guthaben" detail="" amount={snap.available} click={() => go('Vermögen')} />
        {snap.available < data.reserve && <p className="notice">Mindestreserve unterschritten</p>}
      </Section>
    ),
    Verlauf: blank ? (
      <Section title="Vermögensentwicklung">
        <div className="start">
          <span className="symbol">
            <ChartNoAxesCombined />
          </span>
          <h3>Dein Vermögensverlauf</h3>
          <div className="tools">
            <Add kind="assets" item={{ ...newAsset(), date: planningDay(data) }} />
            <button onClick={examples}>Beispieldaten ansehen</button>
          </div>
        </div>
      </Section>
    ) : (
      <Trends plan={plan} timeline={timeline} />
    ),
    Budgetverteilung: <BudgetRing budget={m} />,
    Zahlungen: (
      <Section
        title="Kommende Zahlungen"
        tools={
          <button className="link" onClick={() => go('Finanzkalender')}>
            Kalender <ArrowRight />
          </button>
        }
      >
        {deadlines.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            detail={'Kündigung bis ' + dateLabel(notice(p, now))}
            click={() => go('Verträge')}
          />
        ))}
        {due.slice(0, 4).map((e, i) => (
          <Row
            key={i}
            title={e.name}
            icon={<PaymentIcon category={e.category} />}
            detail={dateLabel(e.date) + ' · ' + e.status}
            amount={e.flow || e.amount}
            click={() => go('Finanzkalender')}
          />
        ))}
        {!due.length && !deadlines.length && (
          <Empty text="Keine offenen Zahlungen.">
            <button onClick={() => go('Finanzkalender')}>Zahlung planen</button>
          </Empty>
        )}
      </Section>
    ),
    Sonderzahlungen: (
      <Section
        title="Sonderzahlungen"
        tools={
          <button className="link" onClick={() => go('Jahresplanung')}>
            Jahr <ArrowRight />
          </button>
        }
      >
        {bonuses.map((e, i) => (
          <Row
            key={i}
            title={e.name}
            detail={dateLabel(e.date) + ' · ' + e.status}
            amount={e.amount}
            click={() => go('Finanzkalender')}
          />
        ))}
        {!bonuses.length && <Empty text="Keine Sonderzahlungen in den nächsten 12 Monaten." />}
      </Section>
    ),
    Sparziele: (
      <Section
        title="Sparziele"
        tools={
          <button className="link" onClick={() => go('Spartöpfe')}>
            Alle Ziele <ArrowRight />
          </button>
        }
      >
        {plan.pots.slice(0, 3).map((p) => (
          <Goal key={p.id} pot={p} amount={snap.pots.get(p.id) ?? 0} />
        ))}
        {!plan.pots.length && <Add kind="pots" item={{ ...newPot(), start: planningDay(data) }} />}
      </Section>
    ),
    Meilensteine: <Milestones compact />,
  }
  return (
    <>
      <Valuation />
      <ForecastWarnings rows={timeline.rows} />
      {details.dialog}
      <div className="overview">
        {data.dashboard
          .filter((section) => !data.hidden.includes(section))
          .map((section) => (
            <div key={section} className={['Vermögen', 'Monatsbudget'].includes(section) ? 'wide' : ''}>
              {blocks[section]}
            </div>
          ))}
      </div>
      <div className="tools">
        <button onClick={() => configure(true)}>Dashboard anpassen</button>
        {!data.demo && (!blank || data.hidden.includes('Verlauf')) && (
          <button onClick={examples}>Beispieldaten ansehen</button>
        )}
      </div>
      {settings && (
        <Modal title="Dashboard anpassen" close={() => configure(false)}>
          <div className="layoutEdit">
            {data.dashboard.map((item, i) => (
              <div className="row" key={item}>
                <label className="check grow">
                  <input
                    type="checkbox"
                    checked={!data.hidden.includes(item)}
                    onChange={(e) =>
                      update({
                        ...data,
                        hidden: e.target.checked
                          ? data.hidden.filter((x) => x !== item)
                          : [...data.hidden, item],
                      })
                    }
                  />
                  {item}
                </label>
                <button
                  className="icon"
                  disabled={!i}
                  aria-label={item + ' nach oben'}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </button>
                <button
                  className="icon"
                  disabled={i === data.dashboard.length - 1}
                  aria-label={item + ' nach unten'}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </button>
              </div>
            ))}
            <button onClick={() => update({ ...data, dashboard: [...sections], hidden: [] })}>
              Standard wiederherstellen
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
const symbols = {
  Konto: Wallet,
  Sparen: PiggyBank,
  Bargeld: Coins,
  Depot: ChartNoAxesCombined,
  Haus: House,
  Auto: CarFront,
  Reise: Plane,
}
function AccountIcon({ asset }: { asset: Asset }) {
  const Icon = symbols[asset.symbol] || Wallet
  return (
    <span className="symbol" style={{ color: asset.color }}>
      <Icon />
    </span>
  )
}

export function Assets() {
  const { data, edit } = useApp()
  const [account, setAccount] = useState<Asset>()
  const { plan } = data
  const { snap, date, known } = atDate(data)
  const details = useAccountDetails(month(date))
  const now = date
  const stock = sum(
    plan.assets.filter(
      (a) =>
        (a.type === 'Aktien' || a.type === 'Wertpapierdepot') &&
        a.date <= date &&
        (!a.end || a.end > now || (!a.booked && a.end > a.bookedUntil)),
    ),
    (a) => snap.assetBalances.get(a.id) ?? 0,
  )
  return (
    <>
      <Valuation />
      {details.dialog}
      <ForecastWarnings rows={[planForecast(data, 1)[0]]} />
      {!known && <p>Am gewählten Stichtag ist noch kein Anfangsbestand erfasst.</p>}
      {known && (
        <Metrics
          items={[
            ['Gesamtvermögen', snap.gross],
            ['Nettovermögen', snap.net],
            ['Verfügbares Guthaben', snap.available],
            ['Vorsorgevermögen', snap.pensionCapital],
            ['Aktien', stock],
            ['Sonstige Anlagen', snap.assets - stock],
            ['Guthaben', snap.cash, () => details.show(null)],
            ['Offene Kredite', -snap.debt],
          ]}
        />
      )}
      <UnassignedBookings />
      <Section
        title="Konten und Vermögenswerte"
        tools={<Add kind="assets" item={{ ...newAsset(), date: planningDay(data) }} />}
      >
        <p>Der Anfangsbestand gilt vor den Buchungen am jeweiligen Kontostichtag.</p>
        {plan.assets.map((a) => (
          <div key={a.id}>
            <Row
              key={a.id}
              title={a.name}
              icon={<AccountIcon asset={a} />}
              amount={
                a.type === 'Guthaben'
                  ? snap.balances.get(a.id)
                  : a.date > now || (a.end && a.end <= now && (a.booked || a.end <= a.bookedUntil))
                    ? undefined
                    : snap.assetBalances.get(a.id)
              }
              detail={
                (a.type === 'Guthaben'
                  ? a.accountType
                  : a.type === 'Aktien'
                    ? 'Aktien'
                    : a.type === 'Anlage'
                      ? 'Sonstige Vermögenswerte'
                      : a.type) +
                ' · ' +
                (a.bank ? a.bank + ' · ' : '') +
                (a.date > date ? 'Geplant ab ' : '') +
                dateLabel(a.date) +
                (a.end ? ' · Verkauf ' + dateLabel(a.end) : '') +
                (a.growth ? ' · ' + a.growth.toLocaleString('de-DE') + ' % p. a.' : '')
              }
              click={() => (a.type === 'Guthaben' ? details.show(a) : edit({ kind: 'assets', item: a }))}
            >
              {a.type === 'Guthaben' && snap.balances.get(a.id) !== snap.freeBalances.get(a.id) && (
                <small>
                  Frei <Money value={snap.freeBalances.get(a.id) ?? 0} />
                </small>
              )}
              {more}
            </Row>
            {snap.shortfalls.has(a.id) && (
              <p role="alert">
                Rücklagen übersteigen den Kontostand um <Money value={snap.shortfalls.get(a.id)!} />
              </p>
            )}
            {a.type === 'Guthaben' && (
              <button
                className="link"
                onClick={() =>
                  edit({
                    kind: 'payments',
                    item: {
                      ...newPayment(),
                      name: 'Sparrate · ' + a.name,
                      type: 'Rücklage',
                      destination: a.id,
                      date: planningDay(data) > a.date ? planningDay(data) : a.date,
                    },
                  })
                }
              >
                Sparrate hinzufügen
              </button>
            )}
            {a.type === 'Guthaben' && a.date <= today() && (
              <button className="link" onClick={() => setAccount(a)}>
                Kontostand abgleichen
              </button>
            )}
          </div>
        ))}
      </Section>
      <Trends plan={plan} account={plan.assets.find((a) => a.type === 'Guthaben')?.id} />
      {account && <Reconcile account={account} at={today()} close={() => setAccount(undefined)} />}
    </>
  )
}
export function Pots() {
  const { data } = useApp()
  const { pots } = data.plan
  const { snap } = atDate(data)
  return (
    <>
      <Metrics
        items={[
          ['Notgroschen', snap.emergency],
          ['Zweckgebunden', snap.bound],
          ['Monatliche Einzahlung', planForecast(data, 1)[0].saving],
        ]}
      />
      {snap.shortfalls.size > 0 && (
        <p role="alert">Die Rücklagen übersteigen den Kontostand. Bitte prüfe die Zuordnung.</p>
      )}
      <Section
        title="Meine Sparziele"
        tools={<Add kind="pots" item={{ ...newPot(), start: planningDay(data) }} />}
      >
        <p>
          Spartöpfe teilen das Guthaben auf. Bei einer verknüpften Sparbuchung zählt deren Betrag statt der
          regulären Topfrate.
        </p>
        {pots.map((p) => (
          <Goal key={p.id} pot={p} amount={snap.pots.get(p.id) ?? 0} />
        ))}
      </Section>
    </>
  )
}
