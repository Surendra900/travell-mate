/**
 * Standalone Phase 1 Diagnostic Experiment Runner (Zero Product Imports)
 * Collects:
 *  - Live real-API runs on 5173 for MAS->JAT (cached), KYJ->VSKP, RJY->KYJ (<= 30 RailCore calls max)
 *  - 108 real app multimodal searches across ALL 12 corridors x 9 mode/transfer/urgency variations on isolated 5179 (RAIL_PROVIDER=timetable, 0 quota)
 *  - 60 real app single-mode searches (20 Direct Train, 20 Direct Bus, 20 Direct Flight)
 *  - Reference Solver comparison + False-Positive audit on clean reference itineraries
 */
import fs from 'node:fs'
import path from 'node:path'
import { referenceSolve } from './reference_solver.mjs'
import { evaluateItineraryFirewall } from './error_firewall_prototype.mjs'

const ROOT = process.cwd()
const LIVE_BASE = 'http://127.0.0.1:5173'
const DIAG_BASE = 'http://127.0.0.1:5179'
const PROD_BASE = 'https://travelmate-app-blue.vercel.app'
const H_LIVE = { Origin: LIVE_BASE, Referer: `${LIVE_BASE}/planner`, Connection: 'close' }
const H_DIAG = { Origin: DIAG_BASE, Referer: `${DIAG_BASE}/planner`, Connection: 'close' }
const H_PROD = { Origin: PROD_BASE, Referer: `${PROD_BASE}/planner`, Connection: 'close' }

async function safeFetchJson(url, headers, retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(45_000) })
      const json = await res.json().catch(() => null)
      return { status: res.status, json, fetchError: null }
    } catch (err) {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)))
        continue
      }
      return { status: 0, json: null, fetchError: err?.cause?.code || err?.message || 'FETCH_ERROR' }
    }
  }
}

// Wait for 5179 diagnostic server to respond
for (let k = 0; k < 20; k++) {
  try {
    const r = await fetch(`${DIAG_BASE}/api/recovery?action=providers`, { headers: H_DIAG })
    if (r.ok) break
  } catch { /* retry */ }
  await new Promise((r) => setTimeout(r, 400))
}

const OD_CORRIDORS = [
  { id: 'MAS-JAT-20261231', from: 'Chennai (MAS)', to: 'Jammu Tawi (JAT)', date: '2026-12-31', kind: 'reported_case' },
  { id: 'KYJ-VSKP', from: 'Kayankulam (KYJ)', to: 'Visakhapatnam (VSKP)', date: '2027-01-08', kind: 'coastal_rail_missing_air' },
  { id: 'RJY-KYJ', from: 'Rajahmundry (RJY)', to: 'Kayankulam (KYJ)', date: '2027-01-08', kind: 'feeder_corridor' },
  { id: 'NDLS-MAS', from: 'Delhi (NDLS)', to: 'Chennai (MAS)', date: '2026-12-20', kind: 'trunk_north_south' },
  { id: 'HYD-VTZ', from: 'Hyderabad (SC)', to: 'Visakhapatnam (VSKP)', date: '2026-12-22', kind: 'bus_rail_air' },
  { id: 'NDLS-PNBE', from: 'Delhi (NDLS)', to: 'Patna (PNBE)', date: '2026-12-18', kind: 'high_demand_east' },
  { id: 'SBC-MAS', from: 'Bengaluru (SBC)', to: 'Chennai (MAS)', date: '2026-12-19', kind: 'multi_terminal_short' },
  { id: 'MGS-PRYJ', from: 'Mughalsarai (MGS)', to: 'Allahabad (ALD)', date: '2026-12-21', kind: 'renamed_alias' },
  { id: 'CAPE-SML', from: 'Kanyakumari (CAPE)', to: 'Shimla (SML)', date: '2026-12-25', kind: 'screenshot_long_narrow' },
  { id: 'DEL-BOM', from: 'Delhi', to: 'Mumbai', date: '2026-12-24', kind: 'city_meta_multi' },
  { id: 'HWH-PURI', from: 'Howrah (HWH)', to: 'Puri (PURI)', date: '2026-12-23', kind: 'east_coast' },
  { id: 'HYD-WGL', from: 'Hyderabad (SC)', to: 'Warangal (WL)', date: '2026-12-18', kind: 'bus_gtfs_covered' }
]

