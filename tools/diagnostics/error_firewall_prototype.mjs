/**
 * Standalone Error Firewall Prototype (Zero Product Imports)
 * Implements D1 HARD and SOFT correctness predicates and audits every itinerary + leg
 * returned by the app against raw GTFS + master station/airport truth.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const ROOT = process.cwd()
const TODAY_YMD = '2026-12-10'

const stations = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/stations.json'), 'utf8'))
const airports = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/airports.json'), 'utf8'))
const aliasesRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/station_aliases.json'), 'utf8'))

const stationMap = new Map()
for (const s of stations) {
  const c = String(s.code || '').toUpperCase()
  if (c) stationMap.set(c, { code: c, name: s.name, city: s.city, lat: Number(s.latitude ?? s.lat), lng: Number(s.longitude ?? s.lon) })
}
const airportMap = new Map()
for (const a of airports) {
  const iata = String(a.iataCode || '').toUpperCase()
  if (iata) airportMap.set(iata, { iata, name: a.name, city: a.city, lat: Number(a.latitude ?? a.lat), lng: Number(a.longitude ?? a.lon) })
}

const ALIAS_MAP = new Map()
if (Array.isArray(aliasesRaw)) {
  for (const a of aliasesRaw) {
    const oldC = a.oldCode || a.old
    const curC = a.currentCode || a.current
    if (oldC && curC) ALIAS_MAP.set(String(oldC).toUpperCase(), String(curC).toUpperCase())
  }
}

let _db = null
function getDb() {
  if (!_db && fs.existsSync(path.join(ROOT, 'data/gtfs/gtfs.db'))) {
    _db = new DatabaseSync(path.join(ROOT, 'data/gtfs/gtfs.db'), { open: true, readOnly: true })
  }
  return _db
}

const WEEKDAY_COLS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function addDaysYmd(ymd, delta) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(delta || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function haversineKm(a, b) {
  if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) return null
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lng - a.lng)
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}
function bearingRad(a, b) {
  const lat1 = a.lat * (Math.PI / 180), lng1 = a.lng * (Math.PI / 180)
  const lat2 = b.lat * (Math.PI / 180), lng2 = b.lng * (Math.PI / 180)
  return Math.atan2(Math.sin(lng2 - lng1) * Math.cos(lat2), Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1))
}
function crossTrackKm(o, h, d) {
  const d13 = haversineKm(o, h)
  if (!d13) return 0
  return Math.abs(Math.asin(Math.max(-1, Math.min(1, Math.sin(d13 / 6371) * Math.sin(bearingRad(o, h) - bearingRad(o, d))))) * 6371)
}

function parseHm(hhmm) {
  const m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

function toIstEpoch(dateStr, hhmm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return null
  const hmMin = parseHm(hhmm)
  if (hmMin === null) return null
  const hh = String(Math.floor(hmMin / 60) % 24).padStart(2, '0')
  const mm = String(hmMin % 60).padStart(2, '0')
  const ms = Date.parse(`${dateStr}T${hh}:${mm}:00+05:30`)
  return Number.isFinite(ms) ? ms : null
}

function modePairMct(m1, m2, sameTerminal) {
  const a = String(m1 || '').toLowerCase()
  const b = String(m2 || '').toLowerCase()
  if (a === 'flight' && b === 'flight') return sameTerminal ? 90 : 180
  if (a === 'flight' || b === 'flight') {
    if (a === 'train' && b === 'flight') return 180
    return sameTerminal ? 90 : 120
  }
  if (a === 'train' && b === 'train') return sameTerminal ? 60 : 120
  if (a === 'bus' && b === 'bus') return sameTerminal ? 30 : 60
  return sameTerminal ? 60 : 90
}

function checkGtfsRailTruth(trainNoRaw, fromRaw, toRaw, depDate) {
  const db = getDb()
  const tn = String(trainNoRaw || '').replace(/\D/g, '').padStart(5, '0').slice(-5)
  const fCode = ALIAS_MAP.get(String(fromRaw || '').toUpperCase()) || String(fromRaw || '').toUpperCase()
  const tCode = ALIAS_MAP.get(String(toRaw || '').toUpperCase()) || String(toRaw || '').toUpperCase()
  if (!db || !tn || tn === '00000' || !fCode || !tCode) return { known: false }

  const routes = db.prepare(`SELECT feed_id, route_id FROM routes WHERE feed_id='indian-railways' AND route_short_name=?`).all(tn)
  if (!routes.length) return { known: false }

  let foundPair = false
  let foundCommercial = false
  let foundRunningOnDate = false
  let foundCommercialRunning = false
  let gtfsCalendarActive = false

  for (const rt of routes) {
    const trips = db.prepare(`SELECT trip_id, service_id FROM trips WHERE feed_id='indian-railways' AND route_id=?`).all(rt.route_id)
    for (const tr of trips) {
      const fRow = db.prepare(`SELECT stop_sequence, departure_sec, arrival_sec, day_offset, COALESCE(pickup_type,0) AS ptype FROM stop_times WHERE feed_id='indian-railways' AND trip_id=? AND (master_code=? OR stop_id=?) LIMIT 1`).get(tr.trip_id, fCode, fCode)
      const tRow = db.prepare(`SELECT stop_sequence, arrival_sec, departure_sec, day_offset, COALESCE(drop_off_type,0) AS dtype FROM stop_times WHERE feed_id='indian-railways' AND trip_id=? AND (master_code=? OR stop_id=?) LIMIT 1`).get(tr.trip_id, tCode, tCode)
      if (!fRow || !tRow || fRow.stop_sequence >= tRow.stop_sequence) continue
      foundPair = true
      if (Number(fRow.ptype) !== 1 && Number(tRow.dtype) !== 1) foundCommercial = true

      if (/^\d{4}-\d{2}-\d{2}$/.test(String(depDate || ''))) {
        const depSec = fRow.departure_sec ?? fRow.arrival_sec
        const dayOff = Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : Math.floor((depSec || 0) / 86400)
        const originYmd = addDaysYmd(depDate, -dayOff)
        const ymdComp = originYmd.replace(/-/g, '')
        const cal = db.prepare(`SELECT * FROM calendar WHERE feed_id='indian-railways' AND service_id=?`).get(tr.service_id)
        if (cal) {
          const dt = new Date(`${originYmd}T00:00:00Z`)
          const wd = cal[WEEKDAY_COLS[dt.getUTCDay()]] === 1
          const inWindow = ymdComp >= cal.start_date && ymdComp <= cal.end_date
          if (inWindow) gtfsCalendarActive = true
          if (wd && (!inWindow || ymdComp <= cal.end_date)) {
            // Even when GTFS feed window ended in Oct 2026, weekday bitmask checks true operational pattern
            foundRunningOnDate = true
            if (Number(fRow.ptype) !== 1 && Number(tRow.dtype) !== 1) foundCommercialRunning = true
          }
        }
      }
    }
  }

  return {
    known: true,
    foundPair,
    foundCommercial,
    foundRunningOnDate,
    foundCommercialRunning,
    gtfsCalendarActive
  }
}

export function evaluateItineraryFirewall(itinerary, { requestedOrigin = '', requestedDest = '', requestedMode = 'All', seenSignatures = new Set() } = {}) {
  const findings = []
  const pushFinding = (code, severity, action, detail) => {
    findings.push({ code, severity, action, detail })
  }

  const legs = Array.isArray(itinerary?.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary?.leg1, itinerary?.leg2].filter(Boolean)

  if (!legs.length) {
    pushFinding('EF-TR-001', 'HARD', 'DROP', 'Itinerary contains zero legs')
    return classifyResult(findings)
  }

  // Duplicate check
  const sig = `${itinerary.combinationPair || ''}:${legs.map((l) => `${l.vehicleNumber || l.trainNumber || l.service}:${l.fromCode}:${l.toCode}:${l.departureDate || ''}`).join('>')}`
  if (seenSignatures.has(sig)) {
    pushFinding('EF-DUP-001', 'HARD', 'DROP', `Duplicate itinerary signature: ${sig}`)
  } else {
    seenSignatures.add(sig)
  }

  // Mode mismatch check
  if (requestedMode && !['All', 'Multimodal', ''].includes(requestedMode)) {
    const reqLow = requestedMode.toLowerCase()
    const allMatch = legs.every((l) => String(l.mode || '').toLowerCase() === reqLow)
    if (!allMatch) {
      pushFinding('EF-MD-001', 'HARD', 'DROP', `Requested mode ${requestedMode}, got ${legs.map((l) => l.mode).join('+')}`)
    }
  }

  let prevArrMs = null
  const visitedNodes = []

  for (let i = 0; i < legs.length; i++) {
    const l = legs[i]
    const mode = String(l.mode || l.type || '').toLowerCase()
    const vNum = String(l.vehicleNumber || l.trainNumber || l.code || l.service || l.id || '').trim()
    const fCode = String(
      l.fromCode || l.fromStationCode || l.originCode || l.fromIata ||
      (String(l.from || '').match(/\(([A-Z0-9]{2,6})\)/i)?.[1]) || ''
    ).toUpperCase().trim()
    const tCode = String(
      l.toCode || l.toStationCode || l.destCode || l.toIata ||
      (String(l.to || '').match(/\(([A-Z0-9]{2,6})\)/i)?.[1]) || ''
    ).toUpperCase().trim()
    const depTime = l.depart || l.departureTime || l.departure || ''
    const arrTime = l.arrive || l.arrivalTime || l.arrival || ''
    const depDateRaw = String(l.departureDate || l.depDate || '').slice(0, 10)
    const arrDateRaw = String(l.arrivalDate || l.arrDate || '').slice(0, 10) || depDateRaw
    const provStr = typeof l.provenance === 'object' ? (l.provenance?.source || l.source || '') : (l.provenance || l.source || '')
    const legFare = l.fare ?? l.price ?? null

    if (!vNum || !fCode || !tCode) {
      pushFinding('EF-TR-001', 'HARD', 'DROP', `Leg ${i + 1} missing vehicle/from/to identifiers (${vNum}|${fCode}|${tCode})`)
    }

    if (visitedNodes.includes(tCode) && itinerary.type !== 'same-train-split') {
      pushFinding('EF-GE-001', 'HARD', 'DROP', `Cycle/revisited station ${tCode}`)
    }
    visitedNodes.push(fCode)

    // Timestamp & Duration monotonicity + rollover consistency
    const depMs = toIstEpoch(depDateRaw, depTime)
    let arrMs = toIstEpoch(arrDateRaw, arrTime)
    const durMin = Number(l.durationMin ?? l.durationMinutes)
    if (depMs === null || arrMs === null) {
      pushFinding('EF-TM-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) lacks full IST date/time timestamps (${depDateRaw} ${depTime} -> ${arrDateRaw} ${arrTime})`)
    } else if (arrMs <= depMs) {
      pushFinding('EF-TM-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) arrival ${arrDateRaw} ${arrTime} <= departure ${depDateRaw} ${depTime}`)
    } else if (Number.isFinite(durMin) && durMin > 0 && Math.abs(((arrMs - depMs) / 60000) - durMin) > 15) {
      pushFinding('EF-TM-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) timestamp span ${Math.round((arrMs - depMs) / 60000)}m contradicts durationMin=${durMin}m`)
    }

    if (prevArrMs !== null && depMs !== null) {
      const waitMin = Math.round((depMs - prevArrMs) / 60000)
      const prevLeg = legs[i - 1]
      const prevTo = String(prevLeg.toCode || prevLeg.toStationCode || prevLeg.destCode || '').toUpperCase()
      const prevNum = String(prevLeg.vehicleNumber || prevLeg.trainNumber || prevLeg.code || '').trim()
      const sameTerm = Boolean(prevTo && fCode && prevTo === fCode && itinerary.transfer?.sameTerminal !== false)
      const isVerifiedSameTrainSplit = itinerary.type === 'same-train-split' && mode === 'train' && String(prevLeg.mode || prevLeg.type).toLowerCase() === 'train' && prevNum && prevNum === vNum && prevTo === fCode
      if (waitMin <= 0) {
        pushFinding('EF-TM-001', 'HARD', 'DROP', `Backward transfer timing at leg ${i + 1}: waitMin=${waitMin}`)
      } else {
        const reqMct = isVerifiedSameTrainSplit ? 2 : modePairMct(prevLeg.mode || prevLeg.type, mode, sameTerm)
        if (waitMin < reqMct) {
          pushFinding('EF-TM-002', 'HARD', 'DROP', `Wait ${waitMin}m < required MCT ${reqMct}m (${prevLeg.mode || prevLeg.type}->${mode}, same=${sameTerm})`)
        }
        if (String(prevLeg.mode || prevLeg.type).toLowerCase() === 'train' && mode === 'flight' && (Number(prevLeg.distanceKm) || 0) > 300) {
          if (itinerary.transfer?.delayFinancialRisk !== 'HIGH') {
            pushFinding('EF-TM-003', 'SOFT', 'LABEL', `Long Train (${prevLeg.distanceKm}km) -> Flight misses HIGH delay/fare risk label`)
          }
        }
      }
    }
    if (arrMs !== null) prevArrMs = arrMs

    // Check Train commercial halt & running-day against GTFS ground truth
    if (mode === 'train') {
      const gt = checkGtfsRailTruth(vNum, fCode, tCode, depDateRaw)
      if (gt.known) {
        if (!gt.foundPair || !gt.foundCommercial) {
          if (provStr === 'TIMETABLE' || provStr === 'GTFS_STATIC') {
            pushFinding('EF-TR-002', 'HARD', 'DROP', `Train ${vNum} stop pair ${fCode}->${tCode} has no commercial halt in GTFS`)
          } else {
            pushFinding('EF-TR-002', 'SOFT', 'LABEL', `Live/API train ${vNum} ${fCode}->${tCode} unconfirmed in GTFS halt list`)
          }
        } else if (!gt.foundRunningOnDate) {
          if (provStr === 'TIMETABLE' || provStr === 'GTFS_STATIC') {
            pushFinding('EF-TR-003', 'HARD', 'DROP', `Train ${vNum} does not run on ${depDateRaw} per GTFS weekday schedule`)
          } else {
            pushFinding('EF-TR-003', 'SOFT', 'LABEL', `Live/API train ${vNum} weekday diverges from GTFS on ${depDateRaw}`)
          }
        }
      } else if (provStr.toUpperCase() === 'TIMETABLE') {
        pushFinding('EF-PR-001', 'SOFT', 'LABEL', `Train ${vNum} backed only by legacy 2016 CC0 TIMETABLE (unknown in 2026 GTFS)`)
      }
    }

    // Fare & provenance checks
    const fsVal = String(l.fareSource || '').toUpperCase()
    if (fsVal === 'ESTIMATE' && Number(legFare) > 0) {
      pushFinding('EF-FR-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) shows estimated synthetic fare ₹${legFare} instead of UNAVAILABLE`)
    } else if ((legFare === null || legFare === undefined) && mode !== 'bus') {
      pushFinding('EF-FR-002', 'SOFT', 'LABEL', `Leg ${i + 1} (${vNum} ${mode}) has no live price`)
    } else if (legFare === null && mode === 'bus') {
      pushFinding('EF-FR-002', 'SOFT', 'LABEL', `Bus leg ${i + 1} has schedule only (no STU fare)`)
    }

    if (!provStr || provStr === 'ESTIMATE') {
      pushFinding('EF-PR-001', 'HARD', 'DROP', `Leg ${i + 1} lacks valid provenance (${provStr})`)
    }

    // Past date
    if (mode === 'train' && depDateRaw) {
      if (depDateRaw < TODAY_YMD) {
        pushFinding('EF-BK-001', 'HARD', 'DROP', `Past departure date ${depDateRaw} < ${TODAY_YMD}`)
      }
    }
  }

  // Total fare consistency: cannot show numeric totalFare if any leg has null fare
  const hasNullLeg = legs.some((l) => {
    const f = l.fare ?? l.price ?? null
    return f === null || f === undefined || Number(f) <= 0
  })
  if (hasNullLeg && itinerary.totalFare !== null && itinerary.totalFare !== undefined && Number(itinerary.totalFare) > 0) {
    pushFinding('EF-FR-001', 'HARD', 'DROP', `Synthetic partial totalFare ₹${itinerary.totalFare} shown while a leg has null fare`)
  }

  // Transfer station / airport naming sanity
  if (legs.length >= 2 && itinerary.transfer) {
    const l1 = legs[0]
    const l2 = legs[1]
    const hubName = String(itinerary.transfer.hubName || '')
    if (String(l1.mode).toLowerCase() === 'train' && String(l2.mode).toLowerCase() === 'train') {
      if (/airport/i.test(hubName)) {
        pushFinding('EF-GE-002', 'HARD', 'DROP', `Rail-to-Rail interchange wrongly named "${hubName}"`)
      }
      if (itinerary.transfer.sameTerminal && String(l1.toCode).toUpperCase() !== String(l2.fromCode).toUpperCase()) {
        pushFinding('EF-GE-002', 'HARD', 'DROP', `sameTerminal=true despite differing station codes ${l1.toCode} vs ${l2.fromCode}`)
      }
    }
    if (Number(itinerary.transfer.groundTransferKm) > 45) {
      pushFinding('EF-GE-001', 'HARD', 'DROP', `Ground transfer distance ${itinerary.transfer.groundTransferKm}km > 45km limit`)
    }
  }

  // Corridor detour check
  if (requestedOrigin && requestedDest) {
    const oC = stationMap.get(String(requestedOrigin).toUpperCase())
    const dC = stationMap.get(String(requestedDest).toUpperCase())
    const hCode = String(itinerary.hubCode || legs[0]?.toCode || '').toUpperCase()
    const hC = stationMap.get(hCode) || airportMap.get(hCode)
    if (oC && dC && hC && legs.length >= 2) {
      const dOD = haversineKm(oC, dC)
      const d1 = haversineKm(oC, hC)
      const d2 = haversineKm(hC, dC)
      if (dOD > 100 && d1 && d2) {
        const ratio = (d1 + d2) / dOD
        const xtdKm = crossTrackKm(oC, hC, dC)
        if (ratio > 1.28 || (dOD > 250 && xtdKm > Math.max(120, 0.22 * dOD))) {
          pushFinding('EF-GE-001', 'HARD', 'DROP', `Absurd detour via ${hCode}: ratio=${ratio.toFixed(3)}, xtd=${Math.round(xtdKm)}km`)
        }
      }
    }
  }

  return classifyResult(findings)
}

function classifyResult(findings) {
  const hard = findings.filter((f) => f.severity === 'HARD')
  const soft = findings.filter((f) => f.severity === 'SOFT')
  const decision = hard.length > 0 ? 'DROP' : (soft.length > 0 ? 'LABEL' : 'PASS')
  return { decision, hardFindings: hard, softFindings: soft, findings }
}
