import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from 'vite'

const server = process.argv[2]
  ? null
  : await preview({ base: '/My-Finance/', preview: { host: '127.0.0.1', port: 0 } })
const url = process.argv[2] || server.resolvedUrls.local[0]
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
let ctx
try {
  // Chrome requires a regular profile for installation. Playwright deletes this temporary profile on close.
  ctx = await chromium.launchPersistentContext('', existsSync(chrome) ? { executablePath: chrome } : {})
  const page = ctx.pages()[0]
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const response = await page.goto(url)
  assert.ok(response.ok())
  await page.getByRole('button', { name: 'Neue Buchung' }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const cdp = await ctx.newCDPSession(page)
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  assert.deepEqual(installabilityErrors, [])
  const { manifest } = await cdp.send('Page.getAppManifest')
  assert.match(manifest.display, /^(k)?standalone$/i)
  assert.equal(manifest.name, 'MyFinance')
  console.log('Installability and manifest OK')
  await page.getByRole('button', { name: 'Beispieldaten ansehen' }).click()
  for (const name of ['Vermögen', 'Notgroschen', 'Finanzkalender', 'Altersvorsorge', 'Jahresplanung', 'Szenarien']) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('heading', { name, level: 1 }).waitFor()
  }
  await ctx.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Neue Buchung' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Navigation and offline reload OK:', url)
} finally {
  await ctx?.close()
  server?.httpServer.close()
}