const MODE_VARIATIONS = [
  { preferredMode: 'All', urgency: 'Normal', maxTransfers: 1, sortBy: 'best' },
  { preferredMode: 'All', urgency: 'Emergency', maxTransfers: 1, sortBy: 'best' },
  { preferredMode: 'All', urgency: 'Normal', maxTransfers: 2, sortBy: 'best' },
  { preferredMode: 'Train', urgency: 'Normal', maxTransfers: 1, sortBy: 'best' },
  { preferredMode: 'Bus', urgency: 'Normal', maxTransfers: 1, sortBy: 'best' },
  { preferredMode: 'Flight', urgency: 'Normal', maxTransfers: 1, sortBy: 'best' },
  { preferredMode: 'All', urgency: 'Normal', maxTransfers: 1, sortBy: 'cheapest' },
  { preferredMode: 'All', urgency: 'Normal', maxTransfers: 1, sortBy: 'fastest' },
  { preferredMode: 'All', urgency: 'Tonight', maxTransfers: 1, sortBy: 'best' }
]

const initialProviders = await (await fetch(`${LIVE_BASE}/api/recovery?action=providers`, { headers: H_LIVE })).json()
const railCoreRemStart = initialProviders.keys?.find((k) => k.providerId === 'railcore')?.quotaRemainingToday ?? 0
console.log('Initial RailCore remaining today:', railCoreRemStart)

const liveMultimodalRuns = []
const multimodalRuns = []
const singleModeRuns = []
const prodComparisonRuns = []
const rawSamples = []

const firewallByErrorCode = {}
const firewallByModePair = {}
let fwTotalItineraries = 0
let fwDrops = 0
let fwLabels = 0
let fwPasses = 0

function recordFw(modePair, verdict) {
  fwTotalItineraries++
  if (verdict.decision === 'DROP') fwDrops++
  else if (verdict.decision === 'LABEL') fwLabels++
  else fwPasses++

  if (!firewallByModePair[modePair]) firewallByModePair[modePair] = { total: 0, drop: 0, label: 0, pass: 0, codes: {} }
  const b = firewallByModePair[modePair]
  b.total++
  b[verdict.decision.toLowerCase()]++

  for (const f of verdict.findings) {
    firewallByErrorCode[f.code] = (firewallByErrorCode[f.code] || 0) + 1
    b.codes[f.code] = (b.codes[f.code] || 0) + 1
  }
}

// 1. Live real-API runs on 5173 (3 primary reported corridors only, strictly stopping if remaining <= 20)
for (const cor of OD_CORRIDORS.slice(0, 3)) {
  const pChk = await (await fetch(`${LIVE_BASE}/api/recovery?action=providers`, { headers: H_LIVE })).json()
  const rem = pChk.keys?.find((k) => k.providerId === 'railcore')?.quotaRemainingToday ?? 0
  if (cor.id !== 'MAS-JAT-20261231' && rem <= 20) {
    console.log('Skipping extra live hydration call to protect daily RailCore reserve; remaining:', rem)
    break
  }
  const qs = new URLSearchParams({ from: cor.from, to: cor.to, date: cor.date, preferredMode: 'All', urgency: 'Normal', maxTransfers: '1', sortBy: 'best' })
  const { status: httpStatus, json, fetchError } = await safeFetchJson(`${LIVE_BASE}/api/recovery?${qs.toString()}`, H_LIVE)
  const combos = json?.data?.combinations || []
  const seen = new Set()
  const verdicts = combos.map((it) => {
    const vd = evaluateItineraryFirewall(it, {
      requestedOrigin: json?.data?.originCode,
      requestedDest: json?.data?.destCode,
      requestedMode: 'All',
      seenSignatures: seen
    })
    recordFw(`live:${it.combinationPair || 'unknown'}`, vd)
    return { id: it.id, pair: it.combinationPair, hub: it.hubCode, decision: vd.decision, codes: vd.findings.map((f) => f.code), details: vd.findings.map((f) => f.detail) }
  })
  rawSamples.push({ kind: 'live_recovery', corridor: cor.id, directRoutes: json?.data?.directRoutes || [], sampleCombos: combos.slice(0, 6) })
  liveMultimodalRuns.push({
    corridor: cor.id,
    httpStatus,
    fetchError,
    fromCache: Boolean(json?.fromCache),
    source: json?.source,
    directCount: json?.data?.directCount || 0,
    combosCount: combos.length,
    availablePairs: json?.data?.availableCombinationPairs || [],
    droppedCount: verdicts.filter((x) => x.decision === 'DROP').length,
    labeledCount: verdicts.filter((x) => x.decision === 'LABEL').length,
    sampleFindings: verdicts.filter((x) => x.decision !== 'PASS').slice(0, 8)
  })
}

