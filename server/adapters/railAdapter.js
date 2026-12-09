/**
 * Multi-Provider Rail Adapter with Ordered Failover, Error Classification & Provenance (K4, K5, U2)
 * Ordered capabilities:
 *   - Search: railcore -> irctc-pnr-status -> railradar
 *   - Live Station Board: railcore -> irctc-pnr-status -> railradar
 *   - Fare / Seat Availability: railcore (/availability/seats) -> irctc-pnr-status (/fare)
 *   - Live Train Status: irctc-pnr-status -> railcore -> railradar
 *   - Autocomplete: railradar -> irctc-pnr-status
 * Never parallelizes redundant paid calls across providers; max 3 upstream attempts per request.
 */
import { getServerConfig } from '../config/envConfig.js'
import { getFeatureFlags } from '../config/featureFlags.js'
import { executeWithFailover, ERROR_CLASS, getTestFetchTag } from './failoverManager.js'
import { PROVENANCE } from './types.js'
import { withCache, CACHE_TTL } from '../../api/_cache.js'

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function parseRunningDaysText(runningDays, runsOn) {
  const result = { Sun: false, Mon: false, Tue: false, Wed: false, Thu: false, Fri: false, Sat: false }
  if (Array.isArray(runningDays)) {
    for (const d of runningDays) {
      const idx = DAY_NAMES.findIndex((n) => String(d).toLowerCase().startsWith(n.toLowerCase()))
      if (idx >= 0) result[DAY_NAMES[idx]] = true
      else {
        const num = Number(d)
        if (num >= 0 && num <= 6) result[DAY_NAMES[num]] = true
      }
    }
  } else if (typeof runningDays === 'number') {
    // Bitmask (bit 0 = Mon..bit 6 = Sun or Sun..Sat)
    for (let i = 0; i < 7; i++) {
      if ((runningDays >> i) & 1) result[DAY_NAMES[(i + 1) % 7]] = true
    }
  } else if (runningDays && typeof runningDays === 'object') {
    for (const [k, v] of Object.entries(runningDays)) {
      const idx = DAY_NAMES.findIndex((n) => k.toLowerCase().startsWith(n.toLowerCase()))
      if (idx >= 0 && (v === true || v === 1 || String(v).toUpperCase() === 'Y')) result[DAY_NAMES[idx]] = true
    }
  } else if (typeof runningDays === 'string') {
    const clean = runningDays.trim()
    if (/^[01YNyn]{7}$/.test(clean)) {
      for (let i = 0; i < 7; i++) {
        if (clean[i] === '1' || clean[i].toUpperCase() === 'Y') result[DAY_NAMES[i]] = true
      }
    } else if (/daily/i.test(clean)) {
      DAY_NAMES.forEach((d) => { result[d] = true })
    } else {
      DAY_NAMES.forEach((d, idx) => {
        if (clean.toLowerCase().includes(d.toLowerCase()) || clean.toLowerCase().includes(DAY_FULL[idx].toLowerCase())) {
          result[d] = true
        }
      })
    }
  }

  if (typeof runsOn === 'string' && !Object.values(result).some(Boolean)) {
    const clean = runsOn.trim()
    if (/daily/i.test(clean)) DAY_NAMES.forEach((d) => { result[d] = true })
    else {
      DAY_NAMES.forEach((d) => {
        if (clean.toLowerCase().includes(d.toLowerCase())) result[d] = true
      })
    }
  }

  const activeDays = DAY_NAMES.filter((d) => result[d])
  return {
    map: result,
    activeDays,
    runsOnText: activeDays.length === 7 ? 'Daily' : (activeDays.length ? activeDays.join(', ') : (typeof runsOn === 'string' ? runsOn : 'Check schedule'))
  }
}

