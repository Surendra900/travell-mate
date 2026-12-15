import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'

const BASE_URL = 'http://127.0.0.1:5173'
const EVIDENCE_DIR = path.resolve('qa/evidence')
const FIXTURES_PATH = path.resolve('qa/scripts/recorded_api_fixtures.json')
fs.mkdirSync(EVIDENCE_DIR, { recursive: true })

function redactValue(val) {
  if (typeof val === 'string') {
    return val
      .replace(/pk_(?:test|live)_[A-Za-z0-9_$-]+/g, '[REDACTED_PK]')
      .replace(/sk_(?:test|live)_[A-Za-z0-9_$-]+/g, '[REDACTED_SK]')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
  }
  if (Array.isArray(val)) return val.map(redactValue)
  if (val && typeof val === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(val)) {
      if (/api[_-]?key|secret|token|authorization|cookie/i.test(k)) {
        out[k] = '[REDACTED]'
      } else {
        out[k] = redactValue(v)
      }
    }
    return out
  }
  return val
}

const CORRIDORS = [
  { id: 'C1', mode: 'Train', from: 'NDLS', to: 'CNB', date: '2026-12-28', label: 'New Delhi -> Kanpur (Train)' },
  { id: 'C2', mode: 'Train', from: 'KYJ', to: 'RJY', date: '2027-01-08', label: 'Kayamkulam -> Rajahmundry (Train)' },
  { id: 'C3', mode: 'Bus', from: 'SC', to: 'WL', date: '2026-12-28', label: 'Secunderabad -> Warangal (Bus)' },
  { id: 'C4', mode: 'Flight', from: 'DEL', to: 'BLR', date: '2027-01-05', label: 'Delhi -> Bengaluru (Flight)' },
  { id: 'C5', mode: 'Multimodal', from: 'MAS', to: 'JAT', date: '2026-12-31', label: 'Chennai -> Jammu Tawi (Multimodal)' },
  { id: 'C6', mode: 'Multimodal', from: 'KYJ', to: 'VSKP', date: '2027-01-08', label: 'Kayamkulam -> Visakhapatnam (Multimodal)' },
  { id: 'C7', mode: 'Multimodal', from: 'CAPE', to: 'SML', date: '2027-01-05', label: 'Kanyakumari -> Shimla (3+ Leg Multimodal)' },
  { id: 'C8', mode: 'Multimodal', from: 'NDLS', to: 'MMCT', date: '2026-12-28', label: 'New Delhi -> Mumbai Central (Multimodal)' }
]

async function waitForResultsDone(page, timeoutMs = 60000) {
  const start = Date.now()
  let clickedSearch = false
  while (Date.now() - start < timeoutMs) {
    const state = await page.evaluate(() => {
      const sec = document.querySelector('#live-results-section')
      if (!sec) return { open: false, loading: false, cards: 0, error: false }
      const txt = sec.innerText || ''
      const loading = /Searching live|Scanning combinations|Loading live|Fetching/i.test(txt)
      const directCards = sec.querySelectorAll('.live-result-card').length
      const multiCards = sec.querySelectorAll('[data-testid="combination-pair-badge"]').length
      const error = /Unable to load direct provider|Found 0 trains, 0 flights, 0 buses|Could not connect/i.test(txt)
      return { open: true, loading, cards: directCards + multiCards, error }
    })
    if (!state.open && !clickedSearch && Date.now() - start > 2500) {
      clickedSearch = true
      const viewBtn = page.locator('button:has-text("View Latest Search Results"), button:has-text("Search Available"), button:has-text("Search Multi-Modal"), button:has-text("Search Flight"), button:has-text("Search Bus")').first()
      if (await viewBtn.count()) await viewBtn.click().catch(() => {})
    }
    if (state.open && !state.loading && (state.cards > 0 || (state.error && Date.now() - start > 4000))) {
      await page.waitForTimeout(1500)
      return true
    }
    await page.waitForTimeout(900)
  }
  return false
}

