/**
 * Live Train Running Status API Handler (K4, U2, U3)
 * Ordered failover across RapidAPI IRCTC live-train and RailCore.
 */
import { prepareApiRequest, sanitizeInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { fetchLiveTrainStatusViaAdapter } from '../../server/adapters/railAdapter.js'
import { stationCode } from './_rapidapiRail.js'

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 20 })) return

  const trainNo = sanitizeInput(req.query.trainNo || req.query.trainNumber || req.query.train || '', 12).replace(/\D/g, '')
  const rawFrom = sanitizeInput(req.query.from || req.query.fromStationCode || '', 30)
  const from = rawFrom ? stationCode(rawFrom) : ''

  if (!/^\d{4,6}$/.test(trainNo)) {
    return res.status(400).json({
      ok: false,
      mode: 'invalid',
      errorClass: 'INVALID_INPUT',
      message: 'Provide a valid 5-digit train number.',
      result: null
    })
  }

  try {
    const cached = await withCache('train_status_v2', { trainNo, from }, CACHE_TTL.TRAIN_STATUS, async () => {
      return fetchLiveTrainStatusViaAdapter({ trainNo, from })
    })

    const out = cached.data
    if (!out?.ok) {
      return res.status(502).json({
        ok: false,
        mode: 'provider-error',
        errorClass: out?.errorClass || 'UPSTREAM_5XX',
        message: out?.message || `Live running status unavailable for train ${trainNo}.`,
        attempts: out?.attempts || [],
        result: null
      })
    }

    const fetchedAt = out.provenance?.fetched_at || cached.cachedAt || new Date().toISOString()
    return res.status(200).json({
      ok: true,
      mode: 'live',
      trainNo,
      provider: out.provenance?.provider || 'IRCTC Live Status',
      source: out.provenance?.source || 'API',
      keyLabel: out.provenance?.keyLabel || null,
      fetched_at: fetchedAt,
      dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
      confidence: out.provenance?.confidence ?? 0.9,
      provenance: out.provenance,
      fromCache: Boolean(cached.fromCache),
      stale: Boolean(cached.stale),
      result: out.data
    })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      mode: 'provider-error',
      errorClass: 'UPSTREAM_5XX',
      message: err.message || 'Unable to retrieve train running status.',
      result: null
    })
  }
}
