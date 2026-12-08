/**
 * S1 Oracle 2b: Stratified Live RailCore Spot-Check (Strict Budget <= 30 live calls)
 * Saves timestamped real API responses to tests/coverage/live_spot_fixtures.json
 * without ever leaking API keys.
 */
import fs from 'node:fs'
import path from 'node:path'

const envLocal = path.resolve('.env.local')
if (fs.existsSync(envLocal) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envLocal)
}

import { getServerConfig } from '../server/config/envConfig.js'
import { searchTrainsViaAdapter } from '../server/adapters/railAdapter.js'
import { findDirectGtfsTrips } from '../server/services/gtfsService.js'
import { findDirectTimetableRoutes } from '../server/services/raptorEngine.js'
import { stationCodes } from '../api/trains/_rapidapiRail.js'

const STRATIFIED_LIVE_CASES = [
  // Major junctions across zones
  { id: 'S01', tier: 'major', zone: 'SR->SCR', from: 'KYJ', to: 'RJY', date: '2027-01-08' },
  { id: 'S02', tier: 'major', zone: 'SCR->SER', from: 'BZA', to: 'HWH', date: '2026-12-12' },
  { id: 'S03', tier: 'major', zone: 'WCR->NR', from: 'BPL', to: 'NDLS', date: '2026-12-10' },
  { id: 'S04', tier: 'major', zone: 'NR->NCR', from: 'NDLS', to: 'CNB', date: '2026-12-10' },
  { id: 'S05', tier: 'major', zone: 'WR->NR', from: 'ADI', to: 'NDLS', date: '2026-12-12' },
  { id: 'S06', tier: 'major', zone: 'WR->SWR', from: 'ADI', to: 'SBC', date: '2026-12-12' },
  { id: 'S07', tier: 'major', zone: 'NFR->ER', from: 'GHY', to: 'HWH', date: '2026-12-10' },
  { id: 'S08', tier: 'major', zone: 'CR->SCR', from: 'PUNE', to: 'SC', date: '2026-12-11' },
  { id: 'S09', tier: 'major', zone: 'NR->ER', from: 'LKO', to: 'HWH', date: '2026-12-11' },
  { id: 'S10', tier: 'major', zone: 'NWR->WR', from: 'JP', to: 'MMCT', date: '2026-12-11' },
  // Mid-size stations
  { id: 'S11', tier: 'midsize', zone: 'SCR', from: 'GNT', to: 'SC', date: '2026-12-11' },
  { id: 'S12', tier: 'midsize', zone: 'SR', from: 'KTYM', to: 'MAS', date: '2026-12-14' },
  { id: 'S13', tier: 'midsize', zone: 'SCR->ECoR', from: 'SC', to: 'VSKP', date: '2026-12-12' },
  { id: 'S14', tier: 'midsize', zone: 'SECR->CR', from: 'R', to: 'NGP', date: '2026-12-11' },
  { id: 'S15', tier: 'midsize', zone: 'NER->NR', from: 'GKP', to: 'NDLS', date: '2026-12-11' },
  { id: 'S16', tier: 'midsize', zone: 'NCR->CR', from: 'AGC', to: 'CSMT', date: '2026-12-12' },
  { id: 'S17', tier: 'midsize', zone: 'ECR->NR', from: 'PNBE', to: 'NDLS', date: '2026-12-11' },
  { id: 'S18', tier: 'midsize', zone: 'KR->SR', from: 'MAO', to: 'ERS', date: '2026-12-12' },
  // Small halts / corridor towns
  { id: 'S19', tier: 'halt', zone: 'SCR', from: 'NDD', to: 'RJY', date: '2026-12-10' },
  { id: 'S20', tier: 'halt', zone: 'SCR', from: 'CLX', to: 'BZA', date: '2026-12-10' },
  { id: 'S21', tier: 'halt', zone: 'SR', from: 'CHPD', to: 'ERS', date: '2026-12-12' },
  { id: 'S22', tier: 'halt', zone: 'ECoR', from: 'VZM', to: 'BBS', date: '2026-12-12' },
  { id: 'S23', tier: 'halt', zone: 'WR', from: 'ANND', to: 'BRC', date: '2026-12-12' },
  { id: 'S24', tier: 'halt', zone: 'NR', from: 'PNP', to: 'UMB', date: '2026-12-12' },
  // Renamed & multi-station cities
  { id: 'S25', tier: 'renamed', zone: 'ECR->NR', from: 'MGS', to: 'NDLS', date: '2026-12-10' },
  { id: 'S26', tier: 'renamed', zone: 'NCR->CR', from: 'ALD', to: 'LTT', date: '2026-12-10' },
  { id: 'S27', tier: 'renamed', zone: 'WCR->NR', from: 'HBJ', to: 'NDLS', date: '2026-12-12' },
  { id: 'S28', tier: 'multi-city', zone: 'NR->WR', from: 'Delhi', to: 'Mumbai', date: '2026-12-10' },
  { id: 'S29', tier: 'multi-city', zone: 'SCR->SWR', from: 'Hyderabad', to: 'Bengaluru', date: '2026-12-10' },
  { id: 'S30', tier: 'multi-city', zone: 'SER->SR', from: 'Kolkata', to: 'Chennai', date: '2026-12-10' }
]

async function main() {
  const cfg = getServerConfig()
  console.log(`Starting S1 live spot check (${STRATIFIED_LIVE_CASES.length} pairs, RailCore keys=${cfg.pools.railcore.length})...`)
  const out = []
  for (const tc of STRATIFIED_LIVE_CASES) {
    const fCodes = stationCodes(tc.from)
    const tCodes = stationCodes(tc.to)
    const primaryFrom = fCodes[0]
    const primaryTo = tCodes[0]
    const live = await searchTrainsViaAdapter({ from: primaryFrom, to: primaryTo, date: tc.date })
    const gtfs = findDirectGtfsTrips({ from: tc.from, to: tc.to, date: tc.date, mode: 'rail', limit: 40 })
    const raptor = findDirectTimetableRoutes({ from: primaryFrom, to: primaryTo, date: tc.date })
    out.push({
      ...tc,
      primaryFrom,
      primaryTo,
      fromCodes: fCodes,
      toCodes: tCodes,
      capturedAt: new Date().toISOString(),
      liveOk: Boolean(live.ok),
      liveProvider: live.provider || null,
      liveErrorClass: live.errorClass || null,
      liveTrainNumbers: (live.routes || []).map((r) => String(r.trainNumber)).filter(Boolean),
      liveSample: (live.routes || []).slice(0, 3).map((r) => ({
        trainNumber: r.trainNumber,
        trainName: r.trainName,
        departureTime: r.departureTime,
        arrivalTime: r.arrivalTime,
        runsOn: r.runsOn,
        hasAvail: (r.availabilitySummary || []).length > 0
      })),
      gtfsCount: gtfs.count || 0,
      gtfsTrainNumbers: (gtfs.results || []).map((r) => String(r.trainNumber)).filter(Boolean),
      raptorCount: raptor.length
    })
    console.log(`  [${tc.id}] ${primaryFrom}->${primaryTo} (${tc.date}): liveOk=${live.ok} (${live.provider || live.errorClass}), live=${(live.routes||[]).length}, gtfs=${gtfs.count||0}, raptor=${raptor.length}`)
  }

  const outPath = path.resolve('tests/coverage/live_spot_fixtures.json')
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify({ capturedAt: new Date().toISOString(), totalCalls: STRATIFIED_LIVE_CASES.length, cases: out }, null, 2))
  console.log(`Saved ${out.length} recorded live spot fixtures -> ${outPath}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
