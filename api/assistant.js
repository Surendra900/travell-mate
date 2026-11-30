import { createSambaNovaResponse } from './_sambanova.js'
import { prepareApiRequest, readJsonBody, providerStatus, publicProviderError } from './_security.js'
import { resolveCityAlias, heuristicParseQuery } from '../server/adapters/aiProvider.js'
import {
  parsePassengerCommand,
  parseQuickActions,
  generateSmartAiReply,
  normalizeTravelText
} from '../src/utils/aiAssistantEngine.js'

const languageNames = {
  en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil', kn: 'Kannada', ml: 'Malayalam',
  mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati', ur: 'Urdu', es: 'Spanish', fr: 'French', de: 'German'
}

const allowedTransports = new Set(['Train', 'Flight', 'Bus'])
const allowedModes = new Set(['normal', 'emergency', 'low-network'])

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function cleanText(value, max = 1200) {
  return String(value || '').replace(/\0/g, '').trim().slice(0, max)
}

function cleanPlan(value = {}) {
  return {
    from: cleanText(value.from, 80),
    to: cleanText(value.to, 80),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(value.date || '')) ? String(value.date) : '',
    transportMode: allowedTransports.has(value.transportMode) ? value.transportMode : 'Train',
    passengers: Math.min(6, Math.max(1, Number(value.passengers || 1))),
    budget: Math.min(1_000_000, Math.max(0, Number(value.budget || 0))),
    urgency: cleanText(value.urgency, 30),
    classType: cleanText(value.classType, 60),
    routeCombo: cleanText(value.routeCombo, 80)
  }
}

function cleanHistory(value) {
  if (!Array.isArray(value)) return []
  return value.slice(-4).map((item) => ({
    role: item?.role === 'assistant' ? 'assistant' : 'user',
    content: cleanText(item?.content, 450)
  })).filter((item) => item.content)
}

export function normalizeTravelMessage(message) {
  return cleanText(message, 1200)
    .replace(/[–—→➡➜➔]/g, ' to ')
    .replace(/\b(?:fron|frm|froom|form)\b/gi, 'from')
    .replace(/\b(?:too|2)\b/gi, 'to')
    .replace(/\b(?:tiketd|tikets?|tickts?|tikt|tikcet|tickit|ticktes)\b/gi, 'ticket')
    .replace(/\b(?:bok|boook|buk|boking|bookng)\b/gi, 'book')
    .replace(/\b(?:flite|fligt|flght|aeroplane)\b/gi, 'flight')
    .replace(/\b(?:trian|trane|railwy)\b/gi, 'train')
    .replace(/\b(?:buss|buseses)\b/gi, 'bus')
    .replace(/\b(?:destnation|destinaton|destionation)\b/gi, 'destination')
    .replace(/\s+/g, ' ')
    .trim()
}

function trimPlace(value) {
  return cleanText(value, 80)
    .replace(/^[\s,.:;|/\\-]+|[\s,.:;|/\\-]+$/g, '')
    .replace(/\b(?:please|kindly)$/i, '')
    .trim()
}

function removeIntentHead(value) {
  let text = trimPlace(value)
  const patterns = [
    /^(?:please\s+|kindly\s+)?(?:can|could|will|would)\s+you\s+/i,
    /^(?:please\s+|kindly\s+)?(?:i\s+)?(?:want|need|would\s+like|am\s+looking\s+for)\s+(?:to\s+)?/i,
    /^(?:please\s+|kindly\s+)?(?:find|show|give|search|check|suggest|plan|make|prepare)\s+(?:me\s+)?/i,
    /^(?:a\s+|an\s+|some\s+)?(?:book|booking|reserve|reservation|purchase|ticket|tickets|trip|journey|route|travel)\s+(?:me\s+)?(?:for\s+|on\s+)?(?:a\s+|an\s+|some\s+)?/i,
    /^(?:me\s+)?(?:a\s+|an\s+|some\s+)/i,
    /^(?:by\s+)?(?:train|rail|railway|flight|plane|airline|bus|coach)\s+/i
  ]

  let changed = true
  while (changed) {
    changed = false
    for (const pattern of patterns) {
      const next = text.replace(pattern, '').trim()
      if (next !== text) {
        text = next
        changed = true
      }
    }
  }
  return trimPlace(text)
}

