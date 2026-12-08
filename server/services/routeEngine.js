/**
 * TravelMate Route Engine Facade (R1a-R1h, R4, R6)
 * Preserves all public service contracts while delegating routing, corridor geometry,
 * Pareto diversity selection, and station/airport resolution to the CSR RAPTOR engine.
 */
import { isOvernightTime } from '../config/connectionTimes.js'
import {
  loadRaptorGraph,
  resolveStationCode,
  expandSearchCodes,
  findDirectTimetableRoutes,
  findConnectingRaptorRoutes,
  rankItinerariesIntoTiers,
  parseTimeToMinutes,
  formatMinutesToTime,
  formatDurationHoursMinutes,
  todayInIndia,
  resolveTravelDate
} from './raptorEngine.js'

export {
  resolveStationCode,
  parseTimeToMinutes,
  formatMinutesToTime,
  formatDurationHoursMinutes,
  todayInIndia,
  resolveTravelDate,
  isOvernightTime,
  rankItinerariesIntoTiers
}

const CITY_SLUG_OVERRIDES = {
  NDLS: 'delhi',
  DLI: 'delhi',
  NZM: 'delhi',
  ANVT: 'delhi',
  DEE: 'delhi',
  MMCT: 'mumbai',
  BCT: 'mumbai',
  CSMT: 'mumbai',
  CSTM: 'mumbai',
  LTT: 'mumbai',
  BDTS: 'mumbai',
  MAS: 'chennai',
  MS: 'chennai',
  TBM: 'chennai',
  HWH: 'kolkata',
  SDAH: 'kolkata',
  KOAA: 'kolkata',
  SHM: 'kolkata',
  SBC: 'bengaluru',
  YPR: 'bengaluru',
  SMVB: 'bengaluru',
  SC: 'hyderabad',
  HYB: 'hyderabad',
  KCG: 'hyderabad',
  CHZ: 'hyderabad',
  PNBE: 'patna',
  RJPB: 'patna',
  CNB: 'kanpur',
  LKO: 'lucknow',
  PRYJ: 'prayagraj',
  ALD: 'prayagraj',
  VSKP: 'visakhapatnam',
  DBRG: 'dibrugarh',
  GHY: 'guwahati',
  PUNE: 'pune',
  ADI: 'ahmedabad',
  BPL: 'bhopal',
  RKMP: 'bhopal'
}

const CODE_TO_IATA = {
  NDLS: 'DEL', DLI: 'DEL', NZM: 'DEL', ANVT: 'DEL', DEE: 'DEL',
  MMCT: 'BOM', BCT: 'BOM', CSMT: 'BOM', CSTM: 'BOM', LTT: 'BOM', BDTS: 'BOM',
  MAS: 'MAA', MS: 'MAA', TBM: 'MAA',
  HWH: 'CCU', SDAH: 'CCU', KOAA: 'CCU', SHM: 'CCU',
  SBC: 'BLR', YPR: 'BLR', SMVB: 'BLR',
  SC: 'HYD', HYB: 'HYD', KCG: 'HYD', CHZ: 'HYD',
  PNBE: 'PAT', RJPB: 'PAT',
  CNB: 'KNU', LKO: 'LKO', PRYJ: 'IXD', ALD: 'IXD',
  GHY: 'GAU', DBRG: 'DIB', DBRT: 'DIB', VSKP: 'VTZ',
  PUNE: 'PNQ', ADI: 'AMD', BPL: 'BHO', RKMP: 'BHO',
  MDU: 'IXM', CBE: 'CJB', ERS: 'COK', ERN: 'COK',
  TVC: 'TRV', MAQ: 'IXE', MAO: 'GOI', JP: 'JAI', UDZ: 'UDR',
  RNC: 'IXR', GKP: 'GOP', INDB: 'IDR', ST: 'STV', BBS: 'BBI'
}

export const CODE_EQUIVALENTS = (() => {
  try {
    const g = loadRaptorGraph()
    const obj = {}
    for (const [k, v] of g.codeEquivalents.entries()) obj[k] = v
    return obj
  } catch {
    return {}
  }
})()

export function matchesStationCode(a, b) {
  const ca = resolveStationCode(a)
  const cb = resolveStationCode(b)
  if (!ca || !cb) return false
  if (ca === cb) return true
  const equivA = new Set(expandSearchCodes(ca, true))
  return equivA.has(cb)
}

export function resolveStationCity(input = '') {
  const code = resolveStationCode(input) || String(input || '').trim().toUpperCase()
  if (CITY_SLUG_OVERRIDES[code]) return CITY_SLUG_OVERRIDES[code]
  const g = loadRaptorGraph()
  const idx = g.stationByCode.get(code)
  if (idx !== undefined) {
    const st = g.stationByIdx[idx]
    const rawCity = st[5] || st[2] || st[1] || code
    return String(rawCity).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  }
  return String(input || '').trim().toLowerCase()
}

