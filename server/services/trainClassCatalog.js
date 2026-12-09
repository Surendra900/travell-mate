/**
 * Indian Railways Coach Class Catalog, Authentic Availability Inference & Dynamic Fare Estimator
 * Supports all 8 Indian Railways classes (SL, 3A, 3E, 2A, 1A, CC, EC, 2S),
 * excludes coaches not offered on restricted train types (e.g. Vande Bharat/Shatabdi/Rajdhani),
 * and integrates Flight cabins & Bus coach categories cleanly.
 */
import { estimateRailFareInr } from './corridorGeometry.js'

export const TRAIN_CLASS_METADATA = {
  GN: {
    code: 'GN',
    fullName: 'General / Unreserved',
    ac: false,
    comfortRank: 0,
    fareConditions: 'Unreserved second-class compartment; UTS / station counter ticket'
  },
  SL: {
    code: 'SL',
    fullName: 'Sleeper Class',
    ac: false,
    comfortRank: 2,
    fareConditions: 'Non-AC reserved sleeper; standard IRCTC cancellation & Tatkal charges apply'
  },
  '3E': {
    code: '3E',
    fullName: 'AC 3 Economy',
    ac: true,
    comfortRank: 3,
    fareConditions: 'AC 3-tier economy LHB coach; personal AC vents & reading lamps'
  },
  '3A': {
    code: '3A',
    fullName: 'AC 3 Tier',
    ac: true,
    comfortRank: 4,
    fareConditions: 'AC 3-tier reserved coach; includes bedroll on mail/express trains'
  },
  '2A': {
    code: '2A',
    fullName: 'AC 2 Tier',
    ac: true,
    comfortRank: 6,
    fareConditions: 'Spacious AC 2-tier cubicles with curtains; includes bedroll'
  },
  '1A': {
    code: '1A',
    fullName: 'AC First Class',
    ac: true,
    comfortRank: 8,
    fareConditions: 'Lockable coupe/cabin AC First Class; berth allocated at charting'
  },
  CC: {
    code: 'CC',
    fullName: 'AC Chair Car',
    ac: true,
    comfortRank: 5,
    fareConditions: 'Day-journey reclining AC chair car (Shatabdi / Vande Bharat / Intercity)'
  },
  EC: {
    code: 'EC',
    fullName: 'Executive Chair Car',
    ac: true,
    comfortRank: 7,
    fareConditions: 'Premium wide-recline 2+2 AC executive seating with priority catering option'
  },
  '2S': {
    code: '2S',
    fullName: 'Second Sitting',
    ac: false,
    comfortRank: 1,
    fareConditions: 'Reserved non-AC bench seating for daytime & intercity travel'
  }
}

export const TRAIN_CLASS_ORDER = ['GN', '2S', 'SL', '3E', '3A', 'CC', '2A', 'EC', '1A']

export const FLIGHT_CABIN_MULTIPLIERS = {
  Economy: 1.0,
  'Premium Economy': 1.45,
  Business: 2.6,
  'First Class': 4.1
}

export const BUS_TYPE_MULTIPLIERS = {
  Ordinary: 0.72,
  'Non-AC Seater': 0.9,
  'AC Seater': 1.15,
  'Non-AC Sleeper': 1.25,
  'AC Sleeper': 1.55,
  'Volvo / Multi-Axle AC': 1.75
}

export function normalizeTrainClassCode(input = '') {
  const raw = String(input || '').trim().toUpperCase()
  if (!raw) return '3A'
  if (TRAIN_CLASS_METADATA[raw]) return raw
  const paren = raw.match(/\(([123][AE]|SL|CC|EC|2S|GN|UR)\)/)?.[1]
  if (paren) return paren === 'UR' ? 'GN' : (TRAIN_CLASS_METADATA[paren] ? paren : '3A')
  if (/GENERAL|UNRESERVED|\bGN\b|\bUR\b/.test(raw)) return 'GN'
  if (/EXECUTIVE|\bEC\b/.test(raw)) return 'EC'
  if (/FIRST\s*CLASS|AC\s*FIRST|\b1A\b/.test(raw)) return '1A'
  if (/AC\s*2|\b2A\b/.test(raw)) return '2A'
  if (/3\s*ECONOMY|\b3E\b/.test(raw)) return '3E'
  if (/AC\s*3|\b3A\b/.test(raw)) return '3A'
  if (/CHAIR\s*CAR|\bCC\b/.test(raw)) return 'CC'
  if (/SECOND\s*SITTING|\b2S\b/.test(raw)) return '2S'
  if (/SLEEPER|\bSL\b/.test(raw)) return 'SL'
  return '3A'
}

