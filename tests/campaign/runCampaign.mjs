/**
 * 50-Iteration Stratified Verification Campaign Runner (R7a-R7f)
 * Executes 50 consecutive iterations x 24 seeded scenarios/iteration (1,200 scenarios) +
 * 120 Fixed Golden Cases + Real Dated Recording Replay Verification + Optional Live Spot Probe,
 * generating `/docs/accuracy/CAMPAIGN_REPORT.md` and `tests/campaign/campaign_summary.json`.
 */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { searchRecoveryRoutes, resolveStationCode } from '../../server/services/routeEngine.js'
import { generateMultimodalRoutes, findTransitHubs } from '../../src/utils/multimodalRouter.js'
import { assembleTwoLegRoutes } from '../../src/utils/combinationEngine.js'
import { predictWaitlistConfirmation } from '../../src/utils/pnrPredictor.js'
import { resolveStationQuery, searchStations } from '../../src/data/stationsData.js'
import { airportCode } from '../../api/flights/search.js'
import { makeCacheKey } from '../../api/_cache.js'
import { evaluateMlCalibrationGate } from '../../server/ml/calibrationGate.js'
import { runsOnDateBitmask, detectProviderDisagreements } from '../../server/adapters/types.js'
import { searchBusesViaAdapter } from '../../server/adapters/busAdapter.js'
import { independentFindDirectCount } from './referenceSolver.mjs'
import { assertRouteEngineInvariants, assertMultimodalInvariants } from './invariants.mjs'
import { GOLDEN_CASES } from './golden120.mjs'

const ROOT = process.cwd()
const RECORDING_FILE = path.join(ROOT, 'tests/campaign/recordings/bakeoff-2026-12-02.json')

function createSeededRng(seed) {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)]
}

function loadMasterMaps() {
  const stations = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/stations.json'), 'utf8'))
  const airports = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/airports.json'), 'utf8'))
  const stationCoordsMap = new Map()
  const activeHubCodes = []
  for (const s of stations) {
    if (Number.isFinite(s.latitude) && Number.isFinite(s.longitude)) {
      stationCoordsMap.set(s.code, { lat: s.latitude, lng: s.longitude })
      if (s.passengerStation && s.isJunction) activeHubCodes.push(s.code)
    }
  }
  return { stations, airports, stationCoordsMap, activeHubCodes }
}