export function getRailConfig() {
  const cfg = getServerConfig()
  const pnrPrimary = cfg.pools.irctcPnrStatus[0] || null
  const railcorePrimary = cfg.pools.railcore[0] || null
  const railradarPrimary = cfg.pools.railradar[0] || null
  const railkitPrimary = cfg.pools.railkit[0] || null

  return {
    providerFlag: cfg.flags.railProvider,
    dailyBudget: cfg.budgets.railDaily,
    configured: Boolean(railcorePrimary || pnrPrimary || railradarPrimary || railkitPrimary),
    pnrStatusProvider: {
      configured: Boolean(pnrPrimary?.value),
      key: pnrPrimary?.value || '',
      keyLabel: pnrPrimary?.keyLabel || null,
      host: cfg.endpoints.pnrHost,
      baseUrl: `https://${cfg.endpoints.pnrHost}`,
      endpoint: cfg.endpoints.pnrEndpoint
    },
    railcore: {
      configured: Boolean(railcorePrimary?.value),
      keyCount: cfg.pools.railcore.length,
      baseUrl: cfg.endpoints.railcoreBaseUrl
    },
    railradar: {
      configured: Boolean(railradarPrimary?.value),
      baseUrl: cfg.endpoints.railradarBaseUrl
    },
    railkit: {
      configured: Boolean(railkitPrimary?.value),
      requiresSdk: true
    },
    pools: {
      railcore: cfg.pools.railcore,
      irctcPnrStatus: cfg.pools.irctcPnrStatus,
      railradar: cfg.pools.railradar,
      railkit: cfg.pools.railkit
    }
  }
}

function toIsoDate(dateStr = '') {
  const raw = String(dateStr || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const dmy = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/)
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

function toDmyDate(dateStr = '') {
  const iso = toIsoDate(dateStr)
  const [y, m, d] = iso.split('-')
  return `${d}-${m}-${y}`
}

function formatDurationMinutes(mins) {
  const n = Number(mins)
  if (!Number.isFinite(n) || n <= 0) return null
  const h = Math.floor(n / 60)
  const m = Math.round(n % 60)
  return `${h}h ${m}m`
}

export function parseDurationMinutes(dep = '', arr = '', explicitMinutes = null, dayOffsetDelta = 0) {
  if (Number.isFinite(Number(explicitMinutes)) && Number(explicitMinutes) > 0) return Number(explicitMinutes)
  const parseHm = (s) => {
    const m = String(s || '').match(/(\d{1,2}):(\d{2})/)
    return m ? Number(m[1]) * 60 + Number(m[2]) : null
  }
  const dMin = parseHm(dep)
  const aMin = parseHm(arr)
  if (dMin === null || aMin === null) return null
  const delta = Math.max(0, Number(dayOffsetDelta) || 0)
  let diff = (aMin - dMin) + delta * 1440
  if (diff <= 0) diff += 1440
  return diff
}

function isIsoDateRunningInMap(runDaysMap, isoDate) {
  if (!isoDate || !runDaysMap || !Object.values(runDaysMap).some(Boolean)) return true
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return true
  const dow = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()
  const key = DAY_NAMES[dow]
  return Boolean(runDaysMap[key])
}

export function normalizePnrHostBetweenTrain(rawTrain = {}, requestedFrom = '', requestedTo = '', isoDate = '') {
  const trainNo = String(rawTrain.train_number || rawTrain.trainNumber || rawTrain.train_no || rawTrain.number || '').trim()
  const trainName = String(rawTrain.train_name || rawTrain.trainName || rawTrain.name || `Train ${trainNo}`).trim()
  const fromCode = String(rawTrain.from_station_code || rawTrain.from || rawTrain.source || requestedFrom || '').toUpperCase()
  const toCode = String(rawTrain.to_station_code || rawTrain.to || rawTrain.destination || requestedTo || '').toUpperCase()
  const depTime = String(rawTrain.from_std || rawTrain.departure_time || rawTrain.departure || rawTrain.std || '--:--').slice(0, 5)
  const arrTime = String(rawTrain.to_sta || rawTrain.arrival_time || rawTrain.arrival || rawTrain.sta || '--:--').slice(0, 5)
  const durMin = parseDurationMinutes(depTime, arrTime, rawTrain.duration_minutes || rawTrain.durationMinutes)
  const parsedDays = parseRunningDaysText(rawTrain.run_days || rawTrain.running_days || rawTrain.runDays, rawTrain.runs_on || rawTrain.runsOn)
  const classes = Array.isArray(rawTrain.class_type || rawTrain.classes)
    ? (rawTrain.class_type || rawTrain.classes)
    : (typeof rawTrain.classes === 'string' ? rawTrain.classes.split(/[,\s]+/).filter(Boolean) : [])

  return {
    trainNumber: trainNo,
    trainName,
    fromStationCode: fromCode,
    toStationCode: toCode,
    fromName: rawTrain.from_station_name || rawTrain.fromName || fromCode,
    toName: rawTrain.to_station_name || rawTrain.toName || toCode,
    departureTime: depTime,
    arrivalTime: arrTime,
    durationMinutes: durMin,
    duration: rawTrain.duration || formatDurationMinutes(durMin) || 'Schedule',
    distanceKm: Number(rawTrain.distance || rawTrain.distance_km) || null,
    classes,
    runDays: parsedDays.map,
    runsOn: parsedDays.runsOnText,
    travelDate: isoDate || null,
    availabilitySummary: Array.isArray(rawTrain.availability_summary) ? rawTrain.availability_summary : [],
    provider: 'RapidAPI IRCTC PNR Status',
    source: 'API',
    sourceBadge: PROVENANCE.LIVE
  }
}

async function fetchJsonSafe(url, headers = {}, timeoutMs = 12_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { headers, signal: controller.signal, cache: 'no-store' })
    const text = await res.text()
    let payload = null
    try { payload = JSON.parse(text) } catch {}
    return { httpStatus: res.status, ok: res.ok, payload, text, headers: res.headers }
  } finally {
    clearTimeout(timer)
  }
}