const IR_FARE_BAND_PER_KM = {
  GN: { minPerKm: 0.2, maxPerKm: 0.9, minBase: 10 },
  '2S': { minPerKm: 0.25, maxPerKm: 1.2, minBase: 15 },
  SL: { minPerKm: 0.4, maxPerKm: 1.6, minBase: 50 },
  '3E': { minPerKm: 0.9, maxPerKm: 2.8, minBase: 150 },
  '3A': { minPerKm: 1.0, maxPerKm: 3.2, minBase: 200 },
  CC: { minPerKm: 0.85, maxPerKm: 3.4, minBase: 120 },
  '2A': { minPerKm: 1.4, maxPerKm: 4.5, minBase: 300 },
  EC: { minPerKm: 1.8, maxPerKm: 6.5, minBase: 250 },
  '1A': { minPerKm: 2.4, maxPerKm: 7.5, minBase: 500 }
}

export function validateIndianRailFareBand(classCode = '3A', distKm = null, fare = null) {
  const numFare = Number(fare)
  if (!Number.isFinite(numFare) || numFare <= 0) return { inRange: true, reason: 'no_fare' }
  const dist = Number(distKm)
  if (!Number.isFinite(dist) || dist <= 0) {
    const plausible = numFare >= 10 && numFare <= 25000
    return { inRange: plausible, expectedMin: 10, expectedMax: 25000, warning: plausible ? null : `Fare ₹${numFare} outside plausible rail range` }
  }
  const band = IR_FARE_BAND_PER_KM[classCode] || IR_FARE_BAND_PER_KM['3A']
  const expectedMin = Math.max(band.minBase, Math.round(dist * band.minPerKm * 0.65))
  const expectedMax = Math.max(band.minBase * 4, Math.round(dist * band.maxPerKm * 1.45) + 400)
  const inRange = numFare >= expectedMin && numFare <= expectedMax
  return {
    inRange,
    expectedMin,
    expectedMax,
    warning: inRange ? null : `Live ${classCode} fare ₹${numFare} for ${dist}km outside IR band [₹${expectedMin}-₹${expectedMax}]`
  }
}

export function inferTrainOperator({ trainNumber = '', trainName = '' } = {}) {
  const txt = `${trainNumber} ${trainName}`.toUpperCase()
  if (/TEJAS EXPRESS|82501|82502|82901|82902/.test(txt)) return 'IRCTC Corporate / Indian Railways'
  if (/VANDE BHARAT|\bVB\b/.test(txt)) return 'Indian Railways (Vande Bharat)'
  if (/RAJDHANI/.test(txt)) return 'Indian Railways (Rajdhani)'
  if (/SHATABDI/.test(txt)) return 'Indian Railways (Shatabdi)'
  if (/DURONTO/.test(txt)) return 'Indian Railways (Duronto)'
  return 'Indian Railways'
}

export function inferSupportedClassCodes({ trainNumber = '', trainName = '', trainType = '', liveClasses = [] } = {}) {
  if (Array.isArray(liveClasses) && liveClasses.length > 0) {
    const cleaned = [...new Set(
      liveClasses
        .map((c) => {
          const code = typeof c === 'string' ? c : (c?.code || c?.classType || '')
          const upper = String(code).trim().toUpperCase()
          return TRAIN_CLASS_METADATA[upper] ? upper : normalizeTrainClassCode(upper)
        })
        .filter((c) => Boolean(TRAIN_CLASS_METADATA[c]))
    )]
    if (cleaned.length > 0) return cleaned
  }

  const descriptor = `${trainType} ${trainName} ${trainNumber}`.toUpperCase()

  if (/\b(VB|VANDE\s*BHARAT)\b/.test(descriptor)) return ['CC', 'EC']
  if (/\b(JSHTB|JAN\s*SHATABDI)\b/.test(descriptor)) return ['2S', 'CC']
  if (/\b(SHTB|SHATABDI|GATIMAAN)\b/.test(descriptor)) return ['CC', 'EC']
  if (/\bTEJAS\b/.test(descriptor)) return ['CC', 'EC']
  if (/\b(INTERCITY|DBL\s*DCKR|DOUBLE\s*DECKER)\b/.test(descriptor)) return ['2S', 'CC']
  if (/\b(RAJ|RAJDHANI)\b/.test(descriptor)) return ['3A', '2A', '1A']
  if (/\b(GR|GARIB\s*RATH)\b/.test(descriptor)) return ['3A', '3E', 'CC']
  if (/\b(HUMSAFAR)\b/.test(descriptor)) return ['3A', '3E', 'SL']
  if (/\b(DUR|DURONTO)\b/.test(descriptor)) return ['SL', '3A', '2A', '1A']
  if (/\b(PASS|PASSENGER|MEMU|DEMU|EMU|LOCAL|SUBURBAN)\b/.test(descriptor)) return ['2S', 'SL']
  if (trainType === 'SF' || /\b(SF|SUPERFAST|MAIL)\b/.test(descriptor) || /^(12|22)\d{3}$/.test(String(trainNumber))) {
    return ['SL', '3E', '3A', '2A', '1A']
  }
  return ['2S', 'SL', '3E', '3A', '2A']
}

