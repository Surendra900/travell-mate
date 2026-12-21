/**
 * Local-First India_GTFS SQLite Query, Multi-Day Overnight Calendar & Station Master Service (G2, G3, G4)
 * Uses Node 24 built-in `node:sqlite`. Supports >24:00:00 times, calendar + calendar_dates overrides,
 * boarding day_offset subtraction, and strict stop_sequence ordering (`fromSeq < toSeq`).
 * Results are always tagged `GTFS_STATIC` / `SCHEDULED` (never faked as live seat confirmation).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { isBoardingPointChangeEligible } from '../../src/utils/irctcLifecycleRules.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const DEFAULT_DB_PATH = path.join(ROOT, 'data/gtfs/gtfs.db')
const SHARED_DATA = path.join(ROOT, 'shared/data')

let cachedDb = null
let cachedDbPath = null
let cachedCityGroups = null
let cachedPlaceCoords = null

function loadPlaceCoordsMap() {
  if (cachedPlaceCoords) return cachedPlaceCoords
  const map = new Map()
  try {
    const stations = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'stations.json'), 'utf8'))
    for (const s of stations) {
      const lat = Number(s.latitude ?? s.lat)
      const lon = Number(s.longitude ?? s.lon)
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
      const code = String(s.code || '').toUpperCase()
      const city = String(s.city || '').toLowerCase().trim()
      const name = String(s.name || '').toLowerCase().replace(/\([^)]*\)/g, '').trim()
      if (code && !map.has(code)) map.set(code, { lat, lon })
      if (city && !map.has(city)) map.set(city, { lat, lon })
      if (name && !map.has(name)) map.set(name, { lat, lon })
    }
  } catch {}
  cachedPlaceCoords = map
  return map
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function lookupExpectedPlaceCoords(queryText = '') {
  const map = loadPlaceCoordsMap()
  const rawStr = String(queryText || '').trim()
  const bracket = rawStr.toUpperCase().match(/\(([A-Z0-9]{2,6})\)/)?.[1]
    || rawStr.match(/^.+\s+([A-Z]{2,5})\s*$/)?.[1]?.toUpperCase()
  if (bracket && map.has(bracket)) return map.get(bracket)
  const upper = rawStr.toUpperCase()
  if (/^[A-Z0-9]{2,6}$/.test(upper) && map.has(upper)) return map.get(upper)
  const clean = rawStr
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+[A-Z]{2,5}\s*$/, '')
    .toLowerCase()
    .replace(/\b(junction|jn|central|terminus|terminal|cantt|city)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return map.get(clean) || null
}

function loadCityGroupsMap() {
  if (cachedCityGroups) return cachedCityGroups
  const map = new Map()
  try {
    const groups = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'city_groups.json'), 'utf8'))
    for (const g of groups) {
      const codes = Array.isArray(g.railCodes) ? g.railCodes.map((c) => String(c).toUpperCase()) : []
      if (!codes.length) continue
      const names = [g.city, ...(g.aliases || []), ...codes].filter(Boolean)
      for (const n of names) {
        map.set(String(n).toLowerCase(), codes)
      }
    }
  } catch {}
  cachedCityGroups = map
  return map
}

export function openGtfsDb(dbPath = DEFAULT_DB_PATH) {
  if (!fs.existsSync(dbPath)) return null
  if (cachedDb && cachedDbPath === dbPath) return cachedDb
  try {
    cachedDb = new DatabaseSync(dbPath, { readOnly: true })
    cachedDbPath = dbPath
    return cachedDb
  } catch {
    return null
  }
}

export function closeGtfsDb() {
  if (cachedDb) {
    try { cachedDb.close() } catch {}
    cachedDb = null
    cachedDbPath = null
  }
}

const RAIL_FEED_IDS = ['indian-railways', 'delhi-suburban', 'mumbai-suburban', 'chennai-suburban', 'kolkata-suburban', 'delhi-rrts']

let cachedAliases = null
function loadStationAliasesMap() {
  if (cachedAliases) return cachedAliases
  const map = new Map()
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(SHARED_DATA, 'station_aliases.json'), 'utf8'))
    for (const al of raw) {
      const oldC = String(al.oldCode || '').trim().toUpperCase()
      const curC = String(al.currentCode || '').trim().toUpperCase()
      if (oldC && curC && oldC !== curC) {
        map.set(oldC, [curC, oldC])
        if (!map.has(curC)) map.set(curC, [curC, oldC])
      }
    }
  } catch {}
  cachedAliases = map
  return map
}

export function expandTerminalCodes(input = '') {
  const clean = String(input || '').trim()
  if (!clean) return []
  const bracket = clean.toUpperCase().match(/\(([A-Z0-9]{1,6})\)/) || clean.match(/^.+\s+([A-Z0-9]{1,6})\s*$/)
  const groups = loadCityGroupsMap()
  const aliases = loadStationAliasesMap()

  if (bracket?.[1]) {
    const c = bracket[1].toUpperCase()
    if (aliases.has(c)) return [...new Set([...aliases.get(c), ...(groups.get(c.toLowerCase()) || [])])]
    if (groups.has(c.toLowerCase())) return [...new Set([c, ...groups.get(c.toLowerCase())])]
    return [c]
  }

  const lower = clean.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim()
  // Resolve city names ("Delhi", "Mumbai", "Pune", etc.) BEFORE treating 1-6 letter text as a station code
  if (groups.has(lower)) {
    return [...new Set(groups.get(lower))]
  }

  const directCode = /^[A-Z0-9]{1,6}$/.test(clean.toUpperCase()) ? clean.toUpperCase() : ''
  if (directCode) {
    if (aliases.has(directCode)) return [...new Set([...aliases.get(directCode), ...(groups.get(directCode.toLowerCase()) || [])])]
    if (groups.has(directCode.toLowerCase())) return [...new Set([directCode, ...groups.get(directCode.toLowerCase())])]
    return [directCode]
  }
  return []
}

function addDaysYmd(isoDate, deltaDays) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  const d = new Date(utc)
  const yy = d.getUTCFullYear()
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${yy}${mm}${dd}`
}

function weekdayColumnForYmd(ymd) {
  const yy = Number(ymd.slice(0, 4))
  const mm = Number(ymd.slice(4, 6)) - 1
  const dd = Number(ymd.slice(6, 8))
  const dow = new Date(Date.UTC(yy, mm, dd)).getUTCDay()
  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][dow]
}

export function evaluateServiceActiveOnYmd(db, feedId, serviceId, ymd) {
  if (!ymd || !serviceId) {
    return { active: true, patternMatch: true, calendarExpired: false, calEndDate: null }
  }
  const ex = db.prepare('SELECT exception_type FROM calendar_dates WHERE feed_id = ? AND service_id = ? AND date = ?').get(feedId, serviceId, ymd)
  if (ex) {
    const ok = Number(ex.exception_type) === 1
    return { active: ok, patternMatch: ok, calendarExpired: false, calEndDate: null }
  }
  const cal = db.prepare('SELECT monday, tuesday, wednesday, thursday, friday, saturday, sunday, start_date, end_date FROM calendar WHERE feed_id = ? AND service_id = ?').get(feedId, serviceId)
  if (!cal) {
    return { active: false, patternMatch: false, calendarExpired: false, calEndDate: null }
  }
  const col = weekdayColumnForYmd(ymd)
  const weekdayMatch = Number(cal[col] || 0) === 1
  const beforeStart = Boolean(cal.start_date && ymd < cal.start_date)
  const calendarExpired = Boolean(cal.end_date && ymd > cal.end_date)
  return {
    active: weekdayMatch && !beforeStart && !calendarExpired,
    patternMatch: weekdayMatch && !beforeStart,
    calendarExpired,
    calEndDate: cal.end_date || null
  }
}

export function isServiceActiveOnYmd(db, feedId, serviceId, ymd) {
  return evaluateServiceActiveOnYmd(db, feedId, serviceId, ymd).active
}

export function formatGtfsSeconds(sec) {
  if (!Number.isFinite(sec)) return { hhmm: '--:--', dayOffset: 0, display: '--:--' }
  const dayOffset = Math.floor(sec / 86400)
  const rem = sec % 86400
  const h = String(Math.floor(rem / 3600)).padStart(2, '0')
  const m = String(Math.floor((rem % 3600) / 60)).padStart(2, '0')
  return {
    hhmm: `${h}:${m}`,
    dayOffset,
    display: dayOffset > 0 ? `${h}:${m} (+${dayOffset}d)` : `${h}:${m}`
  }
}

function resolveStopCodesInDb(db, queryText, { feedFilter = null, mode = null } = {}) {
  const codes = new Set()
  const spatialTerminalCodes = []
  const textMatchCodes = []
  const expectedCoords = lookupExpectedPlaceCoords(queryText)
  const maxCityRadiusKm = 45
  const railFeedPh = RAIL_FEED_IDS.map(() => '?').join(',')

  const expanded = expandTerminalCodes(queryText)
  if (expanded.length && mode !== 'bus') {
    const placeholders = expanded.map(() => '?').join(',')
    const feedSql = feedFilter
      ? ' AND feed_id = ?'
      : (mode === 'rail' ? ` AND feed_id IN (${railFeedPh})` : '')
    const feedArgs = feedFilter ? [feedFilter] : (mode === 'rail' ? RAIL_FEED_IDS : [])
    const rows = db.prepare(`SELECT DISTINCT master_code FROM stops WHERE master_code IN (${placeholders})${feedSql} LIMIT 30`)
      .all(...expanded, ...feedArgs)
    for (const r of rows) codes.add(r.master_code)
    if (mode === 'rail' && codes.size > 0) {
      return [...codes].slice(0, 30)
    }
  }

  // For bus or sparse cities, prioritize major spatial bus hubs FIRST (e.g. MGBS, JBS, CMBT, ISBT, Majestic)
  if (mode !== 'rail' && expectedCoords) {
    const latDelta = 0.14
    const lonDelta = 0.14
    const nearRows = db.prepare(`
      SELECT DISTINCT master_code, feed_id, stop_name, stop_name_norm, stop_lat, stop_lon
      FROM stops
      WHERE stop_lat BETWEEN ? AND ?
        AND stop_lon BETWEEN ? AND ?
      ORDER BY CASE
        WHEN stop_name_norm IN ('mgbs', 'mgbs bs', 'jbs', 'jubilee bus', 'jubilee', 'isbt', 'cmbt', 'koyambedu', 'majestic', 'kempegowda', 'pnbs', 'cbs', 'central bus') OR stop_name LIKE '%Bus Station%' OR stop_name LIKE '%Bus Stand%' OR stop_name LIKE '%ISBT%' THEN 0
        WHEN feed_id IN ('apsrtc', 'tgsrtc') AND (stop_name_norm LIKE '%mgbs%' OR stop_name_norm LIKE '%jbs%' OR stop_name_norm LIKE '%isbt%' OR stop_name_norm LIKE '%bus%') THEN 1
        WHEN feed_id IN ('apsrtc', 'tgsrtc') THEN 2
        ELSE 3
      END
      LIMIT 400
    `).all(
      expectedCoords.lat - latDelta,
      expectedCoords.lat + latDelta,
      expectedCoords.lon - lonDelta,
      expectedCoords.lon + lonDelta
    )
    const rankedNear = nearRows
      .map((r) => {
        const distKm = haversineKm(expectedCoords.lat, expectedCoords.lon, r.stop_lat, r.stop_lon)
        const isIntercityFeed = (r.feed_id === 'apsrtc' || r.feed_id === 'tgsrtc') ? 1 : 0
        const combinedName = `${r.stop_name || ''} ${r.stop_name_norm || ''}`
        const isTerminal = /\b(mgbs|jbs|jubilee|isbt|cmbt|koyambedu|majestic|kempegowda|pnbs|cbs)\b/i.test(combinedName) ? 2 : (/\b(bus station|bus stand|bus depot|bus|central|terminus)\b/i.test(combinedName) ? 1 : 0)
        return { code: r.master_code, distKm, priority: isTerminal * 2 + isIntercityFeed }
      })
      .filter((x) => x.distKm <= 15)
      .sort((a, b) => (b.priority - a.priority) || (a.distKm - b.distKm))
    for (const item of rankedNear.slice(0, mode === 'bus' ? 25 : 30)) {
      spatialTerminalCodes.push(item.code)
    }
  }

  const rawNorm = String(queryText || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+[A-Z]{2,5}\s*$/, '')
    .toLowerCase()
    .replace(/\b(junction|jn|central|terminus|terminal|cantt|bus stand|isbt|station|railway)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (rawNorm) {
    const feedSql = feedFilter
      ? 'AND feed_id = ?'
      : (mode === 'rail' ? `AND feed_id IN (${railFeedPh})` : (mode === 'bus' ? `AND feed_id NOT IN (${railFeedPh})` : ''))
    const feedArgs = feedFilter ? [feedFilter] : ((mode === 'rail' || mode === 'bus') ? RAIL_FEED_IDS : [])
    const rows = db.prepare(`
      SELECT DISTINCT master_code, feed_id, stop_lat, stop_lon, stop_name_norm
      FROM stops
      WHERE (stop_name_norm = ? OR stop_name_norm LIKE ?) ${feedSql}
      ORDER BY CASE
        WHEN stop_name_norm = ? THEN 0
        WHEN stop_name_norm LIKE '%bus%' OR stop_name_norm LIKE '%bs%' OR stop_name_norm LIKE '%isbt%' OR stop_name_norm LIKE '%mgbs%' OR stop_name_norm LIKE '%jbs%' THEN 1
        ELSE 2
      END
      LIMIT 120
    `).all(rawNorm, `%${rawNorm}%`, ...feedArgs, rawNorm)
    for (const r of rows) {
      // Prevent inner-city streets/buildings named after distant cities (e.g., "Jaipur House" in Delhi when target is Jaipur)
      if (expectedCoords && Number.isFinite(r.stop_lat) && Number.isFinite(r.stop_lon)) {
        const distKm = haversineKm(expectedCoords.lat, expectedCoords.lon, r.stop_lat, r.stop_lon)
        if (distKm > maxCityRadiusKm) continue
      }
      textMatchCodes.push(r.master_code)
    }
  }

  // Merge exact terminal/spatial hubs ahead of generic substring matches so MGBS/JBS/bus stations are never bumped
  for (const c of spatialTerminalCodes) codes.add(c)
  for (const c of textMatchCodes) codes.add(c)

  return [...codes].slice(0, mode === 'bus' ? 35 : 45)
}

const DIRECT_GTFS_CACHE = new Map()

export function findDirectGtfsTrips({ from, to, date = '', feedIds = null, mode = null, limit = 40, allowExpiredPattern = false, dbPath = DEFAULT_DB_PATH } = {}) {
  const cacheKey = `${from}|${to}|${date}|${Array.isArray(feedIds) ? feedIds.join(',') : ''}|${mode || ''}|${limit}|${allowExpiredPattern ? 1 : 0}|${dbPath}`
  if (DIRECT_GTFS_CACHE.has(cacheKey)) {
    return DIRECT_GTFS_CACHE.get(cacheKey)
  }
  const db = openGtfsDb(dbPath)
  if (!db) {
    return { ok: false, available: false, reason: 'Local GTFS SQLite database not found (run npm run gtfs:fetch && npm run gtfs:ingest).', results: [] }
  }

  const fromCodes = resolveStopCodesInDb(db, from, { mode })
  const toCodes = resolveStopCodesInDb(db, to, { mode })
  if (!fromCodes.length || !toCodes.length) {
    return {
      ok: true,
      available: true,
      fromCodes,
      toCodes,
      results: [],
      message: `No GTFS stops matched "${!fromCodes.length ? from : to}".`
    }
  }

  const fPh = fromCodes.map(() => '?').join(',')
  const tPh = toCodes.map(() => '?').join(',')
  const params = [...fromCodes, ...toCodes]
  let extraWhere = ''
  if (Array.isArray(feedIds) && feedIds.length) {
    extraWhere += ` AND s1.feed_id IN (${feedIds.map(() => '?').join(',')})`
    params.push(...feedIds)
  }
  if (mode === 'rail') {
    extraWhere += ` AND s1.feed_id IN ('indian-railways', 'delhi-suburban', 'mumbai-suburban', 'chennai-suburban', 'kolkata-suburban', 'delhi-rrts')`
  } else if (mode === 'bus') {
    extraWhere += ` AND r.route_type IN (3, 700, 702, 704, 800)`
  } else if (mode === 'metro') {
    extraWhere += ` AND r.route_type IN (1, 2)`
  }

  const sql = `
    SELECT
      s1.feed_id,
      s1.trip_id,
      s1.master_code AS from_code,
      s2.master_code AS to_code,
      st1.stop_name AS from_name,
      st2.stop_name AS to_name,
      st1.stop_lat AS from_lat,
      st1.stop_lon AS from_lon,
      st2.stop_lat AS to_lat,
      st2.stop_lon AS to_lon,
      s1.stop_sequence AS from_seq,
      s2.stop_sequence AS to_seq,
      COALESCE(s1.departure_sec, s1.arrival_sec) AS dep_sec,
      COALESCE(s2.arrival_sec, s2.departure_sec) AS arr_sec,
      s1.day_offset AS dep_day_offset,
      s2.day_offset AS arr_day_offset,
      t.service_id,
      t.trip_headsign,
      t.trip_short_name,
      r.route_short_name,
      r.route_long_name,
      r.route_type,
      c.monday AS cal_mon,
      c.tuesday AS cal_tue,
      c.wednesday AS cal_wed,
      c.thursday AS cal_thu,
      c.friday AS cal_fri,
      c.saturday AS cal_sat,
      c.sunday AS cal_sun,
      c.end_date AS cal_end_date,
      f.name AS feed_name,
      f.licence_status,
      f.ingested_at,
      f.service_end
    FROM stop_times s1
    JOIN stop_times s2 ON s1.feed_id = s2.feed_id AND s1.trip_id = s2.trip_id
    JOIN trips t ON t.feed_id = s1.feed_id AND t.trip_id = s1.trip_id
    JOIN routes r ON r.feed_id = t.feed_id AND r.route_id = t.route_id
    LEFT JOIN calendar c ON c.feed_id = t.feed_id AND c.service_id = t.service_id
    JOIN gtfs_feeds f ON f.feed_id = s1.feed_id
    JOIN stops st1 ON st1.feed_id = s1.feed_id AND st1.stop_id = s1.stop_id
    JOIN stops st2 ON st2.feed_id = s2.feed_id AND st2.stop_id = s2.stop_id
    WHERE s1.master_code IN (${fPh})
      AND s2.master_code IN (${tPh})
      AND s1.stop_sequence < s2.stop_sequence
      ${extraWhere}
    ORDER BY (s1.departure_sec % 86400) ASC
    LIMIT ?
  `
  params.push(Math.max(limit * 8, 1200))

  const rows = db.prepare(sql).all(...params)
  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const seenTrips = new Set()
  const results = []

  const addIsoDays = (baseIso, deltaDays) => {
    const m = String(baseIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!m) return null
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (Number(deltaDays) || 0)))
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
  }

  const formatCalDays = (row) => {
    const bits = {
      Mon: Number(row.cal_mon || 0) === 1,
      Tue: Number(row.cal_tue || 0) === 1,
      Wed: Number(row.cal_wed || 0) === 1,
      Thu: Number(row.cal_thu || 0) === 1,
      Fri: Number(row.cal_fri || 0) === 1,
      Sat: Number(row.cal_sat || 0) === 1,
      Sun: Number(row.cal_sun || 0) === 1
    }
    const ordered = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const runDays = Object.fromEntries(ordered.map((d) => [d, bits[d]]))
    const active = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].filter((d) => bits[d])
    const runsOn = active.length === 7 ? 'Daily' : (active.length ? active.join(', ') : 'Check schedule')
    return { runDays, runsOn }
  }

  const originStmt = db.prepare(`
    SELECT st.master_code AS code, st.stop_name AS name
    FROM stop_times st_t
    JOIN stops st ON st.feed_id = st_t.feed_id AND st.stop_id = st_t.stop_id
    WHERE st_t.feed_id = ? AND st_t.trip_id = ?
    ORDER BY st_t.stop_sequence ASC
    LIMIT 1
  `)
  const destStmt = db.prepare(`
    SELECT st.master_code AS code, st.stop_name AS name
    FROM stop_times st_t
    JOIN stops st ON st.feed_id = st_t.feed_id AND st.stop_id = st_t.stop_id
    WHERE st_t.feed_id = ? AND st_t.trip_id = ?
    ORDER BY st_t.stop_sequence DESC
    LIMIT 1
  `)
  const stopsBetweenStmt = db.prepare(`
    SELECT st_t.stop_sequence AS seq, st_t.master_code AS code, st.stop_name AS name,
           st_t.arrival_sec AS arr_sec, st_t.departure_sec AS dep_sec, st_t.day_offset AS day_offset
    FROM stop_times st_t
    JOIN stops st ON st.feed_id = st_t.feed_id AND st.stop_id = st_t.stop_id
    WHERE st_t.feed_id = ? AND st_t.trip_id = ?
      AND st_t.stop_sequence BETWEEN ? AND ?
    ORDER BY st_t.stop_sequence ASC
  `)

  for (const row of rows) {
    const tripKey = `${row.feed_id}:${row.trip_id}`
    if (seenTrips.has(tripKey)) continue

    // Account for overnight trip origin day when boarding after midnight (use departure_sec day, not halt-shifted day_offset)
    const depFmt = formatGtfsSeconds(row.dep_sec)
    const arrFmt = formatGtfsSeconds(row.arr_sec)
    const depDayOffset = Number.isFinite(depFmt?.dayOffset) ? depFmt.dayOffset : (Number(row.dep_day_offset) || 0)
    const originYmd = addDaysYmd(isoDate, -depDayOffset)
    const svc = date ? evaluateServiceActiveOnYmd(db, row.feed_id, row.service_id, originYmd) : { active: true, patternMatch: true, calendarExpired: false, calEndDate: row.cal_end_date || null }
    const isPatternOnlyMatch = Boolean(allowExpiredPattern && mode === 'rail' && !svc.active && svc.calendarExpired && svc.patternMatch)
    if (date && !svc.active && !isPatternOnlyMatch) continue

    let durMin = (row.dep_sec !== null && row.arr_sec !== null) ? Math.round((row.arr_sec - row.dep_sec) / 60) : null
    if (durMin !== null && durMin < 0) durMin += 1440

    // DQ-SPD-01: Runtime physics filter (drops zero-duration segments and impossible speed outliers: rail >180 km/h, bus >120 km/h)
    if (durMin === null || durMin <= 0) continue
    const isRailEdge = mode === 'rail' || row.feed_id === 'indian-railways' || String(row.feed_id || '').includes('rail') || String(row.feed_id || '').includes('suburban') || Number(row.route_type) === 2
    if (Number.isFinite(row.from_lat) && Number.isFinite(row.from_lon) && Number.isFinite(row.to_lat) && Number.isFinite(row.to_lon) && durMin >= 3) {
      const segKm = haversineKm(row.from_lat, row.from_lon, row.to_lat, row.to_lon)
      const maxKmh = isRailEdge ? 180 : 120
      if (segKm >= 15 && (segKm / (durMin / 60)) > maxKmh) continue
    }

    seenTrips.add(tripKey)
    const arrDayOffset = Number.isFinite(arrFmt?.dayOffset)
      ? arrFmt.dayOffset
      : (Number.isFinite(Number(row.arr_day_offset)) ? Number(row.arr_day_offset) : 0)
    // Relative to the USER'S boarding station/date (Rule T1 & T3)
    const arrRelativeDayOffset = Math.max(0, arrDayOffset - depDayOffset)
    const depDate = isoDate
    const arrDate = addIsoDays(isoDate, arrRelativeDayOffset)

    const trainOrRouteNo = row.trip_short_name || row.route_short_name || row.trip_id
    const trainOrRouteName = row.route_long_name || row.trip_headsign || trainOrRouteNo
    const { runDays, runsOn } = formatCalDays(row)

    let trainOrigin = null
    let trainDestination = null
    let stopsBetween = []
    if (mode === 'rail') {
      const orig = originStmt.get(row.feed_id, row.trip_id)
      const dest = destStmt.get(row.feed_id, row.trip_id)
      if (orig) trainOrigin = { code: orig.code, name: orig.name }
      if (dest) trainDestination = { code: dest.code, name: dest.name }
      const rawStops = stopsBetweenStmt.all(row.feed_id, row.trip_id, row.from_seq, row.to_seq)
      stopsBetween = rawStops.map((s) => {
        const sArr = formatGtfsSeconds(s.arr_sec ?? s.dep_sec)
        const sDep = formatGtfsSeconds(s.dep_sec ?? s.arr_sec)
        const relDay = Math.max(0, (Number(s.day_offset) || sDep.dayOffset) - depDayOffset)
        return {
          code: s.code,
          name: s.name,
          arr: sArr.hhmm,
          dep: sDep.hhmm,
          dayOffset: relDay,
          date: addIsoDays(isoDate, relDay)
        }
      })
    }

    results.push({
      feedId: row.feed_id,
      feedName: row.feed_name,
      tripId: row.trip_id,
      trainNumber: String(trainOrRouteNo),
      trainName: String(trainOrRouteName),
      routeType: row.route_type,
      trainOrigin,
      trainDestination,
      stopsBetween,
      fromStationCode: row.from_code,
      toStationCode: row.to_code,
      fromName: row.from_name,
      toName: row.to_name,
      fromCoords: (Number.isFinite(row.from_lat) && Number.isFinite(row.from_lon))
        ? { lat: row.from_lat, lng: row.from_lon }
        : null,
      toCoords: (Number.isFinite(row.to_lat) && Number.isFinite(row.to_lon))
        ? { lat: row.to_lat, lng: row.to_lon }
        : null,
      fromSeq: row.from_seq,
      toSeq: row.to_seq,
      departureTime: depFmt.hhmm,
      arrivalTime: arrFmt.hhmm,
      depDate,
      arrDate,
      boardingDayOffset: 0,
      originDayOffset: depDayOffset,
      arrRelativeDayOffset,
      departureDisplay: depFmt.hhmm,
      arrivalDisplay: arrRelativeDayOffset > 0 ? `${arrFmt.hhmm} (+${arrRelativeDayOffset}d)` : arrFmt.hhmm,
      durationMinutes: durMin,
      duration: durMin ? `${Math.floor(durMin / 60)}h ${durMin % 60}m` : 'Schedule',
      runDays,
      runsOn,
      calendarEndDate: row.cal_end_date || null,
      calendarExpired: isPatternOnlyMatch,
      patternOnly: isPatternOnlyMatch,
      source: 'GTFS_STATIC',
      sourceBadge: isPatternOnlyMatch ? 'PATTERN_ONLY' : 'SCHEDULED',
      requiresLiveConfirmation: true,
      licenceStatus: row.licence_status,
      availabilitySummary: [],
      availabilityNote: 'Timetable schedule from India_GTFS; confirm live seat availability on IRCTC/RailCore before travel.',
      provenance: {
        source: 'GTFS_STATIC',
        provider: `India_GTFS (${row.feed_id})`,
        providerId: row.feed_id,
        keyLabel: 'local_gtfs_sqlite',
        fetched_at: row.ingested_at,
        dataAgeMs: row.ingested_at ? Math.max(0, Date.now() - Date.parse(row.ingested_at)) : null,
        confidence: 0.85,
        licenceStatus: row.licence_status
      }
    })
    if (results.length >= limit) break
  }

  const payload = {
    ok: true,
    available: true,
    fromCodes,
    toCodes,
    date: isoDate,
    count: results.length,
    results
  }
  if (DIRECT_GTFS_CACHE.size > 400) DIRECT_GTFS_CACHE.clear()
  DIRECT_GTFS_CACHE.set(cacheKey, payload)
  return payload
}

export function findAlternateGtfsDates({ from, to, date = '', mode = 'rail', maxDaysAhead = 7, dbPath = DEFAULT_DB_PATH } = {}) {
  const isoStart = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const m = isoStart.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return []
  const suggestions = []
  for (let offset = 1; offset <= maxDaysAhead; offset++) {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + offset))
    const candidateIso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
    const found = findDirectGtfsTrips({ from, to, date: candidateIso, mode, limit: 5, dbPath })
    if (found?.ok && found.results.length > 0) {
      suggestions.push({
        date: candidateIso,
        count: found.results.length,
        sampleTrain: `${found.results[0].trainNumber} ${found.results[0].trainName}`
      })
      if (suggestions.length >= 3) break
    }
  }
  return suggestions
}

export function findGtfsStopsNear({ lat, lon, radiusKm = 5, limit = 15, dbPath = DEFAULT_DB_PATH } = {}) {
  const db = openGtfsDb(dbPath)
  if (!db || !Number.isFinite(lat) || !Number.isFinite(lon)) return []
  const latDelta = radiusKm / 111
  const lonDelta = radiusKm / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)))
  const candidates = db.prepare(`
    SELECT feed_id, stop_id, stop_name, master_code, stop_lat, stop_lon
    FROM stops
    WHERE stop_lat BETWEEN ? AND ?
      AND stop_lon BETWEEN ? AND ?
    LIMIT 300
  `).all(lat - latDelta, lat + latDelta, lon - lonDelta, lon + lonDelta)

  const toRad = (d) => (d * Math.PI) / 180
  return candidates
    .map((s) => {
      const dLat = toRad(s.stop_lat - lat)
      const dLon = toRad(s.stop_lon - lon)
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(s.stop_lat)) * Math.sin(dLon / 2) ** 2
      const distKm = 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
      return { ...s, distanceKm: Number(distKm.toFixed(2)) }
    })
    .filter((s) => s.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit)
}

const GTFS_RENAME_ALIASES = {
  HBJ: 'RKMP',
  ALD: 'PRYJ',
  MGS: 'DDU',
  CSTM: 'CSMT',
  BCT: 'MMCT'
}

const GTFS_WEEKDAY_COLS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const routeByTrainCache = new WeakMap()

function normalizeTrainNoForGtfs(raw) {
  const m = String(raw || '').trim().match(/\b(\d{4,5})\b/)
  return m ? m[1] : String(raw || '').trim()
}

function addIsoDaysSimple(isoDate, deltaDays) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function formatGtfsSecToHhmm(sec) {
  if (!Number.isFinite(sec)) return null
  const totalMin = Math.floor(Number(sec) / 60)
  const mod = ((totalMin % 1440) + 1440) % 1440
  return {
    hhmm: `${String(Math.floor(mod / 60)).padStart(2, '0')}:${String(mod % 60).padStart(2, '0')}`,
    dayOffset: Math.floor(totalMin / 1440),
    totalMin
  }
}

function getRailRouteIndex(db) {
  let idx = routeByTrainCache.get(db)
  if (idx) return idx
  idx = new Map()
  const rows = db.prepare(`
    SELECT feed_id, route_id, route_short_name, route_long_name
    FROM routes
    WHERE feed_id = 'indian-railways' AND route_short_name IS NOT NULL AND route_short_name != ''
  `).all()
  for (const r of rows) {
    const key = String(r.route_short_name).trim()
    if (!idx.has(key)) idx.set(key, [])
    idx.get(key).push(r)
  }
  routeByTrainCache.set(db, idx)
  return idx
}

const verifyStmtByDb = new WeakMap()
const trainVerifyBundleByDb = new WeakMap()

function getVerifyStmts(db) {
  let stmts = verifyStmtByDb.get(db)
  if (stmts) return stmts
  stmts = {
    trips: db.prepare(`
      SELECT t.feed_id, t.trip_id, t.service_id,
             c.monday, c.tuesday, c.wednesday, c.thursday, c.friday, c.saturday, c.sunday,
             c.start_date, c.end_date
      FROM trips t
      LEFT JOIN calendar c ON c.feed_id = t.feed_id AND c.service_id = t.service_id
      WHERE t.feed_id = ? AND t.route_id = ?
    `),
    stopsAll: db.prepare(`
      SELECT stop_id, master_code, stop_sequence, arrival_sec, departure_sec, day_offset,
             COALESCE(pickup_type, 0) AS pickup_type, COALESCE(drop_off_type, 0) AS drop_off_type
      FROM stop_times
      WHERE feed_id = ? AND trip_id = ?
      ORDER BY stop_sequence ASC
    `),
    calExAll: db.prepare(`
      SELECT date, exception_type
      FROM calendar_dates
      WHERE feed_id = ? AND service_id = ?
    `)
  }
  verifyStmtByDb.set(db, stmts)
  return stmts
}

function getTrainVerifyBundle(db, trainNo, matchingRoutes) {
  let cache = trainVerifyBundleByDb.get(db)
  if (!cache) {
    cache = new Map()
    trainVerifyBundleByDb.set(db, cache)
  }
  if (cache.has(trainNo)) return cache.get(trainNo)

  const { trips: tripsStmt, stopsAll: stopsStmt, calExAll: calExStmt } = getVerifyStmts(db)
  const tripBundles = []
  for (const rt of matchingRoutes) {
    const trips = tripsStmt.all(rt.feed_id, rt.route_id)
    for (const tr of trips) {
      const stopRows = stopsStmt.all(tr.feed_id, tr.trip_id)
      const byCode = new Map()
      for (const s of stopRows) {
        if (s.master_code && !byCode.has(s.master_code)) byCode.set(s.master_code, s)
        if (s.stop_id && !byCode.has(s.stop_id)) byCode.set(s.stop_id, s)
      }
      const exMap = tr.service_id
        ? new Map(calExStmt.all(tr.feed_id, tr.service_id).map((e) => [e.date, e.exception_type]))
        : null
      tripBundles.push({ rt, tr, byCode, exMap })
    }
  }
  cache.set(trainNo, tripBundles)
  return tripBundles
}

/**
 * Authoritative O(1)-indexed in-memory verification of a rail leg against local India_GTFS 2026 SQLite.
 * Checks BOTH commercial stop presence/order (`fromCode` before `toCode`) AND running-day calendar
 * (adjusting for boarding `originDayOffset` when a train originates on an earlier calendar day).
 */
