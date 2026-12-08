/**
 * GTFS-Realtime & Open Transit Data Live Polling Adapter (G5)
 * Supports:
 *   1. maps.reclaim.city/<network>/rt/{status.json, vehicle_positions.json, trip_updates.json}
 *   2. Delhi OTD (/api/realtime/VehiclePositions.pb) using DELTA/DELHI_OTD_API_KEY
 * Enforces 20-30s cache TTL and detects frozen feeds (`now - written > 300s`) without faking live status.
 */
import { getServerConfig } from '../config/envConfig.js'
import { recordAttemptOutcome, ERROR_CLASS } from './failoverManager.js'

export const RECLAIM_RT_NETWORKS = Object.freeze({
  apsrtc: { network: 'apsrtc', city: 'Andhra Pradesh', state: 'AP' },
  tgsrtc: { network: 'tgsrtc', city: 'Telangana', state: 'TS' },
  delhi: { network: 'delhi', city: 'Delhi DTC/DIMTS', state: 'DL' },
  bengaluru: { network: 'bengaluru', city: 'Bengaluru BMTC', state: 'KA' },
  mumbai: { network: 'mumbai', city: 'Mumbai BEST', state: 'MH' },
  mtc: { network: 'mapsv2', city: 'Chennai MTC', state: 'TN' },
  amts: { network: 'amts', city: 'Ahmedabad AMTS', state: 'GJ' },
  gurugram: { network: 'gurugram', city: 'Gurugram GMCBL', state: 'HR' },
  hr: { network: 'hr', city: 'Haryana Roadways', state: 'HR' },
  tricity: { network: 'tricity', city: 'Chandigarh CTU', state: 'CH' },
  osrtc: { network: 'osrtc', city: 'Odisha OSRTC', state: 'OD' }
})

const RT_CACHE = new Map()
const RT_TTL_MS = 20_000
const FROZEN_THRESHOLD_SEC = 300

async function fetchJsonTimed(url, timeoutMs = 8_000) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctrl.signal, cache: 'no-store' })
    const text = await res.text()
    let data = null
    try { data = JSON.parse(text) } catch {}
    return { ok: res.ok, status: res.status, data }
  } finally {
    clearTimeout(timer)
  }
}

export function evaluateFeedFreshness(statusJson = null, nowMs = Date.now()) {
  if (!statusJson || typeof statusJson !== 'object') {
    return { frozen: true, stale: true, ageSec: null, reason: 'Missing status.json timestamp' }
  }
  const writtenEpoch = Number(statusJson.written || statusJson.feed_time || 0)
  if (!Number.isFinite(writtenEpoch) || writtenEpoch <= 0) {
    return { frozen: true, stale: true, ageSec: null, reason: 'Invalid written/feed_time in status.json' }
  }
  const writtenMs = writtenEpoch > 1e12 ? writtenEpoch : writtenEpoch * 1000
  const ageSec = Math.max(0, Math.round((nowMs - writtenMs) / 1000))
  const frozen = ageSec > FROZEN_THRESHOLD_SEC
  return {
    frozen,
    stale: ageSec > 90,
    ageSec,
    feedWrittenAt: new Date(writtenMs).toISOString(),
    vehicles: Number(statusJson.vehicles ?? 0),
    onTrip: Number(statusJson.on_trip ?? 0),
    reason: frozen ? `Feed frozen (${ageSec}s since last status.json write)` : 'Fresh GTFS-RT stream'
  }
}

