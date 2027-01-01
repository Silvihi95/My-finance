import assert from 'node:assert/strict'
import { empty, newAsset, newPayment, newLoan } from '../src/model.ts'
import { openTestPlan } from './dashboard.mjs'

export async function checkMetrics(browser, url) {
  const page = await browser.newPage({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  page.setDefaultTimeout(5000)
  const data = empty()
  const date = '2027-01-01'
  const { plan } = data
  plan.assets = [
    { ...newAsset(), name: 'Giro', id: 'giro', amount: 2000, date },
    { ...newAsset(), name: 'Sparbuch', id: 'save', amount: 1500, date, purpose: 'Freie Ersparnisse' },
  ]
  plan.defaultAccount = 'giro'
  const payment = (name, amount, fields) => ({
    ...newPayment(),
    name,
    amount,
    date,
    account: 'giro',
    ...fields,
  })
  plan.payments = [
    payment('Gehalt', 3000, {
      type: 'Einnahme',
      category: 'Gehalt',
      changes: [{ date: '2027-02-01', monthly: 3200 }],
    }),
    payment('Miete', 1000, { category: 'Miete' }),
    payment('Kamera', 150, {
      interval: 'Einmalig',
      variableCategory: 'consumption-1',
      fixed: false,
      booked: true,
    }),
    payment('Sparrate', 300, { type: 'Rücklage', destination: 'save' }),
  ]
  plan.spending.rules = [{ month: '2027-01', amount: 650, rollover: false, account: 'giro' }]
  plan.loans = [
    {
      ...newLoan(),
      id: 'loan',
      name: 'Autokredit',
      date,
      account: 'giro',
      amount: 1200,
      months: 12,
      rate: 0,
      balloon: 120,
      extras: [{ at: 2, amount: 50, interval: 'Einmalig', full: false }],
    },
  ]
  data.scenarios = [{ ...structuredClone(plan), id: 's', name: 'Variante' }]
  const btn = (name, root = page) => root.getByRole('button', { name, exact: typeof name === 'string' })
  const modal = page.locator('dialog[open]').last()
  const close = () => btn('Schließen', modal).click()
  const go = async (name) => {
    if (!(await btn(name).isVisible())) await btn('Mehr').click()
    await btn(name).click()
    await page.getByRole('heading', { name, level: 1 }).waitFor()
  }
  const check = async (expected) => {
    await modal.locator('.balanceTotal').first().waitFor()
    const value = await modal.locator('.balanceTotal').first().locator('span').last().innerText()
    assert.equal(value.replace(/\s/g, ''), expected)
  }
  const card = (name) =>
    page
      .locator('.metrics .metricButton')
      .filter({ has: page.getByText(name, { exact: true }) })
      .first()
  const save = async (amount) => {
    await modal.getByLabel('Betrag (€)', { exact: true }).fill(amount)
    await btn('Speichern', modal).click()
  }
  try {
    await openTestPlan(page, url, data)
    await page.locator('.stat').filter({ hasText: 'Frei verfügbar' }).tap()
    await check('960,00€')
    const rows = await modal.locator('.metricLine').allInnerTexts()
    assert.ok(rows.some((t) => t.includes('Kamera') && t.includes('Gebucht') && t.includes('Giro')))
    assert.ok(rows.some((t) => t.includes('Offenes Freizeitbudget') && t.includes('500,00')))
    assert.ok(
      await modal.evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth),
    )
    await close()
    await go('Haushaltsbuch')
    await btn(/Fixkosten · Abweichung/).tap()
    await check('-1.000,00€')
    await btn(/Soll/, modal).tap()
    await check('1.000,00€')
    await close()
    await close()
    await card('Fixkosten').tap()
    await check('-1.000,00€')
    await btn(/Miete/, modal).tap()
    await save('1100')
    await check('-1.100,00€')
    await close()
    await card('Einnahmen').tap()
    await btn('Buchung hinzufügen', modal).tap()
    await modal.getByLabel('Bezeichnung', { exact: true }).fill('Zusatz')
    await save('55')
    await check('3.055,00€')
    await btn(/Zusatz/, modal).tap()
    page.once('dialog', (d) => d.accept())
    await btn('Löschen', modal).click()
    await check('3.000,00€')
    await close()
    await card('Freie Rücklagen').tap()
    await check('1.800,00€')
    await btn(/Sparbuch/, modal).tap()
    await check('1.800,00€')
    await btn(/Sparrate/, modal).tap()
    await modal.getByLabel('Betrag (€)', { exact: true }).waitFor()
    await close()
    await close()
    await close()
    await card('Kreditraten').tap()
    await btn(/Autokredit/, modal).tap()
    await modal.getByText('Sondertilgung', { exact: true }).first().waitFor()
    assert.match(await modal.innerText(), /Tilgungsplan.*12 Monate/)
    assert.match(await modal.innerText(), /Restschuld/)
    page.once('dialog', (d) => d.accept())
    await btn('Bis hier verbuchen', modal).tap()
    await modal.getByText('Giro · Gebucht', { exact: true }).waitFor()
    assert.match(await modal.innerText(), /1.110,00/)
    await close()
    assert.match(await modal.innerText(), /Gebucht/)
    await close()
    await btn('Weiter').click()
    await card('Einnahmen').tap()
    await check('3.200,00€')
    await close()
    await card('Fixkosten').tap()
    await check('-1.000,00€')
    await close()
    await card('Kreditraten').tap()
    await check('140,00€')
    await close()
    await page.setViewportSize({ width: 768, height: 1024 })
    await go('Jahresplanung')
    await card('Einnahmen').click()
    await check('38.200,00€')
    await modal.getByRole('combobox', { name: 'Monat für neue Buchung' }).selectOption('2027-03')
    await btn('Buchung hinzufügen', modal).click()
    assert.equal(await modal.getByLabel('Erste Fälligkeit', { exact: true }).inputValue(), '2027-03-01')
    await close()
    await close()
    await page.getByLabel('Jahre vergleichen').check()
    await btn(/Einnahmen · Differenz/).click()
    await check('-200,00€')
    await close()
    await page.setViewportSize({ width: 1440, height: 900 })
    await go('Finanzprognose')
    await card('Ersparnisse').click()
    await modal.getByText('Monatsendstände', { exact: true }).click()
    await btn(/2027-01/, modal).click()
    await check('1.800,00€')
    await close()
    await close()
    const target = page
      .locator('tbody tr')
      .nth(8)
      .getByRole('button', { name: /Frei im Monat/ })
    await target.scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => window.scrollY)
    await target.click()
    await modal.getByRole('region', { name: 'Einnahmen' }).waitFor()
    await close()
    assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - before) < 3)
    await go('Szenarien')
    const metrics = page.getByRole('row').filter({ hasText: 'Frei im Monat' }).getByRole('button')
    await metrics.last().click()
    assert.match(await modal.innerText(), /Variante/)
    await btn(/Miete/, modal).click()
    assert.match(await modal.innerText(), /Szenario · Variante/)
    await save('1200')
    await check('1.050,00€')
    await close()
    await metrics.first().click()
    await check('1.250,00€')
    await close()
    await page.getByLabel(/Abweichungen zu/).check()
    await metrics.last().click()
    await check('-200,00€')
    await close()
    await page.reload()
    await btn('Neue Buchung').waitFor()
    await go('Haushaltsbuch')
    await card('Fixkosten').click()
    await check('-1.100,00€')
    console.log(
      'Kennzahlen, Buchungsänderungen, Kreditplan, Jahreswerte, Szenario und Scrollposition geprüft',
    )
  } finally {
    await page.close()
  }
}
