#!/usr/bin/env node
/**
 * Runs 10 real end-to-end After-Fix Pipeline Traces across Rail, Station, Autocomplete, Bus, Flight, Recovery, RT & Assistant (U1)
 * Compares live After behavior against Phase 1 Baseline Failures and writes `docs/pipeline/TRACE_REPORT.md`.
 * Quota-conscious: uses RailCore (500/mo), Travelpayouts, Local GTFS SQLite, reclaim RT, Delhi OTD, and Gemini without burning limited RapidAPI quota.
 */
import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { getServerConfig } from '../server/config/envConfig.js'
import trainsSearchHandler from '../api/trains/search.js'
import liveStationHandler from '../api/trains/live-station.js'
import stationSearchHandler from '../api/trains/station-search.js'
import busesSearchHandler from '../api/buses/search.js'
import flightsSearchHandler from '../api/flights/search.js'
import recoveryHandler from '../api/recovery.js'
import assistantHandler from '../api/assistant.js'
import { fetchDelhiOtdLiveSnapshot, fetchReclaimGtfsRt } from '../server/adapters/gtfsRtService.js'

function loadEnvIntoProcess() {
  const cfg = getServerConfig({ forceDiskScan: true, reload: true })
  // Hydrate clean server config keys for direct handler invocation outside Vite proxy
  const rawMap = {
    RAILCORE_API_KEY: cfg.pools.railcore[0]?.value,
    RAILRADAR_API_KEY: cfg.pools.railradar[0]?.value,
    TRAVELPAYOUTS_API_TOKEN: cfg.pools.travelpayouts[0]?.value,
    DELHI_OTD_API_KEY: cfg.pools.delhiOtd[0]?.value,
    GEMINI_API_KEY: cfg.pools.gemini[0]?.value,
    UPSTASH_REDIS_REST_URL: cfg.endpoints.upstashUrl,
    UPSTASH_REDIS_REST_TOKEN: cfg.endpoints.upstashToken
  }
  for (const [k, v] of Object.entries(rawMap)) {
    if (v && !process.env[k]) process.env[k] = v
  }
}

async function callMock(handler, { method = 'GET', url = '/api/test', query = {}, body = null, headers = {} } = {}) {
  let statusCode = 200
  let outBody = null
  const t0 = performance.now()
  const req = {
    method,
    url,
    query,
    body,
    headers: { host: 'localhost:5173', 'x-forwarded-for': '127.0.0.1', ...headers }
  }
  const res = {
    setHeader() { return this },
    status(c) { statusCode = c; return this },
    json(b) { outBody = b; return this },
    end() { return this }
  }
  await handler(req, res)
  return { status: statusCode, latencyMs: Number((performance.now() - t0).toFixed(1)), body: outBody }
}

