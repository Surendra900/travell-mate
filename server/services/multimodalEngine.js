/**
 * Intelligent Multi-Modal Journey Discovery & Optimization Engine
 * Independently discovers and validates feasible journeys across:
 *   Train+Train, Train+Flight, Flight+Train, Train+Bus, Bus+Train,
 *   Flight+Bus, Bus+Flight, Flight+Flight, Bus+Bus, and Direct Train/Flight/Bus.
 * Never forces Train+Train as default when alternative mode combinations have real data,
 * never invents fake schedules or prices, and enforces corridor + MCT + hub transfer geometry.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getMCT, transferRisk, NEARBY_RADIUS_KM } from '../../src/config/routingConfig.js'
import { worstProvenance } from '../../src/types/routeSchema.js'
import {
  normalizeLeg,
  normalizeRecoveryItinerary,
  sortItineraries
} from '../../src/utils/itineraryNormalizer.js'
import { collectCorridorRailLegs, findDirectTimetableRoutes, resolveStationCode, resolveTravelDate } from './raptorEngine.js'
import { haversineKm, validateCorridorHub, calculateTransferMissRisk, alongTrackFraction, crossTrackKm } from './corridorGeometry.js'
import { findDirectGtfsTrips } from './gtfsService.js'
import { searchFlightsViaAdapter } from '../adapters/flightAdapter.js'
import { getBusConfig, searchBusesViaAdapter } from '../adapters/busAdapter.js'
import { getFeatureFlags } from '../config/featureFlags.js'
import { buildItinerarySignature } from '../../shared/utils/itineraryFirewall.js'
import { findCuratedGatewaysForPlace, findGatewayEntry } from '../../shared/utils/airportGateways.js'
import { sameCityOrCluster } from './errorFirewall.js'
import { verifyCandidateItinerariesCommercialHalts, isStrictCommercialHaltOnly } from './commercialHaltVerifier.js'

export function matchesRequestedMode(itinerary, preferredMode = 'All') {
  const req = String(preferredMode || 'All').trim().toLowerCase()
  if (!req || req === 'all' || req === 'multimodal' || req === 'any') return true
  const canonical = req === 'rail' ? 'train' : (req === 'air' ? 'flight' : req)
  if (!['train', 'bus', 'flight'].includes(canonical)) return true
  const legs = Array.isArray(itinerary?.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary?.leg1, itinerary?.leg2].filter(Boolean)
  if (!legs.length) return false
  return legs.every((l) => String(l?.mode || '').trim().toLowerCase() === canonical)
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../../shared/data')

let AIRPORT_MASTER = null
let STATION_MASTER = null

function loadAirportMaster() {
  if (AIRPORT_MASTER) return AIRPORT_MASTER
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'airports.json'), 'utf8'))
    const byIata = new Map()
    const byCityLower = new Map()
    const list = []
    for (const a of raw) {
      const iata = String(a.iataCode || '').toUpperCase().trim()
      const lat = Number(a.latitude ?? a.lat)
      const lon = Number(a.longitude ?? a.lon)
      if (!iata || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
      const row = { ...a, iataCode: iata, coords: { lat, lng: lon } }
      byIata.set(iata, row)
      if (a.city) byCityLower.set(String(a.city).toLowerCase().trim(), row)
      list.push(row)
    }
    AIRPORT_MASTER = { list, byIata, byCityLower }
  } catch {
    AIRPORT_MASTER = { list: [], byIata: new Map(), byCityLower: new Map() }
  }
  return AIRPORT_MASTER
}

function loadStationCoords() {
  if (STATION_MASTER) return STATION_MASTER
  const byCode = new Map()
  const byCityLower = new Map()
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stations.json'), 'utf8'))
    for (const s of raw) {
      const code = String(s.code || '').toUpperCase().trim()
      const lat = Number(s.latitude ?? s.lat)
      const lon = Number(s.longitude ?? s.lon)
      if (!code || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
      const entry = { code, name: s.name || code, city: s.city || s.name || code, coords: { lat, lng: lon } }
      byCode.set(code, entry)
      if (s.city) byCityLower.set(String(s.city).toLowerCase().trim(), entry)
    }
  } catch {}
  STATION_MASTER = { byCode, byCityLower }
  return STATION_MASTER
}

const RAIL_TO_AIRPORT_HINTS = {
  NDLS: 'DEL', DLI: 'DEL', NZM: 'DEL', ANVT: 'DEL', DEE: 'DEL',
  CSMT: 'BOM', CSTM: 'BOM', MMCT: 'BOM', LTT: 'BOM', BDTS: 'BOM',
  SBC: 'BLR', YPR: 'BLR', SMVB: 'BLR',
  SC: 'HYD', HYB: 'HYD', KCG: 'HYD', LPI: 'HYD',
  MAS: 'MAA', MS: 'MAA', TBM: 'MAA',
  HWH: 'CCU', SDAH: 'CCU', KOAA: 'CCU',
  PUNE: 'PNQ', ADI: 'AMD', PNBE: 'PAT', LKO: 'LKO', JP: 'JAI',
  PRYJ: 'IXD', ALD: 'IXD', BSB: 'VNS', DDU: 'VNS',
  GHY: 'GAU', VSKP: 'VTZ', BPL: 'BHO', RKMP: 'BHO', HBJ: 'BHO',
  INDB: 'IDR', BBS: 'BBI', CBE: 'CJB', MDU: 'IXM',
  TVC: 'TRV', MAQ: 'IXE', MAO: 'GOI', ERS: 'COK', ERN: 'COK',
  RNC: 'IXR', GKP: 'GOP', ST: 'STV', NGP: 'NAG', BZA: 'VGA', TPTY: 'TIR',
  CDG: 'IXC', ASR: 'ATQ', GWL: 'GWL', JHS: 'GWL', JAT: 'IXJ',
  SMVB: 'BLR', KJM: 'BLR', RKMP: 'BPL', MYS: 'MYQ', KPD: 'MAA',
  SML: 'SLV', DHM: 'DHM'
}

const AIRPORT_TO_RAIL_HINTS = {
  DEL: 'NDLS', BOM: 'CSMT', BLR: 'SBC', HYD: 'SC', MAA: 'MAS', CCU: 'HWH',
  PNQ: 'PUNE', AMD: 'ADI', PAT: 'PNBE', LKO: 'LKO', JAI: 'JP',
  IXD: 'PRYJ', VNS: 'BSB', GAU: 'GHY', VTZ: 'VSKP', BHO: 'BPL',
  IDR: 'INDB', BBI: 'BBS', CJB: 'CBE', IXM: 'MDU', TRV: 'TVC',
  IXE: 'MAQ', GOI: 'MAO', COK: 'ERS', IXR: 'RNC', GOP: 'GKP',
  STV: 'ST', NAG: 'NGP', VGA: 'BZA', TIR: 'TPTY', IXC: 'CDG',
  ATQ: 'ASR', GWL: 'GWL', RJA: 'RJY', IXJ: 'JAT', IXP: 'PTKC'
}

// Known closed / non-scheduled commercial airfields in India (avoid blocking active metro hubs like HYD/WL)
const NON_COMMERCIAL_AIRFIELDS = new Set(['BPM', 'WGC', 'NMI'])

const MEGA_AVIATION_HUBS = new Set(['DEL', 'BOM', 'BLR', 'HYD', 'MAA', 'CCU'])

const TIER1_AIRPORT_CODES = new Set([
  'DEL', 'BOM', 'BLR', 'HYD', 'MAA', 'CCU', 'AMD', 'PNQ', 'GOI', 'COK', 'TRV', 'JAI', 'LKO', 'PAT', 'NAG', 'VGA', 'VTZ'
])

const MAJOR_MULTIMODAL_HUBS = [
  'NDLS', 'CSMT', 'MAS', 'HWH', 'SBC', 'SC', 'BPL', 'HBJ', 'NGP', 'HYB',
  'BZA', 'YPR', 'PUNE', 'ADI', 'JP', 'LKO', 'PRYJ', 'BSB', 'PNBE',
  'VSKP', 'TPTY', 'ERS', 'TVC', 'MDU', 'CBE', 'RNC', 'BBS', 'INDB', 'GHY', 'CDG'
]

function resolvePlaceCoords(query = '', railCode = '') {
  const stations = loadStationCoords()
  if (railCode && stations.byCode.has(railCode)) return stations.byCode.get(railCode).coords
  const clean = String(query || '').toLowerCase().replace(/\([^)]*\)/g, '').trim()
  if (clean && stations.byCityLower.has(clean)) return stations.byCityLower.get(clean).coords
  const airports = loadAirportMaster()
  if (clean && airports.byCityLower.has(clean)) return airports.byCityLower.get(clean).coords
  return null
}

export function resolveNearestAirportsForPlace(query = '', railCode = '', maxKm = 250) {
  const airports = loadAirportMaster()
  const coords = resolvePlaceCoords(query, railCode)
  const bracketIata = String(query || '').toUpperCase().match(/\(([A-Z]{3})\)/)?.[1]
  const clean = String(query || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/\b(junction|jn|central|terminus|terminal|cantt)\b/g, ' ').trim()

  const candidates = []
  const seen = new Set()

  const pushAirport = (ap, distKm, isLocal, isHinted = false, gwMeta = null) => {
    if (!ap || NON_COMMERCIAL_AIRFIELDS.has(ap.iataCode) || seen.has(ap.iataCode)) return
    seen.add(ap.iataCode)
    candidates.push({
      iataCode: ap.iataCode,
      city: ap.city,
      name: ap.name,
      coords: ap.coords,
      distKm: Math.round(distKm),
      roadDistanceKm: gwMeta?.roadDistanceKm ?? null,
      isLocalAirport: Boolean(isLocal),
      isGateway: Boolean(gwMeta ? !gwMeta.sameCity : !isLocal),
      isHintedCommercial: Boolean(isHinted),
      gatewaySource: gwMeta?.source || null,
      gatewaySourceUrl: gwMeta?.sourceUrl || null,
      gatewayCheckedAt: gwMeta?.checkedAt || null,
      railCode: AIRPORT_TO_RAIL_HINTS[ap.iataCode] || ''
    })
  }

  if (bracketIata && airports.byIata.has(bracketIata)) {
    pushAirport(airports.byIata.get(bracketIata), 0, true, true)
  }
  const cleanUpper = String(query || '').trim().toUpperCase()
  if (/^[A-Z]{3}$/.test(cleanUpper) && airports.byIata.has(cleanUpper)) {
    pushAirport(airports.byIata.get(cleanUpper), 0, true, true)
  }
  if (clean && airports.byCityLower.has(clean)) {
    const ap = airports.byCityLower.get(clean)
    const d = coords ? haversineKm(coords, ap.coords) : 15
    const sameCluster = ap.cityCluster ? ap.cityCluster.toLowerCase() === clean : (d ?? 15) <= 25
    pushAirport(ap, d ?? 15, sameCluster, true)
  }
  if (railCode && RAIL_TO_AIRPORT_HINTS[railCode] && airports.byIata.has(RAIL_TO_AIRPORT_HINTS[railCode])) {
    const ap = airports.byIata.get(RAIL_TO_AIRPORT_HINTS[railCode])
    const d = coords ? haversineKm(coords, ap.coords) : 25
    const gwMeta = findGatewayEntry(railCode || clean, ap.iataCode)
    if (d === null || d <= maxKm) {
      pushAirport(ap, d ?? 25, gwMeta ? gwMeta.sameCity : true, true, gwMeta)
    }
  }

  // Consult curated airport-to-city gateway table cleanly (hill & non-urban destinations)
  for (const gw of findCuratedGatewaysForPlace(query, railCode)) {
    const ap = airports.byIata.get(gw.airportIata)
    if (ap) {
      const hav = coords ? haversineKm(coords, ap.coords) : null
      const effectiveDist = gw.roadDistanceKm ?? hav ?? 999
      pushAirport(ap, effectiveDist, Boolean(gw.sameCity), Boolean(gw.sameCity), gw)
    }
  }

  if (coords) {
    const nearby = airports.list
      .map((ap) => ({ ap, distKm: haversineKm(coords, ap.coords) }))
      .filter((x) => !NON_COMMERCIAL_AIRFIELDS.has(x.ap.iataCode) && Number.isFinite(x.distKm) && x.distKm <= maxKm)
      .sort((a, b) => a.distKm - b.distKm)
    for (const item of nearby.slice(0, 4)) {
      const sameCityAp = Boolean(clean && item.ap.cityCluster && item.ap.cityCluster.toLowerCase() === clean)
      pushAirport(item.ap, item.distKm, sameCityAp, false)
    }
  }

  return candidates.sort((a, b) => {
    if (a.isLocalAirport !== b.isLocalAirport) return a.isLocalAirport ? -1 : 1
    if (Boolean(a.gatewaySource) !== Boolean(b.gatewaySource)) return a.gatewaySource ? -1 : 1
    if (a.isLocalAirport && a.isHintedCommercial !== b.isHintedCommercial) return a.isHintedCommercial ? -1 : 1
    if (TIER1_AIRPORT_CODES.has(a.iataCode) !== TIER1_AIRPORT_CODES.has(b.iataCode) && Math.abs(a.distKm - b.distKm) <= 45) {
      return TIER1_AIRPORT_CODES.has(a.iataCode) ? -1 : 1
    }
    return a.distKm - b.distKm
  })
}

function addIsoDays(isoDate, deltaDays = 0) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return String(isoDate || '')
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function diffIsoDays(dateA, dateB) {
  const mA = String(dateA || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const mB = String(dateB || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!mA || !mB) return 0
  const utcA = Date.UTC(Number(mA[1]), Number(mA[2]) - 1, Number(mA[3]))
  const utcB = Date.UTC(Number(mB[1]), Number(mB[2]) - 1, Number(mB[3]))
  return Math.round((utcA - utcB) / 86400000)
}

function parseHm(timeStr) {
  if (!timeStr) return null
  const m = String(timeStr).match(/(\d{1,2}):(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

function formatHm(min) {
  if (!Number.isFinite(min)) return '--:--'
  const norm = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(norm / 60)).padStart(2, '0')}:${String(norm % 60).padStart(2, '0')}`
}

function isHubAirport(iata) {
  return loadAirportMaster().byIata.get(String(iata || '').toUpperCase()) || null
}

export function isHubTrainStation(code) {
  return loadStationCoords().byCode.get(String(code || '').toUpperCase()) || null
}

function defaultProviders() {
  return {
    getTrainRoutes: ({ from, to, date, classCode, extraHubCodes, includeEstimatedFares = true }) =>
      collectCorridorRailLegs({ from, to, date, classCode, extraHubCodes, includeEstimatedFares }),
    getFlightLegs: async ({ depIata, arrIata, date, airline = 'All' }) => {
      if (!depIata || !arrIata || depIata === arrIata) return { ok: false, routes: [] }
      let res = await searchFlightsViaAdapter({
        depIata,
        arrIata,
        date,
        airline,
        preferCachedAffiliate: true
      }).catch(() => ({ ok: false }))
      let rows = Array.isArray(res?.data?.rows)
        ? res.data.rows
        : (Array.isArray(res?.routes) ? res.routes : [])

      // Fall back to live Skyscanner query when cached affiliate coverage returns 0 for tier-2/regional airports (e.g. COK->VTZ)
      if (!rows.length) {
        res = await searchFlightsViaAdapter({
          depIata,
          arrIata,
          date,
          airline,
          preferCachedAffiliate: false
        }).catch(() => ({ ok: false }))
        rows = Array.isArray(res?.data?.rows)
          ? res.data.rows
          : (Array.isArray(res?.routes) ? res.routes : [])
      }
      return {
        ok: Boolean(res?.ok && rows.length > 0),
        routes: rows,
        provider: res?.data?.provider || res?.provenance?.provider || 'Flight Provider'
      }
    },
    getBusLegs: async ({ from, to, date }) => {
      if (!from || !to) return { ok: false, routes: [] }
      const busCfg = getBusConfig()
      if (busCfg.b2bConfigured) {
        return searchBusesViaAdapter({ from, to, date }).catch(() => ({ ok: false, routes: [] }))
      }
      // Fast local SQLite India_GTFS lookup during multimodal corridor fanout (spread across all day windows, skipping untimed --:-- rows)
      const gtfs = findDirectGtfsTrips({ from, to, date, mode: 'bus', limit: 120 })
      if (!gtfs?.ok || !Array.isArray(gtfs.results) || !gtfs.results.length) {
        return { ok: false, routes: [] }
      }
      const timed = gtfs.results.filter((r) =>
        r.departureTime && !/--/.test(r.departureTime) &&
        r.arrivalTime && !/--/.test(r.arrivalTime) &&
        Number(r.durationMinutes) > 0
      )
      if (!timed.length) return { ok: false, routes: [] }
      // Interleave departures across all 24h quadrants (morning/afternoon/evening/night) so night trips don't starve daytime connections
      const byHour = new Map()
      for (const r of timed) {
        const hr = Number(String(r.departureTime).slice(0, 2))
        if (!byHour.has(hr)) byHour.set(hr, r)
      }
      const hourOrder = [6, 12, 18, 0, 8, 14, 20, 2, 10, 16, 22, 4, 7, 13, 19, 1, 9, 15, 21, 3, 11, 17, 23, 5]
      const byHourBucket = hourOrder.map((h) => byHour.get(h)).filter(Boolean)
      const selected = [...byHourBucket, ...timed.filter((r) => !byHourBucket.includes(r))].slice(0, 20)
      return {
        ok: true,
        routes: selected.map((r, idx) => ({
          id: `gtfs-bus-${r.feedId}-${r.tripId}-${idx}`,
          type: 'bus',
          mode: 'Bus',
          serviceName: r.trainName || r.feedName,
          operator: r.feedName,
          code: r.trainNumber,
          from: r.fromName || `${r.fromName} (${r.fromStationCode})`,
          to: r.toName || `${r.toName} (${r.toStationCode})`,
          fromCode: r.fromStationCode || '',
          toCode: r.toStationCode || '',
          fromCoords: r.fromCoords || null,
          toCoords: r.toCoords || null,
          departure: r.departureTime,
          arrival: r.arrivalTime,
          departureDate: r.depDate || date,
          arrivalDate: r.arrDate || null,
          dayOffset: Number(r.arrRelativeDayOffset) || 0,
          duration: r.duration,
          durationMinutes: r.durationMinutes,
          price: null,
          cabins: ['STU Scheduled Bus'],
          provider: r.provenance?.provider || `India_GTFS (${r.feedId})`,
          provenance: 'GTFS_STATIC',
          scheduleNote: 'Scheduled via India_GTFS transit feed. Verify ticket fare & platform on state RTC portal.'
        }))
      }
    }
  }
}

function buildTransferAssessment({ leg1, leg2, hubInfo, travelDate = '', includeHighRisk = false }) {
  const arrMin = parseHm(leg1.arrive)
  const depMin = parseHm(leg2.depart)
  if (arrMin === null || depMin === null) return null

  const leg1DepDate = leg1.departureDate || travelDate || ''
  const leg1DayOffset = Number(leg1.dayOffset ?? (leg1.arrivalDate && leg1DepDate ? diffIsoDays(leg1.arrivalDate, leg1DepDate) : 0)) || 0
  const leg1ArrDate = leg1.arrivalDate || (leg1DepDate ? addIsoDays(leg1DepDate, leg1DayOffset) : '')

  let waitingMinutes
  let leg2DepDate
  if (leg1ArrDate && leg2.departureDate) {
    const dayGap = diffIsoDays(leg2.departureDate, leg1ArrDate)
    waitingMinutes = dayGap * 1440 + (depMin - arrMin)
    leg2DepDate = leg2.departureDate
  } else {
    waitingMinutes = depMin - arrMin
    let rollover = 0
    if (waitingMinutes <= 0) {
      waitingMinutes += 1440
      rollover = 1
    }
    leg2DepDate = leg1ArrDate ? addIsoDays(leg1ArrDate, rollover) : ''
  }

  if (waitingMinutes <= 0 || waitingMinutes > 720) return null
  const leg2ArrDate = leg2DepDate ? addIsoDays(leg2DepDate, Number(leg2.dayOffset) || 0) : ''

  const leg1ToCode = String(leg1.toCode || '').toUpperCase().trim()
  const leg2FromCode = String(leg2.fromCode || '').toUpperCase().trim()
  const leg1RailSt = leg1.mode === 'Train' && leg1ToCode ? isHubTrainStation(leg1ToCode) : null
  const leg2RailSt = leg2.mode === 'Train' && leg2FromCode ? isHubTrainStation(leg2FromCode) : null

  const c1 = leg1.mode === 'Train'
    ? (leg1RailSt?.coords || leg1.toCoords || hubInfo.railCoords || hubInfo.coords)
    : (leg1.mode === 'Flight' ? (leg1.toCoords || hubInfo.airportCoords || hubInfo.coords) : (leg1.toCoords || hubInfo.railCoords || hubInfo.coords))
  const c2 = leg2.mode === 'Train'
    ? (leg2RailSt?.coords || leg2.fromCoords || hubInfo.railCoords || hubInfo.coords)
    : (leg2.mode === 'Flight' ? (leg2.fromCoords || hubInfo.airportCoords || hubInfo.coords) : (leg2.fromCoords || hubInfo.railCoords || hubInfo.coords))

  const distKm = (c1 && c2) ? haversineKm(c1, c2) : (leg1.mode === leg2.mode && leg1ToCode && leg1ToCode === leg2FromCode ? 0 : 12)
  const roundedDistKm = Number.isFinite(distKm) ? Math.round(distKm * 10) / 10 : 0
  if (roundedDistKm > 45) return null

  const sameCode = Boolean(leg1ToCode && leg2FromCode && leg1ToCode === leg2FromCode)
  const sameTerminal = leg1.mode === leg2.mode
    ? (sameCode && roundedDistKm < 1.5)
    : (roundedDistKm < 1.2 && sameCode)
  const groundTransferMin = sameTerminal ? 12 : Math.round(18 + roundedDistKm * 2.2)

  // Mode-pair MCT aligned symmetrically with routingConfig.js
  const m1 = leg1.mode.toLowerCase()
  const m2 = leg2.mode.toLowerCase()
  const canonicalMct = getMCT(leg1.mode, leg2.mode, sameTerminal)
  const effectiveMct = (m1 === 'flight' && m2 !== 'flight')
    ? Math.max(90, canonicalMct)
    : canonicalMct

  const feasible = waitingMinutes >= effectiveMct && waitingMinutes >= groundTransferMin + 25
  if (!feasible && !includeHighRisk) return null

  const riskLevel = !feasible
    ? 'HIGH'
    : transferRisk(waitingMinutes, effectiveMct)

  const detailRisk = calculateTransferMissRisk({
    slackMinutes: waitingMinutes,
    mctMinutes: effectiveMct,
    leg1DistanceKm: Number(leg1.distanceKm) || 350,
    leg1Mode: leg1.mode,
    trainType: leg1.trainType || 'EXP'
  })

  const bufferMinutes = waitingMinutes - effectiveMct
  const leg1DistKm = Number(leg1.distanceKm) || 350
  const isLongTrainToFlight = leg1.mode === 'Train' && leg2.mode === 'Flight' && leg1DistKm > 300
  const delayFinancialRisk = isLongTrainToFlight
    ? 'HIGH'
    : (leg2.mode === 'Flight' && waitingMinutes < 240 ? 'MEDIUM' : 'LOW')
  const delayFinancialWarning = isLongTrainToFlight
    ? 'High delay/financial risk: Long-distance train (>300 km) connecting to a flight — train delays can forfeit flight fare. Ensure 4h+ buffer or fly directly.'
    : null

  const isFlightTransfer = leg1.mode === 'Flight' || leg2.mode === 'Flight'
  let hubDisplayName = isFlightTransfer
    ? (hubInfo.airportName || hubInfo.name || hubInfo.city || hubInfo.code)
    : (sameTerminal
        ? (leg1RailSt?.name || hubInfo.railName || (!/airport/i.test(String(hubInfo.name || '')) ? hubInfo.name : '') || hubInfo.city || hubInfo.code)
        : (leg1RailSt?.name && leg2RailSt?.name
            ? `${leg1RailSt.name} (${leg1ToCode}) → ${leg2RailSt.name} (${leg2FromCode})`
            : (!sameCode && leg1ToCode && leg2FromCode
                ? `${leg1.to || leg1ToCode} (${leg1ToCode}) → ${leg2.from || leg2FromCode} (${leg2FromCode})`
                : (hubInfo.railName || hubInfo.city || hubInfo.code))))
  if (!isFlightTransfer && /airport/i.test(String(hubDisplayName || ''))) {
    hubDisplayName = leg1RailSt?.name || hubInfo.railName || hubInfo.city || hubInfo.code
  }

  const explanation = sameTerminal
    ? `Same station platform interchange at ${hubDisplayName} (${waitingMinutes}m wait vs ${effectiveMct}m MCT · ~${groundTransferMin}m platform walk)`
    : `${roundedDistKm} km transfer in ${hubInfo.city || hubInfo.code} (~${groundTransferMin}m road/metro + ${waitingMinutes}m total wait vs ${effectiveMct}m MCT)`

  return {
    hubCode: hubInfo.code,
    hubName: hubDisplayName,
    location: hubDisplayName || hubInfo.city || hubInfo.code,
    arrivalTime: leg1.arrive,
    arrivalDate: leg1ArrDate || null,
    departureTime: leg2.depart,
    departureDate: leg2DepDate || null,
    leg2ArrDate: leg2ArrDate || null,
    waitingMinutes,
    slackMinutes: waitingMinutes,
    mctMinutes: effectiveMct,
    bufferMinutes,
    feasible,
    sameTerminal,
    groundTransferKm: roundedDistKm,
    groundTransferMin,
    riskLevel,
    delayFinancialRisk,
    delayFinancialWarning,
    missProbability: detailRisk.missProbability,
    confidencePercent: detailRisk.confidencePercent,
    explanation
  }
}

const UNAVAILABLE_DATA_RE = /not\s+available\s+from\s+our\s+sources|^unavailable$|check\s+live/i
const WL_STATUS_RE = /\b(?:[A-Z]{0,3}WL|REGRET)\b|\b[A-Z]{0,3}WL\d+|^NOT\s*(?:AVAILABLE|AVL)$/i
const RAC_STATUS_RE = /\bRAC\b|\bRAC\s*\d+/i
const CNF_STATUS_RE = /\b(?:AVL|AVAILABLE|CNF|CONFIRMED)\b|\b(?:AVL|CNF)\s*\d+/i

/**
 * Classifies an itinerary's rail/multimodal confirmation certainty so Waitlisted options
 * never appear alongside Confirmed Non-WL alternatives.
 */
