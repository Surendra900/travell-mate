/**
 * Deterministic RAPTOR Public Transit Engine (R1a, R1b, R1d, R1f, R1g, R1h)
 * Round-Based Public Transit Routing over precomputed CSR binary timetable graph (`raptor_csr.bin`)
 * with spatial grid indexing, canonical cluster & alias resolution, strict geometric corridor pruning,
 * Pareto dominance ranking, distinct multi-hub tiers, and direct-first precedence.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTransitResolver } from '../../shared/utils/stationResolver.js'
import { getMinimumConnectionTime, isOvernightTime } from '../config/connectionTimes.js'
import { evaluateConnectionReliability, RISK_LEVELS } from '../config/reliabilityModel.js'
import { isModePairEnabled } from '../config/featureFlags.js'
import {
  haversineKm,
  crossTrackKm,
  alongTrackFraction,
  validateCorridorHub,
  estimateSegmentRailDistanceKm,
  estimateRailFareInr,
  calculateTransferMissRisk
} from './corridorGeometry.js'
import {
  getAvailableTrainClasses,
  inferTrainOperator,
  pickDefaultClassForTrain
} from './trainClassCatalog.js'
import {
  verifyGtfsLeg,
  findDirectGtfsTrips,
  findDestinationFeederStations
} from './gtfsService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../../shared/data')

let GRAPH = null

function addIsoDays(isoDate, deltaDays = 0) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return String(isoDate || '')
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

/**
 * Cross-checks a candidate timetable leg against the 2026 India_GTFS SQLite schedule.
 * Rejects stale 2016 trains whose commercial stop or running day fails on `date`,
 * and upgrades dep/arr times + dayOffset to the 2026 schedule when present in GTFS.
 */
function verifyAndRefreshRailLeg({
  trainNumber,
  trainName,
  fromCode,
  toCode,
  date,
  depAbs,
  arrAbs,
  durMin
}) {
  const gtfs = verifyGtfsLeg({ trainNumber, fromCode, toCode, date })
  if (gtfs?.knownInGtfs) {
    if (!gtfs.commercialStopValid || !gtfs.runsOnWeekday || (!gtfs.gtfsWindowExpired && !gtfs.runsOnDate)) {
      return null
    }
    const refDepMod = parseTimeToMinutes(gtfs.depTime) ?? (((depAbs % 1440) + 1440) % 1440)
    const refDurMin = Number(gtfs.durMin) || durMin
    const refArrAbs = refDepMod + refDurMin
    const dayOffset = gtfs.dayOffset ?? Math.max(0, Math.floor(refArrAbs / 1440))
    return {
      trainName: gtfs.trainName || trainName,
      depAbs: refDepMod,
      arrAbs: refArrAbs,
      durMin: refDurMin,
      departureDate: gtfs.depDate || date,
      arrivalDate: gtfs.arrDate || addIsoDays(date, dayOffset),
      dayOffset,
      provenance: 'TIMETABLE',
      scheduleSource: gtfs.inWindow ? 'GTFS_STATIC' : 'TIMETABLE',
      gtfsVerified: true
    }
  }

  const depMod = ((depAbs % 1440) + 1440) % 1440
  const safeDur = Number(durMin) || Math.max(1, (arrAbs ?? depAbs) - depAbs)
  const relArrAbs = depMod + safeDur
  const dayOffset = Math.max(0, Math.floor(relArrAbs / 1440))
  return {
    trainName,
    depAbs: depMod,
    arrAbs: relArrAbs,
    durMin: safeDur,
    departureDate: date,
    arrivalDate: addIsoDays(date, dayOffset),
    dayOffset,
    provenance: 'TIMETABLE',
    gtfsVerified: false
  }
}

export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null
  const match = String(timeStr).trim().match(/(\d{1,2})[:.](\d{2})/)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  if (h > 23 || m > 59) return null
  return h * 60 + m
}

export function formatMinutesToTime(minutes) {
  if (!Number.isFinite(minutes)) return '00:00'
  const norm = ((Math.round(minutes) % 1440) + 1440) % 1440
  const h = String(Math.floor(norm / 60)).padStart(2, '0')
  const m = String(norm % 60).padStart(2, '0')
  return `${h}:${m}`
}

export function formatDurationHoursMinutes(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m'
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date())
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return `${map.year}-${map.month}-${map.day}`
}

export function resolveTravelDate(dateStr) {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())) {
    return String(dateStr).trim()
  }
  return todayInIndia()
}

export function loadRaptorGraph() {
  if (GRAPH) return GRAPH

  const metaPath = path.join(DATA_DIR, 'raptor_meta.json')
  const binPath = path.join(DATA_DIR, 'raptor_csr.bin')
  if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) {
    throw new Error('RAPTOR CSR index missing. Run node data/etl/buildRoutingIndex.mjs first.')
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
  const binBuf = fs.readFileSync(binPath)
  const useU32 = meta.csrFormat === 'uint32' || Number(meta.csrBytesPerWord) === 4
  const u16 = useU32
    ? new Uint32Array(binBuf.buffer, binBuf.byteOffset, Math.floor(binBuf.byteLength / 4))
    : new Uint16Array(binBuf.buffer, binBuf.byteOffset, Math.floor(binBuf.byteLength / 2))

  const stationHitsBase = meta.totalStops * 3
  const stationByCode = new Map()
  const stationByIdx = meta.stations
  const stationCoords = new Map()
  const stationTrainCounts = new Map()
  const codeEquivalents = new Map()
  const codeToCluster = new Map()
  const oldCodeToCurrent = new Map()
  const stationsForResolver = []

  for (let i = 0; i < meta.stations.length; i++) {
    const [code, name, city, lat, lng, cluster, isJunction, active] = meta.stations[i]
    stationByCode.set(code, i)
    if (lat !== null && lng !== null) {
      stationCoords.set(code, { lat, lng })
    }
    const hitCount = (meta.stationOffsets[i + 1] || 0) - (meta.stationOffsets[i] || 0)
    stationTrainCounts.set(code, hitCount)
    if (cluster) codeToCluster.set(code, cluster)
    stationsForResolver.push({
      code,
      name,
      city,
      latitude: lat,
      longitude: lng,
      cityCluster: cluster,
      isJunction: Boolean(isJunction),
      passengerStation: Boolean(active)
    })
  }

  for (const grp of meta.cityGroups || []) {
    const codes = (grp.railCodes || []).map((c) => c.toUpperCase())
    for (const c of codes) {
      codeEquivalents.set(c, [...new Set([c, ...codes])])
    }
  }
  for (const al of meta.aliases || []) {
    const oldC = String(al.oldCode || '').toUpperCase()
    const curC = String(al.currentCode || '').toUpperCase()
    if (!oldC || !curC) continue
    if (oldC !== curC) oldCodeToCurrent.set(oldC, curC)
    const merged = [...new Set([...(codeEquivalents.get(curC) || [curC]), ...(codeEquivalents.get(oldC) || [oldC]), oldC, curC])]
    codeEquivalents.set(curC, merged)
    codeEquivalents.set(oldC, merged)
  }

  let airports = []
  try {
    airports = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'airports.json'), 'utf8'))
  } catch {}

  const resolver = createTransitResolver({
    stations: stationsForResolver,
    cityGroups: meta.cityGroups || [],
    aliases: meta.aliases || [],
    airports
  })

  GRAPH = {
    meta,
    u16,
    stationHitsBase,
    stationByCode,
    stationByIdx,
    stationCoords,
    stationTrainCounts,
    codeEquivalents,
    codeToCluster,
    oldCodeToCurrent,
    airports,
    resolver
  }
  return GRAPH
}

export function canonicalRailCode(code = '') {
  const up = String(code || '').toUpperCase().trim()
  if (!up) return ''
  const g = loadRaptorGraph()
  return g.oldCodeToCurrent.get(up) || up
}

try {
  loadRaptorGraph()
} catch {}

