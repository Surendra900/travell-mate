/**
 * Unified Train Search API Handler (T1–T6, K4, U2, U3)
 * Ordered live failover: RailCore -> irctc-pnr-status -> RailRadar,
 * backed cleanly by local India_GTFS SQLite (`findDirectGtfsTrips`) explicitly labelled `SCHEDULED`.
 * Never conceals upstream failures as "no trains", never fills missing fares with slab guesses,
 * enforces strict boarding-relative dates, quota-partitioned cache keys, and canonical train-number fusion.
 */
import crypto from 'node:crypto'
import { prepareApiRequest, sanitizeInput, sanitizeLocationInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { searchTrainsViaAdapter } from '../../server/adapters/railAdapter.js'
import { findDirectGtfsTrips, findAlternateGtfsDates } from '../../server/services/gtfsService.js'
import { stationCodes } from './_rapidapiRail.js'
import { PROVENANCE } from '../../server/adapters/types.js'
import { todayInIndia, resolveTravelDate } from '../../server/services/routeEngine.js'
import {
  getAvailableTrainClasses,
  inferTrainOperator,
  normalizeTrainClassCode,
  pickDefaultClassForTrain
} from '../../server/services/trainClassCatalog.js'

const IRCTC_ARP_DAYS = 60

function normalizeTrainNumber(no = '') {
  const digits = String(no || '').replace(/\D/g, '')
  if (digits.length === 5) return digits
  return String(no || '').trim().toUpperCase()
}

function addDaysToIso(isoDate, deltaDays) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (Number(deltaDays) || 0)))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function daysBetweenIso(fromIso, toIso) {
  const f = Date.parse(`${fromIso}T00:00:00Z`)
  const t = Date.parse(`${toIso}T00:00:00Z`)
  if (!Number.isFinite(f) || !Number.isFinite(t)) return null
  return Math.round((t - f) / 86400000)
}

