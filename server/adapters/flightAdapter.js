/**
 * Multi-Provider Flight Adapter with Ordered Failover & Strict Environment Isolation (K4, K5, U2)
 * Ordered capability chain:
 *   1. Skyscanner Flights (`LIVE` fares & schedules)
 *   2. Travelpayouts (`CACHED_AFFILIATE` fares & links)
 *   3. Aviationstack (`TIMETABLE` schedules + automatic date-restriction bypass)
 *   4. Duffel (`SANDBOX_TEST`, non-production dev only — never presented as real inventory)
 * Status/delay only: AeroDataBox (`***e15f` isolated from Skyscanner `***602a`).
 */
import { getServerConfig } from '../config/envConfig.js'
import { getFeatureFlags } from '../config/featureFlags.js'
import { executeWithFailover, ERROR_CLASS, getTestFetchTag } from './failoverManager.js'
import { PROVENANCE } from './types.js'
import { withCache, CACHE_TTL } from '../../api/_cache.js'

const airlineAliases = {
  indigo: '6E', '6e': '6E',
  'air india': 'AI', ai: 'AI',
  'air india express': 'IX', ix: 'IX',
  akasa: 'QP', 'akasa air': 'QP', qp: 'QP',
  spicejet: 'SG', sg: 'SG',
  vistara: 'UK', uk: 'UK',
  'alliance air': '9I', '9i': '9I'
}

export function getFlightConfig() {
  const cfg = getServerConfig()
  const sky = cfg.pools.skyscanner[0] || null
  const tp = cfg.pools.travelpayouts[0] || null
  const adb = cfg.pools.aerodatabox[0] || null
  const duffel = cfg.pools.duffel[0] || null
  const avsKey = cfg.legacy.aviationstackKey || ''

  return {
    providerFlag: cfg.flags.flightProvider,
    dailyBudget: cfg.budgets.flightDaily,
    configured: Boolean(sky || tp || avsKey || (duffel && !cfg.isVercelProd)),
    skyscanner: {
      configured: Boolean(sky?.value),
      host: cfg.endpoints.skyscannerHost,
      keyLabel: sky?.keyLabel || null
    },
    travelpayouts: {
      configured: Boolean(tp?.value),
      baseUrl: cfg.endpoints.travelpayoutsBaseUrl,
      keyLabel: tp?.keyLabel || null
    },
    aviationstack: {
      configured: Boolean(avsKey),
      commercial: cfg.flags.aviationstackCommercial,
      baseUrl: cfg.endpoints.aviationstackBaseUrl
    },
    aerodatabox: {
      configured: Boolean(adb?.value),
      host: cfg.endpoints.aerodataboxHost,
      keyLabel: adb?.keyLabel || null
    },
    duffel: {
      configured: Boolean(duffel?.value),
      envMode: duffel?.envMode || 'unconfigured',
      keyLabel: duffel?.keyLabel || null
    },
    pools: {
      skyscanner: cfg.pools.skyscanner,
      travelpayouts: cfg.pools.travelpayouts,
      aerodatabox: cfg.pools.aerodatabox,
      duffel: cfg.pools.duffel
    }
  }
}

async function fetchJsonSafe(url, opts = {}, timeoutMs = 15_000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal, cache: 'no-store' })
    const text = await res.text()
    let payload = null
    try { payload = JSON.parse(text) } catch {}
    return { httpStatus: res.status, ok: res.ok, payload, text, headers: res.headers }
  } finally {
    clearTimeout(timer)
  }
}