// 2. Full 108 real app multimodal searches across ALL 12 corridors x 9 variations on isolated 5179
// Respect /api/recovery's real 30 req/min rateLimit cleanly in batches of 26 per 62s window (zero 429s, zero quota burn)
const refByCorridor = new Map()
let diagRecWinStart = Date.now()
let diagRecWinCount = 0

for (let cIdx = 0; cIdx < OD_CORRIDORS.length; cIdx++) {
  const cor = OD_CORRIDORS[cIdx]
  const fCode = cor.from.match(/\(([^)]+)\)/)?.[1] || cor.from
  const tCode = cor.to.match(/\(([^)]+)\)/)?.[1] || cor.to
  const ref = referenceSolve({ from: fCode, to: tCode, date: cor.date, maxTransfers: 1 })
  refByCorridor.set(cor.id, ref)

  for (const v of MODE_VARIATIONS) {
    if (diagRecWinCount >= 26) {
      const waitMs = Math.max(0, 62_000 - (Date.now() - diagRecWinStart))
      if (waitMs > 0) {
        console.log(`Rate-limit pacing: sleeping ${Math.ceil(waitMs / 1000)}s after ${multimodalRuns.length}/108 runs...`)
        await new Promise((r) => setTimeout(r, waitMs))
      }
      diagRecWinStart = Date.now()
      diagRecWinCount = 0
    }
    diagRecWinCount++

    const qs = new URLSearchParams({
      from: cor.from,
      to: cor.to,
      date: cor.date,
      preferredMode: v.preferredMode,
      urgency: v.urgency,
      maxTransfers: String(v.maxTransfers),
      sortBy: v.sortBy
    })
    const { status: httpStatus, json, fetchError } = await safeFetchJson(`${DIAG_BASE}/api/recovery?${qs.toString()}`, H_DIAG)
    const combos = json?.data?.combinations || []
    const seen = new Set()
    const verdicts = combos.map((it) => {
      const vd = evaluateItineraryFirewall(it, {
        requestedOrigin: json?.data?.originCode,
        requestedDest: json?.data?.destCode,
        requestedMode: v.preferredMode,
        seenSignatures: seen
      })
      recordFw(it.combinationPair || 'unknown', vd)
      return { id: it.id, pair: it.combinationPair, hub: it.hubCode, decision: vd.decision, codes: vd.findings.map((f) => f.code), details: vd.findings.map((f) => f.detail) }
    })

    multimodalRuns.push({
      runId: `MM-${multimodalRuns.length + 1}`,
      corridor: cor.id,
      query: Object.fromEntries(qs),
      httpStatus,
      fetchError,
      source: json?.source,
      originCode: json?.data?.originCode || null,
      destCode: json?.data?.destCode || null,
      directCount: json?.data?.directCount || 0,
      combosCount: combos.length,
      availablePairs: json?.data?.availableCombinationPairs || [],
      maxLegsSeen: combos.reduce((m, c) => Math.max(m, (c.legs || []).length), 0),
      referenceDirectCount: ref.directTrains.length,
      referenceSplitsCount: ref.splits.length,
      droppedCount: verdicts.filter((x) => x.decision === 'DROP').length,
      labeledCount: verdicts.filter((x) => x.decision === 'LABEL').length,
      sampleFindings: verdicts.filter((x) => x.decision !== 'PASS').slice(0, 6)
    })
  }
  console.log(`Completed corridor ${cIdx + 1}/${OD_CORRIDORS.length} (${cor.id}) — total runs: ${multimodalRuns.length}`)
}

