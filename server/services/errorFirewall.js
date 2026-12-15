/**
 * Production Error Firewall & Telemetry Engine (CHG-03 / Design D1 & D2)
 * Extends pure D1 predicates (`shared/utils/itineraryFirewall.js`) with local GTFS
 * commercial halt & origin-date verification, corridor cross-track geometry,
 * endpoint cluster checks, Shadow Mode comparison, and per-error-code telemetry.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openGtfsDb } from './gtfsService.js'
import { getFeatureFlags } from '../config/featureFlags.js'
import { haversineKm, crossTrackKm, alongTrackFraction } from './corridorGeometry.js'
import {
  assembleStrictPricing,
  evaluatePureItineraryFirewall,
  buildDecision,
  todayIstYmd
} from '../../shared/utils/itineraryFirewall.js'
import { findGatewayEntry } from '../../shared/utils/airportGateways.js'
import { HALT_STATUS, UNVERIFIED_HALT_LABEL, isStrictCommercialHaltOnly } from './commercialHaltVerifier.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SHARED_DATA = path.resolve(__dirname, '../../shared/data')
const WEEKDAY_COLS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

let cachedGeo = null
function loadFirewallGeo() {
  if (cachedGeo) return cachedGeo
  const stations = new Map()
  const airports = new Map()
  const aliases = new Map()
  const clusters = new Map()
  const airportToPrimaryRail = new Map()

  try {
    const rawSt = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'stations.json'), 'utf8'))
    for (const s of rawSt) {
      const code = String(s.code || '').toUpperCase().trim()
      const lat = Number(s.latitude ?? s.lat)
      const lng = Number(s.longitude ?? s.lon)
      if (code && Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
        stations.set(code, { code, lat, lng, city: s.city || s.name || code, cityCluster: s.cityCluster || null })
      }
    }
  } catch {}

  try {
    const rawAp = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'airports.json'), 'utf8'))
    for (const a of rawAp) {
      const iata = String(a.iataCode || '').toUpperCase().trim()
      const lat = Number(a.latitude ?? a.lat)
      const lng = Number(a.longitude ?? a.lon)
      if (iata && Number.isFinite(lat) && Number.isFinite(lng)) {
        airports.set(iata, { code: iata, lat, lng, city: a.city || a.name || iata, cityCluster: a.cityCluster || null })
      }
    }
  } catch {}

  try {
    const rawAl = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'station_aliases.json'), 'utf8'))
    for (const a of rawAl) {
      const oldC = String(a.oldCode || a.old || '').toUpperCase().trim()
      const curC = String(a.currentCode || a.current || '').toUpperCase().trim()
      if (oldC && curC && oldC !== curC) aliases.set(oldC, curC)
    }
  } catch {}

  try {
    const rawCg = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'city_groups.json'), 'utf8'))
    for (const g of rawCg) {
      const primaryRail = String(g.primaryRail || g.railCodes?.[0] || '').toUpperCase().trim()
      const railCodes = [
        ...(Array.isArray(g.railCodes) ? g.railCodes : []),
        ...(Array.isArray(g.secondaryRailCodes) ? g.secondaryRailCodes : [])
      ].map((c) => String(c).toUpperCase().trim()).filter(Boolean)
      if (!railCodes.length) continue
      const set = new Set(railCodes)
      const primaryCoord = stations.get(primaryRail)
      for (const apRaw of (Array.isArray(g.airports) ? g.airports : [])) {
        const ap = String(apRaw || '').toUpperCase().trim()
        if (!ap) continue
        const apCoord = airports.get(ap)
        const stCoord = stations.get(ap)
        const nearPrimary = Boolean(apCoord && primaryCoord && haversineKm(apCoord, primaryCoord) <= 55)
        const stFarFromAp = Boolean(!stCoord || (apCoord && haversineKm(stCoord, apCoord) > 60))
        if (nearPrimary && stFarFromAp && primaryRail) {
          set.add(ap)
          airportToPrimaryRail.set(ap, primaryRail)
        }
      }
      for (const c of set) clusters.set(c, set)
    }
  } catch {}

  cachedGeo = { stations, airports, aliases, clusters, airportToPrimaryRail }
  return cachedGeo
}

function addDaysYmd(ymd, delta) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(delta || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

export function verifyGtfsRailLegTruth(trainNoRaw, fromRaw, toRaw, depDate) {
  const db = openGtfsDb()
  if (!db) return { known: false }

  const geo = loadFirewallGeo()
  const tn = String(trainNoRaw || '').replace(/\D/g, '').padStart(5, '0').slice(-5)
  const fCode = geo.aliases.get(String(fromRaw || '').toUpperCase()) || String(fromRaw || '').toUpperCase()
  const tCode = geo.aliases.get(String(toRaw || '').toUpperCase()) || String(toRaw || '').toUpperCase()
  if (!tn || tn === '00000' || !fCode || !tCode) return { known: false }

  const routes = db.prepare("SELECT route_id FROM routes WHERE feed_id='indian-railways' AND route_short_name=?").all(tn)
  if (!routes.length) return { known: false }

  let foundPair = false
  let foundCommercial = false
  let foundRunningOnDate = false
  let gtfsCalendarActive = false

  for (const rt of routes) {
    const trips = db.prepare("SELECT trip_id, service_id FROM trips WHERE feed_id='indian-railways' AND route_id=?").all(rt.route_id)
    for (const tr of trips) {
      const fRow = db.prepare("SELECT stop_sequence, departure_sec, arrival_sec, day_offset, COALESCE(pickup_type,0) AS ptype FROM stop_times WHERE feed_id='indian-railways' AND trip_id=? AND (master_code=? OR stop_id=?) LIMIT 1").get(tr.trip_id, fCode, fCode)
      const tRow = db.prepare("SELECT stop_sequence, arrival_sec, departure_sec, day_offset, COALESCE(drop_off_type,0) AS dtype FROM stop_times WHERE feed_id='indian-railways' AND trip_id=? AND (master_code=? OR stop_id=?) LIMIT 1").get(tr.trip_id, tCode, tCode)
      if (!fRow || !tRow || fRow.stop_sequence >= tRow.stop_sequence) continue
      foundPair = true
      if (Number(fRow.ptype) !== 1 && Number(tRow.dtype) !== 1) foundCommercial = true

      if (/^\d{4}-\d{2}-\d{2}$/.test(String(depDate || ''))) {
        const depSec = fRow.departure_sec ?? fRow.arrival_sec
        const dayOff = Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : Math.floor((depSec || 0) / 86400)
        const originYmd = addDaysYmd(depDate, -dayOff)
        const ymdComp = originYmd.replace(/-/g, '')
        const cal = db.prepare("SELECT * FROM calendar WHERE feed_id='indian-railways' AND service_id=?").get(tr.service_id)
        if (cal) {
          const dt = new Date(`${originYmd}T00:00:00Z`)
          const wd = cal[WEEKDAY_COLS[dt.getUTCDay()]] === 1
          const inWindow = ymdComp >= cal.start_date && ymdComp <= cal.end_date
          if (inWindow) gtfsCalendarActive = true
          if (wd) foundRunningOnDate = true
        }
      }
    }
  }

  return { known: true, foundPair, foundCommercial, foundRunningOnDate, gtfsCalendarActive }
}

function getNodeCoords(code, modeHint, geo) {
  const c = String(code || '').toUpperCase().trim()
  if (!c) return null
  const canon = geo.aliases.get(c) || c
  if (String(modeHint || '').toLowerCase() === 'flight') {
    return geo.airports.get(c) || geo.stations.get(canon) || null
  }
  const railHint = geo.airportToPrimaryRail?.get(canon)
  if (railHint && geo.stations.has(railHint)) {
    return geo.stations.get(railHint)
  }
  return geo.stations.get(canon) || geo.airports.get(c) || null
}

function normalizeCodeToken(raw = '') {
  const s = String(raw || '').trim()
  const paren = s.match(/\(([A-Za-z0-9_-]{2,15})\)/)?.[1]
  return (paren || s).toUpperCase().trim()
}

export function sameCityOrCluster(codeA, modeA, codeB, modeB, geo = loadFirewallGeo(), fallbackCoordA = null, fallbackCoordB = null) {
  const a = normalizeCodeToken(codeA)
  const b = normalizeCodeToken(codeB)
  if (!a || !b) return true
  const ca = geo.aliases.get(a) || a
  const cb = geo.aliases.get(b) || b
  if (ca === cb) return true
  const setA = geo.clusters.get(ca)
  if (setA && setA.has(cb)) return true

  const mA = String(modeA || '').toLowerCase()
  const mB = String(modeB || '').toLowerCase()
  if (mA === 'flight' || mB === 'flight') {
    const placeCode = mA === 'flight' ? b : a
    const airportCode = mA === 'flight' ? a : b
    const gw = findGatewayEntry(placeCode, airportCode)
    if (gw) return Boolean(gw.sameCity)
  }

  const coordA = getNodeCoords(ca, modeA, geo) || fallbackCoordA
  const coordB = getNodeCoords(cb, modeB, geo) || fallbackCoordB
  if (coordA && coordB && coordA.cityCluster && coordB.cityCluster) {
    if (coordA.cityCluster.toLowerCase() === coordB.cityCluster.toLowerCase()) {
      return true
    }
  }
  // Surface GTFS bus stand IDs (e.g. TGSRTC/KSRTC terminal stop_ids within city bounds <= 40 km)
  if ((mA === 'bus' || mB === 'bus') && coordA && coordB) {
    const dKm = haversineKm(coordA, coordB)
    if (dKm !== null && dKm <= 40) return true
  }
  return false
}

// In-memory counters for `/api/providers` & Shadow Mode observability
const TELEMETRY = {
  totalEvaluated: 0,
  totalPassed: 0,
  totalLabeled: 0,
  totalDropped: 0,
  dropsByCode: Object.create(null),
  labelsByCode: Object.create(null),
  byModePair: Object.create(null),
  shadowDiffs: { runs: 0, oldOnlyCount: 0, newOnlyCount: 0, lastDiffAt: null }
}

export function recordFirewallTelemetry({ decision, findings = [], modePair = 'unknown' }) {
  TELEMETRY.totalEvaluated += 1
  if (decision === 'DROP') TELEMETRY.totalDropped += 1
  else if (decision === 'LABEL') TELEMETRY.totalLabeled += 1
  else TELEMETRY.totalPassed += 1

  const pairKey = String(modePair || 'unknown').toLowerCase()
  if (!TELEMETRY.byModePair[pairKey]) {
    TELEMETRY.byModePair[pairKey] = { evaluated: 0, passed: 0, labeled: 0, dropped: 0 }
  }
  TELEMETRY.byModePair[pairKey].evaluated += 1
  if (decision === 'DROP') TELEMETRY.byModePair[pairKey].dropped += 1
  else if (decision === 'LABEL') TELEMETRY.byModePair[pairKey].labeled += 1
  else TELEMETRY.byModePair[pairKey].passed += 1

  for (const f of findings) {
    if (f.severity === 'HARD') {
      TELEMETRY.dropsByCode[f.code] = (TELEMETRY.dropsByCode[f.code] || 0) + 1
    } else {
      TELEMETRY.labelsByCode[f.code] = (TELEMETRY.labelsByCode[f.code] || 0) + 1
    }
  }
}

export function recordShadowModeDiff({ oldCount = 0, newCount = 0, oldIds = [], newIds = [] } = {}) {
  const oldSet = new Set(oldIds)
  const newSet = new Set(newIds)
  const oldOnly = [...oldSet].filter((id) => !newSet.has(id)).length
  const newOnly = [...newSet].filter((id) => !oldSet.has(id)).length
  TELEMETRY.shadowDiffs.runs += 1
  TELEMETRY.shadowDiffs.oldOnlyCount += oldOnly || Math.max(0, oldCount - newCount)
  TELEMETRY.shadowDiffs.newOnlyCount += newOnly || Math.max(0, newCount - oldCount)
  TELEMETRY.shadowDiffs.lastDiffAt = new Date().toISOString()
}

export function getFirewallTelemetrySnapshot() {
  return {
    totalEvaluated: TELEMETRY.totalEvaluated,
    totalPassed: TELEMETRY.totalPassed,
    totalLabeled: TELEMETRY.totalLabeled,
    totalDropped: TELEMETRY.totalDropped,
    dropsByCode: { ...TELEMETRY.dropsByCode },
    labelsByCode: { ...TELEMETRY.labelsByCode },
    byModePair: JSON.parse(JSON.stringify(TELEMETRY.byModePair)),
    shadowDiffs: { ...TELEMETRY.shadowDiffs }
  }
}

export function resetFirewallTelemetryForTests() {
  TELEMETRY.totalEvaluated = 0
  TELEMETRY.totalPassed = 0
  TELEMETRY.totalLabeled = 0
  TELEMETRY.totalDropped = 0
  TELEMETRY.dropsByCode = Object.create(null)
  TELEMETRY.labelsByCode = Object.create(null)
  TELEMETRY.byModePair = Object.create(null)
  TELEMETRY.shadowDiffs = { runs: 0, oldOnlyCount: 0, newOnlyCount: 0, lastDiffAt: null }
}

/**
 * Evaluates a single itinerary through ALL pure + GTFS + Geometric Error Firewall checks.
 */
