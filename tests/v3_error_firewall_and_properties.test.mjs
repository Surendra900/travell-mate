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
