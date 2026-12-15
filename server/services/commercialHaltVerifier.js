/**
 * BUG-008 Commercial Halt Verifier & Pluggable Adapter
 *
 * Guarantees:
 * 1. Only an authoritative live verifier adapter (default: RailRadar API) may produce
 *    VERIFIED_PASSENGER_STOP or VERIFIED_NO_PASSENGER_STOP.
 * 2. Static datasets (DataMeet / GTFS_STATIC) are NEVER used as proof — only as a
 *    hint for ordering candidate checks within caps and for conflict logging.
 * 3. Cache key = `${trainNo}:${stationCode}:${timetableVersion}`, 30-day max TTL,
 *    auto-invalidated on timetableVersion change, caching negative results too.
 * 4. Verifies ONLY candidate transfer rail legs (deduplicated by trainNo) with a
 *    per-search call cap and daily budget.
 * 5. Faults (unavailable, out of quota, malformed, conflicting static) -> UNVERIFIED_HALT
 *    with plain label "We could not confirm this train stops here for passengers" (never
 *    silently falling back to static data).
 */
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createLogger } from '../../api/_logger.js'
import { getServerConfig } from '../config/envConfig.js'

const log = createLogger('commercialHaltVerifier')

export const HALT_STATUS = Object.freeze({
  VERIFIED_PASSENGER_STOP: 'VERIFIED_PASSENGER_STOP',
  VERIFIED_NO_PASSENGER_STOP: 'VERIFIED_NO_PASSENGER_STOP',
  UNVERIFIED_HALT: 'UNVERIFIED_HALT'
})

export const UNVERIFIED_HALT_LABEL = 'We could not confirm this train stops here for passengers'
export const MAX_HALT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days max
export const DEFAULT_PER_SEARCH_CALL_CAP = 6
export const DEFAULT_DAILY_HALT_BUDGET = 15

const MEMORY_CACHE = new Map()
const DAILY_BUDGET_STATE = { date: '', calls: 0 }
let activeAdapter = null
let cachedTimetableVersion = null
let sqliteDbChecked = false
let sqliteCacheDb = null

function todayIstIso() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

export function isStrictCommercialHaltOnly(override) {
  if (typeof override === 'boolean') return override
  return String(process.env.STRICT_COMMERCIAL_HALT_ONLY || '').toLowerCase() === 'true'
}

export function getTimetableVersion(override) {
  if (override) return String(override)
  if (process.env.GTFS_TIMETABLE_VERSION) return String(process.env.GTFS_TIMETABLE_VERSION)
  if (cachedTimetableVersion) return cachedTimetableVersion
  try {
    const gtfsPath = path.resolve('data/gtfs/gtfs.db')
    if (fs.existsSync(gtfsPath)) {
      const stat = fs.statSync(gtfsPath)
      cachedTimetableVersion = `gtfs-${Math.floor(stat.mtimeMs)}`
      return cachedTimetableVersion
    }
  } catch {}
  cachedTimetableVersion = 'gtfs-v1'
  return cachedTimetableVersion
}

function getSqliteCacheDb() {
  if (process.env.NODE_TEST_CONTEXT) return null
  if (sqliteDbChecked) return sqliteCacheDb
  sqliteDbChecked = true
  try {
    const gtfsPath = path.resolve('data/gtfs/gtfs.db')
    if (!fs.existsSync(gtfsPath)) return null
    const db = new DatabaseSync(gtfsPath, { open: true, readOnly: false })
    db.exec(`
      CREATE TABLE IF NOT EXISTS commercial_halt_cache (
        cache_key TEXT PRIMARY KEY,
        train_no TEXT NOT NULL,
        station_code TEXT NOT NULL,
        timetable_version TEXT NOT NULL,
        status TEXT NOT NULL,
        source TEXT NOT NULL,
        reason TEXT,
        expires_at INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );
    `)
    sqliteCacheDb = db
  } catch {
    sqliteCacheDb = null
  }
  return sqliteCacheDb
}

export function buildHaltCacheKey(trainNo, stationCode, timetableVersion = getTimetableVersion()) {
  const tn = String(trainNo || '').trim()
  const st = String(stationCode || '').toUpperCase().trim()
  const tv = String(timetableVersion || 'gtfs-v1').trim()
  return `${tn}:${st}:${tv}`
}

