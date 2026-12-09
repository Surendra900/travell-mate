/**
 * Unified Flight Search API Handler (K4, K5, U2, U3)
 * Ordered failover: Skyscanner Flights (LIVE) -> Travelpayouts (CACHED_AFFILIATE) -> Aviationstack (TIMETABLE) -> Duffel (dev only SANDBOX_TEST).
 * Resolves 147 canonical Indian airports + railway-to-airport mappings and preserves parameter-complete cache keys.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareApiRequest, sanitizeLocationInput } from '../_security.js'
import { withCache, CACHE_TTL } from '../_cache.js'
import { PROVENANCE } from '../../server/adapters/types.js'
import { resolveStationAirportIata } from '../../server/services/routeEngine.js'
import { searchFlightsViaAdapter } from '../../server/adapters/flightAdapter.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../../shared/data')

const airlineAliases = {
  indigo: '6E', '6e': '6E',
  'air india': 'AI', ai: 'AI',
  'air india express': 'IX', ix: 'IX',
  akasa: 'QP', 'akasa air': 'QP', qp: 'QP',
  spicejet: 'SG', sg: 'SG',
  vistara: 'UK', uk: 'UK',
  'alliance air': '9I', '9i': '9I'
}

export function airlineIataCode(value = '') {
  const normalized = String(value || '').trim().toLowerCase()
  if (!normalized || /^(all|all airlines|any|other)$/i.test(normalized)) return ''
  return airlineAliases[normalized] || ''
}

const airportAliases = {
  delhi: 'DEL', 'new delhi': 'DEL', ndls: 'DEL',
  mumbai: 'BOM', bombay: 'BOM', mmct: 'BOM', csmt: 'BOM',
  bengaluru: 'BLR', bangalore: 'BLR', sbc: 'BLR',
  hyderabad: 'HYD', secunderabad: 'HYD', sc: 'HYD',
  chennai: 'MAA', madras: 'MAA', mas: 'MAA',
  kolkata: 'CCU', calcutta: 'CCU', hwh: 'CCU',
  kochi: 'COK', cochin: 'COK', ernakulam: 'COK',
  pune: 'PNQ', ahmedabad: 'AMD', goa: 'GOI',
  jaipur: 'JAI', lucknow: 'LKO', patna: 'PAT',
  guwahati: 'GAU', dibrugarh: 'DIB', visakhapatnam: 'VTZ', vizag: 'VTZ',
  prayagraj: 'IXD', allahabad: 'IXD', varanasi: 'VNS',
  bhopal: 'BHO', indore: 'IDR', bhubaneswar: 'BBI',
  coimbatore: 'CJB', madurai: 'IXM', thiruvananthapuram: 'TRV', trivandrum: 'TRV',
  mangaluru: 'IXE', mangalore: 'IXE', ranchi: 'IXR', gorakhpur: 'GOP',
  shirdi: 'SAG', udaipur: 'UDR', ayodhya: 'AYJ', surat: 'STV',
  nagpur: 'NAG', vijayawada: 'VGA', tirupati: 'TIR', chandigarh: 'IXC',
  amritsar: 'ATQ', jammu: 'IXJ', srinagar: 'SXR', bagdogra: 'IXB',
  raipur: 'RPR', jodhpur: 'JDH', vadodara: 'BDQ', rajkot: 'HSR'
}

const railwayToAirportMap = {
  NDLS: 'DEL', DLI: 'DEL', NZM: 'DEL', ANVT: 'DEL', DEE: 'DEL',
  CSMT: 'BOM', CSTM: 'BOM', MMCT: 'BOM', BCT: 'BOM', LTT: 'BOM', BDTS: 'BOM',
  SBC: 'BLR', YPR: 'BLR', SMVB: 'BLR', KJM: 'BLR',
  SC: 'HYD', HYB: 'HYD', KCG: 'HYD', CHZ: 'HYD', LPI: 'HYD',
  MAS: 'MAA', MS: 'MAA', TBM: 'MAA',
  HWH: 'CCU', SDAH: 'CCU', KOAA: 'CCU', SHM: 'CCU',
  PUNE: 'PNQ', ADI: 'AMD', PNBE: 'PAT', LKO: 'LKO', JP: 'JAI',
  PRYJ: 'IXD', ALD: 'IXD', BSB: 'VNS', DDU: 'VNS', MGS: 'VNS',
  GHY: 'GAU', DBRG: 'DIB', DBRT: 'DIB', VSKP: 'VTZ',
  BPL: 'BHO', RKMP: 'BHO', INDB: 'IDR', BBS: 'BBI',
  CBE: 'CJB', MDU: 'IXM', TVC: 'TRV', MAQ: 'IXE', MAO: 'GOI',
  ERS: 'COK', ERN: 'COK', NJP: 'IXB', SXV: 'SXV',
  RNC: 'IXR', GKP: 'GOP', SNSI: 'SAG', UDZ: 'UDR', AYC: 'AYJ', AY: 'AYJ',
  ST: 'STV', NGP: 'NAG', BZA: 'VGA', TPTY: 'TIR', RU: 'TIR', CDG: 'IXC', ASR: 'ATQ',
  CNB: 'KNU', VGLJ: 'GWL', JHS: 'GWL', HBJ: 'BHO', FD: 'AYJ',
  JAT: 'IXJ', SVDK: 'IXJ', MCTM: 'IXJ', KYJ: 'COK', KTYM: 'COK', TCR: 'COK',
  QLN: 'TRV', CAPE: 'TRV', NCJ: 'TRV', RJY: 'RJA', SML: 'SLV', KLK: 'IXC',
  WL: 'HYD', KMT: 'HYD', GNT: 'VGA', CLT: 'CCJ'
}

let CANONICAL_AIRPORTS = null
function loadAirportsMaster() {
  if (CANONICAL_AIRPORTS) return CANONICAL_AIRPORTS
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'airports.json'), 'utf8'))
    const byIata = new Map()
    const byCityLower = new Map()
    for (const a of raw) {
      const iata = String(a.iataCode || '').toUpperCase()
      if (!iata) continue
      byIata.set(iata, a)
      if (a.city) byCityLower.set(String(a.city).toLowerCase(), iata)
    }
    CANONICAL_AIRPORTS = { list: raw, byIata, byCityLower }
  } catch {
    CANONICAL_AIRPORTS = { list: [], byIata: new Map(), byCityLower: new Map() }
  }
  return CANONICAL_AIRPORTS
}

export function airportCode(value = '') {
  const raw = String(value || '').trim()
  if (!raw) return ''
  const master = loadAirportsMaster()

  const bracket = raw.toUpperCase().match(/\(([A-Z0-9]{2,6})\)/) ||
    raw.match(/(?:^|\s)([A-Z]{2,5})\s*$/)
  if (bracket?.[1]) {
    const code = bracket[1]
    if (master.byIata.has(code)) return code
    if (railwayToAirportMap[code]) return railwayToAirportMap[code]
    const cityPrefix = raw.replace(/\([^)]*\)|\s+[A-Z]{2,5}\s*$/, '').trim().toLowerCase()
    if (airportAliases[cityPrefix]) return airportAliases[cityPrefix]
  }

  const upper = raw.toUpperCase()
  if (/^[A-Z]{3}$/.test(upper) && master.byIata.has(upper)) return upper
  if (railwayToAirportMap[upper]) return railwayToAirportMap[upper]

  const lower = raw.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim()
  if (airportAliases[lower]) return airportAliases[lower]
  if (master.byCityLower.has(lower)) return master.byCityLower.get(lower)

  const matched = master.list.find((a) =>
    String(a.name || '').toLowerCase() === lower ||
    String(a.city || '').toLowerCase() === lower
  )
  if (matched) return matched.iataCode

  if (/^[A-Z0-9]{2,6}$/.test(upper)) {
    return resolveStationAirportIata(upper) || ''
  }
  return ''
}

function validDate(dateStr) {
  return !dateStr || /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
}

export function isPlanRestriction(payload) {
  const code = String(payload?.error?.code || payload?.error?.type || '').toLowerCase()
  const message = String(payload?.error?.message || '').toLowerCase()
  return code.includes('function_access_restricted') ||
    code.includes('access_restricted') ||
    message.includes('subscription plan') ||
    message.includes('does not support this api function')
}

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 20 })) return
  const from = sanitizeLocationInput(req.query.from || req.query.origin || '', 80)
  const to = sanitizeLocationInput(req.query.to || req.query.destination || '', 80)
  const date = String(req.query.date || '').trim()
  const requestedAirline = String(req.query.airline || 'All').trim() || 'All'
  const wantsAllAirlines = /^(all|all airlines|any|other)$/i.test(requestedAirline)
  const airlineIata = airlineIataCode(requestedAirline)

  if (!validDate(date)) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: 'Use YYYY-MM-DD format for flight date.', results: [] })
  }

  const dep = airportCode(from)
  const arr = airportCode(to)
  if (!dep || !arr) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: `Unable to resolve airport IATA code for "${!dep ? from : to}".`, results: [] })
  }
  if (dep === arr) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: `Origin and destination share ${dep} airport.`, results: [] })
  }

  try {
    const cacheEnvKey = process.env.RAPIDAPI_FLIGHT_KEY ? 'sky' : (process.env.AVIATIONSTACK_API_KEY ? 'avs' : 'auto')
    const testFetchTag = process.env.NODE_TEST_CONTEXT ? (() => {
      if (!globalThis.__tmFetchIds) globalThis.__tmFetchIds = new WeakMap()
      if (!globalThis.__tmFetchSeq) globalThis.__tmFetchSeq = 0
      if (!globalThis.__tmFetchIds.has(globalThis.fetch)) {
        globalThis.__tmFetchIds.set(globalThis.fetch, ++globalThis.__tmFetchSeq)
      }
      return `t${globalThis.__tmFetchIds.get(globalThis.fetch)}`
    })() : 'prod'
    const cached = await withCache('flights_search_v2', { dep, arr, date, airline: airlineIata || 'all', cacheEnvKey, testFetchTag }, CACHE_TTL.FLIGHTS, async () => {
      return searchFlightsViaAdapter({ depIata: dep, arrIata: arr, date, airline: requestedAirline })
    })

    const out = cached.data
    if (!out?.ok) {
      return res.status(502).json({
        ok: false,
        mode: 'provider-error',
        errorClass: out?.errorClass || 'UPSTREAM_5XX',
        message: out?.message || 'Unable to fetch live flight results right now.',
        attempts: out?.attempts || [],
        results: []
      })
    }

    const rawRows = Array.isArray(out.data?.rows) ? out.data.rows : []
    const filterByAirline = Boolean(airlineIata && !wantsAllAirlines)
    const filtered = filterByAirline
      ? rawRows.filter((r) => String(r.serviceName || '').toLowerCase().includes(requestedAirline.toLowerCase()) || String(r.code || '').toUpperCase().startsWith(airlineIata))
      : rawRows

    const provider = out.data?.provider || out.provenance?.provider || 'Flight Provider'
    const planRestrictionBypassed = Boolean(out.data?.planRestrictionBypassed)
    const fetchedAt = out.provenance?.fetched_at || cached.cachedAt || new Date().toISOString()

    let message = filtered.length
      ? `${provider} returned ${filtered.length} flights for ${wantsAllAirlines ? 'all airlines' : requestedAirline}.`
      : `${provider} returned no matching flights for this route and date.`
    if (planRestrictionBypassed) {
      message += ' Note: Aviationstack date filter bypassed due to subscription plan; verify travel date.'
    }

    return res.status(200).json({
      ok: true,
      mode: out.data?.mode || 'live',
      provider,
      source: out.provenance?.source || 'API',
      keyLabel: out.provenance?.keyLabel || null,
      fetched_at: fetchedAt,
      dataAgeMs: Math.max(0, Date.now() - Date.parse(fetchedAt)),
      confidence: out.provenance?.confidence ?? 0.9,
      provenance: out.provenance,
      sourceBadge: filtered.length ? (filtered[0].sourceBadge || PROVENANCE.LIVE) : 'EMPTY_VALID',
      fromCache: Boolean(cached.fromCache),
      stale: Boolean(cached.stale),
      coalesced: Boolean(cached.coalesced),
      lastUpdated: fetchedAt,
      message,
      count: filtered.length,
      requestedDate: date || null,
      requestedAirline: wantsAllAirlines ? 'All airlines' : requestedAirline,
      airlineIata: airlineIata || null,
      airlineFilterApplied: Boolean(airlineIata),
      dateFilterApplied: Boolean(date) && !planRestrictionBypassed,
      planRestrictionBypassed,
      results: filtered
    })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      mode: 'provider-error',
      errorClass: 'UPSTREAM_5XX',
      message: err.message || 'Flight search error.',
      results: []
    })
  }
}