export function verifyGtfsLeg({ trainNumber, fromCode, toCode, date = '', dbPath = DEFAULT_DB_PATH } = {}) {
  const trainNo = normalizeTrainNoForGtfs(trainNumber)
  const db = openGtfsDb(dbPath)
  if (!db || !trainNo) {
    return { knownInGtfs: false, commercialStopValid: null, runsOnDate: null }
  }

  const routeIdx = getRailRouteIndex(db)
  const matchingRoutes = routeIdx.get(trainNo) || []
  if (matchingRoutes.length === 0) {
    return { knownInGtfs: false, commercialStopValid: null, runsOnDate: null }
  }

  const fRaw = String(fromCode || '').toUpperCase().trim()
  const tRaw = String(toCode || '').toUpperCase().trim()
  const fromCands = [...new Set([fRaw, GTFS_RENAME_ALIASES[fRaw]].filter(Boolean))]
  const toCands = [...new Set([tRaw, GTFS_RENAME_ALIASES[tRaw]].filter(Boolean))]

  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))
    ? String(date)
    : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

  const tripBundles = getTrainVerifyBundle(db, trainNo, matchingRoutes)
  let bestValid = null
  let bestNonRunning = null

  for (const { rt, tr, byCode, exMap } of tripBundles) {
    let fromRow = null
    for (const c of fromCands) {
      const r = byCode.get(c)
      if (r && (!fromRow || r.stop_sequence < fromRow.stop_sequence)) fromRow = r
    }
    if (!fromRow) continue

    let toRow = null
    for (const c of toCands) {
      const r = byCode.get(c)
      if (r && r.stop_sequence > fromRow.stop_sequence && (!toRow || r.stop_sequence < toRow.stop_sequence)) toRow = r
    }
    if (!toRow) continue

    const depFmt = formatGtfsSecToHhmm(fromRow.departure_sec ?? fromRow.arrival_sec)
    const arrFmt = formatGtfsSecToHhmm(toRow.arrival_sec ?? toRow.departure_sec)
    if (!depFmt || !arrFmt) continue

    // Derive day offsets directly from monotonic GTFS boarding departure_sec & alighting arrival_sec (prevents 23:55 arr / 00:05 dep halt-midnight +1d skew)
    const originDayOffset = Number.isFinite(depFmt.dayOffset) ? depFmt.dayOffset : (Number(fromRow.day_offset) || 0)
    const arrOriginDay = Number.isFinite(arrFmt.dayOffset) ? arrFmt.dayOffset : (Number(toRow.day_offset) || 0)
    const relDayOffset = Math.max(0, arrOriginDay - originDayOffset)
    const durMin = Math.max(1, arrFmt.totalMin - depFmt.totalMin)

    const originIso = addIsoDaysSimple(isoDate, -originDayOffset)
    const originCompact = originIso ? originIso.replace(/-/g, '') : ''
    const originDt = originIso ? new Date(`${originIso}T00:00:00Z`) : null
    const dowCol = originDt ? GTFS_WEEKDAY_COLS[originDt.getUTCDay()] : null

    let runsOnWeekday = true
    let inWindow = true
    let runsInWindow = true

    if (tr.service_id && tr.start_date) {
      runsOnWeekday = dowCol ? tr[dowCol] === 1 : true
      inWindow = Boolean(originCompact >= tr.start_date && (!tr.end_date || originCompact <= tr.end_date))
      runsInWindow = inWindow && runsOnWeekday

      const exType = (originCompact && exMap) ? exMap.get(originCompact) : null
      if (exType === 1) {
        runsInWindow = true
        runsOnWeekday = true
      } else if (exType === 2) {
        runsInWindow = false
        runsOnWeekday = false
      }
    }

    const candidate = {
      knownInGtfs: true,
      commercialStopValid: true,
      inWindow,
      gtfsWindowExpired: !inWindow && Boolean(tr.end_date && originCompact > tr.end_date),
      runsOnWeekday,
      runsOnDate: inWindow ? runsInWindow : runsOnWeekday,
      trainNumber: trainNo,
      trainName: rt.route_long_name || null,
      fromCode: fromRow.master_code || fromRow.stop_id,
      toCode: toRow.master_code || toRow.stop_id,
      depTime: depFmt.hhmm,
      arrTime: arrFmt.hhmm,
      durMin,
      depDate: isoDate,
      arrDate: addIsoDaysSimple(isoDate, relDayOffset),
      dayOffset: relDayOffset,
      originDayOffset,
      calendarEndDate: tr.end_date || null
    }

    if (candidate.runsOnDate && candidate.inWindow) {
      bestValid = candidate
      break
    }
    if (candidate.runsOnDate && !bestValid) {
      bestValid = candidate
    } else if (!bestNonRunning) {
      bestNonRunning = candidate
    }
  }

  return bestValid || bestNonRunning || {
    knownInGtfs: true,
    commercialStopValid: false,
    inWindow: true,
    gtfsWindowExpired: false,
    runsOnWeekday: false,
    runsOnDate: false,
    trainNumber: trainNo
  }
}