function trimDestinationTail(value) {
  const first = String(value || '').split(/\b(?:by|via|using|on|for|with|tomorrow|today|tonight|next\s+week|next\s+month|under|budget|passengers?|class|cabin|urgent|emergency|tickets?|booking|book|reserve|reservation|flight|flights|plane|planes|train|trains|bus|buses|coach|please|kindly)\b/i)[0]
  return trimPlace(first)
}

function routePair(fromValue, toValue) {
  const from = removeIntentHead(fromValue)
  const to = trimDestinationTail(toValue)
  if (!from || !to || from.length < 2 || to.length < 2) return null
  if (/^(?:how|what|where|when|why|who)$/i.test(from)) return null
  if (from.toLowerCase() === to.toLowerCase()) return null
  return { from: resolveCityAlias(from), to: resolveCityAlias(to) }
}

function detectTransport(text) {
  if (/\b(?:flight|plane|air\s*travel|airline|fly|flying)\b/i.test(text)) return 'Flight'
  if (/\b(?:bus|coach|roadways?)\b/i.test(text)) return 'Bus'
  if (/\b(?:train|rail|railway)\b/i.test(text)) return 'Train'
  return ''
}

function transportPatch(transportMode) {
  if (transportMode === 'Flight') return { transportMode: 'Flight', routeCombo: 'Flight only', classType: 'Economy' }
  if (transportMode === 'Bus') return { transportMode: 'Bus', routeCombo: 'Bus only', classType: 'AC Seater' }
  if (transportMode === 'Train') return { transportMode: 'Train', routeCombo: 'Train only', classType: 'Sleeper (SL)' }
  return {}
}

export function extractRouteIntent(message) {
  const text = normalizeTravelMessage(message)
  const lower = text.toLowerCase()
  const parsed = heuristicParseQuery(message)
  const transportMode = detectTransport(text) || (parsed.modePreferences !== 'Any' ? parsed.modePreferences : '')
  const patch = transportPatch(transportMode)
  const bookingIntent = /\b(?:book|booking|ticket|tickets|reserve|reservation|purchase|fare|seat)\b/i.test(lower)
  const travelCue = Boolean(transportMode || bookingIntent || /\b(?:travel|trip|journey|route|go|going|reach|depart|arrive)\b/i.test(lower))

  let pair = null
  if (parsed.origin && parsed.destination) {
    pair = { from: parsed.origin, to: parsed.destination }
    if (parsed.date) patch.date = parsed.date
    if (parsed.passengers && parsed.passengers >= 1) patch.passengers = parsed.passengers
  }

  if (pair) Object.assign(patch, pair)

  return {
    patch,
    routeDetected: Boolean(pair),
    bookingIntent,
    transportDetected: Boolean(transportMode),
    normalizedMessage: text
  }
}

const responseSchema = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    applyPlan: { type: 'boolean' },
    mode: { type: ['string', 'null'], enum: ['normal', 'emergency', 'low-network', null] },
    planPatch: {
      type: 'object',
      properties: {
        from: { type: ['string', 'null'] },
        to: { type: ['string', 'null'] },
        date: { type: ['string', 'null'] },
        transportMode: { type: ['string', 'null'], enum: ['Train', 'Flight', 'Bus', null] },
        passengers: { type: ['integer', 'null'], minimum: 1, maximum: 6 },
        budget: { type: ['number', 'null'], minimum: 0, maximum: 1000000 },
        urgency: { type: ['string', 'null'] },
        classType: { type: ['string', 'null'] },
        routeCombo: { type: ['string', 'null'] }
      },
      required: ['from', 'to', 'date', 'transportMode', 'passengers', 'budget', 'urgency', 'classType', 'routeCombo'],
      additionalProperties: false
    }
  },
  required: ['reply', 'applyPlan', 'mode', 'planPatch'],
  additionalProperties: false
}

function sanitizePatch(raw = {}) {
  const patch = {}
  if (raw.from) patch.from = resolveCityAlias(cleanText(raw.from, 80))
  if (raw.to) patch.to = resolveCityAlias(cleanText(raw.to, 80))
  if (raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date)) patch.date = raw.date
  if (allowedTransports.has(raw.transportMode)) patch.transportMode = raw.transportMode
  if (Number.isInteger(raw.passengers)) patch.passengers = Math.min(6, Math.max(1, raw.passengers))
  if (Number.isFinite(raw.budget)) patch.budget = Math.min(1_000_000, Math.max(0, raw.budget))
  if (raw.urgency) patch.urgency = cleanText(raw.urgency, 30)
  if (raw.classType) patch.classType = cleanText(raw.classType, 60)
  if (raw.routeCombo) patch.routeCombo = cleanText(raw.routeCombo, 80)
  return patch
}

