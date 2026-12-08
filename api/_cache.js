/**
 * TravelMate Distributed Cache, Single-Flight Coalescing & Parameter-Complete Key Layer (R3a, R3b, R3d)
 * Uses Upstash Redis REST `/pipeline` format when configured, falling back to in-memory LRU+TTL Map.
 * Guarantees parameter-complete key partitioning, in-flight promise coalescing, and stale-while-revalidate recovery.
 */
import crypto from 'node:crypto'
import { readSecretEnv, DEFAULT_TTL_SECONDS } from '../server/adapters/types.js'
import { getServerConfig } from '../server/config/envConfig.js'

const MEMORY_CACHE = new Map()
const STALE_CACHE = new Map()
const IN_FLIGHT = new Map()
const MAX_MEMORY_ENTRIES = 800

export const CACHE_TTL = Object.freeze({
  TRAINS: DEFAULT_TTL_SECONDS.TRAIN_SEARCH,
  TRAINS_SEARCH: DEFAULT_TTL_SECONDS.TRAIN_SEARCH,
  TRAIN_STATUS: DEFAULT_TTL_SECONDS.LIVE_STATUS,
  LIVE_STATION: DEFAULT_TTL_SECONDS.LIVE_STATUS,
  PNR_STATUS: DEFAULT_TTL_SECONDS.PNR_STATUS,
  SEAT_AVAILABILITY: DEFAULT_TTL_SECONDS.SEAT_AVAILABILITY,
  FLIGHTS: DEFAULT_TTL_SECONDS.FLIGHT_SEARCH,
  FLIGHTS_SEARCH: DEFAULT_TTL_SECONDS.FLIGHT_SEARCH,
  BUSES: DEFAULT_TTL_SECONDS.BUS_SEARCH,
  BUSES_SEARCH: DEFAULT_TTL_SECONDS.BUS_SEARCH,
  STATIC: DEFAULT_TTL_SECONDS.STATION_MASTER,
  STATION_SEARCH: DEFAULT_TTL_SECONDS.STATION_MASTER,
  AI_PARSE: 300
})

function getUpstashConfig() {
  const cfg = getServerConfig()
  const url = (cfg.endpoints.upstashUrl || readSecretEnv('UPSTASH_REDIS_REST_URL')).replace(/\/+$/, '')
  const token = cfg.endpoints.upstashToken || readSecretEnv('UPSTASH_REDIS_REST_TOKEN')
  if (!url || !token || !url.startsWith('https://')) return null
  return { url, token }
}

/**
 * Generates deterministic, parameter-complete cache key partitioned across all query dimensions (R3d).
 */
export function makeCacheKey(prefix, params = {}) {
  const sortedEntries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${String(v).trim().toLowerCase()}`)
  const payload = sortedEntries.join('&')
  const digest = crypto.createHash('sha256').update(payload).digest('hex').slice(0, 24)
  return `travelmate:${String(prefix || 'cache').trim().toLowerCase()}:v2:${digest}`
}

function setMemoryEntry(map, key, entry) {
  if (map.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = map.keys().next().value
    map.delete(oldestKey)
  }
  map.set(key, entry)
}

export async function getCached(key) {
  const cfg = getUpstashConfig()
  if (cfg) {
    try {
      const res = await fetch(`${cfg.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([['GET', key]]),
        cache: 'no-store'
      })
      if (res.ok) {
        const arr = await res.json()
        const raw = arr?.[0]?.result
        if (raw) {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
          return parsed ?? null
        }
      }
    } catch {
      // Fall through cleanly to local L1 memory cache
    }
  }

  const local = MEMORY_CACHE.get(key)
  if (!local) return null
  if (Date.now() > local.expiresAt) {
    MEMORY_CACHE.delete(key)
    return null
  }
  return local.value
}

export async function setCached(key, value, ttlSeconds = 120) {
  const ttlSec = Math.max(10, Math.min(86400, Number(ttlSeconds) || 120))
  const now = Date.now()
  const payload = { value, cachedAt: new Date(now).toISOString(), ttlSeconds: ttlSec }

  setMemoryEntry(MEMORY_CACHE, key, { value, expiresAt: now + ttlSec * 1000, cachedAt: payload.cachedAt })
  // Keep longer L1 stale fallback copy (3x TTL) for outage resilience
  setMemoryEntry(STALE_CACHE, key, { value, expiresAt: now + Math.min(3600, ttlSec * 3) * 1000, cachedAt: payload.cachedAt })

  const cfg = getUpstashConfig()
  if (cfg) {
    try {
      await fetch(`${cfg.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([
          ['SET', key, JSON.stringify(value), 'EX', ttlSec]
        ]),
        cache: 'no-store'
      })
    } catch {
      // Non-blocking remote Redis write
    }
  }
}

export async function deleteCached(key) {
  MEMORY_CACHE.delete(key)
  STALE_CACHE.delete(key)
  const cfg = getUpstashConfig()
  if (cfg) {
    try {
      await fetch(`${cfg.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([['DEL', key]]),
        cache: 'no-store'
      })
    } catch {}
  }
}

export function getStaleFallback(key) {
  const entry = STALE_CACHE.get(key)
  if (!entry || Date.now() > entry.expiresAt) return null
  return entry
}

/**
 * Single-Flight Coalescing + Stale-While-Revalidate wrapper (R3b).
 * Concurrent cache misses sharing identical parameters await ONE upstream promise.
 */
export async function withCache(prefix, params, ttlSeconds, fetcher) {
  const key = makeCacheKey(prefix, params)
  const cached = await getCached(key)
  if (cached !== null && cached !== undefined) {
    const meta = MEMORY_CACHE.get(key)
    return {
      data: cached,
      fromCache: true,
      stale: false,
      cachedAt: meta?.cachedAt || null,
      cacheKey: key
    }
  }

  if (IN_FLIGHT.has(key)) {
    const coalesced = await IN_FLIGHT.get(key)
    return {
      ...coalesced,
      coalesced: true,
      cacheKey: key
    }
  }

  const workPromise = (async () => {
    try {
      const fresh = await fetcher()
      if (fresh !== null && fresh !== undefined && !fresh?._skipCache) {
        await setCached(key, fresh, ttlSeconds)
      }
      return {
        data: fresh,
        fromCache: false,
        stale: false,
        cachedAt: new Date().toISOString()
      }
    } catch (err) {
      const staleEntry = getStaleFallback(key)
      if (staleEntry) {
        return {
          data: staleEntry.value,
          fromCache: true,
          stale: true,
          cachedAt: staleEntry.cachedAt,
          staleReason: err.message
        }
      }
      throw err
    } finally {
      IN_FLIGHT.delete(key)
    }
  })()

  IN_FLIGHT.set(key, workPromise)
  const res = await workPromise
  return { ...res, cacheKey: key }
}

export function resetCacheForTests() {
  MEMORY_CACHE.clear()
  STALE_CACHE.clear()
  IN_FLIGHT.clear()
}