export function classifyItineraryConfirmation(itinerary = {}) {
  const legs = Array.isArray(itinerary?.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary?.leg1, itinerary?.leg2].filter(Boolean)

  const pair = String(itinerary?.combinationPair || '').toLowerCase()
  const legStatuses = []
  let hasWaitlist = false
  let hasRac = false
  let hasConfirmedRail = false
  let hasUnverifiedRail = false
  let hasConfirmedAirOrLiveBus = false

  for (let idx = 0; idx < legs.length; idx++) {
    const leg = legs[idx]
    const mode = String(leg?.mode || '').toLowerCase()
    if (mode === 'train') {
      const selCls = String(leg.selectedClass || '').toUpperCase()
      const clsMatch = Array.isArray(leg.availableClasses)
        ? leg.availableClasses.find((c) => String(c.code || '').toUpperCase() === selCls)
        : null
      const statusText = String(
        leg.availabilityText ||
        leg.statusText ||
        leg.status ||
        clsMatch?.status ||
        ''
      ).trim()

      if (!statusText || UNAVAILABLE_DATA_RE.test(statusText)) {
        const isShortFeeder = idx > 0 && hasConfirmedRail && (Number(leg.distanceKm) || 999) <= 100
        if (isShortFeeder) {
          legStatuses.push('FEEDER_UNVERIFIED')
        } else {
          hasUnverifiedRail = true
          legStatuses.push('UNVERIFIED')
        }
      } else if (WL_STATUS_RE.test(statusText)) {
        hasWaitlist = true
        legStatuses.push('WAITLISTED')
      } else if (RAC_STATUS_RE.test(statusText)) {
        hasRac = true
        legStatuses.push('RAC')
      } else if (CNF_STATUS_RE.test(statusText)) {
        hasConfirmedRail = true
        legStatuses.push('CONFIRMED')
      } else {
        const isShortFeeder = idx > 0 && hasConfirmedRail && (Number(leg.distanceKm) || 999) <= 100
        if (isShortFeeder) {
          legStatuses.push('FEEDER_UNVERIFIED')
        } else {
          hasUnverifiedRail = true
          legStatuses.push('UNVERIFIED')
        }
      }
    } else if (mode === 'flight') {
      const isLive = leg?.fareSource === 'LIVE_API' ||
        leg?.provenance === 'LIVE_PROVIDER_DATA' ||
        (Number(leg?.fare) > 0)
      if (isLive) {
        hasConfirmedAirOrLiveBus = true
        legStatuses.push('CONFIRMED')
      } else {
        legStatuses.push('UNVERIFIED')
      }
    } else {
      const isLiveBus = leg?.fareSource === 'LIVE_API' ||
        leg?.provenance === 'LIVE_PROVIDER_DATA' ||
        (Number(leg?.fare) > 0)
      if (isLiveBus) {
        hasConfirmedAirOrLiveBus = true
        legStatuses.push('CONFIRMED')
      } else {
        legStatuses.push(leg?.provenance === 'GTFS_STATIC' ? 'SCHEDULED_BUS' : 'UNVERIFIED')
      }
    }
  }

  let confirmationTier = 'UNVERIFIED'
  if (hasWaitlist) {
    confirmationTier = 'WAITLISTED'
  } else if (hasConfirmedRail && !hasRac && !hasUnverifiedRail) {
    confirmationTier = 'CONFIRMED'
  } else if (!legs.some((l) => String(l?.mode || '').toLowerCase() === 'train') && hasConfirmedAirOrLiveBus) {
    confirmationTier = 'CONFIRMED'
  } else if (hasRac || (hasConfirmedRail && hasUnverifiedRail)) {
    confirmationTier = 'MIXED_OR_RAC'
  }

  let cascadeTier = '6-waitlisted-or-unverified'
  const verifyCascade = getFeatureFlags().verifyCascadeAvail
  if (itinerary?.type === 'quota-extension' || itinerary?.type === 'same-train-split') {
    if (verifyCascade) {
      cascadeTier = (confirmationTier === 'CONFIRMED' || confirmationTier === 'MIXED_OR_RAC')
        ? '2-quota-hopper'
        : '6-waitlisted-or-unverified'
    } else {
      cascadeTier = confirmationTier === 'WAITLISTED' ? '6-waitlisted-or-unverified' : '2-quota-hopper'
    }
  } else if (pair.includes('flight')) {
    cascadeTier = confirmationTier === 'WAITLISTED' ? '6-waitlisted-or-unverified' : '5-air-multimodal'
  } else if (confirmationTier === 'CONFIRMED' && (pair === 'train+only' || (itinerary?.type === 'direct' && legs[0]?.mode === 'Train'))) {
    cascadeTier = '1-direct-confirmed'
  } else if (confirmationTier === 'CONFIRMED' && pair === 'train+train') {
    cascadeTier = '3-split-rail-confirmed'
  } else if (pair === 'train+bus' || pair === 'bus+train' || pair === 'bus+bus' || pair === 'bus+only') {
    cascadeTier = '4-surface-multimodal'
  } else if (itinerary?.cascadeTier) {
    cascadeTier = itinerary.cascadeTier
  }

  return { confirmationTier, cascadeTier, hasWaitlist, hasConfirmedRail, legStatuses }
}

