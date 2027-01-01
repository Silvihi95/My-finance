import assert from 'node:assert/strict'
import { empty, newAsset, newPayment } from '../src/model.ts'
import { openTestPlan } from './dashboard.mjs'

export async function checkAccounts(browser, url) {
  const page = await browser.newPage({
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    viewport: { width: 390, height: 844 },
  })
  const data = empty()
  page.setDefaultTimeout(5000)
  data.plan.assets = [
    { ...newAsset(), id: 'giro', name: 'Giro', amount: 1000, date: '2027-01-01' },
    {
      ...newAsset(),
      id: 'savings',
      name: 'Sparen',
      amount: 4000,
      date: '2027-01-01',
      purpose: 'Freie Ersparnisse',
    },
  ]
  const pay = (name, amount, fields) => ({
    ...newPayment(),
    name,
    amount,
    account: 'giro',
    date: '2027-01-01',
    ...fields,
  })
  data.plan.payments = [
    pay('Gehalt A', 3000, {
      category: 'Gehalt',
      type: 'Einnahme',
      changes: [{ date: '2027-03-01', monthly: 3100 }],
    }),
    pay('Gehalt A', 2800, { category: 'Gehalt', type: 'Einnahme', booked: true, interval: 'Einmalig' }),
    pay('Gehalt B', 500, { category: 'Gehalt', type: 'Einnahme' }),
    pay('Miete', 1200, { date: '2027-01-03' }),
    pay('Sparrate', 400, { type: 'Rücklage', destination: 'savings', date: '2027-01-07' }),
    pay('Fahrrad', 2000, {
      interval: 'Einmalig',
      account: '',
      date: '2027-01-15',
      funding: [{ type: 'Sparguthaben', account: 'savings' }],
    }),
    pay('Fehlendes Konto', 50, { interval: 'Einmalig', account: '', date: '2027-01-20' }),
  ]
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const dialog = page.getByRole('dialog', { name: /Kontostand ·/ })
  const total = async (opening, closing) => {
    const values = await dialog.locator('.balanceTotal').allInnerTexts()
    assert.ok(values[0].includes(opening), values[0])
    assert.ok(values[1].includes(closing), values[1])
  }
  try {
    await openTestPlan(page, url, data)
    await page.getByText('Prognose unvollständig', { exact: true }).waitFor()
    await page.getByText('Giro', { exact: true }).click()
    await dialog.waitFor()
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await total('1.000,00', '2.700,00')
    assert.equal(await dialog.getByRole('button', { name: /Gehalt A/ }).count(), 1)
    assert.match(await dialog.getByRole('region', { name: 'Einnahmen' }).innerText(), /3.300,00/)
    assert.match(await dialog.getByRole('region', { name: 'Ausgaben' }).innerText(), /1.200,00/)
    await dialog.getByRole('button', { name: 'Weiter' }).click()
    await total('2.700,00', '4.600,00')
    await dialog.getByRole('button', { name: /Sparrate/ }).click()
    await page.getByLabel('Betrag (€)', { exact: true }).fill('250')
    await button('Speichern').click()
    await total('2.700,00', '4.750,00')
    await dialog.getByRole('button', { name: 'Weiter' }).click()
    await total('4.750,00', '6.750,00')
    await dialog.getByRole('button', { name: 'Schließen' }).click()
    await page.reload()
    await button(/^Sparen /).click()
    await total('4.000,00', '2.400,00')
    assert.match(await dialog.getByRole('region', { name: 'Einmalige Anschaffungen' }).innerText(), /Fahrrad/)
    await dialog.getByRole('button', { name: 'Weiter' }).click()
    await total('2.400,00', '2.650,00')
    await dialog.getByRole('button', { name: 'Weiter' }).click()
    await total('2.650,00', '3.050,00')
    await dialog.getByRole('button', { name: 'Schließen' }).click()
    if (await button('Mehr').isVisible()) await button('Mehr').click()
    await button('Haushaltsbuch').first().click()
    await button(/Giro · Monatsende/).click()
    await total('1.000,00', '2.700,00')
    console.log('Account statements, salary replacements, missing links and edits verified')
  } finally {
    await page.close()
  }
}
