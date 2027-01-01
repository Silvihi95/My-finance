import assert from 'node:assert/strict'
import { empty, newAsset, newPayment } from '../src/model.ts'
import { openTestPlan } from './dashboard.mjs'

export async function checkVariable(browser, url) {
  const page = await browser.newPage({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 1280, height: 840 },
  })
  page.setDefaultTimeout(4500)
  const data = empty()
  const date = '2027-01-01'
  const { plan } = data
  plan.assets = [
    { ...newAsset(), id: 'giro', name: 'Giro', amount: 5000, date },
    { ...newAsset(), id: 'save', name: 'Sparbuch', amount: 2000, date, purpose: 'Freie Ersparnisse' },
  ]
  plan.defaultAccount = 'giro'
  plan.payments = [
    { ...newPayment(), name: 'Pauschale Freizeit', date, account: 'giro', amount: 650 },
    {
      ...newPayment(),
      name: 'Jacke',
      date,
      account: 'giro',
      amount: 100,
      interval: 'Einmalig',
      booked: true,
    },
  ]
  data.dashboard = data.dashboard.filter((x) => x !== 'Variable Ausgaben')
  delete plan.spending
  const by = (name, root = page) => root.getByRole('button', { name, exact: typeof name === 'string' })
  const dialog = page.getByRole('dialog')
  const field = (name) => dialog.getByLabel(name, { exact: true })
  const card = page.locator('.spendingMetrics')
  const check = async (...expected) => {
    await card.waitFor()
    const values = await card.locator('strong').allTextContents()
    assert.deepEqual(
      values.map((v) => v.replace(/\s/g, '')),
      expected,
    )
  }
  const go = async (name) => {
    if (!(await by(name).isVisible())) await by('Mehr').click()
    await by(name).click()
    await page.getByRole('heading', { name, level: 1 }).waitFor()
  }
  try {
    await openTestPlan(page, url, data)
    await check('Offen', '0,00€', '0,00€', '–')
    await go('Variable Ausgaben')
    await page.getByText('Pauschale umwandeln', { exact: true }).click()
    await by(/Pauschale Freizeit/).click()
    await by('Umwandeln', dialog).click()
    await check('650,00€', '0,00€', '0,00€', '650,00€')
    await page
      .getByRole('combobox', { name: 'Ausgabe', exact: true })
      .selectOption({ label: 'Jacke · 01.01.2027' })
    await by('Zuordnung bearbeiten').click()
    await dialog
      .getByRole('combobox', { name: 'Freizeit & Konsum' })
      .selectOption({ label: 'Kleidung & Schuhe' })
    await by('Speichern', dialog).click()
    await check('650,00€', '100,00€', '0,00€', '550,00€')
    await by('Kategorie').click()
    await field('Name der Kategorie').fill('Konzerte')
    await field('Monatliches Teilbudget (€)').fill('150')
    await by('Speichern', dialog).click()
    await by(/Konzerte/, page.locator('.spendingCategories')).click()
    await by('Ausgabe', dialog).click()
    await field('Bezeichnung').fill('Eintritt')
    await field('Betrag (€)').fill('40')
    await by('Speichern', dialog).click()
    await check('650,00€', '100,00€', '40,00€', '510,00€')
    await by('Budget planen').click()
    await field('Startmonat').fill('2027-02')
    await field('Monatsbudget (€)').fill('500')
    await by('Budget speichern', dialog).click()
    await by('Jahr').click()
    const slider = page.getByRole('slider', { name: 'Diagrammzeitpunkt' })
    await slider.press('Home')
    assert.match(await page.locator('.chartValues').innerText(), /650,00/)
    await slider.press('ArrowRight')
    assert.match(await page.locator('.chartValues').innerText(), /500,00/)
    await by(/Februar 2027.*Verbleibendes/).click()
    await check('500,00€', '0,00€', '0,00€', '500,00€')
    await go('Übersicht')
    await page.setViewportSize({ width: 390, height: 844 })
    await by(/Konzerte/, page.locator('.spendingCategories')).click()
    await by(/Eintritt/, dialog).click()
    await field('Betrag (€)').fill('50')
    await field('Als erfolgt verbuchen').check()
    await by('Speichern', dialog).click()
    await check('650,00€', '150,00€', '0,00€', '500,00€')
    await by('Dashboard anpassen').click()
    await field('Variable Ausgaben').uncheck()
    await by('Schließen', dialog).click()
    assert.equal(await card.count(), 0)
    await by('Dashboard anpassen').click()
    await field('Variable Ausgaben').check()
    await by('Schließen', dialog).click()
    await page.reload()
    await check('650,00€', '150,00€', '0,00€', '500,00€')
    await go('Variable Ausgaben')
    await by('Restbudget sparen').click()
    await dialog.getByRole('combobox', { name: 'Zielkonto' }).selectOption({ label: 'Sparbuch' })
    await by('Speichern', dialog).click()
    await check('650,00€', '150,00€', '0,00€', '0,00€')
    assert.equal(await by('Restbudget sparen').count(), 0)
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    }
    console.log('Variable Ausgaben, Dashboard, Jahresdiagramm, Sparübertrag und Datenerhalt ok')
  } finally {
    await page.close()
  }
}