// 3. Single-mode searches (60 total: 20 Direct Train, 20 Direct Bus, 20 Direct Flight on 5179)
const SINGLE_CORRIDORS = [
  ...OD_CORRIDORS,
  { id: 'BZA-VSKP', from: 'Vijayawada (BZA)', to: 'Visakhapatnam (VSKP)', date: '2026-12-20' },
  { id: 'MAS-CBE', from: 'Chennai (MAS)', to: 'Coimbatore (CBE)', date: '2026-12-21' },
  { id: 'CSTM-PUNE', from: 'Mumbai (CSMT)', to: 'Pune (PUNE)', date: '2026-12-22' },
  { id: 'NDLS-CNB', from: 'New Delhi (NDLS)', to: 'Kanpur (CNB)', date: '2026-12-23' },
  { id: 'ERS-TVC', from: 'Ernakulam (ERS)', to: 'Thiruvananthapuram (TVC)', date: '2026-12-24' },
  { id: 'ADI-BRC', from: 'Ahmedabad (ADI)', to: 'Vadodara (BRC)', date: '2026-12-25' },
  { id: 'JP-NDLS', from: 'Jaipur (JP)', to: 'New Delhi (NDLS)', date: '2026-12-26' },
  { id: 'LKO-BSB', from: 'Lucknow (LKO)', to: 'Varanasi (BSB)', date: '2026-12-27' }
]

let totalRefDirectTrains = 0
let totalAppDirectTrains = 0
let totalMissedDirectTrainsByApp = 0

