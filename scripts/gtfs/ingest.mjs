#!/usr/bin/env node
/**
 * India_GTFS Streaming SQLite Ingestion, Integrity Verification & Unified Station Master Reconciliation (G2, G3)
 * Streams `stop_times.txt` line-by-line via readline + batched 25k SQLite transactions in O(1) RAM per row.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { validateUnpackedFeed, streamCsvFile, parseGtfsTimeToSeconds } from './validate.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const GTFS_DIR = path.join(ROOT, 'data/gtfs')
const UNPACKED_DIR = path.join(GTFS_DIR, 'unpacked')
const BACKUP_DIR = path.join(GTFS_DIR, 'backups')
const DB_PATH = path.join(GTFS_DIR, 'gtfs.db')

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6_371_000
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * DQ-SPD-01 Ingestion & Runtime Segment Physics Validator:
 * Rejects zero/negative duration hops and physical speed outliers (>180 km/h rail, >120 km/h bus).
 */
export function validateGtfsSegmentPhysics({ lat1, lon1, lat2, lon2, depSec, arrSec, mode = 'rail' } = {}) {
  if (!Number.isFinite(depSec) || !Number.isFinite(arrSec)) {
    return { valid: false, reason: 'MISSING_TIMESTAMPS' }
  }
  const dtSec = arrSec - depSec
  if (dtSec <= 0) {
    return { valid: false, reason: 'NON_POSITIVE_DURATION' }
  }
  if ([lat1, lon1, lat2, lon2].every(Number.isFinite) && dtSec >= 180) {
    const distKm = haversineMeters(lat1, lon1, lat2, lon2) / 1000
    const speedKmh = distKm / (dtSec / 3600)
    const maxKmh = String(mode).toLowerCase() === 'rail' ? 180 : 120
    if (distKm >= 15 && speedKmh > maxKmh) {
      return { valid: false, reason: 'SPEED_OUTLIER', speedKmh: Number(speedKmh.toFixed(1)), maxKmh }
    }
  }
  return { valid: true }
}

function normalizeName(s = '') {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(junction|jn|central|terminus|terminal|cantt|cantonment|city|town|bus stand|isbt|metro|station|railway)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function loadCanonicalMasters() {
  const sharedDir = path.join(ROOT, 'shared/data')
  const stations = JSON.parse(fs.readFileSync(path.join(sharedDir, 'stations.json'), 'utf8'))
  const airports = JSON.parse(fs.readFileSync(path.join(sharedDir, 'airports.json'), 'utf8'))
  const aliases = JSON.parse(fs.readFileSync(path.join(sharedDir, 'station_aliases.json'), 'utf8'))

  const byCode = new Map()
  const byNormName = new Map()
  const aliasToCurrent = new Map()

  for (const a of aliases) {
    if (a.oldCode && a.currentCode) {
      aliasToCurrent.set(String(a.oldCode).toUpperCase(), String(a.currentCode).toUpperCase())
    }
  }

  for (const st of stations) {
    const code = String(st.code || '').toUpperCase()
    if (!code) continue
    byCode.set(code, st)
    const norm = normalizeName(st.name)
    if (norm) {
      if (!byNormName.has(norm)) byNormName.set(norm, [])
      byNormName.get(norm).push(st)
    }
  }

  return { stations, airports, byCode, byNormName, aliasToCurrent }
}

export function reconcileGtfsStop(stop, feedId, masters) {
  const rawCode = String(stop.stop_code || stop.stop_id || '').trim().toUpperCase().replace(/^(IR_|SR_|WR_|CR_|NR_|ER_)/, '')
  const mappedAlias = masters.aliasToCurrent.get(rawCode) || rawCode
  const isRailLike = feedId === 'indian-railways' || feedId.includes('suburban') || feedId.includes('metro') || feedId.includes('rrts')
  const lat = Number(stop.stop_lat)
  const lon = Number(stop.stop_lon)

  if (isRailLike && masters.byCode.has(mappedAlias)) {
    const st = masters.byCode.get(mappedAlias)
    const dist = (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(st.lat) && Number.isFinite(st.lon))
      ? Math.round(haversineMeters(lat, lon, st.lat, st.lon))
      : null
    return { canonicalCode: st.code, matchMethod: mappedAlias === rawCode ? 'exact_code' : 'alias_code', confidence: 0.99, distanceM: dist }
  }

  const norm = normalizeName(stop.stop_name)
  if (norm && masters.byNormName.has(norm)) {
    const candidates = masters.byNormName.get(norm)
    let best = candidates[0]
    let bestDist = Infinity
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      for (const c of candidates) {
        if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue
        const d = haversineMeters(lat, lon, c.lat, c.lon)
        if (d < bestDist) { bestDist = d; best = c }
      }
    }
    if (bestDist <= 3000 || (isRailLike && candidates.length === 1)) {
      return {
        canonicalCode: best.code,
        matchMethod: 'name_and_geo',
        confidence: bestDist <= 1500 ? 0.93 : 0.8,
        distanceM: Number.isFinite(bestDist) ? Math.round(bestDist) : null
      }
    }
  }

  return {
    canonicalCode: isRailLike && /^[A-Z0-9]{2,6}$/.test(mappedAlias) ? mappedAlias : `${feedId.toUpperCase()}:${stop.stop_id}`,
    matchMethod: 'native_gtfs',
    confidence: 0.75,
    distanceM: null
  }
}

