import { chromium, webkit, devices } from 'playwright-core'
import { preview } from 'vite'
import { strict as assert } from 'node:assert'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
let updated = false
const updateTest = {
  name: 'worker-update-test',
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!updated || !req.url.endsWith('/sw.js')) return next()
      res.setHeader('content-type', 'text/javascript')
      res.end(readFileSync('dist/sw.js', 'utf8').replace(/'[a-f0-9]{64}'/, "'test-update'"))
    })
  },
}
const server = await preview({
  base: '/My-Finance/',
  plugins: [updateTest],
  preview: { host: '127.0.0.1', port: 0 },
})
const url = server.resolvedUrls.local[0]
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const isWebkit = process.env.WEBKIT === '1'
let browser
try {
  browser = isWebkit
    ? await webkit.launch()
    : await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {})
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 1000 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(4500)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const click = (name) => button(name).click()
  const field = (name, value) => page.getByLabel(name, { exact: true }).fill(value)
  const nav = async (name) => {
    if (!(await button(name).isVisible())) await click('Mehr')
    await click(name)
    await page.getByRole('heading', { name, level: 1 }).waitFor()
  }
  const shot = async (name) => page.screenshot({ path: 'test-results/' + name + '.png' })
  const checkA11y = async () => {
    await page.evaluate(() =>
      Promise.all(document.getAnimations().map((anim) => anim.finished.catch(() => {}))),
    )
    await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
    const violations = await page.evaluate(async () =>
      (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((v) => [
        v.id,
        v.nodes.map((n) => n.target),
      ]),
    )
    assert.deepEqual(violations, [])
  }
  mkdirSync('test-results', { recursive: true })
  await page.goto(url)
  const migration = await browser.newPage()
  await migration.goto(url)
  await migration.getByRole('button', { name: 'Neue Buchung' }).waitFor()
  await migration.evaluate(async () => {
    const data = {
      version: 1,
      dark: false,
      private: false,
      chart: 'Fläche',
      reserve: 0,
      categories: [],
      demo: false,
      cars: [],
      scenarios: [],
      plan: {
        tax: 25,
        assets: [
          {
            id: 'one',
            name: 'Altkonto',
            date: '2020-01-01',
            type: 'Guthaben',
            amount: 1500,
            growth: 0,
            end: '',
            sale: 0,
          },
        ],
        loans: [],
        pots: [],
        jobs: [],
        payments: [
          {
            id: 'pay',
            name: 'Alte Buchung',
            type: 'Ausgabe',
            category: 'Miete',
            date: '2020-02-01',
            amount: 200,
            end: '',
            interval: 'Einmalig',
            status: 'Bestätigt',
            fixed: true,
            split: 'Allein',
            share: 0,
          },
        ],
      },
    }
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('MyFinance')
      req.onsuccess = () => resolve(req.result)
    })
    await new Promise((resolve) => {
      const tx = db.transaction('local', 'readwrite')
      tx.objectStore('local').put(data, 'data')
      tx.oncomplete = resolve
    })
    db.close()
  })
  await migration.reload()
  await migration.getByRole('button', { name: 'Neue Buchung' }).waitFor()
  assert.ok((await migration.locator('.heroTotal').innerText()).includes('1.300,00'))
  const version = await migration.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('MyFinance')
      req.onsuccess = () => resolve(req.result)
    })
    const value = await new Promise((resolve) => {
      const req = db.transaction('local').objectStore('local').get('data')
      req.onsuccess = () => resolve(req.result)
    })
    db.close()
    return value.version
  })
  assert.equal(version, 2)
  await migration.close()
  console.log('IndexedDB migration ok')
  for (const device of ['iPhone 15 Pro', 'iPad Pro 11', 'iPad Pro 11 landscape']) {
    const mobile = await browser.newPage({ ...devices[device], locale: 'de-DE' })
    await mobile.goto(url)
    await mobile.getByRole('button', { name: 'Beispieldaten ansehen' }).tap()
    await mobile.screenshot({ path: 'test-results/' + device + '.png', scale: 'css' })
    if (await mobile.getByRole('button', { name: 'Mehr' }).isVisible()) {
      await mobile.getByRole('button', { name: 'Mehr' }).tap()
    }
    await mobile.getByRole('button', { name: 'Jahresplanung', exact: true }).tap()
    await mobile.getByRole('heading', { name: 'Jahresplanung', level: 1 }).waitFor()
    assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    await mobile.screenshot({ path: 'test-results/' + device + '-year.png', scale: 'css' })
    await mobile.close()
    console.log(device + ' ok')
  }
  await button('Neue Buchung').waitFor()
  await shot('start')
  await checkA11y()
  await click('Beispieldaten ansehen')
  await checkA11y()
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1440, 1000],
  ]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: 'test-results/viewport' + width + '.png' })
    for (const name of [
      'Haushaltsbuch',
      'Vermögen',
      'Spartöpfe',
      'Finanzkalender',
      'Kredite',
      'Autokauf',
      'Finanzprognose',
      'Altersvorsorge',
      'Jahresplanung',
      'Szenarien',
      'Nebengewerbe',
      'Einstellungen',
      'Übersicht',
    ]) {
      await nav(name)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert.ok(overflow <= 0, name + ' ' + width + ' ' + overflow)
      if (
        width === 1440 &&
        ['Finanzprognose', 'Szenarien', 'Autokauf', 'Kredite', 'Jahresplanung', 'Altersvorsorge'].includes(
          name,
        )
      )
        await shot(name)
    }
  }
  console.log('Navigation ok')
  await click('Dunkelmodus')
  await shot('dark')
  await checkA11y()
  await click('Hellmodus')
  await click('Beträge ausblenden')
  assert.ok(!(await page.locator('main').innerText()).match(/\d,\d\d\s*€/))
  await click('Beträge anzeigen')
  await nav('Vermögen')
  await click('Vermögenswert anlegen')
  await field('Bezeichnung', 'Testkonto')
  await page.getByLabel('Kontotyp').selectOption('Sparkonto')
  await field('Anfangsbestand (€)', '1000')
  await click('Speichern')
  await page.getByText('Testkonto', { exact: true }).waitFor()
  await click('Neue Buchung')
  await field('Bezeichnung', 'Testübertrag')
  await page.getByRole('dialog').getByRole('combobox').first().selectOption('Umbuchung')
  await page.getByLabel('Von Konto').selectOption({ label: 'Testkonto' })
  await page.getByLabel('Auf Konto').selectOption({ label: 'Girokonto' })
  await field('Betrag (€)', '200')
  await page.getByLabel('Wiederholung').selectOption('Einmalig')
  await click('Speichern')
  await page.getByText('Testkonto', { exact: true }).waitFor()
  assert.ok((await page.locator('main').innerText()).includes('1.000,00'))
  await nav('Finanzkalender')
  await page.getByText('Testübertrag', { exact: true }).click()
  await page.getByLabel('Als erfolgt verbuchen').check()
  await click('Speichern')
  await nav('Vermögen')
  assert.ok((await page.locator('main').innerText()).includes('800,00'))
  await nav('Altersvorsorge')
  await click('Vorsorgeprodukt anlegen')
  await field('Bezeichnung', 'Rentenprobe')
  await field('Monatliche Bruttorente (€)', '300')
  await field('Steuer auf Auszahlungen (%)', '10')
  await click('Speichern')
  await page.getByText('Rentenprobe', { exact: true }).waitFor()
  await nav('Jahresplanung')
  await click('Weiter')
  await page.locator('.yearTable tbody button').last().click()
  await click('Buchung anlegen')
  await field('Bezeichnung', 'Jahresbonus')
  await field('Betrag (€)', '1000')
  await page.getByRole('dialog').getByRole('combobox').first().selectOption('Einnahme')
  await page.getByLabel('Anteil zuweisen').selectOption('Spartopf')
  await page.getByRole('dialog').getByRole('combobox').last().selectOption({ label: 'Urlaub' })
  await field('Anteil (%)', '50')
  await click('Speichern')
  await page.getByText('Jahresbonus', { exact: true }).waitFor()
  await nav('Kredite')
  await click('Kredit anlegen')
  await field('Bezeichnung', 'Testdarlehen')
  await field('Kreditbetrag (€)', '12000')
  await field('Jahreszins (%)', '5,5')
  await field('Schlussrate (€)', '3000')
  await click('Hinzufügen')
  await field('Betrag (€)', '500')
  await click('Speichern')
  await page.getByText('Testdarlehen', { exact: true }).waitFor()
  await page.locator('summary').last().click()
  assert.equal(await page.locator('table tbody tr').last().locator('td').last().innerText(), '0,00 €')
  await nav('Autokauf')
  await click('Fahrzeug anlegen')
  await field('Fahrzeugname', 'Testfahrzeug')
  await field('Kaufpreis (€)', '17000')
  await field('Restwert am Ende (€)', '7600')
  await click('Speichern')
  await page.getByText('Testfahrzeug', { exact: true }).first().waitFor()
  await page.getByRole('button', { name: 'Als Szenario planen' }).last().click()
  await click('Szenario erstellen')
  await page.getByRole('heading', { name: 'Szenarien' }).waitFor()
  await page.getByRole('checkbox', { name: /Abweichungen/ }).check()
  assert.ok((await page.locator('thead').innerText()).includes('Δ'))
  await nav('Spartöpfe')
  await click('Spartopf anlegen')
  await field('Bezeichnung', 'Testziel')
  await field('Sparziel (€)', '5000')
  await click('Hinzufügen')
  await field('Neue Rate (€)', '125')
  await click('Speichern')
  await page.getByText('Testziel', { exact: true }).waitFor()
  await nav('Nebengewerbe')
  await click('Geschäftsvorgang anlegen')
  await field('Auftrag oder Beschreibung', 'Testauftrag')
  await field('Betrag (€)', '150')
  await click('Speichern')
  await page.getByText('Testauftrag', { exact: true }).waitFor()
  const csv = page.waitForEvent('download')
  await click('CSV')
  assert.ok(readFileSync(await (await csv).path(), 'utf8').includes('Testauftrag'))
  await nav('Szenarien')
  await click('Duplizieren')
  await field('Name', 'Kopie')
  await click('Speichern')
  await click('Buchung anlegen')
  await field('Bezeichnung', 'Probe')
  await field('Betrag (€)', '34,50')
  await click('Speichern')
  await page.getByText('Probe', { exact: true }).waitFor()
  await nav('Haushaltsbuch')
  assert.equal(await page.getByText('Probe', { exact: true }).count(), 0)
  await nav('Übersicht')
  await click('Beispiele verlassen')
  await button('Neue Buchung').focus()
  await page.keyboard.press('Enter')
  await checkA11y()
  await field('Bezeichnung', 'Beispiel')
  await field('Betrag (€)', '145')
  await click('Speichern')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await nav('Haushaltsbuch')
  await page.getByText('Beispiel', { exact: true }).first().waitFor()
  await page.getByText('Beispiel', { exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await nav('Übersicht')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  if (!isWebkit) {
    updated = true
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      await reg.update()
    })
    await click('Update installieren')
    await page.waitForFunction(
      async () =>
        (await caches.keys()).some((k) => k.endsWith(':test-update')) && (await caches.keys()).length === 1,
    )
    await button('Neue Buchung').waitFor()
    console.log('Cache update ok')
  }
  // WebKit's offline emulation also intercepts service-worker requests.
  if (isWebkit) server.httpServer.close()
  else await ctx.setOffline(true)
  await page.reload()
  await page.getByText('Beispiel', { exact: true }).first().waitFor()
  console.log('Offline and IndexedDB ok')
  if (!isWebkit) await ctx.setOffline(false)
  await checkA11y()
  await nav('Finanzkalender')
  await page.getByText('Beispiel', { exact: true }).click()
  await field('Betrag (€)', '110,15')
  await page.getByLabel('Als erfolgt verbuchen').check()
  await click('Speichern')
  await page.getByText('Beispiel', { exact: true }).waitFor()
  assert.ok((await page.locator('main').innerText()).includes('110,15'))
  await nav('Einstellungen')
  await field('Passwort (optional)', 'Test')
  const pending = page.waitForEvent('download')
  await click('Exportieren')
  const file = await (await pending).path()
  page.on('dialog', (d) => d.accept())
  await click('Alle Daten zurücksetzen')
  await field('Passwort (optional)', 'Test')
  await page.locator('input[type=file]').setInputFiles(file)
  await page.getByText('Daten wiederhergestellt.').waitFor()
  await nav('Haushaltsbuch')
  await page.getByText('Beispiel', { exact: true }).first().waitFor()
  await page.getByText('Beispiel', { exact: true }).first().click()
  await click('Löschen')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await page.getByText('Beispiel', { exact: true }).count(), 1)
  assert.deepEqual(errors, [])
  console.log('A11y, scenarios, calendar exception, backup and deletion ok')
} finally {
  await browser?.close()
  server.httpServer.close()
}