function needsDisclosure(reply) {
  const text = String(reply || '')
  return !(/\bdemo\b/i.test(text) && /\b(?:licen[cs]e|authori[sz](?:ed|ation)|coming soon)\b/i.test(text))
}

function bookingDisclosure(plan) {
  const route = plan.from && plan.to ? ` for ${plan.from} to ${plan.to}` : ''
  return `TravelMate booking demo${route}: review the route, tap “Check live schedule/status”, choose an API-labelled train, flight, or bus result, and tap “Prepare official booking”. Direct payment, ticket issuance, and confirmed PNR/booking are not active inside TravelMate yet. This is a demo booking flow using live provider APIs where configured; licensed/authorized in-app booking is coming soon.`
}

function shouldCheckProvider(currentPlan, patch, intent) {
  const nextPlan = { ...currentPlan, ...patch }
  return Boolean(
    nextPlan.from && nextPlan.to &&
    (intent.routeDetected || intent.bookingIntent || intent.transportDetected || patch.from || patch.to || patch.transportMode)
  )
}

function localFallbackReply(currentPlan, patch, intent, error) {
  const nextPlan = { ...currentPlan, ...patch }
  const route = nextPlan.from && nextPlan.to ? `${nextPlan.from} to ${nextPlan.to}` : 'your current route'
  const transport = nextPlan.transportMode || 'selected transport'
  const reason = error?.code === 'SAMBANOVA_NOT_CONFIGURED'
    ? 'The conversational AI key is not configured on this deployment.'
    : 'The conversational AI service is temporarily unavailable.'
  const action = intent.routeDetected
    ? `I still understood the request and filled ${route} using ${transport}.`
    : `I can still explain the TravelMate booking flow for ${route}.`
  return `${reason} ${action}\n\n${bookingDisclosure(nextPlan)}`
}