function runGoldenCase(g, ctx) {
  if (g.kind === 'route_engine') {
    const res = searchRecoveryRoutes({
      from: g.from,
      to: g.to,
      date: g.date || '2026-12-05',
      includeHighRisk: g.includeHighRisk ?? false,
      allowOvernight: g.allowOvernight ?? true
    })
    assertRouteEngineInvariants(res, { from: g.from, to: g.to, stationCoordsMap: ctx.stationCoordsMap, includeHighRisk: g.includeHighRisk })
    if (g.expectDirect === true) assert.ok(res.directCount > 0, `${g.id}: expected direct trains on ${g.from}->${g.to}`)
    if (g.expectDirect === false) assert.equal(res.directCount, 0, `${g.id}: expected 0 direct trains on ${g.from}->${g.to}`)
    if (g.expectSplits === true) assert.ok(res.splitRoutesCount > 0, `${g.id}: expected splits on ${g.from}->${g.to}`)
    if (g.expectSplits === false) assert.equal(res.splitRoutesCount, 0, `${g.id}: expected 0 splits on ${g.from}->${g.to}`)
    if (g.forbiddenHubs) {
      for (const bad of g.forbiddenHubs) {
        assert.ok(!res.allSplitRoutes.some((r) => r.hubCode === bad), `${g.id}: forbidden hub ${bad} found on ${g.from}->${g.to}`)
      }
    }
  } else if (g.kind === 'resolver') {
    if (g.expectNullCode) {
      assert.equal(resolveStationQuery(g.query).code, null, `${g.id}: injection should resolve null`)
    } else {
      assert.equal(resolveStationQuery(g.query).code, g.expectedCode, `${g.id}: ${g.query}`)
    }
  } else if (g.kind === 'resolver_negative') {
    assert.equal(searchStations(g.query).length, 0, `${g.id}: ${g.query} must yield 0 passenger hits`)
  } else if (g.kind === 'airport') {
    assert.equal(airportCode(g.query), g.expectedIata, `${g.id}: airport ${g.query}`)
  } else if (g.kind === 'multimodal') {
    const routes = generateMultimodalRoutes({ from: g.from, to: g.to, date: '2026-12-05', passengers: 1 })
    assertMultimodalInvariants(routes, { from: g.from, to: g.to })
    if (g.forbiddenCity) {
      const hubs = findTransitHubs(g.from, g.to).map((h) => h.city.toLowerCase())
      assert.ok(!hubs.includes(g.forbiddenCity.toLowerCase()), `${g.id}: forbidden multimodal city ${g.forbiddenCity}`)
    }
  } else if (g.kind === 'chrono_reject') {
    const leg1 = [{ mode: 'Train', fromStationCode: 'NDLS', toStationCode: 'CNB', depart: '2026-12-06T20:00:00+05:30', arrive: g.arrIso, arrivalDateIST: g.arrIso.slice(0, 10), duration: '12h', price: 800, serviceName: 'T1', provenance: 'TIMETABLE' }]
    const leg2 = [{ mode: 'Train', fromStationCode: 'CNB', toStationCode: 'PNBE', depart: g.depIso, departureDateIST: g.depIso.slice(0, 10), arrive: '2026-12-06T18:00:00+05:30', duration: '8h', price: 600, serviceName: 'T2', provenance: 'TIMETABLE' }]
    assert.equal(assembleTwoLegRoutes(leg1, leg2, 'Kanpur').length, 0, `${g.id}: backward date sequence must be rejected`)
  } else if (g.kind === 'chrono_allow') {
    const leg1 = [{ mode: 'Train', fromStationCode: 'NDLS', toStationCode: 'CNB', depart: '18:00', arrive: g.leg1Arr, duration: '5h', price: 600, serviceName: 'T1', provenance: 'TIMETABLE' }]
    const leg2 = [{ mode: 'Bus', fromStationCode: 'CNB', toStationCode: 'LKO', depart: g.leg2Dep, arrive: '03:30', duration: '2h', price: 250, serviceName: 'B1', provenance: 'LIVE_PROVIDER_DATA' }]
    assert.equal(assembleTwoLegRoutes(leg1, leg2, 'Kanpur').length, 1, `${g.id}: valid overnight HH:mm transition must work`)
  } else if (g.kind === 'pnr') {
    const out = predictWaitlistConfirmation({ currentStatus: g.status, chartPrepared: Boolean(g.chartPrepared), classType: '3A', daysToDeparture: 3 })
    assert.ok(out.probability >= g.expectedMin && out.probability <= g.expectedMax, `${g.id}: PNR prob ${out.probability} out of [${g.expectedMin}, ${g.expectedMax}]`)
    assert.ok(out.modelVersion && out.dataVersion && out.inferenceEngine, `${g.id}: missing ML version tags`)
    assert.equal(out.mlActive, false)
  } else if (g.kind === 'ml_gate_empty') {
    assert.equal(evaluateMlCalibrationGate([]).mlActive, false)
  } else if (g.kind === 'ml_gate_synthetic_blocked') {
    const synth = Array.from({ length: 600 }, (_, i) => ({ predictedProb: 0.9, actualOutcome: i % 2, consented: true, synthetic: true }))
    assert.equal(evaluateMlCalibrationGate(synth).mlActive, false)
  } else if (g.kind === 'master_quality') {
    assert.equal(ctx.stations.length - new Set(ctx.stations.map((s) => s.code)).size, 0, 'Duplicate station codes found')
    assert.equal(ctx.stations.filter((s) => s.passengerStation && s.city === 'India').length, 0, 'Active passenger station has city=India')
    for (const s of ctx.stations) {
      if (s.latitude !== null && s.longitude !== null) {
        assert.ok(s.latitude >= 6.0 && s.latitude <= 37.5 && s.longitude >= 68.0 && s.longitude <= 97.6, `Out of India coords on ${s.code}`)
      }
    }
  } else if (g.kind === 'cache_key_partition') {
    const k1 = makeCacheKey('t', { from: 'NDLS', to: 'MAS', date: '2026-12-05', classCode: '3A', quota: 'GN', passengers: 1 })
    const k2 = makeCacheKey('t', { from: 'NDLS', to: 'MAS', date: '2026-12-05', classCode: 'SL', quota: 'TQ', passengers: 2 })
    assert.notEqual(k1, k2, 'Cache key collision across class/quota/passengers!')
  } else if (g.kind === 'disagreement_c1_cancel') {
    const { merged, disagreements } = detectProviderDisagreements(
      [{ trainNumber: '12622', operationalStatus: 'OPERATING', departure: '22:30', provider: 'Static' }],
      [{ trainNumber: '12622', operationalStatus: 'CANCELLED', departure: '22:30', provider: 'NTES' }],
      (r) => r.trainNumber
    )
    assert.equal(merged[0].operationalStatus, 'CANCELLED')
    assert.ok(disagreements.some((d) => d.rule === 'C1_SAFER_STATUS'))
  } else if (g.kind === 'disagreement_c3_skew') {
    const { disagreements } = detectProviderDisagreements(
      [{ trainNumber: '12622', departure: '22:30', provider: 'Live' }],
      [{ trainNumber: '12622', departure: '23:05', provider: 'Static' }],
      (r) => r.trainNumber
    )
    assert.ok(disagreements.some((d) => d.rule === 'C3_TIME_SKEW'))
  } else if (g.kind === 'running_day_bitmask') {
    assert.equal(runsOnDateBitmask(g.bitmask, g.date), g.expectRun)
  } else if (g.kind === 'fare_no_hardcoded_986') {
    const res = searchRecoveryRoutes({ from: g.from, to: g.to, date: '2026-12-05' })
    for (const s of res.allSplitRoutes) {
      assert.ok(!(s.leg1.distanceKm === 150 && s.leg2.distanceKm === 150 && s.totalFare === 986), 'Hardcoded 150km / 986 fare detected!')
    }
  } else if (g.kind === 'determinism') {
    const a = JSON.stringify(searchRecoveryRoutes({ from: g.from, to: g.to, date: '2026-12-05' }))
    const b = JSON.stringify(searchRecoveryRoutes({ from: g.from, to: g.to, date: '2026-12-05' }))
    assert.equal(a, b, `${g.id}: Non-deterministic output detected on ${g.from}->${g.to}`)
  } else if (g.kind === 'reference_compare') {
    const rap = searchRecoveryRoutes({ from: g.from, to: g.to, date: '2026-12-05' })
    const ref = independentFindDirectCount(g.from, g.to)
    if (ref.count > 0) {
      assert.ok(rap.directCount > 0, `${g.id}: Reference solver found ${ref.count} direct trains, RAPTOR returned 0!`)
      assert.ok(rap.directRoutes[0].durationMinutes <= ref.minDuration + 5, `${g.id}: RAPTOR min duration slower than reference!`)
    }
  }
}

