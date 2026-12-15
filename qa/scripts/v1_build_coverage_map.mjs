#!/usr/bin/env node
/**
 * V1 Coverage Cartographer — Builds /qa/coverage.json & /qa/COVERAGE_MAP.md
 * Crawls live routes on http://127.0.0.1:5173/ and scans src/ & api/ for complete denominator.
 */
import fs from 'node:fs'
import path from 'node:path'
import { chromium, webkit, firefox } from 'playwright'

const BASE_URL = 'http://127.0.0.1:5173'
const ROOT = process.cwd()

const ROUTES = [
  { id: 'RT-01', path: '/', name: 'Home', auth: 'public', reachableFromNav: true },
  { id: 'RT-02', path: '/planner', name: 'Journey Planner', auth: 'public', reachableFromNav: true },
  { id: 'RT-03', path: '/safety', name: 'Passes & Safety Hub', auth: 'public', reachableFromNav: true },
  { id: 'RT-04', path: '/safety/139-railways', name: 'Emergency Detail (Dynamic)', auth: 'public', reachableFromNav: true },
  { id: 'RT-05', path: '/saved', name: 'Saved Trips', auth: 'public (optional Clerk sync)', reachableFromNav: true },
  { id: 'RT-06', path: '/plans', name: 'Saved Trips Alias', auth: 'public', reachableFromNav: false },
  { id: 'RT-07', path: '/analyze', name: 'Analyze Journey (IRCTC Advisor)', auth: 'public', reachableFromNav: true },
  { id: 'RT-08', path: '/privacy', name: 'Privacy Policy', auth: 'public', reachableFromNav: true },
  { id: 'RT-09', path: '/terms', name: 'Terms of Service', auth: 'public', reachableFromNav: true },
  { id: 'RT-10', path: '/disclaimer', name: 'Legal Disclaimer', auth: 'public', reachableFromNav: true },
  { id: 'RT-11', path: '/cookies', name: 'Cookie Policy', auth: 'public', reachableFromNav: true },
  { id: 'RT-12', path: '/admin/providers', name: 'Admin Providers Diagnostics', auth: 'admin/dev', reachableFromNav: false },
  { id: 'RT-13', path: '/nonexistent-qa-404', name: '404 Not Found', auth: 'public', reachableFromNav: false }
]

const API_ROUTES = [
  { id: 'API-01', path: '/api/health', methods: ['GET'], file: 'api/health.js (missing? verify)', note: 'Actually api/_health.js via vite rewrite' },
  { id: 'API-02', path: '/api/health?action=providers', methods: ['GET'], file: 'api/_health.js -> api/_providers.js', note: 'Provider & GTFS health summary' },
  { id: 'API-03', path: '/api/providers', methods: ['GET'], file: 'api/_providers.js', note: 'Broken direct route under Vite dev (500)' },
  { id: 'API-04', path: '/api/trains/search', methods: ['GET'], file: 'api/trains/search.js', note: 'Direct train search (RailCore + GTFS + RAPTOR)' },
  { id: 'API-05', path: '/api/trains/station-search', methods: ['GET'], file: 'api/trains/station-search.js', note: 'Station autocomplete' },
  { id: 'API-06', path: '/api/trains/live-station', methods: ['GET'], file: 'api/trains/live-station.js', note: 'Live station board (no obvious UI trigger in Planner? check)' },
  { id: 'API-07', path: '/api/trains/status', methods: ['GET'], file: 'api/trains/status.js', note: 'Live train running status' },
  { id: 'API-08', path: '/api/trains/pnr', methods: ['GET', 'POST'], file: 'api/trains/pnr.js', note: 'Live PNR lookup' },
  { id: 'API-09', path: '/api/trains/seat-availability', methods: ['GET'], file: 'api/trains/seat-availability.js', note: 'Live Tatkal / class seat availability' },
  { id: 'API-10', path: '/api/buses/search', methods: ['GET'], file: 'api/buses/search.js', note: 'GTFS / fallback bus search' },
  { id: 'API-11', path: '/api/flights/search', methods: ['GET'], file: 'api/flights/search.js', note: 'Skyscanner/Travelpayouts/AeroDataBox flight search' },
  { id: 'API-12', path: '/api/recovery', methods: ['GET'], file: 'api/recovery.js', note: 'Multimodal + split recovery + Error Firewall' },
  { id: 'API-13', path: '/api/assistant', methods: ['POST', 'GET'], file: 'api/assistant.js', note: 'TravelMate AI chat + NLU + health/contact/feedback sub-actions' },
  { id: 'API-14', path: '/api/translate', methods: ['POST'], file: 'api/translate.js', note: '14-language UI translation layer' },
  { id: 'API-15', path: '/api/voice/transcribe', methods: ['POST'], file: 'api/voice/transcribe.js', note: 'Voice intent helper' },
  { id: 'API-16', path: '/api/_contact', methods: ['POST'], file: 'api/_contact.js', note: 'Contact form handler' }
]

