import { useState } from 'react'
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
  CalendarDays,
  Target,
  Coins,
} from 'lucide-react'
import { month, shift, today, endOf, round, sum, newPot, newAsset, type Pot } from './model.ts'
import { ledger, contribution, targetDate } from './finance.ts'
import { Section, Chart, Empty, Row, Select, Money, Add, dateLabel, useApp, more, Metrics } from './ui.tsx'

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
      </small>
    </button>
  )
}
export function Dashboard() {
  const { data, go, examples } = useApp()
  const { plan } = data
  const book = ledger(plan)
  const now = today()
  const snap = book.snapshot(now)
  const m = book.budget(month(now), true)
  const [range, set] = useState('12 Monate')
  const count = parseInt(range)
  const dates = Array.from({ length: count }, (_, i) =>
    i === count - 1 ? now : endOf(shift(now, i - count + 1)),
  )
  const history = dates.map((d) => book.snapshot(d).net)
  const due = Array.from({ length: 3 }, (_, i) => book.events(month(shift(now, i)), true))
    .flat()
    .filter((e) => !e.booked && e.date >= now)
    .slice(0, 4)
  const emergency = sum(
    plan.pots.filter((p) => p.emergency),
    (p) => snap.pots.get(p.id) ?? 0,
  )
  const bound = snap.bound
  const stats = [
    ['Einnahmen', m.income, ArrowDownLeft],
    ['Fixkosten', m.fixed, ArrowUpRight],
    ['Sparrate', m.saving, PiggyBank],
    ['Frei verfügbar', m.free, Wallet],
  ] as const
  const blank =
    !plan.assets.length &&
    !plan.payments.length &&
    !plan.loans.length &&
    !plan.jobs.length &&
    !plan.retirement.length
  return (
    <>
      <div className="hero">
        <div className="heroLabel">Nettovermögen</div>
        <div className="heroTotal">
          <Money value={snap.net} />
        </div>
        <div className="heroDetails">
          {(
            [
              ['Guthaben', snap.cash, Wallet],
              ['Anlagen', snap.assets, ChartNoAxesCombined],
              ['Offene Kredite', snap.debt, Landmark],
            ] as const
          ).map(([label, v, Icon]) => (
            <button key={label} onClick={() => go(label === 'Offene Kredite' ? 'Kredite' : 'Vermögen')}>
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
      <div className="sectionHead monthly">
        <h2>Monatsübersicht</h2>
        <small>{dateLabel(now, { month: 'long', year: 'numeric' })}</small>
      </div>
      <div className="stats">
        {stats.map(([label, value, Icon], i) => (
          <button
            key={label}
            className="card stat"
            onClick={() => go(i === 2 ? 'Spartöpfe' : 'Haushaltsbuch')}
          >
            <span className="statLabel">
              <span className={'symbol s' + i}>
                <Icon />
              </span>
              {label}
            </span>
            <strong>
              <Money value={value} negative={i === 1 && value > 0} />
            </strong>
          </button>
        ))}
      </div>
      <div className="dashboardGrid">
        <Section
          title="Vermögensentwicklung"
          tools={
            !blank && (
              <Select
                label="Zeitraum"
                value={range}
                set={set}
                options={['3 Monate', '6 Monate', '12 Monate', '24 Monate']}
              />
            )
          }
        >
          {blank ? (
            <div className="start">
              <span className="symbol">
                <ChartNoAxesCombined />
              </span>
              <h3>Dein Vermögensverlauf</h3>
              <p>Lege dein erstes Guthaben an, um die Entwicklung zu sehen.</p>
              <div className="tools">
                <Add kind="assets" item={newAsset()} />
                <button onClick={examples}>Beispieldaten ansehen</button>
              </div>
            </div>
          ) : (
            <Chart dates={dates} series={[{ name: 'Nettovermögen', values: history }]} />
          )}
        </Section>
        <Section
          title="Kommende Zahlungen"
          tools={
            <button className="link" onClick={() => go('Finanzkalender')}>
              Kalender <ArrowRight />
            </button>
          }
        >
          {due.map((e, i) => (
            <Row
              key={i}
              title={e.name}
              icon={<PaymentIcon category={e.category} />}
              detail={dateLabel(e.date) + (e.status === 'Bestätigt' ? '' : ' · ' + e.status)}
              amount={e.flow}
              click={() => go('Finanzkalender')}
            />
          ))}
          {!due.length && (
            <Empty text="Keine Zahlungen in den nächsten drei Monaten.">
              <button onClick={() => go('Finanzkalender')}>
                <CalendarDays />
                Zahlung planen
              </button>
            </Empty>
          )}
        </Section>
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
          {!plan.pots.length && (
            <Empty text="Dein erstes Sparziel">
              <Add item={newPot()} kind="pots" />
            </Empty>
          )}
        </Section>
        <Section
          title="Vermögensübersicht"
          tools={
            <button className="link" onClick={() => go('Vermögen')}>
              Details <ArrowRight />
            </button>
          }
        >
          {(
            [
              ['Gesamtvermögen', snap.cash + snap.assets + snap.pensionCapital, Coins],
              ['Vorsorgevermögen', snap.pensionCapital, Landmark],
              ['Verfügbares Guthaben', round(snap.cash - bound), Wallet],
              ['Notgroschen', emergency, ShieldCheck],
              ['Zweckgebunden', bound, Target],
            ] as const
          ).map(([name, value, Icon]) => (
            <Row
              key={name}
              title={name}
              detail=""
              amount={value}
              icon={
                <span className="symbol">
                  <Icon />
                </span>
              }
            />
          ))}
          {snap.cash - bound < data.reserve && (
            <p className="notice">
              Die Mindestreserve von <Money value={data.reserve} /> ist unterschritten.
            </p>
          )}
        </Section>
      </div>
    </>
  )
}
export function Assets() {
  const { data, edit } = useApp()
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
          <Row
            key={a.id}
            title={a.name}
            icon={
              <span className="symbol" style={{ color: a.color }}>
                <Wallet />
              </span>
            }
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
        ))}
      </Section>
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
          ['Monatliche Einzahlung', sum(pots, (p) => contribution(p, month(today())))],
        ]}
      />
      <Section title="Meine Sparziele" tools={<Add kind="pots" item={newPot()} />}>
        <p>
          Spartöpfe teilen dein Guthaben auf. Erfasse die Einzahlung hier einmalig als Sparrate. Aktualisiere
          den aktuellen Betrag bei Bedarf.
        </p>
        {pots.map((p) => (
          <Goal key={p.id} pot={p} />
        ))}
      </Section>
    </>
  )
}
