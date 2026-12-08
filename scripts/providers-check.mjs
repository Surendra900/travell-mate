#!/usr/bin/env node
/**
 * Operator CLI: Key Inventory, Clash Check & Lightweight Live Provider Probe (K7)
 * Usage:
 *   npm run providers:check             (runs 1 safe probe per unique provider/capability)
 *   npm run providers:check -- --no-live (offline config, clash, and mask inspection only)
 * SECURITY: Never prints or logs any raw API key or secret token. Shows keyLabel + masked <=4 char tail only.
 */
import { performance } from 'node:perf_hooks'
import { getServerConfig, getRedactedConfigSummary } from '../server/config/envConfig.js'
import { classifyUpstreamOutcome } from '../server/adapters/failoverManager.js'

const NO_LIVE = process.argv.includes('--no-live') || process.argv.includes('--dry')

async function timedFetch(url, opts = {}, timeoutMs = 10_000) {
  const t0 = performance.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal, cache: 'no-store' })
    const text = await res.text()
    let payload = null
    try { payload = JSON.parse(text) } catch {}
    return {
      httpStatus: res.status,
      ok: res.ok,
      payload,
      text,
      headers: res.headers,
      latencyMs: Number((performance.now() - t0).toFixed(1))
    }
  } catch (err) {
    return {
      httpStatus: err.name === 'AbortError' ? 504 : 502,
      ok: false,
      error: err,
      latencyMs: Number((performance.now() - t0).toFixed(1))
    }
  } finally {
    clearTimeout(timer)
  }
}