function normalizeRailCoreTrain(t = {}, requestedFrom, requestedTo, isoDate) {
  const dep = String(t.departure_time || '--:--').slice(0, 5)
  const arr = String(t.arrival_time || '--:--').slice(0, 5)
  const dayDelta = Number(t.day_count ?? t.arrival_day_offset ?? t.day_offset ?? 0) || 0
  const durMin = parseDurationMinutes(dep, arr, t.duration_minutes, dayDelta)
  const arrRelOffset = durMin !== null
    ? Math.floor(((Number(dep.split(':')[0] || 0) * 60 + Number(dep.split(':')[1] || 0)) + durMin) / 1440)
    : dayDelta
  const parsedDays = parseRunningDaysText(t.running_days || t.run_days)
  const avail = Array.isArray(t.availability_summary) ? t.availability_summary : []

  return {
    trainNumber: String(t.train_number || '').trim(),
    trainName: String(t.train_name || '').trim(),
    extendedTrainName: t.extended_train_name || null,
    trainType: t.train_type || t.trainType || null,
    trainOrigin: t.origin_station_code ? { code: String(t.origin_station_code).toUpperCase(), name: t.origin_station_name || t.origin_station_code } : null,
    trainDestination: t.destination_station_code ? { code: String(t.destination_station_code).toUpperCase(), name: t.destination_station_name || t.destination_station_code } : null,
    fromStationCode: String(t.from_station_code || requestedFrom || '').toUpperCase(),
    toStationCode: String(t.to_station_code || requestedTo || '').toUpperCase(),
    fromName: t.from_station_name || t.from_station_code || requestedFrom,
    toName: t.to_station_name || t.to_station_code || requestedTo,
    departureTime: dep,
    arrivalTime: arr,
    depDate: isoDate || null,
    arrDate: isoDate && Number.isFinite(arrRelOffset)
      ? (() => {
          const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})$/)
          if (!m) return null
          const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + arrRelOffset))
          return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
        })()
      : null,
    arrRelativeDayOffset: arrRelOffset,
    departureDisplay: dep,
    arrivalDisplay: arrRelOffset > 0 ? `${arr} (+${arrRelOffset}d)` : arr,
    durationMinutes: durMin,
    duration: formatDurationMinutes(durMin) || 'Schedule',
    distanceKm: Number(t.distance_km) || null,
    classes: Array.isArray(t.classes) ? t.classes : [],
    runDays: parsedDays.map,
    runsOn: parsedDays.runsOnText,
    travelDate: isoDate || null,
    availabilitySummary: avail.map((a) => ({
      classCode: a.class_code || a.classCode,
      status: a.status,
      text: a.text || a.status,
      fare: Number(a.fare) || null,
      confidence: a.confidence ?? null,
      lastUpdatedAt: a.last_updated_at || null
    })),
    provider: 'RailCore',
    source: 'API',
    sourceBadge: avail.length ? PROVENANCE.LIVE : 'LIVE_SCHEDULE'
  }
}

function normalizeRailRadarTrain(item = {}, requestedFrom, requestedTo, isoDate) {
  const tr = item.train || {}
  const fr = item.from || {}
  const to = item.to || {}
  const dep = String(fr.departure || '--:--').slice(0, 5)
  const arr = String(to.arrival || '--:--').slice(0, 5)
  const durMin = parseDurationMinutes(dep, arr, item.duration)
  const parsedDays = parseRunningDaysText(tr.runDays ?? tr.runningDaysBitmap)

  return {
    trainNumber: String(tr.number || '').trim(),
    trainName: String(tr.name || '').trim(),
    trainType: tr.type || null,
    fromStationCode: String(fr.code || requestedFrom || '').toUpperCase(),
    toStationCode: String(to.code || requestedTo || '').toUpperCase(),
    fromName: fr.code || requestedFrom,
    toName: to.code || requestedTo,
    departureTime: dep,
    arrivalTime: arr,
    durationMinutes: durMin,
    duration: formatDurationMinutes(durMin) || 'Schedule',
    distanceKm: Number(item.distance) || null,
    classes: [],
    runDays: parsedDays.map,
    runsOn: parsedDays.runsOnText,
    travelDate: isoDate || null,
    availabilitySummary: [],
    availabilityNote: 'Schedule and running days from RailRadar; verify live seats on IRCTC/RailCore.',
    provider: 'RailRadar',
    source: 'API',
    sourceBadge: PROVENANCE.TIMETABLE
  }
}

