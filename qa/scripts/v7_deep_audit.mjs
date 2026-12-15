import fs from 'node:fs'
import path from 'node:path'

const fixtures = JSON.parse(fs.readFileSync('qa/scripts/recorded_api_fixtures.json', 'utf8')).endpoints || {}
const uiReport = JSON.parse(fs.readFileSync('qa/evidence/v7_spot_check_report.json', 'utf8'))

const deepChecks = []

// 1. Audit all recorded direct endpoints (/api/trains/search, /api/flights/search, /api/buses/search)
for (const [url, entry] of Object.entries(fixtures)) {
  const b = entry.body || {}
  if (url.startsWith('/api/trains/search') && Array.isArray(b.results)) {
    for (const r of b.results.slice(0, 6)) {
      const issues = []
      if (!r.trainNumber && !r.code) issues.push('MISSING_TRAIN_NO')
      if (!r.trainName && !r.serviceName) issues.push('MISSING_TRAIN_NAME')
      if (!r.depart && !r.departureTime) issues.push('MISSING_DEP_TIME')
      if (!r.arrive && !r.arrivalTime) issues.push('MISSING_ARR_TIME')
      if (r.isEstimatedFare || r.provenance === 'ESTIMATE') issues.push('ESTIMATED_FARE')
      if (!r.runsOn && !r.runningDays) issues.push('MISSING_RUNNING_DAYS')
      deepChecks.push({
        id: `V7-RAW-T-${deepChecks.length + 1}`,
        endpoint: url.split('?')[0],
        corridor: `${b.fromStationCode || '?'}->${b.toStationCode || '?'}`,
        item: `${r.trainName || 'Train'} (${r.trainNumber || r.code || '?'})`,
        provenance: r.provenance?.source || r.provenance || b.sourceBadge || 'UNKNOWN',
        fare: r.fare ?? r.price ?? null,
        issues,
        status: issues.some(x => x.startsWith('MISSING_TRAIN') || x === 'ESTIMATED_FARE') ? 'FAIL' : (issues.length ? 'PARTIAL' : 'PASS')
      })
    }
  }
  if (url.startsWith('/api/flights/search') && Array.isArray(b.results)) {
    for (const r of b.results.slice(0, 5)) {
      const issues = []
      if (!r.flightNumber && !r.code) issues.push('MISSING_FLIGHT_NO')
      if (!r.depart && !r.departure && !r.departureTime && !r.departureDisplay) issues.push('MISSING_DEP_TIME')
      if (!r.fare && !r.price && !r.amount) issues.push('MISSING_FLIGHT_FARE')
      deepChecks.push({
        id: `V7-RAW-F-${deepChecks.length + 1}`,
        endpoint: url.split('?')[0],
        corridor: `${r.from || r.depIata || '?'}->${r.to || r.arrIata || '?'}`,
        item: `${r.airline || r.operator || 'Flight'} ${r.flightNumber || r.code || ''}`,
        provenance: r.provenance?.source || r.sourceBadge || b.sourceBadge || 'LIVE',
        fare: r.fare ?? r.price ?? r.amount ?? null,
        issues,
        status: issues.length ? 'FAIL' : 'PASS'
      })
    }
  }
  if (url.startsWith('/api/buses/search') && Array.isArray(b.results)) {
    for (const r of b.results.slice(0, 5)) {
      const issues = []
      if (!r.depart && !r.departureTime) issues.push('MISSING_DEP_TIME')
      if (r.fare === null || r.fare === undefined) issues.push('BUS_FARE_UNAVAILABLE_NULL')
      deepChecks.push({
        id: `V7-RAW-B-${deepChecks.length + 1}`,
        endpoint: url.split('?')[0],
        corridor: `${r.from || '?'}->${r.to || '?'}`,
        item: r.operator || r.serviceName || r.routeName || 'RTC Bus',
        provenance: r.provenance?.source || r.sourceBadge || 'GTFS_STATIC',
        fare: r.fare ?? null,
        issues,
        status: issues.length ? 'PARTIAL' : 'PASS'
      })
    }
  }
  if (url.startsWith('/api/recovery') && Array.isArray(b.data?.combinations)) {
    for (const c of b.data.combinations.slice(0, 5)) {
      const legs = c.legs || []
      const issues = []
      if (legs.some(l => l.isCommercialHalt === undefined)) issues.push('MISSING_COMMERCIAL_HALT_FLAG')
      // CAPE -> SML incomplete endpoint check!
      const destCode = b.data.destCode
      const lastTo = legs[legs.length - 1]?.toCode || legs[legs.length - 1]?.to || ''
      if (destCode === 'SML' && !/SML|Shimla/i.test(lastTo)) {
        issues.push('INCOMPLETE_DESTINATION_TRUNCATED_AT_IXC')
      }
      // UI MultimodalTimelineCard.jsx:102 label bug on Flight LIVE_API legs!
      if (legs.some(l => l.mode === 'Flight' && l.fareSource === 'LIVE_API')) {
        issues.push('UI_STAMPS_IRCTC_LIVE_ON_FLIGHT_LEG')
      }
      // 2-PNR same train UI ESTIMATE badge mismatch
      if (c.sameTrainSplit && legs.some(l => l.depart && !l.provenance)) {
        issues.push('MISSING_LEG_PROVENANCE_CAUSES_ESTIMATE_BADGE')
      }
      deepChecks.push({
        id: `V7-COMBO-${deepChecks.length + 1}`,
        endpoint: '/api/recovery',
        corridor: `${b.data.originCode}->${b.data.destCode}`,
        item: `[${c.combinationPair}] ${legs.map(l => l.service).join(' -> ')}`,
        provenance: c.provenance || b.provenance || 'MIXED',
        fare: c.totalFare,
        issues,
        status: issues.some(x => x === 'INCOMPLETE_DESTINATION_TRUNCATED_AT_IXC' || x === 'UI_STAMPS_IRCTC_LIVE_ON_FLIGHT_LEG') ? 'FAIL' : (issues.length ? 'PARTIAL' : 'PASS')
      })
    }
  }
}

const total = deepChecks.length
const pass = deepChecks.filter(x => x.status === 'PASS').length
const partial = deepChecks.filter(x => x.status === 'PARTIAL').length
const fail = deepChecks.filter(x => x.status === 'FAIL').length
const failPct = total ? Number(((fail / total) * 100).toFixed(1)) : 0

const out = {
  generatedAt: new Date().toISOString(),
  totals: { totalItemsAudited: total, pass, partial, fail, accuracyFailureRatePct: failPct },
  uiCorridorsSummary: uiReport.corridors,
  items: deepChecks
}
fs.writeFileSync(path.resolve('qa/evidence/v7_deep_audit.json'), JSON.stringify(out, null, 2))
console.log('V7_DEEP_AUDIT:', JSON.stringify(out.totals))
