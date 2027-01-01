import assert from 'node:assert/strict'
import { empty, newAsset, newPayment } from '../src/model.ts'
import { openTestPlan } from './dashboard.mjs'

export async function checkEmergency(browser, url) {
  const page = await browser.newPage({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  const data = empty()
  const date = '2027-01-01'
  const asset = (name, amount) => ({
    ...newAsset(),
    name,
    id: name,
    date,
    amount,
    purpose: 'Freie Ersparnisse',
  })
  data.plan.assets = [asset('Alpha', 1000), asset('Beta', 2000), { ...asset('Depot', 9000), type: 'Aktien' }]
  data.plan.payments = [
    {
      ...newPayment(),
      name: 'Reparatur',
      account: 'Beta',
      date: '2027-02-01',
      amount: 700,
      interval: 'Einmalig',
    },
  ]
  page.setDefaultTimeout(5000)
  const button = (name, root = page) => root.getByRole('button', { name, exact: typeof name === 'string' })
  const dialog = page.getByRole('dialog')
  const go = async (name) => {
    if (!(await button(name).isVisible())) await button('Mehr').tap()
    await button(name).tap()
    await page.getByRole('heading', { name, level: 1 }).waitFor()
  }
  const check = async (label, amount) => {
    const card = page
      .locator('.metrics .metricButton')
      .filter({ has: page.getByText(label, { exact: true }) })
      .first()
    assert.equal((await card.locator('strong').innerText()).replace(/\s/g, ''), amount + '€')
  }
  try {
    await openTestPlan(page, url, data)
    await go('Spartöpfe')
    await button('Spartopf anlegen').tap()
    await dialog.getByLabel('Bezeichnung', { exact: true }).fill('Reserve')
    await dialog.getByLabel('Notgroschen', { exact: true }).check()
    await dialog.getByLabel('Notgroschen (€)', { exact: true }).fill('2600')
    await dialog.getByLabel('Sparziel (€)', { exact: true }).fill('3200')
    await dialog.getByRole('checkbox', { name: 'Alpha' }).check()
    await dialog.getByRole('checkbox', { name: 'Beta' }).check()
    assert.equal(await dialog.getByRole('checkbox', { name: 'Depot' }).count(), 0)
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await button('Speichern', dialog).tap()
    await check('Notgroschen', '2.600,00')
    await button(/Reserve/).tap()
    assert.match(await dialog.innerText(), /Alpha/)
    assert.match(await dialog.innerText(), /Beta/)
    await button('Bearbeiten', dialog).tap()
    const editor = page.getByRole('dialog', { name: 'Spartopf bearbeiten' })
    assert.ok(await editor.getByRole('checkbox', { name: 'Beta' }).isChecked())
    await editor.getByRole('checkbox', { name: 'Beta' }).uncheck()
    await button('Speichern', editor).tap()
    assert.match(await dialog.innerText(), /Unterdeckung/)
    await button('Bearbeiten', dialog).tap()
    await editor.getByRole('checkbox', { name: 'Beta' }).check()
    await button('Speichern', editor).tap()
    await button('Schließen', dialog).tap()
    await page.reload()
    await button('Neue Buchung').waitFor()
    await go('Haushaltsbuch')
    await check('Freie Rücklagen', '400,00')
    await check('Notgroschen', '2.600,00')
    await button('Weiter').tap()
    await check('Notgroschen', '2.300,00')
    await check('Freie Rücklagen', '0,00')
    assert.match(await page.getByRole('alert').innerText(), /Unterdeckung.*300,00/)
    await page.setViewportSize({ width: 768, height: 1024 })
    await go('Finanzprognose')
    await check('Notgroschen', '2.300,00')
    await check('Gesamtvermögen', '11.300,00')
    await page.getByLabel('Notgroschen im Diagramm').check()
    const graph = page.getByRole('slider', { name: 'Diagrammzeitpunkt' })
    await graph.press('Home')
    assert.match(await page.locator('.chartValues').innerText(), /Notgroschen\s*2.600,00/)
    await graph.press('ArrowRight')
    assert.match(await page.locator('.chartValues').innerText(), /Notgroschen\s*2.300,00/)
    await page.getByLabel('Notgroschen im Diagramm').uncheck()
    assert.doesNotMatch(await page.locator('.chartValues').innerText(), /Notgroschen/)
    await button(/Notgroschen.*2.300/)
      .first()
      .tap()
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await button('Schließen', dialog).tap()
    await page.setViewportSize({ width: 1440, height: 900 })
    await go('Jahresplanung')
    assert.match(await page.locator('.yearTable tbody tr').nth(1).innerText(), /2.300,00/)
    await page.setViewportSize({ width: 390, height: 844 })
    await go('Spartöpfe')
    await button('Notgroschen öffnen').tap()
    await button('Ziel bearbeiten').tap()
    await editor.getByLabel('Guthaben automatisch bis zum Sparziel reservieren').check()
    await editor.getByLabel('Sparziel (€)').fill('2800')
    await button('Speichern', editor).tap()
    await page.getByText('Vollständig gedeckt', { exact: true }).waitFor()
    await go('Vermögen')
    await button(/Depot.*Aktien/).tap()
    await dialog.getByLabel('Erwartetes Verkaufsdatum').fill('2027-03-01')
    await dialog.getByLabel('Verkaufserlös brutto').fill('700')
    await dialog.getByLabel('Steuern (€)').fill('100')
    await dialog.getByLabel('Gebühren (€)').fill('20')
    await dialog.getByLabel('Erlös auf Konto').selectOption({ label: 'Beta' })
    assert.match(await dialog.innerText(), /Geschätzter Nettoerlös\s*580,00/)
    await button('Speichern', dialog).tap()
    await go('Übersicht')
    await button('Notgroschen öffnen').tap()
    const table = page.locator('.reserveTable tbody tr')
    const period = page.getByLabel('Prognosezeitraum')
    for (const n of [6, 12, 24, 36, 60]) {
      await period.selectOption(String(n))
      assert.equal(await table.count(), n)
    }
    assert.match(await table.nth(1).innerText(), /−?\s*-?500,00.*2.300,00.*2.800,00.*500,00/s)
    assert.match(await table.nth(2).innerText(), /2.300,00.*500,00.*2.800,00.*2.800,00.*0,00.*80,00/s)
    await graph.tap({ position: { x: 66, y: 80 } })
    assert.match(await dialog.innerText(), /Ist.*2.800,00/s)
    await button('Schließen', dialog).tap()
    await graph.press('Home')
    await graph.press('ArrowRight')
    assert.match(await page.locator('.chartValues').innerText(), /Ist.*2.800,00/s)
    for (let i = 0; i < 3; i++) await graph.press('ArrowRight')
    assert.match(await page.locator('.chartValues').innerText(), /Schätzung.*2.800,00/s)
    await graph.press('Enter')
    await button(/Beta.*1.880/, dialog).tap()
    assert.match(await dialog.last().innerText(), /Depot.*Geschätzt.*580,00/s)
    await button('Schließen', dialog.last()).tap()
    await button('Schließen', dialog).tap()
    await table
      .nth(1)
      .getByRole('button', { name: /Entnahmen/ })
      .tap()
    assert.match(await dialog.innerText(), /Reparatur/)
    await button('Schließen', dialog).tap()
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    }
    await page.reload()
    await go('Notgroschen')
    assert.match(await table.nth(2).innerText(), /2.800,00.*80,00/s)
    await go('Vermögen')
    await button(/Depot.*Aktien/).tap()
    await dialog.getByLabel('Erwartetes Verkaufsdatum').fill(date)
    await dialog.getByLabel('Verkauf erfolgt').check()
    await button('Speichern', dialog).tap()
    await go('Notgroschen')
    assert.match(await button(/Beta.*Kontostand/).innerText(), /2.580,00/)
    assert.match(await table.nth(1).innerText(), /2.800,00.*0,00.*0,00.*2.800,00.*80,00/s)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'test-results/emergency-iphone.png', fullPage: true })
    assert.ok(await page.locator('.reserveTable').evaluate((el) => el.scrollWidth <= el.clientWidth))
    console.log('Notgroschen über mehrere Konten, Deckung, Unterdeckung und Monatswechsel geprüft')
  } finally {
    await page.close()
  }
}