function buildRailSearchCandidates(cfg) {
  const flag = cfg.flags.railProvider
  const rcBase = cfg.endpoints.railcoreBaseUrl
  const rrBase = cfg.endpoints.railradarBaseUrl
  const pnrHost = cfg.endpoints.pnrHost

  const groups = {
    railcore: cfg.pools.railcore.map((k) => ({ ...k, providerName: 'RailCore', baseUrl: rcBase })),
    'irctc-pnr-status': cfg.pools.irctcPnrStatus.map((k) => ({ ...k, providerName: 'RapidAPI IRCTC PNR Status', host: pnrHost, baseUrl: `https://${pnrHost}` })),
    railradar: cfg.pools.railradar.map((k) => ({ ...k, providerName: 'RailRadar', baseUrl: rrBase }))
  }

  if (flag !== 'auto' && groups[flag]) {
    return groups[flag]
  }
  if (flag === 'timetable') return []
  return [...groups.railcore, ...groups['irctc-pnr-status'], ...groups.railradar]
}

export async function searchTrainsViaAdapter({ from, to, date, isBackgroundPoll = false, skipCache = false }) {
  const cfg = getServerConfig()
  const flags = getFeatureFlags()
  const fromCode = String(from || '').trim().toUpperCase()
  const toCode = String(to || '').trim().toUpperCase()
  const isoDate = toIsoDate(date)
  const dmyDate = toDmyDate(isoDate)

  const candidates = buildRailSearchCandidates(cfg)
  if (!candidates.length) {
    return {
      ok: false,
      errorClass: ERROR_CLASS.INVALID_KEY,
      message: 'No active live rail API providers configured.',
      routes: [],
      attempts: []
    }
  }

  const runLiveLookup = async () => {
    const outcome = await executeWithFailover({
    capability: 'rail_search',
    coalesceKey: `rail_search:${fromCode}:${toCode}:${isoDate}`,
    candidates,
    maxAttempts: 3,
    isBackgroundPoll,
    invoke: async (cand) => {
      if (cand.providerId === 'railcore') {
        const url = `${cand.baseUrl}/routes/trains?from=${encodeURIComponent(fromCode)}&to=${encodeURIComponent(toCode)}&date=${encodeURIComponent(isoDate)}`
        const r = await fetchJsonSafe(url, { 'X-RailCore-Key': cand.value, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        const trains = r.payload?.data?.trains
        if (!Array.isArray(trains)) return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'RailCore returned malformed trains payload', headers: r.headers }
        if (trains.length === 0) return { ok: true, isEmptyValid: true, data: [], message: `No direct trains between ${fromCode} and ${toCode} on ${isoDate}.`, headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: trains.map((t) => normalizeRailCoreTrain(t, fromCode, toCode, isoDate)) }
      }

      if (cand.providerId === 'irctc-pnr-status') {
        const url = `${cand.baseUrl}/between/${encodeURIComponent(fromCode)}/${encodeURIComponent(toCode)}?date=${encodeURIComponent(dmyDate)}`
        const r = await fetchJsonSafe(url, { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }, 14_000)
        if (!r.ok) return r
        if (r.payload?.success === false || r.payload?.status === false) {
          const msg = String(r.payload?.message || 'RapidAPI IRCTC returned failure')
          return { ok: false, httpStatus: 502, payload: r.payload, errorMessage: msg, headers: r.headers }
        }
        const rows = Array.isArray(r.payload?.data) ? r.payload.data : (Array.isArray(r.payload?.trains) ? r.payload.trains : null)
        if (!rows) return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'irctc-pnr-status returned unexpected trains format', headers: r.headers }
        if (rows.length === 0) return { ok: true, isEmptyValid: true, data: [], message: `No direct trains between ${fromCode} and ${toCode}.`, headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: rows.map((t) => normalizePnrHostBetweenTrain(t, fromCode, toCode, isoDate)) }
      }

      if (cand.providerId === 'railradar') {
        const url = `${cand.baseUrl}/v1/trains/between/${encodeURIComponent(fromCode)}/${encodeURIComponent(toCode)}`
        const r = await fetchJsonSafe(url, { Authorization: `Bearer ${cand.value}`, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        const rows = r.payload?.data?.trains
        if (!Array.isArray(rows)) return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'RailRadar returned malformed trains array', headers: r.headers }
        if (rows.length === 0) return { ok: true, isEmptyValid: true, data: [], message: `No direct trains between ${fromCode} and ${toCode}.`, headers: r.headers }
        const normalized = rows
          .map((t) => normalizeRailRadarTrain(t, fromCode, toCode, isoDate))
          .filter((t) => isIsoDateRunningInMap(t.runDays, isoDate))
        if (normalized.length === 0) {
          return { ok: true, isEmptyValid: true, data: [], message: `No direct RailRadar trains run between ${fromCode} and ${toCode} on ${isoDate}.`, headers: r.headers }
        }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: normalized }
      }

      return { ok: false, httpStatus: 500, errorMessage: `Unsupported rail provider ${cand.providerId}` }
    }
  })

    if (!outcome.ok) {
      return {
        ok: false,
        _skipCache: true,
        errorClass: outcome.errorClass,
        message: outcome.message,
        routes: [],
        attempts: outcome.attempts,
        provenance: null
      }
    }

    return {
      ok: true,
      isEmptyValid: outcome.isEmptyValid,
      routes: Array.isArray(outcome.data) ? outcome.data : [],
      provider: outcome.provenance.provider,
      providerId: outcome.provenance.providerId,
      keyLabel: outcome.provenance.keyLabel,
      source: outcome.provenance.source,
      fetched_at: outcome.provenance.fetched_at,
      dataAgeMs: outcome.provenance.dataAgeMs,
      confidence: outcome.provenance.confidence,
      provenance: outcome.provenance,
      lastUpdated: outcome.provenance.fetched_at,
      message: outcome.message,
      attempts: outcome.attempts
    }
  }

  if (flags.enableInnerAdapterCache && !skipCache) {
    const cached = await withCache(
      'rail_search_v1',
      { from: fromCode, to: toCode, date: isoDate, ft: getTestFetchTag() },
      CACHE_TTL.TRAINS_SEARCH,
      runLiveLookup
    )
    const payload = cached?.data || {}
    const { _skipCache, ...clean } = payload
    return { ...clean, fromInnerCache: Boolean(cached?.fromCache) }
  }

  const fresh = await runLiveLookup()
  const { _skipCache, ...clean } = fresh
  return clean
}

