/**
 * Multi-Source Bus Adapter: B2B Partner API + India_GTFS Local Timetables + Live GTFS-RT / Delhi OTD (G4, G5, U2)
 * Honest behavior: returns real B2B partner inventory if configured, real India_GTFS STU schedules + GTFS-RT tracking
 * where covered, and honest 503 unavailable when an uncovered intercity corridor has no commercial B2B partner.
 */
import { getServerConfig } from '../config/envConfig.js'
import { findDirectGtfsTrips, openGtfsDb } from '../services/gtfsService.js'
import { fetchReclaimGtfsRt, fetchDelhiOtdLiveSnapshot } from './gtfsRtService.js'
import { PROVENANCE } from './types.js'

function isHostAllowlisted(urlStr, allowedHosts = []) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase()
    return allowedHosts.includes(host)
  } catch {
    return false
  }
}

export function getBusConfig() {
  const cfg = getServerConfig()
  const b2bConfigured = Boolean(
    cfg.b2bBus.url &&
    cfg.b2bBus.key &&
    isHostAllowlisted(cfg.b2bBus.url, cfg.b2bBus.allowedHosts)
  )
  return {
    provider: cfg.flags.busProvider,
    configured: b2bConfigured,
    b2bConfigured,
    gtfsAvailable: Boolean(openGtfsDb()),
    delhiOtdConfigured: (cfg.pools.delhiOtd?.length || 0) > 0,
    dailyBudget: cfg.budgets.busDaily
  }
}

const CITY_TO_RT_NETWORK = [
  { match: /(vijayawada|tirupati|visakhapatnam|guntur|kurnool|rajahmundry|apsrtc)/i, net: 'apsrtc' },
  { match: /(hyderabad|secunderabad|warangal|karimnagar|tgsrtc|tsrtc)/i, net: 'tgsrtc' },
  { match: /(delhi|new delhi|ndls|anvt|isbt|kashmere)/i, net: 'delhi' },
  { match: /(bengaluru|bangalore|bmtc|kempegowda|majestic)/i, net: 'bengaluru' },
  { match: /(mumbai|best|dadar|andheri|csmt)/i, net: 'mumbai' },
  { match: /(chennai|mtc|tambaram|koyambedu|mas)/i, net: 'mtc' },
  { match: /(ahmedabad|amts)/i, net: 'amts' }
]

function detectRtNetwork(from = '', to = '') {
  const combined = `${from} ${to}`
  for (const row of CITY_TO_RT_NETWORK) {
    if (row.match.test(combined)) return row.net
  }
  return null
}

export async function searchBusesViaAdapter({ from, to, date = '' }) {
  const cfg = getServerConfig()
  const busCfg = getBusConfig()

  // 1. Commercial B2B Bus Partner API when explicitly configured
  if (busCfg.b2bConfigured) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 12_000)
    try {
      const qs = new URLSearchParams({ from, to, date })
      const res = await fetch(`${cfg.b2bBus.url}?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${cfg.b2bBus.key}`, Accept: 'application/json' },
        signal: ctrl.signal,
        cache: 'no-store'
      })
      const json = await res.json()
      if (!res.ok) {
        return { ok: false, configured: true, status: res.status, providerId: 'b2b-bus', error: json?.message || `HTTP ${res.status}`, routes: [] }
      }
      const routes = Array.isArray(json?.routes || json?.data) ? (json.routes || json.data) : []
      return {
        ok: true,
        configured: true,
        providerId: 'b2b-bus',
        source: 'API',
        sourceBadge: PROVENANCE.LIVE,
        lastUpdated: new Date().toISOString(),
        routes
      }
    } catch (err) {
      return { ok: false, configured: true, status: 502, providerId: 'b2b-bus', error: err.message, routes: [] }
    } finally {
      clearTimeout(timer)
    }
  }

  // 2. Local India_GTFS Scheduled STU / City Bus Backbone + Live GTFS-RT status
  const gtfs = findDirectGtfsTrips({ from, to, date, mode: 'bus', limit: 30 })
  if (gtfs.ok && gtfs.results.length > 0) {
    const rtNet = detectRtNetwork(from, to)
    let rtTelemetry = null
    if (rtNet) {
      rtTelemetry = rtNet === 'delhi' && busCfg.delhiOtdConfigured
        ? await fetchDelhiOtdLiveSnapshot().catch(() => null)
        : await fetchReclaimGtfsRt(rtNet).catch(() => null)
    }

    const mapped = gtfs.results.map((r, idx) => ({
      id: `gtfs-bus-${r.feedId}-${r.tripId}-${idx}`,
      type: 'bus',
      serviceName: r.trainName || r.feedName,
      operator: r.feedName,
      code: r.trainNumber,
      from: `${r.fromName} (${r.fromStationCode})`,
      to: `${r.toName} (${r.toStationCode})`,
      departure: r.departureTime,
      arrival: r.arrivalTime,
      duration: r.duration,
      durationMinutes: r.durationMinutes,
      price: null,
      cabins: ['STU Scheduled Bus'],
      provider: r.provenance.provider,
      source: 'GTFS_STATIC',
      sourceBadge: 'SCHEDULED',
      requiresLiveConfirmation: true,
      liveTracking: rtTelemetry?.ok
        ? { active: true, frozen: Boolean(rtTelemetry.frozen), vehiclesReported: rtTelemetry.vehiclesReported ?? rtTelemetry.vehicleCount ?? 0, provider: rtTelemetry.provenance?.provider }
        : { active: false, reason: rtTelemetry?.reason || 'Schedule only' },
      provenance: r.provenance,
      verification: 'Official STU/city GTFS timetable. Verify fares and boarding platform on state RTC portal.'
    }))

    return {
      ok: true,
      configured: true,
      gtfsBacked: true,
      providerId: 'india-gtfs-bus',
      source: rtTelemetry?.ok && !rtTelemetry.frozen ? 'GTFS_STATIC+RT' : 'GTFS_STATIC',
      sourceBadge: 'SCHEDULED',
      lastUpdated: rtTelemetry?.provenance?.fetched_at || gtfs.results[0].provenance?.fetched_at || new Date().toISOString(),
      rtTelemetry,
      routes: mapped
    }
  }

  // 3. Honest 503 when neither B2B API nor GTFS covers the intercity route
  return {
    ok: false,
    configured: false,
    status: 503,
    providerId: 'bus-unconfigured',
    message: `No licensed commercial intercity bus API (redBus/AbhiBus B2B) or regional GTFS bus schedule covers "${from} -> ${to}".`,
    routes: []
  }
}