const CITY_CANONICAL_RAIL = {
  mumbai: 'MMCT',
  bombay: 'MMCT',
  delhi: 'NDLS',
  'new delhi': 'NDLS',
  chennai: 'MAS',
  madras: 'MAS',
  kolkata: 'HWH',
  calcutta: 'HWH',
  bengaluru: 'SBC',
  bangalore: 'SBC',
  hyderabad: 'SC',
  patna: 'PNBE',
  kanpur: 'CNB'
}

// Metro city names and airport/city IATA codes (prevents bare 'DEL'/'BOM'/'MAA'/'BLR'/'PNQ' from resolving to distant rural halts)
const METRO_IATA_TO_PRIMARY_RAIL = {
  DEL: 'NDLS', BOM: 'CSMT', MAA: 'MAS', BLR: 'SBC', PNQ: 'PUNE',
  HYD: 'SC', CCU: 'HWH', AMD: 'ADI', PAT: 'PNBE', COK: 'ERS',
  VTZ: 'VSKP', VGA: 'BZA', NAG: 'NGP', IDR: 'INDB', DIB: 'DBRG',
  KNU: 'CNB', GOX: 'MAO', GOP: 'GKP', VNS: 'BSB', BBI: 'BBS',
  CJB: 'CBE', IXM: 'MDU', TRV: 'TVC', IXE: 'MAQ', IXD: 'PRYJ',
  BHO: 'BPL', IXR: 'RNC', STV: 'ST', TIR: 'TPTY', IXC: 'CDG',
  ATQ: 'ASR', GAU: 'GHY'
}

export function resolveStationCode(input = '') {
  if (!input) return null
  const trimmed = String(input).trim()
  if (!trimmed) return null
  const g = loadRaptorGraph()
  const upper = trimmed.toUpperCase()
  if (METRO_IATA_TO_PRIMARY_RAIL[upper]) return METRO_IATA_TO_PRIMARY_RAIL[upper]
  const lower = trimmed.toLowerCase()
  if (CITY_CANONICAL_RAIL[lower]) return CITY_CANONICAL_RAIL[lower]
  // Ultra-fast O(1) exact station code shortcut before running fuzzy scoring
  if (g.stationByCode.has(upper)) return upper
  const res = g.resolver.resolveStation(trimmed)
  return res?.code || upper
}

export function expandSearchCodes(code, includeCluster = true) {
  const g = loadRaptorGraph()
  const up = String(code || '').toUpperCase()
  if (!up) return []
  const equiv = g.codeEquivalents.get(up)
  if (includeCluster && equiv && equiv.length > 0) return equiv
  return [up]
}

function getStopTuple(g, globalStopOffset) {
  const idx = globalStopOffset * 3
  return {
    stIdx: g.u16[idx],
    arrMin: g.u16[idx + 1] > 0 ? g.u16[idx + 1] - 1 : null,
    depMin: g.u16[idx + 2] > 0 ? g.u16[idx + 2] - 1 : null
  }
}