function generalLocalFallbackReply(message, currentPlan, error) {
  const text = normalizeTravelMessage(message).toLowerCase()

  // 1. Natural greetings like ChatGPT / Gemini
  if (/^(?:hi|hii+|hello|hey|heyy+|namaste|greetings|hola|yo)[.! ]*$/i.test(text)) {
    return "Hello! 👋 Great to meet you! How are you doing today? I'm your TravelMate AI assistant, ready to help you with booking tickets, Tatkal timings, live PNR tracking, or route planning. How can I help you today?"
  }

  // 2. Well-being inquiries ("how are you", "howare you", "how r u")
  if (/\b(?:how\s*are\s*you|howare\s*you|how\s*r\s*u|how\s*are\s*u|how\s*do\s*you\s*do|how\'?s\s*it\s*going|how\s*have\s*you\s*been|are\s*you\s*(?:fine|ok|good))\b/i.test(text)) {
    return "I'm doing wonderful, thank you so much for asking! 😊 I'm right here and excited to help you plan your travel across India, find confirmed seat alternatives, or check live train and flight options. How are you doing today? Going somewhere special?"
  }

  // 3. Identity & AI origin
  if (/\b(?:who\s*(?:are\s*you|made\s*you|created\s*you)|what\s*is\s*your\s*name|are\s*you\s*(?:ai|a\s*bot|gemini|chatgpt))\b/i.test(text)) {
    return "I am TravelMate AI, an intelligent travel assistant inspired by Gemini and ChatGPT. I'm specially customized for Indian transit—helping you find trains, bypass waitlists, check Tatkal timings, look up PNR confirmation chances, and access offline passes. What can I do for you today?"
  }

  // 4. Politeness, thank you, appreciation
  if (/^(?:thank\s*you|thanks|thx|thank\s*u|appreciate\s*it|great|awesome|cool|nice|good)[.! ]*$/i.test(text)) {
    return "You're very welcome! 😊 Always happy to assist. If you have any more travel questions or need to look up tickets, feel free to ask anytime!"
  }

  // 5. Time-of-day greetings
  if (/\b(?:good\s*morning)\b/i.test(text)) {
    return "Good morning! ☀️ Wishing you a wonderful and safe day ahead. Are you traveling today or planning an upcoming journey? Let me know where you'd like to go!"
  }
  if (/\b(?:good\s*evening)\b/i.test(text)) {
    return "Good evening! 🌆 Hope you had a great day. Planning an evening trip or getting ready for weekend travel? Tell me your destination and I'll find the best routes for you."
  }
  if (/\b(?:good\s*night)\b/i.test(text)) {
    return "Good night! 🌙 Have a peaceful sleep, and safe travels if you're on an overnight train tonight! Reach out anytime you need travel assistance."
  }

  // 6. Fun & casual conversation
  if (/\b(?:tell\s*me\s*a\s*joke|joke|make\s*me\s*laugh)\b/i.test(text)) {
    return "Why did the train decide to take a short nap? Because it was tired of running on tracks all day! 🚂😄 Need help finding real train schedules or seat availability?"
  }
  if (/\b(?:i\s*am\s*bored|what\'?s\s*up|whats\s*up)\b/i.test(text)) {
    return "Not much, just checking train routes and seat availability across India! 🚅 How about taking a spontaneous weekend trip? Tell me where you are, and I'll suggest great connected getaways!"
  }

  // 7. Site capabilities & overview
  if (/\b(?:what\s*can\s*you\s*do|how\s*can\s*you\s*help|what\s*do\s*you\s*do|features)\b/i.test(text)) {
    return "I'm **TravelMate AI**! Here is what I can do for you:\n\n• 🚆 **Smart Route Discovery**: Find connected trains and bypass options when direct trains are waitlisted\n• ⏰ **Tatkal Desk**: Live countdowns and timings for 10:00 AM (AC) & 11:00 AM (Non-AC)\n• 🔍 **PNR Prediction**: Check confirmation probabilities for waitlisted tickets\n• 🎫 **Booking Steps**: Step-by-step guidance for booking tickets on this website\n• 🛡️ **Safety Mode**: Quick GPS emergency sharing and direct 112/139 calling\n• 📶 **Offline Passes**: Digital boarding passes that work without internet connection\n\nAsk me anything or enter your travel route (e.g. \"Train from Delhi to Patna tomorrow\")!"
  }

  // 8. Website booking instructions
  if (/(?:how\s+(?:do\s+i|to|can\s+i)\s+book|don'?t\s+know\s+how\s+to\s+book|booking\s+steps|how\s+it\s+works|how\s+to\s+use|steps\s+to\s+book|booking\s+process|how\s+to\s+get\s+ticket)/i.test(text)) {
    return `Here are the exact numbered steps to book on this website (TravelMate):

1. **Enter Your Route**: On the Home page, type your origin and destination stations/cities in the search bar (e.g., “Delhi to Patna”). You can also use the AI query box or voice search.
2. **Select Date & Mode**: Pick your travel date and choose your transport mode (Train, Flight, Bus, or All Combinations).
3. **Click SEARCH**: Browse live direct trains, flights, buses, and connected multi-modal combinations.
4. **Check Seat Availability & PNR**: View real-time availability and use the PNR Predictor to check confirmation chances for waitlisted tickets.
5. **Prepare Official Booking**: Select your route and tap “Prepare official booking” to review your journey summary and receive the official direct booking link for IRCTC or the licensed carrier.
6. **Save Offline**: Save your trip in “Saved Plans” to view your digital pass and QR code even without an internet connection.`
  }

  // 9. Tatkal Desk & timings
  if (/tatkal|tatkal\s+timing|tatkal\s+time|tatkal\s+desk|countdown/i.test(text)) {
    return `Tatkal booking timings on Indian Railways:
- **AC Classes (1A, 2A, 3A, CC, 3E)**: Opens at **10:00 AM IST** one day prior to departure.
- **Non-AC Classes (Sleeper, 2S)**: Opens at **11:00 AM IST** one day prior to departure.

On TravelMate, open the **Tatkal Desk** on the Home page to see live countdown timers and pre-fill your passenger details before the window opens.`
  }

  // 10. Railway reservation codes (CNF, RAC, WL)
  if (/\b(?:cnf|rac|wl|waitlist|waiting\s*list)\b/i.test(text)) {
    return `In Indian Railways:
- **CNF (Confirmed)**: You have an allotted coach and berth number.
- **RAC (Reservation Against Cancellation)**: You are guaranteed boarding on the train and share a side-lower berth. If confirmed passengers cancel, you get a full berth.
- **WL (Waitlist)**: You cannot board reserved coaches. You move up as passengers cancel.
Use TravelMate's PNR Predictor on the search page to check historical confirmation probabilities.`
  }

  // 11. Offline boarding pass & resilience
  if (/\b(?:offline|boarding\s*pass|qr(?:\s*code)?|saved\s*plans|no\s*internet|without\s*internet)\b/i.test(text)) {
    return `TravelMate provides full offline resilience for travelers:
- Any route or ticket summary saved to **Saved Plans** is stored locally in your browser/device.
- You can access your digital boarding pass, offline QR code, and emergency helpline numbers even without an internet connection or in zero-signal railway tunnels.`
  }

  // 12. Direct booking disclosure & PNR issuance
  if (/(?:give|issue|generate|send).*confirmed\s+pnr|give\s+me\s+my\s+confirmed/i.test(text) || /direct(?:ly)?\s+inside\s+travelmate/i.test(text)) {
    return bookingDisclosure(currentPlan)
  }

  // 13. PNR tracking instructions
  if (/pnr|pnr\s+status|check\s+pnr|track\s+pnr/i.test(text)) {
    return `To check your PNR status on TravelMate:
1. Tap the **PNR Status** button in the search header or navigation.
2. Enter your 10-digit Indian Railways PNR number.
3. TravelMate queries live railway APIs to display your current booking status (CNF, RAC, or WL), coach/berth numbers, and historical confirmation chances.`
  }

  // 14. Safety & Emergency
  if (/safety|emergency|unsafe|danger|ambulance|police|112|139|sos/i.test(text)) {
    return 'For immediate emergency in India, call National Emergency (112) or Railway Police (139). You can also switch to TravelMate Safety Mode (red shield button) to instantly prepare an SMS or WhatsApp with your live GPS location.'
  }

  // 15. Packing & travel tips
  if (/overnight train|what should i carry|packing|pack for/i.test(text)) {
    return 'For an overnight train, carry a valid government ID, ticket or PNR details, phone charger and power bank, water, light food, basic medicines, a small lock, tissues, sanitizer, and a light blanket or shawl. Keep valuables close and verify coach and platform details through an official railway source.'
  }

  // 16. Cancellation & Refunds
  if (/refund|cancel|cancellation/i.test(text)) {
    return 'Ticket cancellations and refunds are processed through the official carrier where the ticket was purchased (e.g. IRCTC for Indian Railways, airline portals for flights, or redBus for buses). TravelMate provides direct links to official booking and management portals.'
  }

  // 17. Flights
  if (/flight|plane|airline|airport/i.test(text)) {
    return 'To search flights on TravelMate, switch the transport mode tab to "Flights" on the Home page, enter your departure and arrival airport/city (e.g., DEL to BOM), and select your travel date. TravelMate checks live airline schedules and fares.'
  }

  // 18. Buses
  if (/bus|buses|roadways/i.test(text)) {
    return 'To search intercity buses on TravelMate, switch the transport mode tab to "Buses" on the Home page, choose your origin and destination cities, and tap SEARCH to see available routes with direct links to booking partners like redBus.'
  }

  if (/book|booking|ticket|tickets|fare|reserve/i.test(text)) {
    return bookingDisclosure(currentPlan)
  }

  // Check if query contains any route tokens
  const detected = extractRouteIntent(message)
  if (detected.routeDetected && detected.patch.from && detected.patch.to) {
    return `I understood your route from **${detected.patch.from}** to **${detected.patch.to}**${detected.patch.date ? ` on ${detected.patch.date}` : ''}${detected.patch.passengers ? ` for ${detected.patch.passengers} passenger(s)` : ''}. Tap "Search" on the planner to see live train, bus, and flight options.`
  }

  return "I'm right here to help you! 😊 Whether you need exact steps to book a ticket, want to know when Tatkal booking opens, need to check PNR status, or want to search a route (like \"train from Delhi to Bengaluru tomorrow\"), just ask me anything!"
}

export default async function handler(req, res) {
  // Delegate /api/contact to _contact.js without exceeding Vercel 12-function cap
  if (req.query?.action === 'contact' || req.url?.includes('action=contact') || req.url?.includes('/api/contact')) {
    const { default: contactHandler } = await import('./_contact.js')
    return contactHandler(req, res)
  }

  // Delegate /api/health to _health.js without exceeding Vercel 12-function cap
  if (req.method === 'GET' && (req.query?.action === 'health' || req.url?.endsWith('/health') || req.url?.includes('action=health'))) {
    const { default: healthHandler } = await import('./_health.js')
    return healthHandler(req, res)
  }

  // Support /api/health/llm endpoint without exceeding Vercel 12-function cap
  if (req.method === 'GET' && (req.query?.health || req.url?.includes('/health') || req.url?.includes('health='))) {
    if (!await prepareApiRequest(req, res, { methods: ['GET'], rateLimit: 60, useGlobalAuth: false })) return;
    const { getActiveAiProvider, testGeminiConnectivity } = await import('../server/adapters/aiProvider.js');
    const activeProvider = getActiveAiProvider();
    const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('['));
    const hasSambaNovaKey = Boolean(process.env.SAMBANOVA_API_KEY && !process.env.SAMBANOVA_API_KEY.startsWith('['));

    const geminiHealth = await testGeminiConnectivity();

    const report = {
      timestamp: new Date().toISOString(),
      activeProvider,
      configured: {
        gemini: hasGeminiKey,
        sambanova: hasSambaNovaKey
      },
      gemini: {
        status: geminiHealth.ok ? 'OK' : 'ERROR',
        code: geminiHealth.code,
        message: geminiHealth.message
      },
      fallbackMode: 'deterministic-heuristic'
    };

    const isHealthy = geminiHealth.ok || hasSambaNovaKey;

    return res.status(isHealthy ? 200 : 503).json({
      ok: isHealthy,
      mode: isHealthy ? 'healthy' : 'degraded',
      data: report
    });
  }

  if (!await prepareApiRequest(req, res, { methods: ['POST'], rateLimit: 60 })) return

  let message = ''
  let currentPlan = cleanPlan({})
  let deterministicIntent = extractRouteIntent('')
  let existingPassengers = []
  let passengerResult = { isPassengerAction: false }
  let quickAction = {}

  try {
    const body = await readJsonBody(req, 64_000)

    // Feature 7.a: Grounded Natural-Language Query to Structured JSON
    if (body?.action === 'parse_query') {
      const { parseNaturalLanguageQuery, resolveCityAlias } = await import('../server/adapters/aiProvider.js')
      try {
        const parsed = await parseNaturalLanguageQuery(body.query || '')
        if (parsed) {
          if (parsed.origin) parsed.origin = resolveCityAlias(parsed.origin)
          if (parsed.destination) parsed.destination = resolveCityAlias(parsed.destination)
        }
        return res.status(200).json({ ok: true, mode: 'grounded-query', data: parsed })
      } catch (err) {
        const reply = generalLocalFallbackReply(body.query || '', {}, { code: 'CONVERSATIONAL_QUERY' })
        return res.status(200).json({
          ok: true,
          mode: 'conversational-answer',
          reply,
          data: null
        })
      }
    }

    // Feature 7.b: Grounded Route Rationale (strictly 2 sentences from computed facts)
    if (body?.action === 'route_rationale') {
      const { generateRouteRationale } = await import('../server/adapters/aiProvider.js')
      try {
        const rationale = await generateRouteRationale(body.facts || {})
        return res.status(200).json({ ok: true, mode: 'grounded-rationale', rationale })
      } catch (err) {
        return res.status(400).json({ ok: false, error: err.message })
      }
    }

    message = cleanText(body.message, 1200)
    if (!message) return res.status(400).json({ ok: false, mode: 'invalid', message: 'Enter a message for the assistant.' })

    existingPassengers = Array.isArray(body.passengers) ? body.passengers : []
    passengerResult = parsePassengerCommand(message, existingPassengers)
    quickAction = parseQuickActions(message)

    const languageCode = Object.hasOwn(languageNames, body.language) ? body.language : 'en'
    const language = languageNames[languageCode]
    currentPlan = cleanPlan(body.plan)
    const history = cleanHistory(body.history)
    const conversation = history.map((item) => ({ role: item.role, content: item.content }))
    conversation.push({ role: 'user', content: message })

    deterministicIntent = extractRouteIntent(message)
    if (passengerResult.isPassengerAction) {
      deterministicIntent.patch.passengers = passengerResult.count
      deterministicIntent.patch.passengersList = passengerResult.passengers
      deterministicIntent.patch.passengerAction = passengerResult.action
    }
    if (quickAction.searchNow) deterministicIntent.patch.searchNow = true
    if (quickAction.action) deterministicIntent.patch.action = quickAction.action
    const routeRule = `Understand natural travel requests without requiring one fixed sentence pattern. Tolerate minor spelling mistakes, missing punctuation, short commands, and informal phrases such as “tickets Kochi to Chennai”, “book me Delhi Mumbai flight”, “need train between Pune and Goa”, or “go from Hyderabad to Bengaluru”. Infer origin, destination, transport, date, passenger count, class, and budget only when reasonably clear. If the origin or destination is ambiguous, ask one concise clarification question instead of guessing. When a clear route is present, set applyPlan=true and return the fields in planPatch even when the user did not use the words “update” or “fill”. If transport is omitted, retain the currently selected transport mode.`
    const bookingRule = `Whenever the user gives a route or asks about tickets/booking, include a short “How booking works in TravelMate” explanation: (1) TravelMate fills the planner, (2) the user taps Check live schedule/status, (3) live provider APIs may return train names/numbers, flight numbers, or bus services, (4) the user selects a result and taps Prepare official booking. State clearly that current booking is a demo; TravelMate does not issue tickets, take payment, create a PNR, or confirm seats. Licensed/authorized direct in-app booking is coming soon. Never invent a train name, train number, flight number, bus operator, schedule, price, or availability; those suggestions must come from the provider API results shown by the app.`
    const siteGuide = `You are TravelMate AI, the official travel assistant for THIS website (TravelMate). If the user asks how to book a ticket, how to use this website, or says they don't know how to book, reply with the exact numbered steps for THIS website: (1) Enter Origin and Destination on the Home search bar or AI query box, (2) Pick departure date and transport mode (Train, Flight, Bus, or All Combinations), (3) Tap SEARCH to see live routes, real-time availability, and smart connected combinations, (4) Use the PNR Predictor to check confirmation probabilities for waitlisted tickets, (5) Tap 'Prepare official booking' on your selected route for direct links to official booking partners (IRCTC, airlines, or bus operators), (6) Save your trip to 'Saved Plans' to access your digital pass and QR code offline.`
    const instructions = `You are TravelMate AI, a friendly, practical travel assistant for India and this website. Respond in ${language}. Be conversational like a helpful chat assistant, concise, and honest. ${siteGuide} ${routeRule} ${bookingRule} Never claim that a ticket is booked, a fare is live, or a seat is confirmed unless the user independently verifies it with an official provider. Never invent live schedules, prices, availability, emergency events, or legal/medical facts. For urgent danger, tell the user to call the relevant emergency service immediately (112 or 139). Current planner state: ${JSON.stringify(currentPlan)}. Fill only fields supported by the user's words; leave unsupported fields null. Use ISO YYYY-MM-DD dates when inferable. Today in India is ${todayInIndia()}.`

    const primaryModel = process.env.SAMBANOVA_ASSISTANT_MODEL || process.env.SAMBANOVA_MODEL || 'Meta-Llama-3.3-70B-Instruct'
    const fallbackModel = process.env.SAMBANOVA_FALLBACK_MODEL || 'Meta-Llama-3.3-70B-Instruct'
    const requestAssistant = (model, timeoutMs, maxOutputTokens) => createSambaNovaResponse({
      input: conversation,
      instructions,
      model,
      maxOutputTokens,
      timeoutMs,
      reasoningEffort: 'low',
      schema: responseSchema,
      schemaName: 'travelmate_assistant_reply'
    })

    async function requestGeminiAssistant(convo, instr) {
      const { callGemini } = await import('../server/adapters/aiProvider.js')
      const prompt = `${instr}

The conversation so far:
${convo.map((c) => `${c.role.toUpperCase()}: ${c.content}`).join('\n')}

Output strictly a single valid JSON object with this exact shape:
{
  "reply": "friendly natural response in the requested language",
  "applyPlan": false,
  "mode": "normal",
  "planPatch": {
    "from": null,
    "to": null,
    "date": null,
    "transportMode": null,
    "passengers": null,
    "budget": null,
    "urgency": null,
    "classType": null,
    "routeCombo": null
  }
}
No markdown blocks, no formatting, output raw JSON.`

      const raw = await callGemini(prompt, { timeout: 12_000, max_tokens: 1200 })
      const cleaned = String(raw || '').replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim()
      const json = JSON.parse(cleaned)
      return { text: cleaned, json, provider: 'Gemini' }
    }

    const { getActiveAiProvider } = await import('../server/adapters/aiProvider.js')
    const activeProvider = getActiveAiProvider()
    let assistantResponse
    let usedProvider = 'SambaNova'

    if (activeProvider === 'gemini') {
      try {
        assistantResponse = await requestGeminiAssistant(conversation, instructions)
        usedProvider = 'Gemini'
      } catch (geminiError) {
        console.warn('Gemini assistant call failed, attempting SambaNova fallback:', geminiError.message)
        if (process.env.SAMBANOVA_API_KEY && !process.env.SAMBANOVA_API_KEY.startsWith('[')) {
          try {
            assistantResponse = await requestAssistant(primaryModel, 25_000, 1200)
            usedProvider = 'SambaNova'
          } catch {
            throw geminiError
          }
        } else {
          throw geminiError
        }
      }
    } else {
      try {
        assistantResponse = await requestAssistant(primaryModel, 32_000, 1200)
        usedProvider = 'SambaNova'
      } catch (error) {
        const shouldRetryFastModel = error?.code === 'PROVIDER_TIMEOUT' && fallbackModel && fallbackModel !== primaryModel
        if (shouldRetryFastModel) {
          try {
            assistantResponse = await requestAssistant(fallbackModel, 20_000, 900)
            usedProvider = 'SambaNova'
          } catch (retryError) {
            error = retryError
          }
        }
        if (!assistantResponse && process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('[')) {
          console.warn('SambaNova assistant call failed, attempting Gemini fallback:', error.message)
          assistantResponse = await requestGeminiAssistant(conversation, instructions)
          usedProvider = 'Gemini'
        } else if (!assistantResponse) {
          throw error
        }
      }
    }

    const { text, json } = assistantResponse

    const parsed = json || JSON.parse(text)
    const modelPatch = sanitizePatch(parsed.planPatch)
    const deterministicPatch = sanitizePatch(deterministicIntent.patch)
    const patch = { ...modelPatch, ...deterministicPatch }
    const mode = allowedModes.has(parsed.mode) ? parsed.mode : null
    const nextPlan = { ...currentPlan, ...patch }
    const hasRouteChange = Boolean(patch.from || patch.to)
    const shouldExplainBooking = deterministicIntent.routeDetected || deterministicIntent.bookingIntent || hasRouteChange
    let reply = cleanText(parsed.reply, 4000)

    if (shouldExplainBooking && needsDisclosure(reply)) {
      reply = `${reply}\n\n${bookingDisclosure(nextPlan)}`.trim()
    }

    const shouldCheckProviders = shouldCheckProvider(currentPlan, patch, deterministicIntent)
    const applyPlan = Boolean(
      Object.keys(patch).length && (
        parsed.applyPlan ||
        deterministicIntent.routeDetected ||
        hasRouteChange ||
        passengerResult.isPassengerAction ||
        quickAction.searchNow ||
        quickAction.action
      )
    )

    return res.status(200).json({
      ok: true,
      mode: 'ai',
      provider: usedProvider,
      reply,
      applyPlan,
      plannerMode: mode,
      planPatch: {
        ...patch,
        ...(passengerResult.isPassengerAction ? {
          passengers: passengerResult.count,
          passengersList: passengerResult.passengers,
          passengerAction: passengerResult.action
        } : {}),
        ...(quickAction.searchNow ? { searchNow: true } : {}),
        ...(quickAction.action ? { action: quickAction.action } : {})
      },
      passengers: passengerResult.isPassengerAction ? passengerResult.passengers : existingPassengers,
      shouldCheckProviders,
      bookingDemo: shouldExplainBooking
    })
  } catch (error) {
    const deterministicPatch = sanitizePatch(deterministicIntent.patch)
    if (passengerResult.isPassengerAction) {
      deterministicPatch.passengers = passengerResult.count
      deterministicPatch.passengersList = passengerResult.passengers
      deterministicPatch.passengerAction = passengerResult.action
    }
    if (quickAction.searchNow) deterministicPatch.searchNow = true
    if (quickAction.action) deterministicPatch.action = quickAction.action

    const smartReply = generateSmartAiReply({
      message,
      currentPlan,
      detectedRoute: deterministicIntent,
      passengerResult,
      quickAction
    })

    const hasApplyChanges = Boolean(
      Object.keys(deterministicPatch).length ||
      passengerResult.isPassengerAction ||
      quickAction.searchNow ||
      quickAction.action
    )

    return res.status(200).json({
      ok: true,
      mode: 'smart-copilot',
      provider: 'TravelMate Copilot',
      reply: smartReply,
      applyPlan: hasApplyChanges,
      plannerMode: null,
      planPatch: deterministicPatch,
      passengers: passengerResult.isPassengerAction ? passengerResult.passengers : existingPassengers,
      shouldCheckProviders: shouldCheckProvider(currentPlan, deterministicPatch, deterministicIntent),
      bookingDemo: /book|booking|ticket/i.test(message)
    })
  }
}
