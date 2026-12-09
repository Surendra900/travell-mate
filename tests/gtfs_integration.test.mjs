/**
 * India_GTFS Ingestion, Validation, Overnight Timetables, Station Master (>=100 samples) & RT Freshness Tests (G1-G7)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseGtfsTimeToSeconds, validateUnpackedFeed } from '../scripts/gtfs/validate.mjs'
import { findDirectGtfsTrips, closeGtfsDb, getGtfsStatsSummary } from '../server/services/gtfsService.js'
import { evaluateFeedFreshness, countProtobufEntities } from '../server/adapters/gtfsRtService.js'
import { reconcileGtfsStop } from '../scripts/gtfs/ingest.mjs'

test('G2.1 parseGtfsTimeToSeconds handles normal and >24:00:00 overnight GTFS times accurately', () => {
  assert.equal(parseGtfsTimeToSeconds('06:30:00'), 6 * 3600 + 30 * 60)
  assert.equal(parseGtfsTimeToSeconds('25:45:00'), 25 * 3600 + 45 * 60)
  assert.equal(parseGtfsTimeToSeconds('48:10:00'), 48 * 3600 + 10 * 60)
  assert.equal(parseGtfsTimeToSeconds('99:99:00'), null)
  assert.equal(parseGtfsTimeToSeconds('invalid'), null)
})

test('G2/G4 synthetic multi-day GTFS SQLite query validates calendar, calendar_dates exceptions & fromSeq < toSeq', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-gtfs-'))
  try {
    // Write minimal GTFS feed with overnight train crossing midnight (>24:00:00)
    fs.writeFileSync(path.join(tmpDir, 'agency.txt'), 'agency_id,agency_name,agency_url,agency_timezone\nIR,Indian Railways,https://indianrailways.gov.in,Asia/Kolkata\n')
    fs.writeFileSync(path.join(tmpDir, 'stops.txt'), [
      'stop_id,stop_code,stop_name,stop_lat,stop_lon',
      'NDLS,NDLS,New Delhi,28.6428,77.2191',
      'BZA,BZA,Vijayawada Junction,16.5186,80.6199',
      'MAS,MAS,MGR Chennai Central,13.0827,80.2757'
    ].join('\n'))
    fs.writeFileSync(path.join(tmpDir, 'routes.txt'), 'route_id,agency_id,route_short_name,route_long_name,route_type\nR12622,IR,12622,Tamil Nadu Express,2\n')
    fs.writeFileSync(path.join(tmpDir, 'calendar.txt'), 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nDAILY,1,1,1,1,1,1,1,20261201,20261231\n')
    fs.writeFileSync(path.join(tmpDir, 'calendar_dates.txt'), 'service_id,date,exception_type\nDAILY,20261206,2\n')
    fs.writeFileSync(path.join(tmpDir, 'trips.txt'), 'route_id,service_id,trip_id,trip_headsign,trip_short_name,direction_id\nR12622,DAILY,T12622,Chennai Central,12622,0\n')
    fs.writeFileSync(path.join(tmpDir, 'stop_times.txt'), [
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
      'T12622,21:05:00,21:05:00,NDLS,1',
      'T12622,25:30:00,25:40:00,BZA,2',
      'T12622,32:15:00,32:15:00,MAS,3'
    ].join('\n'))

    const val = await validateUnpackedFeed({ feedDir: tmpDir })
    assert.equal(val.valid, true)
    assert.equal(val.counts.stops, 3)

    // Ingest into temporary sqlite DB
    const dbPath = path.join(tmpDir, 'gtfs_test.db')
    const db = new DatabaseSync(dbPath)
    db.exec(`
      CREATE TABLE gtfs_feeds (feed_id TEXT PRIMARY KEY, name TEXT, modes TEXT, source_url TEXT, sha256 TEXT, licence TEXT, licence_status TEXT, status TEXT, service_start TEXT, service_end TEXT, stops_count INTEGER, routes_count INTEGER, trips_count INTEGER, stop_times_count INTEGER, validation_warnings TEXT, ingested_at TEXT, dataset_version TEXT);
      CREATE TABLE stops (feed_id TEXT, stop_id TEXT, stop_code TEXT, stop_name TEXT, stop_name_norm TEXT, stop_lat REAL, stop_lon REAL, location_type INTEGER, parent_station TEXT, master_code TEXT);
      CREATE TABLE routes (feed_id TEXT, route_id TEXT, agency_id TEXT, route_short_name TEXT, route_long_name TEXT, route_type INTEGER);
      CREATE TABLE calendar (feed_id TEXT, service_id TEXT, monday INTEGER, tuesday INTEGER, wednesday INTEGER, thursday INTEGER, friday INTEGER, saturday INTEGER, sunday INTEGER, start_date TEXT, end_date TEXT);
      CREATE TABLE calendar_dates (feed_id TEXT, service_id TEXT, date TEXT, exception_type INTEGER);
      CREATE TABLE trips (feed_id TEXT, trip_id TEXT, route_id TEXT, service_id TEXT, trip_headsign TEXT, trip_short_name TEXT, direction_id INTEGER);
      CREATE TABLE stop_times (feed_id TEXT, trip_id TEXT, stop_id TEXT, master_code TEXT, stop_sequence INTEGER, arrival_sec INTEGER, departure_sec INTEGER, day_offset INTEGER, pickup_type INTEGER, drop_off_type INTEGER);
      INSERT INTO gtfs_feeds VALUES ('indian-railways','Indian Railways','["rail"]','','','none','NONE_STATED','ACTIVE','20261201','20261231',3,1,1,3,'[]','2026-12-02T00:00:00Z','test');
      INSERT INTO stops VALUES ('indian-railways','NDLS','NDLS','New Delhi','new delhi',28.64,77.21,0,'','NDLS');
      INSERT INTO stops VALUES ('indian-railways','BZA','BZA','Vijayawada','vijayawada',16.51,80.61,0,'','BZA');
      INSERT INTO stops VALUES ('indian-railways','MAS','MAS','Chennai Central','chennai',13.08,80.27,0,'','MAS');
      INSERT INTO routes VALUES ('indian-railways','R12622','IR','12622','Tamil Nadu Express',2);
      INSERT INTO calendar VALUES ('indian-railways','DAILY',1,1,1,1,1,1,1,'20261201','20261231');
      INSERT INTO calendar_dates VALUES ('indian-railways','DAILY','20261206',2);
      INSERT INTO trips VALUES ('indian-railways','T12622','R12622','DAILY','Chennai Central','12622',0);
      INSERT INTO stop_times VALUES ('indian-railways','T12622','NDLS','NDLS',1,75900,75900,0,0,0);
      INSERT INTO stop_times VALUES ('indian-railways','T12622','BZA','BZA',2,91800,92400,1,0,0);
      INSERT INTO stop_times VALUES ('indian-railways','T12622','MAS','MAS',3,116100,116100,1,0,0);
    `)
    db.close()

    // Forward direction active date (Dec 5)
    const forward = findDirectGtfsTrips({ from: 'NDLS', to: 'MAS', date: '2026-12-05', dbPath })
    assert.equal(forward.results.length, 1)
    assert.equal(forward.results[0].source, 'GTFS_STATIC')
    assert.equal(forward.results[0].sourceBadge, 'SCHEDULED')
    assert.equal(forward.results[0].requiresLiveConfirmation, true)
    assert.equal(forward.results[0].departureTime, '21:05')
    assert.equal(forward.results[0].arrivalTime, '08:15')

    // Reverse direction MAS -> NDLS must return 0 (fromSeq < toSeq enforcement)
    const reverse = findDirectGtfsTrips({ from: 'MAS', to: 'NDLS', date: '2026-12-05', dbPath })
    assert.equal(reverse.results.length, 0, 'Must reject reverse direction on unidirectional stop sequence')

    // Excluded date by calendar_dates exception_type=2 (Dec 6)
    const cancelledDay = findDirectGtfsTrips({ from: 'NDLS', to: 'MAS', date: '2026-12-06', dbPath })
    assert.equal(cancelledDay.results.length, 0, 'Must respect calendar_dates exception_type=2 cancellation')

    // Overnight boarding on BZA -> MAS on Dec 7 corresponds to origin service date Dec 6 (which was cancelled!)
    const overnightCancelled = findDirectGtfsTrips({ from: 'BZA', to: 'MAS', date: '2026-12-07', dbPath })
    assert.equal(overnightCancelled.results.length, 0, 'Must subtract boarding day_offset=1 when checking origin service calendar')

    // Overnight boarding on BZA -> MAS on Dec 8 corresponds to origin service date Dec 7 (active!)
    const overnightActive = findDirectGtfsTrips({ from: 'BZA', to: 'MAS', date: '2026-12-08', dbPath })
    assert.equal(overnightActive.results.length, 1)
    assert.equal(overnightActive.results[0].departureTime, '01:40')

    closeGtfsDb()
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('G5 evaluateFeedFreshness detects frozen GTFS-RT status & countProtobufEntities counts varint messages', () => {
  const nowSec = Math.floor(Date.now() / 1000)
  const fresh = evaluateFeedFreshness({ written: nowSec - 15, vehicles: 240, on_trip: 190 })
  assert.equal(fresh.frozen, false)
  assert.equal(fresh.stale, false)

  const frozen = evaluateFeedFreshness({ written: nowSec - 1200, vehicles: 240, on_trip: 190 })
  assert.equal(frozen.frozen, true)
  assert.equal(frozen.stale, true)

  // Craft tiny protobuf buffer: field 1 length-delimited (tag 0x0a len 2), field 2 x 2 (tag 0x12 len 1)
  const fakePb = Buffer.from([0x0a, 0x02, 0x01, 0x02, 0x12, 0x01, 0x00, 0x12, 0x01, 0x00])
  assert.equal(countProtobufEntities(fakePb), 2)
})

test('G3 Station master reconciliation tests >=100 canonical Indian stations against shared/data/stations.json', () => {
  const sharedDir = path.resolve('shared/data')
  const stations = JSON.parse(fs.readFileSync(path.join(sharedDir, 'stations.json'), 'utf8'))
  const aliases = JSON.parse(fs.readFileSync(path.join(sharedDir, 'station_aliases.json'), 'utf8'))
  const byCode = new Map(stations.map((s) => [String(s.code).toUpperCase(), s]))
  const byNormName = new Map()
  const aliasToCurrent = new Map(aliases.filter((a) => a.oldCode && a.currentCode).map((a) => [String(a.oldCode).toUpperCase(), String(a.currentCode).toUpperCase()]))
  const masters = { byCode, byNormName, aliasToCurrent }

  const sampleStations = stations.slice(0, 120)
  assert.ok(sampleStations.length >= 100)
  let matched = 0
  for (const st of sampleStations) {
    const rec = reconcileGtfsStop({
      stop_id: st.code,
      stop_code: st.code,
      stop_name: st.name,
      stop_lat: st.lat,
      stop_lon: st.lon
    }, 'indian-railways', masters)
    const expectedCode = aliasToCurrent.get(String(st.code).toUpperCase()) || String(st.code).toUpperCase()
    if (rec.canonicalCode === expectedCode && rec.confidence >= 0.9) matched++
  }
  assert.equal(matched, sampleStations.length, 'All >=100 canonical rail stations must reconcile cleanly')
})

test('G2 Local gtfs.db empirical verification when ingested on disk', { skip: !fs.existsSync(path.resolve('data/gtfs/gtfs.db')) }, () => {
  const stats = getGtfsStatsSummary()
  assert.equal(stats.available, true)
  assert.ok(stats.feeds.length >= 1)
  assert.ok(!stats.feeds.some((f) => ['goa', 'davangere', 'delhi-metro'].includes(f.feed_id)), 'Expired feeds must remain quarantined')
})

test('CHG-13 Bus GTFS lookup resolves both Hyderabad (SC) and paren-stripped Hyderabad SC to TGSRTC buses', { skip: !fs.existsSync(path.resolve('data/gtfs/gtfs.db')) }, async () => {
  const withParens = findDirectGtfsTrips({ from: 'Hyderabad (SC)', to: 'Warangal (WL)', date: '2026-12-10', mode: 'bus' })
  const withoutParens = findDirectGtfsTrips({ from: 'Hyderabad SC', to: 'Warangal WL', date: '2026-12-10', mode: 'bus' })
  assert.equal(withParens.ok, true)
  assert.ok(withParens.results.length >= 1, 'Expected verified TGSRTC buses for Hyderabad (SC) -> Warangal (WL)')
  assert.ok(withoutParens.results.length >= 1, 'Expected verified TGSRTC buses for paren-stripped Hyderabad SC -> Warangal WL')

  const { airportCode } = await import('../api/flights/search.js')
  assert.equal(airportCode('Hyderabad (SC)'), 'HYD')
  assert.equal(airportCode('Hyderabad SC'), 'HYD')
  assert.equal(airportCode('Jammu Tawi (JAT)'), 'IXJ')
  assert.equal(airportCode('Kayankulam (KYJ)'), 'COK')
  assert.equal(airportCode('Rajahmundry (RJY)'), 'RJA')
})

test('CHG-05 DQ-SPD-01 speed gate, expired pattern fallback flag, repaired station coords & alias canonicalization', async () => {
  const { validateGtfsSegmentPhysics } = await import('../scripts/gtfs/ingest.mjs')
  const { canonicalRailCode } = await import('../server/services/raptorEngine.js')

  // Impossible 564.5 km/h rail edge (47 km in 5 min) & zero duration must be rejected
  const badSpeed = validateGtfsSegmentPhysics({ lat1: 24.83, lon1: 87.21, lat2: 24.46, lon2: 87.42, depSec: 36000, arrSec: 36300, mode: 'rail' })
  assert.equal(badSpeed.valid, false)
  assert.equal(badSpeed.reason, 'SPEED_OUTLIER')

  const zeroDur = validateGtfsSegmentPhysics({ lat1: 28.64, lon1: 77.21, lat2: 26.44, lon2: 80.35, depSec: 36000, arrSec: 36000, mode: 'bus' })
  assert.equal(zeroDur.valid, false)
  assert.equal(zeroDur.reason, 'NON_POSITIVE_DURATION')

  // Legacy 2016 codes must canonicalize cleanly
  assert.equal(canonicalRailCode('BCT'), 'MMCT')
  assert.equal(canonicalRailCode('MGS'), 'DDU')
  assert.equal(canonicalRailCode('ALD'), 'PRYJ')
  assert.equal(canonicalRailCode('HBJ'), 'RKMP')

  // Station coords must have zero unflagged invalid coordinates
  const stMaster = JSON.parse(fs.readFileSync(path.resolve('shared/data/stations.json'), 'utf8'))
  const unflaggedInvalid = stMaster.filter((s) => {
    const lat = Number(s.latitude ?? s.lat)
    const lon = Number(s.longitude ?? s.lon)
    const ok = Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0) && lat >= 5 && lat <= 38 && lon >= 67 && lon <= 98
    return !ok && s.coordVerified !== false
  })
  assert.equal(unflaggedInvalid.length, 0, 'Every station lacking valid Indian coordinates must be flagged coordVerified=false')

  if (fs.existsSync(path.resolve('data/gtfs/gtfs.db'))) {
    // Expired calendar strict vs pattern fallback on MAS->JAT 2026-12-31 (Thursday -> 16031 runs Sun/Wed/Thu from MAS)
    const strictRes = findDirectGtfsTrips({ from: 'MAS', to: 'JAT', date: '2026-12-31', mode: 'rail', allowExpiredPattern: false })
    assert.equal(strictRes.results.length, 0, 'Strict active GTFS check respects expired calendar end_date')
    const patternRes = findDirectGtfsTrips({ from: 'MAS', to: 'JAT', date: '2026-12-31', mode: 'rail', allowExpiredPattern: true })
    assert.ok(patternRes.results.some((r) => r.trainNumber === '16031' && r.patternOnly === true && r.sourceBadge === 'PATTERN_ONLY'), 'Pattern fallback surfaces 16031 tagged PATTERN_ONLY')
  }
})
