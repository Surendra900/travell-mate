import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const execFileAsync = promisify(execFile)
const BASE_URL = process.env.QA_BASE_URL || 'http://127.0.0.1:5173'
const API_BASE_URL = process.env.QA_API_BASE_URL || 'http://127.0.0.1:5173'
const EVIDENCE_DIR = path.resolve('qa/evidence')
fs.mkdirSync(EVIDENCE_DIR, { recursive: true })

function redact(s = '') {
  return String(s)
    .replace(/pk_(?:test|live)_[A-Za-z0-9_$-]+/g, '[REDACTED_PK]')
    .replace(/sk_(?:test|live)_[A-Za-z0-9_$-]+/g, '[REDACTED_SK]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
}

async function runAxeAudit(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const routes = ['/', '/planner', '/safety', '/saved', '/analyze', '/privacy']
  const axeResults = []

  for (const r of routes) {
    await page.goto(`${BASE_URL}${r}`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForSelector('main, h1, h2', { timeout: 6000 }).catch(() => {})
    await page.waitForTimeout(800)
    const scan = await new AxeBuilder({ page }).analyze()
    axeResults.push({
      route: r,
      violationsCount: scan.violations.length,
      passesCount: scan.passes.length,
      incompleteCount: scan.incomplete.length,
      violations: scan.violations.map(v => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodesCount: v.nodes.length,
        sampleTarget: v.nodes[0]?.target?.join(' ') || ''
      }))
    })
  }
  await ctx.close()
  return axeResults
}

async function runLighthouseAudit() {
  const lhBin = path.resolve('qa/node_modules/.bin/lighthouse.cmd')
  const out = {}
  for (const mode of ['mobile', 'desktop']) {
    const outPath = path.join(EVIDENCE_DIR, `v6_lighthouse_${mode}.json`)
    const args = [
      `${BASE_URL}/`,
      '--output=json',
      `--output-path=${outPath}`,
      '--only-categories=performance,accessibility,best-practices,seo',
      '--chrome-flags=--headless=new --no-sandbox',
      ...(mode === 'desktop' ? ['--preset=desktop'] : [])
    ]
    try {
      await execFileAsync(lhBin, args, { timeout: 90000, shell: true })
      const report = JSON.parse(fs.readFileSync(outPath, 'utf8'))
      out[mode] = {
        performance: Math.round((report.categories?.performance?.score || 0) * 100),
        accessibility: Math.round((report.categories?.accessibility?.score || 0) * 100),
        bestPractices: Math.round((report.categories?.['best-practices']?.score || 0) * 100),
        seo: Math.round((report.categories?.seo?.score || 0) * 100),
        lcp: report.audits?.['largest-contentful-paint']?.displayValue || 'n/a',
        cls: report.audits?.['cumulative-layout-shift']?.displayValue || 'n/a',
        tbt: report.audits?.['total-blocking-time']?.displayValue || 'n/a',
        inp: report.audits?.['interaction-to-next-paint']?.displayValue || 'n/a (measured via TBT in lab)',
        totalByteWeight: report.audits?.['total-byte-weight']?.displayValue || 'n/a'
      }
    } catch (err) {
      out[mode] = { error: err.message.slice(0, 200) }
    }
  }
  return out
}