const REBOOK_LOSS_FACTOR = { flight: 1.0, train: 0.65, bus: 0.25 }
const FALLBACK_REPLACE_FARE_INR = { flight: 5500, train: 1200, bus: 700 }
const RECOVERY_WAIT_MINUTES = { flight: 360, train: 360, bus: 180 }

function computeConfirmationBucket(it, cls, { isEmergency = false, maxBudget = null } = {}) {
  const tier = cls.confirmationTier
  const pair = String(it?.combinationPair || '').toLowerCase()
  const legs = Array.isArray(it?.legs) ? it.legs : []
  const isAir = pair.includes('flight')
  const isDirectRail = pair === 'train+only' || (it?.type === 'direct' && String(legs[0]?.mode || '').toLowerCase() === 'train')
  const isRail = isDirectRail || it?.type === 'quota-extension' || pair === 'train+train'
  const isSurface = pair === 'train+bus' || pair === 'bus+train' || pair === 'bus+bus' || pair === 'bus+only'
  const hasCachedAffiliateAir = legs.some((l) =>
    String(l?.mode || '').toLowerCase() === 'flight' &&
    String(l?.fareSource || '').toUpperCase() === 'CACHED_AFFILIATE'
  )

  let bucket
  if (tier === 'WAITLISTED') {
    bucket = 4
  } else if (tier === 'CONFIRMED' && !hasCachedAffiliateAir) {
    bucket = isEmergency ? (isAir ? 1.0 : 1.2) : (isAir ? 1.2 : isRail ? 1.0 : 1.1)
  } else if (tier === 'CONFIRMED' || tier === 'MIXED_OR_RAC') {
    bucket = isEmergency ? (isAir ? 2.0 : 2.2) : (isAir ? 2.2 : 2.0)
  } else {
    bucket = isEmergency
      ? (isAir ? 3.0 : isDirectRail ? 3.1 : isRail ? 3.2 : 3.3)
      : (isDirectRail ? 3.0 : isRail ? 3.1 : isSurface ? 3.3 : 3.4)
  }

  const itemFare = Number(it?.knownFareTotal ?? it?.totalFare)
  const overBudget = maxBudget !== null && Number.isFinite(itemFare) && itemFare > maxBudget
  return (overBudget && bucket < 4) ? Number((bucket + 0.5).toFixed(2)) : bucket
}

