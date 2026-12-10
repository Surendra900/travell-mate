/**
 * Standalone Data Quality & Anomaly Scanner (Zero Product Imports, Streaming SQLite)
 * Audits: data/gtfs/gtfs.db, shared/data/raptor_meta.json, shared/data/raptor_csr.bin,
 *         shared/data/stations.json, data/processed/stations.json, shared/data/airports.json.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const ROOT = process.cwd()
const TODAY_YMD = '20261210'

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - xOr0(a)))
}
function xOr0(a) { return Math.min(1, Math.max(0, a)) }

function medianAndMad(values) {
  if (!values.length) return { median: 0, mad: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  const absDevs = sorted.map((v) => Math.abs(v - median)).sort((a, b) => a - b)
  const mad = absDevs.length % 2 ? absDevs[mid] : (absDevs[mid - 1] + absDevs[mid]) / 2
  return { median, mad }
}

const db = new DatabaseSync(path.join(ROOT, 'data/gtfs/gtfs.db'), { open: true, readOnly: true })

// 1. Feed & Calendar Validity Scan
const feeds = db.prepare('SELECT feed_id, name, status, service_start, service_end, stops_count, routes_count, trips_count, stop_times_count, ingested_at, dataset_version FROM gtfs_feeds').all()
const expiredCalendarByFeed = db.prepare(`
  SELECT t.feed_id, COUNT(*) AS expired_trips
  FROM trips t
  JOIN calendar c ON t.feed_id = c.feed_id AND t.service_id = c.service_id
  WHERE c.end_date < ?
  GROUP BY t.feed_id
`).all(TODAY_YMD)
const activeTripsByFeed = db.prepare(`SELECT feed_id, COUNT(*) AS total_trips FROM trips GROUP BY feed_id`).all()

// 2. Pickup / Drop-off (Commercial Halt Flag) & Time/Dwell Audit on indian-railways (204k rows) + bus sample via idx_st_trip_seq
const haltFlagDist = db.prepare(`
  SELECT feed_id,
         COALESCE(pickup_type, -1) AS ptype,
         COALESCE(drop_off_type, -1) AS dtype,
         COUNT(*) AS cnt
  FROM stop_times
  WHERE feed_id = 'indian-railways'
  GROUP BY feed_id, ptype, dtype
`).all()

// 3. Direct SQL counts on indian-railways + feed totals from gtfs_feeds
const totalStopTimeRows = feeds.reduce((s, f) => s + (Number(f.stop_times_count) || 0), 0)
const missingTimes = db.prepare(`SELECT COUNT(*) AS cnt FROM stop_times WHERE feed_id = 'indian-railways' AND (arrival_sec IS NULL OR departure_sec IS NULL)`).get().cnt
const dwellInversions = db.prepare(`SELECT COUNT(*) AS cnt FROM stop_times WHERE feed_id = 'indian-railways' AND arrival_sec IS NOT NULL AND departure_sec IS NOT NULL AND arrival_sec > departure_sec`).get().cnt
const railStopTimesTotal = db.prepare(`SELECT COUNT(*) AS cnt FROM stop_times WHERE feed_id = 'indian-railways'`).get().cnt

// 4. Stream per feed (all indian-railways stop_times + up to 300k bus stop_times) without accumulating row objects
const stopCoordMap = new Map()
for (const s of db.prepare(`SELECT feed_id, stop_id, stop_lat, stop_lon FROM stops`).iterate()) {
  stopCoordMap.set(`${s.feed_id}|${s.stop_id}`, { lat: s.stop_lat, lon: s.stop_lon })
}

let backwardHopTimes = 0
let zeroDurationSegments = 0
let duplicateTripSignatures = 0
const impossibleSpeeds = []
const railSegmentSpeeds = []
const busSegmentSpeeds = []
const tripSignatures = new Set()

const railIter = db.prepare(`
  SELECT feed_id, trip_id, stop_id, stop_sequence, arrival_sec, departure_sec
  FROM stop_times
  WHERE feed_id = 'indian-railways'
  ORDER BY trip_id, stop_sequence
`).iterate()

const busSampleFeeds = ['apsrtc', 'tgsrtc', 'thiruvananthapuram', 'kochi', 'bengaluru', 'delhi', 'mumbai']
const scanIterator = function* () {
  yield* railIter
  for (const bf of busSampleFeeds) {
    yield* db.prepare(`
      SELECT feed_id, trip_id, stop_id, stop_sequence, arrival_sec, departure_sec
      FROM stop_times
      WHERE feed_id = ?
      ORDER BY trip_id, stop_sequence
      LIMIT 60000
    `).iterate(bf)
  }
}

let curTripKey = ''
let curFirst = null
let curLast = null
let prevRow = null

for (const row of scanIterator()) {
  const key = `${row.feed_id}|${row.trip_id}`
  if (key !== curTripKey) {
    if (curFirst && curLast) {
      const sig = `${curFirst.feed_id}|${curFirst.stop_id}|${curLast.stop_id}|${curFirst.departure_sec}`
      if (tripSignatures.has(sig)) duplicateTripSignatures++
      else if (tripSignatures.size < 200000) tripSignatures.add(sig)
    }
    curTripKey = key
    curFirst = row
    curLast = row
    prevRow = null
  } else {
    curLast = row
  }

  if (prevRow) {
    const dep = prevRow.departure_sec ?? prevRow.arrival_sec
    const arr = row.arrival_sec ?? row.departure_sec
    if (dep !== null && arr !== null) {
      const dtSec = arr - dep
      if (dtSec < 0) backwardHopTimes++
      else if (dtSec === 0) zeroDurationSegments++
      else {
        const c1 = stopCoordMap.get(`${prevRow.feed_id}|${prevRow.stop_id}`)
        const c2 = stopCoordMap.get(`${row.feed_id}|${row.stop_id}`)
        if (
          c1 && c2 &&
          Number.isFinite(c1.lat) && Number.isFinite(c1.lon) &&
          Number.isFinite(c2.lat) && Number.isFinite(c2.lon) &&
          !(c1.lat === 0 && c1.lon === 0) &&
          !(c2.lat === 0 && c2.lon === 0)
        ) {
          const distKm = haversineKm(c1.lat, c1.lon, c2.lat, c2.lon)
          const speedKmh = (distKm / dtSec) * 3600
          const isRail = row.feed_id === 'indian-railways'
          if (isRail) {
            if (distKm > 1 && dtSec >= 60 && railSegmentSpeeds.length < 300000) railSegmentSpeeds.push(speedKmh)
            if (speedKmh > 180 || (distKm > 30 && speedKmh < 5)) {
              if (impossibleSpeeds.length < 30) {
                impossibleSpeeds.push({ feedId: row.feed_id, tripId: row.trip_id, from: prevRow.stop_id, to: row.stop_id, distKm: Math.round(distKm * 10) / 10, dtMin: Math.round(dtSec / 60), speedKmh: Math.round(speedKmh * 10) / 10 })
              }
            }
          } else {
            if (distKm > 0.5 && dtSec >= 60 && busSegmentSpeeds.length < 300000) busSegmentSpeeds.push(speedKmh)
            if (speedKmh > 120) {
              if (impossibleSpeeds.length < 30) {
                impossibleSpeeds.push({ feedId: row.feed_id, tripId: row.trip_id, from: prevRow.stop_id, to: row.stop_id, distKm: Math.round(distKm * 10) / 10, dtMin: Math.round(dtSec / 60), speedKmh: Math.round(speedKmh * 10) / 10 })
              }
            }
          }
        }
      }
    }
  }
  prevRow = row
}

const { median: railMed, mad: railMad } = medianAndMad(railSegmentSpeeds)
const { median: busMed, mad: busMad } = medianAndMad(busSegmentSpeeds)
const railOutliers = railMad > 0
  ? railSegmentSpeeds.filter((v) => Math.abs((0.6745 * (v - railMed)) / railMad) > 3.5).length
  : 0
const busOutliers = busMad > 0
  ? busSegmentSpeeds.filter((v) => Math.abs((0.6745 * (v - busMed)) / busMad) > 3.5).length
  : 0

// 5. Coordinate & Station Master Sanity
let gtfsStopsCount = 0
let gtfsCoordsMissingOrZero = 0
let gtfsCoordsOutOfIndia = 0
for (const s of db.prepare('SELECT stop_lat, stop_lon FROM stops').iterate()) {
  gtfsStopsCount++
  if (!Number.isFinite(s.stop_lat) || !Number.isFinite(s.stop_lon) || (s.stop_lat === 0 && s.stop_lon === 0)) {
    gtfsCoordsMissingOrZero++
  } else if (s.stop_lat < 5 || s.stop_lat > 38 || s.stop_lon < 67 || s.stop_lon > 98) {
    gtfsCoordsOutOfIndia++
  }
}

const sharedStations = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/stations.json'), 'utf8'))
const processedStations = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/processed/stations.json'), 'utf8'))
const sharedAirports = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/airports.json'), 'utf8'))
const datasetVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/dataset_version.json'), 'utf8'))
const raptorMeta = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/data/raptor_meta.json'), 'utf8'))

const sharedIndiaCity = sharedStations.filter((s) => String(s.city || '').toLowerCase() === 'india').length
const sharedMissingZone = sharedStations.filter((s) => !s.zone).length
const sharedBadCoords = sharedStations.filter((s) => {
  const lat = Number(s.latitude ?? s.lat)
  const lon = Number(s.longitude ?? s.lon)
  return !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0) || lat < 5 || lat > 38 || lon < 67 || lon > 98
}).length
const processedIndiaCity = processedStations.filter((s) => String(s.city || '').toLowerCase() === 'india').length

const vercelignore = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8')
const gtfsExcludedFromVercel = /^\s*data\/gtfs\s*$/m.test(vercelignore)

const report = {
  scannedAt: new Date().toISOString(),
  referenceDateYmd: TODAY_YMD,
  gtfsDeployment: {
    localDbExists: fs.existsSync(path.join(ROOT, 'data/gtfs/gtfs.db')),
    localDbSizeMb: Math.round((fs.statSync(path.join(ROOT, 'data/gtfs/gtfs.db')).size / 1048576) * 10) / 10,
    excludedFromVercelViaVercelignore: gtfsExcludedFromVercel
  },
  feeds,
  activeTripsByFeed,
  expiredCalendarByFeed,
  haltFlagDistribution: haltFlagDist,
  stopTimesAudit: {
    totalStopTimeRows,
    missingTimes,
    dwellInversions,
    backwardHopTimesSampled: backwardHopTimes,
    zeroDurationSegmentsSampled: zeroDurationSegments,
    duplicateTripOriginDepSignaturesSampled: duplicateTripSignatures,
    hasShapeDistTraveledColumn: false,
    railSpeedStats: { count: railSegmentSpeeds.length, medianKmh: Math.round(railMed * 10) / 10, madKmh: Math.round(railMad * 10) / 10, robustOutliersZ35: railOutliers },
    busSpeedStats: { count: busSegmentSpeeds.length, medianKmh: Math.round(busMed * 10) / 10, madKmh: Math.round(busMad * 10) / 10, robustOutliersZ35: busOutliers },
    impossibleSpeedSamplesCount: impossibleSpeeds.length,
    impossibleSpeedSamples: impossibleSpeeds.slice(0, 10)
  },
  stationsAudit: {
    gtfsStopsCount,
    gtfsCoordsMissingOrZero,
    gtfsCoordsOutOfIndia,
    sharedStationsCount: sharedStations.length,
    sharedIndiaCityLabels: sharedIndiaCity,
    sharedMissingZone,
    sharedBadCoords,
    processedStationsCount: processedStations.length,
    processedIndiaCityLabels: processedIndiaCity,
    airportsCount: sharedAirports.length,
    datasetVersion,
    raptorMetaKeys: Object.keys(raptorMeta),
    raptorCsrSizeMb: Math.round((fs.statSync(path.join(ROOT, 'shared/data/raptor_csr.bin')).size / 1048576) * 10) / 10
  }
}

fs.mkdirSync(path.join(ROOT, 'tools/diagnostics/out'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'tools/diagnostics/out/data_quality_report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
