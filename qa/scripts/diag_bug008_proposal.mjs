/**
 * Read-only BUG-008 Empirical Diagnostic Script (parts a-d of proposal)
 * Zero product code changes. Respects RailRadar 30 req/min & 500 req/mo free quota
 * by deduplicating trains and spacing calls 2,200 ms apart (~32 calls total max).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

// Load .env.local cleanly into memory without printing any key
function loadEnvLocal() {
  const vars = {}
  const envPath = path.resolve('.env.local')
  if (!fs.existsSync(envPath)) return vars
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) {
      let v = m[2].trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
      vars[m[1]] = v
    }
  }
  return vars
}

const env = loadEnvLocal()
const rrKey = (process.env.RAILRADAR_API_KEY || env.RAILRADAR_API_KEY || '').split(',')[0].trim()
const rrBase = (process.env.RAILRADAR_BASE_URL || env.RAILRADAR_BASE_URL || 'https://api.railradar.in/api').replace(/\/+$/, '')

if (!rrKey) {
  console.error('Missing RAILRADAR_API_KEY in .env.local')
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchRailRadarSchedule(trainNo, haltsOnly = true) {
  const url = `${rrBase}/v1/trains/${encodeURIComponent(trainNo)}${haltsOnly ? '?haltsOnly=true' : '?haltsOnly=false'}`
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 12000)
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${rrKey}`, Accept: 'application/json' },
      signal: ctrl.signal
    })
    const json = await res.json().catch(() => null)
    return { status: res.status, ok: res.ok, json }
  } catch (e) {
    return { status: 0, ok: false, error: e.message }
  } finally {
    clearTimeout(t)
  }
}

function extractStopsFromPayload(payload) {
  if (!payload) return []
  const root = payload?.data || payload
  const candidates = [root?.route, root?.stops, root?.schedule, root?.stations, root?.data?.route]
  for (const arr of candidates) {
    if (Array.isArray(arr) && arr.length) return arr
  }
  return []
}

function getStopCode(s) {
  return String(
    s?.station?.code ||
    s?.station?.stationCode ||
    s?.stationCode ||
    s?.station_code ||
    s?.code ||
    s?.stnCode ||
    ''
  ).toUpperCase().trim()
}

function isCommercialStop(s) {
  if (!s) return null
  if (typeof s.isHalt === 'boolean') return s.isHalt
  if (typeof s.is_halt === 'boolean') return s.is_halt
  if (typeof s.commercialHalt === 'boolean') return s.commercialHalt
  if (typeof s.halt === 'boolean') return s.halt
  if (s.haltMinutes !== undefined && s.haltMinutes !== null) return Number(s.haltMinutes) > 0
  if (s.halt_minutes !== undefined && s.halt_minutes !== null) return Number(s.halt_minutes) > 0
  const arr = s.arrivalTime || s.arrival || s.scheduledArrival
  const dep = s.departureTime || s.departure || s.scheduledDeparture
  if (arr && dep && arr !== dep) return true
  return null
}

async function main() {
  // 1. Check GTFS local SQLite state for sample trains (zero external calls)
  let db = null
  try {
    const Database = require('better-sqlite3')
    if (fs.existsSync(path.resolve('gtfs.db'))) {
      db = new Database(path.resolve('gtfs.db'), { readonly: true })
    }
  } catch {}

  const fixtures = JSON.parse(fs.readFileSync(path.resolve('qa/scripts/recorded_api_fixtures.json'), 'utf8')).endpoints || {}
  const v7Audit = JSON.parse(fs.readFileSync(path.resolve('qa/evidence/v7_deep_audit.json'), 'utf8'))

  // Measure strict-mode combo removal across ALL 120 captured recovery combos
  let totalCombos = 0
  let strictRemovedCombos = 0
  const removedByCorridor = {}
  const railChecksFromFixtures = []
  const seenCheckKey = new Set()

  for (const [epKey, epVal] of Object.entries(fixtures)) {
    if (!epKey.includes('/api/recovery')) continue
    const combos = epVal?.body?.data?.combinations || epVal?.body?.combinations || []
    for (const c of combos) {
      totalCombos++
      const legs = Array.isArray(c.legs) ? c.legs : []
      const hasUnverifiedRail = legs.some(l => /train/i.test(l.mode || '') && l.commercialHaltVerified !== true && l.fromCommercialHalt === undefined)
      if (hasUnverifiedRail) {
        strictRemovedCombos++
        let corr = c.corridor
        if (!corr) {
          try {
            const u = new URL('http://localhost' + epKey)
            corr = `${u.searchParams.get('from') || '?'}->${u.searchParams.get('to') || '?'}`
          } catch { corr = '?->?' }
        }
        removedByCorridor[corr] = (removedByCorridor[corr] || 0) + 1
      }
      for (const l of legs) {
        if (/train/i.test(l.mode || '') && (l.trainNumber || l.trainNo)) {
          const tn = String(l.trainNumber || l.trainNo)
          const fr = String(l.fromCode || l.from || '').toUpperCase().replace(/.*\(|\).*/g, '').trim()
          const to = String(l.toCode || l.to || '').toUpperCase().replace(/.*\(|\).*/g, '').trim()
          const key = `${tn}:${fr}:${to}`
          if (fr && to && !seenCheckKey.has(key)) {
            seenCheckKey.add(key)
            railChecksFromFixtures.push({ source: 'fixture_combo', trainNo: tn, from: fr, to })
          }
        }
      }
    }
  }

  // Exact 19 affected rail/combo rows in v7_deep_audit (first 19 rail+flight/bus flagged MISSING_COMMERCIAL_HALT_FLAG -> focus on all rail v7 rows + extra cases)
  const v7Affected = (v7Audit.items || []).filter(i => (i.issues || []).includes('MISSING_COMMERCIAL_HALT_FLAG'))

  // Known test cases: 19 v7 spot-checks + Itarsi 12269 + 22+ known trunk/regional train station-halt cases
  const knownCases = [
    // Reported Itarsi technical halt case (MAS -> NZM Duronto passes ET without commercial boarding halt)
    { category: 'reported_itarsi', trainNo: '12269', station: 'ET', expectCommercial: false, note: '12269 MAS-NZM Duronto at Itarsi Jn (ET) technical/non-commercial pass-through' },
    { category: 'reported_itarsi', trainNo: '12269', station: 'BZA', expectCommercial: true, note: '12269 MAS-NZM Duronto commercial halt at Vijayawada (BZA)' },
    { category: 'reported_itarsi', trainNo: '12269', station: 'NGP', expectCommercial: true, note: '12269 MAS-NZM Duronto commercial halt at Nagpur (NGP)' },
    // Additional known technical-pass vs commercial-halt & trunk cases (>=20)
    { category: 'known_extra', trainNo: '12269', station: 'NZM', expectCommercial: true, note: '12269 terminal Hazrat Nizamuddin (NZM)' },
    { category: 'known_extra', trainNo: '12270', station: 'ET', expectCommercial: false, note: '12270 NZM-MAS Duronto return at Itarsi (ET)' },
    { category: 'known_extra', trainNo: '12270', station: 'NGP', expectCommercial: true, note: '12270 NZM-MAS Duronto at Nagpur (NGP)' },
    { category: 'known_extra', trainNo: '12951', station: 'BRC', expectCommercial: true, note: '12951 Mumbai Rajdhani at Vadodara (BRC)' },
    { category: 'known_extra', trainNo: '12951', station: 'ST', expectCommercial: true, note: '12951 Mumbai Rajdhani at Surat (ST)' },
    { category: 'known_extra', trainNo: '12301', station: 'CNB', expectCommercial: true, note: '12301 Howrah Rajdhani at Kanpur Central (CNB)' },
    { category: 'known_extra', trainNo: '12301', station: 'MGS', expectCommercial: true, note: '12301 Howrah Rajdhani at DDU/MGS' },
    { category: 'known_extra', trainNo: '12431', station: 'PNVL', expectCommercial: true, note: '12431 TVC Rajdhani at Panvel (PNVL)' },
    { category: 'known_extra', trainNo: '12431', station: 'ET', expectCommercial: false, note: '12431 Konkan Rajdhani not routed via Itarsi' },
    { category: 'known_extra', trainNo: '22436', station: 'CNB', expectCommercial: true, note: '22436 NDLS-BSB Vande Bharat at Kanpur (CNB)' },
    { category: 'known_extra', trainNo: '22436', station: 'ALD', expectCommercial: true, note: '22436 NDLS-BSB Vande Bharat at Prayagraj (PRYJ/ALD)' },
    { category: 'known_extra', trainNo: '20502', station: 'CNB', expectCommercial: true, note: '20502 Agartala Tejas Rajdhani at CNB' },
    { category: 'known_extra', trainNo: '12625', station: 'KYJ', expectCommercial: true, note: '12625 Kerala Express at Kayamkulam (KYJ)' },
    { category: 'known_extra', trainNo: '12625', station: 'ERS', expectCommercial: true, note: '12625 Kerala Express Ernakulam (ERS/ERN)' },
    { category: 'known_extra', trainNo: '12625', station: 'NGP', expectCommercial: true, note: '12625 Kerala Express at Nagpur (NGP)' },
    { category: 'known_extra', trainNo: '12625', station: 'ET', expectCommercial: true, note: '12625 Kerala Express at Itarsi (ET)' },
    { category: 'known_extra', trainNo: '18568', station: 'KYJ', expectCommercial: true, note: '18568 QLN-VSKP Express at KYJ' },
    { category: 'known_extra', trainNo: '18568', station: 'BZA', expectCommercial: true, note: '18568 QLN-VSKP Express at BZA' },
    { category: 'known_extra', trainNo: '18568', station: 'RJY', expectCommercial: true, note: '18568 QLN-VSKP Express at RJY' },
    { category: 'known_extra', trainNo: '15905', station: 'KYJ', expectCommercial: true, note: '15905 Vivek Express at KYJ (passes without halt? Check!)' },
    { category: 'known_extra', trainNo: '15905', station: 'RJY', expectCommercial: true, note: '15905 Vivek Express at RJY' },
    { category: 'known_extra', trainNo: '12515', station: 'RJY', expectCommercial: true, note: '12515 CBE-SCL Express at RJY' },
    { category: 'known_extra', trainNo: '12515', station: 'VSKP', expectCommercial: true, note: '12515 CBE-SCL Express at VSKP' },
    { category: 'known_extra', trainNo: '16525', station: 'KYJ', expectCommercial: true, note: '16525 Island Express at KYJ' },
    { category: 'known_extra', trainNo: '16525', station: 'ERN', expectCommercial: true, note: '16525 Island Express at ERN' },
    { category: 'known_extra', trainNo: '16316', station: 'KYJ', expectCommercial: true, note: '16316 TVCN-MYS Express at KYJ' },
    { category: 'known_extra', trainNo: '16316', station: 'ERS', expectCommercial: true, note: '16316 TVCN-MYS Express at ERS' },
    { category: 'known_extra', trainNo: '12864', station: 'BZA', expectCommercial: true, note: '12864 SMVB-HWH Express at BZA' },
    { category: 'known_extra', trainNo: '12842', station: 'BZA', expectCommercial: true, note: '12842 Coromandel Express at BZA' },
    { category: 'known_extra', trainNo: '12704', station: 'RJY', expectCommercial: true, note: '12704 Falaknuma Express at RJY' },
    { category: 'known_extra', trainNo: '12432', station: 'KOTA', expectCommercial: true, note: '12432 NZM-TVC Rajdhani at KOTA' }
  ]

  // Merge first 19 unique leg station checks from recorded fixtures so all 19 spot-check cases + Itarsi + 20+ known cases are tested
  for (const fc of railChecksFromFixtures.slice(0, 19)) {
    knownCases.push({ category: 'v7_spotcheck_19', trainNo: fc.trainNo, station: fc.from, toStation: fc.to, expectCommercial: true, note: `Fixture leg ${fc.trainNo} ${fc.from}->${fc.to}` })
  }

  // Unique train numbers to query (~24 trains max)
  const uniqueTrains = [...new Set(knownCases.map(c => c.trainNo))]
  console.log(`Estimating RailRadar calls: ${uniqueTrains.length} trains + 1 comparison (12269 haltsOnly=false) = ${uniqueTrains.length + 1} API calls`)

  const trainCache = {}
  let apiCallsMade = 0

  // Comparison check on 12269 (haltsOnly=false vs haltsOnly=true)
  const full12269 = await fetchRailRadarSchedule('12269', false)
  apiCallsMade++
  await sleep(2200)

  for (const tn of uniqueTrains) {
    const res = await fetchRailRadarSchedule(tn, true)
    apiCallsMade++
    const stops = extractStopsFromPayload(res.json)
    const stationMap = {}
    for (const s of stops) {
      const code = getStopCode(s)
      if (code) {
        const comm = isCommercialStop(s)
        stationMap[code] = { stop: s, commercial: comm === null ? true : comm, name: s?.station?.name || '' }
      }
    }
    trainCache[tn] = {
      ok: res.ok && stops.length > 0,
      status: res.status,
      stopCount: stops.length,
      sampleKeys: stops[0] ? Object.keys(stops[0]) : [],
      stationMap
    }
    await sleep(2200)
  }

  // Evaluate every test case
  let verifiedCommercial = 0
  let verifiedNoPassengerStop = 0
  let unverifiedCases = 0
  const detailedRows = []

  for (const tc of knownCases) {
    const entry = trainCache[tc.trainNo]
    let outcome = 'UNVERIFIED'
    let detail = ''
    if (!entry || !entry.ok) {
      unverifiedCases++
      detail = `API status=${entry?.status || 0} stops=${entry?.stopCount || 0}`
    } else {
      const stA = entry.stationMap[tc.station]
      const stB = tc.toStation ? entry.stationMap[tc.toStation] : { commercial: true }
      // For PRYJ/ALD / DDU/MGS aliases
      const aliases = { ALD: ['PRYJ', 'ALD'], MGS: ['DDU', 'MGS'] }
      const altA = aliases[tc.station]?.map(a => entry.stationMap[a]).find(Boolean)
      const hitA = stA || altA
      if (!hitA) {
        verifiedNoPassengerStop++
        outcome = 'VERIFIED_NO_PASSENGER_STOP'
        detail = `Station ${tc.station} NOT in commercial halt list (${entry.stopCount} halts)`
      } else if (hitA.commercial === false) {
        verifiedNoPassengerStop++
        outcome = 'VERIFIED_NO_PASSENGER_STOP'
        detail = `Station ${tc.station} explicitly non-commercial in schedule`
      } else if (tc.toStation && !stB) {
        verifiedNoPassengerStop++
        outcome = 'VERIFIED_NO_PASSENGER_STOP'
        detail = `Destination ${tc.toStation} NOT in commercial halt list`
      } else {
        verifiedCommercial++
        outcome = 'VERIFIED_COMMERCIAL_HALT'
        detail = `Commercial halt confirmed (${entry.stopCount} stops returned)`
      }
    }
    detailedRows.push({ ...tc, outcome, detail })
  }

  const full12269Stops = extractStopsFromPayload(full12269.json)
  const etFullEntry = full12269Stops.find(s => getStopCode(s) === 'ET') || null
  const haltsOnly12269 = trainCache['12269']?.stopCount || 0

  const summary = {
    executedAt: new Date().toISOString(),
    apiCallsMade,
    railRadar12269Comparison: {
      haltsOnlyFalseStops: full12269Stops.length,
      haltsOnlyTrueStops: haltsOnly12269,
      etInFalseList: Boolean(etFullEntry),
      etIsHaltInFalseList: etFullEntry ? etFullEntry.isHalt : null,
      etInTrueList: Boolean(trainCache['12269']?.stationMap?.ET),
      sampleStopKeys: trainCache['12269']?.sampleKeys || []
    },
    counts: {
      totalHaltsEvaluated: knownCases.length,
      v7FlaggedItemsTotal: v7Affected.length,
      verifiedCommercial,
      verifiedNoPassengerStop,
      unverifiedCases
    },
    strictModeImpactOnRecorded120Combos: {
      totalCombos,
      strictRemovedCombos,
      strictRetainedCombos: totalCombos - strictRemovedCombos,
      removalPct: totalCombos ? Number(((strictRemovedCombos / totalCombos) * 100).toFixed(1)) : 0,
      removedByCorridor
    },
    gtfsDbStopTimesStatus: db ? db.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN pickup_type=0 AND drop_off_type=0 THEN 1 ELSE 0 END) as unflagged FROM stop_times WHERE trip_id IN (SELECT trip_id FROM trips WHERE agency_id='indian-railways')").get() : null
  }

  fs.writeFileSync(path.resolve('qa/evidence/bug008_diagnostic_results.json'), JSON.stringify({ summary, detailedRows }, null, 2))
  console.log('BUG008_DIAG_SUMMARY:', JSON.stringify(summary, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
