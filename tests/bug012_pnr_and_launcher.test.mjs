import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const BASE_URL = 'http://127.0.0.1:5173'

test('BUG-012: PnrPredictorModal starts empty by default and stamps DEMO badge only on preset click', () => {
  const src = fs.readFileSync(path.resolve('src/components/PnrPredictorModal.jsx'), 'utf8')
  assert.match(src, /useState\(initialPnr \|\| ''\)/)
  assert.match(src, /useState\(null\)/)
  assert.doesNotMatch(src, /useState\(SAMPLE_PNR_PRESETS\[0\]\)/)
  assert.match(src, /data-testid="pnr-empty-state"/)
  assert.match(src, /data-testid="pnr-demo-badge"/)
})

test('BUG-012: Desktop assistant-launcher sits at bottom-right margin (20px) with sm:pb-20 clearance', () => {
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8')
  const app = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8')
  assert.match(css, /@media \(min-width:640px\)\{\.assistant-launcher\{right:20px;bottom:20px\}\}/)
  assert.match(app, /sm:pb-20/)
})

test('BUG-012 Live Browser: PNR modal opens empty (no pre-loaded 4523819204), Demo chip shows DEMO, and AI pill clears sidebar on 1440x900', async (t) => {
  let devUp = false
  try {
    const res = await fetch(`${BASE_URL}/api/health`)
    devUp = res.ok
  } catch {}
  if (!devUp) {
    t.skip('Dev server not running at http://127.0.0.1:5173/')
    return
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  try {
    await page.goto(`${BASE_URL}/planner`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.locator('text=/Loading TravelMate module/i').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
    const pnrBtn = page.locator('button:has-text("Check PNR Status")').first()
    await pnrBtn.waitFor({ state: 'visible', timeout: 10000 })

    // Check launcher bounding box vs sidebar card ("Click Analyze & suggest best") on 1440x900
    const overlapCheck = await page.evaluate(() => {
      const pill = document.querySelector('[data-testid="travelmate-ai-chat-launcher"]')?.getBoundingClientRect()
      const sidebarNote = Array.from(document.querySelectorAll('div, p')).find((el) => /Click Analyze & suggest best/i.test(el.textContent || '') && el.children.length === 0)?.getBoundingClientRect()
      if (!pill || !sidebarNote) return { ok: true, pill, sidebarNote }
      const overlaps = !(pill.right < sidebarNote.left || pill.left > sidebarNote.right || pill.bottom < sidebarNote.top || pill.top > sidebarNote.bottom)
      return { ok: !overlaps, pillTop: pill.top, sidebarBottom: sidebarNote.bottom }
    })
    assert.equal(overlapCheck.ok, true, `Floating pill overlaps sidebar card: ${JSON.stringify(overlapCheck)}`)

    // Open PNR modal -> must be empty, NOT showing 4523819204 / 92%
    await pnrBtn.click()
    await page.locator('[data-testid="pnr-empty-state"]').waitFor({ state: 'visible', timeout: 5000 })
    const emptyInput = await page.locator('[data-testid="pnr-input"]').inputValue()
    assert.equal(emptyInput, '')
    const modalTxt = await page.locator('[data-testid="pnr-modal-container"]').innerText()
    assert.equal(/92%/.test(modalTxt), false)

    // Clicking Demo preset populates PNR + explicit DEMO badge
    await page.locator('[data-testid="pnr-demo-preset-0"]').click()
    const demoBadge = await page.locator('[data-testid="pnr-demo-badge"]').innerText()
    assert.match(demoBadge, /DEMO/i)
  } finally {
    await browser.close()
  }
})