async function main() {
  loadEnvIntoProcess()
  const traces = []

  // 1. Trains Search NDLS -> MAS (RailCore -> GTFS supplement)
  const t1 = await callMock(trainsSearchHandler, { url: '/api/trains/search', query: { from: 'NDLS', to: 'MAS', date: '2026-12-05' } })
  traces.push({
    id: 'T01',
    scenario: 'Direct Trains: NDLS -> MAS',
    before: 'Failed/limited on wrong RailCore endpoint (/trains/between 404) & unmerged GTFS',
    status: t1.status,
    ms: t1.latencyMs,
    source: t1.body?.source,
    provider: t1.body?.provider,
    keyLabel: t1.body?.keyLabel,
    count: t1.body?.count,
    note: t1.body?.message?.slice(0, 90)
  })

  // 2. Live Station Board: BZA (Phase 1 P0 failure -> 502)
  const t2 = await callMock(liveStationHandler, { url: '/api/trains/live-station', query: { stationCode: 'BZA', hours: '4' } })
  traces.push({
    id: 'T02',
    scenario: 'Live Station Board: BZA',
    before: '502 (irctc-pnr-status /station/BZA/trains returned empty failure)',
    status: t2.status,
    ms: t2.latencyMs,
    source: t2.body?.source,
    provider: t2.body?.provider,
    keyLabel: t2.body?.keyLabel,
    count: t2.body?.count,
    note: t2.body?.message?.slice(0, 90)
  })

  // 3. Station Autocomplete (Master + GTFS SQLite)
  const t3 = await callMock(stationSearchHandler, { url: '/api/trains/station-search', query: { query: 'Secunderabad' } })
  traces.push({
    id: 'T03',
    scenario: 'Autocomplete: Secunderabad (Station Master + GTFS)',
    before: 'Wrong RapidAPI query param (?query= vs /:query) missing metro/STU stops',
    status: t3.status,
    ms: t3.latencyMs,
    source: t3.body?.source,
    provider: t3.body?.provider,
    keyLabel: 'local_master+gtfs',
    count: t3.body?.count,
    note: `Top match: ${t3.body?.results?.[0]?.code || '-'}`
  })

  // 4. GTFS Scheduled Trains Only Verification (NDLS -> MAS overnight)
  const t4 = await callMock(trainsSearchHandler, { url: '/api/trains/search', query: { from: 'NDLS', to: 'MAS', date: '2026-12-05', source: 'gtfs' } })
  traces.push({
    id: 'T04',
    scenario: 'India_GTFS Local Schedule Fallback (NDLS -> MAS)',
    before: 'No GTFS SQLite backbone; stale datameet snapshot only',
    status: t4.status,
    ms: t4.latencyMs,
    source: t4.body?.source,
    provider: t4.body?.provider,
    keyLabel: t4.body?.keyLabel,
    count: t4.body?.count,
    note: `Badge: ${t4.body?.sourceBadge} (first train: ${t4.body?.routes?.[0]?.trainNumber || '-'})`
  })

  // 5. STU Bus Search covered by India_GTFS + RT (Hyderabad -> Warangal)
  const t5 = await callMock(busesSearchHandler, { url: '/api/buses/search', query: { from: 'Hyderabad', to: 'Warangal', date: '2026-12-05' } })
  traces.push({
    id: 'T05',
    scenario: 'Bus Search: Hyderabad -> Warangal (TGSRTC GTFS + RT)',
    before: '503 on ALL bus searches regardless of India_GTFS STU coverage',
    status: t5.status,
    ms: t5.latencyMs,
    source: t5.body?.source,
    provider: t5.body?.provider,
    keyLabel: t5.body?.keyLabel,
    count: t5.body?.count,
    note: `RT tracked: ${t5.body?.rtTelemetry?.vehiclesReported ?? 0} vehicles`
  })

  // 6. Intercity Commercial Bus Gap Honest 503 (Delhi -> Jaipur)
  const t6 = await callMock(busesSearchHandler, { url: '/api/buses/search', query: { from: 'Delhi', to: 'Jaipur', date: '2026-12-05' } })
  traces.push({
    id: 'T06',
    scenario: 'Bus Uncovered Gap: Delhi -> Jaipur (Honest 503)',
    before: '503',
    status: t6.status,
    ms: t6.latencyMs,
    source: t6.body?.sourceBadge,
    provider: t6.body?.provider,
    keyLabel: 'none',
    count: t6.body?.count ?? 0,
    note: t6.body?.message?.slice(0, 90)
  })

  // 7. Flight Search via Travelpayouts (preserving Skyscanner quota via FLIGHT_PROVIDER=travelpayouts for trace check)
  const origFl = process.env.FLIGHT_PROVIDER
  process.env.FLIGHT_PROVIDER = 'travelpayouts'
  const t7 = await callMock(flightsSearchHandler, { url: '/api/flights/search', query: { from: 'DEL', to: 'BOM', date: '2026-12-05' } })
  if (origFl === undefined) delete process.env.FLIGHT_PROVIDER
  else process.env.FLIGHT_PROVIDER = origFl
  traces.push({
    id: 'T07',
    scenario: 'Flights: DEL -> BOM (Travelpayouts CACHED_AFFILIATE failover)',
    before: 'Unused working TRAVELPAYOUTS_API_TOKEN + 15s client timeout killed Skyscanner',
    status: t7.status,
    ms: t7.latencyMs,
    source: t7.body?.source,
    provider: t7.body?.provider,
    keyLabel: t7.body?.keyLabel,
    count: t7.body?.count,
    note: `Badge: ${t7.body?.sourceBadge}`
  })

  // 8. Multimodal Recovery Engine + GTFS provenance
  const t8 = await callMock(recoveryHandler, { url: '/api/recovery', query: { from: 'NDLS', to: 'MAS', date: '2026-12-05' } })
  traces.push({
    id: 'T08',
    scenario: 'Multimodal Recovery: NDLS -> MAS',
    before: 'Missing unified top-level provenance/fetched_at envelope & GTFS direct supplement',
    status: t8.status,
    ms: t8.latencyMs,
    source: t8.body?.source,
    provider: t8.body?.provider,
    keyLabel: t8.body?.keyLabel,
    count: t8.body?.data?.directCount,
    note: `Split options: ${t8.body?.data?.splitRoutesCount ?? 0}`
  })

  // 9. TravelMate AI Grounded Search (~1s Gemini + RailCore/GTFS!)
  const t9 = await callMock(assistantHandler, {
    method: 'POST',
    url: '/api/assistant',
    body: { message: 'Show trains from NDLS to MAS tomorrow', fetchLive: true }
  })
  traces.push({
    id: 'T09',
    scenario: 'TravelMate AI: Grounded Route Query (Gemini + Live/GTFS)',
    before: '38s freeze on dead gemini-1.5 models + zero backend route lookup + fake smart-copilot 200',
    status: t9.status,
    ms: t9.latencyMs,
    source: t9.body?.provenance?.source,
    provider: t9.body?.provider,
    keyLabel: 'ai_gemini+rail',
    count: t9.body?.groundingData?.[0]?.items?.length ?? 0,
    note: `Mode: ${t9.body?.mode} | grounded: ${Boolean(t9.body?.groundingData)}`
  })

  // 10. Live RT Telemetry Check (Delhi OTD + Bengaluru RT)
  const otd = await fetchDelhiOtdLiveSnapshot()
  const blrRt = await fetchReclaimGtfsRt('bengaluru')
  traces.push({
    id: 'T10',
    scenario: 'Live GTFS-RT Streams: Delhi OTD (.pb) & Bengaluru',
    before: 'DELHI_OTD_API_KEY & maps.reclaim.city RT completely unused',
    status: otd.ok && blrRt.ok ? 200 : 502,
    ms: 0,
    source: otd.provenance?.source,
    provider: `${otd.provenance?.provider} + Bengaluru RT`,
    keyLabel: otd.provenance?.keyLabel,
    count: (otd.vehicleCount || 0) + (blrRt.vehiclesReported || 0),
    note: `Delhi OTD=${otd.vehicleCount} vehicles, BMTC=${blrRt.vehiclesReported} (frozen=${blrRt.frozen})`
  })

  const md = [
    '# TravelMate AI — Before vs After 10-Search Pipeline Trace Report (U1)',
    '',
    `Executed: ${new Date().toISOString()}`,
    '',
    '| ID | Scenario | Before (Phase 1 Root Cause) | HTTP | Latency (ms) | Source | Provider | Key Label | Count | Verification Note |',
    '|---|---|---|---:|---:|---|---|---|---:|---|',
    ...traces.map((t) => `| ${t.id} | ${t.scenario} | ${t.before} | **${t.status}** | ${t.ms} | \`${t.source || '-'}\` | ${t.provider || '-'} | \`${t.keyLabel || '-'}\` | ${t.count ?? 0} | ${t.note || ''} |`),
    ''
  ]

  fs.mkdirSync(path.resolve('docs/pipeline'), { recursive: true })
  fs.writeFileSync(path.resolve('docs/pipeline/TRACE_REPORT.md'), md.join('\n'), 'utf8')
  console.log('\n=== 10-Search After-Fix Trace Report Written to docs/pipeline/TRACE_REPORT.md ===')
  console.table(traces.map(({ id, scenario, status, ms, source, count }) => ({ id, scenario, status, ms, source, count })))
}

main().catch((err) => {
  console.error('Trace failed:', err)
  process.exit(1)
})