export async function fetchReclaimGtfsRt(networkKey) {
  const meta = RECLAIM_RT_NETWORKS[String(networkKey || '').toLowerCase()]
  if (!meta) {
    return { ok: false, errorClass: ERROR_CLASS.EMPTY_VALID, message: `No GTFS-RT network mapped for "${networkKey}"` }
  }

  const now = Date.now()
  const cached = RT_CACHE.get(meta.network)
  if (cached && now - cached.at < RT_TTL_MS) {
    return { ...cached.value, fromCache: true }
  }

  const base = `https://maps.reclaim.city/${meta.network}/rt`
  try {
    const [statusRes, vpRes] = await Promise.all([
      fetchJsonTimed(`${base}/status.json`, 8_000),
      fetchJsonTimed(`${base}/vehicle_positions.json`, 10_000)
    ])

    const freshness = evaluateFeedFreshness(statusRes.data, now)
    const entityList = Array.isArray(vpRes.data?.entity)
      ? vpRes.data.entity
      : (Array.isArray(vpRes.data?.vehicles) ? vpRes.data.vehicles : (Array.isArray(vpRes.data) ? vpRes.data : []))

    const result = {
      ok: statusRes.ok && vpRes.ok && !freshness.frozen,
      network: meta.network,
      city: meta.city,
      frozen: freshness.frozen,
      stale: freshness.stale,
      dataAgeMs: freshness.ageSec !== null ? freshness.ageSec * 1000 : null,
      vehiclesReported: freshness.vehicles || entityList.length,
      onTripCount: freshness.onTrip || 0,
      entitiesSample: entityList.slice(0, 25),
      reason: freshness.reason,
      provenance: {
        source: freshness.frozen ? 'STALE_RT' : 'GTFS_RT',
        provider: `reclaim.city RT (${meta.city})`,
        providerId: `gtfs-rt-${meta.network}`,
        keyLabel: 'open_gtfs_rt',
        fetched_at: new Date(now).toISOString(),
        feedWrittenAt: freshness.feedWrittenAt || null,
        dataAgeMs: freshness.ageSec !== null ? freshness.ageSec * 1000 : null,
        confidence: freshness.frozen ? 0.2 : 0.88
      }
    }

    RT_CACHE.set(meta.network, { at: now, value: result })
    return result
  } catch (err) {
    return {
      ok: false,
      network: meta.network,
      errorClass: ERROR_CLASS.NETWORK_ERROR,
      message: err.message,
      frozen: true
    }
  }
}

/**
 * Lightweight zero-dependency protobuf top-level field counter for GTFS-RT FeedMessage
 * Field 1 = FeedHeader, Field 2 = repeated FeedEntity
 */
export function countProtobufEntities(buf) {
  let offset = 0
  let entityCount = 0
  const readVarint = () => {
    let res = 0n
    let shift = 0n
    while (offset < buf.length) {
      const b = buf[offset++]
      res |= BigInt(b & 0x7f) << shift
      if ((b & 0x80) === 0) return Number(res)
      shift += 7n
      if (shift > 56n) throw new Error('Malformed varint')
    }
    return Number(res)
  }

  try {
    while (offset < buf.length) {
      const tag = readVarint()
      const fieldNum = tag >>> 3
      const wireType = tag & 0x07
      if (wireType === 0) {
        readVarint()
      } else if (wireType === 1) {
        offset += 8
      } else if (wireType === 2) {
        const len = readVarint()
        if (fieldNum === 2) entityCount += 1
        offset += len
      } else if (wireType === 5) {
        offset += 4
      } else {
        break
      }
    }
  } catch {
    return entityCount
  }
  return entityCount
}

export async function fetchDelhiOtdLiveSnapshot() {
  const cfg = getServerConfig()
  const keyEntry = cfg.pools.delhiOtd[0]
  if (!keyEntry?.value) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'DELHI_OTD_API_KEY not configured' }
  }

  const cacheKey = 'delhi_otd_pb'
  const now = Date.now()
  const cached = RT_CACHE.get(cacheKey)
  if (cached && now - cached.at < RT_TTL_MS) return { ...cached.value, fromCache: true }

  const url = `${cfg.endpoints.delhiOtdBaseUrl}/api/realtime/VehiclePositions.pb?key=${encodeURIComponent(keyEntry.value)}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 12_000)
  const t0 = performance.now()
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' })
    const buf = Buffer.from(await res.arrayBuffer())
    const latencyMs = performance.now() - t0
    if (!res.ok) {
      recordAttemptOutcome({ keyLabel: keyEntry.keyLabel, providerId: 'delhi-otd', capability: 'bus_rt', ok: false, errorClass: ERROR_CLASS.UPSTREAM_5XX, message: `HTTP ${res.status}`, latencyMs })
      return { ok: false, errorClass: ERROR_CLASS.UPSTREAM_5XX, httpStatus: res.status, message: `Delhi OTD returned HTTP ${res.status}` }
    }
    const entityCount = countProtobufEntities(buf)
    recordAttemptOutcome({ keyLabel: keyEntry.keyLabel, providerId: 'delhi-otd', capability: 'bus_rt', ok: true, latencyMs })
    const out = {
      ok: true,
      network: 'delhi-otd',
      bytes: buf.length,
      vehicleCount: entityCount,
      provenance: {
        source: 'GTFS_RT',
        provider: 'Delhi Open Transit Data (OTD)',
        providerId: 'delhi-otd',
        keyLabel: keyEntry.keyLabel,
        fetched_at: new Date().toISOString(),
        dataAgeMs: 0,
        confidence: 0.92
      }
    }
    RT_CACHE.set(cacheKey, { at: now, value: out })
    return out
  } catch (err) {
    return { ok: false, errorClass: ERROR_CLASS.TIMEOUT, message: err.message }
  } finally {
    clearTimeout(timer)
  }
}
