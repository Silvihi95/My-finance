import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  BookOpen,
  Wallet,
  CalendarDays,
  PiggyBank,
  Landmark,
  CarFront,
  ChartNoAxesCombined,
  GitCompareArrows,
  BriefcaseBusiness,
  Settings2,
  Eye,
  EyeOff,
  Moon,
  Sun,
  Plus,
  X,
  ShieldCheck,
  Menu,
  CalendarRange,
  ShieldPlus,
  FileText,
  Target,
  ShoppingBag,
  Printer,
} from 'lucide-react'
import { type Data, empty, today, newPayment, planningDay } from './model.ts'
import { context, type Editor, dateLabel } from './ui.tsx'
import { Dashboard, Assets, Pots } from './dashboard.tsx'
import { Calendar, Book, Business } from './book.tsx'
import { Loans, Cars } from './calculators.tsx'
import { Forecast, Scenarios } from './planning.tsx'
import { Year } from './year.tsx'
import { Pension } from './pension.tsx'
import { Contracts } from './contracts.tsx'
import { Milestones, Purchases } from './goals.tsx'
import { Reports } from './reports.tsx'
import { Modal } from './ui.tsx'
import { Settings } from './settings.tsx'
import { EditorDialog } from './editor.tsx'
import { demo } from './demo.ts'
import { read, save, validate } from './storage.ts'
import '@fontsource-variable/inter/wght.css'
import './style.css'