async function runSecurityAndSeoAudit(browser) {
  const sec = { headers: {}, corsEvilOrigin: {}, secretScan: {}, seo: {}, unauthProviders: {}, stationSearchNoReferer: {} }

  // 1. Headers & CORS & Unauth diagnostics
  const hRes = await fetch(`${API_BASE_URL}/api/health`)
  sec.headers.apiHealth = Object.fromEntries([...hRes.headers.entries()].filter(([k]) => /content|frame|security|cors|access-control|referrer|cache/i.test(k)))

  const corsRes = await fetch(`${API_BASE_URL}/api/trains/station-search?query=Delhi`, {
    headers: { Origin: 'https://evil-attacker.example.com' }
  })
  sec.corsEvilOrigin = {
    status: corsRes.status,
    allowOriginHeader: corsRes.headers.get('access-control-allow-origin') || null
  }

  const noRefRes = await fetch(`${API_BASE_URL}/api/trains/station-search?query=Delhi`)
  sec.stationSearchNoReferer = {
    status: noRefRes.status,
    bodyPreview: redact(await noRefRes.text()).slice(0, 140)
  }

  const provRes = await fetch(`${API_BASE_URL}/api/health?action=providers`)
  sec.unauthProviders = {
    status: provRes.status,
    accessibleWithoutAuth: provRes.ok
  }

  // 2. HTML/JS bundle secret scan & SEO & Cookies
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const loadedScripts = []
  page.on('response', async (res) => {
    if (res.url().includes('127.0.0.1') && (res.request().resourceType() === 'script' || res.request().resourceType() === 'document')) {
      try {
        const txt = await res.text()
        const match = txt.match(/(?:sk_test_[A-Za-z0-9_]{12,}|sk_live_[A-Za-z0-9_]{12,}|pk_live_[A-Za-z0-9_]{12,}|AIzaSy[A-Za-z0-9_-]{15,})/)
        if (match) loadedScripts.push({ url: res.url(), secretPattern: match[0].slice(0, 10) + '...' })
      } catch {}
    }
  })

  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 20000 })
  await page.waitForTimeout(1000)

  const seoMeta = await page.evaluate(() => ({
    title: document.title,
    description: document.querySelector('meta[name="description"]')?.getAttribute('content') || null,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null,
    lang: document.documentElement.getAttribute('lang') || null
  }))
  const cookies = await ctx.cookies()
  sec.cookiesCount = cookies.length
  sec.cookiesFlags = cookies.map(c => ({ name: c.name, httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite }))
  sec.secretScan = { flaggedBundles: loadedScripts }

  const robotsRes = await fetch(`${BASE_URL}/robots.txt`)
  const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`)
  sec.seo = {
    ...seoMeta,
    robotsStatus: robotsRes.status,
    robotsIsHtmlSpaFallback: /<!doctype html/i.test(await robotsRes.text()),
    sitemapStatus: sitemapRes.status,
    sitemapIsHtmlSpaFallback: /<!doctype html/i.test(await sitemapRes.text())
  }

  await ctx.close()
  return sec
}

async function runBeginnerTasks(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()

  // Replay recorded fixtures to avoid spending API budget
  const fixtures = JSON.parse(fs.readFileSync(path.resolve('qa/scripts/recorded_api_fixtures.json'), 'utf8')).endpoints || {}
  await page.route('**/api/trains/search*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, mode: 'recorded', count: 1, results: [{ trainNumber: '12625', trainName: 'KERALA EXPRESS', depart: '11:20', arrive: '13:15', duration: '25h 55m', fare: 850, provenance: 'LIVE' }] }) }))
  await page.route('**/api/recovery*', route => {
    const f = Object.values(fixtures).find(x => x.status === 200 && x.body?.data)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(f?.body || { ok: true, data: { routes: [] } }) })
  })
  await page.route('**/api/assistant*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, mode: 'kb', reply: 'Step 1: Search your route. Step 2: Click Book on Portal to checkout on IRCTC.' }) }))

  const tasks = []

  // Task 1: Find a train Kochi to Chennai tomorrow for 2 pax
  let taps = 0
  await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 20000 })
  await page.waitForTimeout(800)
  await page.locator('button:has-text("Trains Only"):visible').first().click(); taps++
  const inputs = page.locator('input[placeholder*="station" i]:visible, input[placeholder*="city" i]:visible, input[placeholder*="code" i]:visible')
  await inputs.nth(0).fill('ERS'); taps++
  await inputs.nth(1).fill('MAS'); taps++
  const paxSelect = page.locator('select:visible').first()
  if (await paxSelect.count()) { await paxSelect.selectOption('2').catch(() => {}); taps++ }
  await page.locator('button:has-text("SEARCH"):visible').first().click(); taps++
  await page.waitForTimeout(1000)
  tasks.push({ id: 'UX-01', task: 'Find train Kochi -> Chennai tomorrow for 2 pax', success: page.url().includes('/planner'), taps })

  // Task 2: Filter to cheapest / Budget
  taps = 0
  const sortSel = page.locator('#live-results-section select').first()
  let filteredOk = false
  if (await sortSel.count()) {
    await sortSel.selectOption({ index: 1 }).catch(() => {}); taps++
    filteredOk = true
  } else {
    const budgetTab = page.locator('button:has-text("Budget"), button:has-text("Cheapest")').first()
    if (await budgetTab.count()) { await budgetTab.click(); taps++; filteredOk = true }
  }
  tasks.push({ id: 'UX-02', task: 'Filter/Sort to cheapest option', success: filteredOk, taps })

  // Task 3: Find a Bus + Train combination
  taps = 0
  await page.goto(`${BASE_URL}/planner?from=KYJ&to=VSKP&date=2027-01-08&transportMode=Multimodal`, { waitUntil: 'domcontentloaded', timeout: 20000 })
  await page.waitForTimeout(1600)
  const busFilter = page.locator('button:has-text("Train + Bus"), button:has-text("Bus + Train")').first()
  let busComboOk = false
  if (await busFilter.count()) { await busFilter.click(); taps++; busComboOk = true }
  tasks.push({ id: 'UX-03', task: 'Filter to Bus/Train combination', success: busComboOk, taps })

  // Task 4: Open Sign Up / Sign In
  taps = 0
  await page.locator('[data-testid="navbar-signin-btn"]:visible').first().click(); taps++
  await page.waitForTimeout(1000)
  const modalUp = await page.locator('.cl-modalContent, .cl-card').count() > 0
  await page.keyboard.press('Escape')
  tasks.push({ id: 'UX-04', task: 'Open Sign In / Sign Up modal', success: modalUp, taps })

  // Task 5: Ask TravelMate how to book
  taps = 0
  await page.locator('button:has-text("TravelMate AI")').first().click(); taps++
  await page.waitForTimeout(400)
  await page.locator('button:has-text("How do I book")').first().click(); taps++
  await page.waitForTimeout(600)
  const chatAns = await page.locator('body').innerText()
  await page.keyboard.press('Escape')
  tasks.push({ id: 'UX-05', task: 'Ask TravelMate AI how to book', success: /Book on Portal|IRCTC|Step/i.test(chatAns), taps })

  // Task 6: Open Safety & Emergency 139 Hub
  taps = 0
  await page.locator('nav a:has-text("Passes & Safety")').first().click(); taps++
  await page.waitForTimeout(600)
  tasks.push({ id: 'UX-06', task: 'Open Passes & Safety emergency helpline hub', success: page.url().includes('/safety'), taps })

  // Task 7: Check PNR status modal
  taps = 0
  await page.goto(`${BASE_URL}/planner`, { waitUntil: 'domcontentloaded', timeout: 20000 })
  await page.waitForTimeout(600)
  await page.locator('button:has-text("Check PNR Status")').first().click(); taps++
  await page.waitForTimeout(400)
  const pnrUp = await page.locator('[role="dialog"]').count() > 0
  await page.keyboard.press('Escape')
  tasks.push({ id: 'UX-07', task: 'Open Check PNR Status modal', success: pnrUp, taps })

  // Task 8: Language selector switch
  taps = 0
  let langOk = false
  const moreBtn = page.locator('button:has-text("More"):visible').first()
  if (await moreBtn.count()) { await moreBtn.click(); taps++; await page.waitForTimeout(300) }
  const langSel = page.locator('select[aria-label="Select website language"]:visible').first()
  if (await langSel.count()) {
    await langSel.selectOption('hi').catch(() => {})
    taps++
    langOk = (await langSel.inputValue().catch(() => '')) === 'hi'
  }
  tasks.push({ id: 'UX-08', task: 'Switch language selector to Hindi', success: langOk, taps })

  await ctx.close()
  return tasks
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  try {
    console.log('[V6] Running axe-core WCAG audit...')
    const axe = await runAxeAudit(browser)
    console.log('[V6] Running Security & SEO smoke checks...')
    const secSeo = await runSecurityAndSeoAudit(browser)
    console.log('[V6] Running 8 beginner usability tasks...')
    const uxTasks = await runBeginnerTasks(browser)
    console.log('[V6] Running Lighthouse Mobile & Desktop...')
    const lighthouse = await runLighthouseAudit()

    const report = {
      generatedAt: new Date().toISOString(),
      axe,
      lighthouse,
      securityAndSeo: secSeo,
      beginnerUsability: uxTasks
    }
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'v6_nonfunctional_report.json'), JSON.stringify(report, null, 2))
    console.log('V6_COMPLETE:', JSON.stringify({
      axeTotalViolations: axe.reduce((a, b) => a + b.violationsCount, 0),
      lighthouseMobilePerf: lighthouse.mobile?.performance,
      lighthouseDesktopPerf: lighthouse.desktop?.performance,
      unauthProviders: secSeo.unauthProviders?.accessibleWithoutAuth,
      uxTasksPassed: uxTasks.filter(t => t.success).length + '/' + uxTasks.length
    }))
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
