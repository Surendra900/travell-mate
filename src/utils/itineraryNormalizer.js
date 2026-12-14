/**
 * Shared Itinerary Normalizer, Class Recalculator, Sorter & Multi-Criteria Filter Engine
 * Fixes legacy UI field mismatches (`trainName`/`vehicleName`, `durationMin`/`durationFormatted`,
 * `estimatedFare`/`fare`, `bookingUrl`/`bookingLink`) and computes dynamic totals cleanly.
 */
import {
  getAvailableTrainClasses,
  inferTrainOperator,
  pickDefaultClassForTrain,
  recalculateLegClassFare,
  FLIGHT_CABIN_MULTIPLIERS,
  TRAIN_CLASS_METADATA
} from '../../server/services/trainClassCatalog.js'

function fmtDuration(mins) {
  const n = Number(mins)
  if (!Number.isFinite(n) || n <= 0) return 'Schedule unavailable'
  const h = Math.floor(n / 60)
  const m = Math.round(n % 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function parseHmMinutes(timeStr) {
  if (!timeStr) return null
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

export function normalizeModeLabel(rawMode = '') {
  const m = String(rawMode || '').toLowerCase()
  if (m.includes('flight') || m.includes('air')) return 'Flight'
  if (m.includes('bus') || m.includes('road')) return 'Bus'
  return 'Train'
}

export function defaultBookingUrlForLeg(leg = {}, travelDate = '') {
  const mode = normalizeModeLabel(leg.mode || leg.type)
  const fromCode = encodeURIComponent(String(leg.fromCode || leg.fromStationCode || leg.from || '').trim())
  const toCode = encodeURIComponent(String(leg.toCode || leg.toStationCode || leg.to || '').trim())
  const d = encodeURIComponent(String(travelDate || leg.departureDate || '').trim())
  if (mode === 'Flight') {
    return `https://www.google.com/travel/flights?q=Flights+from+${fromCode}+to+${toCode}+on+${d}`
  }
  if (mode === 'Bus') {
    return `https://www.redbus.in/bus-tickets/${fromCode}-to-${toCode}`
  }
  return `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${fromCode}&toStationCode=${toCode}&date=${d}`
}

const CARRIER_NAMES = {
  '6E': 'IndiGo',
  'AI': 'Air India',
  'IX': 'Air India Express',
  'QP': 'Akasa Air',
  'SG': 'SpiceJet',
  'UK': 'Vistara',
  '9I': 'Alliance Air',
  'G8': 'Go First'
}

function addIsoDaysLocal(isoDate, deltaDays = 0) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export function normalizeLeg(rawLeg, legIndex = 1, { preferredTrainClass = '3A', travelDate = '', includeEstimatedFares = true } = {}) {
  if (!rawLeg) return null
  const mode = normalizeModeLabel(rawLeg.mode || rawLeg.type)
  const durationMin = Number(rawLeg.durationMin ?? rawLeg.durationMinutes ?? 0) || null
  const durationText =
    (typeof rawLeg.duration === 'string' && rawLeg.duration.trim() && rawLeg.duration.trim() !== ':')
      ? rawLeg.duration.trim()
      : (typeof rawLeg.durationFormatted === 'string' && rawLeg.durationFormatted.trim() && rawLeg.durationFormatted.trim() !== ':')
        ? rawLeg.durationFormatted.trim()
        : (durationMin ? fmtDuration(durationMin) : 'Check timetable')

  const number = String(
    rawLeg.trainNumber ||
    rawLeg.vehicleNumber ||
    rawLeg.flightNumber ||
    rawLeg.code ||
    rawLeg.serviceNumber ||
    ''
  ).trim()

  const rawName = String(
    rawLeg.trainName ||
    rawLeg.vehicleName ||
    rawLeg.serviceName ||
    rawLeg.service ||
    ''
  ).trim()

  const normRawName = rawName.replace(/\s+/g, '').toUpperCase()
  const normNumber = number.replace(/\s+/g, '').toUpperCase()
  const expandedAirlineName = (mode === 'Flight' && CARRIER_NAMES[String(rawLeg.operator || '').toUpperCase()])
    ? `${CARRIER_NAMES[String(rawLeg.operator).toUpperCase()]} ${number}`
    : rawName

  const cleanService = expandedAirlineName && !/^(train|flight|bus)\s+service$/i.test(expandedAirlineName)
    ? (number && !normRawName.includes(normNumber) && !expandedAirlineName.replace(/\s+/g, '').toUpperCase().includes(normNumber)
        ? `${expandedAirlineName} (${number})`
        : expandedAirlineName)
    : (number ? `${mode} ${number}` : `${mode} schedule`)

  const expandedOperator = mode === 'Flight'
    ? (CARRIER_NAMES[String(rawLeg.operator || '').toUpperCase()] || rawLeg.operator || rawLeg.provider || 'Airline')
    : (rawLeg.operator || (mode === 'Train' ? inferTrainOperator({ trainNumber: number, trainName: rawName }) : (rawLeg.provider || mode)))

  const from = String(rawLeg.from || rawLeg.fromName || rawLeg.fromStationCode || rawLeg.fromCode || 'Origin').trim()
  const to = String(rawLeg.to || rawLeg.toName || rawLeg.toStationCode || rawLeg.toCode || 'Destination').trim()
  const fromParen = String(rawLeg.from || rawLeg.fromName || '').match(/\(([A-Za-z0-9_-]{2,15})\)/)?.[1]
  const toParen = String(rawLeg.to || rawLeg.toName || '').match(/\(([A-Za-z0-9_-]{2,15})\)/)?.[1]
  const fromCode = String(rawLeg.fromCode || rawLeg.fromStationCode || fromParen || rawLeg.from || '').trim().toUpperCase()
  const toCode = String(rawLeg.toCode || rawLeg.toStationCode || toParen || rawLeg.to || '').trim().toUpperCase()

  const depart = rawLeg.depart === null ? null : (rawLeg.depart || rawLeg.departure || rawLeg.depTime || rawLeg.departureTime || null)
  const arrive = rawLeg.arrive === null ? null : (rawLeg.arrive || rawLeg.arrival || rawLeg.arrTime || rawLeg.arrivalTime || null)

  let availableClasses = Array.isArray(rawLeg.availableClasses) ? rawLeg.availableClasses : null
  let selectedClass = rawLeg.selectedClass || null

  const rawPriceOrLiveFare = Number(rawLeg.fare ?? rawLeg.price)
  const rawEstimatedFare = Number(rawLeg.estimatedFare)
  const isCachedAffiliate = rawLeg.fareSource === 'CACHED_AFFILIATE' ||
    rawLeg.source === 'CACHED_AFFILIATE' ||
    rawLeg.sourceBadge === 'CACHED_AFFILIATE' ||
    rawLeg.provenance === 'CACHED_AFFILIATE' ||
    rawLeg.provenance?.source === 'CACHED_AFFILIATE'
  const hasLiveSource = rawLeg.fareSource === 'LIVE_API' ||
    isCachedAffiliate ||
    rawLeg.source === 'API' ||
    rawLeg.provenance === 'LIVE_PROVIDER_DATA' ||
    rawLeg.provenance?.source === 'LIVE_PROVIDER_DATA' ||
    (Array.isArray(rawLeg.availabilitySummary) && rawLeg.availabilitySummary.some((a) => Number(a?.fare) > 0))
  let fare = (Number.isFinite(rawPriceOrLiveFare) && rawPriceOrLiveFare > 0 && (includeEstimatedFares || hasLiveSource || rawLeg.fareSource !== 'ESTIMATE'))
    ? rawPriceOrLiveFare
    : (includeEstimatedFares && Number.isFinite(rawEstimatedFare) && rawEstimatedFare > 0 ? rawEstimatedFare : null)
  let availabilityText = rawLeg.availabilityText || null
  let resolvedFareSource = rawLeg.fareSource || (isCachedAffiliate ? 'CACHED_AFFILIATE' : null)

  if (mode === 'Train') {
    if (!availableClasses || availableClasses.length === 0) {
      availableClasses = getAvailableTrainClasses({
        trainNumber: number,
        trainName: rawName,
        trainType: rawLeg.trainType || '',
        distKm: Number(rawLeg.distanceKm) || null,
        liveClasses: rawLeg.classes || [],
        availabilitySummary: rawLeg.availabilitySummary || [],
        baseFare: fare,
        includeEstimatedFares
      })
    } else if (!includeEstimatedFares) {
      availableClasses = availableClasses.map((c) => (
        c.fareSource === 'LIVE_API'
          ? c
          : { ...c, fare: null, fareSource: 'UNAVAILABLE', fareBasis: 'Not available from our sources' }
      ))
    }
    const supportedCodes = availableClasses.map((c) => c.code)
    selectedClass = selectedClass && supportedCodes.includes(selectedClass)
      ? selectedClass
      : pickDefaultClassForTrain(supportedCodes, preferredTrainClass)
    const matched = availableClasses.find((c) => c.code === selectedClass)
    if (matched) {
      fare = matched.fare ?? null
      resolvedFareSource = matched.fareSource || resolvedFareSource
      availabilityText = matched.availabilityText || matched.availabilityStatus || availabilityText
    } else if (!includeEstimatedFares && !hasLiveSource) {
      fare = null
    }
  } else if (mode === 'Flight') {
    if (!availableClasses || availableClasses.length === 0) {
      const base = fare || null
      const economySource = isCachedAffiliate
        ? 'CACHED_AFFILIATE'
        : (hasLiveSource ? 'LIVE_API' : (base && includeEstimatedFares ? 'ESTIMATE' : 'UNAVAILABLE'))
      availableClasses = Object.keys(FLIGHT_CABIN_MULTIPLIERS).map((cabin) => ({
        code: cabin,
        fullName: cabin,
        name: cabin,
        fare: cabin === 'Economy' ? base : null,
        fareSource: cabin === 'Economy' && base ? economySource : 'UNAVAILABLE',
        availabilityStatus: cabin === 'Economy' && base
          ? (isCachedAffiliate ? 'Cached affiliate quote' : 'Live quote available')
          : 'Live cabin fare not supplied — verify on airline portal',
        fareConditions: cabin === 'Economy' ? 'Standard cabin baggage rules apply' : 'Cabin upgrade quote unavailable from this provider'
      }))
    }
    selectedClass = selectedClass || 'Economy'
  } else if (mode === 'Bus') {
    if (!availableClasses || availableClasses.length === 0) {
      const busLabel = Array.isArray(rawLeg.cabins) && rawLeg.cabins[0] ? rawLeg.cabins[0] : 'STU Scheduled Bus'
      availableClasses = fare && hasLiveSource
        ? [{
            code: busLabel,
            fullName: busLabel,
            name: busLabel,
            fare,
            fareSource: resolvedFareSource || 'LIVE_API',
            availabilityStatus: 'Verify live seats on RTC / operator portal'
          }]
        : [{
            code: busLabel,
            fullName: busLabel,
            name: busLabel,
            fare: null,
            fareSource: 'UNAVAILABLE',
            availabilityStatus: 'Fare not supplied by GTFS timetable — check RTC portal'
          }]
    }
    selectedClass = selectedClass || availableClasses[0]?.code || 'STU Scheduled Bus'
  }

  const bookingLink = rawLeg.bookingLink || rawLeg.bookingUrl || rawLeg.deepLink || defaultBookingUrlForLeg(
    { mode, fromCode, toCode, departureDate: rawLeg.departureDate || travelDate },
    rawLeg.departureDate || travelDate
  )

  const depMinVal = parseHmMinutes(depart)
  const arrMinVal = parseHmMinutes(arrive)
  const durationBasedDayOffset = (durationMin !== null && durationMin > 0 && depMinVal !== null)
    ? Math.floor((depMinVal + durationMin) / 1440)
    : null
  const rawDayOff = rawLeg.dayOffset ?? rawLeg.arrRelativeDayOffset
  const inferredDayOffset = Number(
    (rawDayOff !== undefined && rawDayOff !== null && !(Number(rawDayOff) === 0 && durationBasedDayOffset >= 1))
      ? rawDayOff
      : (durationBasedDayOffset !== null ? durationBasedDayOffset : ((depMinVal !== null && arrMinVal !== null && arrMinVal < depMinVal) ? 1 : 0))
  )
  const effDepDate = rawLeg.departureDate ? String(rawLeg.departureDate).slice(0, 10) : (travelDate ? String(travelDate).slice(0, 10) : null)
  const effArrDate = rawLeg.arrivalDate && !(durationBasedDayOffset >= 1 && String(rawLeg.arrivalDate).slice(0, 10) === effDepDate)
    ? String(rawLeg.arrivalDate).slice(0, 10)
    : (effDepDate ? addIsoDaysLocal(effDepDate, inferredDayOffset) : null)

  const rawProv = typeof rawLeg.provenance === 'string'
    ? rawLeg.provenance
    : (rawLeg.provenance?.source || (rawLeg.source === 'GTFS_STATIC' ? 'TIMETABLE' : 'TIMETABLE'))
  const normalizedProv = String(rawProv || 'TIMETABLE').toUpperCase() === 'GTFS_STATIC' ? 'TIMETABLE' : rawProv
  const scheduleSource = rawLeg.scheduleSource || (String(rawProv || '').toUpperCase() === 'GTFS_STATIC' || rawLeg.source === 'GTFS_STATIC' ? 'GTFS_STATIC' : null)
  const recordedFareProvider = rawLeg.fareProvider || rawLeg.provenance?.provider || rawLeg.provider || null

  return {
    ...rawLeg,
    legIndex,
    mode,
    type: mode.toLowerCase(),
    from,
    to,
    fromCode,
    toCode,
    fromName: rawLeg.fromName || from,
    toName: rawLeg.toName || to,
    depart,
    arrive,
    departureDate: effDepDate,
    arrivalDate: effArrDate,
    dayOffset: inferredDayOffset,
    durationMin,
    durationMinutes: durationMin,
    duration: durationText,
    durationFormatted: durationText,
    distanceKm: Number(rawLeg.distanceKm) || null,
    trainNumber: mode === 'Train' ? number : (rawLeg.trainNumber || ''),
    trainName: mode === 'Train' ? rawName : (rawLeg.trainName || ''),
    vehicleNumber: number,
    vehicleName: rawName || cleanService,
    service: cleanService,
    serviceName: cleanService,
    operator: expandedOperator,
    stops: rawLeg.stops || null,
    intermediateStations: rawLeg.intermediateStations || null,
    platformNote: rawLeg.platformNote || null,
    fare,
    estimatedFare: fare,
    baseEconomyFare: mode === 'Flight' ? (Number(rawLeg.baseEconomyFare) || fare || null) : null,
    baseBusFare: mode === 'Bus' ? (Number(rawLeg.baseBusFare) || fare || null) : null,
    fareProvider: recordedFareProvider,
    fareSource: resolvedFareSource || (fare === null ? 'UNAVAILABLE' : (isCachedAffiliate ? 'CACHED_AFFILIATE' : (hasLiveSource ? 'LIVE_API' : 'ESTIMATE'))),
    availabilityText,
    selectedClass,
    selectedClassName: TRAIN_CLASS_METADATA[selectedClass]?.fullName || selectedClass,
    availableClasses,
    scheduleSource,
    provenance: normalizedProv,
    provenanceNote: rawLeg.provenanceNote || rawLeg.verification || rawLeg.scheduleNote || '',
    bookingLink,
    bookingUrl: bookingLink
  }
}

export function summarizeItineraryTotals(legs = [], { passengers = 1, transfer = null } = {}) {
  const pax = Math.max(1, Number(passengers) || 1)
  const validLegs = legs.filter(Boolean)
  const missingFareLegs = []
  let knownPerPax = 0

  validLegs.forEach((leg, idx) => {
    const f = Number(leg.fare ?? leg.estimatedFare)
    if (Number.isFinite(f) && f > 0) {
      knownPerPax += f
    } else {
      missingFareLegs.push(`Leg ${idx + 1} (${leg.mode})`)
    }
  })

  const hasMissingLegFare = missingFareLegs.length > 0
  const knownFareTotal = knownPerPax * pax
  const totalFare = hasMissingLegFare ? null : knownFareTotal
  const groundCostPerPax = Number(transfer?.groundTransferFareEst || 0)

  const allBus = validLegs.length > 0 && validLegs.every((l) => l.mode === 'Bus')
  const allFlight = validLegs.length > 0 && validLegs.every((l) => l.mode === 'Flight')
  const allRail = validLegs.length > 0 && validLegs.every((l) => l.mode === 'Train')
  const unknownFareLabel = allBus
    ? 'Verify fare on RTC portal'
    : allFlight
      ? 'Verify live fare on airline portal'
      : allRail
        ? 'Verify live fare on IRCTC'
        : 'Verify live fare on official portals'

  const fareFormatted = knownFareTotal > 0
    ? (hasMissingLegFare
        ? `₹${Math.round(knownFareTotal).toLocaleString('en-IN')} + ${missingFareLegs.map((l) => l.replace(/Leg \d+ /, '')).join(' & ')}`
        : `₹${Math.round(knownFareTotal).toLocaleString('en-IN')}`)
    : unknownFareLabel

  return {
    passengers: pax,
    perPassengerKnownFare: knownPerPax > 0 ? knownPerPax : null,
    knownFareTotal: knownFareTotal > 0 ? knownFareTotal : null,
    totalFare,
    hasMissingLegFare,
    missingFareLegs,
    groundTransferFareEst: groundCostPerPax > 0 ? groundCostPerPax * pax : 0,
    fareFormatted
  }
}

export function normalizeRecoveryItinerary(raw, { passengers = 1, preferredTrainClass = '3A', travelDate = '', includeEstimatedFares = true } = {}) {
  if (!raw) return null
  const rawLegs = Array.isArray(raw.legs) && raw.legs.length > 0
    ? raw.legs
    : [raw.leg1, raw.leg2].filter(Boolean)

  const legs = []
  for (let i = 0; i < rawLegs.length; i++) {
    const rawLeg = rawLegs[i]
    let legDate = travelDate
    if (i > 0 && legs[i - 1]?.arrivalDate) {
      const prev = legs[i - 1]
      const prevArrDate = prev.arrivalDate
      if (rawLeg?.departureDate && String(rawLeg.departureDate).slice(0, 10) >= prevArrDate) {
        legDate = String(rawLeg.departureDate).slice(0, 10)
      } else {
        const prevArrMin = parseHmMinutes(prev.arrive)
        const curDepMin = parseHmMinutes(rawLeg?.depart || rawLeg?.departure || rawLeg?.depTime || rawLeg?.departureTime)
        const wrapDay = (prevArrMin !== null && curDepMin !== null && curDepMin < prevArrMin) ? 1 : 0
        legDate = addIsoDaysLocal(prevArrDate, wrapDay) || prevArrDate
      }
    } else if (rawLeg?.departureDate) {
      legDate = String(rawLeg.departureDate).slice(0, 10)
    }
    legs.push(normalizeLeg(rawLeg, i + 1, { preferredTrainClass, travelDate: legDate, includeEstimatedFares }))
  }
  const modes = legs.map((l) => l.mode.toLowerCase())
  const combinationPair = raw.combinationPair || (modes.length === 1 ? `${modes[0]}+only` : modes.join('+'))
  const combinationLabel = raw.combinationLabel || (legs.length === 1 ? `${legs[0].mode} (Direct)` : legs.map((l) => l.mode).join(' + '))

  const transferCount = Math.max(0, legs.length - 1)
  const legDurationSum = legs.reduce((acc, l) => acc + (Number(l.durationMin) || 0), 0)
  const transfersList = Array.isArray(raw.transfers) && raw.transfers.length > 0 ? raw.transfers : null
  const waitMin = transfersList
    ? transfersList.reduce((acc, t) => acc + (Number(t?.waitingMinutes ?? t?.slackMinutes) || 0), 0)
    : Number(raw.transfer?.waitingMinutes ?? raw.slackMinutes ?? 0)
  const totalDurationMin = Number(raw.totalDurationMin) || (legDurationSum + waitMin) || null

  const pricing = summarizeItineraryTotals(legs, { passengers, transfer: raw.transfer })
  const primaryTransfer = transferCount > 0
    ? {
        location: raw.transfer?.location || raw.hubCity || raw.hubName || legs[0]?.to || '',
        waitingMinutes: raw.transfer?.waitingMinutes ?? raw.slackMinutes ?? null,
        mctMinutes: raw.transfer?.mctMinutes ?? raw.transfer?.mct ?? 60,
        feasible: raw.transfer?.feasible !== false,
        riskLevel: raw.transfer?.riskLevel || raw.riskLevel || 'MEDIUM',
        groundTransferKm: raw.transfer?.groundTransferKm ?? 0,
        groundTransferMin: raw.transfer?.groundTransferMin ?? 0,
        sameTerminal: Boolean(
          raw.transfer?.sameTerminal !== undefined
            ? raw.transfer.sameTerminal
            : (legs[0]?.toCode && legs[1]?.fromCode && legs[0].toCode === legs[1].fromCode && raw.transfer?.groundTransferKm !== undefined && Number(raw.transfer.groundTransferKm) < 1.5)
        ),
        explanation: raw.transfer?.explanation || raw.transferBuffer || 'Separate-ticket hub transfer validated against MCT.',
        ...raw.transfer
      }
    : null

  return {
    ...raw,
    id: raw.id || `route-${combinationPair}-${legs.map((l) => l.vehicleNumber || l.fromCode).join('-')}`,
    combinationPair,
    combinationLabel,
    modes,
    transferCount,
    isDirect: transferCount === 0,
    isUnbundled: transferCount > 0,
    legs,
    leg1: legs[0] || null,
    leg2: legs[1] || null,
    leg3: legs[2] || null,
    hubCity: raw.hubCity || raw.hubName || legs[0]?.to || '',
    hubCode: raw.hubCode || legs[0]?.toCode || '',
    transfer: primaryTransfer,
    transfers: transfersList || (primaryTransfer ? [primaryTransfer] : []),
    totalDurationMin,
    totalDuration: raw.totalDuration || raw.totalDurationFormatted || fmtDuration(totalDurationMin),
    ...pricing,
    hasUnverifiedHalt: Boolean(raw.hasUnverifiedHalt || legs.some((l) => l.haltVerificationStatus === 'UNVERIFIED_HALT')),
    haltWarning: raw.haltWarning || legs.find((l) => l.haltWarning)?.haltWarning || null,
    worstProvenance: raw.worstProvenance || raw.provenance || legs[0]?.provenance || 'TIMETABLE'
  }
}

export function recalculateItineraryForSelections(itinerary, legSelections = {}, { passengers = 1 } = {}) {
  if (!itinerary) return itinerary
  const legs = (itinerary.legs || [itinerary.leg1, itinerary.leg2].filter(Boolean)).map((leg, idx) => {
    const sel = legSelections[idx] ?? legSelections[String(idx)]
    return sel ? recalculateLegClassFare(leg, sel, passengers) : leg
  })
  const pricing = summarizeItineraryTotals(legs, { passengers, transfer: itinerary.transfer })
  return {
    ...itinerary,
    legs,
    leg1: legs[0] || null,
    leg2: legs[1] || null,
    leg3: legs[2] || null,
    ...pricing
  }
}

export function computeComfortScore(itinerary = {}) {
  const legs = itinerary.legs || [itinerary.leg1, itinerary.leg2].filter(Boolean)
  let score = itinerary.transferCount === 0 ? 25 : 0
  for (const leg of legs) {
    if (leg.mode === 'Flight') score += 35
    else if (leg.mode === 'Train') {
      const rank = TRAIN_CLASS_METADATA[leg.selectedClass]?.comfortRank || 4
      score += rank * 4
    } else if (leg.mode === 'Bus') {
      const sel = String(leg.selectedClass || '').toLowerCase()
      score += sel.includes('volvo') || sel.includes('ac sleeper') ? 22 : sel.includes('ac') ? 16 : 8
    }
  }
  const risk = String(itinerary.transfer?.riskLevel || '').toUpperCase()
  if (risk === 'LOW') score += 12
  else if (risk === 'HIGH') score -= 18
  return score
}

export function sortItineraries(list = [], sortBy = 'best', { preferredMode = '', preferredPair = '' } = {}) {
  const items = [...list]
  const key = String(sortBy || 'best').toLowerCase()

  return items.sort((a, b) => {
    if (key === 'cheapest') {
      const fa = a.totalFare ?? Number.MAX_SAFE_INTEGER
      const fb = b.totalFare ?? Number.MAX_SAFE_INTEGER
      const aComplete = a.hasMissingLegFare ? 1 : 0
      const bComplete = b.hasMissingLegFare ? 1 : 0
      return aComplete - bComplete || fa - fb || (a.totalDurationMin || 99999) - (b.totalDurationMin || 99999)
    }
    if (key === 'fastest') {
      return (a.totalDurationMin || Number.MAX_SAFE_INTEGER) - (b.totalDurationMin || Number.MAX_SAFE_INTEGER) ||
        (a.totalFare ?? Number.MAX_SAFE_INTEGER) - (b.totalFare ?? Number.MAX_SAFE_INTEGER)
    }
    if (key === 'fewest_transfers' || key === 'transfers') {
      return (a.transferCount ?? 1) - (b.transferCount ?? 1) ||
        (a.totalDurationMin || Number.MAX_SAFE_INTEGER) - (b.totalDurationMin || Number.MAX_SAFE_INTEGER)
    }
    if (key === 'most_comfortable' || key === 'comfortable') {
      return computeComfortScore(b) - computeComfortScore(a) ||
        (a.totalDurationMin || Number.MAX_SAFE_INTEGER) - (b.totalDurationMin || Number.MAX_SAFE_INTEGER)
    }
    if (key === 'preferred_mode' && (preferredPair || preferredMode)) {
      const pLower = String(preferredPair || preferredMode).toLowerCase()
      const aMatch = (a.combinationPair || '').includes(pLower) ? 0 : 1
      const bMatch = (b.combinationPair || '').includes(pLower) ? 0 : 1
      if (aMatch !== bMatch) return aMatch - bMatch
    }

    // Default: Best Overall (balanced cost + time + reliability + transfer penalty)
    const scoreOf = (x) => {
      const dur = Number(x.totalDurationMin) || 1200
      const fare = Number(x.knownFareTotal || x.totalFare) || 2500
      const xferPenalty = (x.transferCount ?? 1) * 90
      const riskPenalty = x.transfer?.riskLevel === 'HIGH' ? 180 : (x.transfer?.riskLevel === 'MEDIUM' ? 40 : 0)
      const missingPenalty = x.hasMissingLegFare ? 60 : 0
      return dur * 0.65 + fare * 0.08 + xferPenalty + riskPenalty + missingPenalty
    }
    return scoreOf(a) - scoreOf(b)
  })
}

export function filterItineraries(list = [], filters = {}) {
  const {
    combinationPair = 'all',
    trainClass = 'all',
    flightCabin = 'all',
    busType = 'all',
    maxBudget = null,
    departureWindow = 'all',
    maxDurationMin = null,
    maxTransfers = null
  } = filters

  return list.filter((it) => {
    const legs = it.legs || [it.leg1, it.leg2].filter(Boolean)
    if (!legs.length) return false

    if (combinationPair && combinationPair !== 'all') {
      if (combinationPair === 'direct') {
        if ((it.transferCount ?? (legs.length - 1)) !== 0) return false
      } else if (String(it.combinationPair || '').toLowerCase() !== String(combinationPair).toLowerCase()) {
        return false
      }
    }

    if (maxTransfers !== null && maxTransfers !== '' && Number.isFinite(Number(maxTransfers))) {
      const xfer = it.transferCount ?? Math.max(0, legs.length - 1)
      if (xfer > Number(maxTransfers)) return false
    }

    if (maxDurationMin && Number(maxDurationMin) > 0) {
      if ((it.totalDurationMin || 0) > Number(maxDurationMin)) return false
    }

    if (maxBudget && Number(maxBudget) > 0) {
      const fare = it.knownFareTotal ?? it.totalFare
      if (fare !== null && fare > Number(maxBudget)) return false
    }

    if (trainClass && trainClass !== 'all') {
      const trainLegs = legs.filter((l) => l.mode === 'Train')
      if (trainLegs.length > 0) {
        const supports = trainLegs.every((l) => {
          const codes = (l.availableClasses || []).map((c) => c.code)
          return codes.includes(trainClass) || l.selectedClass === trainClass
        })
        if (!supports) return false
      }
    }

    if (flightCabin && flightCabin !== 'all') {
      const flLegs = legs.filter((l) => l.mode === 'Flight')
      if (flLegs.length === 0) return false
      const supports = flLegs.some((l) =>
        l.selectedClass === flightCabin ||
        (l.availableClasses || []).some((c) => c.code === flightCabin)
      )
      if (!supports) return false
    }

    if (busType && busType !== 'all') {
      const bLegs = legs.filter((l) => l.mode === 'Bus')
      if (bLegs.length === 0) return false
      const supports = bLegs.some((l) =>
        String(l.selectedClass || '').toLowerCase().includes(busType.toLowerCase()) ||
        (l.availableClasses || []).some((c) => String(c.code || '').toLowerCase().includes(busType.toLowerCase()))
      )
      if (!supports) return false
    }

    if (departureWindow && departureWindow !== 'all') {
      const depMin = parseHmMinutes(legs[0]?.depart)
      if (depMin === null) return false
      if (departureWindow === 'morning' && (depMin < 300 || depMin >= 720)) return false
      if (departureWindow === 'afternoon' && (depMin < 720 || depMin >= 1020)) return false
      if (departureWindow === 'evening' && (depMin < 1020 || depMin >= 1320)) return false
      if (departureWindow === 'night' && (depMin >= 300 && depMin < 1320)) return false
    }

    return true
  })
}