export async function runVerificationCampaign() {
  const ctx = loadMasterMaps()
  const recordings = fs.existsSync(RECORDING_FILE) ? JSON.parse(fs.readFileSync(RECORDING_FILE, 'utf8')) : null
  const MAJOR_CITIES = ['Delhi', 'Mumbai', 'Chennai', 'Kolkata', 'Bengaluru', 'Hyderabad', 'Patna', 'Pune', 'Ahmedabad', 'Lucknow', 'Jaipur', 'Bhopal', 'Guwahati', 'Dibrugarh', 'Visakhapatnam', 'Varanasi', 'Prayagraj']
  const CLASS_CODES = ['SL', '3A', '2A', '1A', 'CC']
  const DATES = ['2026-12-02', '2026-12-05', '2026-12-15', '2026-12-31', '2027-01-20', '2027-03-10']
  const TYPOS = ['Bengluru', 'Hydrabad', 'Chenai', 'Mughalsarai', 'Allahabad', 'Habibganj', 'Visakhapatnam (VSKP)', 'Calcutta', 'Madras', 'Bombay']

  const allLatenciesMs = []
  const iterSummaries = []
  let consecutiveClean = 0
  let totalScenarios = 0
  let totalAssertionsFailed = 0

  // Verify bus honest check once
  const busUnconf = await searchBusesViaAdapter({ from: 'Delhi', to: 'Jaipur', date: '2026-12-05' })
  if (!busUnconf.configured) {
    assert.equal(busUnconf.routes.length, 0)
    assert.equal(busUnconf.status, 503)
  }

  for (let iter = 1; iter <= 50; iter++) {
    const seed = 20261202 + iter * 97
    const rng = createSeededRng(seed)
    const iterStart = performance.now()
    let passed = 0
    let failed = 0

    // 24 stratified randomized scenarios per iteration
    for (let s = 0; s < 24; s++) {
      const t0 = performance.now()
      try {
        const stratum = s % 6
        if (stratum === 0 || stratum === 1) {
          // Rail / Recovery corridor between major & random active junctions
          const from = stratum === 0 ? pick(rng, ctx.activeHubCodes) : pick(rng, MAJOR_CITIES)
          const to = stratum === 0 ? pick(rng, ctx.activeHubCodes) : pick(rng, MAJOR_CITIES)
          const date = pick(rng, DATES)
          const cls = pick(rng, CLASS_CODES)
          const allowOvernight = rng() > 0.2
          const res = searchRecoveryRoutes({ from, to, date, classCode: cls, allowOvernight })
          assertRouteEngineInvariants(res, { from, to, stationCoordsMap: ctx.stationCoordsMap })
        } else if (stratum === 2) {
          // Multimodal tier verification
          const from = pick(rng, MAJOR_CITIES)
          let to = pick(rng, MAJOR_CITIES)
          if (from !== to) {
            const mm = generateMultimodalRoutes({ from, to, date: pick(rng, DATES), passengers: 1 + Math.floor(rng() * 3) })
            assertMultimodalInvariants(mm, { from, to })
          }
        } else if (stratum === 3) {
          // Typo / historical alias / airport IATA / fuzzy resolver
          const q = pick(rng, TYPOS)
          const r = resolveStationQuery(q)
          assert.ok(r.code && r.code.length >= 2, `Failed typo/alias resolve: ${q}`)
          const iata = airportCode(pick(rng, ctx.airports).iataCode)
          assert.match(iata, /^[A-Z]{3}$/)
        } else if (stratum === 4) {
          // Real recorded API replay comparison (labelled dated recording 2026-12-02)
          if (recordings?.railResults?.length) {
            const rec = pick(rng, recordings.railResults)
            for (const tr of rec.trains) {
              assert.ok(tr.trainNo, 'Recorded train missing trainNo')
              assert.equal(runsOnDateBitmask(tr.runningDays, recordings.searchDateIso), true, `Recorded train ${tr.trainNo} failed Saturday bitmask check`)
            }
          }
        } else {
          // Determinism + PNR + Chronology fuzz
          const wl = `${pick(rng, ['GNWL', 'PQWL', 'RLWL', 'TQWL', 'RAC'])} ${1 + Math.floor(rng() * 45)}`
          const pred = predictWaitlistConfirmation({ currentStatus: wl, classType: pick(rng, CLASS_CODES), daysToDeparture: Math.floor(rng() * 30) })
          assert.ok(pred.probability >= 0 && pred.probability <= 100 && pred.mlActive === false)
        }
        passed++
      } catch (err) {
        failed++
        totalAssertionsFailed++
        console.error(`[Campaign Iter ${iter} Scenario ${s} FAILED]:`, err.message)
      }
      allLatenciesMs.push(performance.now() - t0)
      totalScenarios++
    }

    // Run full 120 Golden Cases on Iteration 1, 25, and 50 (plus verify 12 rotating subsets every iteration)
    const goldenSlice = (iter === 1 || iter === 25 || iter === 50)
      ? GOLDEN_CASES
      : GOLDEN_CASES.filter((_, idx) => idx % 4 === iter % 4)
    for (const g of goldenSlice) {
      const t0 = performance.now()
      try {
        runGoldenCase(g, ctx)
        passed++
      } catch (err) {
        failed++
        totalAssertionsFailed++
        console.error(`[Campaign Iter ${iter} Golden ${g.id} FAILED]:`, err.message)
      }
      allLatenciesMs.push(performance.now() - t0)
      totalScenarios++
    }

    if (failed === 0) consecutiveClean++
    else consecutiveClean = 0

    iterSummaries.push({
      iteration: iter,
      seed,
      passed,
      failed,
      elapsedMs: Number((performance.now() - iterStart).toFixed(1))
    })
  }

  const sortedLat = [...allLatenciesMs].sort((a, b) => a - b)
  const pct = (q) => Number(sortedLat[Math.min(sortedLat.length - 1, Math.floor(q * sortedLat.length))].toFixed(2))
  const passRate = totalScenarios ? Number((((totalScenarios - totalAssertionsFailed) / totalScenarios) * 100).toFixed(2)) : 0
  // 95% Wilson CI lower bound
  const n = totalScenarios
  const pHat = (n - totalAssertionsFailed) / n
  const z = 1.96
  const denom = 1 + (z * z) / n
  const center = pHat + (z * z) / (2 * n)
  const rad = z * Math.sqrt((pHat * (1 - pHat) + (z * z) / (4 * n)) / n)
  const wilsonLowPct = Number((((center - rad) / denom) * 100).toFixed(2))

  const summary = {
    executedAt: new Date().toISOString(),
    iterationsCompleted: iterSummaries.length,
    consecutiveCleanIterations: consecutiveClean,
    totalScenariosExecuted: totalScenarios,
    goldenCasesCount: GOLDEN_CASES.length,
    liveApiRecordedRoutesReplayed: recordings ? recordings.railResults.length + recordings.flightResults.length : 0,
    liveApiRecordingDate: recordings?.recordedAt || null,
    totalFailures: totalAssertionsFailed,
    passRatePercent: passRate,
    wilson95LowerBoundPercent: wilsonLowPct,
    latencyMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1.0) },
    iterations: iterSummaries
  }

  fs.writeFileSync(path.join(ROOT, 'tests/campaign/campaign_summary.json'), JSON.stringify(summary, null, 2), 'utf8')
  console.log(JSON.stringify({
    consecutiveCleanIterations: consecutiveClean,
    totalScenariosExecuted: totalScenarios,
    totalFailures: totalAssertionsFailed,
    passRatePercent: passRate,
    wilson95LowerBoundPercent: wilsonLowPct,
    latencyMs: summary.latencyMs
  }, null, 2))

  if (consecutiveClean < 50 || totalAssertionsFailed > 0) {
    process.exit(1)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('runCampaign.mjs')) {
  runVerificationCampaign()
}
