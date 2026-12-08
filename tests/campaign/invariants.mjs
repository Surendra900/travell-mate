/**
 * Property-Based Accuracy Invariant Suite (R7b)
 * Verifies every mathematical, geographic, chronological, provenance, and schema invariant.
 */
import assert from 'node:assert/strict'
import { haversineKm, crossTrackKm, alongTrackFraction } from '../../server/services/corridorGeometry.js'

const VALID_PROVENANCE = new Set(['LIVE_PROVIDER_DATA', 'TIMETABLE', 'ESTIMATE', 'UNAVAILABLE', 'LIVE'])

export function assertRouteEngineInvariants(result, { from, to, stationCoordsMap, includeHighRisk = false }) {
  assert.ok(result && typeof result === 'object', `Engine must return valid object for ${from}->${to}`)
  assert.ok(Array.isArray(result.directRoutes), 'directRoutes must be an array')
  assert.ok(Array.isArray(result.allSplitRoutes), 'allSplitRoutes must be an array')
  assert.ok(Array.isArray(result.rankedTiers), 'rankedTiers must be an array')

  // 1. Direct routes ordered shortest duration first & valid positive times
  for (let i = 0; i < result.directRoutes.length; i++) {
    const d = result.directRoutes[i]
    assert.equal(d.type, 'direct')
    assert.equal(d.mode, 'train')
    assert.ok(d.durationMinutes > 0, `Direct durationMinutes must be > 0 (got ${d.durationMinutes})`)
    assert.ok(d.estimatedFare > 0, `Direct fare must be > 0`)
    assert.ok(VALID_PROVENANCE.has(d.provenance), `Invalid direct provenance: ${d.provenance}`)
    if (i > 0) {
      assert.ok(
        d.durationMinutes >= result.directRoutes[i - 1].durationMinutes,
        `Direct routes not monotonic by duration: ${result.directRoutes[i - 1].durationMinutes} -> ${d.durationMinutes}`
      )
    }
  }

  // 2. Split routes geometry, MCT, fare realism, and timing monotonicity
  const oCoords = stationCoordsMap.get(result.originCode)
  const dCoords = stationCoordsMap.get(result.destCode)
  const dOD = oCoords && dCoords ? haversineKm(oCoords, dCoords) : null

  for (const r of result.allSplitRoutes) {
    assert.equal(r.type, 'split')
    assert.ok(r.leg1?.durationMin > 0 && r.leg2?.durationMin > 0, `Leg durations must be > 0 on ${r.id}`)
    assert.ok(r.totalDurationMin >= r.leg1.durationMin + r.leg2.durationMin + r.slackMinutes - 1, 'Total duration consistency failed')
    assert.ok(r.slackMinutes >= (r.transfer?.mctMinutes || 35), `MCT violated on ${r.id}: ${r.slackMinutes} < ${r.transfer?.mctMinutes}`)
    assert.ok(r.slackMinutes <= 720, `Excessive layover > 12h on ${r.id}: ${r.slackMinutes}`)
    assert.ok(r.totalFare > 0, `Positive fare required on ${r.id}`)
    assert.ok(r.leg1.trainNumber !== r.leg2.trainNumber, `Fake self-split train ${r.leg1.trainNumber} detected`)
    assert.ok(r.legalNotice && r.legalNotice.includes('independent'), 'Missing split ticket legal notice')

    if (!includeHighRisk && r.reliability) {
      assert.notEqual(r.reliability.riskLevel, 'BROKEN', `Broken risk level leaked on ${r.id}`)
      assert.equal(r.reliability.isViolatingMct, false)
    }

    // Strict geometric corridor sanity check
    const hCoords = stationCoordsMap.get(r.hubCode)
    if (oCoords && dCoords && hCoords && dOD > 80) {
      const d1 = haversineKm(oCoords, hCoords)
      const d2 = haversineKm(hCoords, dCoords)
      const ratio = (d1 + d2) / dOD
      const maxRatio = dOD <= 600 ? 1.21 : 1.16
      assert.ok(ratio <= maxRatio, `Detour invariant failed on ${from}->${to} via ${r.hubCode}: ratio=${ratio.toFixed(3)}`)
      const xtd = crossTrackKm(oCoords, hCoords, dCoords)
      const maxXtd = Math.max(125, dOD * 0.25)
      assert.ok(xtd <= maxXtd, `Cross-track invariant failed via ${r.hubCode}: xtd=${xtd.toFixed(1)}km > ${maxXtd.toFixed(1)}km`)
      const proj = alongTrackFraction(oCoords, hCoords, dCoords, dOD)
      assert.ok(proj >= 0.05 && proj <= 0.95, `Forward projection out of corridor on ${r.hubCode}: p=${proj.toFixed(2)}`)
    }
  }

  // 3. Tier hub diversity when >= 3 distinct hubs exist in allSplitRoutes
  const uniqueHubsAvailable = new Set(result.allSplitRoutes.map((x) => x.hubCode)).size
  if (uniqueHubsAvailable >= 3 && result.rankedTiers.length >= 3) {
    const tierHubs = new Set(result.rankedTiers.map((t) => t.hubCode))
    assert.ok(tierHubs.size >= 3, `Expected 3 distinct hubs in rankedTiers, got ${[...tierHubs].join(',')}`)
  }
}

export function assertMultimodalInvariants(routes, { from, to }) {
  assert.ok(Array.isArray(routes), `generateMultimodalRoutes must return array for ${from}->${to}`)
  for (const r of routes) {
    assert.ok(r.totalDurationMin > 0, `Multimodal route totalDurationMin > 0 required`)
    assert.ok(r.totalFare > 0, `Multimodal route totalFare > 0 required`)
    for (const leg of [r.leg1, r.leg2].filter(Boolean)) {
      // Must NEVER invent clock times for ESTIMATE provenance
      if (leg.provenance === 'ESTIMATE') {
        assert.equal(leg.depart, null, 'ESTIMATE leg must keep depart === null')
        assert.equal(leg.arrive, null, 'ESTIMATE leg must keep arrive === null')
        assert.ok(leg.scheduleNote && leg.scheduleNote.toLowerCase().includes('estimate'), 'Missing schedule disclaimer')
      }
      assert.ok(VALID_PROVENANCE.has(leg.provenance), `Invalid leg provenance: ${leg.provenance}`)
    }
    // Delhi -> Chennai must NEVER pick Pune
    if (/delhi|ndls/i.test(from) && /chennai|mas/i.test(to)) {
      assert.notEqual(String(r.hubCity || '').toLowerCase(), 'pune', 'FORBIDDEN REGRESSION: Pune selected on Delhi->Chennai')
    }
  }
}
