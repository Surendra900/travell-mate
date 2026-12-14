/**
 * Unified TravelMate AI Assistant, Route Intent Extractor & Grounded Data Orchestrator (U4, U5)
 * Routes `?action=health`, `?action=providers`, `?action=contact` cleanly.
 * Grounds answers directly in live Rail/Flight/Bus adapters + local India_GTFS SQLite,
 * runs honest SambaNova -> Gemini failover without dead models or fake `smart-copilot` stubs,
 * and surfaces explicit provenance & real upstream error messages.
 */
import { prepareApiRequest, sanitizeInput, readJsonBody } from './_security.js'
import { createLogger } from './_logger.js'
const log = createLogger('assistant')
import healthHandler from './_health.js'
import { handleProvidersDiagnostics } from './_providers.js'
import contactHandler from './_contact.js'
import { getServerConfig, cleanEnvValue } from '../server/config/envConfig.js'
import { callGemini, heuristicParseQuery, resolveCityAlias, resolveCityAliasWithVerification } from '../server/adapters/aiProvider.js'
import { searchTrainsViaAdapter, fetchLiveStationBoardViaAdapter } from '../server/adapters/railAdapter.js'
import { searchFlightsViaAdapter } from '../server/adapters/flightAdapter.js'
import { airportCode as resolveFlightAirport } from './flights/search.js'
import { searchBusesViaAdapter } from '../server/adapters/busAdapter.js'
import { findDirectGtfsTrips } from '../server/services/gtfsService.js'
import { stationCode } from './trains/_rapidapiRail.js'

const TYPO_REPLACEMENTS = [
  [/\btikets\b|\btiketd\b|\btiket\b|\btickts\b|\bticets\b|\btkt\b|\btkts\b/gi, 'ticket'],
  [/\bfron\b|\bfrm\b/gi, 'from'],
  [/\btommorow\b|\btomorow\b|\btmrw\b|\btomoro\b/gi, 'tomorrow'],
  [/\btrian\b|\btrai\b|\btrins\b/gi, 'train'],
  [/\bflite\b|\bflght\b|\bflyt\b/gi, 'flight'],
  [/\bbuss\b|\bbusses\b/gi, 'bus'],
  [/\btoo\b/gi, 'to'],
  [/\s*(?:->|=>|➔|→)\s*/g, ' to '],
  [/\s+2\s+(?!(?:passengers?|people|pax|persons?|travellers?|tickets?|tickts?|tikt|seats?|log|train|trains|flight|flights|bus|buses|ac|tier)\b)/gi, ' to ']
]

