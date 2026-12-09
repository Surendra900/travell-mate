/**
 * Official Indian Railways / IRCTC Operational Rules, Charting Windows,
 * Refund Slabs, TDR Deadlines & Pre-Checkout Preference Advisors (2025-2026).
 */

export const IRCTC_QUOTAS = [
  { code: 'GN', label: 'General Quota (GN)', summary: 'Highest berth pool & RAC/GNWL liquidity across trunk stops.' },
  { code: 'SS', label: 'Lower Berth / Sr. Citizen (SS)', summary: 'Earmarks 6-7 SL, 4-5 3A/3E, 3-4 2A lower berths for >=60M / >=45F (<=2 pax on PNR).' },
  { code: 'LD', label: 'Ladies Quota (LD)', summary: 'Dedicated ladies berths/seats for solo or women+child groups under 12.' },
  { code: 'TQ', label: 'Tatkal Quota (TQ)', summary: 'Opens D-1 at 10 AM AC / 11 AM Non-AC. Aadhaar OTP mandatory; max 4 pax/PNR; 0% voluntary refund on CNF.' },
  { code: 'PT', label: 'Premium Tatkal (PT)', summary: 'Dynamic surge-priced Tatkal quota; max 4 pax/PNR; 0% voluntary refund on CNF.' }
]

const FLAT_CANCEL_FEES = {
  '1A': 240,
  EC: 240,
  EA: 240,
  '2A': 200,
  FC: 200,
  '3A': 180,
  '3E': 180,
  CC: 180,
  SL: 120,
  '2S': 60
}