export function findDirectTimetableRoutes({
  from,
  to,
  date,
  classCode = '3A',
  deepLinkFn,
  includeEstimatedFares = true
} = {}) {
  const g = loadRaptorGraph()
  const fromCode = resolveStationCode(from)
  const toCode = resolveStationCode(to)
  if (!fromCode || !toCode || fromCode === toCode) return []
  if (!g.stationByCode.has(fromCode) || !g.stationByCode.has(toCode)) return []

  const originCluster = g.codeToCluster.get(fromCode) || fromCode
  const destCluster = g.codeToCluster.get(toCode) || toCode
  // Reject intra-city metro terminal pairs (e.g. NDLS -> NZM, CSMT -> LTT) instead of listing long-distance trunk trains
  if (originCluster === destCluster) return []

  const travelDate = resolveTravelDate(date)
  const originIndices = expandSearchCodes(fromCode, true).map((c) => g.stationByCode.get(c)).filter((i) => i !== undefined)
  const destIndices = expandSearchCodes(toCode, true).map((c) => g.stationByCode.get(c)).filter((i) => i !== undefined)
  if (!originIndices.length || !destIndices.length) return []

  const { stationOffsets, trainOffsets, trains, stations } = g.meta
  // Fast O(1) intersection over destination trains (avoids scanning intermediate stops of non-reaching trains)
  const destTrainMap = new Map()
  for (const dIdx of destIndices) {
    const dHitStart = stationOffsets[dIdx]
    const dHitEnd = stationOffsets[dIdx + 1]
    const dCode = stations[dIdx][0]
    for (let h = dHitStart; h < dHitEnd; h++) {
      const hPtr = g.stationHitsBase + h * 2
      const trainIdx = g.u16[hPtr]
      const alPos = g.u16[hPtr + 1]
      const tStart = trainOffsets[trainIdx]
      const alStop = getStopTuple(g, tStart + alPos)
      const arrAbs = alStop.arrMin ?? alStop.depMin
      if (arrAbs === null) continue
      if (!destTrainMap.has(trainIdx)) destTrainMap.set(trainIdx, [])
      destTrainMap.get(trainIdx).push({ alPos, arrAbs, dCode })
    }
  }

  const results = []
  const seenTrains = new Set()

  for (const oIdx of originIndices) {
    const hitStart = stationOffsets[oIdx]
    const hitEnd = stationOffsets[oIdx + 1]
    const oCode = stations[oIdx][0]
    const oCoords = g.stationCoords.get(oCode)

    for (let h = hitStart; h < hitEnd; h++) {
      const hPtr = g.stationHitsBase + h * 2
      const trainIdx = g.u16[hPtr]
      if (seenTrains.has(trainIdx)) continue
      const destHits = destTrainMap.get(trainIdx)
      if (!destHits) continue

      const boardPos = g.u16[hPtr + 1]
      const tr = trains[trainIdx]
      const tStart = trainOffsets[trainIdx]
      const boardStop = getStopTuple(g, tStart + boardPos)
      const depAbs = boardStop.depMin ?? boardStop.arrMin
      if (depAbs === null) continue

      const bestDh =
        destHits.find((dh) => dh.dCode === toCode && dh.alPos > boardPos && dh.arrAbs > depAbs) ||
        destHits.find((dh) => dh.alPos > boardPos && dh.arrAbs > depAbs)
      if (bestDh) {
        const rawArrAbs = bestDh.arrAbs
        const rawDurationMin = rawArrAbs - depAbs
        const dCode = bestDh.dCode
        const verified = verifyAndRefreshRailLeg({
          trainNumber: tr[0],
          trainName: tr[1],
          fromCode: oCode,
          toCode: dCode,
          date: travelDate,
          depAbs,
          arrAbs: rawArrAbs,
          durMin: rawDurationMin
        })
        if (!verified) continue

        seenTrains.add(trainIdx)
        const durationMin = verified.durMin
        const vDepAbs = verified.depAbs
        const vArrAbs = verified.arrAbs
        const dCoords = g.stationCoords.get(dCode)
        const segDistKm = estimateSegmentRailDistanceKm(oCoords, dCoords, tr[3])
        const estFare = includeEstimatedFares ? estimateRailFareInr(segDistKm, tr[2], classCode) : null
        const departTime = formatMinutesToTime(vDepAbs)
        const arriveTime = formatMinutesToTime(vArrAbs)
        const tEnd = (trainOffsets[trainIdx + 1] ?? tStart + 1) - 1
        const origTuple = getStopTuple(g, tStart)
        const destTuple = getStopTuple(g, Math.max(tStart, tEnd))
        const origStation = stations[origTuple.stIdx] || []
        const destStation = stations[destTuple.stIdx] || []
        const stopsBetween = []
        const boardDay = Math.floor(depAbs / 1440)
        for (let p = boardPos; p <= bestDh.alPos; p++) {
          const stTup = getStopTuple(g, tStart + p)
          const stMeta = stations[stTup.stIdx] || []
          const refMin = stTup.depMin ?? stTup.arrMin
          const relDay = refMin !== null ? Math.max(0, Math.floor(refMin / 1440) - boardDay) : 0
          stopsBetween.push({
            code: stMeta[0] || '',
            name: stMeta[1] || stMeta[0] || '',
            arr: stTup.arrMin !== null ? formatMinutesToTime(stTup.arrMin) : null,
            dep: stTup.depMin !== null ? formatMinutesToTime(stTup.depMin) : null,
            dayOffset: relDay
          })
        }
        const bookingUrl = deepLinkFn
          ? deepLinkFn('train', { fromCode: oCode, toCode: dCode, date: travelDate })
          : `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${oCode}&toStationCode=${dCode}&date=${travelDate}`

        const canonO = g.oldCodeToCurrent.get(oCode) || oCode
        const canonD = g.oldCodeToCurrent.get(dCode) || dCode
        results.push({
          id: `direct_${tr[0]}_${canonO}_${canonD}`,
          type: 'direct',
          mode: 'train',
          trainNumber: tr[0],
          vehicleNumber: tr[0],
          trainName: verified.trainName || tr[1],
          vehicleName: verified.trainName || tr[1],
          serviceName: `${verified.trainName || tr[1]} (${tr[0]})`,
          operator: 'Indian Railways',
          trainType: tr[2],
          trainOrigin: origStation[0] ? { code: g.oldCodeToCurrent.get(origStation[0]) || origStation[0], name: origStation[1] || origStation[0] } : null,
          trainDestination: destStation[0] ? { code: g.oldCodeToCurrent.get(destStation[0]) || destStation[0], name: destStation[1] || destStation[0] } : null,
          stopsBetween,
          originCode: canonO,
          destCode: canonD,
          fromCode: canonO,
          toCode: canonD,
          depart: departTime,
          arrive: arriveTime,
          departureTime: departTime,
          arrivalTime: arriveTime,
          departTime,
          arriveTime,
          departureDate: verified.departureDate,
          arrivalDate: verified.arrivalDate,
          departAbsMin: vDepAbs,
          durationMin: durationMin,
          durationMinutes: durationMin,
          durationFormatted: formatDurationHoursMinutes(durationMin),
          distanceKm: segDistKm,
          dayOffset: verified.dayOffset,
          selectedClass: classCode,
          estimatedFare: estFare,
          fare: estFare,
          fareFormatted: estFare !== null ? `₹${estFare}` : null,
          fareBasis: estFare !== null ? `Estimated distance slab (${segDistKm} km, ${classCode})` : 'Live fare unavailable from static timetable',
          fareSource: estFare !== null ? 'ESTIMATE' : 'UNAVAILABLE',
          provenance: verified.provenance,
          provenanceNote: verified.gtfsVerified
            ? 'Scheduled via India_GTFS 2026 timetable. Confirm live seat availability on IRCTC.'
            : 'Open timetable snapshot (datameet/railways). Verify live weekday run & berth status on IRCTC.',
          runningDays: verified.gtfsVerified ? 'Verified in India_GTFS calendar' : 'Verify running days on IRCTC',
          runningDaysNote: verified.gtfsVerified ? 'Scheduled for travel date' : 'Running days unverified in static snapshot',
          bookingUrl,
          bookingLink: bookingUrl
        })
      }
    }
  }

  // Merge modern post-2016 active India_GTFS trains (e.g. Vande Bharat, Humsafar, 12972 ADI->BRC) without 40-row truncation
  try {
    const v3TrainOnly = isModePairEnabled('train+only')
    const gtfsLimit = v3TrainOnly ? 200 : 200
    let gtfsDirect = findDirectGtfsTrips({ from: fromCode, to: toCode, date: travelDate, mode: 'rail', limit: gtfsLimit })
    if ((!gtfsDirect?.ok || !gtfsDirect.results?.length) && results.length === 0 && v3TrainOnly) {
      gtfsDirect = findDirectGtfsTrips({ from: fromCode, to: toCode, date: travelDate, mode: 'rail', limit: gtfsLimit, allowExpiredPattern: true })
    }
    if (gtfsDirect?.ok && Array.isArray(gtfsDirect.results)) {
      const seenTrainNos = new Set(results.map((r) => String(r.trainNumber)))
      for (const gr of gtfsDirect.results) {
        const tn = String(gr.trainNumber || '').trim()
        if (!tn || seenTrainNos.has(tn)) continue
        seenTrainNos.add(tn)
        const depAbsMin = parseTimeToMinutes(gr.departureTime) ?? 0
        const durationMin = Number(gr.durationMinutes) || 60
        const oC = g.stationCoords.get(gr.fromStationCode) || g.stationCoords.get(fromCode)
        const dC = g.stationCoords.get(gr.toStationCode) || g.stationCoords.get(toCode)
        const segDistKm = estimateSegmentRailDistanceKm(oC, dC, null)
        const estFare = includeEstimatedFares ? estimateRailFareInr(segDistKm, 'MAIL_EXPRESS', classCode) : null
        const cFrom = canonicalRailCode(gr.fromStationCode)
        const cTo = canonicalRailCode(gr.toStationCode)
        const bookingUrl = deepLinkFn
          ? deepLinkFn('train', { fromCode: cFrom, toCode: cTo, date: travelDate })
          : `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${cFrom}&toStationCode=${cTo}&date=${travelDate}`
        results.push({
          id: `direct_${tn}_${cFrom}_${cTo}`,
          type: 'direct',
          mode: 'train',
          trainNumber: tn,
          vehicleNumber: tn,
          trainName: gr.trainName,
          vehicleName: gr.trainName,
          serviceName: `${gr.trainName} (${tn})`,
          operator: 'Indian Railways',
          trainType: 'MAIL_EXPRESS',
          trainOrigin: gr.trainOrigin || null,
          trainDestination: gr.trainDestination || null,
          stopsBetween: gr.stopsBetween || [],
          originCode: cFrom,
          destCode: cTo,
          fromCode: cFrom,
          toCode: cTo,
          depart: gr.departureTime,
          arrive: gr.arrivalTime,
          departureTime: gr.departureTime,
          arrivalTime: gr.arrivalTime,
          departTime: gr.departureTime,
          arriveTime: gr.arrivalTime,
          departureDate: gr.depDate || travelDate,
          arrivalDate: gr.arrDate || addIsoDays(travelDate, gr.arrRelativeDayOffset || 0),
          departAbsMin: depAbsMin,
          durationMin,
          durationMinutes: durationMin,
          durationFormatted: gr.duration || formatDurationHoursMinutes(durationMin),
          distanceKm: segDistKm,
          dayOffset: gr.arrRelativeDayOffset || 0,
          selectedClass: classCode,
          estimatedFare: estFare,
          fare: estFare,
          fareFormatted: estFare !== null ? `₹${estFare}` : null,
          fareBasis: estFare !== null ? `Estimated distance slab (${segDistKm} km, ${classCode})` : 'Live fare unavailable from static timetable',
          fareSource: estFare !== null ? 'ESTIMATE' : 'UNAVAILABLE',
          provenance: 'TIMETABLE',
          patternOnly: Boolean(gr.patternOnly),
          calendarExpired: Boolean(gr.calendarExpired),
          sourceBadge: gr.sourceBadge || 'SCHEDULED',
          scheduleSource: 'GTFS_STATIC',
          provenanceNote: gr.patternOnly
            ? 'Weekday schedule pattern past GTFS end date. Confirm live IRCTC running status before booking.'
            : 'Scheduled via India_GTFS 2026 timetable. Confirm live seat availability on IRCTC.',
          runningDays: gr.runsOn || 'Verified in India_GTFS',
          bookingUrl,
          bookingLink: bookingUrl
        })
      }
    }
  } catch {}

  return results.sort((a, b) =>
    a.durationMinutes - b.durationMinutes ||
    a.departAbsMin - b.departAbsMin ||
    a.trainNumber.localeCompare(b.trainNumber)
  )
}