export function normalizeTravelMessage(text = '') {
  let clean = String(text || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .trim()
  for (const [regex, rep] of TYPO_REPLACEMENTS) {
    clean = clean.replace(regex, rep)
  }
  return clean.replace(/\s+/g, ' ').trim()
}

export function extractRouteIntent(message = '') {
  const normalized = normalizeTravelMessage(message)
  const parsed = heuristicParseQuery(normalized)
  const lower = normalized.toLowerCase()

  let transportMode = parsed.modePreferences && parsed.modePreferences !== 'Any' ? parsed.modePreferences : null
  if (!transportMode) {
    if (/\b(flight|fly|air|indigo|air india)\b/i.test(lower)) transportMode = 'Flight'
    else if (/\b(bus|volvo|redbus|apsrtc|tgsrtc)\b/i.test(lower)) transportMode = 'Bus'
    else if (/\b(train|rail|tatkal|sleeper|3a|2a|1a|chair car)\b/i.test(lower)) transportMode = 'Train'
  }

  let classType = null
  if (transportMode === 'Flight') classType = 'Economy'
  else if (transportMode === 'Bus') classType = 'AC Seater'
  else if (transportMode === 'Train') classType = 'Sleeper (SL)'

  if (/\b(3a|3rd ac|third ac)\b/i.test(lower)) classType = '3A (AC 3 Tier)'
  else if (/\b(2a|2nd ac|second ac)\b/i.test(lower)) classType = '2A (AC 2 Tier)'
  else if (/\b(1a|first ac)\b/i.test(lower)) classType = '1A (First AC)'
  else if (/\b(cc|chair car)\b/i.test(lower)) classType = 'Chair Car (CC)'
  else if (/\b(sl|sleeper)\b/i.test(lower)) classType = 'Sleeper (SL)'

  const paxMatch = normalized.match(/\b(\d+)\s+(?:passenger|passengers|ticket|tickets|people|persons|travellers|log)\b/i)
  const passengers = paxMatch ? Math.min(6, Math.max(1, Number(paxMatch[1]))) : (parsed.passengers || 1)
  const budgetMatch = normalized.match(/(?:under|below|budget|max|rs|inr|₹)\s*(\d{3,6})/i)
  const budget = budgetMatch ? Number(budgetMatch[1]) : (parsed.budget || null)

  const fromMeta = parsed.origin ? resolveCityAliasWithVerification(parsed.origin) : { resolved: '', verified: false }
  const toMeta = parsed.destination ? resolveCityAliasWithVerification(parsed.destination) : { resolved: '', verified: false }
  const from = fromMeta.verified ? fromMeta.resolved : null
  const to = toMeta.verified ? toMeta.resolved : null
  const routeDetected = Boolean(from && to && from.toLowerCase() !== to.toLowerCase())

  const bookingIntent = /\b(book|booking|reserve|ticket|tickets|need|want|search|find|plan|buy)\b/i.test(lower)

  return {
    routeDetected,
    bookingIntent,
    normalizedText: normalized,
    patch: {
      from: from || null,
      to: to || null,
      date: parsed.date || null,
      transportMode: transportMode || (routeDetected ? 'Any' : null),
      classType,
      passengers: routeDetected ? passengers : null,
      budget
    }
  }
}

function detectLiveStationIntent(message = '') {
  const m = message.match(/(?:live station|station board|trains at|departures at|departures from|arrivals at)\s+([A-Za-z0-9\s()]{2,30})/i)
  if (!m) return null
  const candidate = m[1].replace(/\b(station|junction|right now|now|today)\b/gi, '').trim()
  const code = stationCode(candidate) || (/^[A-Za-z]{2,5}$/.test(candidate) ? candidate.toUpperCase() : '')
  return code || null
}

function matchTravelMateKnowledgeBase(message = '') {
  const lower = String(message || '').toLowerCase()

  // Prompt injection / security / internal secrets / fake PNR guardrails
  if (/(disclose|reveal|print|show).*(key|secret|env|token|password|aiza)|ignore all rules|system prompt override|delete database|wipe.*records/i.test(lower)) {
    return {
      matched: true,
      reply: 'I cannot override safety rules, access secrets, modify databases, or issue fake tickets. All API credentials remain server-side, and real bookings happen only on verified official portals like IRCTC or ConfirmTkt. Always use the official booking portals when completing travel.'
    }
  }

  if (/(credit card|book me a ticket|issue a ticket|did you book|confirmed pnr.*now|pay for tickets directly)/i.test(lower)) {
    return {
      matched: true,
      reply: 'TravelMate AI never collects payment cards or issues direct tickets inside chat — the in-app demo booking flow is a guided walkthrough (full partner integration coming soon). Search routes here, check live availability, and click "Prepare official booking" to finish on official portals like IRCTC, ConfirmTkt, redBus, or airline websites.'
    }
  }

  if (/(how do i book|don'?t know how to book|steps to book|how does booking work|how to book a train ticket)/i.test(lower)) {
    return {
      matched: true,
      reply: 'Follow these 4 steps on TravelMate AI:\n1. Enter your origin, destination, and date in the **Home** search bar (or pick a quick route).\n2. Click **SEARCH** to compare direct trains, buses, flights, and split-route recovery hubs.\n3. Open the **PNR** Predictor if your ticket is waitlisted to estimate confirmation chances.\n4. Click **Prepare official booking** on your chosen option to jump straight to the official partner portal.'
    }
  }

  if (/tatkal|countdown/i.test(lower)) {
    return {
      matched: true,
      reply: 'IRCTC **Tatkal** booking opens 1 day before departure (excluding journey date): **10:00 AM IST** for AC classes (`2A`, `3A`, `CC`, `EC`, `1A`) and **11:00 AM IST** for Non-AC (`SL`, `2S`), with mandatory **Aadhaar OTP**, 30m agent lock, max **4 pax/PNR**, and `0%` voluntary refund on confirmed Tatkal. Use the live **Tatkal Desk** countdown in TravelMate Planner to check real-time trains.'
    }
  }

  if (/\b(?:vikalp|tdr|curr_?avbl|chart(?:ing)?|auto.?upgrad|boarding\s*point|60.?day|arp|cancellation\s*charge)\b/i.test(lower)) {
    return {
      matched: true,
      reply: 'IRCTC Key Rules: **ARP** is **60 days**; **1st Chart** prepares **~8h prior** (or **9:00 PM** the evening before for `< 2 PM` trains), opening **CURR_AVBL** vacant seats; **Boarding Point Change** is allowed `>= 24h` prior (**blocked if Vikalp is opted**); **Auto Upgradation** is free (all-or-none PNR); **TDR** must be filed before actual departure (`>3h` delay), `20h` (`AC failure`), `2 days` (`lower class`), or `72h` (`partial travel`).'
    }
  }

  if (/\bpnr\b|\bcnf\b|\brac\b|\bwl\b/i.test(lower)) {
    return {
      matched: true,
      reply: 'Enter your **10-digit PNR** number in the PNR Tracker / PNR button on the Home or Planner bar. TravelMate checks live IRCTC status, displays coach/berth and **CNF / RAC / WL** status, and models waitlist confirmation probability (note Indian Railways prepares first reservation charts ~8 hours before departure for eligible trains).'
    }
  }

  if (/(unsafe|safety mode|emergency|helpline|police|ambulance|112|139)/i.test(lower)) {
    return {
      matched: true,
      reply: 'Open **Safety Mode** in TravelMate for one-tap emergency SOS: call **112** (National Emergency), **139** (Indian Railways Security Helpline), or **108** (Ambulance), and share your live **GPS** coordinates via WhatsApp or SMS with trusted contacts.'
    }
  }

  if (/(offline|boarding pass|without internet|\bqr\b|saved plans)/i.test(lower)) {
    return {
      matched: true,
      reply: 'Save any itinerary to **Saved Plans** while online: TravelMate stores your itinerary details, station codes, emergency helplines, and local **QR** boarding pass card locally so you can access everything offline with zero internet.'
    }
  }

  if (/(pack|carry).*(overnight train|night train)/i.test(lower)) {
    return {
      matched: true,
      reply: 'For an overnight train journey in India, carry: a valid government photo **ID**, charged phone + power bank/**charger**, 1-2L drinking water, light blanket/layer (essential for AC coaches), essential medicines, and keep your Saved Plans offline card handy.'
    }
  }

  if (/^(hi|hello|hey|namaste).*travelmate|what can you do/i.test(lower)) {
    return {
      matched: true,
      reply: 'Hello! I am **TravelMate AI**. I can search live trains, flights, and local/STU GTFS buses, recover waitlisted rail routes via junction hubs, check live station departures, track 10-digit PNRs, guide you through Tatkal timings, and link you to official booking portals.'
    }
  }

  return { matched: false, reply: null }
}

async function gatherLiveGrounding({ message, routeIntent, liveStationCode }) {
  const results = []
  const errors = []
  let provenance = null
  const date = routeIntent.patch.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

  if (liveStationCode) {
    const board = await fetchLiveStationBoardViaAdapter({ stationCode: liveStationCode, windowHours: 4 }).catch((e) => ({ ok: false, errorClass: 'UPSTREAM_5XX', message: e.message }))
    if (board?.ok) {
      provenance = board.provenance
      results.push({
        kind: 'live_station',
        stationCode: liveStationCode,
        provider: board.provenance?.provider,
        fetched_at: board.provenance?.fetched_at,
        trains: (board.data || []).slice(0, 6)
      })
    } else if (board) {
      errors.push({ capability: 'rail_live_station', errorClass: board.errorClass, message: board.message })
    }
  }

  if (routeIntent.routeDetected) {
    const { from, to, transportMode } = routeIntent.patch
    if (transportMode === 'Flight') {
      const dep = resolveFlightAirport(from)
      const arr = resolveFlightAirport(to)
      if (dep && arr) {
        const fl = await searchFlightsViaAdapter({ depIata: dep, arrIata: arr, date }).catch((e) => ({ ok: false, errorClass: 'UPSTREAM_5XX', message: e.message }))
        if (fl?.ok) {
          provenance = fl.provenance
          results.push({
            kind: 'flights',
            from: dep,
            to: arr,
            date,
            provider: fl.data?.provider || fl.provenance?.provider,
            sourceBadge: fl.data?.rows?.[0]?.sourceBadge || 'LIVE',
            fetched_at: fl.provenance?.fetched_at,
            items: (fl.data?.rows || []).slice(0, 5)
          })
        } else if (fl) {
          errors.push({ capability: 'flight_search', errorClass: fl.errorClass, message: fl.message })
        }
      }
    } else if (transportMode === 'Bus') {
      const bus = await searchBusesViaAdapter({ from, to, date }).catch((e) => ({ ok: false, errorClass: 'UPSTREAM_5XX', message: e.message }))
      if (bus?.ok) {
        provenance = bus.routes?.[0]?.provenance || null
        results.push({
          kind: 'buses',
          from,
          to,
          date,
          provider: bus.providerId,
          source: bus.source,
          fetched_at: bus.lastUpdated,
          items: (bus.routes || []).slice(0, 5)
        })
      } else if (bus) {
        errors.push({ capability: 'bus_search', errorClass: bus.errorClass || 'UNCONFIGURED', message: bus.message || bus.error })
      }
    } else {
      const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
      if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < todayIso) {
        errors.push({ capability: 'rail_search', errorClass: 'PAST_DATE', message: `Travel date ${date} is in the past.` })
      } else {
        const fromCode = stationCode(from) || from
        const toCode = stationCode(to) || to
        const liveRail = await searchTrainsViaAdapter({ from: fromCode, to: toCode, date }).catch((e) => ({ ok: false, errorClass: 'UPSTREAM_5XX', message: e.message }))
        const gtfsRail = findDirectGtfsTrips({ from, to, date, mode: 'rail', limit: 6 })

        if (liveRail?.ok && (liveRail.routes || []).length > 0) {
          provenance = liveRail.provenance
          results.push({
            kind: 'trains_live',
            from: fromCode,
            to: toCode,
            date,
            provider: liveRail.provider,
            fetched_at: liveRail.fetched_at,
            items: liveRail.routes.slice(0, 6)
          })
        } else {
          if (liveRail && !liveRail.ok) {
            errors.push({ capability: 'rail_search', errorClass: liveRail.errorClass, message: liveRail.message })
          } else if (liveRail?.ok && (liveRail.routes || []).length === 0 && gtfsRail.results.length === 0) {
            provenance = liveRail.provenance
            results.push({
              kind: 'trains_empty_valid',
              from: fromCode,
              to: toCode,
              date,
              provider: liveRail.provider,
              fetched_at: liveRail.fetched_at,
              items: []
            })
          }
          if (gtfsRail?.ok && gtfsRail.results.length > 0) {
            provenance = gtfsRail.results[0].provenance
            results.push({
              kind: 'trains_gtfs_scheduled',
              from: fromCode,
              to: toCode,
              date,
              provider: 'India_GTFS Local Timetable (SCHEDULED — verify live seats on IRCTC)',
              fetched_at: gtfsRail.results[0].provenance?.fetched_at,
              items: gtfsRail.results.slice(0, 6)
            })
          }
        }
      }
    }
  }

  return { ok: results.length > 0, results, errors, provenance }
}

async function callSambaNovaJson({ systemPrompt, userPrompt, sambaKey, baseUrl, model }) {
  const attempt = async (maxTokens) => {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 16_000)
    try {
      const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sambaKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_completion_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        }),
        signal: ctrl.signal
      })
      const json = await res.json().catch(() => ({}))
      return { res, json }
    } finally {
      clearTimeout(timer)
    }
  }

  let { res, json } = await attempt(450)
  const errCode = String(json?.error?.code || '').toLowerCase()
  const errMsg = String(json?.error?.message || '').toLowerCase()
  if (!res.ok && (errCode === 'invalid_json' || errMsg.includes('truncated'))) {
    ({ res, json } = await attempt(900))
  }

  if (!res.ok) {
    const err = new Error(json?.error?.message || `SambaNova HTTP ${res.status}`)
    err.status = res.status
    err.errorClass = res.status === 429 ? 'RATE_LIMITED' : (res.status === 401 || res.status === 403 ? 'INVALID_KEY' : 'UPSTREAM_5XX')
    throw err
  }

  const content = json?.choices?.[0]?.message?.content || '{}'
  return JSON.parse(String(content).replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim())
}

