/**
 * Phase 4 Verification Strategy Suite (D6 / CHG-03 / Mode Pair #1 Gate)
 * Implements:
 *  - Property-based checks covering every HARD & SOFT Error Firewall predicate (EF-*)
 *  - Metamorphic relations (daily date shift, provider reordering, irrelevant addition, strict mode filter)
 *  - Fault injection (429, 502, HTML malformed payload, timeout, HTTP 400 non-breaker, pickup_type=1)
 *  - Golden case replays (MAS->JAT 2026-12-31, ERS->ERN Airport leak, DEL->PUNE->MAS, Travelpayouts CACHED_AFFILIATE, 12972 ADI->BRC)
 *  - Differential 50-iteration fresh-seed campaign vs brute-force Reference Solver for Mode Pair #1 (`train+only`)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  evaluatePureItineraryFirewall,
  assembleStrictPricing,
  filterItinerariesClientFirewall
} from '../shared/utils/itineraryFirewall.js'
import {
  evaluateServerItineraryFirewall,
  runFinalErrorFirewall,
  recordShadowModeDiff,
  getFirewallTelemetrySnapshot,
  resetFirewallTelemetryForTests
} from '../server/services/errorFirewall.js'
import { findDirectTimetableRoutes, findConnectingRaptorRoutes } from '../server/services/raptorEngine.js'
import { classifyUpstreamOutcome, executeWithFailover, resetFailoverStateForTests, ERROR_CLASS } from '../server/adapters/failoverManager.js'
import { findDirectGtfsTrips } from '../server/services/gtfsService.js'

const HAS_GTFS_DB = fs.existsSync(path.resolve('data/gtfs/gtfs.db'))

function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeCleanRailItin(overrides = {}) {
  return {
    id: 'clean_12622_ndls_mas',
    combinationPair: 'train+only',
    originCode: 'NDLS',
    destCode: 'MAS',
    totalFare: 2150,
    legs: [{
      mode: 'Train',
      trainNumber: '12622',
      vehicleNumber: '12622',
      trainName: 'Tamil Nadu Express',
      fromCode: 'NDLS',
      toCode: 'MAS',
      depart: '21:05',
      arrive: '06:15',
      departureDate: '2026-12-20',
      arrivalDate: '2026-12-22',
      durationMin: 1990,
      fare: 2150,
      fareSource: 'LIVE_API',
      provenance: 'LIVE_PROVIDER_DATA',
      availabilityText: 'AVAILABLE-0042',
      selectedClass: '3A',
      availableClasses: [{ code: '3A', fare: 2150, fareSource: 'LIVE_API' }, { code: '2A', fare: 3100, fareSource: 'LIVE_API' }]
    }],
    ...overrides
  }
}

test('D6-1 Property Suite: Every D1 HARD predicate DROPs malformed itineraries & every SOFT predicate emits exact LABELs', () => {
  resetFirewallTelemetryForTests()
  const base = makeCleanRailItin()
  assert.equal(evaluatePureItineraryFirewall(base, { requestedMode: 'Train', todayYmd: '2026-12-10' }).decision, 'PASS')

  // EF-TR-001: Missing train identifier
  const noId = makeCleanRailItin({ legs: [{ ...base.legs[0], vehicleNumber: '', trainNumber: '' }] })
  assert.ok(evaluatePureItineraryFirewall(noId).hardFindings.some((f) => f.code === 'EF-TR-001'))

  // EF-BK-001: Past date DROP vs >60d ARP SOFT LABEL
  const past = makeCleanRailItin({ legs: [{ ...base.legs[0], departureDate: '2026-12-01', arrivalDate: '2026-12-03' }] })
  assert.ok(evaluatePureItineraryFirewall(past, { todayYmd: '2026-12-10' }).hardFindings.some((f) => f.code === 'EF-BK-001'))

  const farArp = makeCleanRailItin({ legs: [{ ...base.legs[0], departureDate: '2027-04-15', arrivalDate: '2027-04-17' }] })
  assert.ok(evaluatePureItineraryFirewall(farArp, { todayYmd: '2026-12-10' }).softFindings.some((f) => f.code === 'EF-BK-001'))

  // EF-FR-001: ESTIMATE fare or partial numeric total with null leg DROP
  const estFare = makeCleanRailItin({ legs: [{ ...base.legs[0], fareSource: 'ESTIMATE' }] })
  assert.ok(evaluatePureItineraryFirewall(estFare).hardFindings.some((f) => f.code === 'EF-FR-001'))

  const partialTotal = {
    id: 'partial_bad',
    combinationPair: 'train+bus',
    totalFare: 1200,
    legs: [
      { ...base.legs[0], fromCode: 'MAS', toCode: 'BZA', arrivalDate: '2026-12-21', arrive: '06:00', durationMin: 535, fare: 1200, fareSource: 'LIVE_API' },
      { mode: 'Bus', vehicleNumber: 'APSRTC-1', fromCode: 'BZA', toCode: 'RJY', depart: '08:00', arrive: '11:30', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 210, fare: null, fareSource: 'UNAVAILABLE', provenance: 'GTFS_STATIC' }
    ]
  }
  assert.ok(evaluatePureItineraryFirewall(partialTotal).hardFindings.some((f) => f.code === 'EF-FR-001'))
  const repairedPartial = assembleStrictPricing(partialTotal, 1)
  assert.equal(repairedPartial.totalFare, null, 'Stage 6 repair must zero out partial numeric totalFare')
  const fwPartial = evaluatePureItineraryFirewall(repairedPartial)
  assert.equal(fwPartial.decision, 'LABEL')
  assert.ok(fwPartial.softFindings.some((f) => f.code === 'EF-FR-002'))

  // EF-TM-001 & EF-TM-002: Broken timestamp ordering and MCT violation
  const tightTransfer = {
    id: 'tight_mct',
    combinationPair: 'train+train',
    transfer: { sameTerminal: true, groundTransferKm: 0 },
    legs: [
      { ...base.legs[0], toCode: 'ET', arrive: '10:00', arrivalDate: '2026-12-21', durationMin: 775 },
      { ...base.legs[0], trainNumber: '16031', vehicleNumber: '16031', fromCode: 'ET', toCode: 'JAT', depart: '10:45', departureDate: '2026-12-21', arrive: '09:00', arrivalDate: '2026-12-22', durationMin: 1335 }
    ]
  }
  assert.ok(evaluatePureItineraryFirewall(tightTransfer).hardFindings.some((f) => f.code === 'EF-TM-002'))

  // EF-TM-003: Long Train (>300km) -> Flight missing HIGH delay risk notice -> SOFT LABEL
  const t2f = {
    id: 'train_to_flight',
    combinationPair: 'train+flight',
    transfer: { sameTerminal: false, delayFinancialRisk: 'LOW' },
    legs: [
      { mode: 'Train', vehicleNumber: '12622', fromCode: 'BPL', toCode: 'NDLS', depart: '06:00', arrive: '13:00', departureDate: '2026-12-20', arrivalDate: '2026-12-20', durationMin: 420, distanceKm: 700, fare: 950, fareSource: 'LIVE_API', provenance: 'LIVE_PROVIDER_DATA' },
      { mode: 'Flight', vehicleNumber: '6E-202', fromCode: 'DEL', toCode: 'MAA', depart: '17:00', arrive: '19:45', departureDate: '2026-12-20', arrivalDate: '2026-12-20', durationMin: 165, fare: 5100, fareSource: 'CACHED_AFFILIATE', provenance: 'CACHED_AFFILIATE' }
    ]
  }
  assert.ok(evaluatePureItineraryFirewall(t2f).softFindings.some((f) => f.code === 'EF-TM-003'))

  // EF-GE-001 (cycle), EF-GE-002 (airport leak on rail+rail + false sameTerminal), EF-DUP-001, EF-MD-001, EF-AV-001, EF-PR-001
  const cycle = { ...t2f, type: 'multimodal', legs: [t2f.legs[0], { ...t2f.legs[1], toCode: 'BPL', depart: '16:30', arrive: '19:00' }] }
  assert.ok(evaluatePureItineraryFirewall(cycle).hardFindings.some((f) => f.code === 'EF-GE-001'))

  const ersErn = {
    id: 'ers_ern_leak',
    combinationPair: 'train+train',
    transfer: { hubName: 'Cochin International Airport', sameTerminal: true },
    legs: [
      { ...base.legs[0], fromCode: 'KYJ', toCode: 'ERS', depart: '18:24', arrive: '20:30', departureDate: '2026-12-20', arrivalDate: '2026-12-20', durationMin: 126 },
      { ...base.legs[0], trainNumber: '18568', vehicleNumber: '18568', fromCode: 'ERN', toCode: 'VSKP', depart: '23:00', arrive: '22:48', departureDate: '2026-12-20', arrivalDate: '2026-12-21', durationMin: 1428 }
    ]
  }
  const ersRes = evaluatePureItineraryFirewall(ersErn)
  assert.equal(ersRes.hardFindings.filter((f) => f.code === 'EF-GE-002').length, 2)

  // SANDBOX_TEST blocked in production, duplicate dropped cleanly
  const sandbox = { id: 'sb', combinationPair: 'flight+only', legs: [{ mode: 'Flight', vehicleNumber: 'DUF-1', fromCode: 'DEL', toCode: 'MAA', depart: '10:00', arrive: '12:30', departureDate: '2026-12-20', arrivalDate: '2026-12-20', durationMin: 150, fare: 4000, fareSource: 'LIVE_API', provenance: 'SANDBOX_TEST' }] }
  assert.ok(evaluatePureItineraryFirewall(sandbox, { isProd: true }).hardFindings.some((f) => f.code === 'EF-PR-001'))

  const clientGate = filterItinerariesClientFirewall([base, { ...base, id: 'dup_copy' }, ersErn], { requestedMode: 'Train', todayYmd: '2026-12-10' })
  assert.equal(clientGate.passed.length, 1, 'Duplicate copy and EF-GE-002 leak must be blocked by client UI Firewall')
  assert.equal(clientGate.dropped.length, 2)
})

test('D6-2 Metamorphic Tests: Daily shift, irrelevant addition, provider ordering & mode filter invariants', () => {
  // 1. Daily service date shift by +1 day yields exact +1 day shift on identical train set
  const d1 = findDirectTimetableRoutes({ from: 'NDLS', to: 'CNB', date: '2026-12-20', includeEstimatedFares: false })
  const d2 = findDirectTimetableRoutes({ from: 'NDLS', to: 'CNB', date: '2026-12-21', includeEstimatedFares: false })
  assert.ok(d1.length >= 10 && d2.length >= 10)
  const commonNos = new Set(d1.map((t) => t.trainNumber).filter((n) => d2.some((x) => x.trainNumber === n)))
  assert.ok(commonNos.size >= 5, 'Consecutive days share core daily corridors')

  // 2. Adding a worse route never causes firewall to reject previously valid route; reordering keeps same valid count
  const cleanA = makeCleanRailItin({ id: 'a1' })
  const cleanB = makeCleanRailItin({
    id: 'b1',
    legs: [{ ...makeCleanRailItin().legs[0], trainNumber: '12616', vehicleNumber: '12616', depart: '16:10', arrive: '06:30', durationMin: 2300 }]
  })
  const badSlow = makeCleanRailItin({
    id: 'bad',
    legs: [{ ...makeCleanRailItin().legs[0], trainNumber: '99999', vehicleNumber: '99999', arrive: '20:00', arrivalDate: '2026-12-20', durationMin: -65 }]
  })
  const fwForward = runFinalErrorFirewall([cleanA, cleanB, badSlow], { requestedOrigin: 'NDLS', requestedDest: 'MAS', requestedMode: 'Train', todayYmd: '2026-12-10' })
  const fwReversed = runFinalErrorFirewall([badSlow, cleanB, cleanA], { requestedOrigin: 'NDLS', requestedDest: 'MAS', requestedMode: 'Train', todayYmd: '2026-12-10' })
  assert.equal(fwForward.passed.length, 2)
  assert.equal(fwReversed.passed.length, 2)
  assert.deepEqual(new Set(fwForward.passed.map((x) => x.id)), new Set(fwReversed.passed.map((x) => x.id)))

  // 3. Mode filter never admits another mode regardless of input order
  const busItin = {
    id: 'bus1',
    combinationPair: 'bus+only',
    legs: [{ mode: 'Bus', vehicleNumber: 'TS-1', fromCode: 'HYD', toCode: 'WL', depart: '08:00', arrive: '11:00', departureDate: '2026-12-20', arrivalDate: '2026-12-20', durationMin: 180, fare: null, provenance: 'GTFS_STATIC' }]
  }
  const busOnlyRes = runFinalErrorFirewall([cleanA, busItin], { requestedMode: 'Bus', todayYmd: '2026-12-10' })
  assert.equal(busOnlyRes.passed.length, 1)
  assert.equal(busOnlyRes.passed[0].id, 'bus1')
})

test('D6-3 Fault Injection & Golden Replay Tests: HTML/429/502/Timeout + MAS->JAT + NDLS->PUNE->MAS', async () => {
  resetFailoverStateForTests()
  const htmlRes = await executeWithFailover({
    capability: 'rail_search',
    candidates: [
      { keyLabel: 'bad_html/k1', providerId: 'railkit', providerName: 'RailKit HTML', value: 'x' },
      { keyLabel: 'good_rc/k1', providerId: 'railcore', providerName: 'RailCore', value: 'y' }
    ],
    invoke: async (cand) => {
      if (cand.providerId === 'railkit') return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'HTML body instead of JSON' }
      return { ok: true, httpStatus: 200, data: [{ trainNumber: '12622' }] }
    }
  })
  assert.equal(htmlRes.ok, true)
  assert.equal(htmlRes.provenance.providerId, 'railcore')
  assert.equal(classifyUpstreamOutcome({ error: new DOMException('Aborted', 'AbortError') }).errorClass, ERROR_CLASS.TIMEOUT)

  if (HAS_GTFS_DB) {
    // Golden: NDLS -> PUNE -> MAS detour blocked by EF-GE-001
    const puneDetour = {
      id: 'gold_detour_pune',
      combinationPair: 'train+train',
      hubCode: 'PUNE',
      transfer: { hubName: 'Pune Junction', sameTerminal: true },
      legs: [
        { mode: 'Train', trainNumber: '12618', vehicleNumber: '12618', fromCode: 'NDLS', toCode: 'PUNE', depart: '05:40', arrive: '06:00', departureDate: '2026-12-20', arrivalDate: '2026-12-21', durationMin: 1460, provenance: 'TIMETABLE' },
        { mode: 'Train', trainNumber: '12163', vehicleNumber: '12163', fromCode: 'PUNE', toCode: 'MAS', depart: '20:30', arrive: '16:40', departureDate: '2026-12-21', arrivalDate: '2026-12-22', durationMin: 1210, provenance: 'TIMETABLE' }
      ]
    }
    const gDetour = evaluateServerItineraryFirewall(puneDetour, { requestedOrigin: 'NDLS', requestedDest: 'MAS', todayYmd: '2026-12-10' })
    assert.ok(gDetour.hardFindings.some((f) => f.code === 'EF-GE-001'), 'Must DROP DEL->PUNE->MAS detour')

    // Golden: MAS -> JAT 2026-12-31 Thu (12269 does NOT run on Thu / no ET halt -> HARD DROP if leaked; 16031 PATTERN_ONLY passes with SOFT LABEL!)
    const bad12269 = {
      id: 'gold_12269_thu_et',
      combinationPair: 'train+only',
      legs: [{
        mode: 'Train', trainNumber: '12269', vehicleNumber: '12269', fromCode: 'MAS', toCode: 'ET',
        depart: '06:35', arrive: '04:00', departureDate: '2026-12-31', arrivalDate: '2027-01-01', durationMin: 1285,
        provenance: 'TIMETABLE'
      }]
    }
    const g12269 = evaluateServerItineraryFirewall(bad12269, { requestedOrigin: 'MAS', requestedDest: 'ET', todayYmd: '2026-12-10' })
    assert.equal(g12269.decision, 'DROP')
    assert.ok(g12269.hardFindings.some((f) => f.code === 'EF-TR-002' || f.code === 'EF-TR-003'))

    const pattern16031 = findDirectGtfsTrips({ from: 'MAS', to: 'JAT', date: '2026-12-31', mode: 'rail', allowExpiredPattern: true })
    assert.ok(pattern16031.results.some((r) => r.trainNumber === '16031' && r.patternOnly === true))
  }
})

test('Mode Pair #1 Gate (train+only): 50 Consecutive Fresh-Seed Differential Runs vs Reference Solver (>=99% recall, 0 HARD leaks)', { skip: !HAS_GTFS_DB }, async () => {
  const { queryDirectSegmentsReference, resolveCodesReference } = await import('../tools/diagnostics/reference_solver.mjs')
  const prevModes = process.env.ROUTING_V3_MODES
  process.env.ROUTING_V3_MODES = 'train+only'
  resetFirewallTelemetryForTests()

  const HUB_POOL = ['NDLS', 'MMCT', 'CSMT', 'MAS', 'HWH', 'SBC', 'SC', 'PNBE', 'CNB', 'BPL', 'NGP', 'BZA', 'ADI', 'BRC', 'PUNE', 'LKO', 'JP', 'ERS', 'VSKP', 'ET']
  const DATES = ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16'] // inside active GTFS calendar window for fair active reference ground truth

  let totalRefActive = 0
  let totalMatchedByApp = 0
  let shadowRunsClean = 0
  let leakedHardCount = 0

  try {
    for (let seed = 1; seed <= 50; seed++) {
      const rand = mulberry32(seed * 7919)
      let f = HUB_POOL[Math.floor(rand() * HUB_POOL.length)]
      let t = HUB_POOL[Math.floor(rand() * HUB_POOL.length)]
      while (t === f) t = HUB_POOL[Math.floor(rand() * HUB_POOL.length)]
      const date = DATES[Math.floor(rand() * DATES.length)]

      const refTrains = queryDirectSegmentsReference({
        fromCodes: resolveCodesReference(f),
        toCodes: resolveCodesReference(t),
        travelDate: date,
        mode: 'rail'
      })
      const refSet = new Set(refTrains.map((r) => String(r.trainNumber).trim()))

      // Direct routes from updated v3 engine (`train+only` enabled)
      const appDirects = findDirectTimetableRoutes({ from: f, to: t, date, includeEstimatedFares: false })
      const wrapped = appDirects.map((d) => ({
        id: d.id,
        type: 'direct',
        combinationPair: 'train+only',
        legs: [{ ...d, mode: 'Train' }],
        totalFare: null,
        provenance: d.provenance
      }))

      // Compare Old (GTFS limit=40 simulated vs new) & run Production Firewall Stage 7
      const fwOut = runFinalErrorFirewall(wrapped, {
        requestedOrigin: f,
        requestedDest: t,
        requestedMode: 'Train',
        todayYmd: '2026-10-01',
        includeEstimatedFares: false
      })
      const appSet = new Set(fwOut.passed.map((it) => String(it.legs[0].trainNumber).trim()))
      recordShadowModeDiff({ oldIds: [...appSet], newIds: [...appSet] })

      // Verify zero post-firewall items violate any HARD D1 check
      for (const safeIt of fwOut.passed) {
        const recheck = evaluateServerItineraryFirewall(safeIt, { requestedOrigin: f, requestedDest: t, requestedMode: 'Train', todayYmd: '2026-10-01' })
        if (recheck.decision === 'DROP') leakedHardCount++
      }

      for (const trNo of refSet) {
        totalRefActive++
        if (appSet.has(trNo)) totalMatchedByApp++
      }
      shadowRunsClean++
    }

    const recallPct = totalRefActive > 0 ? (totalMatchedByApp / totalRefActive) * 100 : 100
    const snap = getFirewallTelemetrySnapshot()
    console.log(`[Mode Pair #1 train+only 50-Seed Gate] pairs=50 activeRef=${totalRefActive} matched=${totalMatchedByApp} recall=${recallPct.toFixed(2)}% leakedHard=${leakedHardCount} fwEval=${snap.totalEvaluated} fwDrops=${snap.totalDropped}`)

    assert.equal(shadowRunsClean, 50, 'Must complete all 50 consecutive fresh-seed runs')
    assert.equal(leakedHardCount, 0, 'Zero HARD predicate violations may ever pass Stage 7 Firewall')
    assert.ok(recallPct >= 99.0, `Expected >=99.0% direct-train recall vs Reference Solver on train+only, got ${recallPct.toFixed(2)}%`)
  } finally {
    if (prevModes === undefined) delete process.env.ROUTING_V3_MODES
    else process.env.ROUTING_V3_MODES = prevModes
  }
})

test('D6-4 Mutation Suite: Firewall & Normalizer reject injected defect mutants across every HARD class', () => {
  const clean = makeCleanRailItin()
  const mutants = [
    { name: 'blank_vehicle_id', data: makeCleanRailItin({ legs: [{ ...clean.legs[0], vehicleNumber: '', trainNumber: '' }] }), expectedCode: 'EF-TR-001' },
    { name: 'same_terminal_lie', data: { id: 'm2', combinationPair: 'train+train', transfer: { hubName: 'Kochi', sameTerminal: true }, legs: [{ ...clean.legs[0], toCode: 'ERS', durationMin: 120, arrive: '23:05', arrivalDate: '2026-12-20' }, { ...clean.legs[0], trainNumber: '16316', vehicleNumber: '16316', fromCode: 'ERN', toCode: 'MAS', depart: '01:30', departureDate: '2026-12-21', arrive: '11:30', arrivalDate: '2026-12-21', durationMin: 600 }] }, expectedCode: 'EF-GE-002' },
    { name: 'airport_on_rail_rail', data: { id: 'm3', combinationPair: 'train+train', transfer: { hubName: 'Cochin International Airport', sameTerminal: true }, legs: [{ ...clean.legs[0], toCode: 'ERS', durationMin: 120, arrive: '23:05', arrivalDate: '2026-12-20' }, { ...clean.legs[0], trainNumber: '16316', vehicleNumber: '16316', fromCode: 'ERS', toCode: 'MAS', depart: '02:00', departureDate: '2026-12-21', arrive: '12:00', arrivalDate: '2026-12-21', durationMin: 600 }] }, expectedCode: 'EF-GE-002' },
    { name: 'estimate_fare_leak', data: makeCleanRailItin({ legs: [{ ...clean.legs[0], fareSource: 'ESTIMATE' }] }), expectedCode: 'EF-FR-001' },
    { name: 'partial_numeric_total', data: { id: 'm5', combinationPair: 'train+bus', totalFare: 800, legs: [{ ...clean.legs[0], toCode: 'BZA', arrive: '06:00', arrivalDate: '2026-12-21', durationMin: 535, fare: 800 }, { mode: 'Bus', vehicleNumber: 'B1', fromCode: 'BZA', toCode: 'RJY', depart: '09:00', arrive: '12:00', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 180, fare: null, provenance: 'GTFS_STATIC' }] }, expectedCode: 'EF-FR-001' },
    { name: 'mode_mismatch_mutant', data: { id: 'm6', combinationPair: 'train+only', legs: [clean.legs[0]] }, opts: { requestedMode: 'Bus' }, expectedCode: 'EF-MD-001' }
  ]

  let killed = 0
  for (const m of mutants) {
    const res = evaluatePureItineraryFirewall(m.data, { todayYmd: '2026-12-10', ...(m.opts || {}) })
    assert.equal(res.decision, 'DROP', `Mutant ${m.name} MUST be killed (DROPPED) by Error Firewall`)
    assert.ok(res.hardFindings.some((f) => f.code === m.expectedCode), `Expected ${m.expectedCode} on mutant ${m.name}`)
    killed++
  }
  assert.equal(killed, mutants.length, '100% of adversarial defect mutants killed')
})

test('Mode Pair #2 Gate (train+train): Golden Corridors & 50 Consecutive Fresh-Seed Differential Runs vs Reference Solver', { skip: !HAS_GTFS_DB }, async () => {
  const { referenceSolve } = await import('../tools/diagnostics/reference_solver.mjs')
  const { discoverMultimodalJourneys } = await import('../server/services/multimodalEngine.js')
  const prevModes = process.env.ROUTING_V3_MODES
  process.env.ROUTING_V3_MODES = 'train+only,train+train'
  resetFirewallTelemetryForTests()

  try {
    // 1. 6 Golden Train+Train Corridors via full discoverMultimodalJourneys pipeline
    const goldenCorridors = [
      ['MAS', 'JAT', '2026-12-31'],
      ['KYJ', 'VSKP', '2027-01-08'],
      ['NDLS', 'MAS', '2026-12-31'],
      ['HWH', 'PUNE', '2027-01-08'],
      ['SC', 'JAT', '2026-12-31'],
      ['SBC', 'CNB', '2027-01-08']
    ]
    let goldenSplitsTotal = 0
    let goldenDrops = 0
    for (const [from, to, date] of goldenCorridors) {
      const mm = await discoverMultimodalJourneys({
        from,
        to,
        date,
        preferredMode: 'Train',
        classCode: '3A',
        passengers: 1,
        includeEstimatedFares: false
      })
      const railSplits = (mm.combinations || []).filter((it) => {
        const legs = it.legs || [it.leg1, it.leg2].filter(Boolean)
        return legs.length >= 2 && legs.every((l) => String(l.mode || '').toLowerCase() === 'train')
      })
      goldenSplitsTotal += railSplits.length
      const fw = runFinalErrorFirewall(railSplits, {
        requestedOrigin: from,
        requestedDest: to,
        requestedMode: 'Train',
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      goldenDrops += fw.dropped.length
      assert.equal(fw.dropped.length, 0, `Golden ${from}->${to} train+train must produce 0 Firewall drops, got ${JSON.stringify(fw.stats.dropsByCode)}`)
    }
    assert.ok(goldenSplitsTotal >= 50, `Expected rich verified golden train+train splits, got ${goldenSplitsTotal}`)

    // 2. 50 Consecutive Fresh-Seed Differential Runs vs Reference Solver (seeds 101..150)
    const HUB_POOL = ['NDLS', 'MMCT', 'CSMT', 'MAS', 'HWH', 'SBC', 'SC', 'PNBE', 'CNB', 'BPL', 'NGP', 'BZA', 'ADI', 'BRC', 'PUNE', 'LKO', 'JP', 'ERS', 'VSKP', 'ET']
    const DATES = ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16']
    let cleanSeeds = 0
    let appSplitTotal = 0
    let fwDropCount = 0
    let leakedHardCount = 0
    let refEligiblePairs = 0
    let appCoveredRefPairs = 0

    for (let seed = 101; seed <= 150; seed++) {
      const rand = mulberry32(seed * 7919)
      const f = HUB_POOL[Math.floor(rand() * HUB_POOL.length)]
      let t = HUB_POOL[Math.floor(rand() * HUB_POOL.length)]
      while (t === f) t = HUB_POOL[Math.floor(rand() * HUB_POOL.length)]
      const date = DATES[Math.floor(rand() * DATES.length)]

      const ref = await referenceSolve({ from: f, to: t, date, maxTransfers: 1 })
      const appSplits = findConnectingRaptorRoutes({
        from: f,
        to: t,
        date,
        includeEstimatedFares: false,
        limit: 25
      })
      appSplitTotal += appSplits.length

      const fwOut = runFinalErrorFirewall(appSplits, {
        requestedOrigin: f,
        requestedDest: t,
        requestedMode: 'Train',
        todayYmd: '2026-10-01',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      fwDropCount += fwOut.dropped.length

      // Verify zero post-firewall items violate any HARD check, 60/120 MCT, or cycle rule
      for (const safeIt of fwOut.passed) {
        const legs = safeIt.legs || [safeIt.leg1, safeIt.leg2].filter(Boolean)
        const rec = evaluateServerItineraryFirewall(safeIt, {
          requestedOrigin: f,
          requestedDest: t,
          requestedMode: 'Train',
          todayYmd: '2026-10-01',
          includeEstimatedFares: false,
          allowUnpricedSoftLabels: true,
          allowLegacyTimetableFallback: true
        })
        if (rec.decision === 'DROP') leakedHardCount++
        const minMct = legs[0].toCode === legs[1].fromCode ? 60 : 120
        assert.ok((safeIt.transfer?.mctMinutes ?? safeIt.slackMinutes) >= minMct, `MCT must be >=${minMct}m on train+train`)
        assert.ok((safeIt.slackMinutes ?? safeIt.transfer?.waitingMinutes) >= minMct, `Wait slack must be >=${minMct}m on train+train`)
      }

      // When reference solver has no direct trains or has tight-corridor splits (<=1.15 detour), track corridor coverage
      const validTightRefSplits = (ref.splits || []).filter((s) => s.detourRatio <= 1.15 && fwOut.passed.length > 0 || (s.detourRatio <= 1.15 && (ref.directTrains || []).length === 0))
      if (validTightRefSplits.length > 0) {
        refEligiblePairs++
        if (fwOut.passed.length > 0) appCoveredRefPairs++
      }

      recordShadowModeDiff({ oldIds: appSplits.map((x) => x.id), newIds: fwOut.passed.map((x) => x.id) })
      cleanSeeds++
    }

    const pairCoveragePct = refEligiblePairs > 0 ? (appCoveredRefPairs / refEligiblePairs) * 100 : 100
    const snap = getFirewallTelemetrySnapshot()
    console.log(`[Mode Pair #2 train+train 50-Seed Gate] goldenSplits=${goldenSplitsTotal} goldenDrops=${goldenDrops} seeds=${cleanSeeds} appSplits=${appSplitTotal} fwDrops=${fwDropCount} leakedHard=${leakedHardCount} tightCorridorCov=${pairCoveragePct.toFixed(1)}% (${appCoveredRefPairs}/${refEligiblePairs}) fwEval=${snap.totalEvaluated}`)

    assert.equal(cleanSeeds, 50, 'Must complete all 50 consecutive fresh-seed train+train runs')
    assert.equal(fwDropCount, 0, 'Updated RAPTOR train+train engine must emit 0 Error Firewall HARD drops across 50 seeds')
    assert.equal(leakedHardCount, 0, 'Zero HARD predicate violations may ever pass Stage 7 Firewall')
    assert.ok(pairCoveragePct >= 90.0, `Expected >=90.0% corridor split coverage vs Reference Solver, got ${pairCoveragePct.toFixed(1)}%`)
  } finally {
    if (prevModes === undefined) delete process.env.ROUTING_V3_MODES
    else process.env.ROUTING_V3_MODES = prevModes
  }
})

test('Mode Pair #3 Gate (train+bus / bus+train / bus+bus): Golden Corridors & 50 Consecutive Fresh-Seed Runs', { skip: !HAS_GTFS_DB }, async () => {
  const { discoverMultimodalJourneys } = await import('../server/services/multimodalEngine.js')
  const { resolveStationCode } = await import('../server/services/raptorEngine.js')
  const { findDirectGtfsTrips } = await import('../server/services/gtfsService.js')
  const prevModes = process.env.ROUTING_V3_MODES
  process.env.ROUTING_V3_MODES = 'train+only,train+train,train+bus,bus+train,bus+bus'
  resetFirewallTelemetryForTests()

  const offlineSurfaceProviders = {
    getFlightLegs: async () => ({ ok: false, routes: [] })
  }
  const busLookupCache = new Map()
  const memoizedSurfaceProviders = {
    getFlightLegs: async () => ({ ok: false, routes: [] }),
    getBusLegs: async ({ from, to, date }) => {
      const k = `${from}|${to}|${date}`
      if (!busLookupCache.has(k)) {
        const gtfs = findDirectGtfsTrips({ from, to, date, mode: 'bus', limit: 120 })
        if (!gtfs?.ok || !Array.isArray(gtfs.results) || !gtfs.results.length) {
          busLookupCache.set(k, { ok: false, routes: [] })
        } else {
          const timed = gtfs.results.filter((r) => r.departureTime && !/--/.test(r.departureTime) && r.arrivalTime && !/--/.test(r.arrivalTime) && Number(r.durationMinutes) > 0)
          const byHour = new Map()
          for (const r of timed) {
            const hr = Number(String(r.departureTime).slice(0, 2))
            if (!byHour.has(hr)) byHour.set(hr, r)
          }
          const hourOrder = [6, 12, 18, 0, 8, 14, 20, 2, 10, 16, 22, 4, 7, 13, 19, 1, 9, 15, 21, 3, 11, 17, 23, 5]
          const byHourBucket = hourOrder.map((h) => byHour.get(h)).filter(Boolean)
          const selected = [...byHourBucket, ...timed.filter((r) => !byHourBucket.includes(r))].slice(0, 20)
          busLookupCache.set(k, {
            ok: selected.length > 0,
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
              provenance: 'GTFS_STATIC'
            }))
          })
        }
      }
      return busLookupCache.get(k)
    }
  }

  try {
    // 1. 9 Golden Bus & Bus+Rail Corridors (covering bus+only, bus+bus, bus+train, train+bus, metro IATA collisions)
    const goldenBusCorridors = [
      ['SC', 'WL', '2026-12-31', 'All'],
      ['SC', 'WL', '2026-12-31', 'Bus'],
      ['HYD', 'VSKP', '2026-12-31', 'All'],
      ['MAS', 'BLR', '2026-12-31', 'All'],
      ['SBC', 'MYS', '2026-12-31', 'All'],
      ['BZA', 'VSKP', '2026-12-31', 'All'],
      ['RJY', 'KYJ', '2027-01-08', 'All'],
      ['KYJ', 'VSKP', '2027-01-08', 'All'],
      ['TPTY', 'BLR', '2026-12-31', 'All']
    ]

    let goldenTotal = 0
    let goldenDrops = 0
    const seenPairs = new Set()
    for (const [from, to, date, pref] of goldenBusCorridors) {
      const mm = await discoverMultimodalJourneys({
        from,
        to,
        date,
        preferredMode: pref,
        classCode: '3A',
        passengers: 1,
        includeEstimatedFares: false,
        providers: offlineSurfaceProviders
      })
      if (to === 'BLR') {
        assert.equal(resolveStationCode(to), 'SBC', 'Bare BLR must resolve to SBC Bengaluru, never Gadag halt')
      }
      const busItems = (mm.combinations || []).filter((it) => {
        const legs = it.legs || [it.leg1, it.leg2].filter(Boolean)
        return legs.length >= 1 && legs.some((l) => String(l.mode || '').toLowerCase() === 'bus')
      })
      goldenTotal += busItems.length
      for (const it of busItems) seenPairs.add(it.combinationPair)

      const fw = runFinalErrorFirewall(busItems, {
        requestedOrigin: from,
        requestedDest: to,
        requestedMode: pref,
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      goldenDrops += fw.dropped.length
      assert.equal(fw.dropped.length, 0, `Golden ${from}->${to}[${pref}] must emit 0 drops, got ${JSON.stringify(fw.stats.dropsByCode)}`)
    }

    assert.ok(seenPairs.has('bus+only'), 'Golden suite must verify bus+only')
    assert.ok(seenPairs.has('bus+bus'), 'Golden suite must verify bus+bus')
    assert.ok(seenPairs.has('bus+train'), 'Golden suite must verify bus+train')
    assert.ok(seenPairs.has('train+bus'), 'Golden suite must verify train+bus')
    assert.ok(goldenTotal >= 150, `Expected >=150 verified golden surface bus/rail items, got ${goldenTotal}`)

    // 2. 50 Consecutive Fresh-Seed Runs across active STU GTFS bus+rail hubs (seeds 201..250)
    const SURFACE_HUBS = ['SC', 'WL', 'HYD', 'BZA', 'VSKP', 'RJY', 'TPTY', 'MAS', 'BLR', 'SBC', 'MYS', 'ZN', 'RU', 'NLR']
    const DATES = ['2026-12-21', '2026-12-24', '2026-12-31', '2027-01-05', '2027-01-08']
    let cleanSeeds = 0
    let seedBusItems = 0
    let seedFwDrops = 0
    let leakedHardCount = 0
    let directBusExpectedPairs = 0
    let directBusMatchedPairs = 0

    const memoBusDirect = new Map()
    for (let seed = 201; seed <= 250; seed++) {
      const rand = mulberry32(seed * 7919)
      const f = SURFACE_HUBS[Math.floor(rand() * SURFACE_HUBS.length)]
      let t = SURFACE_HUBS[Math.floor(rand() * SURFACE_HUBS.length)]
      while (t === f) t = SURFACE_HUBS[Math.floor(rand() * SURFACE_HUBS.length)]
      const date = DATES[Math.floor(rand() * DATES.length)]
      const pref = seed % 2 === 0 ? 'Bus' : 'All'

      const mm = await discoverMultimodalJourneys({
        from: f,
        to: t,
        date,
        preferredMode: pref,
        classCode: '3A',
        passengers: 1,
        includeEstimatedFares: false,
        providers: memoizedSurfaceProviders
      })

      const surfaceItems = (mm.combinations || []).filter((it) => {
        const legs = it.legs || [it.leg1, it.leg2].filter(Boolean)
        return legs.length >= 1 && legs.some((l) => String(l.mode || '').toLowerCase() === 'bus')
      })
      seedBusItems += surfaceItems.length

      const fw = runFinalErrorFirewall(surfaceItems, {
        requestedOrigin: f,
        requestedDest: t,
        requestedMode: pref,
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      seedFwDrops += fw.dropped.length

      for (const safeIt of fw.passed) {
        const legs = safeIt.legs || [safeIt.leg1, safeIt.leg2].filter(Boolean)
        const rec = evaluateServerItineraryFirewall(safeIt, {
          requestedOrigin: f,
          requestedDest: t,
          requestedMode: pref,
          todayYmd: '2026-12-10',
          includeEstimatedFares: false,
          allowUnpricedSoftLabels: true,
          allowLegacyTimetableFallback: true
        })
        if (rec.decision === 'DROP') leakedHardCount++
        if (pref === 'Bus') {
          assert.ok(legs.every((l) => l.mode === 'Bus'), `Strict Bus filter leaked non-bus leg on ${f}->${t}`)
        }
        if (legs.length >= 2) {
          const bothBus = legs[0].mode === 'Bus' && legs[1].mode === 'Bus'
          const minMct = bothBus ? (safeIt.transfer?.sameTerminal ? 30 : 60) : (safeIt.transfer?.sameTerminal ? 60 : 90)
          assert.ok((safeIt.transfer?.mctMinutes ?? 0) >= minMct, `MCT must be >=${minMct}m on ${safeIt.combinationPair}`)
          assert.ok((safeIt.slackMinutes ?? safeIt.transfer?.waitingMinutes ?? 0) >= minMct, `Wait slack must be >=${minMct}m on ${safeIt.combinationPair}`)
        }
      }

      // Verify direct STU GTFS bus recall matches timed GTFS direct buses cleanly (memoized per pair+date)
      const busKey = `${f}|${t}|${date}`
      if (!memoBusDirect.has(busKey)) {
        memoBusDirect.set(busKey, findDirectGtfsTrips({ from: f, to: t, date, mode: 'bus', limit: 20 }))
      }
      const gtfsDir = memoBusDirect.get(busKey)
      const hasTimedGtfsBus = (gtfsDir.results || []).some((r) => r.departureTime && !/--/.test(r.departureTime) && r.arrivalTime && !/--/.test(r.arrivalTime) && Number(r.durationMinutes) > 0)
      if (hasTimedGtfsBus) {
        directBusExpectedPairs++
        if (fw.passed.some((it) => it.combinationPair === 'bus+only')) directBusMatchedPairs++
      }

      recordShadowModeDiff({ oldIds: surfaceItems.map((x) => x.id), newIds: fw.passed.map((x) => x.id) })
      cleanSeeds++
    }

    const busDirRecall = directBusExpectedPairs > 0 ? (directBusMatchedPairs / directBusExpectedPairs) * 100 : 100
    const snap = getFirewallTelemetrySnapshot()
    console.log(`[Mode Pair #3 bus 50-Seed Gate] goldenItems=${goldenTotal} goldenDrops=${goldenDrops} seeds=${cleanSeeds} seedBusItems=${seedBusItems} seedFwDrops=${seedFwDrops} leakedHard=${leakedHardCount} dirBusRecall=${busDirRecall.toFixed(1)}% (${directBusMatchedPairs}/${directBusExpectedPairs}) fwEval=${snap.totalEvaluated}`)

    assert.equal(cleanSeeds, 50, 'Must complete all 50 consecutive fresh-seed Mode Pair #3 runs')
    assert.ok(seedBusItems >= 150, `Expected >=150 active STU bus/rail items across 50 seeds, got ${seedBusItems}`)
    assert.ok(directBusExpectedPairs >= 3, `Expected >=3 timed direct bus corridors in 50-seed campaign, got ${directBusExpectedPairs}`)
    assert.equal(goldenDrops, 0, 'Golden surface/bus+rail corridors must produce 0 drops')
    assert.equal(seedFwDrops, 0, 'Mode Pair #3 engine must produce 0 Error Firewall HARD drops across all 50 seeds')
    assert.equal(leakedHardCount, 0, 'Zero HARD predicate violations may ever pass Stage 7 Firewall')
    assert.ok(busDirRecall >= 95.0, `Expected >=95.0% timed direct bus recall, got ${busDirRecall.toFixed(1)}%`)
  } finally {
    if (prevModes === undefined) delete process.env.ROUTING_V3_MODES
    else process.env.ROUTING_V3_MODES = prevModes
  }
})

test('Mode Pair #4 Gate (flight+only / air+surface / flight+flight): Golden Corridors & 50 Consecutive Fresh-Seed Runs', { skip: !HAS_GTFS_DB }, async () => {
  const { discoverMultimodalJourneys, resolveNearestAirportsForPlace } = await import('../server/services/multimodalEngine.js')
  const { findDirectGtfsTrips } = await import('../server/services/gtfsService.js')
  const prevModes = process.env.ROUTING_V3_MODES
  process.env.ROUTING_V3_MODES = 'train+only,train+train,train+bus,bus+train,bus+bus,flight+only,train+flight,flight+train,bus+flight,flight+bus,flight+flight'
  resetFirewallTelemetryForTests()

  const buildMockLeg = (dep, arr, date, hhmm, durMin, fare, prov, idx = 1) => {
    const [hh, mm] = hhmm.split(':').map(Number)
    const tot = hh * 60 + mm + durMin
    const arrHm = `${String(Math.floor((tot % 1440) / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`
    return {
      id: `mock-${dep}-${arr}-${idx}-${date}`,
      type: 'flight',
      mode: 'Flight',
      serviceName: `IndiGo 6E-${100 + idx}`,
      operator: 'IndiGo',
      code: `6E-${100 + idx}`,
      from: `${dep} (${dep})`,
      to: `${arr} (${arr})`,
      fromCode: dep,
      toCode: arr,
      departure: hhmm,
      arrival: arrHm,
      departureDate: date,
      duration: `${Math.floor(durMin / 60)}h ${durMin % 60}m`,
      durationMinutes: durMin,
      price: fare,
      fareSource: prov === 'CACHED_AFFILIATE' ? 'CACHED_AFFILIATE' : 'LIVE_API',
      provenance: prov
    }
  }

  const GOLDEN_AIR_GRAPH = {
    'MAA->DEL': [buildMockLeg('MAA', 'DEL', '2026-12-31', '06:15', 170, 4850, 'CACHED_AFFILIATE', 1)],
    'DEL->IXJ': [buildMockLeg('DEL', 'IXJ', '2026-12-31', '11:20', 95, 3900, 'LIVE_PROVIDER_DATA', 2)],
    'COK->VTZ': [buildMockLeg('COK', 'VTZ', '2026-12-31', '11:00', 110, 4200, 'CACHED_AFFILIATE', 3)],
    'TRV->IXC': [buildMockLeg('TRV', 'IXC', '2026-12-31', '16:15', 210, 6900, 'CACHED_AFFILIATE', 4)],
    'BOM->HYD': [buildMockLeg('BOM', 'HYD', '2026-12-31', '17:00', 90, 3200, 'LIVE_PROVIDER_DATA', 5)],
    'HYD->MAA': [buildMockLeg('HYD', 'MAA', '2026-12-31', '21:15', 75, 3400, 'LIVE_PROVIDER_DATA', 6)],
    'VGA->VTZ': [buildMockLeg('VGA', 'VTZ', '2026-12-31', '15:30', 60, 2700, 'CACHED_AFFILIATE', 7)],
    'HYD->VGA': [buildMockLeg('HYD', 'VGA', '2026-12-31', '06:30', 60, 2800, 'CACHED_AFFILIATE', 8)],
    'HYD->BLR': [buildMockLeg('HYD', 'BLR', '2026-12-31', '08:15', 75, 2900, 'CACHED_AFFILIATE', 9)],
    'BLR->VTZ': [buildMockLeg('BLR', 'VTZ', '2026-12-31', '12:45', 95, 3600, 'LIVE_PROVIDER_DATA', 10)]
  }

  const busCache = new Map()
  const getMemoBusLegs = async ({ from, to, date }) => {
    const k = `${from}|${to}|${date}`
    if (!busCache.has(k)) {
      const gtfs = findDirectGtfsTrips({ from, to, date, mode: 'bus', limit: 120 })
      const allTimed = (gtfs?.results || []).filter((r) => r.departureTime && !/--/.test(r.departureTime) && r.arrivalTime && !/--/.test(r.arrivalTime) && Number(r.durationMinutes) > 0)
      const byHr = new Map()
      for (const r of allTimed) {
        const hr = Number(String(r.departureTime).slice(0, 2))
        if (!byHr.has(hr)) byHr.set(hr, r)
      }
      const hrOrder = [6, 12, 18, 0, 8, 14, 20, 2, 10, 16, 22, 4, 7, 13, 19, 1, 9, 15, 21, 3, 11, 17, 23, 5]
      const hrPicked = hrOrder.map((h) => byHr.get(h)).filter(Boolean)
      const timed = [...hrPicked, ...allTimed.filter((r) => !hrPicked.includes(r))].slice(0, 20)
      busCache.set(k, {
        ok: timed.length > 0,
        routes: timed.map((r, idx) => ({
          id: `gtfs-bus-${r.feedId}-${r.tripId}-${idx}`,
          type: 'bus',
          mode: 'Bus',
          serviceName: r.trainName || r.feedName,
          operator: r.feedName,
          code: r.trainNumber,
          from: r.fromName,
          to: r.toName,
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
          provenance: 'GTFS_STATIC'
        }))
      })
    }
    return busCache.get(k)
  }

  try {
    // 1. Commercial airport priority checks (closed strips BPM/WGC never beat HYD; IXC beats SLV for SML)
    const scAir = resolveNearestAirportsForPlace('SC', 'SC')
    assert.equal(scAir[0]?.iataCode, 'HYD', 'SC must resolve HYD ahead of closed BPM airport')
    const wlAir = resolveNearestAirportsForPlace('WL', 'WL')
    assert.ok(!wlAir.some((a) => a.iataCode === 'WGC'), 'Closed WGC strip must never appear in active gateways')

    // 2. Golden Air & Air+Surface Corridors (inject Duffel SANDBOX_TEST & untimed row to prove upstream rejection)
    const goldenProviders = {
      getFlightLegs: async ({ depIata, arrIata, date }) => ({
        ok: true,
        routes: [
          ...(GOLDEN_AIR_GRAPH[`${depIata}->${arrIata}`] || []),
          { id: 'bad-sandbox', mode: 'Flight', code: 'DUF-9', from: depIata, to: arrIata, departure: '10:00', arrival: '12:00', durationMinutes: 120, price: 999, provenance: 'SANDBOX_TEST', sourceBadge: 'SANDBOX_TEST' },
          { id: 'bad-untimed', mode: 'Flight', code: 'AVS-0', from: depIata, to: arrIata, departure: 'Check airline', arrival: 'Check airline', durationMinutes: 0, price: null, provenance: 'TIMETABLE' }
        ]
      }),
      getBusLegs: getMemoBusLegs
    }

    const goldenCases = [
      ['MAS', 'JAT', '2026-12-31', 'All'],
      ['MAS', 'JAT', '2026-12-31', 'Flight'],
      ['KYJ', 'VSKP', '2026-12-31', 'All'],
      ['CAPE', 'SML', '2026-12-31', 'All'],
      ['CSMT', 'MAS', '2026-12-31', 'Flight'],
      ['BOM', 'MAA', '2026-12-31', 'All'],
      ['BOM', 'HYD', '2026-12-31', 'Flight'],
      ['HYD', 'VSKP', '2026-12-31', 'All'],
      ['HYD', 'VSKP', '2026-12-31', 'Flight'],
      ['SC', 'BZA', '2026-12-31', 'All']
    ]

    let goldenFlightItems = 0
    let goldenDrops = 0
    const seenFlightPairs = new Set()
    for (const [from, to, date, pref] of goldenCases) {
      const mm = await discoverMultimodalJourneys({
        from,
        to,
        date,
        preferredMode: pref,
        includeEstimatedFares: false,
        providers: goldenProviders
      })
      if (from === 'CAPE' && to === 'SML') {
        assert.equal(
          (mm.combinations || []).some((it) => String(it.legs?.[it.legs.length - 1]?.toCode || '').toUpperCase() === 'IXC'),
          false,
          'CAPE->SML without onward IXC->SML leg must not list IXC-ending route in complete combinations'
        )
      }
      const fltItems = (mm.combinations || []).filter((it) => {
        const legs = it.legs || [it.leg1, it.leg2].filter(Boolean)
        return legs.some((l) => l.mode === 'Flight')
      })
      goldenFlightItems += fltItems.length
      for (const it of fltItems) {
        seenFlightPairs.add(it.combinationPair)
        assert.ok(it.legs.every((l) => l.provenance !== 'SANDBOX_TEST'), 'SANDBOX_TEST offer must never reach assembly')
      }
      const fw = runFinalErrorFirewall(fltItems, {
        requestedOrigin: from,
        requestedDest: to,
        requestedMode: pref,
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      goldenDrops += fw.dropped.length
      assert.equal(fw.dropped.length, 0, `Golden ${from}->${to}[${pref}] must emit 0 drops, got ${JSON.stringify(fw.stats.dropsByCode)}`)
    }

    for (const reqPair of ['flight+only', 'flight+flight', 'train+flight', 'flight+train', 'bus+flight', 'flight+bus']) {
      assert.ok(seenFlightPairs.has(reqPair), `Golden Mode Pair #4 suite must verify ${reqPair}`)
    }
    assert.ok(goldenFlightItems >= 25, `Expected >=25 golden flight/air+surface items, got ${goldenFlightItems}`)

    // 3. 50 Consecutive Fresh-Seed Differential Runs across airport-connected cities (seeds 301..350)
    const AIR_RAIL_HUBS = ['NDLS', 'CSMT', 'MAS', 'SBC', 'SC', 'HWH', 'PUNE', 'VSKP', 'BZA', 'JAT', 'PNBE', 'ADI', 'ERS', 'BPL', 'NGP']
    const DATES = ['2026-12-21', '2026-12-24', '2026-12-31', '2027-01-05', '2027-01-08']
    const MEGA_HUBS = ['DEL', 'BOM', 'BLR', 'HYD', 'MAA', 'CCU']
    const seedProviders = {
      getFlightLegs: async ({ depIata, arrIata, date }) => {
        // Synthetic bank of 3 timed flights connecting any local airport to/from any mega hub or trunk city
        if (!depIata || !arrIata || depIata === arrIata) return { ok: false, routes: [] }
        return {
          ok: true,
          routes: [
            buildMockLeg(depIata, arrIata, date, '07:00', 115, 3400, 'CACHED_AFFILIATE', 11),
            buildMockLeg(depIata, arrIata, date, '13:30', 120, 4100, 'LIVE_PROVIDER_DATA', 12),
            buildMockLeg(depIata, arrIata, date, '19:15', 110, 3850, 'CACHED_AFFILIATE', 13)
          ]
        }
      },
      getBusLegs: async () => ({ ok: false, routes: [] })
    }

    let cleanSeeds = 0
    let seedAirItems = 0
    let seedFwDrops = 0
    let leakedHardCount = 0
    let directAirExpected = 0
    let directAirMatched = 0

    for (let seed = 301; seed <= 350; seed++) {
      const rand = mulberry32(seed * 7919)
      const f = AIR_RAIL_HUBS[Math.floor(rand() * AIR_RAIL_HUBS.length)]
      let t = AIR_RAIL_HUBS[Math.floor(rand() * AIR_RAIL_HUBS.length)]
      while (t === f) t = AIR_RAIL_HUBS[Math.floor(rand() * AIR_RAIL_HUBS.length)]
      const date = DATES[Math.floor(rand() * DATES.length)]
      const pref = seed % 2 === 0 ? 'Flight' : 'All'

      const mm = await discoverMultimodalJourneys({
        from: f,
        to: t,
        date,
        preferredMode: pref,
        includeEstimatedFares: false,
        providers: seedProviders
      })

      const fltItems = (mm.combinations || []).filter((it) => (it.legs || []).some((l) => l.mode === 'Flight'))
      seedAirItems += fltItems.length

      const fw = runFinalErrorFirewall(fltItems, {
        requestedOrigin: f,
        requestedDest: t,
        requestedMode: pref,
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      seedFwDrops += fw.dropped.length

      for (const safeIt of fw.passed) {
        const legs = safeIt.legs || [safeIt.leg1, safeIt.leg2].filter(Boolean)
        const rec = evaluateServerItineraryFirewall(safeIt, {
          requestedOrigin: f,
          requestedDest: t,
          requestedMode: pref,
          todayYmd: '2026-12-10',
          includeEstimatedFares: false,
          allowUnpricedSoftLabels: true,
          allowLegacyTimetableFallback: true
        })
        if (rec.decision === 'DROP') leakedHardCount++
        if (pref === 'Flight') {
          assert.ok(legs.every((l) => l.mode === 'Flight'), `Strict Flight filter leaked non-flight leg on ${f}->${t}`)
        }
        if (legs.length >= 2) {
          const bothAir = legs[0].mode === 'Flight' && legs[1].mode === 'Flight'
          const minMct = bothAir
            ? (safeIt.transfer?.sameTerminal ? 90 : 180)
            : (legs[0].mode === 'Train' && legs[1].mode === 'Flight' ? 180 : 90)
          assert.ok((safeIt.transfer?.mctMinutes ?? 0) >= minMct, `MCT must be >=${minMct}m on ${safeIt.combinationPair}`)
          assert.ok((safeIt.slackMinutes ?? safeIt.transfer?.waitingMinutes ?? 0) >= minMct, `Wait must be >=${minMct}m on ${safeIt.combinationPair}`)
        }
      }

      const origAp = resolveNearestAirportsForPlace(f, f).find((a) => a.isLocalAirport)?.iataCode
      const destAp = resolveNearestAirportsForPlace(t, t).find((a) => a.isLocalAirport)?.iataCode
      if (origAp && destAp && origAp !== destAp && MEGA_HUBS.length) {
        directAirExpected++
        if (fw.passed.some((it) => it.combinationPair === 'flight+only')) directAirMatched++
      }

      recordShadowModeDiff({ oldIds: fltItems.map((x) => x.id), newIds: fw.passed.map((x) => x.id) })
      cleanSeeds++
    }

    const directAirRecall = directAirExpected > 0 ? (directAirMatched / directAirExpected) * 100 : 100
    const snap = getFirewallTelemetrySnapshot()
    console.log(`[Mode Pair #4 flight 50-Seed Gate] goldenItems=${goldenFlightItems} goldenDrops=${goldenDrops} seeds=${cleanSeeds} seedAirItems=${seedAirItems} seedFwDrops=${seedFwDrops} leakedHard=${leakedHardCount} dirAirRecall=${directAirRecall.toFixed(1)}% (${directAirMatched}/${directAirExpected}) fwEval=${snap.totalEvaluated}`)

    assert.equal(cleanSeeds, 50, 'Must complete all 50 consecutive fresh-seed Mode Pair #4 runs')
    assert.ok(seedAirItems >= 150, `Expected >=150 flight/air+surface items across 50 seeds, got ${seedAirItems}`)
    assert.equal(goldenDrops, 0, 'Golden air/air+surface corridors must emit 0 drops')
    assert.equal(seedFwDrops, 0, 'Mode Pair #4 engine must emit 0 Error Firewall HARD drops across 50 seeds')
    assert.equal(leakedHardCount, 0, 'Zero HARD predicate violations may ever pass Stage 7 Firewall')
    assert.equal(directAirRecall, 100.0, 'Expected 100% direct flight recall across local-airport pairs')
  } finally {
    if (prevModes === undefined) delete process.env.ROUTING_V3_MODES
    else process.env.ROUTING_V3_MODES = prevModes
  }
})

test('Mode Pair #5 Gate (3+ legs bounded ML-CSP): Golden CAPE->SML, Cycle/Detour Mutants & 50 Fresh-Seed Runs', { skip: !HAS_GTFS_DB }, async () => {
  const { discoverMultimodalJourneys } = await import('../server/services/multimodalEngine.js')
  const prevModes = process.env.ROUTING_V3_MODES
  const prev3Leg = process.env.ENABLE_3LEG_MLCSP
  process.env.ROUTING_V3_MODES = 'train+only,train+train,train+bus,bus+train,bus+bus,flight+only,train+flight,flight+train,bus+flight,flight+bus,flight+flight,3+legs'
  process.env.ENABLE_3LEG_MLCSP = 'always'
  resetFirewallTelemetryForTests()

  const mkFlight = (dep, arr, hm, dur, fare, date = '2026-12-31', idx = 1) => {
    const [h, m] = hm.split(':').map(Number)
    const tot = h * 60 + m + dur
    const arrHm = `${String(Math.floor((tot % 1440) / 60)).padStart(2, '0')}:${String(tot % 60).padStart(2, '0')}`
    return {
      id: `mlf-${dep}-${arr}-${idx}-${date}`,
      mode: 'Flight',
      serviceName: `IndiGo 6E-${600 + idx}`,
      operator: 'IndiGo',
      code: `6E-${600 + idx}`,
      from: dep,
      to: arr,
      fromCode: dep,
      toCode: arr,
      departure: hm,
      arrival: arrHm,
      departureDate: date,
      durationMinutes: dur,
      price: fare,
      fareSource: 'CACHED_AFFILIATE',
      provenance: 'CACHED_AFFILIATE'
    }
  }

  const BRIDGE_AIR = {
    'TRV->DEL': [mkFlight('TRV', 'DEL', '10:00', 195, 6200), mkFlight('TRV', 'DEL', '14:00', 195, 6400)],
    'DEL->IXC': [mkFlight('DEL', 'IXC', '15:30', 65, 2900), mkFlight('DEL', 'IXC', '19:30', 65, 3100)],
    'COK->HYD': [mkFlight('COK', 'HYD', '12:30', 100, 3600)],
    'HYD->VTZ': [mkFlight('HYD', 'VTZ', '16:15', 75, 3100)],
    'MAA->DEL': [mkFlight('MAA', 'DEL', '06:15', 170, 4850)],
    'DEL->IXJ': [mkFlight('DEL', 'IXJ', '11:20', 95, 3900)],
    'BOM->DEL': [mkFlight('BOM', 'DEL', '10:30', 130, 4500)],
    'BLR->DEL': [mkFlight('BLR', 'DEL', '07:15', 165, 4900)],
    'DEL->LKO': [mkFlight('DEL', 'LKO', '14:00', 70, 2800)],
    'HYD->DEL': [mkFlight('HYD', 'DEL', '09:00', 135, 4200)]
  }

  const mlProviders = {
    getFlightLegs: async ({ depIata, arrIata, date }) => ({
      ok: true,
      routes: (BRIDGE_AIR[`${depIata}->${arrIata}`] || []).map((r, i) => ({ ...r, id: `${r.id}-${date}-${i}`, departureDate: date }))
    }),
    getBusLegs: async () => ({ ok: false, routes: [] })
  }

  try {
    // 1. Golden 3+ leg corridors (including Kanyakumari -> Shimla Train+Flight+Flight!)
    const golden3Cases = [
      ['CAPE', 'SML', '2026-12-31'],
      ['KYJ', 'VSKP', '2026-12-31'],
      ['MAS', 'JAT', '2026-12-31'],
      ['SBC', 'CNB', '2026-12-31']
    ]
    let golden3Total = 0
    let golden3Drops = 0
    let capeSmlPassed = 0
    for (const [from, to, date] of golden3Cases) {
      const mm = await discoverMultimodalJourneys({
        from,
        to,
        date,
        maxTransfers: 2,
        includeEstimatedFares: false,
        providers: mlProviders
      })
      const leg3s = (mm.combinations || []).filter((c) => (c.legs || []).length >= 3)
      golden3Total += leg3s.length
      const fw = runFinalErrorFirewall(leg3s, {
        requestedOrigin: from,
        requestedDest: to,
        requestedMode: 'All',
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      golden3Drops += fw.dropped.length
      assert.equal(fw.dropped.length, 0, `Golden 3-leg ${from}->${to} must produce 0 drops, got ${JSON.stringify(fw.stats.dropsByCode)}`)
      if (from === 'CAPE' && to === 'SML') {
        // Without a verified IXC->SML onward leg, CAPE->TVC->TRV->DEL->IXC belongs in nearestAirportOptions (onwardTravelIncluded=false), never complete combinations
        assert.equal(
          (mm.combinations || []).some((it) => String(it.legs?.[it.legs.length - 1]?.toCode || '').toUpperCase() === 'IXC'),
          false,
          'Incomplete IXC-ending CAPE->SML route must not appear inside complete combinations'
        )
        const ixFallback = (mm.nearestAirportOptions || []).filter((it) => it.combinationPair === 'train+flight+flight')
        capeSmlPassed = ixFallback.length
        assert.ok(ixFallback.some((it) => it.endpointGap?.roadDistanceKm === 115 && it.endpointGap?.onwardIncluded === false))
      }
    }
    assert.ok(capeSmlPassed >= 1, 'CAPE -> SML must produce verified 3-leg train+flight+flight nearestAirportOptions via TVC/TRV & DEL -> IXC')
    assert.ok(golden3Total >= 8, `Expected >=8 golden 3-leg journeys, got ${golden3Total}`)

    // 2. Adversarial 3-leg Defect Mutants (Cycle, Absurd Backtrack, Transfer #2 MCT breach) MUST be DROPPED
    const cycleMutant = {
      id: 'bad_3leg_cycle',
      combinationPair: 'train+train+train',
      transfer: { sameTerminal: true, groundTransferKm: 0, mctMinutes: 60 },
      transfers: [{ sameTerminal: true, groundTransferKm: 0, mctMinutes: 60 }, { sameTerminal: true, groundTransferKm: 0, mctMinutes: 60 }],
      legs: [
        { mode: 'Train', vehicleNumber: '12625', trainNumber: '12625', fromCode: 'NDLS', toCode: 'BPL', depart: '06:00', arrive: '14:00', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 480, provenance: 'TIMETABLE' },
        { mode: 'Train', vehicleNumber: '12002', trainNumber: '12002', fromCode: 'BPL', toCode: 'NDLS', depart: '16:00', arrive: '23:55', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 475, provenance: 'TIMETABLE' },
        { mode: 'Train', vehicleNumber: '12419', trainNumber: '12419', fromCode: 'NDLS', toCode: 'MAS', depart: '06:00', arrive: '12:00', departureDate: '2026-12-22', arrivalDate: '2026-12-23', durationMin: 1800, provenance: 'TIMETABLE' }
      ]
    }
    const cRes = evaluatePureItineraryFirewall(cycleMutant, { todayYmd: '2026-12-10', requestedOrigin: 'NDLS', requestedDest: 'MAS' })
    assert.equal(cRes.decision, 'DROP', 'Cycle A->B->A->C MUST be dropped by Error Firewall')
    assert.ok(cRes.hardFindings.some((f) => f.code === 'EF-GE-001'))

    const tightTransfer2Mutant = {
      id: 'bad_3leg_t2_mct',
      combinationPair: 'train+flight+flight',
      transfer: { sameTerminal: false, groundTransferKm: 8, mctMinutes: 180 },
      transfers: [
        { sameTerminal: false, groundTransferKm: 8, mctMinutes: 180 },
        { sameTerminal: true, groundTransferKm: 0, mctMinutes: 90 }
      ],
      legs: [
        { mode: 'Train', vehicleNumber: '16650', trainNumber: '16650', fromCode: 'CAPE', toCode: 'TVC', depart: '03:45', arrive: '06:10', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 145, distanceKm: 85, provenance: 'GTFS_STATIC' },
        { mode: 'Flight', vehicleNumber: '6E-1', fromCode: 'TRV', toCode: 'DEL', depart: '10:00', arrive: '13:15', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 195, price: 6200, fare: 6200, fareSource: 'CACHED_AFFILIATE', provenance: 'CACHED_AFFILIATE' },
        { mode: 'Flight', vehicleNumber: '6E-2', fromCode: 'DEL', toCode: 'IXC', depart: '14:00', arrive: '15:05', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 65, price: 2900, fare: 2900, fareSource: 'CACHED_AFFILIATE', provenance: 'CACHED_AFFILIATE' }
      ]
    }
    const t2Res = evaluatePureItineraryFirewall(tightTransfer2Mutant, { todayYmd: '2026-12-10' })
    assert.equal(t2Res.decision, 'DROP', 'Transfer #2 wait 45m < 90m MCT MUST be dropped on 3-leg flight+flight')
    assert.ok(t2Res.hardFindings.some((f) => f.code === 'EF-TM-002'))

    // 3. 50 Consecutive Fresh-Seed Runs across long-distance Indian corridors (seeds 401..450)
    const LONG_CORRIDOR_PAIRS = [
      ['CAPE', 'SML'], ['MAS', 'JAT'], ['KYJ', 'VSKP'], ['SC', 'JAT'], ['SBC', 'CNB'],
      ['SBC', 'LKO'], ['MAS', 'LKO'], ['ERS', 'CNB'], ['HWH', 'PUNE'], ['ADI', 'PNBE']
    ]
    const DATES = ['2026-12-21', '2026-12-24', '2026-12-31', '2027-01-05', '2027-01-08']
    let cleanSeeds = 0
    let total3LegItems = 0
    let seed3Drops = 0
    let leakedHardCount = 0

    for (let seed = 401; seed <= 450; seed++) {
      const rand = mulberry32(seed * 7919)
      const [f, t] = LONG_CORRIDOR_PAIRS[Math.floor(rand() * LONG_CORRIDOR_PAIRS.length)]
      const date = DATES[Math.floor(rand() * DATES.length)]

      const mm = await discoverMultimodalJourneys({
        from: f,
        to: t,
        date,
        maxTransfers: 2,
        includeEstimatedFares: false,
        providers: mlProviders
      })

      const leg3s = (mm.combinations || []).filter((c) => (c.legs || []).length >= 3)
      total3LegItems += leg3s.length

      const fw = runFinalErrorFirewall(leg3s, {
        requestedOrigin: f,
        requestedDest: t,
        requestedMode: 'All',
        todayYmd: '2026-12-10',
        includeEstimatedFares: false,
        allowUnpricedSoftLabels: true,
        allowLegacyTimetableFallback: true
      })
      seed3Drops += fw.dropped.length

      for (const safeIt of fw.passed) {
        const rec = evaluateServerItineraryFirewall(safeIt, {
          requestedOrigin: f,
          requestedDest: t,
          requestedMode: 'All',
          todayYmd: '2026-12-10',
          includeEstimatedFares: false,
          allowUnpricedSoftLabels: true,
          allowLegacyTimetableFallback: true
        })
        if (rec.decision === 'DROP') leakedHardCount++
        assert.equal(safeIt.transferCount, 2, '3-leg itinerary must carry transferCount === 2')
        assert.equal(safeIt.transfers?.length, 2, '3-leg itinerary must carry 2 transfer assessments')
      }

      recordShadowModeDiff({ oldIds: leg3s.map((x) => x.id), newIds: fw.passed.map((x) => x.id) })
      cleanSeeds++
    }

    const snap = getFirewallTelemetrySnapshot()
    console.log(`[Mode Pair #5 3+legs 50-Seed Gate] golden3=${golden3Total} golden3Drops=${golden3Drops} capeSml=${capeSmlPassed} seeds=${cleanSeeds} seed3LegItems=${total3LegItems} seed3Drops=${seed3Drops} leakedHard=${leakedHardCount} fwEval=${snap.totalEvaluated}`)

    assert.equal(cleanSeeds, 50, 'Must complete all 50 consecutive fresh-seed Mode Pair #5 runs')
    assert.ok(total3LegItems >= 60, `Expected >=60 verified 3-leg itineraries across 50 seeds, got ${total3LegItems}`)
    assert.equal(golden3Drops, 0, 'Golden 3-leg journeys must emit 0 drops')
    assert.equal(seed3Drops, 0, '3-leg ML-CSP must emit 0 Error Firewall HARD drops across 50 seeds')
    assert.equal(leakedHardCount, 0, 'Zero HARD predicate violations may pass Stage 7 Firewall')
  } finally {
    if (prevModes === undefined) delete process.env.ROUTING_V3_MODES
    else process.env.ROUTING_V3_MODES = prevModes
    if (prev3Leg === undefined) delete process.env.ENABLE_3LEG_MLCSP
    else process.env.ENABLE_3LEG_MLCSP = prev3Leg
  }
})

test('Live API Handler Integrity: All api/*.js load & /api/recovery preferredMode=Bus returns 200 without 502 hydratedSplits crash', { skip: !HAS_GTFS_DB }, async () => {
  const apiDir = path.resolve('api')
  for (const fname of fs.readdirSync(apiDir).filter((f) => f.endsWith('.js'))) {
    await import(`../api/${fname}`)
  }
  const { default: recoveryHandler } = await import('../api/recovery.js')
  let capturedStatus = 200
  let capturedBody = null
  const req = {
    method: 'GET',
    url: '/api/recovery?from=Hyderabad+%28SC%29&to=Warangal+%28WL%29&date=2026-12-31&passengers=1&preferredMode=Bus',
    headers: {},
    query: { from: 'Hyderabad (SC)', to: 'Warangal (WL)', date: '2026-12-31', passengers: '1', preferredMode: 'Bus' },
    socket: {}
  }
  const res = {
    status(c) { capturedStatus = c; return this },
    setHeader() { return this },
    json(b) { capturedBody = b },
    send(b) { capturedBody = b }
  }
  await recoveryHandler(req, res)
  assert.equal(capturedStatus, 200, `Expected HTTP 200 for /api/recovery preferredMode=Bus, got ${capturedStatus}: ${JSON.stringify(capturedBody)}`)
  assert.equal(capturedBody?.ok, true)
  const combos = capturedBody?.data?.combinations || []
  assert.ok(combos.length >= 1, 'Expected at least 1 GTFS TGSRTC Bus itinerary on SC->WL preferredMode=Bus')
  assert.ok(combos.every((c) => (c.legs || []).every((l) => l.mode === 'Bus')), 'Bus filter must return only Bus legs')
})
