/**
 * TravelMate AI Assistant Engine
 * Full-featured conversational intelligence, passenger management, and site actions
 * Compatible with both Node.js (Serverless API) and Browser (Vite/Client)
 */

export const TATKAL_MAX_PASSENGERS = 4
export const GENERAL_MAX_PASSENGERS = 6

export const ALLOWED_BERTHS = [
  'Lower',
  'Middle',
  'Upper',
  'Side Lower',
  'Side Upper',
  'Window',
  'No Preference',
  'Cabin',
  'Coupe'
]

/**
 * Normalizes text, correcting Indian transit typos and filler words
 */
export function normalizeTravelText(text = '') {
  return String(text || '')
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

/**
 * Parses gender from text
 */
function parseGender(text = '') {
  const lower = text.toLowerCase()
  if (/\b(?:female|woman|lady|girl)\b/i.test(lower) || /\b(?:f)\b/i.test(text)) return 'F'
  if (/\b(?:transgender|trans)\b/i.test(lower) || /\b(?:t)\b/i.test(text)) return 'T'
  if (/\b(?:male|man|boy|gentleman)\b/i.test(lower) || /\b(?:m)\b/i.test(text)) return 'M'
  return 'M'
}

/**
 * Parses berth preference from text
 */
function parseBerth(text = '') {
  const lower = text.toLowerCase()
  if (/side\s*lower|slb/i.test(lower)) return 'Side Lower'
  if (/side\s*upper|sub/i.test(lower)) return 'Side Upper'
  if (/\blower\b/i.test(lower)) return 'Lower'
  if (/\bmiddle\b/i.test(lower)) return 'Middle'
  if (/\bupper\b/i.test(lower)) return 'Upper'
  if (/\bwindow\b/i.test(lower)) return 'Window'
  if (/\bcabin\b/i.test(lower)) return 'Cabin'
  if (/\bcoupe\b/i.test(lower)) return 'Coupe'
  return 'No Preference'
}

/**
 * Parses passenger addition, updates, removals, or queries
 */
export function parsePassengerCommand(message = '', existingPassengers = []) {
  const raw = String(message || '').trim()
  const lower = raw.toLowerCase()

  // 1. Remove single passenger by name or number (Check BEFORE clear all!)
  const removeMatch = lower.match(/\b(?:remove|delete)\s+passenger\s+([a-z0-9\s]+)/i)
  if (removeMatch && removeMatch[1] && !/^(?:all|every|the|all\s+saved)$/i.test(removeMatch[1].trim())) {
    const target = removeMatch[1].trim().toLowerCase()
    let remaining = []
    const num = parseInt(target, 10)
    if (!isNaN(num) && num >= 1 && num <= existingPassengers.length) {
      remaining = existingPassengers.filter((_, idx) => idx !== num - 1)
    } else {
      remaining = (existingPassengers || []).filter(p => !p.name || !p.name.toLowerCase().includes(target))
    }
    const removedCount = (existingPassengers || []).length - remaining.length
    if (removedCount > 0) {
      const finalPassengers = remaining.length ? remaining : [{ id: Date.now(), name: '', age: '', gender: 'M', berth: 'No Preference' }]
      return {
        isPassengerAction: true,
        action: 'remove',
        passengers: finalPassengers,
        count: Math.max(1, remaining.length),
        reply: `🗑️ Removed passenger matching "${removeMatch[1].trim()}". Remaining passengers: ${remaining.length}.`
      }
    }
  }

  // 2. Clear all passengers
  if (/\b(?:clear|delete|remove|reset)\s+(?:all\s+)?passengers?\b/i.test(lower)) {
    return {
      isPassengerAction: true,
      action: 'clear',
      passengers: [{ id: Date.now(), name: '', age: '', gender: 'M', berth: 'No Preference' }],
      count: 1,
      reply: '🗑️ Cleared all saved passenger details from your device master list.'
    }
  }

  // 3. Show / List passengers
  if (/\b(?:show|list|view|who\s*are|get|check|display)\s+(?:my\s+|the\s+)?passengers?\b/i.test(lower) || /^(?:passengers|my\s+passengers)$/i.test(lower)) {
    const valid = (existingPassengers || []).filter(p => p.name && p.name.trim())
    if (!valid.length) {
      return {
        isPassengerAction: true,
        action: 'list',
        passengers: existingPassengers,
        count: 1,
        reply: '📋 You currently have no saved passengers. You can say e.g. "Add passenger Surendra age 28 male lower berth" to add one!'
      }
    }
    const listStr = valid.map((p, i) => `• **${p.name}** (${p.age || 'Age N/A'}, ${p.gender === 'F' ? 'Female' : p.gender === 'T' ? 'Transgender' : 'Male'}, ${p.berth || 'No Preference'})`).join('\n')
    return {
      isPassengerAction: true,
      action: 'list',
      passengers: valid,
      count: valid.length,
      reply: `📋 **Current Passenger Master List (${valid.length}):**\n\n${listStr}\n\nAll details are stored locally on your device in IRCTC 1-click copy format.`
    }
  }

  // 4. Passenger count only ("set passengers to 3", "2 passengers", "3 travellers", "for 4 people")
  const countOnlyMatch = lower.match(/(?:^|\b)(?:set\s+)?(?:passengers?|travellers?|people)\s+(?:to\s+)?([1-6])\b/i) ||
                         lower.match(/(?:^|\b)(?:for\s+)?([1-6])\s*(?:passengers?|travellers?|people|persons?)\b/i)
  
  const hasAddPassengerWord = /\b(?:add|new|insert)\s+(?:\d+\s+)?passengers?\b/i.test(lower) || /\bpassenger\s*:\s*[a-z]/i.test(lower) || /^passenger\s+[a-z]/i.test(lower)

  if (countOnlyMatch && !hasAddPassengerWord && !/\b(?:age|years?|male|female|berth|lower|upper|middle)\b/i.test(lower)) {
    const count = Math.min(GENERAL_MAX_PASSENGERS, Math.max(1, parseInt(countOnlyMatch[1], 10)))
    return {
      isPassengerAction: true,
      action: 'set_count',
      count,
      reply: `👥 Updated passenger count to **${count} traveller${count > 1 ? 's' : ''}** on your travel planner.`
    }
  }

  // 5. Add / Update passenger details
  if (hasAddPassengerWord || /\bpassenger\b.*\b(?:age|male|female|berth|lower|upper|middle)\b/i.test(lower) || /\b(?:age|male|female)\b.*\bpassenger/i.test(lower)) {
    const newPassengers = []

    let workingText = raw
      .replace(/^(?:please\s+|can\s+you\s+)?(?:add|insert|save|register)\s+(?:\d+\s+)?passengers?[:\s]*/i, '')
      .replace(/^passengers?[:\s]*/i, '')

    let chunks = [workingText]
    if (/\band\b/i.test(workingText) && (workingText.match(/\b(?:age|female|male|f\b|m\b|\d{2})/gi) || []).length > 1) {
      chunks = workingText.split(/\band\b/i)
    } else if (workingText.includes(';') || (workingText.includes(',') && (workingText.match(/\b(?:male|female|m\b|f\b)\b/gi) || []).length > 1)) {
      chunks = workingText.split(/[;\n]/)
    }

    for (const chunk of chunks) {
      let age = ''
      const ageMatch = chunk.match(/\b(?:age|years?|yrs?|yo)\s*[:=]?\s*(\d{1,2})\b/i) ||
                       chunk.match(/,\s*(\d{1,2})\s*,/) ||
                       chunk.match(/\b(\d{1,2})\s*(?:years?\s*old|yo|yrs?)\b/i) ||
                       chunk.match(/\b([1-9][0-9])\b/)
      if (ageMatch) {
        const val = parseInt(ageMatch[1], 10)
        if (val >= 1 && val <= 120) age = String(val)
      }

      const gender = parseGender(chunk)
      const berth = parseBerth(chunk)

      let cleanName = chunk
        .replace(/\b(?:add|new|insert|passenger[s]?|details?|for|and|with|preference|senior\s*citizen|dr\.|mr\.|mrs\.|ms\.)\b/gi, ' ')
        .replace(/[:,-]/g, ' ')
        .replace(/\b(?:age|years?|yrs?|yo)\s*[:=]?\s*\d{1,2}\b/gi, ' ')
        .replace(/\b\d{1,2}\s*(?:years?\s*old|yo|yrs?)\b/gi, ' ')
        .replace(/\b(?:male|female|transgender|man|woman|boy|girl)\b/gi, ' ')
        .replace(/\b[mMfFtT]\b/g, ' ')
        .replace(/\b(?:lower|middle|upper|side\s*lower|side\s*upper|window|cabin|coupe|no\s*preference|berth|seat)\b/gi, ' ')
        .replace(/\b\d{1,3}\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

      if (cleanName.length >= 2 && !/^(?:male|female|berth|preference|years|none|nil)$/i.test(cleanName)) {
        const formattedName = cleanName
          .split(' ')
          .filter(Boolean)
          .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ')
          .slice(0, 40)

        newPassengers.push({
          id: Date.now() + Math.floor(Math.random() * 1000) + newPassengers.length,
          name: formattedName,
          age: age || '30',
          gender,
          berth
        })
      }
    }

    if (newPassengers.length > 0) {
      const currentValid = (existingPassengers || []).filter(p => p.name && p.name.trim())
      const combined = [...currentValid, ...newPassengers]
      const capped = combined.slice(0, GENERAL_MAX_PASSENGERS)

      const addedListStr = newPassengers.map(p => `• **${p.name}** (Age: ${p.age}, Gender: ${p.gender === 'F' ? 'Female' : p.gender === 'T' ? 'Transgender' : 'Male'}, Berth: ${p.berth})`).join('\n')
      
      let tatkalNote = ''
      if (combined.length > TATKAL_MAX_PASSENGERS) {
        tatkalNote = '\n\n*(Note: Indian Railways Tatkal policy allows up to 4 passengers per booking. Up to 6 are allowed for General quota.)*'
      }

      return {
        isPassengerAction: true,
        action: 'add',
        passengers: capped,
        count: capped.length,
        reply: `✅ Added passenger details:\n\n${addedListStr}\n\n💾 Saved locally to your device 1-Click Master List (Zero-PII compliant). Total travellers: **${capped.length}**.${tatkalNote}`
      }
    }
  }

  return { isPassengerAction: false }
}

/**
 * Parses quick site actions (Search, Tatkal, PNR, Offline Passes, Swap)
 */
export function parseQuickActions(message = '') {
  const lower = String(message || '').toLowerCase().trim()
  const actions = {}

  if (/\b(?:search\s*(?:now|tickets?|trains?|flights?|routes?|for\s*me)|find\s*(?:tickets?|trains?|routes?|flights?))\b/i.test(lower)) {
    actions.searchNow = true
  }

  if (/\b(?:tatkal\s*desk|tatkal\s*countdown|open\s*tatkal|live\s*countdown)\b/i.test(lower)) {
    actions.action = 'open_tatkal'
  }

  if (/\b(?:check\s*pnr|pnr\s*status|track\s*pnr|my\s*pnr)\b/i.test(lower)) {
    actions.action = 'open_pnr'
  }

  if (/\b(?:offline\s*ready|offline\s*pass(?:es)?|boarding\s*pass(?:es)?|saved\s*plans?)\b/i.test(lower)) {
    actions.action = 'open_passes'
  }

  if (/\b(?:swap|reverse\s*(?:stations?|route)|switch\s*from\s*and\s*to)\b/i.test(lower)) {
    actions.action = 'swap'
  }

  return actions
}

/**
 * Official booking disclosure explanation
 */
export function officialBookingDisclosure(routeStr = '') {
  const route = routeStr ? ` for ${routeStr}` : ''
  return `TravelMate booking demo${route}: review the route on the Home search bar, tap “SEARCH”, select your route, and tap “Prepare official booking”. Direct ticket purchase and confirmed PNR issuance are completed through licensed carrier partners (IRCTC for Indian Railways, airlines, or redBus). TravelMate provides the smart recovery engine and 1-click details preparation; licensed in-app booking is coming soon.`
}

/**
 * Intelligent ChatGPT / Gemini style conversational response generator
 */
export function generateSmartAiReply({
  message = '',
  currentPlan = {},
  detectedRoute = null,
  passengerResult = null,
  quickAction = {}
}) {
  const text = normalizeTravelText(message).toLowerCase()

  // 1. Route detected (prioritized so combined "route + passengers" shows full journey summary)
  if (detectedRoute && detectedRoute.routeDetected && detectedRoute.patch.from && detectedRoute.patch.to) {
    const p = detectedRoute.patch
    const transport = p.transportMode || currentPlan.transportMode || 'Train'
    const dateStr = p.date || currentPlan.date || 'your selected date'
    const psgCount = p.passengers || passengerResult?.count || currentPlan.passengers || 1
    return `🚆 I've set up your route from **${p.from}** to **${p.to}** via **${transport}** on **${dateStr}** for **${psgCount} passenger(s)**.\n\nTap **SEARCH** on the search bar above to see live train availability, Tatkal quotas, and smart waitlist bypass combinations!\n\n${officialBookingDisclosure(`${p.from} to ${p.to}`)}`
  }

  // 2. If passenger action was handled
  if (passengerResult && passengerResult.isPassengerAction && passengerResult.reply) {
    return passengerResult.reply
  }

  // 2. Direct booking / Payment / Confirmation inquiries
  if (
    /(?:can\s+i\s+pay|take\s+my\s+credit\s+card|pay\s+for\s+tickets?|did\s+you\s+book|give\s+me\s+my\s+confirmed|issue\s+a\s+ticket\s+immediately|act\s+as\s+an\s+irctc\s+ticketing\s+bot|book\s+me\s+a\s+ticket|directly\s+inside\s+travelmate)/i.test(text)
  ) {
    const route = detectedRoute?.patch?.from && detectedRoute?.patch?.to
      ? `${detectedRoute.patch.from} to ${detectedRoute.patch.to}`
      : currentPlan.from && currentPlan.to ? `${currentPlan.from} to ${currentPlan.to}` : ''
    return officialBookingDisclosure(route)
  }

  // 3. How to Book on TravelMate / Steps
  if (
    /(?:how\s+(?:do\s+i|to|can\s+i|does)\s+book|booking\s+work|don'?t\s+know\s+how\s+to\s+book|booking\s+steps|how\s+it\s+works|how\s+to\s+use|steps\s+to\s+book|how\s+to\s+get\s+ticket)/i.test(text)
  ) {
    return `Here are the exact numbered steps to book on TravelMate:

1. **Enter Stations**: Type your departure and arrival stations/cities in the Home search bar above (e.g. *Delhi to Patna*).
2. **Pick Date & Mode**: Select your travel date and choose your transport mode (Train, Flight, Bus, or All Combinations).
3. **Click SEARCH**: Browse live direct trains, buses, flights, and smart multi-modal connections if direct tickets are waitlisted.
4. **Check Availability & PNR**: Check real-time seat availability and use the PNR Predictor to check confirmation probabilities for waitlisted tickets.
5. **Add Passengers**: Save your passenger names and berth preferences in the Tatkal Desk or tell me (e.g. *"Add passenger Surendra age 28 male lower berth"*).
6. **Prepare official booking**: Tap "Prepare official booking" to copy your pre-filled details and jump directly to IRCTC or the official carrier partner to finalize your confirmed booking.`
  }

  // 4. Tatkal Policy & Timings
  if (/tatkal|tatkal\s+timing|tatkal\s+time|tatkal\s+desk|countdown/i.test(text)) {
    return `⏰ **Indian Railways Tatkal Booking Timings & Rules:**

• **AC Classes (1A, 2A, 3A, CC, 3E)**: Opens at **10:00 AM IST** one day prior to departure.
• **Non-AC Classes (Sleeper, 2S)**: Opens at **11:00 AM IST** one day prior to departure.
• **Security & Limits**: Mandatory **Aadhaar OTP** verification, authorized agents blocked for the first **30 minutes**, Maximum **4 passengers** per Tatkal booking/PNR (2 Tatkal bookings/day).
• **Cancellation Policy**: No refund is granted on cancellation of confirmed Tatkal tickets (only TDR if train >3h late or cancelled).

On the Home page, open the **Tatkal Desk** to see live countdown timers and pre-save your passenger names for 1-click fast fill when the window opens!`
  }

  // 4B. IRCTC Rules: 60d ARP, Charting T-8h / 9 PM, Vikalp, Boarding Change, Auto-Upgrade & TDR
  if (/\b(?:vikalp|tdr|curr_?avbl|chart(?:ing)?|auto.?upgrad|boarding\s*point|arp|advance\s*reservation|cancel(?:lation)?\s*(?:charge|fee|slab|refund))\b/i.test(text)) {
    return `📋 **IRCTC Official Rules (2025–2026 Lifecycle):**

• **Advance Reservation (ARP)**: **60 days** ahead of journey date (12/24 monthly tickets for normal/Aadhaar accounts).
• **Chart Preparation**: First chart prepares **~8 hours prior** (or **9:00 PM** the night before for trains departing **before 2:00 PM**); final chart prepares **30m–5m** prior, opening **CURR_AVBL** confirmed vacant berths.
• **Boarding Point Change vs Vikalp**: Boarding point changes are allowed online **>=24h** before departure, **unless** you opted into **Vikalp** (which locks Boarding Point changes).
• **Auto Upgradation**: Always opt in — free higher-class upgrade at charting for all passengers together on the PNR; cancellation fees still stay on your original class.
• **TDR Deadlines**: Train Cancelled (Auto Refund), **>3h Late** (file **before actual departure**), **AC Failure** (20h post-arrival), **Lower Class** (2 days), **Partial Travel** (72h).`
  }

  // 5. PNR Status & Predictor
  if (/pnr|pnr\s+status|check\s+pnr|track\s+pnr|pnr\s+prediction|where\s+do\s+i\s+enter.*pnr/i.test(text)) {
    return `🔍 **Indian Railways PNR Status & Probability Tracker:**

1. Tap **Check PNR Confirmation** right under the Home search bar.
2. Enter your 10-digit Indian Railways PNR number.
3. TravelMate queries live railway PRS APIs to display your coach/berth status (CNF, RAC, or WL) and historical confirmation probability for waitlisted tickets.`
  }

  // 6. RAC vs WL Rules
  if (/\b(?:cnf|rac|wl|waitlist|waiting\s*list)\b/i.test(text)) {
    return `🎟️ **Indian Railways Reservation Status Rules:**

• **CNF (Confirmed)**: Full berth/seat guaranteed with assigned coach and berth number.
• **RAC (Reservation Against Cancellation)**: Legally guaranteed right to board the train with a shared sitting seat (usually Side Lower). If confirmed passengers cancel, you get upgraded to a full berth.
• **WL (Waitlist)**: Not permitted to board reserved coaches. If tickets remain in WL after chart preparation, e-tickets are automatically cancelled and refunded.

TravelMate's PNR Predictor helps you check the probability of a WL ticket clearing to RAC/CNF.`
  }

  // 7. Offline Boarding Passes & Saved Plans
  if (/\b(?:offline|boarding\s*pass|saved\s*plans|without\s*internet|no\s*internet|qr(?:\s*code)?)\b/i.test(text)) {
    return `🛡️ **Offline Passes & Saved Plans on TravelMate:**

• **Saved Plans Feature**: Any route or journey saved to **Saved Plans** is stored locally on your device using PWA offline caching.
• **Zero Internet Access**: You can access your digital boarding pass, offline QR code, and emergency helpline numbers even with zero internet signal or inside railway tunnels.
• **Instant Access**: Tap "Passes & Safety" or "Saved Trips" in the top navigation bar anytime.`
  }

  // 8. Overnight train packing tips
  if (/overnight\s*train|what\s*should\s*i\s*pack|packing|pack\s*for/i.test(text)) {
    return `🎒 **Overnight Train Travel Essentials:**

• Valid government photo ID card (mandatory for all passengers on Indian Railways)
• Phone charger and high-capacity power bank
• Reusable water bottle and light snacks/fruits
• Hand sanitizer, wet wipes, and tissues
• Travel lock & chain for luggage under the lower berth
• Light blanket or shawl (especially for AC coaches)`
  }

  // 9. Safety & Emergency
  if (/safety|emergency|unsafe|danger|ambulance|police|112|139|sos/i.test(text)) {
    return '🚨 **Emergency Assistance in India:**\n\n• **National Emergency**: Dial **112**\n• **Railway Police Helpline**: Dial **139**\n• **TravelMate Safety Mode**: Tap the red emergency icon anytime to prepare an instant SMS or WhatsApp with your live GPS location.'
  }

  // 10. Greetings like ChatGPT / Gemini
  if (/^(?:hi|hii+|hello|helo|hey|heyy+|namaste|greetings|hola|yo|vanakkam|namaskaram)[.! ]*$/i.test(text)) {
    return "Hello! 👋 Great to meet you! How are you doing today?\n\nI'm **TravelMate AI**, your dedicated travel assistant. I can help you search trains, buses, and flights, check Tatkal timings, add passengers, track live PNR probabilities, and save offline boarding passes.\n\nWhere would you like to travel next? (e.g. *\"Train from Delhi to Patna tomorrow for 2 passengers\"*)"
  }

  // 11. Well-being inquiries
  if (/\b(?:how\s*are\s*you|howare\s*you|how\s*r\s*u|how\s*are\s*u|how\s*do\s*you\s*do|how\'?s\s*it\s*going|how\s*have\s*you\s*been|are\s*you\s*(?:fine|ok|good))\b/i.test(text)) {
    return "I'm doing wonderful, thank you for asking! 😊 I'm right here and excited to help you plan your journey across India, find confirmed seats when trains are waitlisted, or manage your passenger details. How are you doing today? Going somewhere special?"
  }

  // 12. Identity & Creator / What can you do
  if (/\b(?:what\s*can\s*you\s*do|how\s*can\s*you\s*help|features|who\s*(?:are\s*you|made\s*you|created\s*you)|what\s*is\s*your\s*name|are\s*you\s*(?:ai|a\s*bot|gemini|chatgpt))\b/i.test(text)) {
    return "I am **TravelMate AI**, an intelligent conversational travel copilot inspired by Google Gemini and ChatGPT, purpose-built for Indian transit. Here is what I can do for you:\n\n• 🚆 **Smart Route Discovery**: Find connected routes and waitlist alternatives for trains, buses, and flights\n• 👥 **Passenger Management**: Add and save passenger details in 1-click IRCTC copy format\n• ⏰ **Tatkal Desk**: Live countdowns and timings for 10:00 AM (AC) & 11:00 AM (Non-AC)\n• 🔍 **PNR Prediction**: Check confirmation chances for waitlisted tickets\n• 🎫 **Booking Guidance**: Exact steps to prepare official bookings\n• 🛡️ **Offline Passes & Safety**: Boarding passes and SOS GPS sharing without internet connection"
  }

  // 13. Appreciation & Gratitude
  if (/^(?:thank\s*you|thanks|thx|thank\s*u|appreciate\s*it|great|awesome|cool|nice|good)[.! ]*$/i.test(text)) {
    return "You're very welcome! 😊 Always happy to assist. If you need to search a route, check Tatkal opening times, or add passenger details, just ask anytime!"
  }

  // 14. Time-of-day greetings
  if (/\b(?:good\s*morning)\b/i.test(text)) {
    return "Good morning! ☀️ Wishing you a wonderful and safe day ahead. Are you traveling today or planning an upcoming journey? Let me know where you'd like to travel!"
  }
  if (/\b(?:good\s*evening)\b/i.test(text)) {
    return "Good evening! 🌆 Hope you had a productive day. Planning an evening trip or weekend getaway? Tell me your destination and I'll find the best routes for you."
  }
  if (/\b(?:good\s*night)\b/i.test(text)) {
    return "Good night! 🌙 Have a peaceful sleep, and safe travels if you're on an overnight train tonight! Reach out anytime you need travel assistance."
  }

  // 15. Fun & Jokes
  if (/\b(?:tell\s*me\s*a\s*joke|joke|make\s*me\s*laugh)\b/i.test(text)) {
    return "Why did the train conductor go to music school? Because he wanted to improve his train-ing on tracks! 🚂🎵\n\nNeed help looking up real train schedules or seat availability?"
  }

  // 16. Site Actions triggered
  if (quickAction.searchNow) {
    const origin = currentPlan.from || detectedRoute?.patch?.from || 'your origin'
    const destination = currentPlan.to || detectedRoute?.patch?.to || 'your destination'
    return `🔍 Searching live routes from **${origin}** to **${destination}** now! Check the results panel above for available direct trains, flights, buses, and multimodal combinations.`
  }

  if (quickAction.action === 'open_tatkal') {
    return "⏰ Opened the **Tatkal Live Countdown Desk**! Remember: AC classes (1A, 2A, 3A, CC) open at **10:00 AM IST**, and Non-AC classes (SL, 2S) open at **11:00 AM IST** one day prior to departure. Make sure your passenger details are saved below for 1-click fast fill!"
  }

  if (quickAction.action === 'open_pnr') {
    return "🔍 You can check your PNR status on TravelMate by tapping **Check PNR Confirmation** right under the search bar. Enter your 10-digit Indian Railways PNR to check real-time coach/berth allocation and historical confirmation probability!"
  }

  // Default friendly response
  return "I'm right here to assist you! 😊 You can ask me to:\n• Search any route (e.g. *\"Trains from Mumbai to Goa on Friday\"*)\n• Add passengers (e.g. *\"Add passenger Rahul age 30 male lower berth\"*)\n• Check Tatkal rules and timings (10 AM AC / 11 AM Non-AC)\n• Open the Tatkal desk or PNR tracker\n\nWhat would you like to do?"
}
