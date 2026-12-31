import { Trends, BudgetRing } from './insights.tsx'
import { Milestones } from './goals.tsx'
import { notice } from './contracts.tsx'
import { Reconcile } from './monthly.tsx'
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
  newAsset,
  type Pot,
} from './model.ts'
import { ledger, forecast, targetDate } from './finance.ts'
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
export function Goal({ pot }: { pot: Pot }) {
  const { edit, data } = useApp()
  const amount = ledger(data.plan).snapshot(today()).pots.get(pot.id) ?? pot.amount
  const account = data.plan.assets.find((a) => a.id === pot.account)
  const percent = Math.min(100, Math.floor((amount / pot.target) * 100))
  const date = targetDate({ ...pot, amount })
  const monthly = potRate(pot, month(today()), amount)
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
export function Dashboard() {
  const { data, go, examples, update } = useApp()
  const [settings, configure] = useState(false)
  const { plan } = data
  const book = ledger(plan)
  const now = today()
  const snap = book.snapshot(now)
  const m = book.budget(month(now), true)
  const projected = forecast(plan, 12).at(-1)!
  const due = Array.from({ length: 12 }, (_, i) => book.events(month(shift(now, i)), true))
    .flat()
    .filter((e) => e.date >= now && !e.booked)
  const bonuses = due
    .filter((e) => e.flow > 0 && e.category !== 'Rente' && (e.interval !== 'Monatlich' || e.source === 'job'))
    .slice(0, 4)
  const deadlines = plan.payments
    .filter((p) => notice(p) >= now && notice(p) <= shift(now, 3))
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
        a.date <= now &&
        (!a.end || a.end > now || (!a.booked && a.end > a.bookedUntil)),
    ),
    (a) => a.amount,
  )
  const stats = [
    ['Einnahmen', m.income, ArrowDownLeft],
    ['Fixkosten', m.fixed, ArrowUpRight],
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
    Vermögen: (
      <div className="hero">
        <div className="heroLabel">Nettovermögen</div>
        <button className="heroTotal" onClick={() => go('Vermögen')}>
          <Money value={snap.net} />
        </button>
        <div className="heroDetails">
          {(
            [
              ['Guthaben', snap.cash, Wallet, 'Vermögen'],
              ['Anlagen', snap.assets, ChartNoAxesCombined, 'Vermögen'],
              ['Offene Kredite', snap.debt, Landmark, 'Kredite'],
            ] as const
          ).map(([label, v, Icon, page]) => (
            <button key={label} onClick={() => go(page)}>
              <small>
                <Icon />
                {label}
              </small>
              <b>
                <Money value={v} />
              </b>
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
              onClick={() => go(i === 3 ? 'Spartöpfe' : 'Haushaltsbuch')}
            >
              <span className="statLabel">
                <span className={'symbol s' + [0, 1, 1, 2, 0, 3][i]}>
                  <Icon />
                </span>
                {label}
              </span>
              <strong>
                <Money value={value} negative={(i === 1 || i === 2) && value > 0} />
              </strong>
            </button>
          ))}
        </div>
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
        {plan.assets
          .filter((a) => a.type === 'Guthaben')
          .map((a) => (
            <Row
              key={a.id}
              title={a.name}
              detail={a.accountType + ' · ' + a.purpose}
              amount={snap.balances.get(a.id) ?? 0}
              icon={<AccountIcon asset={a} />}
              click={() => go('Vermögen')}
            />
          ))}
        {snap.balances.has('') && (
          <Row
            title="Ohne Zuordnung"
            detail="Buchungen"
            amount={snap.balances.get('')}
            click={() => go('Vermögen')}
          />
        )}
        {!plan.assets.some((a) => a.type === 'Guthaben') && <Add kind="assets" item={newAsset()} />}
        <Row title="Gesamtvermögen" detail="" amount={snap.net + snap.debt} click={() => go('Vermögen')} />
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
        <div className="savingPair">
          <button onClick={() => go('Spartöpfe')}>
            <small>Heute</small>
            <strong>
              <Money value={snap.savings} />
            </strong>
          </button>
          <button onClick={() => go('Finanzprognose')}>
            <small>In 12 Monaten · Schätzung</small>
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
            <Add kind="assets" item={newAsset()} />
            <button onClick={examples}>Beispieldaten ansehen</button>
          </div>
        </div>
      </Section>
    ) : (
      <Trends plan={plan} />
    ),
    Budgetverteilung: <BudgetRing plan={plan} m={month(now)} />,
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
            detail={'Kündigung bis ' + dateLabel(notice(p))}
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
          <Goal key={p.id} pot={p} />
        ))}
        {!plan.pots.length && <Add kind="pots" item={newPot()} />}
      </Section>
    ),
    Meilensteine: <Milestones compact />,
  }
  return (
    <>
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
  const now = today()
  const book = ledger(plan)
  const snap = book.snapshot(now)
  const stock = sum(
    plan.assets.filter(
      (a) =>
        (a.type === 'Aktien' || a.type === 'Wertpapierdepot') &&
        a.date <= now &&
        (!a.end || a.end > now || (!a.booked && a.end > a.bookedUntil)),
    ),
    (a) => a.amount,
  )
  return (
    <>
      <Metrics
        items={[
          ['Gesamtvermögen', snap.cash + snap.assets + snap.pensionCapital],
          ['Nettovermögen', snap.net],
          ['Verfügbares Guthaben', snap.available],
          ['Vorsorgevermögen', snap.pensionCapital],
          ['Aktien', stock],
          ['Sonstige Anlagen', snap.assets - stock],
          ['Guthaben', snap.cash],
          ['Offene Kredite', -snap.debt],
        ]}
      />
      <Section title="Konten und Vermögenswerte" tools={<Add kind="assets" item={newAsset()} />}>
        <p>
          Jedes Konto hat einen eigenen Stichtag. Beträge ohne Zuordnung erscheinen bei mehreren Konten
          separat.
        </p>
        {snap.balances.has('') && (
          <Row title="Ohne Zuordnung" detail="Buchungen ohne Konto" amount={snap.balances.get('')} />
        )}
        {plan.assets.map((a) => (
          <div key={a.id}>
            <Row
              key={a.id}
              title={a.name}
              icon={<AccountIcon asset={a} />}
              amount={
                a.type === 'Guthaben'
                  ? (snap.balances.get(a.id) ?? 0)
                  : a.date > now || (a.end && a.end <= now && (a.booked || a.end <= a.bookedUntil))
                    ? 0
                    : a.amount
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
                dateLabel(a.date) +
                (a.end ? ' · Verkauf ' + dateLabel(a.end) : '') +
                (a.growth ? ' · ' + a.growth.toLocaleString('de-DE') + ' % p. a.' : '')
              }
              click={() => edit({ kind: 'assets', item: a })}
            >
              {a.type === 'Guthaben' && snap.balances.get(a.id) !== snap.freeBalances.get(a.id) && (
                <small>
                  Frei <Money value={snap.freeBalances.get(a.id) ?? 0} />
                </small>
              )}
              {more}
            </Row>
            {a.type === 'Guthaben' && a.date <= now && (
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
  const snap = ledger(data.plan).snapshot(today())
  return (
    <>
      <Metrics
        items={[
          [
            'Notgroschen',
            sum(
              pots.filter((p) => p.emergency),
              (p) => snap.pots.get(p.id) ?? 0,
            ),
          ],
          [
            'Zweckgebunden',
            sum(
              pots.filter((p) => !p.emergency),
              (p) => snap.pots.get(p.id) ?? 0,
            ),
          ],
          ['Monatliche Einzahlung', ledger(data.plan).budget(month(today()), true).saving],
        ]}
      />
      <Section title="Meine Sparziele" tools={<Add kind="pots" item={newPot()} />}>
        <p>
          Spartöpfe teilen das Guthaben auf. Bei einer verknüpften Sparbuchung zählt deren Betrag statt der
          regulären Topfrate.
        </p>
        {pots.map((p) => (
          <Goal key={p.id} pot={p} />
        ))}
      </Section>
    </>
  )
}