for (let i = 0; i < SINGLE_CORRIDORS.length; i++) {
  const c = SINGLE_CORRIDORS[i]
  const trUrl = `${DIAG_BASE}/api/trains/search?from=${encodeURIComponent(c.from)}&to=${encodeURIComponent(c.to)}&date=${c.date}&classType=3A&preferGtfs=true`
  const { status: trStatus, json: trJson } = await safeFetchJson(trUrl, H_DIAG)
  const trRows = trJson?.results || []
  const fCode = trRows[0]?.fromStationCode || trRows[0]?.originCode || c.from.match(/\(([^)]+)\)/)?.[1] || c.from
  const tCode = trRows[0]?.toStationCode || trRows[0]?.destCode || c.to.match(/\(([^)]+)\)/)?.[1] || c.to
  const ref = referenceSolve({ from: fCode, to: tCode, date: c.date, maxTransfers: 0 })

  const appTrainNums = new Set(trRows.map((r) => String(r.trainNumber || '')))
  const missedList = ref.directTrains.filter((rt) => !appTrainNums.has(String(rt.trainNumber)))
  totalRefDirectTrains += ref.directTrains.length
  totalAppDirectTrains += trRows.length
  totalMissedDirectTrainsByApp += missedList.length

  const seenTr = new Set()
  let trDropped = 0
  const trCodes = []
  for (const r of trRows) {
    const it = {
      id: r.id || r.trainNumber,
      combinationPair: 'train+only',
      legs: [{ ...r, mode: 'Train', fromCode: r.fromStationCode || r.originCode || fCode, toCode: r.toStationCode || r.destCode || tCode, depart: r.departureTime || r.depart, arrive: r.arrivalTime || r.arrive, departureDate: r.depDate || c.date, arrivalDate: r.arrDate || r.depDate || c.date, provenance: typeof r.provenance === 'object' ? r.provenance?.source : r.provenance }]
    }
    const vd = evaluateItineraryFirewall(it, { requestedMode: 'Train', seenSignatures: seenTr })
    recordFw('direct:train', vd)
    if (vd.decision === 'DROP') trDropped++
    for (const f of vd.findings) trCodes.push(f.code)
  }

  singleModeRuns.push({
    runId: `SM-TR-${i + 1}`,
    mode: 'Train',
    corridor: c.id,
    httpStatus: trStatus,
    sourceBadge: trJson?.sourceBadge,
    appCount: trRows.length,
    refDirectCount: ref.directTrains.length,
    missedDirectByApp: missedList.length,
    missedTrainNumbersSample: missedList.slice(0, 5).map((x) => `${x.trainNumber} (${x.fromCode}->${x.toCode})`),
    droppedByFirewall: trDropped,
    errorCodes: [...new Set(trCodes)]
  })

  // Direct Bus
  const { status: busStatus, json: busJson } = await safeFetchJson(`${DIAG_BASE}/api/buses/search?from=${encodeURIComponent(c.from)}&to=${encodeURIComponent(c.to)}&date=${c.date}`, H_DIAG)
  const busRows = busJson?.results || []
  for (const r of busRows) {
    const it = { id: r.id, combinationPair: 'bus+only', legs: [{ ...r, mode: 'Bus', fromCode: r.originCode || fCode, toCode: r.destCode || tCode, depart: r.departure || r.depart, arrive: r.arrival || r.arrive, departureDate: c.date, arrivalDate: c.date, provenance: r.provenance?.source || r.provenance || 'GTFS_STATIC' }] }
    recordFw('direct:bus', evaluateItineraryFirewall(it, { requestedMode: 'Bus' }))
  }
  singleModeRuns.push({
    runId: `SM-BS-${i + 1}`,
    mode: 'Bus',
    corridor: c.id,
    httpStatus: busStatus,
    appCount: busRows.length,
    refBusCount: ref.directBuses.length,
    error: busJson?.error || null
  })

  // Direct Flight (Travelpayouts cached free + Duffel sandbox)
  const { status: flStatus, json: flJson } = await safeFetchJson(`${DIAG_BASE}/api/flights/search?from=${encodeURIComponent(c.from)}&to=${encodeURIComponent(c.to)}&date=${c.date}&preferCachedAffiliate=true`, H_DIAG)
  const flRows = flJson?.results || []
  for (const r of flRows) {
    const it = { id: r.id, combinationPair: 'flight+only', legs: [{ ...r, mode: 'Flight', fromCode: r.fromIata || fCode, toCode: r.toIata || tCode, depart: r.departure || r.depart, arrive: r.arrival || r.arrive, departureDate: String(r.departureDate || c.date).slice(0, 10), arrivalDate: String(r.arrivalDate || r.departureDate || c.date).slice(0, 10), provenance: r.provenance?.source || r.provenance || 'CACHED_AFFILIATE' }] }
    recordFw('direct:flight', evaluateItineraryFirewall(it, { requestedMode: 'Flight' }))
  }
  singleModeRuns.push({
    runId: `SM-FL-${i + 1}`,
    mode: 'Flight',
    corridor: c.id,
    httpStatus: flStatus,
    provider: flJson?.provider || null,
    appCount: flRows.length,
    error: flJson?.error || null
  })
}

// 4. False-Positive Audit: evaluate clean Reference Solver itineraries (direct + 1-transfer) through Error Firewall
let refCleanEvaluated = 0
let refFalsePositiveDrops = 0
let refSoftLabels = 0
const refFalsePositiveSamples = []
const refSeen = new Set()
for (const [cid, ref] of refByCorridor.entries()) {
  for (const dt of ref.directTrains.slice(0, 8)) {
    refCleanEvaluated++
    const it = { id: `ref_dt_${cid}_${dt.trainNumber}`, combinationPair: 'train+only', legs: [dt] }
    const vd = evaluateItineraryFirewall(it, { requestedMode: 'All', seenSignatures: refSeen })
    if (vd.decision === 'DROP') {
      refFalsePositiveDrops++
      refFalsePositiveSamples.push({ corridor: cid, id: it.id, hard: vd.hardFindings })
    } else if (vd.decision === 'LABEL') refSoftLabels++
  }
  for (const sp of ref.splits.slice(0, 8)) {
    refCleanEvaluated++
    const it = {
      id: `ref_sp_${cid}_${sp.leg1.trainNumber}_${sp.hubCode}_${sp.leg2.trainNumber}`,
      combinationPair: 'train+train',
      hubCode: sp.hubCode,
      transfer: { hubCode: sp.hubCode, sameTerminal: sp.leg1.toCode === sp.leg2.fromCode, waitMinutes: sp.waitMin },
      legs: [sp.leg1, sp.leg2]
    }
    const vd = evaluateItineraryFirewall(it, { requestedMode: 'All', seenSignatures: refSeen })
    if (vd.decision === 'DROP') {
      refFalsePositiveDrops++
      refFalsePositiveSamples.push({ corridor: cid, id: it.id, hard: vd.hardFindings })
    } else if (vd.decision === 'LABEL') refSoftLabels++
  }
}