export function findConnectingRaptorRoutes({
  from,
  to,
  date,
  classCode = '3A',
  includeHighRisk = false,
  allowOvernight = true,
  maxWaitMinutes = 720,
  limit = 15,
  deepLinkFn,
  includeEstimatedFares = true
} = {}) {
  const g = loadRaptorGraph()
  const fromCode = resolveStationCode(from)
  const toCode = resolveStationCode(to)
  if (!fromCode || !toCode || fromCode === toCode) return []
  if (!g.stationByCode.has(fromCode) || !g.stationByCode.has(toCode)) return []

  const travelDate = resolveTravelDate(date)
  const oCoords = g.stationCoords.get(fromCode)
  const dCoords = g.stationCoords.get(toCode)
  const originCluster = g.codeToCluster.get(fromCode) || fromCode
  const destCluster = g.codeToCluster.get(toCode) || toCode
  if (originCluster === destCluster) return []

  const originIndices = expandSearchCodes(fromCode, true).map((c) => g.stationByCode.get(c)).filter((i) => i !== undefined)
  const destIndices = expandSearchCodes(toCode, true).map((c) => g.stationByCode.get(c)).filter((i) => i !== undefined)
  if (!originIndices.length || !destIndices.length) return []

  const { stationOffsets, trainOffsets, trains, stations } = g.meta

  // Fast O(1) index of destination trains and their alight position so Round 2 avoids scanning non-destination stops
  const destTrainAlight = new Map()
  for (const dIdx of destIndices) {
    const dHitStart = stationOffsets[dIdx]
    const dHitEnd = stationOffsets[dIdx + 1]
    const dCode = stations[dIdx][0]
    for (let h = dHitStart; h < dHitEnd; h++) {
      const hPtr = g.stationHitsBase + h * 2
      const trainIdx = g.u16[hPtr]
      const alPos = g.u16[hPtr + 1]
      const tStart = trainOffsets[trainIdx]
      const alStop = getStopTuple(g, tStart + alPos)
      const arrAbs = alStop.arrMin ?? alStop.depMin
      if (arrAbs === null) continue
      if (!destTrainAlight.has(trainIdx)) destTrainAlight.set(trainIdx, [])
      destTrainAlight.get(trainIdx).push({ alPos, arrAbs, toCode: dCode })
    }
  }

  const minLat = oCoords && dCoords ? Math.min(oCoords.lat, dCoords.lat) - 2.5 : -90
  const maxLat = oCoords && dCoords ? Math.max(oCoords.lat, dCoords.lat) + 2.5 : 90
  const minLng = oCoords && dCoords ? Math.min(oCoords.lng, dCoords.lng) - 2.5 : -180
  const maxLng = oCoords && dCoords ? Math.max(oCoords.lng, dCoords.lng) + 2.5 : 180

  const leg1ByHub = new Map()
  const validHubMemo = new Map()
  const explicitOrigIdx = g.stationByCode.get(fromCode)
  const scanOrigIndices = (String(from).trim().toUpperCase() === fromCode && explicitOrigIdx !== undefined && g.stationTrainCounts.get(fromCode) > 15)
    ? [explicitOrigIdx]
    : originIndices.slice(0, 4)

  for (const oIdx of scanOrigIndices) {
    const hitStart = stationOffsets[oIdx]
    const hitEnd = stationOffsets[oIdx + 1]
    const oCode = stations[oIdx][0]

    for (let h = hitStart; h < hitEnd; h++) {
      const hPtr = g.stationHitsBase + h * 2
      const trainIdx = g.u16[hPtr]
      const boardPos = g.u16[hPtr + 1]
      const tr = trains[trainIdx]
      const tStart = trainOffsets[trainIdx]
      const tEnd = trainOffsets[trainIdx + 1]
      const boardStop = getStopTuple(g, tStart + boardPos)
      const depAbs = boardStop.depMin ?? boardStop.arrMin
      if (depAbs === null) continue

      for (let stopPos = boardPos + 1; stopPos < tEnd - tStart; stopPos++) {
        const midStop = getStopTuple(g, tStart + stopPos)
        const hIdx = midStop.stIdx
        const hubTuple = stations[hIdx]
        if (!hubTuple || hubTuple[7] === 0) continue

        const hCode = hubTuple[0]
        const hitCnt = (stationOffsets[hIdx + 1] || 0) - (stationOffsets[hIdx] || 0)
        // Prefer high-frequency junctions as recovery hubs & skip minor/zero-hit stops before trigonometry
        if (hitCnt < (hubTuple[6] === 1 ? 10 : 35)) continue
        const hLat = hubTuple[3]
        const hLng = hubTuple[4]
        if (hLat === null || hLat < minLat || hLat > maxLat || hLng < minLng || hLng > maxLng) continue

        const arrAbs = midStop.arrMin ?? midStop.depMin
        if (arrAbs === null || arrAbs <= depAbs) continue
        if (!allowOvernight) {
          const mod = arrAbs % 1440
          if (mod >= 1380 || mod < 300) continue
        }

        let geo = validHubMemo.get(hCode)
        if (!geo) {
          geo = validateCorridorHub({
            originCoords: oCoords,
            hubCoords: { lat: hLat, lng: hLng },
            destCoords: dCoords,
            originCode: fromCode,
            hubCode: hCode,
            destCode: toCode,
            originCluster,
            hubCluster: hubTuple[5] || hCode,
            destCluster,
            modePair: 'train+train'
          })
          validHubMemo.set(hCode, geo)
        }
        if (!geo.valid) continue

        if (!leg1ByHub.has(hIdx)) leg1ByHub.set(hIdx, [])
        const arrList = leg1ByHub.get(hIdx)
        if (arrList.length < 120) {
          arrList.push({
            trainNumber: tr[0],
            trainName: tr[1],
            trainType: tr[2],
            totalDist: tr[3],
            fromCode: oCode,
            toCode: hCode,
            depAbs,
            arrAbs,
            durMin: arrAbs - depAbs,
            geo
          })
        }
      }
    }
  }

  const rankedHubIndices = [...leg1ByHub.keys()]
    .map((hIdx) => {
      const hCode = stations[hIdx][0]
      const isJunc = stations[hIdx][6] === 1
      const freq = g.stationTrainCounts.get(hCode) || 0
      const geo = validHubMemo.get(hCode)
      const score = (isJunc ? 80 : 0) + Math.min(120, freq) - (geo.detourRatio - 1) * 350 - (geo.crossTrackKm || 0) * 0.15
      return { hIdx, score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => x.hIdx)

  const rawConnections = []

  for (const hIdx of rankedHubIndices) {
    const hTuple = stations[hIdx]
    const hCode = hTuple[0]
    const hName = hTuple[1]
    const hCity = hTuple[2]
    const hCoords = g.stationCoords.get(hCode)
    const mct = getMinimumConnectionTime('train', 'train', true) // 45m canonical same-station hub MCT

    const hitStart = stationOffsets[hIdx]
    const hitEnd = stationOffsets[hIdx + 1]
    const leg2Candidates = []

    for (let h = hitStart; h < hitEnd; h++) {
      const hPtr = g.stationHitsBase + h * 2
      const trainIdx = g.u16[hPtr]
      const destHits = destTrainAlight.get(trainIdx)
      if (!destHits) continue

      const boardPos = g.u16[hPtr + 1]
      const tr = trains[trainIdx]
      const tStart = trainOffsets[trainIdx]
      const boardStop = getStopTuple(g, tStart + boardPos)
      const depAbs = boardStop.depMin ?? boardStop.arrMin
      if (depAbs === null) continue
      const depMod = depAbs % 1440
      if (!allowOvernight && (depMod >= 1380 || depMod < 300)) continue

      for (const dh of destHits) {
        if (dh.alPos <= boardPos || dh.arrAbs <= depAbs) continue
        leg2Candidates.push({
          trainNumber: tr[0],
          trainName: tr[1],
          trainType: tr[2],
          totalDist: tr[3],
          toCode: dh.toCode,
          depAbs,
          arrAbs: dh.arrAbs,
          durMin: dh.arrAbs - depAbs
        })
        break
      }
    }

    if (!leg2Candidates.length) continue
    leg2Candidates.sort((a, b) => a.durMin - b.durMin)
    const rawLeg2 = leg2Candidates.slice(0, 20)
    const verifiedLeg1 = []
    for (const rawL1 of leg1ByHub.get(hIdx).sort((a, b) => a.durMin - b.durMin)) {
      const v1 = verifyAndRefreshRailLeg({
        trainNumber: rawL1.trainNumber,
        trainName: rawL1.trainName,
        fromCode: rawL1.fromCode,
        toCode: hCode,
        date: travelDate,
        depAbs: rawL1.depAbs,
        arrAbs: rawL1.arrAbs,
        durMin: rawL1.durMin
      })
      if (!v1) continue
      verifiedLeg1.push({ ...rawL1, ...v1 })
      if (verifiedLeg1.length >= 10) break
    }
    if (!verifiedLeg1.length) continue

    const leg2VerifyMemo = new Map()
    const verifyLeg2ForDate = (l2, targetDate) => {
      const mk = `${l2.trainNumber}:${hCode}:${l2.toCode}:${targetDate}`
      if (!leg2VerifyMemo.has(mk)) {
        leg2VerifyMemo.set(mk, verifyAndRefreshRailLeg({
          trainNumber: l2.trainNumber,
          trainName: l2.trainName,
          fromCode: hCode,
          toCode: l2.toCode,
          date: targetDate,
          depAbs: l2.depAbs,
          arrAbs: l2.arrAbs,
          durMin: l2.durMin
        }))
      }
      return leg2VerifyMemo.get(mk)
    }

    for (const l1 of verifiedLeg1) {
      const arrMod = ((l1.arrAbs % 1440) + 1440) % 1440
      if (!allowOvernight && (arrMod >= 1380 || arrMod < 300)) continue
      let validPairsForL1 = 0
      for (const l2 of rawLeg2) {
        if (l1.trainNumber === l2.trainNumber) continue
        const rawDepMod = ((l2.depAbs % 1440) + 1440) % 1440
        let tentativeSlack = rawDepMod - arrMod
        if (tentativeSlack < 0) tentativeSlack += 1440
        const tentativeLeg2DepDate = addIsoDays(travelDate, Math.floor((l1.arrAbs + tentativeSlack) / 1440))

        let v2 = verifyLeg2ForDate(l2, tentativeLeg2DepDate)
        if (!v2) continue

        const depMod = ((v2.depAbs % 1440) + 1440) % 1440
        let slack = depMod - arrMod
        if (slack < 0) slack += 1440
        const leg2DepDate = addIsoDays(travelDate, Math.floor((l1.arrAbs + slack) / 1440))
        if (leg2DepDate !== tentativeLeg2DepDate) {
          v2 = verifyLeg2ForDate(l2, leg2DepDate)
          if (!v2) continue
        }
        const leg2ArrDate = addIsoDays(leg2DepDate, v2.dayOffset)

        if (!allowOvernight && (depMod < arrMod || depMod >= 1380 || depMod < 300)) continue
        const l1ToCode = String(l1.toCode || hCode).toUpperCase().trim()
        const l2FromCode = String(l2.fromCode || hCode).toUpperCase().trim()
        const sameStationFlag = Boolean(l1ToCode && l2FromCode && l1ToCode === l2FromCode)
        const basePairMct = getMinimumConnectionTime('train', 'train', sameStationFlag)
        const pairMct = isModePairEnabled('train+train')
          ? Math.max(sameStationFlag ? 60 : 120, basePairMct)
          : basePairMct
        if (slack < pairMct || slack > maxWaitMinutes) continue

        const l1EndCoords = g.stationCoords.get(l1ToCode) || hCoords
        const l2StartCoords = g.stationCoords.get(l2FromCode) || hCoords
        const rawGroundKm = (!sameStationFlag && l1EndCoords && l2StartCoords) ? haversineKm(l1EndCoords, l2StartCoords) : 0
        const groundTransferKm = Number.isFinite(rawGroundKm) ? Math.round(rawGroundKm * 10) / 10 : (sameStationFlag ? 0 : 4.5)
        const resolvedSameTerminal = sameStationFlag && groundTransferKm < 1.5
        const groundTransferMin = resolvedSameTerminal ? 15 : Math.round(18 + groundTransferKm * 2.2)

        const reliability = evaluateConnectionReliability({
          slackMinutes: slack,
          mode1: 'train',
          mode2: 'train',
          sameStation: resolvedSameTerminal,
          leg1VehicleName: l1.trainName,
          mctOverride: pairMct
        })
        if (!includeHighRisk && (reliability.isViolatingMct || reliability.riskLevel === RISK_LEVELS.BROKEN || reliability.riskLevel === RISK_LEVELS.TIGHT)) {
          continue
        }

        const leg1Dist = estimateSegmentRailDistanceKm(oCoords, hCoords, l1.totalDist)
        const leg2Dist = estimateSegmentRailDistanceKm(hCoords, dCoords, l2.totalDist)
        const risk = calculateTransferMissRisk({
          slackMinutes: slack,
          mctMinutes: pairMct,
          leg1DistanceKm: leg1Dist,
          trainType: l1.trainType
        })

        const l1Fare = includeEstimatedFares ? estimateRailFareInr(leg1Dist, l1.trainType, classCode) : null
        const l2Fare = includeEstimatedFares ? estimateRailFareInr(leg2Dist, l2.trainType, classCode) : null
        const totalFare = (l1Fare !== null && l2Fare !== null) ? (l1Fare + l2Fare) : null
        const totalDurationMin = l1.durMin + slack + v2.durMin

        const canonL1From = g.oldCodeToCurrent.get(l1.fromCode) || l1.fromCode
        const canonL2To = g.oldCodeToCurrent.get(l2.toCode) || l2.toCode
        const canonHub = g.oldCodeToCurrent.get(hCode) || hCode
        const canonL1To = g.oldCodeToCurrent.get(l1ToCode) || l1ToCode
        const canonL2From = g.oldCodeToCurrent.get(l2FromCode) || l2FromCode

        const leg1Url = deepLinkFn
          ? deepLinkFn('train', { fromCode: canonL1From, toCode: canonL1To, date: travelDate })
          : `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${canonL1From}&toStationCode=${canonL1To}&date=${travelDate}`
        const leg2Url = deepLinkFn
          ? deepLinkFn('train', { fromCode: canonL2From, toCode: canonL2To, date: leg2DepDate })
          : `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${canonL2From}&toStationCode=${canonL2To}&date=${leg2DepDate}`
        const safeRailHubName = !/airport/i.test(String(hName || '')) ? hName : (hCity || canonHub)

        rawConnections.push({
          id: `split_${l1.trainNumber}_${canonHub}_${l2.trainNumber}`,
          type: 'split',
          mode: 'train+train',
          combinationPair: 'train+train',
          hubCode: canonHub,
          hubName: safeRailHubName,
          hubCity: hCity,
          originCode: canonL1From,
          destCode: canonL2To,
          slackMinutes: slack,
          totalDurationMin,
          totalDurationFormatted: formatDurationHoursMinutes(totalDurationMin),
          totalFare,
          estimatedFare: totalFare,
          fareFormatted: totalFare !== null ? `₹${totalFare}` : null,
          totalDistanceKm: leg1Dist + leg2Dist,
          detourRatio: Number(l1.geo.detourRatio.toFixed(3)),
          crossTrackKm: Math.round(l1.geo.crossTrackKm || 0),
          riskScore: risk.missProbability,
          riskLevel: reliability.riskLevel,
          reliability,
          transfer: {
            hubCode: canonHub,
            hubName: resolvedSameTerminal ? safeRailHubName : `${canonL1To} → ${canonL2From} (${hCity || canonHub})`,
            arrivalTime: formatMinutesToTime(l1.arrAbs),
            arrivalDate: l1.arrivalDate,
            departureTime: formatMinutesToTime(v2.depAbs),
            departureDate: leg2DepDate,
            mctMinutes: pairMct,
            slackMinutes: slack,
            waitingMinutes: slack,
            bufferMinutes: risk.bufferMinutes,
            missProbability: risk.missProbability,
            confidencePercent: risk.confidencePercent,
            riskLevel: risk.riskLevel,
            feasible: !reliability.isViolatingMct,
            sameTerminal: resolvedSameTerminal,
            groundTransferKm,
            groundTransferMin,
            explanation: resolvedSameTerminal
              ? risk.explanation
              : `${groundTransferKm} km inter-station transfer (${canonL1To} → ${canonL2From}, ~${groundTransferMin}m road + ${slack}m total wait vs ${pairMct}m MCT)`
          },
          leg1: {
            mode: 'train',
            trainNumber: l1.trainNumber,
            vehicleNumber: l1.trainNumber,
            trainName: l1.trainName,
            vehicleName: l1.trainName,
            serviceName: `${l1.trainName} (${l1.trainNumber})`,
            operator: 'Indian Railways',
            trainType: l1.trainType,
            from: canonL1From,
            fromCode: canonL1From,
            to: canonL1To,
            toCode: canonL1To,
            toName: hName,
            depart: formatMinutesToTime(l1.depAbs),
            arrive: formatMinutesToTime(l1.arrAbs),
            depTime: formatMinutesToTime(l1.depAbs),
            arrTime: formatMinutesToTime(l1.arrAbs),
            departureDate: travelDate,
            arrivalDate: l1.arrivalDate,
            dayOffset: l1.dayOffset,
            durationMin: l1.durMin,
            durationMinutes: l1.durMin,
            durationFormatted: formatDurationHoursMinutes(l1.durMin),
            distanceKm: leg1Dist,
            selectedClass: classCode,
            estimatedFare: l1Fare,
            fare: l1Fare,
            fareSource: l1Fare !== null ? 'ESTIMATE' : 'UNAVAILABLE',
            provenance: l1.provenance,
            bookingUrl: leg1Url,
            bookingLink: leg1Url
          },
          leg2: {
            mode: 'train',
            trainNumber: l2.trainNumber,
            vehicleNumber: l2.trainNumber,
            trainName: v2.trainName || l2.trainName,
            vehicleName: v2.trainName || l2.trainName,
            serviceName: `${v2.trainName || l2.trainName} (${l2.trainNumber})`,
            operator: 'Indian Railways',
            trainType: l2.trainType,
            from: canonL2From,
            fromCode: canonL2From,
            fromName: hName,
            to: canonL2To,
            toCode: canonL2To,
            depart: formatMinutesToTime(v2.depAbs),
            arrive: formatMinutesToTime(v2.arrAbs),
            depTime: formatMinutesToTime(v2.depAbs),
            arrTime: formatMinutesToTime(v2.arrAbs),
            departureDate: leg2DepDate,
            arrivalDate: leg2ArrDate,
            dayOffset: v2.dayOffset,
            durationMin: v2.durMin,
            durationMinutes: v2.durMin,
            durationFormatted: formatDurationHoursMinutes(v2.durMin),
            distanceKm: leg2Dist,
            selectedClass: classCode,
            estimatedFare: l2Fare,
            fare: l2Fare,
            fareSource: l2Fare !== null ? 'ESTIMATE' : 'UNAVAILABLE',
            provenance: v2.provenance,
            bookingUrl: leg2Url,
            bookingLink: leg2Url
          },
          legalNotice: 'Split tickets are separate independent bookings with distinct PNRs; missed transfers due to Leg 1 delay are not auto-protected by Indian Railways.',
          provenance: l1.provenance === 'GTFS_STATIC' && v2.provenance === 'GTFS_STATIC' ? 'GTFS_STATIC' : 'TIMETABLE'
        })
        validPairsForL1 += 1
        if (validPairsForL1 >= 8) break
      }
    }
  }

  return paretoFilterItineraries(rawConnections)
    .sort((a, b) =>
      (a.totalDurationMin + a.riskScore * 180) - (b.totalDurationMin + b.riskScore * 180) ||
      ((a.totalFare ?? Number.MAX_SAFE_INTEGER) - (b.totalFare ?? Number.MAX_SAFE_INTEGER)) ||
      a.id.localeCompare(b.id)
    )
    .slice(0, limit)
}

function paretoFilterItineraries(items) {
  if (items.length <= 1) return items
  const keep = []
  for (let i = 0; i < items.length; i++) {
    const a = items[i]
    let dom = false
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue
      const b = items[j]
      const bothPriced = b.totalFare !== null && a.totalFare !== null
      const fareCmp = bothPriced ? b.totalFare <= a.totalFare : b.totalFare === a.totalFare
      const strictFare = bothPriced && b.totalFare < a.totalFare
      if (
        fareCmp &&
        b.totalDurationMin <= a.totalDurationMin &&
        b.riskScore <= a.riskScore &&
        (b.totalDurationMin < a.totalDurationMin || strictFare || b.riskScore < a.riskScore)
      ) {
        dom = true
        break
      }
    }
    if (!dom) keep.push(a)
  }
  return keep
}

/**
 * Ranks itineraries into 3 distinct tiers matching Day 3 & F-15 diversity contracts:
 * - 'paisa-vasool' (lowest fare or best value)
 * - 'smart-balanced' (best balanced duration+risk)
 * - 'emergency-express' (fastest overall)
 * Enforces distinct intermediate `hubCode` across tiers whenever available.
 */
function enrichRankedSplitWithClasses(item, preferredClass = '3A', includeEstimatedFares = true) {
  if (!item || !item.leg1 || !item.leg2) return item
  const enrichLeg = (leg) => {
    const classes = getAvailableTrainClasses({
      trainNumber: leg.trainNumber,
      trainName: leg.trainName,
      trainType: leg.trainType,
      distKm: includeEstimatedFares ? leg.distanceKm : null,
      liveClasses: leg.classes || [],
      availabilitySummary: leg.availabilitySummary || [],
      baseFare: leg.fare,
      includeEstimatedFares
    })
    const sel = pickDefaultClassForTrain(classes.map((c) => c.code), leg.selectedClass || preferredClass)
    const matchedFare = classes.find((c) => c.code === sel)?.fare ?? null
    const fare = includeEstimatedFares ? (matchedFare || leg.fare) : (matchedFare ?? null)
    return {
      ...leg,
      operator: inferTrainOperator({ trainNumber: leg.trainNumber, trainName: leg.trainName }),
      selectedClass: sel,
      availableClasses: classes,
      fare,
      estimatedFare: includeEstimatedFares ? fare : null,
      fareSource: leg.fareSource === 'LIVE_API' ? 'LIVE_API' : (fare !== null && includeEstimatedFares ? 'ESTIMATE' : 'UNAVAILABLE')
    }
  }
  const leg1 = enrichLeg(item.leg1)
  const leg2 = enrichLeg(item.leg2)
  const tot = (leg1.fare !== null && leg2.fare !== null) ? (leg1.fare + leg2.fare) : null
  return {
    ...item,
    leg1,
    leg2,
    totalFare: tot,
    estimatedFare: tot,
    fareFormatted: tot !== null ? `₹${tot}` : null
  }
}

export function rankItinerariesIntoTiers(itineraries = [], directRoutes = [], { includeEstimatedFares = true, classCode = '3A' } = {}) {
  if (!itineraries.length) return []
  const bestDirectDur = directRoutes[0]?.durationMinutes ?? null
  const usedHubs = new Set()
  const usedIds = new Set()
  const ranked = []

  // 1. Cheapest split -> Paisa Vasool
  const cheapest = [...itineraries].sort((a, b) =>
    ((a.totalFare ?? Number.MAX_SAFE_INTEGER) - (b.totalFare ?? Number.MAX_SAFE_INTEGER)) ||
    a.totalDurationMin - b.totalDurationMin ||
    a.id.localeCompare(b.id)
  )[0]
  if (cheapest) {
    usedHubs.add(cheapest.hubCode)
    usedIds.add(cheapest.id)
    ranked.push({
      ...cheapest,
      tier: 'paisa-vasool',
      tierLabel: 'Paisa Vasool (Best Value)',
      valueJustification: cheapest.totalFare !== null
        ? `Lowest fare split via ${cheapest.hubName} (${cheapest.hubCode}) at ₹${cheapest.totalFare}`
        : `Best value split via ${cheapest.hubName} (${cheapest.hubCode}) · verify live IRCTC fare`
    })
  }

  // 2. Fastest overall (different hub) -> Emergency Express
  const expressSorted = [...itineraries].sort((a, b) => a.totalDurationMin - b.totalDurationMin || a.id.localeCompare(b.id))
  const express = expressSorted.find((r) => !usedIds.has(r.id) && !usedHubs.has(r.hubCode)) || expressSorted.find((r) => !usedIds.has(r.id))
  if (express) {
    usedHubs.add(express.hubCode)
    usedIds.add(express.id)
    ranked.push({
      ...express,
      tier: 'emergency-express',
      tierLabel: 'Emergency Express (Fastest)',
      valueJustification: `Fastest 1-stop rail connection via ${express.hubName} (${express.hubCode}) in ${express.totalDurationFormatted}`
    })
  }

  // 3. Best Balanced (duration + low miss risk, different hub) -> Smart Balanced
  const balancedSorted = [...itineraries].sort((a, b) => (a.totalDurationMin + a.riskScore * 200) - (b.totalDurationMin + b.riskScore * 200) || a.id.localeCompare(b.id))
  const balanced = balancedSorted.find((r) => !usedIds.has(r.id) && !usedHubs.has(r.hubCode)) || balancedSorted.find((r) => !usedIds.has(r.id))
  if (balanced) {
    usedHubs.add(balanced.hubCode)
    usedIds.add(balanced.id)
    const msg = bestDirectDur && balanced.totalDurationMin < bestDirectDur
      ? `Balanced split via ${balanced.hubName} (${balanced.hubCode}) saves ${bestDirectDur - balanced.totalDurationMin}m`
      : `Balanced waitlist recovery via ${balanced.hubName} (${balanced.hubCode}) (${balanced.transfer.bufferMinutes}m buffer)`
    ranked.push({
      ...balanced,
      tier: 'smart-balanced',
      tierLabel: 'Smart Balanced',
      valueJustification: msg
    })
  }

  return ranked.map((r) => enrichRankedSplitWithClasses(r, classCode, includeEstimatedFares))
}

/**
 * Reverse Destination-Catchment Split-Rail Search (`<= 150 km` around destination):
 * Discovers short last-mile feeder splits like `RJY -> Chengannur (CNGR 20km) -> KYJ`
 * or `RJY -> Ernakulam (ERS 95km) -> KYJ` across every reachable GTFS/CSR stop without hardcoding.
 */
export function findDestinationFeederSplits({
  from,
  to,
  date,
  classCode = '3A',
  maxFeederRadiusKm = 150,
  includeHighRisk = false,
  maxWaitMinutes = 720,
  limit = 15,
  deepLinkFn,
  includeEstimatedFares = true
} = {}) {
  const g = loadRaptorGraph()
  const fromCode = resolveStationCode(from)
  const toCode = resolveStationCode(to)
  const travelDate = resolveTravelDate(date)
  if (!fromCode || !toCode || fromCode === toCode) return []

  const oCoords = g.stationCoords.get(fromCode)
  const dCoords = g.stationCoords.get(toCode)
  const dOD = (oCoords && dCoords) ? haversineKm(oCoords, dCoords) : null
  if (!oCoords || !dCoords || !dOD || dOD < 120) return []

  const rawFeeders = findDestinationFeederStations({
    destCode: toCode,
    maxRadiusKm: Math.min(maxFeederRadiusKm, dOD * 0.45),
    limit: 18
  })

  const qualifiedFeeders = []
  for (const f of rawFeeders) {
    const fCoords = { lat: f.lat, lng: f.lng }
    const leg1Km = haversineKm(oCoords, fCoords)
    const leg2Km = haversineKm(fCoords, dCoords)
    if (!leg1Km || !leg2Km || leg1Km < 80 || leg2Km < 10) continue
    const detour = (leg1Km + leg2Km) / dOD
    const xtd = crossTrackKm(oCoords, fCoords, dCoords)
    const proj = alongTrackFraction(oCoords, fCoords, dCoords, dOD)
    if (detour > 1.15 || xtd > Math.max(65, dOD * 0.14) || proj < 0.72 || proj > 1.02) continue
    qualifiedFeeders.push({ ...f, coords: fCoords, detour, xtd, proj })
  }

  const v3TrainTrain = isModePairEnabled('train+train')
  const mctSame = Math.max(v3TrainTrain ? 60 : 45, getMinimumConnectionTime('train', 'train', true))
  const mctCross = Math.max(v3TrainTrain ? 120 : 90, getMinimumConnectionTime('train', 'train', false))
  const splits = []
  const seenIds = new Set()

  for (const f of qualifiedFeeders.slice(0, 10)) {
    const leg1List = findDirectTimetableRoutes({
      from: fromCode,
      to: f.code,
      date: travelDate,
      classCode,
      deepLinkFn,
      includeEstimatedFares
    }).slice(0, 8)
    if (!leg1List.length) continue

    const leg2Cache = new Map()
    const getLeg2ForDate = (d) => {
      if (!leg2Cache.has(d)) {
        leg2Cache.set(d, findDirectTimetableRoutes({
          from: f.code,
          to: toCode,
          date: d,
          classCode,
          deepLinkFn,
          includeEstimatedFares
        }).slice(0, 10))
      }
      return leg2Cache.get(d)
    }

    for (const l1 of leg1List) {
      const l1DepMod = parseTimeToMinutes(l1.departTime)
      const l1ArrMod = parseTimeToMinutes(l1.arriveTime)
      if (l1DepMod === null || l1ArrMod === null) continue
      const l1ArrDate = l1.arrivalDate || addIsoDays(travelDate, l1.dayOffset || 0)

      for (const rollDay of [0, 1]) {
        const leg2DepDate = addIsoDays(l1ArrDate, rollDay)
        for (const l2 of getLeg2ForDate(leg2DepDate)) {
          if (String(l1.trainNumber) === String(l2.trainNumber)) continue
          const l2DepMod = parseTimeToMinutes(l2.departTime)
          if (l2DepMod === null) continue
          const waitMin = rollDay * 1440 + (l2DepMod - l1ArrMod)
          const sameSt = String(l1.destCode || f.code) === String(l2.originCode || f.code)
          const effMct = sameSt ? mctSame : mctCross
          if (waitMin < effMct || waitMin > maxWaitMinutes) continue

          const id = `feeder_${l1.trainNumber}_${f.code}_${l2.trainNumber}_${leg2DepDate}`
          if (seenIds.has(id)) continue

          const reliability = evaluateConnectionReliability({
            slackMinutes: waitMin,
            mode1: 'train',
            mode2: 'train',
            sameStation: sameSt,
            leg1VehicleName: l1.trainName,
            mctOverride: effMct
          })
          if (!includeHighRisk && (reliability.isViolatingMct || reliability.riskLevel === RISK_LEVELS.BROKEN || reliability.riskLevel === RISK_LEVELS.TIGHT)) {
            continue
          }

          seenIds.add(id)
          const risk = calculateTransferMissRisk({
            slackMinutes: waitMin,
            mctMinutes: effMct,
            leg1DistanceKm: Number(l1.distanceKm) || 600,
            trainType: l1.trainType
          })
          const leg2ArrDate = l2.arrivalDate || addIsoDays(leg2DepDate, l2.dayOffset || 0)
          const totalDurationMin = (Number(l1.durationMinutes) || 0) + waitMin + (Number(l2.durationMinutes) || 0)
          const l1Fare = includeEstimatedFares ? (Number(l1.fare) || null) : null
          const l2Fare = includeEstimatedFares ? (Number(l2.fare) || null) : null
          const totalFare = (l1Fare !== null && l2Fare !== null) ? (l1Fare + l2Fare) : null

          splits.push({
            id,
            type: 'feeder-split',
            cascadeTier: 'split-rail-feeder',
            mode: 'train+train',
            combinationPair: 'train+train',
            hubCode: f.code,
            hubName: f.name,
            hubCity: f.name,
            feederDistanceKm: f.distanceKm,
            originCode: fromCode,
            destCode: toCode,
            slackMinutes: waitMin,
            totalDurationMin,
            totalDurationFormatted: formatDurationHoursMinutes(totalDurationMin),
            totalFare,
            estimatedFare: totalFare,
            fareFormatted: totalFare !== null ? `₹${totalFare}` : null,
            totalDistanceKm: (Number(l1.distanceKm) || 0) + (Number(l2.distanceKm) || Math.round(f.distanceKm)),
            detourRatio: Number(f.detour.toFixed(3)),
            crossTrackKm: Math.round(f.xtd),
            riskScore: risk.missProbability,
            riskLevel: reliability.riskLevel,
            reliability,
            transfer: {
              hubCode: f.code,
              hubName: f.name,
              arrivalTime: l1.arriveTime,
              arrivalDate: l1ArrDate,
              departureTime: l2.departTime,
              departureDate: leg2DepDate,
              mctMinutes: effMct,
              slackMinutes: waitMin,
              waitingMinutes: waitMin,
              bufferMinutes: risk.bufferMinutes,
              missProbability: risk.missProbability,
              confidencePercent: risk.confidencePercent,
              riskLevel: risk.riskLevel,
              feasible: !reliability.isViolatingMct,
              sameTerminal: sameSt,
              groundTransferKm: sameSt ? 0 : 3.5,
              groundTransferMin: sameSt ? 12 : 30,
              explanation: risk.explanation
            },
            leg1: {
              ...l1,
              from: l1.originCode,
              fromCode: l1.originCode,
              to: l1.destCode || f.code,
              toCode: l1.destCode || f.code,
              toName: f.name,
              depart: l1.departTime,
              arrive: l1.arriveTime,
              departureDate: travelDate,
              arrivalDate: l1ArrDate
            },
            leg2: {
              ...l2,
              from: l2.originCode || f.code,
              fromCode: l2.originCode || f.code,
              fromName: f.name,
              to: l2.destCode,
              toCode: l2.destCode,
              depart: l2.departTime,
              arrive: l2.arriveTime,
              departureDate: leg2DepDate,
              arrivalDate: leg2ArrDate,
              bookingUrl: deepLinkFn
                ? deepLinkFn('train', { fromCode: l2.originCode || f.code, toCode: l2.destCode, date: leg2DepDate })
                : `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${l2.originCode || f.code}&toStationCode=${l2.destCode}&date=${leg2DepDate}`
            },
            whyPicked: `Destination-feeder split via nearby ${f.name} (${f.code}, ${f.distanceKm} km from ${toCode}) · ${risk.explanation}`,
            legalNotice: 'Split tickets are separate independent bookings with distinct PNRs; missed transfers due to Leg 1 delay are not auto-protected by Indian Railways.',
            provenance: 'TIMETABLE'
          })
        }
      }
    }
  }

  return paretoFilterItineraries(splits)
    .sort((a, b) =>
      (a.totalDurationMin + a.riskScore * 180) - (b.totalDurationMin + b.riskScore * 180) ||
      a.feederDistanceKm - b.feederDistanceKm
    )
    .slice(0, limit)
}

/**
 * Collects direct rail legs (`from -> hubCode` and `hubCode -> to`) across RAPTOR corridor
 * hubs and optional external hub codes so `multimodalEngine.js` can assemble Rail<->Flight
 * and Rail<->Bus journeys in <15ms using local timetable data.
 */
export function collectCorridorRailLegs({
  from,
  to,
  date,
  classCode = '3A',
  extraHubCodes = [],
  deepLinkFn,
  includeEstimatedFares = true
} = {}) {
  const g = loadRaptorGraph()
  const fromCode = resolveStationCode(from)
  const toCode = resolveStationCode(to)
  const travelDate = resolveTravelDate(date)
  if (!fromCode || !toCode) {
    return { ok: false, originCode: fromCode, destCode: toCode, directRoutes: [], splitRoutes: [], hubs: [], leg1ByHub: {}, leg2ByHub: {} }
  }

  const oCoords = g.stationCoords.get(fromCode) || null
  const dCoords = g.stationCoords.get(toCode) || null
  const originCluster = g.codeToCluster.get(fromCode) || fromCode
  const destCluster = g.codeToCluster.get(toCode) || toCode

  const directRoutes = findDirectTimetableRoutes({ from, to, date: travelDate, classCode, deepLinkFn, includeEstimatedFares })
  const splitRoutes = findConnectingRaptorRoutes({ from, to, date: travelDate, classCode, limit: 18, deepLinkFn, includeEstimatedFares })
  const feederSplits = findDestinationFeederSplits({ from, to, date: travelDate, classCode, maxFeederRadiusKm: 150, limit: 12, deepLinkFn, includeEstimatedFares })

  const candidateHubMap = new Map()
  const addCandidateCode = (code) => {
    const up = String(code || '').toUpperCase().trim()
    if (!up || up === fromCode || up === toCode) return
    const idx = g.stationByCode.get(up)
    if (idx === undefined) return
    const tup = g.meta.stations[idx]
    const coords = g.stationCoords.get(up)
    if (!tup || !coords) return
    candidateHubMap.set(up, { code: up, name: tup[1], city: tup[2], coords, isJunction: tup[6] === 1 })
  }

  for (const s of splitRoutes) {
    addCandidateCode(s.hubCode)
  }
  for (const s of feederSplits) {
    addCandidateCode(s.hubCode)
  }
  for (const code of extraHubCodes) {
    addCandidateCode(code)
  }

  const leg1ByHub = {}
  const leg2ByHub = {}
  for (const [hCode, hubInfo] of candidateHubMap.entries()) {
    const leg1List = findDirectTimetableRoutes({ from: fromCode, to: hCode, date: travelDate, classCode, deepLinkFn, includeEstimatedFares })
      .slice(0, 8)
      .map((r) => ({
        ...r,
        from: r.originCode,
        to: r.destCode,
        toName: hubInfo.name,
        depart: r.departTime,
        arrive: r.arriveTime,
        toCoords: hubInfo.coords
      }))
    if (leg1List.length > 0) leg1ByHub[hCode] = leg1List

    // Query Leg 2 on the rolled-over hub arrival dates (plus +1d for overnight wait), not naively on `travelDate`!
    const leg2Dates = new Set([travelDate])
    for (const l1 of leg1List) {
      const aDate = l1.arrivalDate || addIsoDays(travelDate, l1.dayOffset || 0)
      if (aDate) {
        leg2Dates.add(aDate)
        leg2Dates.add(addIsoDays(aDate, 1))
      }
    }

    const leg2Merged = []
    const seenLeg2 = new Set()
    for (const targetDate of [...leg2Dates].sort().slice(0, 3)) {
      for (const r of findDirectTimetableRoutes({ from: hCode, to: toCode, date: targetDate, classCode, deepLinkFn, includeEstimatedFares }).slice(0, 8)) {
        const k = `${r.trainNumber}:${targetDate}`
        if (seenLeg2.has(k)) continue
        seenLeg2.add(k)
        leg2Merged.push({
          ...r,
          from: r.originCode,
          fromName: hubInfo.name,
          to: r.destCode,
          depart: r.departTime,
          arrive: r.arriveTime,
          departureDate: targetDate,
          arrivalDate: r.arrivalDate || addIsoDays(targetDate, r.dayOffset || 0),
          fromCoords: hubInfo.coords
        })
      }
    }
    if (leg2Merged.length > 0) leg2ByHub[hCode] = leg2Merged
  }

  return {
    ok: true,
    originCode: fromCode,
    destCode: toCode,
    originCoords: oCoords,
    destCoords: dCoords,
    originCluster,
    destCluster,
    travelDate,
    directRoutes,
    splitRoutes,
    feederSplits,
    hubs: [...candidateHubMap.values()],
    leg1ByHub,
    leg2ByHub
  }
}

try {
  loadRaptorGraph()
  findDirectTimetableRoutes({ from: 'NDLS', to: 'CNB', date: '2026-12-10' })
  findConnectingRaptorRoutes({ from: 'NDLS', to: 'CNB', date: '2026-12-10', limit: 2 })
} catch {}