import { VariableExpenses } from './variable.tsx'
import { Emergency } from './emergency.tsx'
const pages = {
  Übersicht: [LayoutDashboard, Dashboard],
  Haushaltsbuch: [BookOpen, Book],
  'Variable Ausgaben': [ShoppingBag, VariableExpenses],
  Vermögen: [Wallet, Assets],
  Spartöpfe: [PiggyBank, Pots],
  Notgroschen: [ShieldCheck, Emergency],
  Finanzkalender: [CalendarDays, Calendar],
  Kredite: [Landmark, Loans],
  Autokauf: [CarFront, Cars],
  Finanzprognose: [ChartNoAxesCombined, Forecast],
  Jahresplanung: [CalendarRange, Year],
  Altersvorsorge: [ShieldPlus, Pension],
  Szenarien: [GitCompareArrows, Scenarios],
  Nebengewerbe: [BriefcaseBusiness, Business],
  Einstellungen: [Settings2, Settings],
  Verträge: [FileText, Contracts],
  Meilensteine: [Target, Milestones],
  Anschaffungen: [ShoppingBag, Purchases],
  Berichte: [Printer, Reports],
} as const
type Page = keyof typeof pages
const groups: [string, Page[]][] = [
  [
    'Finanzen',
    [
      'Übersicht',
      'Haushaltsbuch',
      'Variable Ausgaben',
      'Vermögen',
      'Spartöpfe',
      'Notgroschen',
      'Finanzkalender',
    ],
  ],
  ['Planung', ['Jahresplanung', 'Finanzprognose', 'Altersvorsorge', 'Szenarien', 'Kredite', 'Autokauf']],
  ['Weitere', ['Nebengewerbe', 'Einstellungen']],
]
function App({ initial }: { initial: Data }) {
  const [data, set] = useState(initial)
  const [real, keep] = useState(initial)
  const [page, navigate] = useState<Page>('Übersicht')
  const [editor, edit] = useState<Editor>()
  const [quick, showQuick] = useState(false)
  const [expanded, expand] = useState(false)
  const [active, selectScenario] = useState('')
  const [menu, showMenu] = useState(false)
  const drawer = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!menu) return
    const previous = document.activeElement as HTMLElement
    const close = () => showMenu(false)
    drawer.current?.querySelector('button')?.focus()
    const size = window.matchMedia('(min-width:1001px)')
    size.addEventListener('change', close)
    return () => {
      size.removeEventListener('change', close)
      previous?.focus()
    }
  }, [menu])
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [page])
  const [error, warn] = useState('')
  const [waiting, ready] = useState<ServiceWorker | null>(null)
  const [day, setDay] = useState(today())
  useEffect(() => {
    const handle = setInterval(() => setDay(today()), 30000)
    return () => clearInterval(handle)
  }, [])
  useEffect(() => {
    if (!import.meta.env.PROD || !navigator.serviceWorker) return
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        ready(reg.waiting)
        reg.onupdatefound = () => {
          const worker = reg.installing
          if (worker)
            worker.onstatechange = () => {
              if (worker.state === 'installed' && navigator.serviceWorker.controller) ready(worker)
            }
        }
      })
      .catch(() => warn('Offline-Modus konnte nicht eingerichtet werden.'))
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', data.dark)
  }, [data.dark])
  function go(p: string) {
    navigate(p as Page)
    showMenu(false)
    window.scrollTo(0, 0)
  }
  function update(next: Data) {
    set(next)
    if (next.demo) return
    keep(next)
    save(next).catch(() => warn('Speichern fehlgeschlagen. Bitte exportiere deine Daten.'))
  }
  function examples() {
    set(
      data.demo
        ? real
        : {
            ...demo(),
            dark: data.dark,
            private: data.private,
            chart: data.chart,
            startDate: data.startDate,
            asOf: data.asOf,
          },
    )
    selectScenario('')
    go('Übersicht')
  }
  const View = pages[page][1]
  const nav = (p: Page) => {
    const Icon = pages[p][0]
    return (
      <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => go(p)}>
        <Icon />
        {p}
      </button>
    )
  }
  return (
    <context.Provider value={{ data, update, edit, go, examples, active, selectScenario }}>
      {menu && <button className="scrim" aria-label="Menü schließen" onClick={() => showMenu(false)} />}
      <aside
        ref={drawer}
        className={menu ? 'open' : ''}
        onKeyDown={(e) => {
          if (e.key === 'Escape') showMenu(false)
        }}
      >
        <div className="brand">
          <img src="./icon-192.png" alt="" />
          MyFinance
          <button className="mobile icon" aria-label="Menü schließen" onClick={() => showMenu(false)}>
            <X />
          </button>
        </div>
        <nav aria-label="Hauptmenü">
          {groups.map(([group, items]) => (
            <div key={group}>
              <small>{group}</small>
              {items.map(nav)}
            </div>
          ))}
          <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
            Weitere Funktionen
          </button>
          {expanded && (['Verträge', 'Meilensteine', 'Anschaffungen', 'Berichte'] as Page[]).map(nav)}
        </nav>
        <div className="local">
          <ShieldCheck />
          Lokal gespeichert
        </div>
      </aside>
      <main inert={menu}>
        <header>
          <button className="mobile icon" aria-label="Menü öffnen" onClick={() => showMenu(true)}>
            <Menu />
          </button>
          <div className="grow">
            <h1 ref={heading} tabIndex={-1}>
              {page}
            </h1>
            <small>
              {dateLabel(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{' '}
              {' · Planung ab ' + dateLabel(data.startDate)}
            </small>
          </div>
          <button
            className="icon"
            aria-label={data.private ? 'Beträge anzeigen' : 'Beträge ausblenden'}
            onClick={() => update({ ...data, private: !data.private })}
          >
            {data.private ? <EyeOff /> : <Eye />}
          </button>
          <button
            className="icon"
            aria-label={data.dark ? 'Hellmodus' : 'Dunkelmodus'}
            onClick={() => update({ ...data, dark: !data.dark })}
          >
            {data.dark ? <Sun /> : <Moon />}
          </button>
          <button className="primary quick" aria-label="Neue Buchung" onClick={() => showQuick(true)}>
            <Plus />
            <span>Neue Buchung</span>
          </button>
        </header>
        {error && <p role="alert">{error}</p>}
        {!data.demo &&
          data.reminder > 0 &&
          (!data.lastBackup || Date.parse(day) - Date.parse(data.lastBackup) >= data.reminder * 86400000) && (
            <div className="notice tools">
              Zeit für eine Datensicherung<button onClick={() => go('Einstellungen')}>Zur Sicherung</button>
            </div>
          )}
        {waiting && (
          <button
            onClick={() => {
              navigator.serviceWorker.oncontrollerchange = () => location.reload()
              waiting.postMessage('update')
            }}
          >
            Update installieren
          </button>
        )}
        {data.demo && (
          <div className="notice tools">
            Fiktive Beispieldaten <button onClick={examples}>Beispiele verlassen</button>
          </div>
        )}
        <View />
      </main>
      <nav inert={menu} className="bottom" aria-label="Schnellzugriff">
        {(['Übersicht', 'Haushaltsbuch', 'Finanzkalender', 'Szenarien'] as Page[]).map(nav)}
        <button onClick={() => showMenu(true)}>
          <Menu />
          Mehr
        </button>
      </nav>
      {editor && <EditorDialog editor={editor} close={() => edit(undefined)} />}
      {quick && (
        <Modal title="Neue Buchung" close={() => showQuick(false)}>
          <div className="quickGrid">
            {(['Ausgabe', 'Einnahme', 'Rücklage', 'Umbuchung'] as const).map((type) => (
              <button
                key={type}
                onClick={() => {
                  showQuick(false)
                  edit({
                    kind: 'payments',
                    item: { ...newPayment(), date: planningDay(data), type, fixed: type === 'Ausgabe' },
                  })
                }}
              >
                {type === 'Rücklage' ? 'Sparrate' : type}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </context.Provider>
  )
}
const root = createRoot(document.getElementById('root')!)
read()
  .then((raw) => root.render(<App initial={raw ? validate(raw) : empty()} />))
  .catch(() =>
    root.render(
      <p role="alert">
        Lokale Daten konnten nicht geladen werden. Bitte prüfe den Browserspeicher und lade die Seite erneut.
      </p>,
    ),
  )