/**
 * Hard-gated Risk-Adjusted TOPSIS ranker:
 *   Bucket 1: CONFIRMED -> Bucket 2: RAC/Partial/Cached-Air -> Bucket 3: Schedule -> Bucket 4: WAITLISTED
 *   Within each bucket, scores (effectiveDuration, effectiveFare, expectedRebookExposure, missRisk) via TOPSIS.
 */
export function rankCascadeItineraries(itineraries = [], { urgency = 'Normal', maxBudget = null } = {}) {
  if (!Array.isArray(itineraries) || !itineraries.length) return []
  const urgNorm = String(urgency || 'Normal').trim().toLowerCase()
  const isEmergency = urgNorm === 'emergency' || urgNorm === 'urgent' || urgNorm === 'tonight'
  const budgetCap = Number(maxBudget) > 0 ? Number(maxBudget) : null

  const weights = isEmergency
    ? [0.55, 0.05, 0.15, 0.25]
    : budgetCap !== null
      ? [0.20, 0.50, 0.20, 0.10]
      : [0.35, 0.35, 0.15, 0.15]

  const byBucket = new Map()
  for (const item of itineraries) {
    const cls = (item?.confirmationTier && item?.cascadeTier)
      ? { confirmationTier: item.confirmationTier, cascadeTier: item.cascadeTier }
      : classifyItineraryConfirmation(item)
    const bucket = computeConfirmationBucket(item, cls, { isEmergency, maxBudget: budgetCap })
    if (!byBucket.has(bucket)) byBucket.set(bucket, [])
    byBucket.get(bucket).push({ item, cls, bucket })
  }

  const ranked = []
  for (const bucket of [...byBucket.keys()].sort((a, b) => a - b)) {
    const group = byBucket.get(bucket)
    const knownFares = group
      .map(({ item }) => Number(item?.knownFareTotal ?? item?.totalFare))
      .filter((f) => Number.isFinite(f) && f > 0)
      .sort((a, b) => a - b)
    const medianFare = knownFares.length ? knownFares[Math.floor(knownFares.length / 2)] : 1500

    const rows = group.map(({ item, cls }) => {
      const legs = Array.isArray(item?.legs) ? item.legs : []
      const transfers = Array.isArray(item?.transfers) && item.transfers.length
        ? item.transfers
        : (item?.transfer ? [item.transfer] : [])

      let x1 = Number(item?.totalDurationMin) || 9999
      let x3 = 0
      const legCount = Math.max(1, legs.length)
      const fallbackPerXferRisk = (Number(item?.riskScore ?? item?.transfer?.missProbability) || 0) / Math.max(1, legCount - 1)

      for (let j = 0; j < legs.length - 1; j++) {
        const nextLeg = legs[j + 1]
        const nextMode = String(nextLeg?.mode || 'train').toLowerCase()
        const tr = transfers[j]
        const pMiss = Number.isFinite(Number(tr?.missProbability)) ? Number(tr.missProbability) : fallbackPerXferRisk
        const sameTerm = Boolean(tr?.sameTerminal)
        x1 += pMiss * (RECOVERY_WAIT_MINUTES[nextMode] ?? 240) + (sameTerm ? 25 : 60)
        const repFare = Number(nextLeg?.fare) > 0 ? Number(nextLeg.fare) : (FALLBACK_REPLACE_FARE_INR[nextMode] ?? 1000)
        x3 += pMiss * (REBOOK_LOSS_FACTOR[nextMode] ?? 0.5) * repFare
      }

      const rawFare = Number(item?.knownFareTotal ?? item?.totalFare)
      const hasKnownFare = Number.isFinite(rawFare) && rawFare > 0 && !item?.hasMissingLegFare
      const x2 = hasKnownFare ? rawFare : medianFare
      const x4 = Number(item?.riskScore ?? item?.transfer?.missProbability) || 0
      return { item, cls, bucket, x: [x1, x2, x3, x4], anyNullFare: !hasKnownFare }
    })

    if (rows.length === 1) {
      const r0 = rows[0]
      ranked.push({
        ...r0.item,
        confirmationTier: r0.cls.confirmationTier,
        cascadeTier: r0.item.cascadeTier || r0.cls.cascadeTier,
        confirmationBucket: r0.bucket,
        topsisScore: 1.0,
        cascadePriorityRank: Math.round(r0.bucket * 20)
      })
      continue
    }

    const norms = [0, 1, 2, 3].map((r) => Math.sqrt(rows.reduce((s, row) => s + row.x[r] ** 2, 0)))
    const V = rows.map((row) => [0, 1, 2, 3].map((r) => (norms[r] > 0 ? weights[r] * (row.x[r] / norms[r]) : 0)))
    const vIdeal = [0, 1, 2, 3].map((r) => Math.min(...V.map((v) => v[r])))
    const vAnti = [0, 1, 2, 3].map((r) => Math.max(...V.map((v) => v[r])))

    const scored = rows.map((row, idx) => {
      const dPlus = Math.sqrt([0, 1, 2, 3].reduce((s, r) => s + (V[idx][r] - vIdeal[r]) ** 2, 0))
      const dMinus = Math.sqrt([0, 1, 2, 3].reduce((s, r) => s + (V[idx][r] - vAnti[r]) ** 2, 0))
      const base = dPlus + dMinus === 0 ? 1.0 : dMinus / (dPlus + dMinus)
      const topsisScore = Number(Math.max(0, base - (row.anyNullFare ? 0.04 : 0)).toFixed(4))
      return {
        ...row.item,
        confirmationTier: row.cls.confirmationTier,
        cascadeTier: row.item.cascadeTier || row.cls.cascadeTier,
        confirmationBucket: row.bucket,
        topsisScore,
        cascadePriorityRank: Math.round(row.bucket * 20 + (1 - topsisScore) * 15)
      }
    })

    scored.sort((a, b) =>
      b.topsisScore - a.topsisScore ||
      (Number(a.totalDurationMin) || 999999) - (Number(b.totalDurationMin) || 999999)
    )
    ranked.push(...scored)
  }

  return ranked
}

