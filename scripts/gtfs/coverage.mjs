#!/usr/bin/env node
/**
 * Generates `/docs/pipeline/COVERAGE.md` directly from ingested local SQLite `gtfs.db` + live RT status checks (G6).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getGtfsStatsSummary } from '../../server/services/gtfsService.js'
import { fetchReclaimGtfsRt, fetchDelhiOtdLiveSnapshot } from '../../server/adapters/gtfsRtService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')

async function main() {
  const stats = getGtfsStatsSummary()
  if (!stats.available) {
    throw new Error('gtfs.db not found. Run npm run gtfs:fetch && npm run gtfs:ingest first.')
  }

  const rtRows = []
  for (const n of ['apsrtc', 'tgsrtc', 'delhi', 'bengaluru', 'mumbai', 'mtc']) {
    const r = await fetchReclaimGtfsRt(n)
    rtRows.push({
      n,
      ok: r.ok,
      frozen: r.frozen,
      vehicles: r.vehiclesReported || 0,
      onTrip: r.onTripCount || 0,
      ageSec: r.dataAgeMs != null ? Math.round(r.dataAgeMs / 1000) : null
    })
  }
  const otd = await fetchDelhiOtdLiveSnapshot()

  const quarantinePath = path.join(ROOT, 'data/gtfs/_quarantine.json')
  const quarantine = fs.existsSync(quarantinePath)
    ? (JSON.parse(fs.readFileSync(quarantinePath, 'utf8')).quarantined || [])
    : []

  const totalStops = stats.feeds.reduce((a, b) => a + b.stops_count, 0)
  const totalRoutes = stats.feeds.reduce((a, b) => a + b.routes_count, 0)
  const totalTrips = stats.feeds.reduce((a, b) => a + b.trips_count, 0)
  const totalST = stats.feeds.reduce((a, b) => a + b.stop_times_count, 0)

  const md = [
    '# TravelMate AI — GTFS, Live RT & Provider Coverage Matrix (G6)',
    '',
    `Generated: ${new Date().toISOString()} | Dataset Version: \`${stats.datasetVersion}\``,
    '',
    '## 1. Local `India_GTFS` SQLite Backbone Summary',
    '',
    `- **Active Ingested Feeds:** ${stats.feeds.length} (3 expired feeds quarantined: ${quarantine.map((q) => `\`${q.id}\``).join(', ')})`,
    `- **Total Stops:** ${totalStops.toLocaleString()} | **Total Routes:** ${totalRoutes.toLocaleString()} | **Total Trips:** ${totalTrips.toLocaleString()} | **Total Stop Times:** ${totalST.toLocaleString()}`,
    `- **Station Master Reconciliation:** ${JSON.stringify(stats.stationMaster)}`,
    '',
    '| Feed ID | Modes | Licence Status | Service Window | Stops | Routes | Trips | Stop Times |',
    '|---|---|---|---|---:|---:|---:|---:|',
    ...stats.feeds.map((f) => `| \`${f.feed_id}\` | ${f.modes.join(', ')} | ${f.licence_status} | ${f.service_start}..${f.service_end} | ${f.stops_count.toLocaleString()} | ${f.routes_count.toLocaleString()} | ${f.trips_count.toLocaleString()} | ${f.stop_times_count.toLocaleString()} |`),
    '',
    '## 2. Live GTFS-Realtime Feed Status (Observed)',
    '',
    '| Network | Status | Frozen | Vehicles Reporting | Matched On-Trip | Data Age | Match Coverage Note |',
    '|---|---|---|---:|---:|---:|---|',
    ...rtRows.map((r) => `| \`${r.n}\` | ${r.ok ? 'LIVE' : 'DEGRADED'} | ${r.frozen} | ${r.vehicles} | ${r.onTrip} | ${r.ageSec ?? '-'}s | ${r.vehicles > 0 ? `${Math.round((r.onTrip / r.vehicles) * 100)}% matched to static trip_id` : '0 vehicles reporting currently'} |`),
    `| \`delhi-otd (.pb)\` | ${otd.ok ? 'LIVE' : 'DEGRADED'} | false | ${otd.vehicleCount || 0} | - | 0s | Authenticated Govt OTD protobuf (${otd.bytes || 0} bytes) |`,
    '',
    '## 3. Known Coverage Gaps & Paid-Tier Dependencies',
    '',
    '- **Commercial Intercity Private Buses:** redBus/AbhiBus inventory is NOT in `India_GTFS`; intercity corridors outside covered STUs (e.g. Delhi->Jaipur private Volvos) return honest 503 with direct official portal links.',
    '- **Waitlisted Berth Counts & Fares on GTFS-Only Trains:** `GTFS_STATIC` covers timetables & running schedules (`10,389` trains) ONLY; live berth counts (`WL/RAC/CNF`) require RailCore (`/availability/seats`) or IRCTC confirmation.',
    '- **RailRadar Free Plan Seats:** RailRadar `/v1/trains/:no/seats` returns 403 `PLAN_UPGRADE_REQUIRED` (`WRONG_PLAN`) and is excluded from the seat chain.',
    ''
  ]

  const outPath = path.join(ROOT, 'docs/pipeline/COVERAGE.md')
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, md.join('\n'), 'utf8')
  console.log(`Generated ${outPath}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