export function pickDefaultClassForTrain(supportedCodes = [], preferredCode = '3A') {
  const norm = normalizeTrainClassCode(preferredCode)
  if (supportedCodes.includes(norm)) return norm
  for (const fallback of ['3A', 'CC', 'SL', '3E', '2A', '2S', 'EC', '1A']) {
    if (supportedCodes.includes(fallback)) return fallback
  }
  return supportedCodes[0] || '3A'
}

export function getAvailableTrainClasses({
  trainNumber = '',
  trainName = '',
  trainType = 'EXP',
  distKm = 250,
  liveClasses = [],
  availabilitySummary = [],
  baseFare = null,
  includeEstimatedFares = true
} = {}) {
  const supportedCodes = inferSupportedClassCodes({ trainNumber, trainName, trainType, liveClasses })
  const liveMap = new Map()
  if (Array.isArray(availabilitySummary)) {
    for (const row of availabilitySummary) {
      const rawCode = row?.class_code || row?.classCode || row?.classType || row?.code || ''
      if (!String(rawCode).trim()) continue
      const code = normalizeTrainClassCode(rawCode)
      if (code) liveMap.set(code, row)
    }
  }

  const effDist = Number(distKm) > 0
    ? Number(distKm)
    : (Number(baseFare) > 0 ? Math.max(80, Math.round(Number(baseFare) / 1.62)) : 250)
  const base3ASlab = estimateRailFareInr(effDist, trainType || trainName, '3A')
  const baseScale = (Number(baseFare) > 0 && base3ASlab > 0) ? (Number(baseFare) / base3ASlab) : 1

  return supportedCodes.map((code) => {
    const meta = TRAIN_CLASS_METADATA[code]
    const liveRow = liveMap.get(code)
    const liveFare = Number(liveRow?.fare || liveRow?.price || 0)
    const slabFare = includeEstimatedFares
      ? Math.max(50, Math.round(estimateRailFareInr(effDist, trainType || trainName, code) * baseScale))
      : null
    const fare = liveFare > 0 ? liveFare : (includeEstimatedFares ? slabFare : null)
    const fareSource = liveFare > 0 ? 'LIVE_API' : (includeEstimatedFares ? 'ESTIMATE' : 'UNAVAILABLE')
    const availText = liveRow?.text || liveRow?.availability || liveRow?.status || (includeEstimatedFares ? 'Verify live seats on IRCTC' : 'Not available from our sources')
    const availStatus = liveRow?.status || liveRow?.availability || (includeEstimatedFares ? 'Verify live seats on IRCTC' : 'UNAVAILABLE')
    const fareValidation = liveFare > 0 ? validateIndianRailFareBand(code, distKm, liveFare) : null

    return {
      code,
      fullName: meta.fullName,
      name: meta.fullName,
      ac: meta.ac,
      comfortRank: meta.comfortRank,
      fare,
      fareSource,
      fareBasis: fareSource === 'LIVE_API'
        ? 'Live provider fare'
        : (includeEstimatedFares ? `Estimated distance slab (~${Math.max(50, Math.round(effDist))} km)` : 'Not available from our sources'),
      availabilityStatus: availStatus,
      availabilityText: availText,
      confidence: liveRow?.confidence ?? null,
      lastUpdatedAt: liveRow?.lastUpdatedAt || liveRow?.last_updated_at || null,
      fareValidation,
      fareConditions: meta.fareConditions
    }
  })
}