/**
 * Discovers all active Indian Railways feeder stations within `maxRadiusKm` (default 150 km)
 * of a target destination station using pure great-circle geometry on `gtfs.db` (zero hardcoding).
 */
const stopTripCountCache = new WeakMap()

function getRailStopTripCounts(db) {
  let cached = stopTripCountCache.get(db)
  if (cached) return cached
  const map = new Map()
  try {
    const rows = db.prepare(`
      SELECT stop_id, COUNT(*) AS cnt
      FROM stop_times
      WHERE feed_id = 'indian-railways'
      GROUP BY stop_id
    `).all()
    for (const r of rows) {
      map.set(String(r.stop_id || '').toUpperCase().trim(), Number(r.cnt) || 0)
    }
  } catch { /* ignore if table absent */ }
  stopTripCountCache.set(db, map)
  return map
}

export function findDestinationFeederStations({
  destCode,
  maxRadiusKm = 150,
  limit = 15,
  dbPath = DEFAULT_DB_PATH
} = {}) {
  const db = openGtfsDb(dbPath)
  const rawDest = String(destCode || '').toUpperCase().trim()
  const canonDest = GTFS_RENAME_ALIASES[rawDest] || rawDest
  if (!db || !canonDest) return []

  const destRow = db.prepare(`
    SELECT stop_id, master_code, stop_name, stop_lat, stop_lon
    FROM stops
    WHERE feed_id = 'indian-railways' AND (master_code = ? OR stop_id = ?)
    LIMIT 1
  `).get(canonDest, rawDest)
  if (!destRow || !Number.isFinite(destRow.stop_lat) || !Number.isFinite(destRow.stop_lon)) return []

  const radius = Math.max(15, Math.min(250, Number(maxRadiusKm) || 150))
  const latDelta = radius / 111
  const lonDelta = radius / (111 * Math.max(0.2, Math.cos((destRow.stop_lat * Math.PI) / 180)))

  const rows = db.prepare(`
    SELECT stop_id, master_code, stop_name, stop_lat, stop_lon
    FROM stops
    WHERE feed_id = 'indian-railways'
      AND stop_lat BETWEEN ? AND ?
      AND stop_lon BETWEEN ? AND ?
  `).all(destRow.stop_lat - latDelta, destRow.stop_lat + latDelta, destRow.stop_lon - lonDelta, destRow.stop_lon + lonDelta)

  const tripCounts = getRailStopTripCounts(db)
  const seenCodes = new Set()
  const feeders = []
  for (const r of rows) {
    const code = String(r.master_code || r.stop_id || '').toUpperCase().trim()
    if (!code || code === canonDest || code === rawDest || seenCodes.has(code)) continue
    seenCodes.add(code)
    const distKm = haversineKm(
      destRow.stop_lat,
      destRow.stop_lon,
      r.stop_lat,
      r.stop_lon
    )
    if (!Number.isFinite(distKm) || distKm < 5 || distKm > radius) continue
    const tripCount = tripCounts.get(String(r.stop_id || code).toUpperCase().trim()) || tripCounts.get(code) || 0
    feeders.push({
      code,
      name: r.stop_name,
      lat: r.stop_lat,
      lng: r.stop_lon,
      distanceKm: Math.round(distKm * 10) / 10,
      tripCount
    })
  }

  return feeders
    .sort((a, b) =>
      ((b.tripCount || 0) - b.distanceKm * 0.4) - ((a.tripCount || 0) - a.distanceKm * 0.4) ||
      a.distanceKm - b.distanceKm
    )
    .slice(0, limit)
}

