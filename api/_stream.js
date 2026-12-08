/**
 * Server-Sent Events (SSE) Live Freshness & Status Push Helper (R3c)
 * Routed via `/api/recovery?action=stream` so Vercel's 12-serverless-function limit is respected.
 * Emits initial state, live status deltas from 60s single-flight cache, and explicit staleness warnings.
 */
import { sanitizeInput } from './_security.js'
import { withCache, CACHE_TTL } from './_cache.js'
import { getRailConfig, searchTrainsViaAdapter, fetchLiveTrainStatusViaAdapter } from '../server/adapters/railAdapter.js'
import { getProviderHealthSummary } from '../server/adapters/providerRegistry.js'

function sendEvent(res, event, data) {
  res.write(`event: ${event}\n`)
  res.write(`data: ${JSON.stringify(data)}\n\n`)
}

export async function handleLiveStream(req, res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  if (typeof res.flushHeaders === 'function') res.flushHeaders()

  const trainNo = sanitizeInput(req.query?.trainNo || '', 10).replace(/\D/g, '')
  const from = sanitizeInput(req.query?.from || '', 12).toUpperCase()
  const to = sanitizeInput(req.query?.to || '', 12).toUpperCase()
  const date = sanitizeInput(req.query?.date || '', 15)
  const oneShot = req.query?.once === '1' || process.env.NODE_ENV === 'test'

  const health = getProviderHealthSummary()
  sendEvent(res, 'meta', {
    connectedAt: new Date().toISOString(),
    providers: health.providers,
    cacheBackend: health.cache.backend
  })

  async function emitSnapshot() {
    if (trainNo) {
      const cfg = getRailConfig()
      if (!cfg.configured) {
        sendEvent(res, 'freshness', {
          ok: false,
          stale: true,
          reason: 'Live rail provider not configured',
          lastUpdated: null
        })
        return
      }
      try {
        const cached = await withCache('stream_train_status', { trainNo, from }, CACHE_TTL.TRAIN_STATUS, async () => {
          const out = await fetchLiveTrainStatusViaAdapter({ trainNo, from })
          if (!out.ok) throw new Error(out.message || 'Live status unavailable')
          return out
        })

        sendEvent(res, 'status', {
          ok: true,
          trainNo,
          delayMinutes: cached.data?.data?.delay_minutes ?? cached.data?.data?.delayMinutes ?? null,
          currentStation: cached.data?.data?.current_station || cached.data?.data?.currentStation || null,
          position: cached.data?.data?.position || null,
          provenance: cached.data?.provenance || null,
          fromCache: Boolean(cached.fromCache),
          stale: Boolean(cached.stale),
          lastUpdated: cached.cachedAt || new Date().toISOString()
        })
      } catch (err) {
        sendEvent(res, 'freshness', {
          ok: false,
          stale: true,
          reason: err.message,
          lastUpdated: new Date().toISOString()
        })
      }
    } else if (from && to && date) {
      try {
        const cached = await withCache('trains_search_stream', { from, to, date }, CACHE_TTL.TRAINS_SEARCH, async () => {
          return searchTrainsViaAdapter({ from, to, date })
        })
        sendEvent(res, 'route_update', {
          ok: Boolean(cached.data?.ok),
          from,
          to,
          date,
          count: (cached.data?.routes || []).length,
          fromCache: Boolean(cached.fromCache),
          stale: Boolean(cached.stale),
          lastUpdated: cached.data?.lastUpdated || cached.cachedAt || new Date().toISOString()
        })
      } catch (err) {
        sendEvent(res, 'freshness', {
          ok: false,
          stale: true,
          reason: err.message,
          lastUpdated: new Date().toISOString()
        })
      }
    } else {
      sendEvent(res, 'heartbeat', { ts: new Date().toISOString() })
    }
  }

  await emitSnapshot()
  if (oneShot) {
    res.end()
    return
  }

  // Keep stream alive up to 55s (safe within serverless execution budget) checking cache deltas cleanly
  const interval = setInterval(() => {
    emitSnapshot().catch(() => {})
  }, 30_000)

  const closeTimer = setTimeout(() => {
    clearInterval(interval)
    sendEvent(res, 'close', { reason: 'stream_window_complete', reconnectRecommendedMs: 1000 })
    res.end()
  }, 55_000)

  if (typeof req.on === 'function') {
    req.on('close', () => {
      clearInterval(interval)
      clearTimeout(closeTimer)
    })
  }
}
