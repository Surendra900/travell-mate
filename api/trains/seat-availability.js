/**
 * Train Seat Availability & Fare API Handler (K4, U2, U3)
 * Ordered failover: RailCore (/availability/seats with live WL/RAC count) -> irctc-pnr-status (/fare fallback).
 */
import { prepareApiRequest, sanitizeInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { fetchTrainFareViaAdapter } from '../../server/adapters/railAdapter.js'
import { stationCode } from './_rapidapiRail.js'

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 20 })) return

  const rawFrom = sanitizeInput(req.query.from || '', 40)
  const rawTo = sanitizeInput(req.query.to || '', 40)
  const trainNo = sanitizeInput(req.query.trainNo || req.query.trainNumber || '', 10).replace(/\D/g, '')
  const classCode = sanitizeInput(req.query.classType || req.query.class || '3A', 8).toUpperCase()
  const quota = sanitizeInput(req.query.quota || 'GN', 8).toUpperCase()
  const date = sanitizeInput(req.query.date || '', 15)
  const adults = Math.max(1, Math.min(6, Number(req.query.adults || 1) || 1))
  const children = Math.max(0, Math.min(6, Number(req.query.children || 0) || 0))

  const from = stationCode(rawFrom) || rawFrom.toUpperCase()
  const to = stationCode(rawTo) || rawTo.toUpperCase()

  if (!from || !to) {
    return res.status(400).json({
      ok: false,
      mode: 'invalid',
      errorClass: 'INVALID_INPUT',
      message: 'Provide both origin and destination station codes.',
      result: null
    })
  }

  try {
    const cached = await withCache('seat_avail_v2', { trainNo, from, to, classCode, quota, date, adults, children }, CACHE_TTL.TRAINS_SEARCH, async () => {
      return fetchTrainFareViaAdapter({ from, to, trainNo, classCode, quota, adults, children, date })
    })

    const out = cached.data
    if (!out?.ok) {
      return res.status(502).json({
        ok: false,
        mode: 'provider-error',
        errorClass: out?.errorClass || 'UPSTREAM_5XX',
        message: out?.message || 'Unable to fetch seat availability or fare right now.',
        attempts: out?.attempts || [],
        result: null
      })
    }

    const fetchedAt = out.provenance?.fetched_at || cached.cachedAt || new Date().toISOString()
    return res.status(200).json({
      ok: true,
      mode: 'live',
      provider: out.provenance?.provider || 'RailCore',
      source: out.provenance?.source || 'API',
      keyLabel: out.provenance?.keyLabel || null,
      fetched_at: fetchedAt,
      dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
      confidence: out.provenance?.confidence ?? (out.data?.hasLiveSeatCount ? 0.95 : 0.7),
      provenance: out.provenance,
      hasLiveSeatCount: Boolean(out.data?.hasLiveSeatCount),
      message: out.data?.availabilityNote || out.data?.text || 'Live seat availability loaded.',
      fromCache: Boolean(cached.fromCache),
      stale: Boolean(cached.stale),
      result: out.data
    })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      mode: 'provider-error',
      errorClass: 'UPSTREAM_5XX',
      message: err.message || 'Seat availability check failed.',
      result: null
    })
  }
}