function createSchema(db) {
  db.exec(`
    PRAGMA journal_mode = OFF;
    PRAGMA synchronous = OFF;
    PRAGMA temp_store = MEMORY;
    PRAGMA cache_size = -65536;

    CREATE TABLE gtfs_feeds (
      feed_id TEXT PRIMARY KEY,
      name TEXT,
      modes TEXT,
      source_url TEXT,
      sha256 TEXT,
      licence TEXT,
      licence_status TEXT,
      status TEXT,
      service_start TEXT,
      service_end TEXT,
      stops_count INTEGER,
      routes_count INTEGER,
      trips_count INTEGER,
      stop_times_count INTEGER,
      validation_warnings TEXT,
      ingested_at TEXT,
      dataset_version TEXT
    );

    CREATE TABLE stops (
      feed_id TEXT NOT NULL,
      stop_id TEXT NOT NULL,
      stop_code TEXT,
      stop_name TEXT NOT NULL,
      stop_name_norm TEXT,
      stop_lat REAL,
      stop_lon REAL,
      location_type INTEGER DEFAULT 0,
      parent_station TEXT,
      master_code TEXT NOT NULL,
      PRIMARY KEY (feed_id, stop_id)
    );

    CREATE TABLE routes (
      feed_id TEXT NOT NULL,
      route_id TEXT NOT NULL,
      agency_id TEXT,
      route_short_name TEXT,
      route_long_name TEXT,
      route_type INTEGER,
      PRIMARY KEY (feed_id, route_id)
    );

    CREATE TABLE calendar (
      feed_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      monday INTEGER DEFAULT 0,
      tuesday INTEGER DEFAULT 0,
      wednesday INTEGER DEFAULT 0,
      thursday INTEGER DEFAULT 0,
      friday INTEGER DEFAULT 0,
      saturday INTEGER DEFAULT 0,
      sunday INTEGER DEFAULT 0,
      start_date TEXT,
      end_date TEXT,
      PRIMARY KEY (feed_id, service_id)
    );

    CREATE TABLE calendar_dates (
      feed_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      date TEXT NOT NULL,
      exception_type INTEGER NOT NULL
    );

    CREATE TABLE trips (
      feed_id TEXT NOT NULL,
      trip_id TEXT NOT NULL,
      route_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      trip_headsign TEXT,
      trip_short_name TEXT,
      direction_id INTEGER,
      PRIMARY KEY (feed_id, trip_id)
    );

    CREATE TABLE stop_times (
      feed_id TEXT NOT NULL,
      trip_id TEXT NOT NULL,
      stop_id TEXT NOT NULL,
      master_code TEXT NOT NULL,
      stop_sequence INTEGER NOT NULL,
      arrival_sec INTEGER,
      departure_sec INTEGER,
      day_offset INTEGER DEFAULT 0,
      pickup_type INTEGER DEFAULT 0,
      drop_off_type INTEGER DEFAULT 0
    );

    CREATE TABLE station_master (
      feed_id TEXT NOT NULL,
      stop_id TEXT NOT NULL,
      stop_name TEXT,
      canonical_code TEXT NOT NULL,
      match_method TEXT,
      confidence REAL,
      distance_m INTEGER,
      PRIMARY KEY (feed_id, stop_id)
    );
  `)
}

