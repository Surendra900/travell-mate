import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const lighthouse = require('../node_modules/lighthouse/core/index.cjs')
const PREVIEW_URL = 'http://127.0.0.1:4173'

async function runLighthouse(port, preset) {
  const flags = {
    port,
    output: 'json',
    logLevel: 'error',
    onlyCategories: ['performance', 'accessibility', 'seo'],
    formFactor: preset === 'desktop' ? 'desktop' : 'mobile',
    screenEmulation: preset === 'desktop'
      ? { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }
      : { mobile: true, width: 390, height: 844, deviceScaleFactor: 2, disabled: false },
    throttlingMethod: 'simulate'
  }
  const runnerResult = await lighthouse(`${PREVIEW_URL}/`, flags)
  const lhr = runnerResult.lhr
  return {
    performanceScore: Math.round((lhr.categories.performance?.score || 0) * 100),
    accessibilityScore: Math.round((lhr.categories.accessibility?.score || 0) * 100),
    seoScore: Math.round((lhr.categories.seo?.score || 0) * 100),
    lcpMs: Math.round(lhr.audits['largest-contentful-paint']?.numericValue || 0),
    cls: Number((lhr.audits['cumulative-layout-shift']?.numericValue || 0).toFixed(4)),
    tbtMs: Math.round(lhr.audits['total-blocking-time']?.numericValue || 0),
    totalBytesKiB: Math.round((lhr.audits['total-byte-weight']?.numericValue || 0) / 1024)
  }
}

async function main() {
  // 1. Offline reload verification on production vite preview (with SW active)
  const browser = await chromium.launch({ headless: true })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const offlineErrors = []
  page.on('pageerror', e => offlineErrors.push(e.message))
  await page.goto(`${PREVIEW_URL}/planner`, { waitUntil: 'networkidle', timeout: 25000 })
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false
    const reg = await navigator.serviceWorker.getRegistration()
    return Boolean(reg?.active && navigator.serviceWorker.controller)
  }, null, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(800)

  // Reload offline via Service Worker precache
  await ctx.setOffline(true)
  let reloadErr = null
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch((e) => { reloadErr = e.message })
  await page.waitForTimeout(1200)
  const offlineBody = await page.locator('body').innerText().catch(() => '')
  const offlineOk = /TravelMate|Offline|Network|Planner/i.test(offlineBody) && offlineBody.trim().length > 20
  await browser.close()

  // 2. Lighthouse Mobile & Desktop on production vite preview
  const lhPort = 9229
  const lhBrowser = await chromium.launch({ headless: true, args: [`--remote-debugging-port=${lhPort}`] })
  let mobile = null
  let desktop = null
  try {
    mobile = await runLighthouse(lhPort, 'mobile')
    desktop = await runLighthouse(lhPort, 'desktop')
  } finally {
    await lhBrowser.close()
  }

  const out = {
    measuredAt: new Date().toISOString(),
    target: PREVIEW_URL,
    offlineReload: { ok: offlineOk, textLen: offlineBody.trim().length, reloadErr, offlineErrors, snippet: offlineBody.replace(/\s+/g, ' ').slice(0, 120) },
    lighthouse: { mobile, desktop }
  }
  fs.writeFileSync(path.resolve('qa/evidence/bug007_preview_metrics.json'), JSON.stringify(out, null, 2))
  console.log('BUG007_PREVIEW_METRICS:', JSON.stringify(out, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