function mapNormalizedTrain(t = {}, preferredClass = '3A', travelDate = '', quota = 'GN', fallbackProvenance = null) {
  const trainNumber = String(t.trainNumber || '').trim()
  const trainName = String(t.trainName || '').trim()
  const rawClasses = Array.isArray(t.classes) ? t.classes : []
  const availabilitySummary = Array.isArray(t.availabilitySummary) ? t.availabilitySummary : []

  // Rule 4 & T4: NEVER fill missing direct-search train fares with distance-slab guesses.
  const availableClasses = getAvailableTrainClasses({
    trainNumber,
    trainName,
    trainType: t.trainType || '',
    distKm: t.distanceKm ?? null,
    liveClasses: rawClasses,
    availabilitySummary,
    includeEstimatedFares: false
  })
  const selectedClass = pickDefaultClassForTrain(availableClasses.map((c) => c.code), preferredClass)
  const matchedClass = availableClasses.find((c) => c.code === selectedClass) || availableClasses[0] || null

  const fareBandWarnings = availableClasses
    .filter((c) => c.fareValidation && c.fareValidation.inRange === false)
    .map((c) => c.fareValidation.warning)

  const arrRelOffset = Number.isFinite(Number(t.arrRelativeDayOffset))
    ? Math.max(0, Number(t.arrRelativeDayOffset))
    : (() => {
        const durMin = Number(t.durationMinutes)
        const depHm = String(t.departureTime || '').match(/^(\d{1,2}):(\d{2})/)
        if (!Number.isFinite(durMin) || !depHm) return 0
        return Math.max(0, Math.floor((Number(depHm[1]) * 60 + Number(depHm[2]) + durMin) / 1440))
      })()

  const depDate = t.depDate || travelDate || t.travelDate || null
  const arrDate = t.arrDate || (depDate ? addDaysToIso(depDate, arrRelOffset) : null)
  const depDisp = t.departureDisplay || t.departureTime || '--:--'
  const arrDisp = t.arrivalDisplay || (arrRelOffset > 0 && t.arrivalTime ? `${t.arrivalTime} (+${arrRelOffset}d)` : (t.arrivalTime || '--:--'))

  return {
    trainNumber,
    vehicleNumber: trainNumber,
    trainName: trainName || `Train ${trainNumber}`,
    extendedTrainName: t.extendedTrainName || null,
    vehicleName: trainName || `Train ${trainNumber}`,
    serviceName: `${trainName || `Train ${trainNumber}`} (${trainNumber})`.trim(),
    trainType: t.trainType || null,
    operator: t.operator || inferTrainOperator({ trainNumber, trainName }),
    trainOrigin: t.trainOrigin || null,
    trainDestination: t.trainDestination || null,
    stopsBetween: Array.isArray(t.stopsBetween) ? t.stopsBetween : [],
    fromStationCode: String(t.fromStationCode || '').toUpperCase(),
    toStationCode: String(t.toStationCode || '').toUpperCase(),
    fromName: t.fromName || t.fromStationCode,
    toName: t.toName || t.toStationCode,
    departureTime: t.departureTime || '--:--',
    arrivalTime: t.arrivalTime || '--:--',
    depDate,
    arrDate,
    arrRelativeDayOffset: arrRelOffset,
    departureDisplay: depDisp,
    arrivalDisplay: arrDisp,
    durationMinutes: t.durationMinutes ?? null,
    duration: t.duration || 'Not available from our sources',
    distanceKm: t.distanceKm ?? null,
    classes: rawClasses.length ? rawClasses : availableClasses.map((c) => c.code),
    availableClasses,
    selectedClass,
    quota,
    fare: matchedClass?.fare ?? null,
    estimatedFare: matchedClass?.fare ?? null,
    fareSource: matchedClass?.fareSource || 'UNAVAILABLE',
    fareBasis: matchedClass?.fareBasis || 'Not available from our sources',
    fareUpdatedAt: matchedClass?.lastUpdatedAt || t.provenance?.fetched_at || null,
    fareBandWarnings,
    runDays: t.runDays || {},
    runsOn: t.runsOn || 'Not available from our sources',
    availabilitySummary,
    availabilityStatus: matchedClass?.availabilityStatus || 'UNAVAILABLE',
    availabilityText: matchedClass?.availabilityText || 'Not available from our sources',
    availabilityNote: t.availabilityNote || 'Live search reflects provider response; verify confirmation prior to boarding.',
    source: t.source || 'API',
    sourceBadge: t.sourceBadge || PROVENANCE.LIVE,
    reconciledSources: Array.isArray(t.reconciledSources) ? t.reconciledSources : [t.source || 'API'],
    requiresLiveConfirmation: Boolean(t.requiresLiveConfirmation),
    provider: t.provider || fallbackProvenance?.provider || 'Rail Provider',
    provenance: t.provenance || fallbackProvenance || null
  }
}