export function recalculateLegClassFare(leg, selectedClassOrCabin, passengers = 1) {
  if (!leg) return leg
  const pax = Math.max(1, Number(passengers) || 1)
  const mode = String(leg.mode || 'Train')

  if (mode === 'Train') {
    const targetCode = normalizeTrainClassCode(selectedClassOrCabin)
    const available = Array.isArray(leg.availableClasses) ? leg.availableClasses : []
    const matched = available.find((c) => c.code === targetCode)
    if (!matched) {
      return {
        ...leg,
        selectedClass: leg.selectedClass || available[0]?.code || '3A',
        classUnavailableMessage: `${targetCode} (${TRAIN_CLASS_METADATA[targetCode]?.fullName || targetCode}) is not offered on this train.`
      }
    }
    const numericFare = (matched.fare !== null && matched.fare !== undefined && Number.isFinite(Number(matched.fare)) && Number(matched.fare) > 0)
      ? Number(matched.fare)
      : null
    return {
      ...leg,
      selectedClass: matched.code,
      selectedClassName: matched.fullName,
      classUnavailableMessage: null,
      fare: numericFare,
      estimatedFare: numericFare,
      fareForAllPassengers: numericFare !== null ? numericFare * pax : null,
      fareSource: numericFare !== null ? (matched.fareSource || leg.fareSource || 'UNAVAILABLE') : 'UNAVAILABLE',
      fareBasis: matched.fareBasis,
      availabilityNote: matched.availabilityStatus
    }
  }

  if (mode === 'Flight') {
    const cabin = String(selectedClassOrCabin || leg.selectedClass || 'Economy')
    const available = Array.isArray(leg.availableClasses) ? leg.availableClasses : []
    const matched = available.find((c) => c.code === cabin)
    const isEconomy = cabin.toLowerCase() === 'economy'
    const baseEconomyFare = Number(leg.baseEconomyFare || (isEconomy ? (leg.fare || leg.estimatedFare) : 0) || 0)
    const liveMatchedFare = (matched && matched.fareSource !== 'ESTIMATE' && Number(matched.fare) > 0)
      ? Number(matched.fare)
      : (isEconomy && baseEconomyFare > 0 ? baseEconomyFare : null)
    const fareSource = liveMatchedFare !== null
      ? (matched?.fareSource || (leg.fareSource && leg.fareSource !== 'ESTIMATE' ? leg.fareSource : (leg.provenance === 'LIVE_PROVIDER_DATA' ? 'LIVE_API' : 'CACHED_AFFILIATE')))
      : 'UNAVAILABLE'
    return {
      ...leg,
      selectedClass: cabin,
      selectedClassName: cabin,
      baseEconomyFare: baseEconomyFare || null,
      fare: liveMatchedFare,
      estimatedFare: liveMatchedFare,
      fareForAllPassengers: liveMatchedFare !== null ? liveMatchedFare * pax : null,
      fareSource,
      fareBasis: liveMatchedFare !== null ? (leg.fareBasis || `Verified ${cabin} carrier fare`) : `No live quote available for ${cabin} cabin — verify on airline portal`
    }
  }

  if (mode === 'Bus') {
    const busType = String(selectedClassOrCabin || leg.selectedClass || 'STU Scheduled Bus')
    const available = Array.isArray(leg.availableClasses) ? leg.availableClasses : []
    const matched = available.find((c) => c.code === busType)
    const liveMatchedFare = (matched && matched.fareSource !== 'ESTIMATE' && Number(matched.fare) > 0)
      ? Number(matched.fare)
      : (busType === (leg.baseBusType || available[0]?.code) && Number(leg.baseBusFare) > 0 ? Number(leg.baseBusFare) : null)
    return {
      ...leg,
      selectedClass: busType,
      selectedClassName: busType,
      fare: liveMatchedFare,
      estimatedFare: liveMatchedFare,
      fareForAllPassengers: liveMatchedFare !== null ? liveMatchedFare * pax : null,
      fareSource: liveMatchedFare !== null ? (matched?.fareSource || leg.fareSource || 'LIVE_API') : 'UNAVAILABLE',
      fareBasis: liveMatchedFare !== null ? `Bus ${busType}` : 'Verify fare on RTC / bus operator portal'
    }
  }

  return leg
}
