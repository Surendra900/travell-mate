/**
 * Unified Bus Search Handler (G4, G5, U2, Rule 1 & Rule 2)
 * Uses Commercial B2B Bus API when configured, or verified India_GTFS + live GTFS-RT where covered.
 * Returns honest 503 unavailable when neither B2B nor GTFS covers the route (never invents buses).
 */
import { prepareApiRequest, sanitizeInput, sanitizeLocationInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { searchBusesViaAdapter } from '../../server/adapters/busAdapter.js'
import { PROVENANCE } from '../../server/adapters/types.js'
import { resolveTravelDate } from '../../server/services/routeEngine.js'

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { methods: ['GET'], rateLimit: 30, useGlobalAuth: false })) return

  const from = sanitizeLocationInput(req.query.from || req.query.origin || '', 80)
  const to = sanitizeLocationInput(req.query.to || req.query.destination || '', 80)
  const date = resolveTravelDate(sanitizeInput(req.query.date || '', 20))

  if (!from || !to) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: 'Enter both origin and destination cities.', results: [] })
  }

  let busRes = null
  const cached = await withCache('buses_search_v4', { from: from.toLowerCase(), to: to.toLowerCase(), date }, CACHE_TTL.BUSES_SEARCH, async () => {
    const out = await searchBusesViaAdapter({ from, to, date })
    busRes = out
    return out.ok ? out : null
  })
  busRes = cached.data || busRes || { ok: false, configured: false, status: 503, message: 'Bus service unavailable.', routes: [] }
  if (!busRes.configured) {
    return res.status(200).json({
      ok: false,
      configured: false,
      mode: 'provider-unconfigured',
      provider: 'Bus Provider Adapter',
      sourceBadge: PROVENANCE.UNAVAILABLE,
      provenance: PROVENANCE.UNAVAILABLE,
      message: busRes.message,
      results: []
    })
  }

  if (!busRes.ok) {
    return res.status(busRes.status || 502).json({
      ok: false,
      mode: 'provider-error',
      provider: busRes.providerId,
      message: busRes.error || 'Bus provider request failed.',
      results: []
    })
  }

  const fetchedAt = busRes.lastUpdated || cached.cachedAt || new Date().toISOString()
  return res.status(200).json({
    ok: true,
    mode: busRes.gtfsBacked ? 'scheduled-gtfs' : 'live',
    provider: busRes.gtfsBacked ? 'India_GTFS Bus Backbone' : 'Authorized B2B Bus Partner',
    source: busRes.source || 'API',
    sourceBadge: busRes.sourceBadge || PROVENANCE.LIVE,
    keyLabel: busRes.gtfsBacked ? 'local_gtfs_sqlite' : 'bus_b2b/key_1',
    fetched_at: fetchedAt,
    dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
    confidence: busRes.gtfsBacked ? 0.85 : 0.95,
    provenance: busRes.routes?.[0]?.provenance || PROVENANCE.LIVE,
    rtTelemetry: busRes.rtTelemetry || null,
    fromCache: Boolean(cached.fromCache),
    lastUpdated: fetchedAt,
    count: (busRes.routes || []).length,
    results: busRes.routes || []
  })
}
