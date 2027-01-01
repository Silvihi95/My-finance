import { database, today, defaultPurpose, type Data, type Plan } from './model.ts'
import { schedule } from './loans.ts'
import { fundingAccount, purchaseLoan } from './funding.ts'

export function validate(raw: unknown) {
  const legacy = typeof raw === 'object' && raw !== null && 'version' in raw && raw.version === 1
  const previous = typeof raw === 'object' && raw !== null && 'version' in raw && raw.version === 2
  const third = typeof raw === 'object' && raw !== null && 'version' in raw && raw.version === 3
  const data = database.parse(legacy || previous || third ? { ...raw, version: 4 } : raw)
  if (data.asOf && data.asOf < data.startDate) throw Error('Stichtag vor Planungsbeginn')
  for (const p of [data.plan, ...data.scenarios]) {
    if (legacy) {
      for (const entry of [...p.assets, ...p.loans, ...p.payments]) entry.bookedUntil = today()
      for (const a of p.assets)
        if (a.type === 'Guthaben') {
          a.growth = 0
          if (/tagesgeld/i.test(a.name)) a.accountType = 'Tagesgeld'
        }
    }
    if (legacy || previous) {
      for (const a of p.assets) {
        a.purpose = defaultPurpose(a.accountType)
        if (a.type === 'Wertpapierdepot' || a.type === 'Aktien') a.symbol = 'Depot'
        if (a.type === 'Fahrzeug') a.symbol = 'Auto'
        if (a.accountType === 'Bargeld') a.symbol = 'Bargeld'
        if (a.purpose === 'Freie Ersparnisse') a.symbol = 'Sparen'
      }
    }
    for (const loan of p.loans) schedule(loan)
    const ids = [
      ...p.loans,
      ...p.assets,
      ...p.jobs,
      ...p.pots,
      ...p.payments,
      ...p.retirement,
      ...p.goals,
    ].map((x) => x.id)
    if (new Set(ids).size !== ids.length) throw Error('Doppelte Einträge')
    checkLinks(p)
  }
  for (const list of [data.scenarios, data.cars, data.purchases]) {
    if (new Set(list.map((x) => x.id)).size !== list.length) throw Error('Doppelte Einträge')
  }
  if (
    [...data.cars, ...data.purchases, ...data.purchases.flatMap((p) => p.sources)].some(
      (c) => c.account && !data.plan.assets.some((a) => a.id === c.account && a.type === 'Guthaben'),
    )
  )
    throw Error('Unbekanntes Fahrzeugkonto')
  return data
}
export function checkLinks(p: Plan) {
  for (const c of p.spending.conversions) {
    if (
      !p.payments.some(
        (entry) => entry.id === c.payment && entry.type === 'Ausgabe' && !entry.variableCategory,
      )
    )
      throw Error('Bitte zuerst die Umwandlung der Pauschale unter Variable Ausgaben aufheben.')
  }
  const accounts = new Set(p.assets.filter((a) => a.type === 'Guthaben').map((a) => a.id))
  if (
    p.defaultAccount &&
    !p.assets.some((a) => a.id === p.defaultAccount && a.type === 'Guthaben' && a.accountType === 'Girokonto')
  )
    throw Error('Bitte zuerst das Standard-Girokonto in den Einstellungen ändern.')
  const entries = [
    ...p.loans,
    ...p.assets,
    ...p.jobs,
    ...p.pots,
    ...p.pots.map((pot) => ({ account: pot.sourceAccount })),
    ...p.pots.flatMap((pot) => (pot.additionalAccounts ?? []).map((account) => ({ account }))),
    ...p.payments,
    ...p.retirement,
    ...p.loans.flatMap((l) => l.redirect),
    ...p.payments.flatMap((x) => x.shares),
    { account: p.businessAccount },
    ...p.spending.rules,
  ]
  if (entries.some((e) => e.account && !accounts.has(e.account)))
    throw Error('Das Konto ist noch verknüpft. Ändere zuerst die Zuordnung.')
  for (const g of p.goals)
    if (
      (g.pot && !p.pots.some((x) => x.id === g.pot)) ||
      (g.account && !p.assets.some((a) => a.id === g.account))
    )
      throw Error('Das Ziel ist noch mit einem Konto oder Spartopf verknüpft.')
  for (const entry of p.payments) {
    if (entry.variableCategory && !p.spending.categories.some((c) => c.id === entry.variableCategory))
      throw new Error('Unbekannte Kategorie für variable Ausgaben.')
    for (const part of entry.funding) {
      const source = p.assets.find((a) => a.id === fundingAccount(p, part) && a.type === 'Guthaben')
      if (!source || source.date > entry.date)
        throw Error('Das Finanzierungskonto fehlt oder beginnt zu spät.')
      if (part.type === 'Rücklagen') {
        const pot = p.pots.find((pot) => pot.id === part.pot)!
        if (pot.start > entry.date) throw Error('Der Spartopf beginnt erst nach der Ausgabe.')
      }
    }
    if (entry.funding.length) {
      const credit = purchaseLoan(entry)
      if (credit) schedule(credit)
    }
    if (
      entry.type === 'Wertpapierkauf' &&
      (!entry.account ||
        !p.assets.some(
          (a) =>
            ['Wertpapierdepot', 'Aktien'].includes(a.type) &&
            a.id === entry.destination &&
            a.date <= entry.date,
        ))
    )
      throw Error('Bitte ein Konto und ein Depot zum Kaufdatum auswählen.')
    if (entry.shares.some((s) => p.assets.find((a) => a.id === s.account)!.date > entry.date))
      throw Error('Ein Zielkonto beginnt erst nach diesem Termin.')
    const { type, allocation, destination, account } = entry
    const transfer = type === 'Umbuchung'
    if (entry.pot && !p.pots.some((x) => x.id === entry.pot)) throw Error('Der Spartopf ist noch verknüpft.')
    if (entry.original && entry.original === entry.id) throw Error('Ungültiger Einzeltermin')
    if ((type === 'Rücklage' || type === 'Entnahme') && destination && !accounts.has(destination))
      throw Error('Das Zielkonto fehlt.')
    if (
      entry.account &&
      p.assets.find((a) => a.id === entry.account)!.date > entry.date &&
      !['Einnahme', 'Ausgabe'].includes(type)
    )
      throw Error('Die Buchung liegt vor dem Kontostichtag.')
    if (transfer && !account && !destination) continue
    if (transfer || allocation === 'Konto') {
      if (!accounts.has(destination) || destination === account || (transfer && !account))
        throw Error('Wähle zwei verschiedene Konten.')
      if (p.assets.find((a) => a.id === destination)!.date > entry.date)
        throw Error('Das Zielkonto beginnt erst nach diesem Termin.')
    }
    if (allocation === 'Spartopf' && !p.pots.some((x) => x.id === destination))
      throw Error('Bitte wähle einen vorhandenen Spartopf.')
    if (allocation === 'Sondertilgung' && !p.loans.some((x) => x.id === destination))
      throw Error('Bitte wähle einen vorhandenen Kredit.')
  }
}
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('MyFinance', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('local')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function read() {
  const db = await open()
  return new Promise<Data | undefined>((resolve, reject) => {
    const tx = db.transaction('local', 'readwrite')
    const request = tx.objectStore('local').get('data')
    let data: Data | undefined
    request.onsuccess = () => {
      if (!request.result) return
      try {
        data = validate(request.result)
        if (request.result.version !== data.version) tx.objectStore('local').put(data, 'data')
      } catch {
        tx.abort()
      }
    }
    tx.oncomplete = () => {
      db.close()
      resolve(data)
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error)
    }
  })
}
export async function save(data: Data) {
  const db = await open()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('local', 'readwrite')
    tx.objectStore('local').put(data, 'data')
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error)
    }
  })
}
const bytes = (s: string) => new TextEncoder().encode(s)
const encode = (arr: Uint8Array) => btoa(Array.from(arr, (b) => String.fromCharCode(b)).join(''))
const decode = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const secret = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function backup(data: Data, password: string) {
  const json = JSON.stringify(data)
  if (!password) return json
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(password, salt), bytes(json))
  return JSON.stringify({
    format: 'MyFinance-AES-GCM-1',
    salt: encode(salt),
    iv: encode(iv),
    cipher: encode(new Uint8Array(cipher)),
  })
}
export async function restore(text: string, password: string) {
  let raw = JSON.parse(text)
  if (raw.format === 'MyFinance-AES-GCM-1') {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decode(raw.iv) },
      await key(password, decode(raw.salt)),
      decode(raw.cipher),
    )
    raw = JSON.parse(new TextDecoder().decode(plain))
  }
  return validate(raw)
}
export function download(name: string, content: string, type: string) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