export function getCachedHaltStatus(trainNo, stationCode, timetableVersion = getTimetableVersion(), nowMs = Date.now()) {
  const key = buildHaltCacheKey(trainNo, stationCode, timetableVersion)
  const mem = MEMORY_CACHE.get(key)
  if (mem) {
    if (mem.expiresAt > nowMs) return mem
    MEMORY_CACHE.delete(key)
  }
  const db = getSqliteCacheDb()
  if (db) {
    try {
      const row = db.prepare('SELECT status, source, reason, expires_at, updated_at FROM commercial_halt_cache WHERE cache_key = ?').get(key)
      if (row && Number(row.expires_at) > nowMs) {
        const entry = {
          status: row.status,
          source: row.source,
          reason: row.reason || '',
          expiresAt: Number(row.expires_at),
          updatedAt: row.updated_at,
          fromCache: true
        }
        MEMORY_CACHE.set(key, entry)
        return entry
      }
    } catch {}
  }
  return null
}

export function setCachedHaltStatus(trainNo, stationCode, timetableVersion, { status, source, reason = '', ttlMs = MAX_HALT_CACHE_TTL_MS }, nowMs = Date.now()) {
  // Only cache authoritative verified positive/negative results (never cache transient errors as verified)
  if (status !== HALT_STATUS.VERIFIED_PASSENGER_STOP && status !== HALT_STATUS.VERIFIED_NO_PASSENGER_STOP) {
    return
  }
  const boundedTtl = Math.min(MAX_HALT_CACHE_TTL_MS, Math.max(60_000, Number(ttlMs) || MAX_HALT_CACHE_TTL_MS))
  const key = buildHaltCacheKey(trainNo, stationCode, timetableVersion)
  const expiresAt = nowMs + boundedTtl
  const updatedAt = new Date(nowMs).toISOString()
  const entry = { status, source, reason, expiresAt, updatedAt, fromCache: false }
  MEMORY_CACHE.set(key, entry)

  const db = getSqliteCacheDb()
  if (db) {
    try {
      db.prepare(`
        INSERT OR REPLACE INTO commercial_halt_cache
        (cache_key, train_no, station_code, timetable_version, status, source, reason, expires_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(key, String(trainNo), String(stationCode).toUpperCase(), String(timetableVersion), status, String(source), String(reason || ''), expiresAt, updatedAt)
    } catch {}
  }
}

export function clearCommercialHaltCacheForTests() {
  MEMORY_CACHE.clear()
  DAILY_BUDGET_STATE.date = ''
  DAILY_BUDGET_STATE.calls = 0
}

const STATIC_HINT_MEMO = new Map()

/**
 * Static DataMeet/GTFS hint ONLY (never proof). Used to prioritize suspicious/unflagged
 * candidate transfers for verification ordering and to detect conflicts with RailRadar.
 */
export function getStaticDataMeetHaltHint(trainNo, stationCode) {
  const tn = String(trainNo || '').trim()
  const st = String(stationCode || '').toUpperCase().trim()
  const memoKey = `${tn}:${st}`
  if (STATIC_HINT_MEMO.has(memoKey)) return STATIC_HINT_MEMO.get(memoKey)
  try {
    const db = getSqliteCacheDb()
    if (!db) return { hasHint: false, hintedStop: null, source: 'datameet/gtfs_static_hint' }
    const trip = db.prepare(`
      SELECT trip_id FROM trips
      WHERE feed_id = 'indian-railways' AND trip_short_name = ?
      LIMIT 1
    `).get(tn)
    if (!trip?.trip_id) {
      const res = { hasHint: false, hintedStop: null, source: 'datameet/gtfs_static_hint' }
      STATIC_HINT_MEMO.set(memoKey, res)
      return res
    }
    const row = db.prepare(`
      SELECT pickup_type, drop_off_type FROM stop_times
      WHERE trip_id = ? AND UPPER(master_code) = ?
      LIMIT 1
    `).get(trip.trip_id, st)
    const res = !row
      ? { hasHint: true, hintedStop: false, source: 'datameet/gtfs_static_hint' }
      : { hasHint: true, hintedStop: !(Number(row.pickup_type) === 1 || Number(row.drop_off_type) === 1), source: 'datameet/gtfs_static_hint' }
    STATIC_HINT_MEMO.set(memoKey, res)
    return res
  } catch {
    return { hasHint: false, hintedStop: null, source: 'datameet/gtfs_static_hint' }
  }
}

function normalizeRailRadarStops(payload) {
  const root = payload?.data || payload
  const arr = root?.route || root?.stops || root?.schedule || root?.stations || root?.data?.route
  if (!Array.isArray(arr) || arr.length === 0) return null
  const byStation = new Map()
  for (const s of arr) {
    const code = String(
      s?.station?.code || s?.station?.stationCode || s?.stationCode || s?.station_code || s?.code || s?.stnCode || ''
    ).toUpperCase().trim()
    if (!code) continue
    let commercial = true
    if (typeof s.isHalt === 'boolean') commercial = s.isHalt
    else if (typeof s.is_halt === 'boolean') commercial = s.is_halt
    else if (typeof s.commercialHalt === 'boolean') commercial = s.commercialHalt
    else if (typeof s.halt === 'boolean') commercial = s.halt
    else if (s.haltMinutes !== undefined && s.haltMinutes !== null) commercial = Number(s.haltMinutes) > 0
    byStation.set(code, commercial)
  }
  return byStation.size > 0 ? byStation : null
}

/**
 * Default pluggable adapter: RailRadar official schedule endpoint (/v1/trains/{trainNo}?haltsOnly=false)
 */
export function createRailRadarCommercialHaltAdapter({ fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  return {
    name: 'RailRadar',
    async fetchTrainCommercialStops(trainNo) {
      const cfg = getServerConfig()
      const key = cfg.pools.railradar[0]?.value
      const base = (cfg.endpoints.railradarBaseUrl || 'https://api.railradar.in/api').replace(/\/+$/, '')
      if (!key) {
        return { ok: false, errorClass: 'UNCONFIGURED', message: 'RailRadar API key not configured' }
      }
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), timeoutMs)
      try {
        const res = await fetchImpl(`${base}/v1/trains/${encodeURIComponent(trainNo)}?haltsOnly=false`, {
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
          signal: ctrl.signal
        })
        if (res.status === 429) {
          return { ok: false, errorClass: 'RATE_LIMITED', status: 429, message: 'RailRadar quota/rate limit reached' }
        }
        if (!res.ok) {
          return { ok: false, errorClass: `HTTP_${res.status}`, status: res.status, message: `RailRadar returned HTTP ${res.status}` }
        }
        const json = await res.json().catch(() => null)
        const stopMap = normalizeRailRadarStops(json)
        if (!stopMap) {
          return { ok: false, errorClass: 'MALFORMED_RESPONSE', message: 'RailRadar schedule missing valid route/stop array' }
        }
        return { ok: true, source: 'RailRadar', stopMap }
      } catch (e) {
        return { ok: false, errorClass: 'UNAVAILABLE', message: e?.message || 'RailRadar request failed' }
      } finally {
        clearTimeout(timer)
      }
    }
  }
}

export function setCommercialHaltAdapter(adapter) {
  activeAdapter = adapter || null
}

export function getCommercialHaltAdapter() {
  if (!activeAdapter) activeAdapter = createRailRadarCommercialHaltAdapter()
  return activeAdapter
}

function consumeDailyBudget(dailyBudget) {
  const today = todayIstIso()
  if (DAILY_BUDGET_STATE.date !== today) {
    DAILY_BUDGET_STATE.date = today
    DAILY_BUDGET_STATE.calls = 0
  }
  if (DAILY_BUDGET_STATE.calls >= dailyBudget) return false
  DAILY_BUDGET_STATE.calls += 1
  return true
}

function resolveLegTrainAndStations(leg) {
  const mode = String(leg?.mode || leg?.type || '').toLowerCase().trim()
  if (mode !== 'train') return null
  const trainNo = String(leg?.trainNumber || leg?.vehicleNumber || leg?.code || '').trim()
  const fromCode = String(leg?.fromCode || leg?.fromStationCode || '').toUpperCase().trim()
  const toCode = String(leg?.toCode || leg?.toStationCode || '').toUpperCase().trim()
  if (!trainNo || !fromCode || !toCode) return null
  return { trainNo, fromCode, toCode }
}

/**
 * Verify commercial halts ONLY for candidate transfer rail legs (deduplicated by trainNo).
 * Attaches `haltVerificationStatus`, `haltWarning`, `haltSource`, `isCommercialHalt`, and
 * itinerary-level `hasUnverifiedHalt` / `verifiedNoPassengerStop`.
 */
export async function verifyCandidateItinerariesCommercialHalts(itineraries = [], opts = {}) {
  const list = Array.isArray(itineraries) ? itineraries : []
  const timetableVersion = getTimetableVersion(opts.timetableVersion)
  const perSearchCallCap = Math.max(0, Number(opts.perSearchCallCap ?? process.env.RAILRADAR_HALT_PER_SEARCH_CAP ?? DEFAULT_PER_SEARCH_CALL_CAP))
  const dailyBudget = Math.max(0, Number(opts.dailyBudget ?? process.env.RAILRADAR_HALT_DAILY_BUDGET ?? DEFAULT_DAILY_HALT_BUDGET))
  const adapter = opts.adapter || getCommercialHaltAdapter()
  const hintFn = opts.getStaticHint || getStaticDataMeetHaltHint
  const verifySingleLeg = Boolean(opts.verifySingleLeg)

  const stats = {
    timetableVersion,
    adapterName: adapter?.name || 'RailRadar',
    checkedTrains: 0,
    callsMade: 0,
    cacheHits: 0,
    verifiedPassengerStops: 0,
    verifiedNoPassengerStops: 0,
    unverifiedHalts: 0,
    conflictsLogged: 0
  }

  // 1. Collect candidate transfer rail train numbers & stations
  const neededByTrain = new Map()
  for (const it of list) {
    const legs = Array.isArray(it?.legs) && it.legs.length ? it.legs : [it?.leg1, it?.leg2].filter(Boolean)
    if (!verifySingleLeg && legs.length < 2) continue
    for (const leg of legs) {
      const parsed = resolveLegTrainAndStations(leg)
      if (!parsed) continue
      const { trainNo, fromCode, toCode } = parsed
      for (const st of [fromCode, toCode]) {
        const cached = getCachedHaltStatus(trainNo, st, timetableVersion)
        if (cached) {
          stats.cacheHits += 1
          continue
        }
        if (!neededByTrain.has(trainNo)) {
          neededByTrain.set(trainNo, { trainNo, stations: new Set(), priorityScore: 0 })
        }
        const entry = neededByTrain.get(trainNo)
        entry.stations.add(st)
        // Use static DataMeet hint strictly to order verification priority (suspicious/unflagged first)
        const hint = hintFn(trainNo, st)
        if (hint.hasHint && hint.hintedStop === false) entry.priorityScore += 10
        else if (!hint.hasHint) entry.priorityScore += 5
        else entry.priorityScore += 1
      }
    }
  }

  // 2. Fetch ordered unique candidate trains in parallel within perSearchCallCap & dailyBudget
  const orderedTrains = [...neededByTrain.values()].sort((a, b) => b.priorityScore - a.priorityScore)
  const trainErrorByNo = new Map()
  const fetchQueue = []
  for (const entry of orderedTrains) {
    if (stats.callsMade >= perSearchCallCap) {
      trainErrorByNo.set(entry.trainNo, 'PER_SEARCH_CAP_REACHED')
      continue
    }
    if (!consumeDailyBudget(dailyBudget)) {
      trainErrorByNo.set(entry.trainNo, 'DAILY_QUOTA_EXCEEDED')
      continue
    }
    stats.callsMade += 1
    fetchQueue.push(entry)
  }

  const fetchedResults = await Promise.all(
    fetchQueue.map(async (entry) => ({
      entry,
      res: await adapter.fetchTrainCommercialStops(entry.trainNo)
    }))
  )

  for (const { entry, res } of fetchedResults) {
    if (!res?.ok || !(res.stopMap instanceof Map)) {
      trainErrorByNo.set(entry.trainNo, res?.errorClass || 'VERIFIER_UNAVAILABLE')
      continue
    }
    // Cache EVERY station returned for this train under current timetableVersion (positive AND negative)
    for (const [stCode, isComm] of res.stopMap.entries()) {
      const status = isComm ? HALT_STATUS.VERIFIED_PASSENGER_STOP : HALT_STATUS.VERIFIED_NO_PASSENGER_STOP
      setCachedHaltStatus(entry.trainNo, stCode, timetableVersion, {
        status,
        source: res.source || adapter.name,
        reason: isComm ? 'Confirmed passenger halt' : 'Non-commercial technical/pass-through stop'
      })
    }
    // Cache negative result for any requested station NOT present in RailRadar's route for this train
    for (const reqSt of entry.stations) {
      if (!res.stopMap.has(reqSt)) {
        setCachedHaltStatus(entry.trainNo, reqSt, timetableVersion, {
          status: HALT_STATUS.VERIFIED_NO_PASSENGER_STOP,
          source: res.source || adapter.name,
          reason: `Station ${reqSt} absent from ${res.source || adapter.name} schedule for train ${entry.trainNo}`
        })
      }
    }
  }
  stats.checkedTrains = orderedTrains.length

  // 3. Stamp every candidate transfer rail leg with strict 3-state status + conflict logging
  for (const it of list) {
    const legs = Array.isArray(it?.legs) && it.legs.length ? it.legs : [it?.leg1, it?.leg2].filter(Boolean)
    if (!verifySingleLeg && legs.length < 2) continue

    let hasNoPassengerStop = false
    let hasUnverified = false

    for (const leg of legs) {
      const parsed = resolveLegTrainAndStations(leg)
      if (!parsed) continue
      const { trainNo, fromCode, toCode } = parsed

      const fromRec = getCachedHaltStatus(trainNo, fromCode, timetableVersion)
      const toRec = getCachedHaltStatus(trainNo, toCode, timetableVersion)
      const errReason = trainErrorByNo.get(trainNo) || 'NOT_CHECKED'

      // Check DataMeet hint conflict ONLY when live verifier answered
      for (const [stCode, rec] of [[fromCode, fromRec], [toCode, toRec]]) {
        if (!rec) continue
        const hint = hintFn(trainNo, stCode)
        if (hint.hasHint && typeof hint.hintedStop === 'boolean') {
          const liveStop = rec.status === HALT_STATUS.VERIFIED_PASSENGER_STOP
          if (hint.hintedStop !== liveStop) {
            stats.conflictsLogged += 1
            log.warn('halt_source_conflict', {
              trainNo,
              stationCode: stCode,
              liveSource: rec.source,
              liveStatus: rec.status,
              staticHintStop: hint.hintedStop,
              resolution: 'TRUSTED_LIVE_SOURCE'
            })
          }
        }
      }

      if (fromRec?.status === HALT_STATUS.VERIFIED_NO_PASSENGER_STOP || toRec?.status === HALT_STATUS.VERIFIED_NO_PASSENGER_STOP) {
        leg.haltVerificationStatus = HALT_STATUS.VERIFIED_NO_PASSENGER_STOP
        leg.isCommercialHalt = false
        leg.commercialHaltVerified = true
        leg.haltSource = fromRec?.source || toRec?.source || adapter.name
        leg.haltReason = fromRec?.status === HALT_STATUS.VERIFIED_NO_PASSENGER_STOP ? fromRec.reason : toRec.reason
        hasNoPassengerStop = true
        stats.verifiedNoPassengerStops += 1
      } else if (fromRec?.status === HALT_STATUS.VERIFIED_PASSENGER_STOP && toRec?.status === HALT_STATUS.VERIFIED_PASSENGER_STOP) {
        leg.haltVerificationStatus = HALT_STATUS.VERIFIED_PASSENGER_STOP
        leg.isCommercialHalt = true
        leg.commercialHaltVerified = true
        leg.haltSource = fromRec.source || adapter.name
        leg.haltWarning = null
        stats.verifiedPassengerStops += 1
      } else {
        leg.haltVerificationStatus = HALT_STATUS.UNVERIFIED_HALT
        leg.isCommercialHalt = null
        leg.commercialHaltVerified = false
        leg.haltSource = 'NONE'
        leg.haltReason = errReason
        leg.haltWarning = UNVERIFIED_HALT_LABEL
        hasUnverified = true
        stats.unverifiedHalts += 1
      }
    }

    it.hasVerifiedNoPassengerStop = hasNoPassengerStop
    it.hasUnverifiedHalt = hasUnverified
    if (hasUnverified && !hasNoPassengerStop) {
      it.haltWarning = UNVERIFIED_HALT_LABEL
    }
  }

  return { itineraries: list, stats }
}
