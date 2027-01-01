import {
  budgetDetail,
  balanceDetail,
  potDetail,
  potBalance,
  savingsForecast,
  type Balance,
} from './details.ts'
import { planningDay, netSale, saleBooked } from './model.ts'
import { Trends, BudgetRing } from './insights.tsx'
import { Milestones } from './goals.tsx'
import { notice } from './contracts.tsx'
import { Reconcile } from './monthly.tsx'
import { UnassignedBookings } from './unassigned.tsx'
import { ForecastWarnings, useAccountDetails, ReserveWarning, ReserveOverview } from './accounts.tsx'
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
import { Section, Modal, Empty, Row, Money, Add, dateLabel, useApp, more } from './ui.tsx'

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
export function Goal({ pot, snap, asOf }: { pot: Pot; snap: Balance; asOf: string }) {
  const amount = potBalance(snap, pot)
  const missing = snap.emergencyShortfalls.get(pot.id)
  const { data } = useApp()
  const account = data.plan.assets.find((a) => a.id === pot.account)
  const percent = Math.min(100, Math.floor((amount / pot.target) * 100))
  const date = targetDate({ ...pot, amount })
  const monthly = potRate(pot, month(asOf), snap.pots.get(pot.id) ?? 0)
  return (
    <MetricButton className="goal" item={[pot.name, amount, potDetail(snap, pot, asOf)]}>
      <span className="symbol">
        {pot.emergency ? <ShieldCheck /> : pot.name === 'Urlaub' ? <Plane /> : <Target />}
      </span>
      <span className="grow">
        <b>{pot.name}</b>
        <small>
          <Money value={amount} /> / <Money value={pot.target} /> {account && ' · ' + account.name}
          {pot.additionalAccounts?.length ? ' + ' + pot.additionalAccounts.length + ' Konten' : ''}
        </small>
        <progress value={percent} max={100} aria-label={'Fortschritt ' + pot.name} />
      </span>
      <b>{percent} %</b>
      {missing && (
        <small className="wide negative">
          Unterdeckung <Money value={missing} />
        </small>
      )}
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
    </MetricButton>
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
function SavingsByAccount({ row }: { row: import('./details.ts').Month }) {
  const shares = row.savingByAccount
  const { data } = useApp()
  const { plan } = data
  return (
    <details>
      <summary>Sparraten nach Banken</summary>
      {[...shares].map(([key, v]) => {
        const a = plan.assets.find((a) => a.id === key)
        return (
          <MetricButton
            key={key}
            className="row"
            item={[
              a?.name || 'Ohne Konto',
              v,
              {
                add: {
                  type: 'Rücklage',
                  category: 'Sparrate',
                  destination: key,
                  interval: 'Einmalig',
                  date: row.date,
                  fixed: false,
                },
                subtitle: month(row.date),
                groups: [
                  { title: 'Sparraten', lines: row.lines.saving.filter((e) => e.destination === key) },
                ],
              },
            ]}
          />
        )
      })}
    </details>
  )
}
import { Metrics, MetricButton } from './metricDialog.tsx'
import { SpendingCard } from './variable.tsx'
export function Dashboard() {
  const { data, go, examples, update } = useApp()
  const [settings, configure] = useState(false)
  const { plan } = data
  const projectedPlan = outlookPlan(plan, data.outlook)
  const book = ledger(projectedPlan)
  const now = planningDay(data)
  const { snap, date, known, projected: isProjected } = atDate(data)
  const balancePlan = isProjected ? projectedPlan : plan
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
    ['Einnahmen', m.income, ArrowDownLeft, 'income'],
    ['Fixkosten', m.fixed - m.credit, ArrowUpRight, 'fixed'],
    ['Kreditraten', m.credit, Landmark, 'credit'],
    ['Variabel', m.variable, ShoppingBasket, 'variable'],
    ['Sparrate', m.saving, PiggyBank, 'saving'],
    ['Sparpotenzial', m.potential, Target, 'potential'],
    ['Frei verfügbar', m.free, Wallet, 'free'],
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
        <MetricButton
          className="heroTotal"
          item={['Nettovermögen', snap.net, balanceDetail(balancePlan, snap, date, 'net')]}
        >
          {known ? <Money value={snap.net} /> : 'Kein Bestand'}
        </MetricButton>
        <div className="heroDetails">
          {(
            [
              ['Guthaben', snap.cash, Wallet, 'cash'],
              ['Anlagen', snap.assets, ChartNoAxesCombined, 'assets'],
              ['Offene Kredite', snap.debt, Landmark, 'debt'],
            ] as const
          ).map(([label, v, Icon, key]) => (
            <MetricButton
              key={label}
              className=""
              item={[
                label,
                v,
                key === 'cash'
                  ? () => details.show(null, month(date), true)
                  : balanceDetail(balancePlan, snap, date, key),
              ]}
            >
              <small>
                <Icon />
                {label}
              </small>
              <b>{known ? <Money value={v} /> : '–'}</b>
            </MetricButton>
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
          {stats.map(([label, value, Icon, key], i) => (
            <MetricButton
              key={label}
              className="card stat"
              item={[label, value, budgetDetail([m], key, i >= 1 && i <= 3 ? -1 : 1)]}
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
            </MetricButton>
          ))}
        </div>
        {m.wealthPurchases > 0 && (
          <MetricButton
            className="row"
            item={[wealthTitle, -m.wealthPurchases, budgetDetail([m], 'wealth')]}
          />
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
                !data.actual && !data.asOf && 'Monatsende',
                a.date > date ? 'Geplant ab ' + dateLabel(a.date) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={data.actual || data.asOf ? snap.balances.get(a.id) : m.balances.get(a.id)}
              icon={<AccountIcon asset={a} />}
              click={() => details.show(a, month(date), Boolean(data.actual || data.asOf))}
            />
          ))}
        <UnassignedBookings />
        {!plan.assets.some((a) => a.type === 'Guthaben') && (
          <Add kind="assets" item={{ ...newAsset(), date: planningDay(data) }} />
        )}
        <MetricButton
          className="row"
          item={['Gesamtvermögen', snap.gross, balanceDetail(balancePlan, snap, date, 'gross')]}
        />
        <MetricButton
          className="row"
          item={['Wertpapiere', stock, balanceDetail(balancePlan, snap, date, 'stock')]}
        />
        <MetricButton
          className="row"
          item={[
            'Altersvorsorge',
            snap.pensionCapital,
            balanceDetail(balancePlan, snap, date, 'pensionCapital'),
          ]}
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
        <SavingsByAccount row={m} />
        <div className="savingPair">
          <MetricButton
            className=""
            item={['Aktuelle Ersparnisse', snap.savings, balanceDetail(balancePlan, snap, date, 'savings')]}
          >
            <small>{data.actual ? 'Heute' : dateLabel(date)}</small>
            <strong>
              <Money value={snap.savings} />
            </strong>
          </MetricButton>
          <MetricButton
            className=""
            item={[
              'Ersparnisprognose',
              projected.savings,
              { build: () => savingsForecast(projectedPlan, timeline.rows) },
            ]}
          >
            <small>Zum {dateLabel(projected.date)} · Schätzung</small>
            <strong>
              <Money value={projected.savings} />
            </strong>
          </MetricButton>
        </div>
        <MetricButton
          className="row"
          item={[
            'Frei verfügbare Rücklagen',
            snap.freeSavings,
            balanceDetail(balancePlan, snap, date, 'freeSavings'),
          ]}
        />
        <MetricButton
          className="row"
          item={[
            'Langfristiger Vermögensaufbau',
            snap.locked + stock + snap.pensionCapital,
            balanceDetail(balancePlan, snap, date, 'longTerm'),
          ]}
        />
        <MetricButton
          className="row"
          item={['Zweckgebunden', snap.bound, balanceDetail(balancePlan, snap, date, 'bound')]}
        />
        <MetricButton
          className="row"
          item={['Notgroschen', snap.emergency, balanceDetail(balancePlan, snap, date, 'emergency')]}
        />
        <button className="link" onClick={() => go('Notgroschen')}>
          Notgroschen öffnen <ArrowRight />
        </button>
        <MetricButton
          className="row"
          item={['Verfügbares Guthaben', snap.available, balanceDetail(balancePlan, snap, date, 'available')]}
        />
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
          <Goal key={p.id} pot={p} snap={snap} asOf={date} />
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
      {!timeline.rows.some((r) => r.date === date) && <ReserveWarning snap={snap} date={date} />}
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
  const { snap, date, known, projected: isProjected } = atDate(data)
  const balancePlan = isProjected ? outlookPlan(plan, data.outlook) : plan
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
      <ReserveWarning snap={snap} date={date} />
      {details.dialog}
      <ForecastWarnings rows={[planForecast(data, 1)[0]]} />
      {!known && <p>Am gewählten Stichtag ist noch kein Anfangsbestand erfasst.</p>}
      {known && (
        <Metrics
          items={[
            ['Gesamtvermögen', snap.gross, balanceDetail(balancePlan, snap, date, 'gross')],
            ['Nettovermögen', snap.net, balanceDetail(balancePlan, snap, date, 'net')],
            ['Verfügbares Guthaben', snap.available, balanceDetail(balancePlan, snap, date, 'available')],
            [
              'Vorsorgevermögen',
              snap.pensionCapital,
              balanceDetail(balancePlan, snap, date, 'pensionCapital'),
            ],
            ['Aktien', stock, balanceDetail(balancePlan, snap, date, 'stock')],
            ['Sonstige Anlagen', snap.assets - stock, balanceDetail(balancePlan, snap, date, 'other')],
            ['Guthaben', snap.cash, () => details.show(null, month(date), true)],
            ['Offene Kredite', -snap.debt, balanceDetail(balancePlan, snap, date, 'debt', -1)],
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
                (a.end
                  ? ' · ' +
                    (saleBooked(a) ? 'Verkauf gebucht' : 'Verkauf · Schätzung') +
                    ' ' +
                    dateLabel(a.end)
                  : '') +
                (a.growth ? ' · ' + a.growth.toLocaleString('de-DE') + ' % p. a.' : '')
              }
              click={() =>
                a.type === 'Guthaben' ? details.show(a, month(date), true) : edit({ kind: 'assets', item: a })
              }
            >
              {a.type === 'Guthaben' && snap.balances.get(a.id) !== snap.freeBalances.get(a.id) && (
                <small>
                  Frei <Money value={snap.freeBalances.get(a.id) ?? 0} />
                </small>
              )}
              {a.end && (
                <small>
                  Netto <Money value={netSale(a)} />
                </small>
              )}
              {more}
            </Row>
            {snap.shortfalls.has(a.id) && (
              <p role="alert">
                Rücklagen übersteigen den Kontostand um <Money value={snap.shortfalls.get(a.id)!} />
              </p>
            )}
            {a.type !== 'Guthaben' && !a.end && (
              <button className="link" onClick={() => edit({ kind: 'assets', item: a })}>
                Verkauf planen
              </button>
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
  const { data, go } = useApp()
  const { pots } = data.plan
  const { snap, date, projected: isProjected } = atDate(data)
  const balancePlan = isProjected ? outlookPlan(data.plan, data.outlook) : data.plan
  const monthly = planForecast(data, 1)
  return (
    <>
      <ReserveWarning snap={snap} date={date} />
      <ReserveOverview snap={snap} date={date} estimated={isProjected} />
      <button className="link" onClick={() => go('Notgroschen')}>
        Notgroschen öffnen <ArrowRight />
      </button>
      <Metrics
        items={[
          ['Notgroschen', snap.emergency, balanceDetail(balancePlan, snap, date, 'emergency')],
          ['Zweckgebunden', snap.bound, balanceDetail(balancePlan, snap, date, 'bound')],
          ['Monatliche Einzahlung', monthly[0].saving, budgetDetail(monthly, 'saving')],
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
          <Goal key={p.id} pot={p} snap={snap} asOf={date} />
        ))}
      </Section>
    </>
  )
}
