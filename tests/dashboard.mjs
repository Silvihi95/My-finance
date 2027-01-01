import assert from 'node:assert/strict'
import { empty, newAsset, newLoan, newPayment, newPot } from '../src/model.ts'

function fixture() {
  const data = empty()
  const { plan } = data
  const date = '2027-01-01'
  const account = (id, name, amount, purpose = 'Zahlungsverkehr') => ({
    ...newAsset(),
    id,
    name,
    amount,
    purpose,
    date,
  })
  plan.assets = [
    account('giro', 'Giro', 10000),
    account('a', 'Sparen A', 4000, 'Freie Ersparnisse'),
    account('b', 'Sparen B', 2000, 'Freie Ersparnisse'),
    { ...account('car', 'Fahrzeug', 3000), type: 'Fahrzeug' },
  ]
  plan.pots = [
    { ...newPot(), id: 'travel', name: 'Reise', account: 'a', amount: 500, target: 1000 },
    {
      ...newPot(),
      id: 'buffer',
      name: 'Notgroschen',
      account: 'b',
      sourceAccount: 'giro',
      amount: 1000,
      monthly: 200,
      target: 5000,
      emergency: true,
    },
  ]
  plan.loans = [
    { ...newLoan(), name: 'Kredit', amount: 1200, months: 12, date: '2027-01-25', account: 'giro' },
  ]
  plan.payments = [
    {
      ...newPayment(),
      name: 'Sparrate A',
      type: 'Rücklage',
      amount: 300,
      date: '2027-01-05',
      account: 'giro',
      destination: 'a',
      changes: [{ date: '2027-07-01', monthly: 400 }],
    },
    {
      ...newPayment(),
      name: 'Erste Sparrate B',
      type: 'Rücklage',
      amount: 200,
      date: '2027-01-07',
      account: 'giro',
      destination: 'b',
      pot: 'buffer',
      interval: 'Einmalig',
    },
    {
      ...newPayment(),
      name: 'Anschaffung',
      amount: 2500,
      date: '2027-01-15',
      interval: 'Einmalig',
      funding: [{ type: 'Sparguthaben', account: 'a' }],
    },
    {
      ...newPayment(),
      name: 'Bonus',
      type: 'Einnahme',
      amount: 600,
      date: '2027-06-20',
      interval: 'Einmalig',
      account: 'giro',
      shares: [{ account: 'b', percent: 100 }],
    },
  ]
  return data
}

// Independent monthly expectations, starting with the balance before any planned transactions.
const a = [4000, 1800, 2100, 2400, 2700, 3000, 3300, 3700, 4100, 4500, 4900, 5300, 5700]
const b = [2000, 2200, 2400, 2600, 2800, 3000, 3800, 4000, 4200, 4400, 4600, 4800, 5000]
const gross = [19000, 16400, 16300, 16200, 16100, 16000, 16500, 16400, 16300, 16200, 16100, 16000, 15900]
const net = [17800, 15300, 15300, 15300, 15300, 15300, 15900, 15900, 15900, 15900, 15900, 15900, 15900]
const savings = a.map((n, i) => n + b[i])
const eur = (amount) => new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount)

export async function openTestPlan(page, url, data) {
  await page.clock.setFixedTime(new Date('2027-01-01T10:00:00Z'))
  await page.goto(url)
  await page.getByRole('button', { name: 'Neue Buchung' }).waitFor()
  await page.evaluate(async (data) => {
    const db = await new Promise((resolve) => {
      const request = indexedDB.open('MyFinance')
      request.onsuccess = () => resolve(request.result)
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('local', 'readwrite')
      tx.objectStore('local').put(data, 'data')
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
    })
    db.close()
  }, data)
  await page.reload()
  await page.getByRole('button', { name: 'Neue Buchung' }).waitFor()
}