async function runSingleKeyProbe(entry, cfg) {
  const p = entry.providerId
  if (p === 'railcore') {
    return timedFetch(`${cfg.endpoints.railcoreBaseUrl}/stations/BZA/live?window_hours=2`, {
      headers: { 'X-RailCore-Key': entry.value, Accept: 'application/json' }
    })
  }
  if (p === 'railradar') {
    return timedFetch(`${cfg.endpoints.railradarBaseUrl}/v1/lookup/search/stations?q=NDLS&limit=1`, {
      headers: { Authorization: `Bearer ${entry.value}`, Accept: 'application/json' }
    })
  }
  if (p === 'irctc-pnr-status') {
    return timedFetch(`https://${cfg.endpoints.pnrHost}/autocomplete/station/NDLS?limit=1`, {
      headers: { 'x-rapidapi-key': entry.value, 'x-rapidapi-host': cfg.endpoints.pnrHost, Accept: 'application/json' }
    })
  }
  if (p === 'travelpayouts') {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    return timedFetch(`${cfg.endpoints.travelpayoutsBaseUrl}/aviasales/v3/prices_for_dates?origin=DEL&destination=BOM&departure_at=${today}&currency=inr&limit=1`, {
      headers: { 'X-Access-Token': entry.value, Accept: 'application/json' }
    })
  }
  if (p === 'skyscanner-flights4') {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    return timedFetch(`https://${cfg.endpoints.skyscannerHost}/api/v1/search?origin=DEL&destination=BOM&date=${today}&currency=INR&market=IN&locale=en-GB`, {
      headers: { 'x-rapidapi-key': entry.value, 'x-rapidapi-host': cfg.endpoints.skyscannerHost, Accept: 'application/json' }
    }, 26_000)
  }
  if (p === 'aerodatabox') {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    return timedFetch(`https://${cfg.endpoints.aerodataboxHost}/flights/airports/iata/DEL/${today}T08:00/${today}T10:00?withLeg=true&direction=Departure`, {
      headers: { 'x-rapidapi-key': entry.value, 'x-rapidapi-host': cfg.endpoints.aerodataboxHost, Accept: 'application/json' }
    })
  }
  if (p === 'duffel') {
    return timedFetch('https://api.duffel.com/air/airlines?limit=1', {
      headers: { Authorization: `Bearer ${entry.value}`, 'Duffel-Version': 'v2', Accept: 'application/json' }
    })
  }
  if (p === 'delhi-otd') {
    return timedFetch(`${cfg.endpoints.delhiOtdBaseUrl}/api/realtime/VehiclePositions.pb?key=${encodeURIComponent(entry.value)}`)
  }
  if (p === 'gemini') {
    return timedFetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(entry.value)}`)
  }
  return { skipped: true, reason: 'No auto-probe defined for provider' }
}

async function main() {
  const cfg = getServerConfig({ forceDiskScan: true, reload: true })
  const redacted = getRedactedConfigSummary({ forceDiskScan: true })

  console.log('\n=== TravelMate AI — Provider & Secret-Safe Diagnostics (K7) ===')
  console.log(`Loaded: ${redacted.loadedAt} | NODE_ENV=${redacted.nodeEnv} | VercelProd=${redacted.isVercelProd}`)
  console.log(`Cache:  ${redacted.cacheConfigured ? 'Upstash Redis configured' : 'In-memory fallback'} | Flags: rail=${redacted.flags.railProvider}, flight=${redacted.flags.flightProvider}, bus=${redacted.flags.busProvider}`)

  if (redacted.diagnostics.securityWarnings.length) {
    console.log('\n[SECURITY WARNINGS]')
    for (const w of redacted.diagnostics.securityWarnings) console.log(`  ! ${w}`)
  }
  if (redacted.diagnostics.clashes.length) {
    console.log('\n[ENV CLASHES DETECTED]')
    for (const c of redacted.diagnostics.clashes) {
      console.log(`  - [${c.type}] ${c.variable || (c.variables || []).join('/')} :: ${c.detail || `${c.prevTail} -> ${c.newTail} (${c.resolution})`}`)
    }
  }

  console.log('\n[KEY POOL INVENTORY]')
  const seenSecrets = new Set()
  const rows = []

  for (const [poolName, entries] of Object.entries(cfg.pools)) {
    for (const entry of entries) {
      let probeSummary = NO_LIVE ? 'SKIPPED (--no-live)' : 'DEDUPED'
      let statusLabel = 'CONFIGURED'
      if (!NO_LIVE && !seenSecrets.has(`${entry.providerId}:${entry.masked}`)) {
        seenSecrets.add(`${entry.providerId}:${entry.masked}`)
        const res = await runSingleKeyProbe(entry, cfg)
        if (res.skipped) {
          probeSummary = res.reason
        } else {
          const classified = classifyUpstreamOutcome(res)
          const rem = res.headers?.get?.('x-ratelimit-requests-remaining') ?? res.headers?.get?.('x-ratelimit-remaining') ?? '-'
          statusLabel = res.ok ? 'HEALTHY' : classified.errorClass
          probeSummary = `HTTP ${res.httpStatus} (${res.latencyMs}ms, rem=${rem})`
        }
      }
      rows.push({
        pool: poolName,
        keyLabel: entry.keyLabel,
        envVar: entry.envVar,
        tail: entry.masked,
        plan: entry.plan,
        status: statusLabel,
        probe: probeSummary
      })
    }
  }

  if (!NO_LIVE && cfg.endpoints.upstashUrl && cfg.endpoints.upstashToken) {
    const ping = await timedFetch(`${cfg.endpoints.upstashUrl}/ping`, {
      headers: { Authorization: `Bearer ${cfg.endpoints.upstashToken}` }
    })
    rows.push({
      pool: 'cache',
      keyLabel: 'cache_upstash/key_1',
      envVar: 'UPSTASH_REDIS_REST_TOKEN',
      tail: '***configured',
      plan: 'free_tier',
      status: ping.ok ? 'HEALTHY' : 'DEGRADED',
      probe: `HTTP ${ping.httpStatus} (${ping.latencyMs}ms)`
    })
  }

  console.table(rows)
}

main().catch((err) => {
  console.error('providers:check failed:', err.message)
  process.exit(1)
})