export function resolveStationAirportIata(input = '') {
  const code = resolveStationCode(input) || String(input || '').trim().toUpperCase()
  if (CODE_TO_IATA[code]) return CODE_TO_IATA[code]
  const g = loadRaptorGraph()
  if (g.airports.some((a) => a.iataCode === code)) return code
  const coords = g.stationCoords.get(code)
  if (!coords) return null
  // Nearest commercial Indian airport lookup via spatial haversine
  let bestIata = null
  let bestDist = Infinity
  for (const ap of g.airports) {
    const d = Math.hypot((coords.lat - ap.latitude) * 111, (coords.lng - ap.longitude) * 96)
    if (d < bestDist) {
      bestDist = d
      bestIata = ap.iataCode
    }
  }
  return bestIata
}

/**
 * Supports BOTH legacy signatures safely:
 *   getBookingDeepLink(fromCode, toCode, date)
 *   getBookingDeepLink('train'|'bus'|'flight', { fromCode, toCode, date })
 */
export function getBookingDeepLink(arg1, arg2, arg3) {
  let mode = 'train'
  let fromCode = ''
  let toCode = ''
  let date = ''

  if (arg2 && typeof arg2 === 'object' && !Array.isArray(arg2)) {
    mode = String(arg1 || 'train').toLowerCase()
    fromCode = arg2.fromCode || arg2.from || ''
    toCode = arg2.toCode || arg2.to || ''
    date = resolveTravelDate(arg2.date)
  } else {
    fromCode = arg1 || ''
    toCode = arg2 || ''
    date = resolveTravelDate(arg3)
  }

  const rFrom = resolveStationCode(fromCode) || String(fromCode).toUpperCase()
  const rTo = resolveStationCode(toCode) || String(toCode).toUpperCase()

  if (mode === 'bus') {
    const fromSlug = resolveStationCity(rFrom) || 'delhi'
    const toSlug = resolveStationCity(rTo) || 'mumbai'
    return `https://www.redbus.in/bus-tickets/${encodeURIComponent(fromSlug)}-to-${encodeURIComponent(toSlug)}?onward=${encodeURIComponent(date)}`
  }

  if (mode === 'flight') {
    const depIata = resolveStationAirportIata(rFrom) || rFrom
    const arrIata = resolveStationAirportIata(rTo) || rTo
    return `https://www.google.com/travel/flights?q=Flights%20from%20${encodeURIComponent(depIata)}%20to%20${encodeURIComponent(arrIata)}%20on%20${encodeURIComponent(date)}`
  }

  return `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${encodeURIComponent(rFrom)}&toStationCode=${encodeURIComponent(rTo)}&date=${encodeURIComponent(date)}`
}

export function findDirectTrainRoutes(from, to, date, opts = {}) {
  return findDirectTimetableRoutes({
    from,
    to,
    date,
    classCode: opts.classCode || '3A',
    deepLinkFn: getBookingDeepLink,
    includeEstimatedFares: opts.includeEstimatedFares !== false
  })
}

export function findConnectingRoutes(from, to, options = {}) {
  return findConnectingRaptorRoutes({
    from,
    to,
    date: options.travelDate || options.date,
    classCode: options.classCode || '3A',
    includeHighRisk: Boolean(options.includeHighRisk),
    allowOvernight: options.allowOvernight !== false,
    maxWaitMinutes: options.maxWaitMinutes || 720,
    limit: options.limit || 15,
    deepLinkFn: getBookingDeepLink,
    includeEstimatedFares: options.includeEstimatedFares !== false
  })
}

export function searchRecoveryRoutes({
  from,
  to,
  date,
  classCode = '3A',
  includeHighRisk = false,
  allowOvernight = true,
  includeEstimatedFares = true
} = {}) {
  const fromCode = resolveStationCode(from)
  const toCode = resolveStationCode(to)
  const travelDate = resolveTravelDate(date)

  const directRoutes = findDirectTrainRoutes(from, to, travelDate, { classCode, includeEstimatedFares })
  const allSplitRoutes = findConnectingRoutes(from, to, {
    travelDate,
    classCode,
    includeHighRisk,
    allowOvernight,
    limit: 18,
    includeEstimatedFares
  })
  const rankedTiers = rankItinerariesIntoTiers(allSplitRoutes, directRoutes, { includeEstimatedFares, classCode })

  return {
    ok: Boolean(directRoutes.length || allSplitRoutes.length),
    originCode: fromCode,
    destCode: toCode,
    travelDate,
    directRoutes,
    directCount: directRoutes.length,
    allSplitRoutes,
    splitRoutesCount: allSplitRoutes.length,
    rankedTiers,
    tieredRoutes: rankedTiers,
    provenance: 'TIMETABLE',
    directFirstApplied: true
  }
}
