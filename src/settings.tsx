import { useState } from 'react'
import { Download, Upload, Trash2, X } from 'lucide-react'
import { empty, today, categories } from './model.ts'
import { backup, restore, download } from './storage.ts'
import { Section, Select, useApp } from './ui.tsx'

export function Settings() {
  const { data, update, examples } = useApp()
  const [password, set] = useState('')
  const [category, change] = useState('')
  const [msg, message] = useState('')
  const [busy, wait] = useState(false)
  async function exportFile() {
    wait(true)
    try {
      download('MyFinance-' + today() + '.backup.json', await backup(data, password), 'application/json')
      update({ ...data, lastBackup: today() })
      message('Sicherung erstellt.')
    } catch {
      message('Sicherung fehlgeschlagen.')
    } finally {
      wait(false)
    }
  }
  async function importFile(file: File) {
    wait(true)
    try {
      const restored = await restore(await file.text(), password)
      if (confirm('Die Sicherung ersetzt alle aktuellen Daten und Einstellungen. Fortfahren?')) {
        update({ ...restored, demo: false })
        message('Daten wiederhergestellt.')
      }
    } catch {
      message('Datei oder Passwort ungültig.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="settings">
      <Section title="Kontozuordnung">
        <label>
          Standard-Girokonto
          <select
            value={data.plan.defaultAccount}
            onChange={(e) => update({ ...data, plan: { ...data.plan, defaultAccount: e.target.value } })}
          >
            <option value="">Ohne Vorauswahl</option>
            {data.plan.assets
              .filter((a) => a.type === 'Guthaben' && a.accountType === 'Girokonto')
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.bank && ' · ' + a.bank}
                </option>
              ))}
          </select>
        </label>
        <p>
          Vorauswahl für neue Einnahmen, Ausgaben und Sparraten. Bestehende Buchungen kannst du unter Vermögen
          zuordnen.
        </p>
      </Section>
      <Section title="Darstellung">
        <label>
          Planungsbeginn
          <input
            type="date"
            min="1900-01-01"
            max="8999-12-31"
            value={data.startDate}
            onChange={(e) => {
              const startDate = e.target.value
              if (e.target.validity.valid && startDate)
                update({ ...data, startDate, asOf: '', actual: false })
            }}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={data.dark} onChange={() => update({ ...data, dark: !data.dark })} />
          Dunkelmodus
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={data.private}
            onChange={() => update({ ...data, private: !data.private })}
          />
          Beträge ausblenden
        </label>
        <label>
          Diagrammstil
          <Select
            label="Diagrammstil"
            value={data.chart}
            set={(v) => update({ ...data, chart: v as typeof data.chart })}
            options={['Fläche', 'Linie']}
          />
        </label>
        <label>
          Mindestreserve (€)
          <input
            type={data.private ? 'password' : 'number'}
            inputMode="decimal"
            step=".01"
            min={0}
            max={1e10}
            value={data.reserve}
            onChange={(e) => {
              if (
                e.target.validity.valid &&
                Number.isFinite(+e.target.value) &&
                +e.target.value >= 0 &&
                +e.target.value <= 1e10
              )
                update({ ...data, reserve: +e.target.value })
            }}
          />
        </label>
      </Section>
      <Section title="Eigene Kategorien">
        <form
          className="tools"
          onSubmit={(e) => {
            e.preventDefault()
            const name = category.trim()
            if (name && ![...categories, ...data.categories].includes(name))
              update({ ...data, categories: [...data.categories, name] })
            change('')
          }}
        >
          <label>
            Kategorie
            <input maxLength={100} value={category} required onChange={(e) => change(e.target.value)} />
          </label>
          <button>Hinzufügen</button>
        </form>
        {data.categories.map((c) => (
          <div key={c} className="row">
            <b className="grow">{c}</b>
            <button
              aria-label={c + ' entfernen'}
              onClick={() => update({ ...data, categories: data.categories.filter((x) => x !== c) })}
            >
              <X />
            </button>
          </div>
        ))}
      </Section>
      <Section title="Datensicherung">
        <label>
          Erinnerung in der App
          <select value={data.reminder} onChange={(e) => update({ ...data, reminder: +e.target.value })}>
            <option value="0">Aus</option>
            {[7, 14, 30, 90].map((days) => (
              <option key={days} value={days}>
                Alle {days} Tage
              </option>
            ))}
          </select>
        </label>
        <p>
          Die Daten liegen lokal in diesem Browser. Sichere sie vor einem Gerätewechsel. Mit Passwort wird die
          JSON-Datei verschlüsselt. Bewahre das Passwort separat auf.
        </p>
        <label>
          Passwort (optional)
          <input type="password" autoComplete="off" value={password} onChange={(e) => set(e.target.value)} />
        </label>
        <div className="tools">
          <button disabled={busy} onClick={exportFile}>
            <Download />
            Exportieren
          </button>
          <label className="upload">
            <Upload />
            Importieren
            <input
              type="file"
              accept=".json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) importFile(file)
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <p role="status">{msg}</p>
      </Section>
      <Section title="Lokale Daten">
        <small>MyFinance 2027 · Datenformat {data.version}</small>
        <p>
          Beispieldaten öffnen eine separate, temporäre Ansicht. Beim Verlassen verfallen die Änderungen an
          den Beispielen.
        </p>
        <button onClick={examples}>{data.demo ? 'Beispiele verlassen' : 'Beispieldaten ansehen'}</button>
        {!data.demo && (
          <button
            className="danger"
            onClick={() => {
              if (confirm('Alle lokalen Finanzdaten und Einstellungen endgültig löschen?')) update(empty())
            }}
          >
            <Trash2 />
            Alle Daten zurücksetzen
          </button>
        )}
      </Section>
    </div>
  )
}