export async function fetchTrainFareViaAdapter({ from, to, trainNo = '', classCode = '3A', quota = 'GN', adults = 1, children = 0, date = '', skipCache = false }) {
  const cfg = getServerConfig()
  const flags = getFeatureFlags()
  const fromCode = String(from || '').trim().toUpperCase()
  const toCode = String(to || '').trim().toUpperCase()
  const isoDate = date ? toIsoDate(date) : toIsoDate()

  // Ordered chain: RailCore live /availability/seats -> irctc-pnr-status /fare (note: RailRadar /seats is 403 WRONG_PLAN on free tier)
  const candidates = [
    ...(trainNo ? cfg.pools.railcore.map((k) => ({ ...k, providerName: 'RailCore', baseUrl: cfg.endpoints.railcoreBaseUrl })) : []),
    ...cfg.pools.irctcPnrStatus.map((k) => ({ ...k, providerName: 'RapidAPI IRCTC PNR Status', host: cfg.endpoints.pnrHost, baseUrl: `https://${cfg.endpoints.pnrHost}` }))
  ]

  if (!candidates.length) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'No seat availability or fare provider configured.', attempts: [] }
  }

  const runLiveAvail = async () => {
    const out = await executeWithFailover({
    capability: 'rail_availability',
    coalesceKey: `rail_avail:${trainNo}:${fromCode}:${toCode}:${isoDate}:${classCode}:${quota}`,
    candidates,
    maxAttempts: 2,
    invoke: async (cand) => {
      if (cand.providerId === 'railcore') {
        const cls = String(classCode || '3A').toUpperCase()
        const qta = String(quota || 'GN').toUpperCase()
        const url = `${cand.baseUrl}/availability/seats?train_number=${encodeURIComponent(trainNo)}&from=${encodeURIComponent(fromCode)}&to=${encodeURIComponent(toCode)}&date=${encodeURIComponent(isoDate)}&class=${encodeURIComponent(cls)}&quota=${encodeURIComponent(qta)}`
        const r = await fetchJsonSafe(url, { 'X-RailCore-Key': cand.value, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        const d = r.payload?.data
        if (!d || r.payload?.success === false) return { ok: false, httpStatus: 502, errorMessage: r.payload?.message || 'RailCore availability unavailable', headers: r.headers }
        return {
          ok: true,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: {
            trainNumber: d.train_number || trainNo,
            fromStationCode: d.from_station_code || fromCode,
            toStationCode: d.to_station_code || toCode,
            classCode: d.class_code || cls,
            quota: d.quota || qta,
            date: d.date || isoDate,
            status: d.status || d.current_status || d.availability_status || null,
            text: d.text || d.availability_text || d.status || 'Live status fetched',
            fare: Number(d.fare || d.total_fare) || null,
            prediction: d.prediction || d.confirmation_probability || null,
            hasLiveSeatCount: true,
            lastUpdatedAt: d.last_updated_at || new Date().toISOString()
          }
        }
      }

      if (cand.providerId === 'irctc-pnr-status') {
        const params = new URLSearchParams({
          from: fromCode,
          to: toCode,
          class: String(classCode || '3A').toUpperCase(),
          quota: String(quota || 'GN').toUpperCase(),
          date: isoDate,
          adults: String(adults),
          children: String(children)
        })
        if (trainNo) params.set('trainNumber', trainNo)
        const url = `${cand.baseUrl}/fare?${params.toString()}`
        const r = await fetchJsonSafe(url, { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        if (r.payload?.success === false) return { ok: false, httpStatus: 502, errorMessage: r.payload?.message || 'Fare lookup failed', headers: r.headers }
        return {
          ok: true,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: {
            trainNumber: trainNo || null,
            fromStationCode: fromCode,
            toStationCode: toCode,
            classCode: classCode || null,
            quota,
            fares: r.payload?.data || r.payload,
            hasLiveSeatCount: false,
            availabilityNote: 'Fare estimate only — live WL/RAC berth count requires RailCore or IRCTC.'
          }
        }
      }

      return { ok: false, httpStatus: 500, errorMessage: `Unsupported availability provider ${cand.providerId}` }
    }
  })
    return out?.ok ? out : { ...out, _skipCache: true }
  }

  if (flags.enableInnerAdapterCache && !skipCache) {
    const cached = await withCache(
      'rail_avail_v1',
      { trainNo, from: fromCode, to: toCode, date: isoDate, classCode: String(classCode || '3A').toUpperCase(), quota: String(quota || 'GN').toUpperCase(), adults, children, ft: getTestFetchTag() },
      CACHE_TTL.SEAT_AVAILABILITY,
      runLiveAvail
    )
    const { _skipCache, ...clean } = cached?.data || {}
    return { ...clean, fromInnerCache: Boolean(cached?.fromCache) }
  }
  const fresh = await runLiveAvail()
  const { _skipCache, ...clean } = fresh
  return clean
}

export async function fetchLiveStationBoardViaAdapter({ stationCode, windowHours = 4 }) {
  const cfg = getServerConfig()
  const code = String(stationCode || '').trim().toUpperCase()
  const candidates = [
    ...cfg.pools.railcore.map((k) => ({ ...k, providerName: 'RailCore', baseUrl: cfg.endpoints.railcoreBaseUrl })),
    ...cfg.pools.irctcPnrStatus.map((k) => ({ ...k, providerName: 'RapidAPI IRCTC PNR Status', host: cfg.endpoints.pnrHost, baseUrl: `https://${cfg.endpoints.pnrHost}` }))
  ]

  if (!candidates.length) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'No live station board provider configured.', attempts: [] }
  }

  return executeWithFailover({
    capability: 'rail_live_station',
    coalesceKey: `live_station:${code}:${windowHours}`,
    candidates,
    maxAttempts: 2,
    invoke: async (cand) => {
      if (cand.providerId === 'railcore') {
        const url = `${cand.baseUrl}/stations/${encodeURIComponent(code)}/live?window_hours=${encodeURIComponent(windowHours)}`
        const r = await fetchJsonSafe(url, { 'X-RailCore-Key': cand.value, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        const trains = r.payload?.data?.trains
        if (!Array.isArray(trains)) return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'Malformed RailCore live station response', headers: r.headers }
        if (trains.length === 0) return { ok: true, isEmptyValid: true, data: [], message: `No trains scheduled at ${code} in next ${windowHours}h.`, headers: r.headers }
        return {
          ok: true,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: trains.map((t) => ({
            trainNumber: String(t.train_number || ''),
            trainName: String(t.train_name || ''),
            scheduledDeparture: t.scheduled_departure || null,
            estimatedDeparture: t.estimated_departure || null,
            platformNumber: t.platform_number || null,
            delayMinutes: Number.isFinite(Number(t.departure_delay_minutes)) ? Number(t.departure_delay_minutes) : null,
            status: t.status || 'scheduled',
            cancelled: Boolean(t.cancellation),
            lastReportedAt: t.last_reported_at || null
          }))
        }
      }

      if (cand.providerId === 'irctc-pnr-status') {
        const url = `${cand.baseUrl}/station/${encodeURIComponent(code)}/trains?hours=${encodeURIComponent(windowHours)}`
        const r = await fetchJsonSafe(url, { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        if (r.payload?.success === false) {
          return { ok: false, httpStatus: 502, payload: r.payload, errorMessage: r.payload?.message || 'Live station lookup failed', headers: r.headers }
        }
        const rows = Array.isArray(r.payload?.data) ? r.payload.data : []
        if (rows.length === 0) return { ok: true, isEmptyValid: true, data: [], headers: r.headers }
        return {
          ok: true,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: rows.map((t) => ({
            trainNumber: String(t.train_number || t.trainNo || ''),
            trainName: String(t.train_name || t.trainName || ''),
            scheduledDeparture: t.scheduled_departure || t.std || null,
            estimatedDeparture: t.estimated_departure || t.etd || null,
            platformNumber: t.platform || null,
            delayMinutes: Number.isFinite(Number(t.delay_minutes)) ? Number(t.delay_minutes) : null,
            status: t.status || 'live',
            cancelled: Boolean(t.cancelled)
          }))
        }
      }

      return { ok: false, httpStatus: 500, errorMessage: 'Unsupported provider' }
    }
  })
}

export async function fetchLiveTrainStatusViaAdapter({ trainNo, from = '' }) {
  const cfg = getServerConfig()
  const num = String(trainNo || '').replace(/\D/g, '')
  const candidates = [
    ...cfg.pools.irctcPnrStatus.map((k) => ({ ...k, providerName: 'RapidAPI IRCTC PNR Status', host: cfg.endpoints.pnrHost, baseUrl: `https://${cfg.endpoints.pnrHost}` })),
    ...cfg.pools.railcore.map((k) => ({ ...k, providerName: 'RailCore', baseUrl: cfg.endpoints.railcoreBaseUrl }))
  ]

  if (!candidates.length) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'No live train running-status provider configured.', attempts: [] }
  }

  return executeWithFailover({
    capability: 'rail_live_status',
    coalesceKey: `live_train:${num}:${from}`,
    candidates,
    maxAttempts: 2,
    invoke: async (cand) => {
      if (cand.providerId === 'irctc-pnr-status') {
        const url = `${cand.baseUrl}/live-train/${encodeURIComponent(num)}/status${from ? `?from=${encodeURIComponent(from)}` : ''}`
        const r = await fetchJsonSafe(url, { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        if (r.payload?.success === false) return { ok: false, httpStatus: 502, errorMessage: r.payload?.message || 'Live status unavailable', headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: r.payload?.data || r.payload }
      }
      if (cand.providerId === 'railcore') {
        const url = `${cand.baseUrl}/trains/${encodeURIComponent(num)}/live`
        const r = await fetchJsonSafe(url, { 'X-RailCore-Key': cand.value, Accept: 'application/json' }, 12_000)
        if (!r.ok) return r
        if (r.payload?.success === false) return { ok: false, httpStatus: 502, errorMessage: r.payload?.message || 'RailCore train status unavailable', headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: r.payload?.data || r.payload }
      }
      return { ok: false, httpStatus: 500, errorMessage: 'Unsupported status provider' }
    }
  })
}

export async function fetchTrainScheduleViaAdapter({ trainNo }) {
  const cfg = getServerConfig()
  const num = String(trainNo || '').replace(/\D/g, '')
  const candidates = [
    ...cfg.pools.railcore.map((k) => ({ ...k, providerName: 'RailCore', baseUrl: cfg.endpoints.railcoreBaseUrl })),
    ...cfg.pools.irctcPnrStatus.map((k) => ({ ...k, providerName: 'RapidAPI IRCTC PNR Status', host: cfg.endpoints.pnrHost, baseUrl: `https://${cfg.endpoints.pnrHost}` })),
    ...cfg.pools.railradar.map((k) => ({ ...k, providerName: 'RailRadar', baseUrl: cfg.endpoints.railradarBaseUrl }))
  ]

  if (!candidates.length) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'No schedule provider configured.', attempts: [] }
  }

  return executeWithFailover({
    capability: 'rail_schedule',
    coalesceKey: `rail_schedule:${num}`,
    candidates,
    maxAttempts: 2,
    invoke: async (cand) => {
      if (cand.providerId === 'railcore') {
        const r = await fetchJsonSafe(`${cand.baseUrl}/trains/${encodeURIComponent(num)}/schedule`, { 'X-RailCore-Key': cand.value, Accept: 'application/json' }, 12_000)
        if (!r.ok || r.payload?.success === false) return { ok: false, httpStatus: r.httpStatus || 502, errorMessage: r.payload?.message || 'Schedule error', headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: r.payload?.data || r.payload }
      }
      if (cand.providerId === 'irctc-pnr-status') {
        const r = await fetchJsonSafe(`${cand.baseUrl}/schedule/${encodeURIComponent(num)}`, { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }, 12_000)
        if (!r.ok || r.payload?.success === false) return { ok: false, httpStatus: r.httpStatus || 502, errorMessage: r.payload?.message || 'Schedule error', headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: r.payload?.data || r.payload }
      }
      if (cand.providerId === 'railradar') {
        const r = await fetchJsonSafe(`${cand.baseUrl}/v1/trains/${encodeURIComponent(num)}`, { Authorization: `Bearer ${cand.value}`, Accept: 'application/json' }, 12_000)
        if (!r.ok || r.payload?.success === false) return { ok: false, httpStatus: r.httpStatus || 502, errorMessage: r.payload?.message || 'Schedule error', headers: r.headers }
        return { ok: true, httpStatus: r.httpStatus, headers: r.headers, data: r.payload?.data || r.payload }
      }
      return { ok: false, httpStatus: 500, errorMessage: 'Unsupported schedule provider' }
    }
  })
}

export async function fetchStationAutocompleteViaAdapter({ query, limit = 15 }) {
  const cfg = getServerConfig()
  const clean = String(query || '').trim()
  if (!clean) return { ok: true, isEmptyValid: true, data: [], attempts: [] }

  const candidates = [
    ...cfg.pools.railradar.map((k) => ({ ...k, providerName: 'RailRadar', baseUrl: cfg.endpoints.railradarBaseUrl })),
    ...cfg.pools.irctcPnrStatus.map((k) => ({ ...k, providerName: 'RapidAPI IRCTC PNR Status', host: cfg.endpoints.pnrHost, baseUrl: `https://${cfg.endpoints.pnrHost}` }))
  ]

  if (!candidates.length) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'No remote station autocomplete provider configured.', data: [], attempts: [] }
  }

  return executeWithFailover({
    capability: 'station_autocomplete',
    coalesceKey: `station_ac:${clean.toLowerCase()}:${limit}`,
    candidates,
    maxAttempts: 2,
    invoke: async (cand) => {
      if (cand.providerId === 'railradar') {
        const url = `${cand.baseUrl}/v1/lookup/search/stations?q=${encodeURIComponent(clean)}&limit=${encodeURIComponent(limit)}`
        const r = await fetchJsonSafe(url, { Authorization: `Bearer ${cand.value}`, Accept: 'application/json' }, 10_000)
        if (!r.ok) return r
        const rows = r.payload?.data?.stations || r.payload?.data || []
        if (!Array.isArray(rows)) return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'Malformed RailRadar station autocomplete response', headers: r.headers }
        return { ok: true, isEmptyValid: rows.length === 0, httpStatus: r.httpStatus, headers: r.headers, data: rows }
      }
      if (cand.providerId === 'irctc-pnr-status') {
        const url = `${cand.baseUrl}/autocomplete/station/${encodeURIComponent(clean)}?limit=${encodeURIComponent(limit)}`
        const r = await fetchJsonSafe(url, { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }, 10_000)
        if (!r.ok) return r
        if (r.payload?.success === false) return { ok: false, httpStatus: 502, errorMessage: r.payload?.message || 'Autocomplete failed', headers: r.headers }
        const rows = Array.isArray(r.payload?.data) ? r.payload.data : []
        return { ok: true, isEmptyValid: rows.length === 0, httpStatus: r.httpStatus, headers: r.headers, data: rows }
      }
      return { ok: false, httpStatus: 500, errorMessage: 'Unsupported autocomplete provider' }
    }
  })
}