export function evaluateServerItineraryFirewall(itinerary, {
  requestedOrigin = '',
  requestedDest = '',
  requestedMode = 'All',
  todayYmd = todayIstYmd(),
  isProd = false,
  seenSignatures = null,
  includeEstimatedFares = false,
  allowLegacyTimetableFallback = true,
  allowUnpricedSoftLabels = true,
  allowNearestAirportFallback = false,
  strictCommercialHaltOnly = isStrictCommercialHaltOnly()
} = {}) {
  const pure = evaluatePureItineraryFirewall(itinerary, {
    requestedMode,
    todayYmd,
    isProd,
    seenSignatures,
    includeEstimatedFares
  })
  const findings = [...pure.findings]
  const push = (code, severity, action, detail) => findings.push({ code, severity, action, detail })
  const geo = loadFirewallGeo()

  const legs = Array.isArray(itinerary?.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary?.leg1, itinerary?.leg2].filter(Boolean)

  for (let i = 0; i < legs.length; i++) {
    const l = legs[i]
    const mode = String(l.mode || l.type || '').trim().toLowerCase()
    const vNum = String(l.vehicleNumber || l.trainNumber || l.code || l.service || '').trim()
    const fCode = String(l.fromCode || l.fromStationCode || '').toUpperCase().trim()
    const tCode = String(l.toCode || l.toStationCode || '').toUpperCase().trim()
    const depDate = String(l.departureDate || l.depDate || '').slice(0, 10)
    const provStr = String(typeof l.provenance === 'object' ? (l.provenance?.source || l.source || '') : (l.provenance || l.source || '')).toUpperCase()

    if (mode === 'train' && vNum && fCode && tCode) {
      if (l.haltVerificationStatus === HALT_STATUS.VERIFIED_NO_PASSENGER_STOP) {
        push('EF-HL-001', 'HARD', 'DROP', l.haltReason || `Train ${vNum} has no passenger halt at ${fCode}/${tCode}`)
      } else if (l.haltVerificationStatus === HALT_STATUS.UNVERIFIED_HALT) {
        if (strictCommercialHaltOnly) {
          push('EF-HL-002', 'HARD', 'DROP', `Strict mode: unverified commercial halt on train ${vNum} (${fCode}->${tCode})`)
        } else {
          push('EF-HL-003', 'SOFT', 'LABEL', l.haltWarning || UNVERIFIED_HALT_LABEL)
        }
      }
      if (!allowLegacyTimetableFallback && provStr === 'TIMETABLE') {
        push('EF-PR-001', 'HARD', 'DROP', `Legacy TIMETABLE blocked by config on train ${vNum}`)
      }
      const gt = verifyGtfsRailLegTruth(vNum, fCode, tCode, depDate)
      if (gt.known) {
        if (!gt.foundPair || !gt.foundCommercial) {
          if (provStr === 'TIMETABLE' || provStr === 'GTFS_STATIC') {
            push('EF-TR-002', 'HARD', 'DROP', `Train ${vNum} stop pair ${fCode}->${tCode} has no commercial halt in GTFS`)
          } else {
            push('EF-TR-002', 'SOFT', 'LABEL', `API train ${vNum} ${fCode}->${tCode} commercial halt unconfirmed in local GTFS`)
          }
        } else if (depDate && !gt.foundRunningOnDate) {
          if (provStr === 'TIMETABLE' || provStr === 'GTFS_STATIC') {
            push('EF-TR-003', 'HARD', 'DROP', `Train ${vNum} does not operate on origin-shifted date for ${depDate}`)
          } else {
            push('EF-TR-003', 'SOFT', 'LABEL', `API train ${vNum} weekday pattern differs from static GTFS on ${depDate}`)
          }
        } else if (!gt.gtfsCalendarActive && (provStr === 'GTFS_STATIC' || provStr === 'TIMETABLE')) {
          push('EF-PR-002', 'SOFT', 'LABEL', `Train ${vNum} uses weekday schedule pattern beyond GTFS end_date — verify IRCTC running status`)
        }
      }
    }

    if (!allowUnpricedSoftLabels && (l.fare === null || l.fare === undefined || Number(l.fare) <= 0)) {
      push('EF-FR-002', 'HARD', 'DROP', `Unpriced leg dropped per strict policy (${vNum})`)
    }
  }

  // EF-GE-001 Corridor Detour, Cumulative Path, Monotonicity & Cycle bounds on multi-leg (2-leg & 3+ leg) journeys
  if (requestedOrigin && requestedDest && legs.length >= 2) {
    const firstMode = String(legs[0]?.mode || '').toLowerCase()
    const lastMode = String(legs[legs.length - 1]?.mode || '').toLowerCase()
    const hasFlightLeg = legs.some((l) => String(l?.mode || '').toLowerCase() === 'flight')
    const oC = getNodeCoords(requestedOrigin, firstMode, geo)
    const dC = getNodeCoords(requestedDest, lastMode, geo)
    if (oC && dC) {
      const dOD = haversineKm(oC, dC)
      if (dOD > 100) {
        let prevCoord = oC
        let prevProj = -0.15
        let cumulativeKm = 0
        const maxHubDetour = legs.length >= 3 ? 1.32 : 1.28
        const maxHubXtdFactor = hasFlightLeg ? 0.29 : (legs.length >= 3 ? 0.24 : 0.22)

        for (let hi = 0; hi < legs.length - 1; hi++) {
          const hCode = String((legs.length === 2 && itinerary.hubCode) || legs[hi]?.toCode || '').toUpperCase().trim()
          const hMode = (String(legs[hi]?.mode || '').toLowerCase() === 'flight' || String(legs[hi + 1]?.mode || '').toLowerCase() === 'flight')
            ? 'flight'
            : 'train'
          const hC = getNodeCoords(hCode, hMode, geo) || legs[hi]?.toCoords || legs[hi + 1]?.fromCoords
          if (!hC) continue

          const d1 = haversineKm(oC, hC)
          const d2 = haversineKm(hC, dC)
          const hopKm = haversineKm(prevCoord, hC) || 0
          cumulativeKm += hopKm
          prevCoord = hC

          if (d1 && d2) {
            const ratio = (d1 + d2) / dOD
            const xtdKm = crossTrackKm(oC, hC, dC)
            const maxXtd = Math.max(legs.length >= 3 ? 140 : 120, maxHubXtdFactor * dOD)
            if (ratio > maxHubDetour || (dOD > 250 && xtdKm > maxXtd)) {
              push('EF-GE-001', 'HARD', 'DROP', `Absurd detour via ${hCode}: ratio=${ratio.toFixed(2)}, crossTrack=${Math.round(xtdKm)}km`)
            }
          }
          if (legs.length >= 3) {
            const proj = alongTrackFraction(oC, hC, dC, dOD)
            if (proj < prevProj - 0.05 || proj < -0.05 || proj > 1.05) {
              push('EF-GE-001', 'HARD', 'DROP', `Non-monotonic/backtracking hub ${hCode} (proj=${proj.toFixed(2)} vs prev=${prevProj.toFixed(2)})`)
            }
            prevProj = Math.max(prevProj, proj)
          }
        }
        if (legs.length >= 3) {
          cumulativeKm += (haversineKm(prevCoord, dC) || 0)
          const cumRatio = cumulativeKm / dOD
          if (dOD > 150 && cumRatio > 1.35) {
            push('EF-GE-001', 'HARD', 'DROP', `Cumulative 3-leg detour ratio=${cumRatio.toFixed(2)} exceeds 1.35`)
          }
        }
      }
    }
  }

  // EF-GE-003 Endpoint swap / Quota extension / Nearest-airport incomplete boundary
  if (itinerary.isNearestAirportFallback && !allowNearestAirportFallback) {
    push('EF-GE-003', 'HARD', 'DROP', 'Incomplete nearest-airport gateway option excluded from complete routes')
  }
  if (requestedOrigin && requestedDest && legs.length >= 1) {
    const firstLeg = legs[0]
    const lastLeg = legs[legs.length - 1]
    const firstFrom = String(firstLeg?.fromCode || firstLeg?.fromStationCode || '').toUpperCase().trim()
    const lastTo = String(lastLeg?.toCode || lastLeg?.toStationCode || '').toUpperCase().trim()
    const isQuotaExt = itinerary.type === 'quota-extension'
    const oMatch = sameCityOrCluster(requestedOrigin, 'train', firstFrom, firstLeg?.mode || 'train', geo, null, firstLeg?.fromCoords || null)
    const dMatch = sameCityOrCluster(requestedDest, 'train', lastTo, lastLeg?.mode || 'train', geo, null, lastLeg?.toCoords || null)
    if (!oMatch || !dMatch) {
      if (itinerary.isNearestAirportFallback && allowNearestAirportFallback) {
        push('EF-GE-003', 'SOFT', 'LABEL', `Nearest airport option (${firstFrom}..${lastTo} vs ${requestedOrigin}..${requestedDest}): onward travel not included`)
      } else if (!isQuotaExt) {
        push('EF-GE-003', 'HARD', 'DROP', `Unlabelled endpoint mismatch (${firstFrom}..${lastTo} vs ${requestedOrigin}..${requestedDest})`)
      } else {
        push('EF-GE-003', 'SOFT', 'LABEL', `Quota-extension endpoint shifted (${firstFrom}..${lastTo}); update boarding point >=24h prior`)
      }
    } else if ((firstFrom && firstFrom !== String(requestedOrigin).toUpperCase()) || (lastTo && lastTo !== String(requestedDest).toUpperCase())) {
      push('EF-GE-003', 'SOFT', 'LABEL', `Cluster terminal (${firstFrom} -> ${lastTo}) near requested (${requestedOrigin} -> ${requestedDest})`)
    }
  }

  return buildDecision(findings)
}