const STATES = [
  { id: 'ST-01', name: 'empty', desc: 'Cold visit / zero saved items / zero search results' },
  { id: 'ST-02', name: 'loading', desc: 'In-flight spinner/skeleton during API fetch' },
  { id: 'ST-03', name: 'success', desc: 'Verified results / modal success state' },
  { id: 'ST-04', name: 'error', desc: 'Upstream 500/502/503 or validation 400 honest message' },
  { id: 'ST-05', name: 'timeout', desc: 'Client AbortController timeout after threshold' },
  { id: 'ST-06', name: 'offline', desc: 'navigator.onLine = false switching to OfflineOnlyMode' },
  { id: 'ST-07', name: 'slow_network', desc: 'Throttled 3G/CPU low-network shift' },
  { id: 'ST-08', name: 'logged_out', desc: 'Anonymous session protected-route & local profile behavior' },
  { id: 'ST-09', name: 'logged_in', desc: 'Authenticated Clerk Dev user session' },
  { id: 'ST-10', name: 'expired_session', desc: 'Stale/cleared Clerk token recovery' }
]

const MODES = [
  { id: 'MD-01', name: 'Train Direct (train+only)' },
  { id: 'MD-02', name: 'Bus Direct (bus+only)' },
  { id: 'MD-03', name: 'Flight Direct (flight+only)' },
  { id: 'MD-04', name: 'Train + Train (2-PNR split & transfer)' },
  { id: 'MD-05', name: 'Train + Bus' },
  { id: 'MD-06', name: 'Bus + Train' },
  { id: 'MD-07', name: 'Bus + Bus' },
  { id: 'MD-08', name: 'Train + Flight' },
  { id: 'MD-09', name: 'Flight + Train' },
  { id: 'MD-10', name: 'Bus + Flight' },
  { id: 'MD-11', name: 'Flight + Bus' },
  { id: 'MD-12', name: 'Flight + Flight' },
  { id: 'MD-13', name: '3+ Legs (e.g. CAPE -> SML ML-CSP)' }
]

const FORMS = [
  { id: 'FM-01', page: '/', name: 'Home Smart NL Assistant Search Box', fields: ['nl-query'], rules: 'Non-empty natural language or station parse; maxLength sanitized' },
  { id: 'FM-02', page: '/', name: 'Home Quick Route Search Form', fields: ['from', 'to', 'date', 'transportMode', 'passengers'], rules: 'min=today, max 6 pax, distinct origin/dest' },
  { id: 'FM-03', page: '/planner', name: 'NormalPlanner Route Form', fields: ['from', 'to', 'date', 'passengers', 'classType', 'quota', 'transportMode', 'urgency'], rules: 'Station autocomplete, min=today, 1..9 pax' },
  { id: 'FM-04', page: '/planner', name: 'EmergencyTatkalPlanner Master Form', fields: ['from', 'to', 'date', 'class', 'passengerRows'], rules: 'Tatkal dual window IST, SS max 2 pax' },
  { id: 'FM-05', page: '/planner', name: 'PNR Predictor Modal Form', fields: ['pnr-or-wl-status', 'classType', 'daysToDep'], rules: '10-digit PNR or WL/RAC/CNF/REGRET status' },
  { id: 'FM-06', page: '/analyze', name: 'AnalyzeJourney Advisor Form', fields: ['from', 'to', 'date', 'status', 'pnr'], rules: 'min=today, IRCTC cutoff & TDR logic' },
  { id: 'FM-07', page: 'global', name: 'TravelMate AI Chat Widget Input', fields: ['chat-message'], rules: 'Prompt-injection safe, maxLength, no secret leakage' },
  { id: 'FM-08', page: 'global', name: 'Contact Support Modal Form', fields: ['name', 'email', 'message', 'company_fax(honeypot)'], rules: 'Valid email, msg <= 2000 chars, XSS escaped, honeypot drop' },
  { id: 'FM-09', page: 'global', name: 'Feedback Modal Form', fields: ['rating', 'category', 'comment'], rules: 'Rating required, XSS sanitized' },
  { id: 'FM-10', page: 'global', name: 'Clerk Auth Sign-In / Sign-Up Form', fields: ['emailAddress', 'password', 'code'], rules: 'Clerk DEV test mode +clerk_test / OTP 424242' }
]