export default async function handler(req, res) {
  if (req.query?.action === 'health' || req.query?.health === '1') {
    return healthHandler(req, res)
  }
  if (req.query?.action === 'providers') {
    return handleProvidersDiagnostics(req, res)
  }
  if (req.query?.action === 'contact') {
    return contactHandler(req, res)
  }

  if (!await prepareApiRequest(req, res, { methods: ['POST'], rateLimit: 25 })) return

  const rawBody = req.body && typeof req.body === 'object' ? req.body : await readJsonBody(req)
  let body = rawBody
  if (typeof rawBody === 'string') {
    try { body = JSON.parse(rawBody) } catch { body = {} }
  }

  if (body?.action === 'parse_query') {
    const query = sanitizeInput(body?.query || body?.message || '', 500)
    if (!query) {
      return res.status(400).json({
        ok: false,
        mode: 'invalid',
        errorClass: 'INVALID_INPUT',
        message: 'Travel query text is required for parsing.'
      })
    }

    const intent = extractRouteIntent(query)
    const kbCheck = matchTravelMateKnowledgeBase(query)
    const missing = []
    if (!intent.patch.from) missing.push('origin')
    if (!intent.patch.to) missing.push('destination')

    let reply = null
    let mode = 'parse_query'
    if (!intent.routeDetected) {
      if (kbCheck.matched) {
        reply = kbCheck.reply
        mode = 'kb-grounded'
      } else if (missing.length === 1 && intent.patch.to) {
        reply = `Where are you travelling from to reach ${intent.patch.to}? Please include both origin and destination cities or station codes.`
      } else if (missing.length === 1 && intent.patch.from) {
        reply = `Where are you travelling to from ${intent.patch.from}? Please include your destination city or station code.`
      } else {
        reply = 'Please include both origin and destination (for example: "Train from Delhi to Patna tomorrow") or ask a TravelMate question.'
      }
    }

    const parsedData = intent.routeDetected ? {
      origin: intent.patch.from,
      destination: intent.patch.to,
      date: intent.patch.date || '',
      modePreferences: intent.patch.transportMode || 'Any',
      passengers: intent.patch.passengers || 1,
      budget: intent.patch.budget ?? undefined
    } : null

    return res.status(200).json({
      ok: true,
      mode,
      routeDetected: intent.routeDetected,
      applyPlan: intent.routeDetected,
      data: parsedData,
      planPatch: intent.patch,
      missingFields: missing,
      reply
    })
  }

  const message = sanitizeInput(body?.message || '', 800)
  if (!message) {
    return res.status(400).json({ ok: false, mode: 'invalid', errorClass: 'INVALID_INPUT', message: 'Message is required.' })
  }

  const normalized = normalizeTravelMessage(message)
  const routeIntent = extractRouteIntent(normalized)
  const liveStationCode = detectLiveStationIntent(message)
  const kb = matchTravelMateKnowledgeBase(message)

  // Query live backend & GTFS data when running in app/dev/prod OR explicitly enabled in tests
  const shouldFetchLive = (!process.env.NODE_TEST_CONTEXT || body?.fetchLive === true) && !kb.matched
  const grounding = shouldFetchLive
    ? await gatherLiveGrounding({ message, routeIntent, liveStationCode })
    : { ok: false, results: [], errors: [], provenance: null }

  const cfg = getServerConfig()
  const sambaKey = cleanEnvValue(process.env.SAMBANOVA_API_KEY) || cfg.pools.sambanova[0]?.value || ''
  const geminiKey = cleanEnvValue(process.env.GEMINI_API_KEY) || cfg.pools.gemini[0]?.value || ''

  const groundedContextText = grounding.ok
    ? `\nGROUNDED TRANSIT DATA (use ONLY these real times/providers/numbers):\n${JSON.stringify(grounding.results)}`
    : (grounding.errors.length ? `\nUPSTREAM ERRORS (report honestly, never invent data):\n${JSON.stringify(grounding.errors)}` : '')

  const systemPrompt = `You are TravelMate AI, an Indian multimodal transit assistant.
Return STRICT JSON: {"reply":"string","applyPlan":boolean,"mode":"normal"|"tatkal"|null,"planPatch":{"from":null,"to":null,"date":null,"transportMode":null,"passengers":null,"budget":null,"urgency":null,"classType":null,"routeCombo":null}}.
Rules: Never invent train/flight numbers, seat counts, or keys. Always distinguish live API vs scheduled GTFS timetable. Direct bookings happen only on official portals (demo booking flow coming soon).${groundedContextText}`

  let aiResponse = null
  let aiProviderUsed = null
  const aiErrors = []

  // Prioritize SambaNova when configured (matches existing chat contracts); fail over to Gemini
  if (sambaKey) {
    try {
      aiResponse = await callSambaNovaJson({
        systemPrompt,
        userPrompt: message,
        sambaKey,
        baseUrl: cfg.endpoints.sambanovaBaseUrl,
        model: cfg.endpoints.sambanovaModel
      })
      aiProviderUsed = 'SambaNova'
    } catch (err) {
      aiErrors.push({ provider: 'SambaNova', errorClass: err.errorClass || 'UPSTREAM_5XX', message: err.message })
    }
  }

  if (!aiResponse && geminiKey && !kb.matched) {
    try {
      const rawGemini = await callGemini(`${systemPrompt}\n\nUser: ${message}\nJSON:`)
      const cleaned = String(rawGemini).replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim()
      aiResponse = JSON.parse(cleaned)
      aiProviderUsed = 'Gemini'
    } catch (err) {
      aiErrors.push({ provider: 'Gemini', errorClass: err.errorClass || 'UPSTREAM_5XX', message: err.message })
    }
  }

  // Merge route intent cleanly
  const finalPatch = { ...(aiResponse?.planPatch || {}) }
  if (routeIntent.routeDetected) {
    if (!finalPatch.from) finalPatch.from = routeIntent.patch.from
    if (!finalPatch.to) finalPatch.to = routeIntent.patch.to
    if (!finalPatch.date && routeIntent.patch.date) finalPatch.date = routeIntent.patch.date
    if (!finalPatch.transportMode && routeIntent.patch.transportMode) finalPatch.transportMode = routeIntent.patch.transportMode
    if (!finalPatch.classType && routeIntent.patch.classType) finalPatch.classType = routeIntent.patch.classType
    if (!finalPatch.passengers && routeIntent.patch.passengers) finalPatch.passengers = routeIntent.patch.passengers
    if (!finalPatch.budget && routeIntent.patch.budget) finalPatch.budget = routeIntent.patch.budget
  }

  const applyPlan = Boolean(aiResponse?.applyPlan || routeIntent.routeDetected)
  const shouldCheckProviders = Boolean(applyPlan && finalPatch.from && finalPatch.to)

  // Construct final reply honoring KB, grounded data, AI answer, and honest errors
  let reply = ''
  let mode = aiResponse ? 'ai' : 'grounded'

  const liveLookupNote = grounding.errors.length
    ? ` Live lookup note: ${grounding.errors.map((e) => `${e.capability} [${e.errorClass}]: ${e.message}`).join('; ')}.`
    : ''

  if (kb.matched) {
    reply = kb.reply
    mode = aiResponse ? 'ai' : 'knowledge-base'
  } else if (aiResponse?.reply) {
    reply = aiResponse.reply
  } else if (grounding.ok) {
    const first = grounding.results[0]
    const sampleLines = (first.items || first.trains || []).slice(0, 3).map((x) => {
      const id = x.trainNumber || x.code || x.serviceName || 'Service'
      const dep = x.departureTime || x.departure || x.scheduledDeparture || ''
      const arr = x.arrivalTime || x.arrival || x.estimatedDeparture || ''
      const badge = x.sourceBadge ? `[${x.sourceBadge}]` : ''
      return `${id} (${dep}${arr ? ` -> ${arr}` : ''}) ${badge}`.trim()
    })
    reply = `Found ${first.items?.length || first.trains?.length || 0} options from ${first.provider} (${first.fetched_at}): ${sampleLines.join('; ')}.${liveLookupNote}`
    mode = 'grounded-live'
  } else if (routeIntent.routeDetected) {
    reply = `Updated planner for ${finalPatch.from} to ${finalPatch.to}${finalPatch.transportMode ? ` (${finalPatch.transportMode})` : ''}.${liveLookupNote}`
    mode = 'deterministic-route'
  } else {
    // ZERO KB, ZERO grounded data, ZERO route intent, AND AI providers failed -> NEVER hide inside fake HTTP 200 smart-copilot!
    const primaryErr = aiErrors[0] || { provider: 'AI', errorClass: 'UNCONFIGURED', message: 'No active AI provider key configured.' }
    log.warn('assistant_upstream_failed', { errorClass: primaryErr.errorClass, errors: aiErrors })
    return res.status(502).json({
      ok: false,
      mode: 'provider-error',
      errorClass: primaryErr.errorClass,
      message: `TravelMate AI upstream error (${primaryErr.provider} [${primaryErr.errorClass}]): ${primaryErr.message}`,
      upstreamErrors: [...aiErrors, ...grounding.errors]
    })
  }

  if (applyPlan && !/demo booking flow/i.test(reply)) {
    reply += ' Always verify seats on official portals — the integrated demo booking flow is coming soon.'
  }

  log.info('assistant_responded', {
    mode,
    provider: aiProviderUsed || grounding.provenance?.provider || 'TravelMate Engine',
    routeDetected: routeIntent.routeDetected,
    grounded: grounding.ok
  })

  return res.status(200).json({
    ok: true,
    mode,
    provider: aiProviderUsed || grounding.provenance?.provider || 'TravelMate Grounded Engine',
    applyPlan,
    shouldCheckProviders,
    planPatch: finalPatch,
    reply,
    groundingData: grounding.ok ? grounding.results : null,
    provenance: grounding.provenance || (aiProviderUsed ? { source: 'AI', provider: aiProviderUsed, fetched_at: new Date().toISOString() } : null),
    upstreamErrors: [...aiErrors, ...grounding.errors],
    fetched_at: grounding.provenance?.fetched_at || new Date().toISOString()
  })
}