/**
 * Runs Stage 7 Final Error Firewall over an array of itineraries cleanly.
 * Supports `enforce` (default), `shadow` (logs only, passes items), or `off`.
 */
export function runFinalErrorFirewall(itineraries = [], ctx = {}) {
  const flags = getFeatureFlags(ctx.envOverride)
  const mode = flags.errorFirewallMode

  if (mode === 'off') {
    return {
      mode: 'off',
      passed: Array.isArray(itineraries) ? itineraries : [],
      dropped: [],
      stats: { evaluated: (itineraries || []).length, passed: (itineraries || []).length, labeled: 0, dropped: 0, dropsByCode: {}, labelsByCode: {} }
    }
  }

  const seenSignatures = new Set()
  const passed = []
  const dropped = []
  const dropsByCode = {}
  const labelsByCode = {}
  let labeledCount = 0

  for (const rawItem of itineraries || []) {
    const repaired = assembleStrictPricing(rawItem, ctx.passengers)
    const res = evaluateServerItineraryFirewall(repaired, {
      ...ctx,
      allowNearestAirportFallback: Boolean(ctx.allowNearestAirportFallback),
      seenSignatures,
      allowLegacyTimetableFallback: flags.allowLegacyTimetableFallback,
      allowUnpricedSoftLabels: flags.allowUnpricedSoftLabels,
      strictCommercialHaltOnly: ctx.strictCommercialHaltOnly
    })

    const modePair = repaired.combinationPair || 'unknown'
    recordFirewallTelemetry({ decision: res.decision, findings: res.findings, modePair })

    for (const f of res.findings) {
      if (f.severity === 'HARD') dropsByCode[f.code] = (dropsByCode[f.code] || 0) + 1
      else labelsByCode[f.code] = (labelsByCode[f.code] || 0) + 1
    }

    if (res.decision === 'DROP') {
      dropped.push({ id: repaired.id, combinationPair: modePair, findings: res.hardFindings })
      if (mode === 'shadow') {
        passed.push({
          ...repaired,
          firewallStatus: 'SHADOW_WOULD_DROP',
          firewallShadowDrops: res.hardFindings,
          firewallLabels: res.softFindings.map((f) => ({ code: f.code, detail: f.detail }))
        })
      }
      continue
    }

    if (res.decision === 'LABEL') labeledCount += 1
    passed.push({
      ...repaired,
      firewallStatus: res.decision,
      firewallLabels: res.softFindings.map((f) => ({ code: f.code, detail: f.detail }))
    })
  }

  return {
    mode,
    passed,
    dropped,
    stats: {
      evaluated: (itineraries || []).length,
      passed: passed.length - (mode === 'shadow' ? dropped.length : 0),
      labeled: labeledCount,
      dropped: dropped.length,
      dropsByCode,
      labelsByCode
    }
  }
}