/**
 * Discovers real 0-transfer 1-PNR quota extensions along a train's actual 2026 GTFS stop list
 * (`1-2 stops before origin` or `1-2 stops after destination`) so travelers can bypass PQWL/RLWL
 * without switching trains.
 */
export function findSameTrainQuotaExtensions({
  trainNumber,
  fromCode,
  toCode,
  date = '',
  nowMs = Date.now(),
  dbPath = DEFAULT_DB_PATH
} = {}) {
  const trainNo = normalizeTrainNoForGtfs(trainNumber)
  const db = openGtfsDb(dbPath)
  if (!db || !trainNo) return []

  const routeIdx = getRailRouteIndex(db)
  const matchingRoutes = routeIdx.get(trainNo) || []
  if (!matchingRoutes.length) return []

  const fUp = GTFS_RENAME_ALIASES[String(fromCode || '').toUpperCase().trim()] || String(fromCode || '').toUpperCase().trim()
  const tUp = GTFS_RENAME_ALIASES[String(toCode || '').toUpperCase().trim()] || String(toCode || '').toUpperCase().trim()
  if (!fUp || !tUp || fUp === tUp) return []

  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))
    ? String(date)
    : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

  const tripBundles = getTrainVerifyBundle(db, trainNo, matchingRoutes)
  const { stopsAll } = getVerifyStmts(db)
  const stopNameStmt = db.prepare(`SELECT stop_name FROM stops WHERE feed_id='indian-railways' AND (master_code=? OR stop_id=?) LIMIT 1`)

  const extensions = []
  for (const { rt, tr, byCode } of tripBundles) {
    const fRow = byCode.get(fUp)
    const tRow = byCode.get(tUp)
    if (!fRow || !tRow || fRow.stop_sequence >= tRow.stop_sequence) continue
    if (Number(fRow.pickup_type) === 1 || Number(tRow.drop_off_type) === 1) continue

    const baseOff = Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : Math.floor((fRow.departure_sec ?? fRow.arrival_sec ?? 0) / 86400)
    const originYmd = addIsoDaysSimple(isoDate, -baseOff)?.replace(/-/g, '') || ''
    const svc = originYmd ? evaluateServiceActiveOnYmd(db, tr.feed_id, tr.service_id, originYmd) : { active: true, patternMatch: true, calendarExpired: false }
    if (!svc.patternMatch) continue

    const allStops = stopsAll.all(tr.feed_id, tr.trip_id)
    const fIdx = allStops.findIndex((s) => s.stop_sequence === fRow.stop_sequence)
    const tIdx = allStops.findIndex((s) => s.stop_sequence === tRow.stop_sequence)
    if (fIdx < 0 || tIdx <= fIdx) continue

    // Downstream extensions (book up to stop +1/+2 after To, alight at To -> 0 transfer risk)
    for (let k = tIdx + 1; k <= Math.min(allStops.length - 1, tIdx + 2); k++) {
      const extTo = allStops[k]
      if (Number(extTo.drop_off_type) === 1) continue
      const extToCode = String(extTo.master_code || extTo.stop_id || '').toUpperCase()
      const depFmt = formatGtfsSecToHhmm(fRow.departure_sec ?? fRow.arrival_sec)
      const arrFmt = formatGtfsSecToHhmm(extTo.arrival_sec ?? extTo.departure_sec)
      if (!depFmt || !arrFmt || !extToCode) continue
      const fOff = Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : depFmt.dayOffset
      const tOff = Number.isFinite(extTo.day_offset) ? Number(extTo.day_offset) : arrFmt.dayOffset
      const dayOff = Math.max(0, tOff - fOff)
      const nm = stopNameStmt.get(extToCode, extToCode)?.stop_name || extToCode
      extensions.push({
        trainNumber: trainNo,
        trainName: rt.route_long_name || `Train ${trainNo}`,
        transferCount: 0,
        mode: 'train',
        type: 'quota-hopper',
        cascadeTier: 'quota-hopper',
        strategy: 'DOWNSTREAM_EXTEND',
        patternOnly: Boolean(svc.calendarExpired),
        calendarExpired: Boolean(svc.calendarExpired),
        fromCode: fUp,
        toCode: tUp,
        extensionFromCode: fUp,
        extensionToCode: extToCode,
        extensionToName: nm,
        depart: depFmt.hhmm,
        arrive: arrFmt.hhmm,
        departureDate: isoDate,
        arrivalDate: addIsoDaysSimple(isoDate, dayOff),
        dayOffset: dayOff,
        durationMinutes: Math.max(1, arrFmt.totalMin - depFmt.totalMin),
        note: `Book ${fUp} -> ${nm} (${extToCode}) on train ${trainNo} and deboard at ${tUp} to access larger GN/distant quota without changing trains.`
      })
    }

    // Upstream extensions (book from stop -1/-2 before From, board at From with IRCTC boarding point change >=24h prior)
    for (let k = Math.max(0, fIdx - 2); k < fIdx; k++) {
      const extFrom = allStops[k]
      if (Number(extFrom.pickup_type) === 1) continue
      const extFromCode = String(extFrom.master_code || extFrom.stop_id || '').toUpperCase()
      const depFmt = formatGtfsSecToHhmm(extFrom.departure_sec ?? extFrom.arrival_sec)
      const arrFmt = formatGtfsSecToHhmm(tRow.arrival_sec ?? tRow.departure_sec)
      if (!depFmt || !arrFmt || !extFromCode) continue
      const fOff = Number.isFinite(extFrom.day_offset) ? Number(extFrom.day_offset) : depFmt.dayOffset
      const tOff = Number.isFinite(tRow.day_offset) ? Number(tRow.day_offset) : arrFmt.dayOffset
      const dayOff = Math.max(0, tOff - fOff)
      const shiftDays = (Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : 0) - fOff
      const bookDepDate = addIsoDaysSimple(isoDate, -Math.max(0, shiftDays))
      const bpEligible = isBoardingPointChangeEligible({
        travelDate: bookDepDate,
        departTime: depFmt.hhmm,
        nowMs
      })
      if (!bpEligible.eligible) continue
      const nm = stopNameStmt.get(extFromCode, extFromCode)?.stop_name || extFromCode
      extensions.push({
        trainNumber: trainNo,
        trainName: rt.route_long_name || `Train ${trainNo}`,
        transferCount: 0,
        mode: 'train',
        type: 'quota-hopper',
        cascadeTier: 'quota-hopper',
        strategy: 'UPSTREAM_BOARDING_SHIFT',
        boardingChangeEligible: true,
        hoursUntilDeparture: bpEligible.hoursUntilDeparture,
        fromCode: fUp,
        toCode: tUp,
        extensionFromCode: extFromCode,
        extensionFromName: nm,
        extensionToCode: tUp,
        depart: depFmt.hhmm,
        arrive: arrFmt.hhmm,
        departureDate: bookDepDate,
        arrivalDate: addIsoDaysSimple(bookDepDate, dayOff),
        dayOffset: dayOff,
        durationMinutes: Math.max(1, arrFmt.totalMin - depFmt.totalMin),
        note: `Book from upstream ${nm} (${extFromCode}) -> ${tUp} on train ${trainNo} and set boarding station to ${fUp} (IRCTC Boarding Change allowed up to 24h before departure).`
      })
    }
    break
  }

  return extensions
}