function addDaysYmd(ymd, delta) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return String(ymd || '')
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(delta || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function parseHm(hhmm) {
  const m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null
  return hh * 60 + mm
}

function fmtHm(totalMin) {
  const mod = ((totalMin % 1440) + 1440) % 1440
  const hh = Math.floor(mod / 60)
  const mm = mod % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/**
 * Computes IRCTC 1st Charting (T-8h, or 9:00 PM previous evening for departures < 14:00),
 * Final Charting (T-30m), and CURR_AVBL booking window.
 */
export function calculateChartingSchedule({ travelDate = '', departTime = '18:00' } = {}) {
  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(String(travelDate || ''))
    ? String(travelDate)
    : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const depMin = parseHm(departTime)
  const effDepMin = depMin !== null ? depMin : 18 * 60

  let firstChartDate = dateIso
  let firstChartTime = '21:00'
  let chartRuleNote = ''

  if (effDepMin < 14 * 60) {
    firstChartDate = addDaysYmd(dateIso, -1)
    firstChartTime = '21:00'
    chartRuleNote = 'Departure before 14:00: 1st reservation chart is prepared at 21:00 (9:00 PM) the previous evening.'
  } else {
    firstChartDate = dateIso
    firstChartTime = fmtHm(effDepMin - 8 * 60)
    chartRuleNote = 'Departure at/after 14:00: 1st chart is prepared ~8 hours before departure (phased transition from legacy T-4h).'
  }

  let finalChartDate = dateIso
  let finalRawMin = effDepMin - 30
  if (finalRawMin < 0) {
    finalRawMin += 1440
    finalChartDate = addDaysYmd(dateIso, -1)
  }
  const finalChartTime = fmtHm(finalRawMin)

  return {
    travelDate: dateIso,
    departTime: fmtHm(effDepMin),
    firstChartDate,
    firstChartTime,
    finalChartDate,
    finalChartTime,
    currAvblWindow: `${firstChartTime} (${firstChartDate}) to ${finalChartTime} (${finalChartDate})`,
    chartRuleNote,
    onlineChartsUrl: 'https://www.irctc.co.in/online-charts/'
  }
}

/**
 * Calculates per-passenger Indian Railways cancellation deduction and estimated refund.
 */
export function calculateCancellationEstimate({
  classType = '3A',
  ticketStatus = 'CNF',
  quota = 'GN',
  farePaid = 0,
  hoursBeforeDeparture = 72,
  chartPrepared = false
} = {}) {
  const cls = String(classType || '3A').toUpperCase().trim()
  const status = String(ticketStatus || 'CNF').toUpperCase().trim()
  const q = String(quota || 'GN').toUpperCase().trim()
  const fare = Math.max(0, Number(farePaid) || 0)
  const hrs = Number(hoursBeforeDeparture)
  const flatFee = FLAT_CANCEL_FEES[cls] ?? 180

  if ((status.includes('WL') || status === 'WAITLISTED') && chartPrepared) {
    return {
      deduction: 0,
      refundAmount: fare,
      ruleSummary: 'Unconfirmed online WL post-final chart auto-cancels with full refund (₹0 clerkage); boarding is strictly prohibited.'
    }
  }

  if (status.includes('WL') || status.includes('RAC')) {
    if (hrs < 0.5) {
      return {
        deduction: fare,
        refundAmount: 0,
        ruleSummary: 'Manual RAC/WL cancellation is locked within 30 minutes of departure (TDR/auto-chart rules apply for unused WL).'
      }
    }
    const deduction = Math.min(fare, 60)
    return {
      deduction,
      refundAmount: Math.max(0, fare - deduction),
      ruleSummary: 'RAC / Waitlist cancelled >=30m before departure deducts ₹60 clerkage per passenger (+ GST where applicable).'
    }
  }

  if (q === 'TQ' || q === 'PT') {
    return {
      deduction: fare,
      refundAmount: 0,
      ruleSummary: 'Confirmed Tatkal / Premium Tatkal carries 0% voluntary refund (eligible only via TDR if train is >3h late or cancelled).'
    }
  }

  if (hrs > 48) {
    const deduction = Math.min(fare, flatFee)
    return {
      deduction,
      refundAmount: Math.max(0, fare - deduction),
      ruleSummary: `>48h before departure: Flat cancellation charge ₹${flatFee} for ${cls} per passenger.`
    }
  }
  if (hrs >= 12) {
    const pct = Math.round(fare * 0.25)
    const deduction = Math.min(fare, Math.max(flatFee, pct))
    return {
      deduction,
      refundAmount: Math.max(0, fare - deduction),
      ruleSummary: `12h–48h before departure: 25% of base fare deducted (minimum flat slab ₹${flatFee}).`
    }
  }
  if (hrs >= 4) {
    const pct = Math.round(fare * 0.5)
    const deduction = Math.min(fare, Math.max(flatFee, pct))
    return {
      deduction,
      refundAmount: Math.max(0, fare - deduction),
      ruleSummary: `4h–12h before departure: 50% of fare deducted (minimum flat slab ₹${flatFee}).`
    }
  }

  return {
    deduction: fare,
    refundAmount: 0,
    ruleSummary: '<4h before departure: Confirmed ticket cancellation yields ₹0 normal refund (TDR admissible only if train >3h late, cancelled, or AC failed).'
  }
}

/**
 * Checks whether online IRCTC Boarding Point Change (>=24h before train departure at origin) is still open.
 */
export function isBoardingPointChangeEligible({ travelDate = '', departTime = '12:00', nowMs = Date.now() } = {}) {
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(String(travelDate || ''))
  if (!dateOk) {
    return { eligible: true, hoursUntilDeparture: null, cutoffNote: 'Verify >=24h gap before departure to permit IRCTC online Boarding Point Change.' }
  }
  const hm = fmtHm(parseHm(departTime) ?? 12 * 60)
  const depMs = Date.parse(`${travelDate}T${hm}:00+05:30`)
  if (!Number.isFinite(depMs)) {
    return { eligible: true, hoursUntilDeparture: null, cutoffNote: 'Verify >=24h gap before departure for Boarding Point Change.' }
  }
  const hoursUntilDeparture = Math.round(((depMs - nowMs) / 3600000) * 10) / 10
  const eligible = hoursUntilDeparture >= 24
  return {
    eligible,
    hoursUntilDeparture,
    cutoffNote: eligible
      ? `Online Boarding Point Change window is OPEN (${hoursUntilDeparture}h left; IRCTC allows changes up to 24h before departure).`
      : `Boarding Point Change LOCKED (<24h left: ${Math.max(0, hoursUntilDeparture)}h to departure). Do not book upstream-extension tickets expecting an online boarding change.`
  }
}

export function getTdrFilingDeadlines() {
  return [
    { scenario: 'Train Cancelled', window: 'Automatic full refund', action: 'No manual TDR required; full fare refunds automatically.' },
    { scenario: 'Train Late >3 Hours (Not Travelled)', window: 'Before actual departure at boarding station', action: 'File TDR before the delayed train departs your boarding stop.' },
    { scenario: 'AC Failure in Coach', window: 'Within 20 hours of destination arrival', action: 'Obtain TTE certificate/EFT onboard and submit TDR online.' },
    { scenario: 'Travelled in Lower Class', window: 'Within 2 days of TTE certificate date', action: 'Submit TDR referencing TTE Guard Certificate / Excess Fare Ticket.' },
    { scenario: 'Partially Travelled / Other Disruptions', window: 'Within 72 hours of destination arrival', action: 'File TDR online with supporting original TTE certificate if required.' }
  ]
}

/**
 * Generates actionable IRCTC preference guidance right before redirecting a passenger to IRCTC checkout.
 */
export function getPreCheckoutPreferencesAdvice({
  urgency = 'Normal',
  travelDate = '',
  departTime = '18:00',
  quota = 'GN',
  passengers = 1,
  bookingStrategy = null,
  nowMs = Date.now()
} = {}) {
  const q = String(quota || 'GN').toUpperCase().trim()
  const pax = Math.max(1, Number(passengers) || 1)
  const urgNorm = String(urgency || 'Normal').toLowerCase()
  const isUrgent = urgNorm === 'emergency' || urgNorm === 'urgent' || urgNorm === 'tonight'
  const boardingCheck = isBoardingPointChangeEligible({ travelDate, departTime, nowMs })
  const urgentWindow = isUrgent || (boardingCheck.hoursUntilDeparture !== null && boardingCheck.hoursUntilDeparture < 48)

  const quotaWarnings = []
  if (q === 'SS' && pax > 2) {
    quotaWarnings.push('Senior Citizen / Lower Berth (SS) earmarking only applies when <= 2 eligible adults (Men >=60 / Women >=45) book on a single PNR.')
  }
  if (q === 'TQ' || q === 'PT') {
    if (pax > 4) quotaWarnings.push('IRCTC restricts Tatkal/Premium Tatkal bookings to maximum 4 passengers per PNR (vs 6 in General).')
    quotaWarnings.push('Tatkal bookings require Aadhaar OTP verification and agents are locked for first 30m (10:00-10:30 AC / 11:00-11:30 Non-AC).')
  }

  return {
    considerAutoUpgradation: {
      recommended: true,
      note: 'Always check "Consider for Auto Upgradation": free upgrade at charting; cancellation charges still stay at original booked class.'
    },
    bookOnlyIfConfirmed: {
      recommended: Boolean(urgentWindow || q === 'TQ' || q === 'PT'),
      note: (urgentWindow || q === 'TQ' || q === 'PT')
        ? 'Recommended YES: prevents getting trapped with an unconfirmed RAC/WL or non-refundable Tatkal waitlist close to travel.'
        : 'Optional: select YES if you cannot travel on RAC and want instant drop + auto-refund.'
    },
    avoidVikalp: {
      warn: bookingStrategy === 'UPSTREAM_BOARDING_SHIFT',
      note: bookingStrategy === 'UPSTREAM_BOARDING_SHIFT'
        ? 'Do NOT select Vikalp on upstream quota-hopper bookings — opting into Vikalp permanently blocks online Boarding Point Change on IRCTC.'
        : 'Safe to opt into Vikalp on standard waitlisted tickets (reallocates 30m-72h across cluster stations; disables Boarding Change once opted).'
    },
    boardingCutoffGuard: boardingCheck,
    quotaWarnings
  }
}