function normalizeSkyscannerRows(payload, dep, arr) {
  const results = Array.isArray(payload?.results) ? payload.results : []
  const currency = payload?.currency || 'INR'
  return results.map((item, index) => {
    const leg = item.legs?.[0] || {}
    const firstSegment = leg.segments?.[0] || {}
    const carrierName = item.carriers?.[0] || 'Airline'
    const flightCode = firstSegment.flight || item.id?.split('-')?.[0] || `FL-${index + 1}`
    const durMin = leg.dur_min || firstSegment.dur_min || 0
    const hours = Math.floor(durMin / 60)
    const mins = durMin % 60
    const depTime = leg.dep ? leg.dep.replace(/.*T(\d{2}:\d{2}).*/, '$1') : 'Check airline'
    const arrTime = leg.arr ? leg.arr.replace(/.*T(\d{2}:\d{2}).*/, '$1') : 'Check airline'

    return {
      id: item.id || `skyscanner-${index}`,
      type: 'flight',
      serviceName: `${carrierName} ${flightCode}`.trim(),
      operator: carrierName,
      code: flightCode,
      from: `${leg.from || dep} (${leg.from || dep})`,
      to: `${leg.to || arr} (${leg.to || arr})`,
      fromCode: leg.from || dep,
      toCode: leg.to || arr,
      departure: depTime,
      arrival: arrTime,
      duration: durMin ? `${hours ? `${hours}h ` : ''}${mins}m` : 'Direct',
      durationMinutes: durMin || null,
      stops: leg.stops === 0 ? 'Non-stop' : `${leg.stops} stop${leg.stops > 1 ? 's' : ''}`,
      price: item.price_raw || (typeof item.price === 'number' ? item.price : null),
      priceFormatted: item.price || (item.price_raw ? `₹${Number(item.price_raw).toLocaleString('en-IN')}` : null),
      currency,
      cabins: ['Economy'],
      provider: 'Skyscanner Flights',
      sourceBadge: PROVENANCE.LIVE,
      provenance: PROVENANCE.LIVE,
      verification: 'Live airfare and schedule from Skyscanner Flights network.'
    }
  })
}

