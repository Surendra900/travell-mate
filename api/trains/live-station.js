/**
 * Live Station Departure Board API Handler (K4, U2, U3)
 * Uses ordered failover: RailCore (/stations/:code/live) -> RapidAPI IRCTC (/station/:code/trains).
 */
import { prepareApiRequest, sanitizeInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { fetchLiveStationBoardViaAdapter } from '../../server/adapters/railAdapter.js'
import { stationCode } from './_rapidapiRail.js'

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 20 })) return

  const rawStation = sanitizeInput(req.query.station || req.query.stationCode || req.query.fromStationCode || '', 40)
  const hours = Math.min(8, Math.max(1, Number(req.query.hours || 4) || 4))
  const code = stationCode(rawStation) || rawStation.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

  if (!code) {
    return res.status(400).json({
      ok: false,
      mode: 'invalid',
      errorClass: 'INVALID_INPUT',
      message: 'Provide a valid station code or name (e.g. NDLS, BZA, MAS).',
      results: []
    })
  }

  try {
    const cached = await withCache('live_station_v2', { code, hours }, CACHE_TTL.LIVE_STATION, async () => {
      return fetchLiveStationBoardViaAdapter({ stationCode: code, windowHours: hours })
    })

    const payload = cached.data
    if (!payload?.ok) {
      return res.status(502).json({
        ok: false,
        mode: 'provider-error',
        errorClass: payload?.errorClass || 'UPSTREAM_5XX',
        message: payload?.message || `Live station board temporarily unavailable for ${code}.`,
        attempts: payload?.attempts || [],
        results: []
      })
    }

    const trains = Array.isArray(payload.data) ? payload.data : []
    const fetchedAt = payload.provenance?.fetched_at || cached.cachedAt || new Date().toISOString()

    return res.status(200).json({
      ok: true,
      mode: 'live',
      stationCode: code,
      windowHours: hours,
      count: trains.length,
      provider: payload.provenance?.provider || 'RailCore',
      source: payload.provenance?.source || 'API',
      keyLabel: payload.provenance?.keyLabel || null,
      fetched_at: fetchedAt,
      dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
      confidence: payload.provenance?.confidence ?? 0.92,
      provenance: payload.provenance,
      sourceBadge: trains.length ? 'LIVE_API' : 'EMPTY_VALID',
      fromCache: Boolean(cached.fromCache),
      stale: Boolean(cached.stale),
      message: payload.message || `${trains.length} trains expected at ${code} in next ${hours}h.`,
      results: trains
    })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      mode: 'provider-error',
      errorClass: 'UPSTREAM_5XX',
      message: err.message || 'Unable to load live station departures.',
      results: []
    })
  }
}