// 5. Production check on 3 corridors
for (const cor of OD_CORRIDORS.slice(0, 3)) {
  const { status: pStatus, json: jProd } = await safeFetchJson(`${PROD_BASE}/api/recovery?from=${encodeURIComponent(cor.from)}&to=${encodeURIComponent(cor.to)}&date=${cor.date}&preferredMode=All`, H_PROD)
  prodComparisonRuns.push({
    corridor: cor.id,
    httpStatus: pStatus,
    source: jProd?.source,
    directCount: jProd?.data?.directCount || 0,
    feederSplitsCount: jProd?.data?.feederSplitsCount || 0,
    quotaExtensionsCount: jProd?.data?.quotaExtensionsCount || 0,
    availablePairs: jProd?.data?.availableCombinationPairs || [],
    combosCount: (jProd?.data?.combinations || []).length
  })
}

const finalProviders = await (await fetch(`${LIVE_BASE}/api/recovery?action=providers`, { headers: H_LIVE })).json()
const railCoreRemEnd = finalProviders.keys?.find((k) => k.providerId === 'railcore')?.quotaRemainingToday ?? 0

const summary = {
  executedAt: new Date().toISOString(),
  quotaUsed: {
    railCoreStart: railCoreRemStart,
    railCoreEnd: railCoreRemEnd,
    railCoreCallsConsumed: railCoreRemStart - railCoreRemEnd
  },
  counts: {
    liveMultimodalExecuted: liveMultimodalRuns.length,
    multimodalQueriesExecuted: multimodalRuns.length,
    totalMultimodalExecuted: liveMultimodalRuns.length + multimodalRuns.length,
    singleModeQueriesExecuted: singleModeRuns.length,
    totalQueriesExecuted: liveMultimodalRuns.length + multimodalRuns.length + singleModeRuns.length,
    totalItinerariesEvaluatedByFirewall: fwTotalItineraries,
    firewallPasses: fwPasses,
    firewallDrops: fwDrops,
    firewallLabels: fwLabels,
    referenceDirectTrainRecallAudit: {
      totalRefDirectTrains,
      totalAppDirectTrains,
      totalMissedDirectTrainsByApp
    },
    falsePositiveAuditOnReferenceClean: {
      refCleanEvaluated,
      refFalsePositiveDrops,
      falsePositiveRatePct: refCleanEvaluated > 0 ? Math.round((refFalsePositiveDrops / refCleanEvaluated) * 1000) / 10 : 0,
      refSoftLabels,
      samples: refFalsePositiveSamples.slice(0, 10)
    }
  },
  modePairCoverageObserved: Object.keys(firewallByModePair),
  firewallByErrorCode,
  firewallByModePair,
  prodComparisonRuns,
  liveMultimodalRuns,
  multimodalRuns,
  singleModeRuns
}

fs.mkdirSync(path.join(ROOT, 'tools/diagnostics/out'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'tools/diagnostics/out/phase1_diagnosis_results.json'), JSON.stringify(summary, null, 2))
fs.writeFileSync(path.join(ROOT, 'tools/diagnostics/out/phase1_raw_samples.json'), JSON.stringify(rawSamples, null, 2))
console.log('DIAGNOSIS SUMMARY:', JSON.stringify({
  quotaUsed: summary.quotaUsed,
  counts: summary.counts,
  firewallByErrorCode: summary.firewallByErrorCode,
  firewallByModePair: summary.firewallByModePair,
  prodComparisonRuns: summary.prodComparisonRuns,
  liveMultimodalRuns: summary.liveMultimodalRuns.map(({ sampleFindings, ...rest }) => rest)
}, null, 2))
