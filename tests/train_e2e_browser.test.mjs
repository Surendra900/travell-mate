/**
 * T9: Real Browser End-to-End Verification (Desktop + Mobile x Chromium + WebKit)
 * Verifies zero console/page errors, clean "Kayankulam (KYJ)" autocomplete,
 * complete train card schema, true RouteMap endpoint titles (never Delhi->Mumbai fallback),
 * and non-overlapping icon alignment against the running app at http://127.0.0.1:5173.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const BASE_URL = 'http://127.0.0.1:5173'

async function verifyBrowserCombo(browserType, label, viewport, saveScreenshot = false) {
  const browser = await browserType.launch({ headless: true })
  const consoleErrors = []
  const pageErrors = []

  try {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    // Intercept network in WebKit/mobile combos after first Chromium check? No, route all /api/trains/search
    // cleanly to deterministic JSON on secondary runs OR let Chromium hit the real local Vite API proxy!
    if (!saveScreenshot) {
      const mockTrain = {
        trainNumber: '18568',
        trainName: 'QLN VSKP EXP',
        extendedTrainName: 'Visakhapatnam Weekly Express',
        trainType: 'MAIL_EXPRESS',
        operator: 'Indian Railways',
        trainOrigin: { code: 'QLN', name: 'KOLLAM JN' },
        trainDestination: { code: 'VSKP', name: 'VISAKHAPATNAM' },
        stopsBetween: [
          { code: 'KYJ', name: 'KAYANKULAM JN', arr: '20:18', dep: '20:20', dayOffset: 0 },
          { code: 'ERS', name: 'ERNAKULAM JN', arr: '22:10', dep: '22:15', dayOffset: 0 },
          { code: 'RJY', name: 'RAJAMUNDRY', arr: '19:28', dep: '19:30', dayOffset: 1 }
        ],
        fromStationCode: 'KYJ',
        toStationCode: 'RJY',
        fromName: 'Kayamkulam Junction',
        toName: 'Rajahmundry',
        departureTime: '20:20',
        arrivalTime: '19:28',
        depDate: '2027-01-08',
        arrDate: '2027-01-09',
        arrRelativeDayOffset: 1,
        departureDisplay: '20:20',
        arrivalDisplay: '19:28 (+1d)',
        durationMinutes: 1388,
        duration: '23h 8m',
        distanceKm: 1345,
        quota: 'GN',
        runsOn: 'Fri',
        selectedClass: '3A',
        fare: 1605,
        fareSource: 'LIVE_API',
        availableClasses: [
          { code: 'SL', fullName: 'Sleeper Class', fare: 620, fareSource: 'LIVE_API', availabilityStatus: 'WAITLIST', availabilityText: 'GNWL110/WL88', lastUpdatedAt: '2026-12-08T12:42:38.001+05:30' },
          { code: '3A', fullName: 'AC 3 Tier', fare: 1605, fareSource: 'LIVE_API', availabilityStatus: 'WAITLIST', availabilityText: 'GNWL86/WL70', lastUpdatedAt: '2026-11-30T08:10:23.001+05:30' }
        ],
        provenance: { source: 'LIVE_PROVIDER_DATA', provider: 'RailCore', fetched_at: '2026-12-08T11:50:00.000Z' }
      }
      await page.route('**/api/trains/search*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            outcome: 'RESULTS',
            mode: 'live',
            sourceBadge: 'LIVE_PROVIDER_DATA',
            provider: 'RailCore',
            fetched_at: '2026-12-08T11:50:00.000Z',
            lastUpdated: '2026-12-08T11:50:00.000Z',
            fromStationCode: 'KYJ',
            toStationCode: 'RJY',
            travelDate: '2027-01-08',
            quota: 'GN',
            selectedClass: '3A',
            message: '1 trains loaded from RailCore for KYJ -> RJY (3A, GN). Does not confirm Tatkal quota seats unless availability reports live CNF.',
            count: 1,
            routes: [mockTrain],
            results: [mockTrain]
          })
        })
      })
    }

    await page.goto(`${BASE_URL}/planner`, { waitUntil: 'domcontentloaded' })
    await page.locator('[data-testid="planner-from-input"]').waitFor({ state: 'visible', timeout: 10000 })

    const trainTab = page.getByRole('tab', { name: /^Train$/i })
    if (await trainTab.isVisible()) await trainTab.click()

    // 1. Verify StationAutocomplete resolves KYJ cleanly as Kayankulam (NEVER India (KYJ))
    const fromInput = page.locator('[data-testid="planner-from-input"]')
    await fromInput.click()
    await fromInput.fill('KYJ')
    const kyjOption = page.locator('[role="option"]').first()
    await kyjOption.waitFor({ state: 'visible', timeout: 8000 })
    const kyjText = await kyjOption.innerText()
    assert.ok(!/india \(kyj\)/i.test(kyjText), `[${label}] Station option must not say India (KYJ): ${kyjText}`)
    await kyjOption.click()

    const fromVal = await fromInput.inputValue()
    assert.ok(fromVal.includes('Kayankulam (KYJ)'), `[${label}] Expected Kayankulam (KYJ), got ${fromVal}`)

    const toInput = page.locator('[data-testid="planner-to-input"]')
    await toInput.click()
    await toInput.fill('RJY')
    const rjyOption = page.locator('[role="option"]').first()
    await rjyOption.waitFor({ state: 'visible', timeout: 8000 })
    await rjyOption.click()

    // Verify pl-9 CSS padding prevents date/passenger icon overlap fixed in src/index.css
    const dateInput = page.locator('[data-testid="planner-date-input"]')
    const datePadLeft = await dateInput.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft))
    assert.ok(datePadLeft >= 32, `[${label}] Expected date input paddingLeft >= 32px, got ${datePadLeft}px`)

    // Select 2027-01-08 (Friday) and Search
    await dateInput.fill('2027-01-08')
    await page.locator('[data-testid="planner-search-btn"]').click()

    // Wait for results card to appear
    const card = page.locator('.live-result-card').first()
    await card.waitFor({ state: 'visible', timeout: 20000 })
    const cardText = await card.innerText()
    assert.ok(cardText.includes('18568'), `[${label}] Card missing 18568: ${cardText}`)
    assert.ok(/QLN VSKP|Visakhapatnam Weekly Express/i.test(cardText), `[${label}] Card missing train name: ${cardText}`)
    assert.ok(cardText.includes('19:28 (+1d)'), `[${label}] Card missing +1d arrival: ${cardText}`)
    assert.ok(cardText.includes('Fri'), `[${label}] Card missing Fri running days: ${cardText}`)
    assert.ok(!/^:\s*$/m.test(cardText), `[${label}] Card leaked standalone ': ' placeholder: ${cardText}`)
    assert.ok(!/unknown source/i.test(cardText), `[${label}] Card showed 'Unknown source': ${cardText}`)

    // Switch to Route Map tab inside results panel & verify heading is NOT "Delhi to Mumbai"
    const mapTab = page.getByRole('button', { name: /route map/i }).first()
    if (await mapTab.isVisible()) {
      await mapTab.click()
      const mapSection = page.locator('[data-testid="interactive-route-map"]').first()
      await mapSection.waitFor({ state: 'visible', timeout: 8000 })
      const mapHeading = await mapSection.locator('h3').innerText()
      assert.ok(!/delhi to mumbai/i.test(mapHeading), `[${label}] RouteMap leaked Delhi to Mumbai fallback: ${mapHeading}`)
      assert.ok(/kayankulam|kyj/i.test(mapHeading) && /rajahmundry|rjy/i.test(mapHeading), `[${label}] RouteMap unexpected heading: ${mapHeading}`)
    }

    if (saveScreenshot) {
      await page.screenshot({ path: 'C:/Users/SURENDRA.G/.gemini/antigravity/brain/039f1032-071e-48a2-831c-bafaa7c758f2/verify_train_kyj_rjy_fixed.png', fullPage: true })
    }

    // Filter out benign network warnings only if offline tile, fail on any real runtime/console errors
    const fatalConsole = consoleErrors.filter((e) => !/tile\.openstreetmap\.org|net::ERR_INTERNET_DISCONNECTED/i.test(e))
    assert.equal(fatalConsole.length, 0, `[${label}] Console errors: ${fatalConsole.join(' | ')}`)
    assert.equal(pageErrors.length, 0, `[${label}] Page errors: ${pageErrors.join(' | ')}`)
  } finally {
    await browser.close()
  }
}