function createIndexes(db) {
  db.exec(`
    CREATE INDEX idx_stops_master ON stops(master_code);
    CREATE INDEX idx_stops_norm ON stops(stop_name_norm);
    CREATE INDEX idx_stops_geo ON stops(stop_lat, stop_lon);
    CREATE INDEX idx_trips_route ON trips(feed_id, route_id);
    CREATE INDEX idx_trips_short ON trips(trip_short_name);
    CREATE INDEX idx_st_master_trip ON stop_times(master_code, feed_id, trip_id, stop_sequence);
    CREATE INDEX idx_st_trip_seq ON stop_times(feed_id, trip_id, stop_sequence);
    CREATE INDEX idx_st_stop ON stop_times(feed_id, stop_id);
    CREATE INDEX idx_sm_canonical ON station_master(canonical_code);
    CREATE INDEX idx_cal_dates ON calendar_dates(feed_id, service_id, date);
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
  `)
}

export async function runIngest() {
  if (!fs.existsSync(UNPACKED_DIR)) {
    throw new Error('No unpacked GTFS directory found. Run `npm run gtfs:fetch` first.')
  }

  const manifestPath = path.join(GTFS_DIR, 'feeds.json')
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { feeds: [] }
  const manifestById = new Map((manifest.feeds || []).map((f) => [f.id, f]))

  const quarantinePath = path.join(GTFS_DIR, '_quarantine.json')
  const quarantinedIds = new Set(
    fs.existsSync(quarantinePath) ? (JSON.parse(fs.readFileSync(quarantinePath, 'utf8')).quarantined || []).map((q) => q.id) : []
  )

  const feedDirs = fs.readdirSync(UNPACKED_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !quarantinedIds.has(d.name))
    .map((d) => d.name)

  if (!feedDirs.length) {
    throw new Error('Zero non-quarantined unpacked GTFS feeds available for ingestion.')
  }

  const masters = loadCanonicalMasters()
  const datasetVersion = `v-${new Date().toISOString().replace(/[:.]/g, '-')}`
  const tmpDbPath = `${DB_PATH}.tmp`
  if (fs.existsSync(tmpDbPath)) fs.rmSync(tmpDbPath, { force: true })

  const db = new DatabaseSync(tmpDbPath)
  createSchema(db)

  const insFeed = db.prepare(`INSERT INTO gtfs_feeds VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insStop = db.prepare(`INSERT OR REPLACE INTO stops VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insRoute = db.prepare(`INSERT OR REPLACE INTO routes VALUES (?, ?, ?, ?, ?, ?)`)
  const insCal = db.prepare(`INSERT OR REPLACE INTO calendar VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insCalDate = db.prepare(`INSERT INTO calendar_dates VALUES (?, ?, ?, ?)`)
  const insTrip = db.prepare(`INSERT OR REPLACE INTO trips VALUES (?, ?, ?, ?, ?, ?, ?)`)
  const insStopTime = db.prepare(`INSERT INTO stop_times VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insMaster = db.prepare(`INSERT OR REPLACE INTO station_master VALUES (?, ?, ?, ?, ?, ?, ?)`)

  const summary = []
  const nowIso = new Date().toISOString()

  for (const feedId of feedDirs) {
    const feedDir = path.join(UNPACKED_DIR, feedId)
    const feedMeta = manifestById.get(feedId) || null
    const val = await validateUnpackedFeed({ feedDir, feedMeta, checkStopTimes: false })
    if (!val.valid) {
      console.error(`Skipping invalid GTFS feed "${feedId}": ${val.errors.join('; ')}`)
      continue
    }

    const { stops, routes, trips, calendar, calendarDates } = val.records
    const { stopIds, tripIds } = val.sets
    const stopMasterMap = new Map()

    db.exec('BEGIN')
    try {
      for (const s of stops) {
        const rec = reconcileGtfsStop(s, feedId, masters)
        stopMasterMap.set(s.stop_id, rec.canonicalCode)
        insStop.run(
          feedId,
          s.stop_id,
          s.stop_code || '',
          s.stop_name || s.stop_id,
          normalizeName(s.stop_name || s.stop_id),
          Number.isFinite(Number(s.stop_lat)) ? Number(s.stop_lat) : null,
          Number.isFinite(Number(s.stop_lon)) ? Number(s.stop_lon) : null,
          Number(s.location_type || 0) || 0,
          s.parent_station || '',
          rec.canonicalCode
        )
        insMaster.run(feedId, s.stop_id, s.stop_name || '', rec.canonicalCode, rec.matchMethod, rec.confidence, rec.distanceM)
      }

      for (const r of routes) {
        insRoute.run(
          feedId,
          r.route_id,
          r.agency_id || '',
          r.route_short_name || '',
          r.route_long_name || '',
          Number.isFinite(Number(r.route_type)) ? Number(r.route_type) : 3
        )
      }

      for (const c of calendar) {
        insCal.run(
          feedId,
          c.service_id,
          Number(c.monday || 0),
          Number(c.tuesday || 0),
          Number(c.wednesday || 0),
          Number(c.thursday || 0),
          Number(c.friday || 0),
          Number(c.saturday || 0),
          Number(c.sunday || 0),
          c.start_date || '',
          c.end_date || ''
        )
      }

      for (const cd of calendarDates) {
        insCalDate.run(feedId, cd.service_id, cd.date, Number(cd.exception_type || 1))
      }

      for (const t of trips) {
        insTrip.run(
          feedId,
          t.trip_id,
          t.route_id,
          t.service_id,
          t.trip_headsign || '',
          t.trip_short_name || '',
          t.direction_id !== '' && t.direction_id !== undefined ? Number(t.direction_id) : null
        )
      }
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }

    // Stream stop_times.txt in 25k batched transactions while checking time format & refs
    let batchCount = 0
    let stCount = 0
    let badTimes = 0
    let orphans = 0
    db.exec('BEGIN')
    try {
      await streamCsvFile(path.join(feedDir, 'stop_times.txt'), (st) => {
        if (!tripIds.has(st.trip_id) || !stopIds.has(st.stop_id)) {
          orphans += 1
          return
        }
        const arrSec = st.arrival_time ? parseGtfsTimeToSeconds(st.arrival_time) : null
        const depSec = st.departure_time ? parseGtfsTimeToSeconds(st.departure_time) : null
        if ((st.arrival_time && arrSec === null) || (st.departure_time && depSec === null)) {
          badTimes += 1
          return
        }
        const refSec = depSec ?? arrSec ?? 0
        const dayOffset = Math.floor(refSec / 86400)
        const masterCode = stopMasterMap.get(st.stop_id) || `${feedId.toUpperCase()}:${st.stop_id}`
        insStopTime.run(
          feedId,
          st.trip_id,
          st.stop_id,
          masterCode,
          Number(st.stop_sequence || 0),
          arrSec,
          depSec,
          dayOffset,
          Number(st.pickup_type || 0) || 0,
          Number(st.drop_off_type || 0) || 0
        )
        stCount++
        batchCount++
        if (batchCount >= 25_000) {
          db.exec('COMMIT')
          db.exec('BEGIN')
          batchCount = 0
        }
      })

      if (orphans > 0) val.warnings.push(`${orphans} orphan stop_times rows skipped`)
      if (badTimes > 0) val.warnings.push(`${badTimes} unparseable stop_times rows skipped`)

      const licence = feedMeta?.source?.licence || null
      insFeed.run(
        feedId,
        feedMeta?.name || feedId,
        JSON.stringify(feedMeta?.modes || []),
        feedMeta?.source?.url || '',
        feedMeta?.sha256 || '',
        licence,
        licence ? 'ATTRIBUTED' : 'NONE_STATED',
        'ACTIVE',
        feedMeta?.service_start || '',
        feedMeta?.service_end || '',
        val.counts.stops,
        val.counts.routes,
        val.counts.trips,
        stCount,
        JSON.stringify(val.warnings),
        nowIso,
        datasetVersion
      )
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }

    summary.push({
      feedId,
      stops: val.counts.stops,
      routes: val.counts.routes,
      trips: val.counts.trips,
      stopTimes: stCount,
      warnings: val.warnings.length
    })
  }

  console.log('Building SQLite B-Tree indexes across ingested feeds...')
  createIndexes(db)
  db.close()

  fs.mkdirSync(BACKUP_DIR, { recursive: true })
  if (fs.existsSync(DB_PATH)) {
    const backupFile = path.join(BACKUP_DIR, `gtfs-${Date.now()}.db`)
    fs.copyFileSync(DB_PATH, backupFile)
    const backups = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.db')).sort()
    while (backups.length > 3) {
      fs.rmSync(path.join(BACKUP_DIR, backups.shift()), { force: true })
    }
  }
  fs.renameSync(tmpDbPath, DB_PATH)

  return { dbPath: DB_PATH, datasetVersion, summary }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('ingest.mjs')) {
  runIngest()
    .then((res) => {
      console.log(`GTFS Ingest complete (${res.datasetVersion}) -> ${res.dbPath}`)
      console.table(res.summary)
    })
    .catch((err) => {
      console.error('gtfs:ingest failed:', err)
      process.exit(1)
    })
}