async function main() {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()

  const recordedFixtures = {
    recordedAt: new Date().toISOString(),
    endpoints: {}
  }

  const spotChecks = []
  const corridorSummaries = []

  try {
    // Capture station-search baseline too (1 call)
    const stRes = await page.request.get(`${BASE_URL}/api/trains/station-search?query=Delhi`)
    const stJson = redactValue(await stRes.json().catch(() => null))
    recordedFixtures.endpoints['station-search:Delhi'] = { status: stRes.status(), body: stJson }

    for (const c of CORRIDORS) {
      const capturedResponses = []
      const listener = async (res) => {
        const url = res.url()
        if (url.includes('/api/trains/search') || url.includes('/api/buses/search') || url.includes('/api/flights/search') || url.includes('/api/recovery')) {
          try {
            const json = await res.json()
            const parsed = new URL(url)
            const key = `${parsed.pathname}${parsed.search}`
            const cleanJson = redactValue(json)
            capturedResponses.push({ url: key, status: res.status(), body: cleanJson })
            recordedFixtures.endpoints[key] = { status: res.status(), body: cleanJson }
          } catch {}
        }
      }
      page.on('response', listener)

      const targetUrl = `${BASE_URL}/planner?from=${encodeURIComponent(c.from)}&to=${encodeURIComponent(c.to)}&date=${c.date}&transportMode=${c.mode}&passengers=1`
      console.log(`[V7] Running ${c.id} (${c.label}) -> ${targetUrl}`)
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 })
      const finished = await waitForResultsDone(page, 65000)
      // Scroll results section into view if open before screenshot
      await page.locator('#live-results-section').scrollIntoViewIfNeeded().catch(() => {})
      await page.waitForTimeout(400)

      // Scrape rendered UI cards cleanly
      const uiData = await page.evaluate(() => {
        const direct = Array.from(document.querySelectorAll('.live-result-card')).slice(0, 12).map((el, idx) => ({
          idx,
          text: el.innerText.replace(/\s+/g, ' ').trim(),
          title: el.querySelector('h3')?.innerText?.trim() || '',
          badges: Array.from(el.querySelectorAll('span')).map(s => s.innerText.trim()).filter(Boolean).slice(0, 12)
        }))

        const multiCards = Array.from(document.querySelectorAll('[data-testid="combination-pair-badge"]')).slice(0, 10).map((badgeEl, idx) => {
          const card = badgeEl.closest('.rounded-lg, .rounded-xl, article, section') || badgeEl.parentElement?.parentElement?.parentElement
          const text = (card?.innerText || '').replace(/\s+/g, ' ').trim()
          const fareText = card?.querySelector('[data-testid="itinerary-total-fare"]')?.innerText?.trim() || ''
          const legs = Array.from(card?.querySelectorAll('.multimodal-timeline-leg') || []).map(l => l.innerText.replace(/\s+/g, ' ').trim())
          return {
            idx,
            pair: badgeEl.innerText.trim(),
            fareText,
            legsCount: legs.length,
            legs,
            textPreview: text.slice(0, 500)
          }
        })

        return {
          directCount: document.querySelectorAll('.live-result-card').length,
          multiCount: document.querySelectorAll('[data-testid="combination-pair-badge"]').length,
          direct,
          multiCards,
          bodyFlags: {
            hasLoading: /Searching live|Scanning combinations/i.test(document.body.innerText),
            hasFallback: /FALLBACK|TIMETABLE|ESTIMATE/i.test(document.body.innerText),
            hasUnavailableBanner: /Unable to load|No verified/i.test(document.body.innerText)
          }
        }
      })

      await page.screenshot({ path: path.join(EVIDENCE_DIR, `v7_${c.id}_${c.mode.toLowerCase()}.png`), fullPage: false })
      page.off('response', listener)

      // Compare raw API results vs UI cards
      const primaryApi = capturedResponses.find(r =>
        c.mode === 'Multimodal' ? r.url.includes('/api/recovery') : r.url.includes(`/api/${c.mode.toLowerCase() === 'bus' ? 'buses' : c.mode.toLowerCase() === 'flight' ? 'flights' : 'trains'}/search`)
      ) || capturedResponses[0]

      const rawResults = primaryApi?.body?.results || primaryApi?.body?.itineraries || primaryApi?.body?.combinations || []
      const rawTrainsDirect = primaryApi?.body?.directTrains || primaryApi?.body?.directResults || []

      // Audit direct cards (up to 5 per corridor)
      for (const card of uiData.direct.slice(0, 5)) {
        const checks = []
        if (c.mode === 'Train' || card.text.includes('TRAIN')) {
          const hasTrainNo = /\b\d{5}\b/.test(card.text)
          const hasName = card.title.length >= 3 && card.title !== 'Train option'
          if (!hasTrainNo) checks.push('MISSING_TRAIN_NUMBER')
          if (!hasName) checks.push('MISSING_TRAIN_NAME')
        }
        const hasEstimatedBadge = /\bESTIMATE\b/i.test(card.text)
        const hasTimes = /\d{1,2}:\d{2}/.test(card.text)
        if (!hasTimes) checks.push('MISSING_TIME')
        // Try matching in rawResults or rawTrainsDirect
        const codeMatch = card.text.match(/\b(\d{5}|[A-Z0-9]{2,3}-\d{2,4})\b/)?.[1] || ''
        const rawMatch = [...rawResults, ...rawTrainsDirect].find((r) =>
          (codeMatch && JSON.stringify(r).includes(codeMatch)) ||
          (card.title && (r.trainName === card.title || r.serviceName === card.title || r.operator === card.title))
        )
        if (rawMatch) {
          const rawFare = rawMatch.fare ?? rawMatch.price ?? null
          if (rawFare === null && /₹\d+/.test(card.text)) checks.push('SYNTHETIC_FARE_LEAK')
          if (rawMatch.isEstimatedFare || rawMatch.provenance === 'ESTIMATE') checks.push('ESTIMATED_FARE_DETECTED')
        } else if (capturedResponses.length > 0 && rawResults.length > 0) {
          checks.push('NO_DIRECT_RAW_MATCH_BY_TITLE')
        }
        spotChecks.push({
          id: `SC-${spotChecks.length + 1}`,
          corridor: c.id,
          kind: 'direct',
          mode: c.mode,
          title: card.title || card.text.slice(0, 60),
          provenanceShown: hasEstimatedBadge ? 'ESTIMATE' : (/LIVE/i.test(card.text) ? 'LIVE' : (/TIMETABLE/i.test(card.text) ? 'TIMETABLE' : 'UNKNOWN')),
          rawMatched: Boolean(rawMatch),
          issues: checks,
          status: checks.some(x => x !== 'ESTIMATED_FARE_DETECTED') ? (checks.includes('MISSING_TRAIN_NUMBER') || checks.includes('SYNTHETIC_FARE_LEAK') ? 'FAIL' : 'PARTIAL') : (checks.includes('ESTIMATED_FARE_DETECTED') ? 'PARTIAL' : 'PASS')
        })
      }

      // Audit multimodal cards (up to 6 per multimodal corridor)
      for (const mc of uiData.multiCards.slice(0, 6)) {
        const checks = []
        const hasFakeNumericWithUnpriced = /₹\d+/.test(mc.fareText) && /Live fare unavailable/i.test(mc.textPreview) && !/Verify live fare/i.test(mc.fareText)
        if (hasFakeNumericWithUnpriced) checks.push('TOTAL_FARE_WITH_MISSING_LEG')
        if (/ESTIMATE/i.test(mc.textPreview)) checks.push('CONTAINS_ESTIMATE_LEG_BADGE')
        if (/Same terminal interchange/i.test(mc.textPreview) && /\(([A-Z]{2,4})\).*\(([A-Z]{2,4})\)/.test(mc.textPreview)) {
          // Check airport label on rail transfer
          if (/International Airport/i.test(mc.textPreview) && /TRAIN \+ TRAIN/i.test(mc.pair)) {
            checks.push('AIRPORT_LABEL_ON_RAIL_TRANSFER')
          }
        }
        // Check raw match by pair & duration/hub
        const rawCombos = primaryApi?.body?.combinations || primaryApi?.body?.itineraries || primaryApi?.body?.results || []
        const pairLower = mc.pair.toLowerCase()
        const rawMatch = rawCombos.find(r =>
          String(r.combinationPair || r.pair || r.modePair || '').toLowerCase() === pairLower
        )
        if (!rawMatch && rawCombos.length > 0) checks.push('PAIR_NOT_IN_TOP_RAW_COMBOS')

        // Check leg completeness
        if (mc.legsCount < 1) checks.push('NO_RENDERED_LEGS')
        for (const lTxt of mc.legs) {
          if (!/\d{1,2}:\d{2}/.test(lTxt) && !/Schedule unavailable/i.test(lTxt)) checks.push('LEG_MISSING_TIME')
        }

        spotChecks.push({
          id: `SC-${spotChecks.length + 1}`,
          corridor: c.id,
          kind: 'multimodal',
          mode: mc.pair,
          title: `${c.from}->${c.to} (${mc.pair}) ${mc.fareText}`,
          provenanceShown: /LIVE/i.test(mc.textPreview) ? 'LIVE' : (/TIMETABLE/i.test(mc.textPreview) ? 'TIMETABLE' : (/ESTIMATE/i.test(mc.textPreview) ? 'ESTIMATE' : 'UNKNOWN')),
          rawMatched: Boolean(rawMatch),
          issues: [...new Set(checks)],
          status: checks.some(x => ['TOTAL_FARE_WITH_MISSING_LEG', 'AIRPORT_LABEL_ON_RAIL_TRANSFER', 'NO_RENDERED_LEGS'].includes(x)) ? 'FAIL' : (checks.length > 0 ? 'PARTIAL' : 'PASS')
        })
      }

      corridorSummaries.push({
        id: c.id,
        label: c.label,
        mode: c.mode,
        finished,
        apiCallsCaptured: capturedResponses.map(r => ({ url: r.url, status: r.status })),
        directCardsCount: uiData.directCount,
        multiCardsCount: uiData.multiCount,
        bodyFlags: uiData.bodyFlags
      })
    }
  } finally {
    fs.writeFileSync(FIXTURES_PATH, JSON.stringify(recordedFixtures, null, 2))
    const total = spotChecks.length
    const passCount = spotChecks.filter(s => s.status === 'PASS').length
    const failCount = spotChecks.filter(s => s.status === 'FAIL').length
    const partialCount = spotChecks.filter(s => s.status === 'PARTIAL').length
    const report = {
      generatedAt: new Date().toISOString(),
      corridors: corridorSummaries,
      totals: { totalSpotChecks: total, passCount, partialCount, failCount, failureRatePct: total ? Number(((failCount / total) * 100).toFixed(1)) : 0 },
      spotChecks
    }
    fs.writeFileSync(path.join(EVIDENCE_DIR, 'v7_spot_check_report.json'), JSON.stringify(report, null, 2))
    console.log('V7_COMPLETE:', JSON.stringify(report.totals))
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