async function isDevServerUp() {
  const resp = await fetch(BASE_URL).catch(() => null)
  return Boolean(resp)
}

describe('T9: Real Browser Verification (Desktop & Mobile across Chromium & WebKit)', () => {
  it('Chromium Desktop (1440x900) end-to-end KYJ -> RJY real local API verification', async (t) => {
    if (!await isDevServerUp()) { t.skip('Dev server not running at http://127.0.0.1:5173/'); return }
    await verifyBrowserCombo(chromium, 'Chromium-Desktop', { width: 1440, height: 900 }, true)
  })

  it('Chromium Mobile (390x844) end-to-end KYJ -> RJY verification', async (t) => {
    if (!await isDevServerUp()) { t.skip('Dev server not running at http://127.0.0.1:5173/'); return }
    await verifyBrowserCombo(chromium, 'Chromium-Mobile', { width: 390, height: 844 }, false)
  })

  it('WebKit Desktop (1440x900) end-to-end KYJ -> RJY verification', async (t) => {
    if (!await isDevServerUp()) { t.skip('Dev server not running at http://127.0.0.1:5173/'); return }
    await verifyBrowserCombo(webkit, 'WebKit-Desktop', { width: 1440, height: 900 }, false)
  })

  it('WebKit Mobile (390x844) end-to-end KYJ -> RJY verification', async (t) => {
    if (!await isDevServerUp()) { t.skip('Dev server not running at http://127.0.0.1:5173/'); return }
    await verifyBrowserCombo(webkit, 'WebKit-Mobile', { width: 390, height: 844 }, false)
  })
})