/**
 * Discovers Same-Train Intermediate Split cuts (`From -> C` + `C -> To` on the exact same train)
 * prioritized by high-traffic railway junctions (ConfirmTkt-style 0-train-change 2-PNR split).
 */
export function findSameTrainIntermediateSplits({
  trainNumber,
  fromCode,
  toCode,
  date = '',
  limit = 4,
  dbPath = DEFAULT_DB_PATH
} = {}) {
  const trainNo = normalizeTrainNoForGtfs(trainNumber)
  const db = openGtfsDb(dbPath)
  if (!db || !trainNo) return []

  const routeIdx = getRailRouteIndex(db)
  const matchingRoutes = routeIdx.get(trainNo) || []
  if (!matchingRoutes.length) return []

  const fUp = GTFS_RENAME_ALIASES[String(fromCode || '').toUpperCase().trim()] || String(fromCode || '').toUpperCase().trim()
  const tUp = GTFS_RENAME_ALIASES[String(toCode || '').toUpperCase().trim()] || String(toCode || '').toUpperCase().trim()
  if (!fUp || !tUp || fUp === tUp) return []

  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))
    ? String(date)
    : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

  const tripBundles = getTrainVerifyBundle(db, trainNo, matchingRoutes)
  const { stopsAll } = getVerifyStmts(db)
  const tripCounts = getRailStopTripCounts(db)
  const stopNameStmt = db.prepare(`SELECT stop_name FROM stops WHERE feed_id='indian-railways' AND (master_code=? OR stop_id=?) LIMIT 1`)

  const cuts = []
  for (const { rt, tr, byCode } of tripBundles) {
    const fRow = byCode.get(fUp)
    const tRow = byCode.get(tUp)
    if (!fRow || !tRow || fRow.stop_sequence >= tRow.stop_sequence) continue
    if (Number(fRow.pickup_type) === 1 || Number(tRow.drop_off_type) === 1) continue

    const baseOff = Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : Math.floor((fRow.departure_sec ?? fRow.arrival_sec ?? 0) / 86400)
    const originYmd = addIsoDaysSimple(isoDate, -baseOff)?.replace(/-/g, '') || ''
    const svc = originYmd ? evaluateServiceActiveOnYmd(db, tr.feed_id, tr.service_id, originYmd) : { active: true, patternMatch: true, calendarExpired: false }
    if (!svc.patternMatch) continue

    const allStops = stopsAll.all(tr.feed_id, tr.trip_id)
    const fIdx = allStops.findIndex((s) => s.stop_sequence === fRow.stop_sequence)
    const tIdx = allStops.findIndex((s) => s.stop_sequence === tRow.stop_sequence)
    if (fIdx < 0 || tIdx - fIdx < 2) continue

    const fDepFmt = formatGtfsSecToHhmm(fRow.departure_sec ?? fRow.arrival_sec)
    const tArrFmt = formatGtfsSecToHhmm(tRow.arrival_sec ?? tRow.departure_sec)
    if (!fDepFmt || !tArrFmt) continue

    const fOff = Number.isFinite(fRow.day_offset) ? Number(fRow.day_offset) : fDepFmt.dayOffset
    const tOff = Number.isFinite(tRow.day_offset) ? Number(tRow.day_offset) : tArrFmt.dayOffset
    const fName = stopNameStmt.get(fUp, fUp)?.stop_name || fUp
    const tName = stopNameStmt.get(tUp, tUp)?.stop_name || tUp

    const candidates = []
    for (let k = fIdx + 1; k < tIdx; k++) {
      const mid = allStops[k]
      if (Number(mid.pickup_type) === 1 || Number(mid.drop_off_type) === 1) continue
      const midCode = String(mid.master_code || mid.stop_id || '').toUpperCase().trim()
      if (!midCode || midCode === fUp || midCode === tUp) continue
      const mArrFmt = formatGtfsSecToHhmm(mid.arrival_sec ?? mid.departure_sec)
      const mDepFmt = formatGtfsSecToHhmm(mid.departure_sec ?? mid.arrival_sec)
      if (!mArrFmt || !mDepFmt) continue

      const midArrOff = Number.isFinite(mid.day_offset) ? Number(mid.day_offset) : mArrFmt.dayOffset
      const midDepOff = Number.isFinite(mid.day_offset) ? Number(mid.day_offset) : mDepFmt.dayOffset
      const cnt = tripCounts.get(String(mid.stop_id || midCode).toUpperCase().trim()) || tripCounts.get(midCode) || 0
      const spanFrac = (k - fIdx) / (tIdx - fIdx)
      const centralityBonus = 1 - Math.abs(spanFrac - 0.5)
      const score = cnt * 2 + centralityBonus * 25
      candidates.push({ mid, midCode, mArrFmt, mDepFmt, midArrOff, midDepOff, score })
    }

    candidates.sort((a, b) => b.score - a.score)
    for (const c of candidates.slice(0, limit)) {
      const midName = stopNameStmt.get(c.midCode, c.midCode)?.stop_name || c.midCode
      const leg1DayOff = Math.max(0, c.midArrOff - fOff)
      const leg2DepRelOff = Math.max(0, c.midDepOff - fOff)
      const leg2ArrRelOff = Math.max(0, tOff - fOff)
      const leg1ArrDate = addIsoDaysSimple(isoDate, leg1DayOff)
      const leg2DepDate = addIsoDaysSimple(isoDate, leg2DepRelOff)
      const leg2ArrDate = addIsoDaysSimple(isoDate, leg2ArrRelOff)
      const leg1Dur = Math.max(10, c.mArrFmt.totalMin - fDepFmt.totalMin)
      const leg2Dur = Math.max(10, tArrFmt.totalMin - c.mDepFmt.totalMin)
      const haltMin = Math.max(1, c.mDepFmt.totalMin - c.mArrFmt.totalMin)
      const totalDur = Math.max(20, tArrFmt.totalMin - fDepFmt.totalMin)

      cuts.push({
        id: `same_train_${trainNo}_${fUp}_${c.midCode}_${tUp}_${isoDate}`,
        type: 'same-train-split',
        cascadeTier: '2-quota-hopper',
        sameTrainNoChange: true,
        transferCount: 0,
        mode: 'train+train',
        combinationPair: 'train+train',
        trainNumber: trainNo,
        trainName: rt.route_long_name || `Train ${trainNo}`,
        hubCode: c.midCode,
        hubName: midName,
        hubCity: midName,
        originCode: fUp,
        destCode: tUp,
        slackMinutes: haltMin,
        totalDurationMin: totalDur,
        leg1: {
          mode: 'Train',
          trainNumber: trainNo,
          vehicleNumber: trainNo,
          trainName: rt.route_long_name || `Train ${trainNo}`,
          from: `${fName} (${fUp})`,
          to: `${midName} (${c.midCode})`,
          fromCode: fUp,
          toCode: c.midCode,
          depart: fDepFmt.hhmm,
          arrive: c.mArrFmt.hhmm,
          departureDate: isoDate,
          arrivalDate: leg1ArrDate,
          dayOffset: leg1DayOff,
          durationMin: leg1Dur,
          source: 'GTFS_STATIC',
          scheduleSource: 'GTFS_STATIC',
          provenance: 'TIMETABLE'
        },
        leg2: {
          mode: 'Train',
          trainNumber: trainNo,
          vehicleNumber: trainNo,
          trainName: rt.route_long_name || `Train ${trainNo}`,
          from: `${midName} (${c.midCode})`,
          to: `${tName} (${tUp})`,
          fromCode: c.midCode,
          toCode: tUp,
          depart: c.mDepFmt.hhmm,
          arrive: tArrFmt.hhmm,
          departureDate: leg2DepDate,
          arrivalDate: leg2ArrDate,
          dayOffset: Math.max(0, leg2ArrRelOff - leg2DepRelOff),
          durationMin: leg2Dur,
          source: 'GTFS_STATIC',
          scheduleSource: 'GTFS_STATIC',
          provenance: 'TIMETABLE'
        },
        note: `Same-Train Alternate via ${midName} (${c.midCode}): book ${fUp} -> ${c.midCode} & ${c.midCode} -> ${tUp} on train ${trainNo} (2 PNRs, 0 train change; verify berth continuity or shift seat at ${c.midCode}).`
      })
    }
    break
  }

  return cuts
}

export function getGtfsStatsSummary(dbPath = DEFAULT_DB_PATH) {
  const db = openGtfsDb(dbPath)
  if (!db) return { available: false, feeds: [], stationMaster: null }
  const feeds = db.prepare('SELECT feed_id, name, modes, licence, licence_status, status, service_start, service_end, stops_count, routes_count, trips_count, stop_times_count, ingested_at, dataset_version FROM gtfs_feeds ORDER BY feed_id').all()
  const masterMethods = db.prepare('SELECT match_method, COUNT(*) AS cnt FROM station_master GROUP BY match_method').all()
  return {
    available: true,
    datasetVersion: feeds[0]?.dataset_version || null,
    feeds: feeds.map((f) => ({ ...f, modes: JSON.parse(f.modes || '[]') })),
    stationMaster: Object.fromEntries(masterMethods.map((m) => [m.match_method, m.cnt]))
  }
}