async function main() {
  const browsers = { chromium: false, webkit: false, firefox: false }
  for (const [k, launcher] of [['chromium', chromium], ['webkit', webkit], ['firefox', firefox]]) {
    try {
      const inst = await launcher.launch()
      await inst.close()
      browsers[k] = true
    } catch {
      browsers[k] = false
    }
  }

  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const elements = []
  let elCounter = 1
  const seenSig = new Set()

  for (const rt of ROUTES) {
    await page.goto(`${BASE_URL}${rt.path}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(900)
    const found = await page.evaluate((routePath) => {
      const sel = 'a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="combobox"], [tabindex="0"]'
      return [...document.querySelectorAll(sel)].map((el) => {
        const tag = el.tagName.toLowerCase()
        const testId = el.getAttribute('data-testid') || ''
        const role = el.getAttribute('role') || ''
        const type = el.getAttribute('type') || ''
        const aria = el.getAttribute('aria-label') || ''
        const name = el.getAttribute('name') || ''
        const href = el.getAttribute('href') || ''
        const text = (el.innerText || el.value || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 70)
        const r = el.getBoundingClientRect()
        const visible = el.offsetParent !== null && r.width > 0 && r.height > 0
        return { tag, testId, role, type, aria, name, href, text, visible, route: routePath }
      })
    }, rt.path)

    for (const item of found) {
      const sig = `${rt.path}|${item.tag}|${item.testId}|${item.name}|${item.href}|${item.aria}|${item.text}`
      if (seenSig.has(sig)) continue
      seenSig.add(sig)
      elements.push({
        id: `EL-${String(elCounter++).padStart(3, '0')}`,
        routeId: rt.id,
        route: rt.path,
        ...item,
        tested: false
      })
    }
  }

  // Detect source files in api/ vs routes in App.jsx
  const apiFiles = []
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name)
      if (entry.isDirectory()) walk(p)
      else apiFiles.push(path.relative(ROOT, p).replace(/\\/g, '/'))
    }
  }
  walk(path.join(ROOT, 'api'))

  // Check src calls to /api/
  const srcText = []
  const walkSrc = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name)
      if (entry.isDirectory()) walkSrc(p)
      else if (/\.(js|jsx|mjs)$/.test(entry.name)) srcText.push(fs.readFileSync(p, 'utf8'))
    }
  }
  walkSrc(path.join(ROOT, 'src'))
  const allSrc = srcText.join('\n')

  const deadOrHidden = [
    { item: '/admin/providers (RT-12)', reason: 'Route registered in App.jsx:177 (`AdminProviders`), NOT linked in Navbar/Footer; calls `/api/providers` which returns HTTP 500 under Vite dev.' },
    { item: '/plans (RT-06)', reason: 'Route alias to SavedPlans in App.jsx:171 with no visible navigation link.' },
    { item: '/api/trains/live-station (API-06)', reason: allSrc.includes('live-station') ? 'Called in UI component' : 'Handler exists in api/trains/live-station.js, NOT referenced anywhere in src/ frontend.' },
    { item: '/api/_providers.js / /api/providers (API-03)', reason: 'Missing default export breaks direct /api/providers under vite.config.js localServerlessApiPlugin (500).' }
  ]

  await browser.close()

  const coverage = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    browsers,
    routes: ROUTES.map((r) => ({ ...r, visited: true })),
    elements,
    forms: FORMS,
    apiRoutes: API_ROUTES,
    apiFilesOnDisk: apiFiles,
    states: STATES,
    modes: MODES,
    deadOrHidden,
    totals: {
      routes: ROUTES.length,
      elements: elements.length,
      visibleElements: elements.filter((e) => e.visible).length,
      forms: FORMS.length,
      apiRoutes: API_ROUTES.length,
      states: STATES.length,
      modes: MODES.length
    }
  }

  fs.writeFileSync(path.join(ROOT, 'qa/coverage.json'), JSON.stringify(coverage, null, 2))

  const md = [
    '# TravelMate AI — V1 Coverage Map (Denominator)',
    '',
    `- **Generated:** ${coverage.generatedAt}`,
    `- **Base URL:** \`${BASE_URL}\``,
    `- **Available Browsers:** Chromium=${browsers.chromium}, WebKit=${browsers.webkit}, Firefox=${browsers.firefox}`,
    `- **Counts:** \`${ROUTES.length}\` routes | \`${elements.length}\` unique interactive controls (\`${coverage.totals.visibleElements}\` visible on initial route load) | \`${FORMS.length}\` forms | \`${API_ROUTES.length}\` API endpoints | \`${STATES.length}\` states | \`${MODES.length}\` modes/pairs`,
    '',
    '## 1. Routes (`RT-01`..`RT-13`)',
    '| ID | Path | Name | Auth Scope | Reachable in UI Nav |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...ROUTES.map((r) => `| ${r.id} | \`${r.path}\` | ${r.name} | ${r.auth} | ${r.reachableFromNav ? 'Yes' : '**No (Direct URL / Alias / Hidden)**'} |`),
    '',
    '## 2. API Endpoints (`API-01`..`API-16`)',
    '| ID | Endpoint | Methods | Backing File | Notes |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...API_ROUTES.map((a) => `| ${a.id} | \`${a.path}\` | ${a.methods.join(', ')} | \`${a.file}\` | ${a.note} |`),
    '',
    '## 3. Forms (`FM-01`..`FM-10`)',
    '| ID | Page | Form | Rules |',
    '| :--- | :--- | :--- | :--- |',
    ...FORMS.map((f) => `| ${f.id} | \`${f.page}\` | ${f.name} | ${f.rules} |`),
    '',
    '## 4. States (`ST-01`..`ST-10`) & Modes (`MD-01`..`MD-13`)',
    '- **States:** ' + STATES.map((s) => `${s.id} \`${s.name}\``).join(', '),
    '- **Modes & Combos:** ' + MODES.map((m) => `${m.id} ${m.name}`).join(', '),
    '',
    '## 5. Dead, Hidden, or Unwired Features Found in Codebase',
    ...deadOrHidden.map((d) => `- **${d.item}:** ${d.reason}`),
    '',
    '## 6. Discovered Interactive Elements (`EL-001`..`EL-' + String(elements.length).padStart(3, '0') + '`)',
    '| ID | Route | Tag / Role | Label / Text / testId | Visible |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...elements.map((e) => `| ${e.id} | \`${e.route}\` | \`${e.tag}${e.role ? '/' + e.role : ''}\` | ${(e.testId || e.aria || e.text || e.href || e.name || '-').replace(/\|/g, '/')} | ${e.visible ? 'Yes' : 'Hidden'} |`)
  ].join('\n')

  fs.writeFileSync(path.join(ROOT, 'qa/COVERAGE_MAP.md'), md)
  console.log('V1_COMPLETE:', JSON.stringify(coverage.totals), 'BROWSERS:', JSON.stringify(browsers))
}

main().catch((e) => { console.error(e); process.exit(1) })