export async function discoverMultimodalJourneys({
  from,
  to,
  date,
  passengers = 1,
  classCode = '3A',
  flightCabin = 'Economy',
  preferredMode = 'All',
  sortBy = 'best',
  urgency = 'Normal',
  maxBudget = null,
  maxTransfers = null,
  includeHighRisk = false,
  includeEstimatedFares = true,
  strictCommercialHaltOnly = undefined,
  haltVerifierOpts = undefined,
  providers: customProviders = null
} = {}) {
  const travelDate = resolveTravelDate(date)
  const pax = Math.max(1, Number(passengers) || 1)
  const providers = { ...defaultProviders(), ...(customProviders || {}) }
  const flags = getFeatureFlags()
  const strictMode = flags.strictModeFilter
  const reqModeNorm = String(preferredMode || 'All').trim().toLowerCase()
  const canonicalMode = reqModeNorm === 'rail' ? 'train' : (reqModeNorm === 'air' ? 'flight' : reqModeNorm)
  const isSingleModeFilter = strictMode && ['train', 'bus', 'flight'].includes(canonicalMode)
  const allowRail = !isSingleModeFilter || canonicalMode === 'train'
  const allowFlight = !isSingleModeFilter || canonicalMode === 'flight'
  const allowBus = !isSingleModeFilter || canonicalMode === 'bus'
  const threeLegFlag = flags.enable3LegMlCsp
  const allow3LegMlCsp = maxTransfers !== null
    ? Number(maxTransfers) >= 2
    : (threeLegFlag === 'always' || (threeLegFlag === 'cascade_only' && !isSingleModeFilter))

  const originRail = resolveStationCode(from) || String(from || '').trim().toUpperCase().slice(0, 5)
  const destRail = resolveStationCode(to) || String(to || '').trim().toUpperCase().slice(0, 5)
  const originAirports = allowFlight ? resolveNearestAirportsForPlace(from, originRail, 240) : []
  const destAirports = allowFlight ? resolveNearestAirportsForPlace(to, destRail, 240) : []

  const originLocalAp = originAirports.find((a) => a.isLocalAirport) || null
  const destLocalAp = destAirports.find((a) => a.isLocalAirport) || null

  const oCoords = resolvePlaceCoords(from, originRail) || originLocalAp?.coords || originAirports[0]?.coords || null
  const dCoords = resolvePlaceCoords(to, destRail) || destLocalAp?.coords || destAirports[0]?.coords || null

  // Collect gateway rail hub codes near airport gateways (e.g. TVC for CAPE -> TRV)
  const gatewayRailCodes = [
    ...originAirports.filter((a) => !a.isLocalAirport && a.railCode).map((a) => a.railCode),
    ...destAirports.filter((a) => !a.isLocalAirport && a.railCode).map((a) => a.railCode),
    ...MAJOR_MULTIMODAL_HUBS
  ]

  const railData = allowRail
    ? providers.getTrainRoutes({
        from,
        to,
        date: travelDate,
        classCode,
        extraHubCodes: gatewayRailCodes,
        includeEstimatedFares
      })
    : { ok: true, directRoutes: [], splitRoutes: [], feederSplits: [], leg1ByHub: {}, leg2ByHub: {}, hubs: [] }

  // Build candidate intermediate hubs across rail hubs, airports, and gateway airports
  const hubCatalog = new Map()
  const upsertHub = ({ code, iataCode, name, city, coords, isGateway = false }) => {
    const key = String(iataCode || code || '').toUpperCase().trim()
    if (!key) return
    if (key === originRail || key === destRail) return
    const railCode = code || AIRPORT_TO_RAIL_HINTS[key] || (isHubTrainStation(key)?.code || '')
    const hubCoords = coords || isHubTrainStation(railCode)?.coords || isHubAirport(iataCode || key)?.coords
    if (!hubCoords) return

    let apCode = iataCode || RAIL_TO_AIRPORT_HINTS[railCode] || (isHubAirport(key)?.iataCode || '')
    const apObjCheck = apCode ? isHubAirport(apCode) : null
    if (apCode && (NON_COMMERCIAL_AIRFIELDS.has(apCode) || (!isGateway && apObjCheck?.coords && haversineKm(hubCoords, apObjCheck.coords) > 65))) {
      apCode = ''
    }
    const apCoordsForFlight = (apCode && apObjCheck?.coords) ? apObjCheck.coords : hubCoords

    // Corridor geometry check: validate rail (0.21*dOD) independently from flight (0.28*dOD on true airport coords) so unrelated IATA collisions (e.g. TIR Tirur vs TIR Tirupati) & wide flight detours cannot leak.
    let railGeoValid = true
    if (oCoords && dCoords) {
      const railGeo = validateCorridorHub({
        originCoords: oCoords,
        hubCoords,
        destCoords: dCoords,
        originCode: originRail,
        hubCode: railCode || key,
        destCode: destRail,
        modePair: 'train+train'
      })
      railGeoValid = railGeo.valid
      const flightGeo = apCode
        ? validateCorridorHub({
            originCoords: oCoords,
            hubCoords: apCoordsForFlight,
            destCoords: dCoords,
            originCode: originRail,
            hubCode: apCode,
            destCode: destRail,
            modePair: 'train+flight'
          })
        : railGeo
      const distToOrigin = haversineKm(oCoords, hubCoords) ?? 9999
      const distToDest = haversineKm(hubCoords, dCoords) ?? 9999
      const isAllowedGateway = isGateway && (
        (!originLocalAp && distToOrigin <= 240) ||
        (!destLocalAp && distToDest <= 240)
      ) && (((distToOrigin + distToDest) / Math.max(1, haversineKm(oCoords, dCoords))) <= 1.24)

      if (!railGeo.valid && !(apCode && flightGeo.valid) && !isAllowedGateway) return
    }

    const normKey = railCode || key
    const existing = hubCatalog.get(normKey)
    const railSt = railCode ? isHubTrainStation(railCode) : null
    const apObj = apCode ? isHubAirport(apCode) : null
    const railName = existing?.railName || railSt?.name || (!/airport/i.test(String(name || '')) ? name : '') || city || railCode || key
    const railCoords = existing?.railCoords || railSt?.coords || (!isGateway ? hubCoords : null) || hubCoords
    const airportName = existing?.airportName || apObj?.name || (/airport/i.test(String(name || '')) ? name : '')
    const airportCoords = existing?.airportCoords || apObj?.coords || (isGateway ? hubCoords : null)
    const tier1AirBonus = (apCode && TIER1_AIRPORT_CODES.has(apCode)) ? 75 : 0
    const nextRailCorridorValid = existing
      ? Boolean(existing.railCorridorValid || (!isGateway && railGeoValid))
      : Boolean(!isGateway && railGeoValid)
    hubCatalog.set(normKey, {
      code: railCode || key,
      iataCode: apCode || existing?.iataCode || '',
      name: railName || existing?.name || city || key,
      railName,
      railCoords,
      airportName,
      airportCoords,
      city: existing?.city || city || railName || key,
      coords: railCoords || hubCoords,
      isGateway: Boolean(isGateway || existing?.isGateway),
      railCorridorValid: nextRailCorridorValid,
      gatewayOnly: existing
        ? Boolean(existing.gatewayOnly && !(!isGateway && railGeoValid))
        : Boolean(isGateway || !railGeoValid),
      score: (apCode ? 120 : 0) + tier1AirBonus + (railData?.leg1ByHub?.[railCode]?.length ? 40 : 0) + (railData?.leg2ByHub?.[railCode]?.length ? 40 : 0) + (isGateway ? 160 : 0)
    })
  }

  for (const h of railData?.hubs || []) {
    upsertHub({ code: h.code, name: h.name, city: h.city, coords: h.coords })
  }
  for (const hCode of Object.keys(railData?.leg1ByHub || {})) {
    const st = isHubTrainStation(hCode)
    const l1Sample = railData.leg1ByHub[hCode]?.[0]
    upsertHub({ code: hCode, name: l1Sample?.toName || st?.name || hCode, city: st?.city || hCode, coords: l1Sample?.toCoords || st?.coords })
  }
  for (const hCode of Object.keys(railData?.leg2ByHub || {})) {
    const st = isHubTrainStation(hCode)
    const l2Sample = railData.leg2ByHub[hCode]?.[0]
    upsertHub({ code: hCode, name: l2Sample?.fromName || st?.name || hCode, city: st?.city || hCode, coords: l2Sample?.fromCoords || st?.coords })
  }
  for (const gw of destAirports.filter((a) => !a.isLocalAirport).slice(0, 2)) {
    upsertHub({ code: gw.railCode || gw.iataCode, iataCode: gw.iataCode, name: gw.name, city: gw.city, coords: gw.coords, isGateway: true })
  }
  for (const gw of originAirports.filter((a) => !a.isLocalAirport).slice(0, 2)) {
    upsertHub({ code: gw.railCode || gw.iataCode, iataCode: gw.iataCode, name: gw.name, city: gw.city, coords: gw.coords, isGateway: true })
  }
  for (const code of MAJOR_MULTIMODAL_HUBS) {
    const st = isHubTrainStation(code)
    if (st) upsertHub({ code: st.code, name: st.name, city: st.city, coords: st.coords })
  }

  // Pick bounded top hubs to query Flights / GTFS Buses without API bloat
  // Reserve Tier B Aviation Hub Pool (CHG-07) ranked by mega-aviation connectivity + low flight-corridor detour
  const sortedHubs = [...hubCatalog.values()].sort((a, b) => b.score - a.score)
  const preferredOrigAir = originLocalAp?.iataCode || null
  const preferredDestAir = destLocalAp?.iataCode || null
  const prefOrigApC = preferredOrigAir ? isHubAirport(preferredOrigAir)?.coords : null
  const prefDestApC = preferredDestAir ? isHubAirport(preferredDestAir)?.coords : null

  const seenAirportIatas = new Set()
  const gatewayAirportHubs = sortedHubs.filter((h) => {
    if (!h.iataCode || !h.isGateway) return false
    if (h.iataCode === preferredOrigAir || h.iataCode === preferredDestAir) return false
    const hApC = h.airportCoords || h.coords
    const nearLocalO = Boolean(prefOrigApC && hApC && haversineKm(prefOrigApC, hApC) < 140)
    const nearLocalD = Boolean(prefDestApC && hApC && haversineKm(prefDestApC, hApC) < 140)
    if (nearLocalO || nearLocalD) return false
    if (seenAirportIatas.has(h.iataCode)) return false
    seenAirportIatas.add(h.iataCode)
    return true
  })
  const airDetourScore = (h) => {
    const apC = h.airportCoords || h.coords
    if (!oCoords || !dCoords || !apC) return h.score
    const dOD = haversineKm(oCoords, dCoords) || 1
    const d1 = haversineKm(oCoords, apC) || dOD
    const d2 = haversineKm(apC, dCoords) || dOD
    const detour = (d1 + d2) / dOD
    const megaBonus = MEGA_AVIATION_HUBS.has(h.iataCode) ? 500 : (TIER1_AIRPORT_CODES.has(h.iataCode) ? 180 : 0)
    return megaBonus + (railData?.leg1ByHub?.[h.code]?.length ? 25 : 0) + (railData?.leg2ByHub?.[h.code]?.length ? 25 : 0) - Math.round((detour - 1) * 450)
  }
  const majorCorridorAirportHubs = []
  for (const h of sortedHubs
    .filter((x) => x.iataCode && !x.isGateway && x.iataCode !== preferredOrigAir && x.iataCode !== preferredDestAir)
    .sort((a, b) => airDetourScore(b) - airDetourScore(a))) {
    if (seenAirportIatas.has(h.iataCode)) continue
    seenAirportIatas.add(h.iataCode)
    majorCorridorAirportHubs.push(h)
  }
  const gwCap = (!originLocalAp && !destLocalAp) ? 2 : 1
  const topAirportHubs = [
    ...gatewayAirportHubs.slice(0, gwCap),
    ...majorCorridorAirportHubs.slice(0, 4)
  ].slice(0, 5)
  const railBusHubs = sortedHubs.filter((h) => railData?.leg1ByHub?.[h.code]?.length || railData?.leg2ByHub?.[h.code]?.length)
  const topBusHubs = [...new Map([...railBusHubs.slice(0, 5), ...sortedHubs].map((h) => [h.code, h])).values()].slice(0, 7)

  // Build unique symmetric flight segment tasks (always keep leg1 + leg2 together per hub so flight+flight never starves!)
  const flightQueries = new Map()
  const addFlightPair = (dIata, aIata, role, hubKey, qDate = travelDate) => {
    if (!dIata || !aIata || dIata === aIata) return
    const k = `${dIata}->${aIata}@${qDate}`
    if (!flightQueries.has(k)) flightQueries.set(k, { depIata: dIata, arrIata: aIata, date: qDate, targets: [] })
    const targets = flightQueries.get(k).targets
    if (!targets.some((t) => t.role === role && t.hubKey === hubKey)) {
      targets.push({ role, hubKey })
    }
  }

  if (originLocalAp && destLocalAp && originLocalAp.iataCode !== destLocalAp.iataCode) {
    addFlightPair(originLocalAp.iataCode, destLocalAp.iataCode, 'direct', null, travelDate)
  }
  const origGwAp = !originLocalAp ? (originAirports.find((a) => !a.isLocalAirport && a.gatewaySource) || originAirports.find((a) => !a.isLocalAirport) || null) : null
  const destGwAp = (!destLocalAp || !TIER1_AIRPORT_CODES.has(destLocalAp.iataCode))
    ? (destAirports.find((a) => !a.isLocalAirport && a.gatewaySource) || destAirports.find((a) => !a.isLocalAirport) || null)
    : null
  if (origGwAp || destGwAp) {
    const depGwIata = (originLocalAp || origGwAp)?.iataCode
    const arrGwIata = (destGwAp || destLocalAp)?.iataCode
    if (depGwIata && arrGwIata && depGwIata !== arrGwIata) {
      addFlightPair(depGwIata, arrGwIata, 'direct', null, travelDate)
    }
  }
  const nextDayLeg2Pairs = []
  for (const h of topAirportHubs) {
    if (preferredOrigAir) addFlightPair(preferredOrigAir, h.iataCode, 'leg1', h.code, travelDate)
    if (preferredDestAir) {
      addFlightPair(h.iataCode, preferredDestAir, 'leg2', h.code, travelDate)
      const hasNextDayRail = (railData?.leg1ByHub?.[h.code] || []).some((l1) => l1.arrivalDate && l1.arrivalDate > travelDate)
      if (hasNextDayRail) {
        nextDayLeg2Pairs.push([h.iataCode, preferredDestAir, h.code, addIsoDays(travelDate, 1)])
      }
    }
  }
  for (const [dIata, aIata, hubCode, qDate] of nextDayLeg2Pairs.slice(0, 2)) {
    addFlightPair(dIata, aIata, 'leg2', hubCode, qDate)
  }

  // CHG-09 Bounded Gateway-to-MegaHub flight bridge queries for 3-leg chains (e.g. CAPE->TVC -> TRV->DEL -> DEL->IXC)
  if (allowFlight && allow3LegMlCsp) {
    if ((!originLocalAp || !TIER1_AIRPORT_CODES.has(originLocalAp.iataCode)) && origGwAp && majorCorridorAirportHubs.length > 0) {
      for (const mh of majorCorridorAirportHubs.filter((m) => m.iataCode !== origGwAp.iataCode).slice(0, 3)) {
        addFlightPair(origGwAp.iataCode, mh.iataCode, 'bridge', `${origGwAp.railCode || origGwAp.iataCode}->${mh.code}`, travelDate)
        addFlightPair(origGwAp.iataCode, mh.iataCode, 'leg1', mh.code, travelDate)
      }
    }
    if ((!destLocalAp || !TIER1_AIRPORT_CODES.has(destLocalAp.iataCode)) && destGwAp && majorCorridorAirportHubs.length > 0) {
      for (const mh of majorCorridorAirportHubs.filter((m) => m.iataCode !== destGwAp.iataCode).slice(0, 3)) {
        addFlightPair(mh.iataCode, destGwAp.iataCode, 'bridge', `${mh.code}->${destGwAp.railCode || destGwAp.iataCode}`, travelDate)
        addFlightPair(mh.iataCode, destGwAp.iataCode, 'leg2', mh.code, travelDate)
      }
    }
  }

  // Query flights + distance-reasonable GTFS buses in parallel (strictly skipped when excluded by preferredMode)
  const flightTasks = allowFlight
    ? [...flightQueries.entries()].slice(0, 14).map(async ([k, q]) => {
        const res = await providers.getFlightLegs({ depIata: q.depIata, arrIata: q.arrIata, date: q.date })
        return {
          key: k,
          depIata: q.depIata,
          arrIata: q.arrIata,
          queryDate: q.date,
          targets: q.targets,
          routes: res?.ok && Array.isArray(res.routes) ? res.routes : []
        }
      })
    : []

  const busPairWithinRange = (c1, c2) => {
    if (!c1 || !c2) return true
    const dist = haversineKm(c1, c2)
    return dist === null || dist <= 750
  }

  const busTasks = []
  if (allowBus) {
    if (busPairWithinRange(oCoords, dCoords)) {
      busTasks.push(providers.getBusLegs({ from, to, date: travelDate }).then((r) => ({ role: 'direct', hubKey: null, routes: r?.ok ? r.routes : [] })))
    }
    for (const h of topBusHubs) {
      const hubQueryLabel = (h.city && h.code && h.city !== h.code) ? `${h.city} (${h.code})` : (h.city || h.name || h.code)
      if (busPairWithinRange(oCoords, h.coords)) {
        busTasks.push(providers.getBusLegs({ from, to: hubQueryLabel, date: travelDate }).then((r) => ({ role: 'leg1', hubKey: h.code, queryDate: travelDate, routes: r?.ok ? r.routes : [] })))
      }
      if (busPairWithinRange(h.coords, dCoords)) {
        const leg1ArrDates = new Set([travelDate])
        for (const l1 of (railData?.leg1ByHub?.[h.code] || [])) {
          if (l1.arrivalDate) leg1ArrDates.add(l1.arrivalDate)
        }
        for (const qDate of [...leg1ArrDates].sort().slice(0, 2)) {
          busTasks.push(providers.getBusLegs({ from: hubQueryLabel, to, date: qDate }).then((r) => ({ role: 'leg2', hubKey: h.code, queryDate: qDate, routes: r?.ok ? r.routes : [] })))
        }
      }
    }
  }

  const [flightResults, busResults] = await Promise.all([
    Promise.all(flightTasks),
    Promise.all(busTasks)
  ])

  // Index leg1 and leg2 pools by hubCode across Train, Flight, Bus
  const hubPools = new Map()
  const ensureHubPool = (hubInfo) => {
    if (!hubPools.has(hubInfo.code)) {
      hubPools.set(hubInfo.code, { hubInfo, leg1: [], leg2: [] })
    }
    return hubPools.get(hubInfo.code)
  }

  for (const h of sortedHubs) {
    const pool = ensureHubPool(h)
    const rLeg1 = railData?.leg1ByHub?.[h.code] || railData?.leg1ByHub?.[h.iataCode] || []
    const rLeg2 = railData?.leg2ByHub?.[h.code] || railData?.leg2ByHub?.[h.iataCode] || []
    for (const r of rLeg1.slice(0, 6)) {
      pool.leg1.push(normalizeLeg({ ...r, mode: 'Train', toCoords: r.toCoords || h.coords }, 1, { preferredTrainClass: classCode, travelDate: r.departureDate || travelDate, includeEstimatedFares }))
    }
    for (const r of rLeg2.slice(0, 8)) {
      pool.leg2.push(normalizeLeg({ ...r, mode: 'Train', fromCoords: r.fromCoords || h.coords }, 2, { preferredTrainClass: classCode, travelDate: r.departureDate || travelDate, includeEstimatedFares }))
    }
  }

  const directFlights = []
  const bridgeFlightsByPair = new Map()
  for (const fRes of flightResults) {
    const fDate = fRes.queryDate || travelDate
    const depApCoords = isHubAirport(fRes.depIata)?.coords || null
    const arrApCoords = isHubAirport(fRes.arrIata)?.coords || null
    for (const row of fRes.routes.slice(0, 4)) {
      const provBadge = String(row.provenance?.source || row.provenance || row.sourceBadge || '').toUpperCase()
      if (provBadge === 'SANDBOX_TEST') continue

      const durMin = Number(row.durationMinutes) || null
      const arrTime = row.arrival && !/see airline|check airline/i.test(row.arrival)
        ? row.arrival
        : (parseHm(row.departure) !== null && durMin ? formatHm(parseHm(row.departure) + durMin) : null)
      if (parseHm(row.departure) === null || !arrTime || !durMin || durMin <= 0) continue

      const rowDepDate = /^\d{4}-\d{2}-\d{2}/.test(String(row.departureDate || ''))
        ? String(row.departureDate).slice(0, 10)
        : fDate

      const bKeyAny = `${fRes.depIata}->${fRes.arrIata}@${rowDepDate}`
      if (!bridgeFlightsByPair.has(bKeyAny)) {
        bridgeFlightsByPair.set(bKeyAny, [])
      }
      bridgeFlightsByPair.get(bKeyAny).push(normalizeLeg({
        ...row,
        mode: 'Flight',
        arrival: arrTime,
        durationMin: durMin,
        selectedClass: flightCabin,
        departureDate: rowDepDate,
        fromCode: fRes.depIata,
        toCode: fRes.arrIata,
        fromCoords: depApCoords,
        toCoords: arrApCoords
      }, 2, { travelDate: rowDepDate }))

      for (const tgt of fRes.targets) {
        if (tgt.role === 'direct') {
          const normDirect = normalizeLeg({
            ...row,
            mode: 'Flight',
            arrival: arrTime,
            durationMin: durMin,
            selectedClass: flightCabin,
            departureDate: rowDepDate,
            fromCode: fRes.depIata || originLocalAp?.iataCode,
            toCode: fRes.arrIata || destLocalAp?.iataCode,
            fromCoords: depApCoords,
            toCoords: arrApCoords
          }, 1, { travelDate: rowDepDate })
          directFlights.push(normDirect)
        } else if (tgt.role === 'bridge') {
          // Already indexed in bridgeFlightsByPair above
        } else if (tgt.hubKey && hubCatalog.has(tgt.hubKey)) {
          const hubInfo = hubCatalog.get(tgt.hubKey)
          const pool = ensureHubPool(hubInfo)
          const apCoords = isHubAirport(hubInfo.iataCode)?.coords || hubInfo.airportCoords || hubInfo.coords
          const normFlight = normalizeLeg({
            ...row,
            mode: 'Flight',
            arrival: arrTime,
            durationMin: durMin,
            selectedClass: flightCabin,
            departureDate: rowDepDate,
            fromCode: fRes.depIata,
            toCode: fRes.arrIata,
            fromCoords: depApCoords,
            toCoords: arrApCoords,
            ...(tgt.role === 'leg1' ? { toCoords: apCoords, toCode: hubInfo.iataCode } : { fromCoords: apCoords, fromCode: hubInfo.iataCode })
          }, tgt.role === 'leg1' ? 1 : 2, { travelDate: rowDepDate })
          if (tgt.role === 'leg1') pool.leg1.push(normFlight)
          else pool.leg2.push(normFlight)
        }
      }
    }
  }

  const directBuses = []
  for (const bRes of busResults) {
    const bDate = bRes.queryDate || travelDate
    for (const row of bRes.routes.slice(0, 20)) {
      if (bRes.role === 'direct') {
        directBuses.push(normalizeLeg({ ...row, mode: 'Bus' }, 1, { travelDate: bDate, includeEstimatedFares }))
      } else if (bRes.hubKey && hubCatalog.has(bRes.hubKey)) {
        const hubInfo = hubCatalog.get(bRes.hubKey)
        const pool = ensureHubPool(hubInfo)
        const normBus = normalizeLeg({
          ...row,
          mode: 'Bus',
          departureDate: row.departureDate || bDate,
          ...(bRes.role === 'leg1' ? { toCoords: row.toCoords || hubInfo.coords } : { fromCoords: row.fromCoords || hubInfo.coords })
        }, bRes.role === 'leg1' ? 1 : 2, { travelDate: bDate, includeEstimatedFares })
        if (bRes.role === 'leg1') pool.leg1.push(normBus)
        else pool.leg2.push(normBus)
      }
    }
  }

  const assembled = []
  const seenKeys = new Set()

  // 1. Add already-discovered valid Train+Train split & destination-feeder routes from RAPTOR
  const combinedRailSplits = [
    ...(railData?.splitRoutes || []).slice(0, 10),
    ...(railData?.feederSplits || []).slice(0, 10)
  ]
  for (const s of combinedRailSplits) {
    const norm = normalizeRecoveryItinerary(s, { passengers: pax, preferredTrainClass: classCode, travelDate, includeEstimatedFares })
    if (norm) {
      if (s.feederDistanceKm) norm.feederDistanceKm = s.feederDistanceKm
      if (s.cascadeTier) norm.cascadeTier = s.cascadeTier
      const sig = buildItinerarySignature(norm)
      if (!seenKeys.has(sig)) {
        seenKeys.add(sig)
        assembled.push(norm)
      }
    }
  }

  // 2. Assemble feasible cross-modal & single-mode 2-leg routes across hubPools
  // Cap per mode-pair to avoid combinatorial memory/latency bloat on dense hubs while keeping full pair diversity
  const pairCounts = new Map()
  const MAX_PER_PAIR = 14
  for (const { hubInfo, leg1, leg2 } of hubPools.values()) {
    if (!leg1.length || !leg2.length) continue
    for (const l1 of leg1) {
      for (const l2 of leg2) {
        if (l1.mode === 'Train' && l2.mode === 'Train' && l1.trainNumber && l1.trainNumber === l2.trainNumber) continue
        const pair = `${l1.mode.toLowerCase()}+${l2.mode.toLowerCase()}`
        if ((hubInfo.gatewayOnly || hubInfo.railCorridorValid === false) && !pair.includes('flight')) continue
        if ((pairCounts.get(pair) || 0) >= MAX_PER_PAIR) continue

        const transfer = buildTransferAssessment({ leg1: l1, leg2: l2, hubInfo, travelDate, includeHighRisk })
        if (!transfer) continue
        const l1Stamped = { ...l1, legIndex: 1, departureDate: l1.departureDate || travelDate, arrivalDate: transfer.arrivalDate || l1.arrivalDate }
        const l2Stamped = { ...l2, legIndex: 2, departureDate: transfer.departureDate || l2.departureDate, arrivalDate: transfer.leg2ArrDate || l2.arrivalDate }
        const sig = buildItinerarySignature({ combinationPair: pair, legs: [l1Stamped, l2Stamped] })
        if (seenKeys.has(sig)) continue

        const totalDurationMin = (Number(l1.durationMin) || 0) + transfer.waitingMinutes + (Number(l2.durationMin) || 0)
        const worstProv = worstProvenance([l1, l2])
        const norm = normalizeRecoveryItinerary({
          id: `mm_${pair.replace('+', '_')}_${hubInfo.code}_${assembled.length + 1}`,
          type: 'multimodal',
          combinationPair: pair,
          hubCode: hubInfo.code,
          hubCity: hubInfo.city || transfer.hubName,
          hubName: transfer.hubName || hubInfo.city || hubInfo.code,
          legs: [l1Stamped, l2Stamped],
          transfer,
          slackMinutes: transfer.waitingMinutes,
          totalDurationMin: totalDurationMin > 0 ? totalDurationMin : null,
          worstProvenance: worstProv,
          provenance: worstProv,
          whyPicked: `${l1.mode} + ${l2.mode} via ${hubInfo.city || hubInfo.name} (${hubInfo.code}) · ${transfer.explanation}`,
          legalNotice: 'Multi-modal split itinerary involves independent operators and separate bookings; missed connections are not auto-protected across carriers.'
        }, { passengers: pax, preferredTrainClass: classCode, travelDate, includeEstimatedFares })

        if (norm) {
          const normSig = buildItinerarySignature(norm)
          if (seenKeys.has(sig) || seenKeys.has(normSig)) continue
          seenKeys.add(sig)
          seenKeys.add(normSig)
          assembled.push(norm)
          pairCounts.set(pair, (pairCounts.get(pair) || 0) + 1)
        }
      }
    }
  }

  // 2.5 Bounded Hub-Indexed ML-CSP for 3+ Legs (CHG-09: acyclicity, monotonic forward progress, cumulative detour <=1.32, compound risk)
  const shouldRunMlCsp = allow3LegMlCsp && (
    threeLegFlag === 'always' ||
    Number(maxTransfers) >= 2 ||
    String(urgency || '').toLowerCase() === 'urgent' ||
    (railData?.directRoutes || []).length === 0 ||
    assembled.filter((x) => x.combinationPair !== 'train+train').length < 4
  )
  if (shouldRunMlCsp && hubPools.size >= 2 && oCoords && dCoords) {
    const dOD3 = haversineKm(oCoords, dCoords) || 0
    if (dOD3 >= 140) {
      const mlHubNodes = [...hubPools.values()]
        .filter((p) => p.hubInfo?.coords && (p.leg1.length > 0 || p.leg2.length > 0))
        .slice(0, 10)
      const bridgeRailMemo = new Map()
      const destRailMemo = new Map()
      const getRailBridge = (fromC, toC, dtStr) => {
        const mk = `${fromC}|${toC}|${dtStr}`
        if (!bridgeRailMemo.has(mk)) {
          const rows = allowRail
            ? findDirectTimetableRoutes({ from: fromC, to: toC, date: dtStr, classCode, includeEstimatedFares, limit: 4 })
                .map((r) => normalizeLeg({ ...r, mode: 'Train' }, 2, { preferredTrainClass: classCode, travelDate: dtStr, includeEstimatedFares }))
            : []
          bridgeRailMemo.set(mk, rows)
        }
        return bridgeRailMemo.get(mk)
      }
      const getRailTail = (fromC, dtStr) => {
        const mk = `${fromC}|${destRail}|${dtStr}`
        if (!destRailMemo.has(mk)) {
          const rows = allowRail
            ? findDirectTimetableRoutes({ from: fromC, to: destRail, date: dtStr, classCode, includeEstimatedFares, limit: 4 })
                .map((r) => normalizeLeg({ ...r, mode: 'Train' }, 3, { preferredTrainClass: classCode, travelDate: dtStr, includeEstimatedFares }))
            : []
          destRailMemo.set(mk, rows)
        }
        return destRailMemo.get(mk)
      }

      const threeLegCandidates = []
      const pairCap3 = new Map()
      let inspectedBridgePairs = 0

      for (const n1 of mlHubNodes) {
        if (!n1.leg1.length || threeLegCandidates.length >= 24) break
        const h1 = n1.hubInfo
        const p1 = alongTrackFraction(oCoords, h1.coords, dCoords, dOD3)
        if (p1 < 0.01 || p1 > 0.85) continue

        for (const n2 of mlHubNodes) {
          if (n1 === n2 || !n2.leg2.length || inspectedBridgePairs >= 16) continue
          const h2 = n2.hubInfo
          if (!h1.code || !h2.code || h1.code === h2.code) continue
          const hop12Km = haversineKm(h1.coords, h2.coords) || 0
          if (hop12Km < 35) continue

          const p2 = alongTrackFraction(oCoords, h2.coords, dCoords, dOD3)
          if (p2 <= p1 + 0.05 || p2 > 0.99) continue

          const d1Km = haversineKm(oCoords, h1.coords) || 0
          const d3Km = haversineKm(h2.coords, dCoords) || 0
          if (d1Km < 15 || d3Km < 15 || (d1Km + hop12Km + d3Km) / dOD3 > 1.32) continue
          const x1 = crossTrackKm(oCoords, h1.coords, dCoords)
          const x2 = crossTrackKm(oCoords, h2.coords, dCoords)
          const hasAirHub = Boolean(h1.iataCode || h2.iataCode) && allowFlight
          if (x1 > Math.max(140, dOD3 * (hasAirHub ? 0.29 : 0.22)) || x2 > Math.max(140, dOD3 * (hasAirHub ? 0.29 : 0.22))) continue

          inspectedBridgePairs++
          for (const l1 of n1.leg1.slice(0, 3)) {
            const l1ArrDt = l1.arrivalDate || addIsoDays(travelDate, l1.dayOffset || 0)
            const l1DepCode = String(l1.fromCode || originRail).toUpperCase().trim()
            const l1ArrCode = String(l1.toCode || h1.code).toUpperCase().trim()

            // Collect middle bridge legs H1 -> H2 (Flight bridge from Map + fast local Rail bridge)
            const bridgeCandidates = []
            if (allowFlight && h1.iataCode && h2.iataCode) {
              for (const bDate of [l1ArrDt, addIsoDays(l1ArrDt, 1)]) {
                const fltRows = bridgeFlightsByPair.get(`${h1.iataCode}->${h2.iataCode}@${bDate}`) || []
                for (const fr of fltRows.slice(0, 2)) bridgeCandidates.push(fr)
              }
            }
            if (allowRail && h1.railCorridorValid !== false && h2.railCorridorValid !== false && !h1.gatewayOnly && !h2.gatewayOnly) {
              for (const rb of getRailBridge(h1.code, h2.code, l1ArrDt).slice(0, 2)) bridgeCandidates.push(rb)
            }

            for (const l2 of bridgeCandidates) {
              if (l1.mode === 'Train' && l2.mode === 'Train' && l1.trainNumber && l1.trainNumber === l2.trainNumber) continue
              const t1 = buildTransferAssessment({ leg1: l1, leg2: l2, hubInfo: h1, travelDate, includeHighRisk })
              if (!t1) continue

              const l1Stamped = { ...l1, legIndex: 1, departureDate: l1.departureDate || travelDate, arrivalDate: t1.arrivalDate || l1ArrDt }
              const l2Stamped = { ...l2, legIndex: 2, departureDate: t1.departureDate || l2.departureDate, arrivalDate: t1.leg2ArrDate || l2.arrivalDate }
              const l2ArrDt = l2Stamped.arrivalDate || t1.departureDate

              // Match L3 legs H2 -> dest ensuring exact active running dates for Train legs
              const candidateL3Pool = []
              for (const baseL3 of n2.leg2.slice(0, 4)) {
                if (baseL3.mode === 'Train' && baseL3.departureDate && baseL3.departureDate !== l2ArrDt) {
                  for (const refreshed of getRailTail(h2.code, l2ArrDt).slice(0, 2)) candidateL3Pool.push(refreshed)
                  continue
                }
                const nextDayL2 = addIsoDays(l2ArrDt, 1)
                if (baseL3.mode === 'Flight' && baseL3.departureDate && baseL3.departureDate !== l2ArrDt && baseL3.departureDate !== nextDayL2) continue
                candidateL3Pool.push(baseL3)
              }

              for (const l3 of candidateL3Pool.slice(0, 4)) {
                if (l2.mode === 'Train' && l3.mode === 'Train' && l2.trainNumber && l2.trainNumber === l3.trainNumber) continue
                const pair3 = `${l1.mode.toLowerCase()}+${l2.mode.toLowerCase()}+${l3.mode.toLowerCase()}`
                if (!pair3.includes('flight') && (!h1.railCorridorValid || !h2.railCorridorValid || h1.gatewayOnly || h2.gatewayOnly)) continue
                if (l1.mode !== 'Flight' && l2.mode !== 'Flight' && (h1.gatewayOnly || !h1.railCorridorValid)) continue
                if (l2.mode !== 'Flight' && l3.mode !== 'Flight' && (h2.gatewayOnly || !h2.railCorridorValid)) continue

                const t2 = buildTransferAssessment({ leg1: l2Stamped, leg2: l3, hubInfo: h2, travelDate: l2ArrDt, includeHighRisk })
                if (!t2) continue
                if ((t1.waitingMinutes + t2.waitingMinutes) > 960) continue

                const l3Stamped = { ...l3, legIndex: 3, departureDate: t2.departureDate || l3.departureDate, arrivalDate: t2.leg2ArrDate || l3.arrivalDate }
                const l2FromC = String(l2Stamped.fromCode || h1.code).toUpperCase().trim()
                const l2ToC = String(l2Stamped.toCode || h2.code).toUpperCase().trim()
                const l3FromC = String(l3Stamped.fromCode || h2.code).toUpperCase().trim()
                const l3ToC = String(l3Stamped.toCode || destRail).toUpperCase().trim()

                // Strictly forbid cycles / repeated terminals & city-cluster loops beyond transfer edges
                const distinctCheck = [l1DepCode, l1ArrCode, l2ToC, l3ToC]
                const distinctClusters = [
                  resolveStationCode(l1DepCode)?.cluster || l1DepCode,
                  h1.cluster || resolveStationCode(l1ArrCode)?.cluster || l1ArrCode,
                  h2.cluster || resolveStationCode(l2ToC)?.cluster || l2ToC,
                  resolveStationCode(l3ToC)?.cluster || l3ToC
                ]
                if (
                  new Set(distinctCheck).size !== distinctCheck.length ||
                  new Set(distinctClusters).size !== distinctClusters.length ||
                  (l1DepCode === l2FromC && l1.mode !== l2.mode) ||
                  l2FromC === l3FromC ||
                  l2ToC === l3ToC
                ) continue

                const totalDur3 = (Number(l1.durationMin) || 0) + t1.waitingMinutes + (Number(l2.durationMin) || 0) + t2.waitingMinutes + (Number(l3.durationMin) || 0)
                if (totalDur3 <= 0) continue

                const worstProv3 = worstProvenance([l1Stamped, l2Stamped, l3Stamped])
                const p1 = Number.isFinite(Number(t1.missProbability)) ? Number(t1.missProbability) : 0.08
                const p2 = Number.isFinite(Number(t2.missProbability)) ? Number(t2.missProbability) : 0.08
                const compoundMissProb = Math.round((0.75 * (1 - (1 - p1) * (1 - p2)) + 0.25 * Math.max(p1, p2)) * 100) / 100
                const primaryT = (t1.mctMinutes >= t2.mctMinutes ? t1 : t2)
                const norm3 = normalizeRecoveryItinerary({
                  id: `mlcsp3_${pair3.replace(/\+/g, '_')}_${h1.code}_${h2.code}_${threeLegCandidates.length + 1}`,
                  type: 'multimodal-3leg',
                  combinationPair: pair3,
                  hubCode: h1.code,
                  hubCity: `${h1.city || h1.code} & ${h2.city || h2.code}`,
                  hubName: `${t1.hubName || h1.code} · ${t2.hubName || h2.code}`,
                  legs: [l1Stamped, l2Stamped, l3Stamped],
                  transfer: primaryT,
                  transfers: [t1, t2],
                  slackMinutes: t1.waitingMinutes + t2.waitingMinutes,
                  riskScore: compoundMissProb,
                  totalDurationMin: totalDur3,
                  worstProvenance: worstProv3,
                  provenance: worstProv3,
                  whyPicked: `3-leg ${l1.mode} + ${l2.mode} + ${l3.mode} via ${h1.code} -> ${h2.code} (ML-CSP bounded detour)`,
                  legalNotice: '3-leg multimodal itinerary involves separate carrier bookings; missed transfers across independent tickets are not auto-protected.'
                }, { passengers: pax, preferredTrainClass: classCode, travelDate, includeEstimatedFares })

                if (norm3) {
                  const sig3 = buildItinerarySignature(norm3)
                  if (seenKeys.has(sig3) || (pairCap3.get(pair3) || 0) >= 3) continue
                  seenKeys.add(sig3)
                  pairCap3.set(pair3, (pairCap3.get(pair3) || 0) + 1)
                  threeLegCandidates.push(norm3)
                }
              }
            }
          }
        }
      }

      threeLegCandidates
        .sort((a, b) => ((a.totalDurationMin || 99999) + (a.riskScore || 0) * 180) - ((b.totalDurationMin || 99999) + (b.riskScore || 0) * 180))
        .slice(0, 8)
        .forEach((c) => assembled.push(c))
    }
  }

  // 3. Add Direct options (Train / Flight / Bus) if supported by real data
  const directItems = [
    ...(railData?.directRoutes || []).slice(0, 6).map((d) => normalizeLeg({ ...d, mode: 'Train' }, 1, { preferredTrainClass: classCode, travelDate, includeEstimatedFares })),
    ...directFlights.slice(0, 4),
    ...directBuses.slice(0, 4)
  ].map((leg, i) => normalizeRecoveryItinerary({
    id: `direct_${leg.mode.toLowerCase()}_${leg.vehicleNumber || i}_${leg.fromCode}_${leg.toCode}`,
    type: 'direct',
    combinationPair: `${leg.mode.toLowerCase()}+only`,
    legs: [leg],
    totalDurationMin: leg.durationMin,
    worstProvenance: leg.provenance,
    provenance: leg.provenance,
    whyPicked: `Direct ${leg.mode.toLowerCase()} option from ${leg.fromCode || from} to ${leg.toCode || to} (0 transfers)`
  }, { passengers: pax, preferredTrainClass: classCode, travelDate, includeEstimatedFares })).filter(Boolean)

  // Partition incomplete regional-gateway airport itineraries OUT of complete combinations into `nearestAirportOptions`
  // General rule (BUG-002): routes ending/starting at an airport outside the requested city cluster without an
  // attached last-mile leg are never presented as complete door-to-door journeys.
  const completeAssembled = []
  const completeDirects = []
  const nearestAirportOptions = []

  const assessEndpointCompletion = (it) => {
    const legs = Array.isArray(it?.legs) && it.legs.length ? it.legs : [it?.leg1, it?.leg2].filter(Boolean)
    if (!legs.length || it.type === 'quota-extension') return { complete: true }
    const firstLeg = legs[0]
    const lastLeg = legs[legs.length - 1]
    const firstFrom = String(firstLeg?.fromCode || firstLeg?.fromStationCode || '').toUpperCase().trim()
    const lastTo = String(lastLeg?.toCode || lastLeg?.toStationCode || '').toUpperCase().trim()
    const oMatch = sameCityOrCluster(originRail, 'train', firstFrom, firstLeg?.mode || 'train', undefined, oCoords, firstLeg?.fromCoords || null)
    const dMatch = sameCityOrCluster(destRail, 'train', lastTo, lastLeg?.mode || 'train', undefined, dCoords, lastLeg?.toCoords || null)
    if (oMatch && dMatch) return { complete: true }

    const gapKind = !dMatch ? 'destination_gateway' : 'origin_gateway'
    const reqPlaceCode = !dMatch ? destRail : originRail
    const reqPlaceLabel = !dMatch ? to : from
    const apIata = !dMatch ? lastTo : firstFrom
    const reqCoords = !dMatch ? dCoords : oCoords
    const apObj = isHubAirport(apIata)
    const gwEntry = findGatewayEntry(reqPlaceLabel, apIata) || findGatewayEntry(reqPlaceCode, apIata)
    const havDist = (reqCoords && apObj?.coords) ? Math.round(haversineKm(reqCoords, apObj.coords)) : null
    const realDistKm = gwEntry?.roadDistanceKm ?? havDist
    return {
      complete: false,
      endpointGap: {
        kind: gapKind,
        airportIata: apIata,
        airportName: apObj?.name || apIata,
        airportCity: apObj?.city || apIata,
        targetPlace: reqPlaceLabel || reqPlaceCode,
        targetCode: reqPlaceCode,
        roadDistanceKm: gwEntry?.roadDistanceKm ?? null,
        haversineKm: havDist,
        displayDistanceKm: realDistKm,
        roadRoute: gwEntry?.roadRoute || null,
        onwardIncluded: false,
        notice: 'Onward travel not included',
        source: gwEntry?.source || apObj?.source || 'Airport coordinate master (distances in km)',
        sourceUrl: gwEntry?.sourceUrl || null,
        checkedAt: gwEntry?.checkedAt || '2026-12-14'
      }
    }
  }

  const strictHaltOnly = isStrictCommercialHaltOnly(strictCommercialHaltOnly)
  const haltAudit = await verifyCandidateItinerariesCommercialHalts(assembled, haltVerifierOpts || {})
  let noPassengerStopRemovedCount = 0
  let strictUnverifiedRemovedCount = 0
  const haltVerifiedAssembled = []
  for (const it of assembled) {
    if (it.hasVerifiedNoPassengerStop) {
      noPassengerStopRemovedCount += 1
      continue
    }
    if (strictHaltOnly && it.hasUnverifiedHalt) {
      strictUnverifiedRemovedCount += 1
      continue
    }
    haltVerifiedAssembled.push(it)
  }

  for (const it of haltVerifiedAssembled) {
    const chk = assessEndpointCompletion(it)
    if (chk.complete) completeAssembled.push(it)
    else nearestAirportOptions.push({ ...it, isNearestAirportFallback: true, onwardIncluded: false, endpointGap: chk.endpointGap })
  }
  for (const it of directItems) {
    const chk = assessEndpointCompletion(it)
    if (chk.complete) completeDirects.push(it)
    else nearestAirportOptions.push({ ...it, isNearestAirportFallback: true, onwardIncluded: false, endpointGap: chk.endpointGap })
  }

  // Enforce strict preferredMode BEFORE building rankedTiers & combinations (EF-MD-001)
  const rawAssembled = strictMode
    ? completeAssembled.filter((it) => matchesRequestedMode(it, preferredMode))
    : completeAssembled
  const rawDirects = strictMode
    ? completeDirects.filter((it) => matchesRequestedMode(it, preferredMode))
    : completeDirects
  const filteredNearestAirportOptions = strictMode
    ? nearestAirportOptions.filter((it) => matchesRequestedMode(it, preferredMode))
    : nearestAirportOptions
  const modeFilteredOutCount = (completeAssembled.length - rawAssembled.length) + (completeDirects.length - rawDirects.length)

  // Separate transfer combinations & direct routes, and rank with mode diversity + cascade confirmation!
  const stampedAssembled = rawAssembled.map((it) => ({ ...it, ...classifyItineraryConfirmation(it) }))
  const stampedDirects = rawDirects.map((it) => ({ ...it, ...classifyItineraryConfirmation(it) }))

  const demoteUnverified = (arr) => [
    ...arr.filter((x) => !x.hasUnverifiedHalt),
    ...arr.filter((x) => x.hasUnverifiedHalt)
  ]

  const allSortedRaw = (sortBy === 'fastest' || sortBy === 'cheapest') && String(urgency || 'Normal').toLowerCase() === 'normal'
    ? sortItineraries([...stampedAssembled, ...stampedDirects], sortBy, { preferredMode })
    : rankCascadeItineraries([...stampedAssembled, ...stampedDirects], { urgency, maxBudget })
  const allSorted = demoteUnverified(allSortedRaw)

  // Build diverse `rankedTiers`: pick top representatives across DISTINCT mode combinations first (no Train+Train lock-in!)
  // Condition 7: UNVERIFIED_HALT options may NEVER appear in Fastest, Cheapest, or Recommended picks.
  const rankedTiers = []
  const pickedIds = new Set()
  const pickedPairs = new Set()

  const tierLabels = ['Paisa Vasool (Best Value)', 'Emergency Express (Fastest)', 'Smart Balanced']

  const verifiedAssembled = stampedAssembled.filter((x) => !x.hasUnverifiedHalt)
  const verifiedDirects = stampedDirects.filter((x) => !x.hasUnverifiedHalt)

  // Pass 1: diversify across available combinationPairs (prioritizing Flight+Train, Train+Flight, Train+Bus, Bus+Train, etc. + Train+Train)
  const priorityByFastest = sortItineraries(verifiedAssembled, 'fastest')
  const priorityByCheapest = sortItineraries(verifiedAssembled, 'cheapest')
  const priorityByBest = rankCascadeItineraries(verifiedAssembled, { urgency, maxBudget })

  const pickNext = (pool, label, tierKey, allowSamePair = false) => {
    const found = pool.find((x) => !pickedIds.has(x.id) && (allowSamePair || !pickedPairs.has(x.combinationPair)))
      || pool.find((x) => !pickedIds.has(x.id))
    if (!found) return
    pickedIds.add(found.id)
    pickedPairs.add(found.combinationPair)
    rankedTiers.push({
      ...found,
      tier: tierKey,
      tierLabel: label
    })
  }

  // Ensure diverse non-rail multimodal options appear prominently whenever real Flight/Bus legs exist
  const nonTrainOnlyPool = priorityByBest.filter((x) => x.combinationPair !== 'train+train')
  pickNext(priorityByCheapest, tierLabels[0], 'paisa-vasool')
  pickNext(nonTrainOnlyPool.length ? nonTrainOnlyPool : priorityByFastest, tierLabels[1], 'emergency-express')
  pickNext(priorityByFastest, tierLabels[2], 'smart-balanced')
  for (const extra of [...nonTrainOnlyPool, ...verifiedDirects.filter((d) => d.combinationPair !== 'train+only'), ...priorityByBest]) {
    if (rankedTiers.length >= 6) break
    if (!pickedIds.has(extra.id) && !pickedPairs.has(extra.combinationPair)) {
      pickedIds.add(extra.id)
      pickedPairs.add(extra.combinationPair)
      rankedTiers.push({
        ...extra,
        tier: extra.combinationPair === 'flight+only' ? 'emergency-express' : 'smart-balanced',
        tierLabel: extra.combinationLabel
      })
    }
  }

  const availableCombinationPairs = [...new Set(allSorted.map((x) => x.combinationPair))]

  const stampedNearestAirportOptions = filteredNearestAirportOptions.map((it) => ({
    ...it,
    ...classifyItineraryConfirmation(it)
  }))

  return {
    ok: true,
    originCode: originRail,
    destCode: destRail,
    originAirport: originLocalAp?.iataCode || originAirports[0]?.iataCode || null,
    destAirport: destLocalAp?.iataCode || destAirports[0]?.iataCode || null,
    travelDate,
    passengers: pax,
    urgency,
    preferredMode,
    modeFilteredOutCount,
    emptyReason: allSorted.length === 0 && isSingleModeFilter
      ? `No ${canonicalMode}-only journeys found on this corridor. Try 'All' or 'Multimodal' to view combined train/bus/flight options.`
      : null,
    availableCombinationPairs,
    directRoutes: allowRail ? (railData?.directRoutes || []) : [],
    directCount: allowRail ? (railData?.directRoutes || []).length : 0,
    directFlightsCount: directFlights.length,
    directBusesCount: directBuses.length,
    allSplitRoutes: railData?.splitRoutes || [],
    feederSplitsCount: (railData?.feederSplits || []).length,
    splitRoutesCount: (railData?.splitRoutes || []).length,
    combinations: allSorted,
    nearestAirportOptions: stampedNearestAirportOptions.slice(0, 8),
    rankedTiers,
    haltVerificationSummary: {
      ...haltAudit.stats,
      strictCommercialHaltOnly: strictHaltOnly,
      noPassengerStopRemovedCount,
      strictUnverifiedRemovedCount
    }
  }
}
