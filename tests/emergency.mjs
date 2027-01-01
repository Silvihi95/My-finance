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
    console.log('Notgroschen über mehrere Konten, Deckung, Unterdeckung und Monatswechsel geprüft')
  } finally {
    await page.close()
  }
}