export async function checkDashboard(browser, url) {
  const page = await browser.newPage({ locale: 'de-DE', timezoneId: 'Europe/Berlin' })
  try {
    await openTestPlan(page, url, fixture())
    const chart = page.getByRole('slider', { name: 'Diagrammzeitpunkt' })
    const values = page.locator('.chartValues')
    const select = page.getByLabel('Diagramm', { exact: true })
    await chart.waitFor()
    assert.equal(await chart.getAttribute('aria-valuemax'), '13')
    assert.equal(await page.locator('.heroTotal').innerText(), eur(net[0]))
    assert.deepEqual(await page.locator('.savingPair strong').allInnerTexts(), [
      eur(savings[0]),
      eur(savings[12]),
    ])
    async function readSeries(expected) {
      await chart.press('Home')
      for (let i = 0; i <= 12; i++) {
        if (i) await chart.press('ArrowRight')
        const date = await values.locator('small').innerText()
        if (!i) assert.match(date, /Anfangsbestand.*Ist/)
        else assert.ok(date.includes(new Date(2027, i - 1, 1).toLocaleDateString('de-DE', { month: 'long' })))
        assert.deepEqual(
          await values.locator('b').allInnerTexts(),
          expected.map((series) => eur(series[i])),
          date,
        )
      }
    }
    await readSeries([gross, net, savings])
    await select.selectOption('Kontostand')
    for (const [label, expected] of [
      ['Sparen A', a],
      ['Sparen B', b],
    ]) {
      await page.getByLabel('Diagrammkonto').selectOption({ label })
      await readSeries([expected])
    }
    await select.selectOption('Ersparnisse')
    await readSeries([savings])
    // Sample the selected point on the visible canvas, including the drop and recovery.
    const marker = async () =>
      chart.evaluate((canvas) => {
        const index = Number(canvas.getAttribute('aria-valuenow')) - 1
        const x = Math.round((66 + ((canvas.clientWidth - 96) * index) / 12) * window.devicePixelRatio)
        const pixels = canvas.getContext('2d').getImageData(x, 0, 1, canvas.height).data
        const ys = []
        for (let y = 0; y < canvas.height; y++) {
          if (pixels[4 * y] === 73 && pixels[4 * y + 1] === 134 && pixels[4 * y + 2] === 117) ys.push(y)
        }
        if (ys.length < 5) throw Error('Diagrammpunkt fehlt')
        return ys[Math.floor(ys.length / 2)]
      })
    await chart.press('Home')
    const initial = await marker()
    await chart.press('ArrowRight')
    const january = await marker()
    await chart.press('ArrowRight')
    const february = await marker()
    await chart.press('End')
    const december = await marker()
    assert.ok(january > initial && february < january && december < february)
    for (const [label, expected] of [
      ['Alle Sparkonten', savings],
      ['Notgroschen', savings.map((_, i) => 1000 + 200 * i)],
      ['Zweckgebundene Rücklagen', savings.map(() => 500)],
      ['Frei verfügbare Rücklagen', savings.map((n, i) => n - 1500 - 200 * i)],
      ['Verfügbares Guthaben', gross.map((n, i) => n - 4500 - 200 * i)],
    ]) {
      await select.selectOption(label)
      await readSeries([expected])
    }
    await select.selectOption('Sparraten')
    assert.equal(await chart.getAttribute('aria-valuemax'), '12')
    await chart.press('Home')
    const monthlyRates = [500, 500, 500, 500, 500, 1100, 600, 600, 600, 600, 600, 600]
    for (let i = 0; i < 12; i++) {
      if (i) await chart.press('ArrowRight')
      assert.equal(await values.locator('b').innerText(), eur(monthlyRates[i]))
    }
    const asOf = page.getByLabel('Planungsstichtag')
    for (const [date, expected] of [
      ['2027-01-06', 6300],
      ['2027-01-14', 6500],
      ['2027-01-15', 4000],
    ]) {
      await asOf.fill(date)
      assert.equal(await page.locator('.savingPair strong').first().innerText(), eur(expected))
      assert.equal(await page.locator('.savingPair strong').last().innerText(), eur(10700))
    }
    await page.getByLabel('Vermögensstand').selectOption('Ist')
    assert.equal(await page.locator('.savingPair strong').first().innerText(), eur(6000))
    console.log('Dashboard: opening balance, 12 month ends, account balances, reserves and canvas verified')
  } finally {
    await page.close()
  }
}