function fuseLiveAndGtfsTrains(liveRoutes = [], gtfsRoutes = []) {
  const byNumber = new Map()
  for (const lr of liveRoutes) {
    const key = normalizeTrainNumber(lr.trainNumber)
    if (!key) continue
    byNumber.set(key, {
      ...lr,
      reconciledSources: [lr.provider || 'LIVE_API']
    })
  }

  for (const gr of gtfsRoutes) {
    const key = normalizeTrainNumber(gr.trainNumber)
    if (!key) continue
    const existing = byNumber.get(key)
    if (existing) {
      // Enrich live result with missing GTFS route metadata without overwriting live times/fares
      byNumber.set(key, {
        ...existing,
        trainOrigin: existing.trainOrigin || gr.trainOrigin || null,
        trainDestination: existing.trainDestination || gr.trainDestination || null,
        stopsBetween: (existing.stopsBetween && existing.stopsBetween.length) ? existing.stopsBetween : (gr.stopsBetween || []),
        runsOn: (existing.runsOn && existing.runsOn !== 'Not available from our sources' && existing.runsOn !== 'Check schedule')
          ? existing.runsOn
          : (gr.runsOn || existing.runsOn),
        runDays: Object.values(existing.runDays || {}).some(Boolean) ? existing.runDays : (gr.runDays || existing.runDays),
        reconciledSources: [...new Set([...(existing.reconciledSources || []), gr.provenance?.provider || 'India_GTFS'])]
      })
    } else {
      byNumber.set(key, {
        ...gr,
        reconciledSources: [gr.provenance?.provider || 'India_GTFS']
      })
    }
  }

  return [...byNumber.values()]
}

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 25 })) return

  const requestId = req.requestId || `tr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
  const rawFrom = sanitizeLocationInput(req.query.from || req.query.origin || '', 80)
  const rawTo = sanitizeLocationInput(req.query.to || req.query.destination || '', 80)
  const rawDate = sanitizeInput(req.query.date || '', 20)
  const date = resolveTravelDate(rawDate)
  const rawClass = sanitizeInput(req.query.classType || req.query.class || '3A', 30)
  const preferredClass = normalizeTrainClassCode(rawClass)
  const quota = sanitizeInput(req.query.quota || 'GN', 8).toUpperCase() || 'GN'
  const preferGtfs = req.query.source === 'gtfs'

  const today = todayInIndia()
  if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && date < today) {
    return res.status(400).json({
      ok: false,
      outcome: 'INVALID_INPUT',
      mode: 'invalid-date',
      errorClass: 'PAST_DATE',
      requestId,
      message: `Travel date ${date} is in the past (today in India is ${today}). Please choose today or a future date.`,
      routes: [],
      results: []
    })
  }

  const daysAhead = daysBetweenIso(today, date)
  const arpWindowExceeded = Number.isFinite(daysAhead) && daysAhead > IRCTC_ARP_DAYS
  const arpNotice = arpWindowExceeded
    ? `Selected date (${date}, ${daysAhead} days ahead) is beyond IRCTC's ${IRCTC_ARP_DAYS}-day Advance Reservation Period (ARP); live booking availability is not open yet.`
    : null

  const fromCodes = stationCodes(rawFrom)
  const toCodes = stationCodes(rawTo)
  const primaryFrom = fromCodes[0] || ''
  const primaryTo = toCodes[0] || ''

  if (!primaryFrom || !primaryTo) {
    return res.status(400).json({
      ok: false,
      outcome: 'INVALID_INPUT',
      mode: 'invalid',
      errorClass: 'INVALID_INPUT',
      requestId,
      message: `Unable to resolve station code for "${!primaryFrom ? rawFrom : rawTo}".`,
      routes: [],
      results: []
    })
  }

  const isExplicitFromStation = /\([A-Z0-9]{1,6}\)/i.test(rawFrom) || /^[A-Z0-9]{1,6}$/.test(rawFrom.trim()) || /\s+[A-Z]{2,5}$/.test(rawFrom.trim())
  const isExplicitToStation = /\([A-Z0-9]{1,6}\)/i.test(rawTo) || /^[A-Z0-9]{1,6}$/.test(rawTo.trim()) || /\s+[A-Z]{2,5}$/.test(rawTo.trim())
  const hasCityExpansion = (!isExplicitFromStation && fromCodes.length > 1) || (!isExplicitToStation && toCodes.length > 1)

  try {
    const cached = await withCache(
      'trains_search_v5',
      { from: primaryFrom, to: primaryTo, date, classCode: preferredClass, quota, preferGtfs, cityExpand: hasCityExpansion },
      CACHE_TTL.TRAINS_SEARCH,
      async () => {
        const gtfsOut = findDirectGtfsTrips({ from: rawFrom, to: rawTo, date, mode: 'rail', limit: 200 })

        let liveOut = preferGtfs
          ? { ok: false, errorClass: 'BYPASSED', message: 'GTFS-only mode requested', routes: [], attempts: [] }
          : await searchTrainsViaAdapter({ from: primaryFrom, to: primaryTo, date })

        // Expand top secondary terminal pair when user searched a multi-station city without picking one code
        const allLiveRaw = Array.isArray(liveOut?.routes) ? [...liveOut.routes] : []
        if (!preferGtfs && liveOut?.ok && hasCityExpansion) {
          const extraPairs = []
          for (const fc of fromCodes.slice(0, 2)) {
            for (const tc of toCodes.slice(0, 2)) {
              if (fc === primaryFrom && tc === primaryTo) continue
              extraPairs.push([fc, tc])
            }
          }
          for (const [fc, tc] of extraPairs.slice(0, 2)) {
            const sub = await searchTrainsViaAdapter({ from: fc, to: tc, date })
            if (sub?.ok && Array.isArray(sub.routes)) {
              allLiveRaw.push(...sub.routes)
            }
          }
        }

        const liveRoutes = (liveOut?.ok && allLiveRaw.length > 0)
          ? allLiveRaw.map((r) => mapNormalizedTrain(r, preferredClass, date, quota, liveOut?.provenance || null))
          : []
        let gtfsRoutes = (gtfsOut.ok && Array.isArray(gtfsOut.results))
          ? gtfsOut.results.map((r) => mapNormalizedTrain(r, preferredClass, date, quota, r.provenance || null))
          : []

        let mergedRoutes = fuseLiveAndGtfsTrains(liveRoutes, gtfsRoutes)
        let usedExpiredPattern = false
        if (mergedRoutes.length === 0) {
          const patternOut = findDirectGtfsTrips({ from: rawFrom, to: rawTo, date, mode: 'rail', allowExpiredPattern: true, limit: 40 })
          if (patternOut.ok && Array.isArray(patternOut.results) && patternOut.results.length > 0) {
            gtfsRoutes = patternOut.results.map((r) => ({
              ...mapNormalizedTrain(r, preferredClass, date, quota, r.provenance || null),
              patternOnly: true,
              calendarExpired: true,
              sourceBadge: 'PATTERN_ONLY',
              verificationWarning: `Weekday timetable pattern shown past feed end_date (${r.calendarEndDate || 'expired'}) — confirm live running status on IRCTC.`
            }))
            mergedRoutes = fuseLiveAndGtfsTrains(liveRoutes, gtfsRoutes)
            usedExpiredPattern = mergedRoutes.length > 0
          }
        }
        const alternateDates = mergedRoutes.length === 0
          ? findAlternateGtfsDates({ from: rawFrom, to: rawTo, date, mode: 'rail' })
          : []

        // Never cache upstream errors so transient 500s are not served later as HTTP 200
        const shouldSkipCache = !preferGtfs && !liveOut?.ok && !usedExpiredPattern

        return {
          _skipCache: shouldSkipCache,
          liveOut: { ...liveOut, routes: liveRoutes },
          gtfsAvailable: gtfsOut.available,
          usedExpiredPattern,
          liveRoutes,
          gtfsRoutes,
          mergedRoutes,
          alternateDates
        }
      }
    )

    const data = cached.data
    const liveOk = Boolean(data.liveOut?.ok)
    const routes = data.mergedRoutes || []

    // Strict 3-State Separation (T6 & Rule 3): Failure must NEVER look like empty
    if (!liveOk && routes.length === 0) {
      return res.status(502).json({
        ok: false,
        outcome: 'PROVIDER_ERROR',
        mode: 'provider-error',
        errorClass: data.liveOut?.errorClass || 'UPSTREAM_5XX',
        requestId,
        message: data.liveOut?.message || `Unable to retrieve trains between ${primaryFrom} and ${primaryTo}.`,
        attempts: data.liveOut?.attempts || [],
        arpWindowExceeded,
        arpNotice,
        routes: [],
        results: []
      })
    }

    const fetchedAt = data.liveOut?.fetched_at || routes[0]?.provenance?.fetched_at || cached.cachedAt || new Date().toISOString()

    // Case 2: Valid Empty (live provider confirmed 0 direct trains AND GTFS confirmed 0)
    if (liveOk && routes.length === 0) {
      const altList = data.alternateDates || []
      const altHint = altList.length
        ? ` Next active scheduled train dates: ${altList.map((a) => `${a.date} (${a.sampleTrain})`).join('; ')}.`
        : ''
      return res.status(200).json({
        ok: true,
        outcome: 'EMPTY_VALID',
        mode: 'empty-valid',
        requestId,
        provider: data.liveOut?.provider || 'Live Rail Provider',
        providerId: data.liveOut?.providerId || null,
        source: 'API',
        sourceBadge: PROVENANCE.LIVE,
        fetched_at: fetchedAt,
        dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
        fromStationCode: primaryFrom,
        toStationCode: primaryTo,
        fromCodes,
        toCodes,
        travelDate: date,
        quota,
        selectedClass: preferredClass,
        arpWindowExceeded,
        arpNotice,
        alternateDates: altList,
        message: `No direct trains run between ${primaryFrom} and ${primaryTo} on ${date}.${altHint}`,
        count: 0,
        routes: [],
        results: []
      })
    }

    const hasLiveRows = data.liveRoutes.length > 0
    const isScheduledOnly = !liveOk || !hasLiveRows
    const isReconciled = hasLiveRows && data.gtfsRoutes.length > 0
    const isPatternOnly = Boolean(data.usedExpiredPattern && !hasLiveRows)
    const outcome = !liveOk ? 'RESULTS_DEGRADED_TIMETABLE' : 'RESULTS'
    const mode = isScheduledOnly ? 'scheduled-gtfs' : (isReconciled ? 'reconciled' : 'live')
    const providerLabel = isPatternOnly
      ? 'India_GTFS Pattern Schedule (Feed Calendar Expired)'
      : (isScheduledOnly ? 'India_GTFS Local Timetable' : (data.liveOut?.provider || 'Live Rail Provider'))

    let message = `${routes.length} trains loaded from ${providerLabel} for ${primaryFrom} -> ${primaryTo} (${preferredClass}, ${quota}). Does not confirm Tatkal quota seats unless availability reports live CNF.`
    if (!liveOk && data.liveOut?.message) {
      message = `Live rail API error (${data.liveOut.errorClass || 'UPSTREAM_ERROR'}): ${data.liveOut.message}. Showing ${routes.length} scheduled trains from India_GTFS${isPatternOnly ? ' (weekday pattern beyond feed end date)' : ''} — does not confirm Tatkal quota seats; confirm live running status & seats on IRCTC.`
    }

    return res.status(200).json({
      ok: true,
      outcome,
      mode,
      requestId,
      provider: providerLabel,
      providerId: isScheduledOnly ? 'india-gtfs' : (data.liveOut?.providerId || 'india-gtfs'),
      source: isScheduledOnly ? 'GTFS_STATIC' : 'API',
      sourceBadge: isPatternOnly ? 'PATTERN_ONLY' : (isScheduledOnly ? 'SCHEDULED' : PROVENANCE.LIVE),
      keyLabel: isScheduledOnly ? 'local_gtfs_sqlite' : (data.liveOut?.keyLabel || null),
      fetched_at: fetchedAt,
      dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
      confidence: isScheduledOnly ? 0.85 : (data.liveOut?.confidence ?? 0.94),
      provenance: data.liveOut?.provenance || routes[0]?.provenance || null,
      liveProviderFailed: !liveOk,
      liveProviderError: !liveOk ? {
        errorClass: data.liveOut?.errorClass,
        message: data.liveOut?.message,
        requestId,
        attempts: data.liveOut?.attempts || []
      } : null,
      arpWindowExceeded,
      arpNotice,
      fromStationCode: primaryFrom,
      toStationCode: primaryTo,
      fromCodes,
      toCodes,
      travelDate: date,
      quota,
      selectedClass: preferredClass,
      fromCache: Boolean(cached.fromCache),
      stale: Boolean(cached.stale),
      coalesced: Boolean(cached.coalesced),
      lastUpdated: fetchedAt,
      message,
      count: routes.length,
      routes,
      results: routes
    })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      outcome: 'PROVIDER_ERROR',
      mode: 'provider-error',
      errorClass: 'UPSTREAM_5XX',
      requestId,
      message: err.message || 'Train search request failed.',
      routes: [],
      results: []
    })
  }
}