function computeHhmmPlusMinutes(hhmm = '', durMin = 0) {
  const m = String(hhmm || '').match(/^(\d{2}):(\d{2})$/)
  if (!m || !Number.isFinite(durMin) || durMin <= 0) return null
  const total = (Number(m[1]) * 60 + Number(m[2]) + Math.round(durMin)) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function normalizeTravelpayoutsRows(payload, dep, arr, date) {
  const rows = Array.isArray(payload?.data) ? payload.data : []
  return rows.map((item, idx) => {
    const depStr = item.departure_at ? String(item.departure_at).replace(/.*T(\d{2}:\d{2}).*/, '$1') : 'Check airline'
    const durMin = Number(item.duration_to || item.duration) || 0
    const hours = Math.floor(durMin / 60)
    const mins = durMin % 60
    const computedArr = computeHhmmPlusMinutes(depStr, durMin)
    const price = Number(item.price) || null
    const code = `${item.airline || ''}${item.flight_number || ''}`.trim() || `TP-${idx + 1}`

    return {
      id: `tp-${item.origin || dep}-${item.destination || arr}-${item.flight_number || idx}`,
      type: 'flight',
      serviceName: `${item.airline || 'Airline'} ${item.flight_number || ''}`.trim(),
      operator: item.airline || 'Airline Carrier',
      code,
      from: `${item.origin || dep} (${item.origin || dep})`,
      to: `${item.destination || arr} (${item.destination || arr})`,
      fromCode: item.origin || dep,
      toCode: item.destination || arr,
      departure: depStr,
      arrival: computedArr || 'See airline schedule',
      arrivalEstimatedFromDuration: Boolean(computedArr),
      duration: durMin ? `${hours ? `${hours}h ` : ''}${mins}m` : 'Check airline',
      durationMinutes: durMin || null,
      stops: item.transfers === 0 ? 'Non-stop' : `${item.transfers} stop${item.transfers > 1 ? 's' : ''}`,
      price,
      priceFormatted: price ? `₹${price.toLocaleString('en-IN')}` : null,
      currency: String(payload?.currency || 'INR').toUpperCase(),
      cabins: ['Economy'],
      deepLink: item.link ? `https://www.aviasales.com${item.link}` : null,
      departureDate: item.departure_at || date || null,
      provider: 'Travelpayouts (Aviasales)',
      sourceBadge: 'CACHED_AFFILIATE',
      provenance: 'CACHED_AFFILIATE',
      verification: 'Cached affiliate airfare from Travelpayouts; verify live seat availability before booking.'
    }
  })
}

function formatIsoToIstHmAndDate(isoStr) {
  const ms = Date.parse(String(isoStr || ''))
  if (!Number.isFinite(ms)) return null
  const ist = new Date(ms + 19800000)
  return {
    hm: `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`,
    ymd: `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`,
    ms
  }
}

function normalizeAviationstackRows(payload, dep, arr) {
  const rows = Array.isArray(payload?.data) ? payload.data : []
  return rows.map((item, index) => {
    const depIst = formatIsoToIstHmAndDate(item.departure?.scheduled || item.departure?.estimated)
    const arrIst = formatIsoToIstHmAndDate(item.arrival?.scheduled || item.arrival?.estimated)
    const durMin = (depIst && arrIst && arrIst.ms > depIst.ms) ? Math.round((arrIst.ms - depIst.ms) / 60000) : null
    const dIata = item.departure?.iata || dep
    const aIata = item.arrival?.iata || arr
    return {
      id: item.flight?.iata || item.flight?.number || `aviationstack-${index}`,
      type: 'flight',
      serviceName: `${item.airline?.name || 'Airline'} ${item.flight?.iata || item.flight?.number || ''}`.trim(),
      code: item.flight?.iata || item.flight?.icao || item.flight?.number || 'N/A',
      from: `${item.departure?.airport || dIata} (${dIata})`,
      to: `${item.arrival?.airport || aIata} (${aIata})`,
      fromCode: dIata,
      toCode: aIata,
      departure: depIst?.hm || 'Check airline',
      arrival: arrIst?.hm || 'Check airline',
      departureDate: depIst?.ymd || null,
      arrivalDate: arrIst?.ymd || null,
      durationMinutes: durMin,
      duration: durMin ? `${Math.floor(durMin / 60) ? `${Math.floor(durMin / 60)}h ` : ''}${durMin % 60}m` : 'Not supplied by status provider',
      stops: item.flight_status || 'Status unavailable',
      price: null,
      currency: 'INR',
      cabins: ['Economy'],
      provider: 'Aviationstack',
      sourceBadge: PROVENANCE.TIMETABLE,
      provenance: PROVENANCE.TIMETABLE,
      verification: 'Schedule/status feed only. Fare and live booking require Skyscanner or airline portal.'
    }
  })
}

export async function searchFlightsViaAdapter({ depIata, arrIata, date = '', airline = 'All', isBackgroundPoll = false, preferCachedAffiliate = false, skipCache = false }) {
  const cfg = getServerConfig()
  const flags = getFeatureFlags()
  const dep = String(depIata || '').trim().toUpperCase()
  const arr = String(arrIata || '').trim().toUpperCase()
  const cleanDate = date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const flag = cfg.flags.flightProvider

  const skyCandidates = cfg.pools.skyscanner.map((k) => ({ ...k, providerName: 'Skyscanner Flights', host: cfg.endpoints.skyscannerHost, source: 'LIVE' }))
  const tpCandidates = cfg.pools.travelpayouts.map((k) => ({ ...k, providerName: 'Travelpayouts', baseUrl: cfg.endpoints.travelpayoutsBaseUrl, source: 'CACHED_AFFILIATE' }))
  const avsCandidate = cfg.legacy.aviationstackKey
    ? [{
        keyLabel: 'flights_aviationstack/legacy',
        envVar: 'AVIATIONSTACK_API_KEY',
        providerId: 'aviationstack',
        providerName: 'Aviationstack',
        value: cfg.legacy.aviationstackKey,
        baseUrl: cfg.endpoints.aviationstackBaseUrl,
        source: 'TIMETABLE'
      }]
    : []
  const duffelCandidates = (!cfg.isVercelProd && cfg.nodeEnv !== 'production')
    ? cfg.pools.duffel.map((k) => ({ ...k, providerName: 'Duffel Sandbox', source: 'SANDBOX_TEST', confidence: 0.25 }))
    : []

  let candidates = []
  if (flag === 'skyscanner') candidates = skyCandidates
  else if (flag === 'travelpayouts') candidates = tpCandidates
  else if (flag === 'aviationstack') candidates = avsCandidate
  else if (flag === 'duffel') candidates = duffelCandidates
  else if (preferCachedAffiliate) {
    // Protect tight Skyscanner monthly quota on multi-hub fanout by trying Travelpayouts cached affiliate fares first
    candidates = [...tpCandidates, ...skyCandidates, ...avsCandidate]
  } else {
    // Prefer Skyscanner live fares -> Travelpayouts cached affiliate fares -> Aviationstack schedule fallback
    // Keep Duffel sandbox strictly behind explicit flag or non-prod last resort
    candidates = [...skyCandidates, ...tpCandidates, ...avsCandidate]
  }

  if (!candidates.length) {
    return {
      ok: false,
      errorClass: ERROR_CLASS.INVALID_KEY,
      message: 'No live flight providers configured.',
      results: [],
      attempts: []
    }
  }

  const runLiveFlights = async () => {
    const out = await executeWithFailover({
    capability: 'flight_search',
    coalesceKey: `flight_search:${dep}:${arr}:${cleanDate}:${airline.toLowerCase()}`,
    candidates,
    maxAttempts: 3,
    isBackgroundPoll,
    invoke: async (cand) => {
      if (cand.providerId === 'skyscanner-flights4') {
        const url = `https://${cand.host}/api/v1/search?origin=${encodeURIComponent(dep)}&destination=${encodeURIComponent(arr)}&date=${encodeURIComponent(cleanDate)}&currency=INR&market=IN&locale=en-GB`
        const r = await fetchJsonSafe(url, {
          headers: { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }
        }, 26_000)
        if (!r.ok) return r
        const results = r.payload?.results
        if (!Array.isArray(results)) return { ok: false, httpStatus: 502, malformed: true, errorMessage: 'Skyscanner returned unexpected payload', headers: r.headers }
        const normalized = normalizeSkyscannerRows(r.payload, dep, arr)
        return {
          ok: true,
          isEmptyValid: normalized.length === 0,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: { rows: normalized, planRestrictionBypassed: false, provider: 'Skyscanner Flights', mode: 'live' }
        }
      }

      if (cand.providerId === 'travelpayouts') {
        const url = `${cand.baseUrl}/aviasales/v3/prices_for_dates?origin=${encodeURIComponent(dep)}&destination=${encodeURIComponent(arr)}&departure_at=${encodeURIComponent(cleanDate)}&currency=inr&limit=20&sorting=price`
        const r = await fetchJsonSafe(url, { headers: { 'X-Access-Token': cand.value, Accept: 'application/json' } }, 12_000)
        if (!r.ok) return r
        if (r.payload?.success === false) return { ok: false, httpStatus: 502, errorMessage: r.payload?.error || 'Travelpayouts failed', headers: r.headers }
        const rows = normalizeTravelpayoutsRows(r.payload, dep, arr, cleanDate)
        return {
          ok: true,
          isEmptyValid: rows.length === 0,
          httpStatus: r.httpStatus,
          headers: r.headers,
          dataAgeMs: 1800_000,
          data: { rows, planRestrictionBypassed: false, provider: 'Travelpayouts (Aviasales)', mode: 'cached-affiliate' }
        }
      }

      if (cand.providerId === 'aviationstack') {
        const iataFilter = airlineAliases[String(airline || '').toLowerCase()] || ''
        const makeParams = (withDate) => {
          const p = new URLSearchParams({ access_key: cand.value, dep_iata: dep, arr_iata: arr, limit: '20' })
          if (withDate && date) p.set('flight_date', date)
          if (iataFilter) p.set('airline_iata', iataFilter)
          return p
        }
        let bypassed = false
        let r = await fetchJsonSafe(`${cand.baseUrl}/flights?${makeParams(true).toString()}`, { headers: { Accept: 'application/json' } }, 12_000)
        const errCode = String(r.payload?.error?.code || r.payload?.error?.type || '').toLowerCase()
        const errMsg = String(r.payload?.error?.message || '').toLowerCase()
        if (date && (errCode.includes('access_restricted') || errMsg.includes('subscription plan'))) {
          bypassed = true
          r = await fetchJsonSafe(`${cand.baseUrl}/flights?${makeParams(false).toString()}`, { headers: { Accept: 'application/json' } }, 12_000)
        }
        if (!r.ok || r.payload?.error) {
          return { ok: false, httpStatus: r.httpStatus || 502, payload: r.payload, errorMessage: r.payload?.error?.message || 'Aviationstack error', headers: r.headers }
        }
        const rows = normalizeAviationstackRows(r.payload, dep, arr)
        return {
          ok: true,
          isEmptyValid: rows.length === 0,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: { rows, planRestrictionBypassed: bypassed, provider: 'Aviationstack', mode: 'live' }
        }
      }

      if (cand.providerId === 'duffel') {
        const r = await fetchJsonSafe('https://api.duffel.com/air/offer_requests?return_offers=true', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cand.value}`,
            'Duffel-Version': 'v2',
            'Content-Type': 'application/json',
            Accept: 'application/json'
          },
          body: JSON.stringify({
            data: {
              slices: [{ origin: dep, destination: arr, departure_date: cleanDate }],
              passengers: [{ type: 'adult' }],
              cabin_class: 'economy'
            }
          })
        }, 15_000)
        if (!r.ok) return r
        const offers = Array.isArray(r.payload?.data?.offers) ? r.payload.data.offers : []
        const rows = offers.slice(0, 10).map((of, i) => ({
          id: of.id || `duffel-test-${i}`,
          type: 'flight',
          serviceName: `${of.owner?.name || 'Airline'} Sandbox`,
          code: of.slices?.[0]?.segments?.[0]?.marketing_carrier_flight_number || `DUF-${i + 1}`,
          from: `${dep} (${dep})`,
          to: `${arr} (${arr})`,
          departure: of.slices?.[0]?.segments?.[0]?.departing_at || 'Test',
          arrival: of.slices?.[0]?.segments?.[0]?.arriving_at || 'Test',
          duration: of.slices?.[0]?.duration || 'Test',
          stops: (of.slices?.[0]?.segments?.length || 1) <= 1 ? 'Non-stop' : 'Connecting',
          price: Number(of.total_amount) || null,
          priceFormatted: of.total_amount ? `${of.total_currency || 'INR'} ${of.total_amount}` : null,
          currency: of.total_currency || 'INR',
          cabins: ['Economy'],
          provider: 'Duffel Sandbox (Test)',
          sourceBadge: 'SANDBOX_TEST',
          provenance: 'SANDBOX_TEST',
          verification: 'Sandbox test offer only — not bookable live flight inventory.'
        }))
        return {
          ok: true,
          isEmptyValid: rows.length === 0,
          httpStatus: r.httpStatus,
          headers: r.headers,
          data: { rows, planRestrictionBypassed: false, provider: 'Duffel Sandbox', mode: 'sandbox' }
        }
      }

      return { ok: false, httpStatus: 500, errorMessage: `Unsupported flight provider ${cand.providerId}` }
    }
  })
    return {
      ...out,
      _skipCache: !out?.ok || out?.provenance?.source === 'SANDBOX_TEST'
    }
  }

  if (flags.enableInnerAdapterCache && !skipCache) {
    const cached = await withCache(
      'flight_search_v1',
      { dep, arr, date: cleanDate, airline: String(airline || 'All').toLowerCase(), preferCachedAffiliate: String(Boolean(preferCachedAffiliate)), ft: getTestFetchTag() },
      CACHE_TTL.FLIGHTS_SEARCH,
      runLiveFlights
    )
    const { _skipCache, ...clean } = cached?.data || {}
    return { ...clean, fromInnerCache: Boolean(cached?.fromCache) }
  }
  const fresh = await runLiveFlights()
  const { _skipCache, ...clean } = fresh
  return clean
}

export async function fetchFlightStatusViaAdapter({ flightIata, date = '' }) {
  const cfg = getServerConfig()
  const code = String(flightIata || '').trim().toUpperCase()
  const cleanDate = date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const adbCandidates = cfg.pools.aerodatabox.map((k) => ({ ...k, providerName: 'AeroDataBox', host: cfg.endpoints.aerodataboxHost }))
  if (!adbCandidates.length) {
    return { ok: false, errorClass: ERROR_CLASS.INVALID_KEY, message: 'AeroDataBox key not configured.', attempts: [] }
  }

  return executeWithFailover({
    capability: 'flight_status',
    coalesceKey: `flight_status:${code}:${cleanDate}`,
    candidates: adbCandidates,
    maxAttempts: 1,
    invoke: async (cand) => {
      const url = `https://${cand.host}/flights/number/${encodeURIComponent(code)}/${encodeURIComponent(cleanDate)}`
      const r = await fetchJsonSafe(url, {
        headers: { 'x-rapidapi-key': cand.value, 'x-rapidapi-host': cand.host, Accept: 'application/json' }
      }, 12_000)
      if (!r.ok) return r
      const list = Array.isArray(r.payload) ? r.payload : []
      return { ok: true, isEmptyValid: list.length === 0, httpStatus: r.httpStatus, headers: r.headers, data: list }
    }
  })
}
