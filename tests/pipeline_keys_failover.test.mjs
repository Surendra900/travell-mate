/**
 * Key Validation, Clash Resolution, Failover State Machine, Quota Reserve & Secret Safety Tests (K8, V1)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  getServerConfig,
  getRedactedConfigSummary,
  cleanEnvValue,
  maskSecretValue,
  ConfigValidationError
} from '../server/config/envConfig.js'
import {
  executeWithFailover,
  classifyUpstreamOutcome,
  isKeyAvailable,
  recordAttemptOutcome,
  getFailoverDiagnosticsSnapshot,
  resetFailoverStateForTests,
  ERROR_CLASS
} from '../server/adapters/failoverManager.js'
import { searchTrainsViaAdapter } from '../server/adapters/railAdapter.js'
import { searchFlightsViaAdapter } from '../server/adapters/flightAdapter.js'
import { handleProvidersDiagnostics } from '../api/_providers.js'

test('K8.1 cleanEnvValue strips CRLF, quotes and rejects placeholders cleanly', () => {
  assert.equal(cleanEnvValue('  "abc_real_1234" \r'), 'abc_real_1234')
  assert.equal(cleanEnvValue("'[INACTIVE]'"), '')
  assert.equal(cleanEnvValue('your_api_key_here'), '')
  assert.equal(cleanEnvValue('${SECRET_REF}'), '')
  assert.equal(maskSecretValue('secret_987654321'), '***4321 (len=16)')
})

test('K8.2 getServerConfig detects duplicates, local VERCEL=1 flag, VITE leak & rejects malformed URLs strictly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-env-'))
  try {
    fs.writeFileSync(path.join(tmpDir, '.env.local'), [
      'VERCEL="1"',
      'GEMINI_API_KEY=[INACTIVE]',
      'GEMINI_API_KEY="AIzaSyFakeSecretValue9999"',
      'UPSTASH_REDIS_REST_URL=https://dead.upstash.io',
      'UPSTASH_REDIS_REST_URL=https://live.upstash.io',
      'UPSTASH_REDIS_REST_TOKEN="tok_live_123456"',
      'VITE_PRIVATE_LEAK_KEY=super_secret_should_warn'
    ].join('\n'))

    const cfg = getServerConfig({ rootDir: tmpDir, reload: true })
    assert.equal(cfg.isVercelProd, false, 'VERCEL=1 without VERCEL_REGION must stay local dev')
    assert.equal(cfg.pools.gemini[0].value, 'AIzaSyFakeSecretValue9999')
    assert.equal(cfg.endpoints.upstashUrl, 'https://live.upstash.io')
    assert.ok(cfg.diagnostics.clashes.some((c) => c.variable === 'GEMINI_API_KEY'))
    assert.ok(cfg.diagnostics.securityWarnings.some((w) => w.includes('VITE_PRIVATE_LEAK_KEY')))

    // Strict mode must fail on malformed URL or VITE secret leak
    assert.throws(() => {
      getServerConfig({
        strict: true,
        envOverride: { RAILCORE_BASE_URL: 'not-a-valid-url' }
      })
    }, ConfigValidationError)

    const summary = getRedactedConfigSummary({ rootDir: tmpDir, reload: true })
    const serialized = JSON.stringify(summary)
    assert.equal(serialized.includes('AIzaSyFakeSecretValue9999'), false, 'Raw Gemini secret must never appear in redacted summary')
    assert.equal(serialized.includes('tok_live_123456'), false, 'Raw Upstash token must never appear in redacted summary')
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('K8.3 V1 failover handles 401 INVALID_KEY without retry, skips 403 WRONG_PLAN, cools 429 & stops on EMPTY_VALID', async () => {
  resetFailoverStateForTests()
  const callLog = []
  const candidates = [
    { keyLabel: 'rail_a/k1', providerId: 'railcore', providerName: 'RailCore', value: 'bad-key-111' },
    { keyLabel: 'rail_b/k1', providerId: 'railradar', providerName: 'RailRadar', value: 'plan-key-222' },
    { keyLabel: 'rail_c/k1', providerId: 'irctc-pnr-status', providerName: 'IRCTC PNR', value: 'good-key-333' }
  ]

  const out = await executeWithFailover({
    capability: 'rail_search',
    candidates,
    maxAttempts: 5,
    retryDelayMs: 1,
    invoke: async (cand) => {
      callLog.push(cand.keyLabel)
      if (cand.keyLabel === 'rail_a/k1') {
        return { ok: false, httpStatus: 401, payload: { message: 'Invalid API key' } }
      }
      if (cand.keyLabel === 'rail_b/k1') {
        return { ok: false, httpStatus: 403, payload: { message: 'PLAN_UPGRADE_REQUIRED for seats' } }
      }
      return { ok: true, httpStatus: 200, data: [{ trainNumber: '12622' }] }
    }
  })

  assert.equal(out.ok, true)
  assert.deepEqual(callLog, ['rail_a/k1', 'rail_b/k1', 'rail_c/k1'], 'Must try each candidate once on non-retryable 401/403 WRONG_PLAN')
  assert.equal(out.provenance.keyLabel, 'rail_c/k1')

  // rail_a/k1 must now be permanently marked INVALID_KEY and skipped
  const checkA = isKeyAvailable('rail_a/k1', 'railcore')
  assert.equal(checkA.allowed, false)
  assert.equal(checkA.reason, ERROR_CLASS.INVALID_KEY)

  // Empty valid (200 []) must NOT trigger failover to second candidate
  resetFailoverStateForTests()
  const emptyLog = []
  const emptyOut = await executeWithFailover({
    capability: 'rail_search',
    candidates,
    maxAttempts: 3,
    invoke: async (cand) => {
      emptyLog.push(cand.keyLabel)
      return { ok: true, isEmptyValid: true, httpStatus: 200, data: [], message: 'No direct trains found' }
    }
  })
  assert.equal(emptyOut.ok, true)
  assert.equal(emptyOut.isEmptyValid, true)
  assert.deepEqual(emptyLog, ['rail_a/k1'], 'EMPTY_VALID must stop immediately without wasting backup quota')
})

test('K8.4 429 RATE_LIMITED triggers immediate cooldown + reserve 20% rail daily quota for direct user searches', () => {
  resetFailoverStateForTests()
  const headers = new Headers({ 'retry-after': '120', 'x-ratelimit-requests-remaining': '15' })
  const classified = classifyUpstreamOutcome({ httpStatus: 429, headers, payload: { message: 'Too many requests' } })
  assert.equal(classified.errorClass, ERROR_CLASS.RATE_LIMITED)

  recordAttemptOutcome({ keyLabel: 'rail_rl/k1', providerId: 'railradar', ok: false, errorClass: ERROR_CLASS.RATE_LIMITED, cooldownMs: classified.cooldownMs, headers })
  const availAfter429 = isKeyAvailable('rail_rl/k1', 'railradar')
  assert.equal(availAfter429.allowed, false)
  assert.equal(availAfter429.reason, ERROR_CLASS.RATE_LIMITED)

  // Simulate 80% of railcore daily cap (default daily cap = 100 -> 80 used)
  for (let i = 0; i < 80; i++) {
    recordAttemptOutcome({ keyLabel: 'trains_railcore/key_1', providerId: 'railcore', ok: true, latencyMs: 50 })
  }
  const bgCheck = isKeyAvailable('trains_railcore/key_1', 'railcore', { isBackgroundPoll: true })
  assert.equal(bgCheck.allowed, false)
  assert.equal(bgCheck.reason, ERROR_CLASS.BUDGET_RESERVED)

  const userCheck = isKeyAvailable('trains_railcore/key_1', 'railcore', { isBackgroundPoll: false })
  assert.equal(userCheck.allowed, true, 'Direct user search must retain access to the reserved final 20% quota')
})

test('K8.5 Live Rail & Flight adapter chains failover transparently under injected 500/429 failures', async () => {
  resetFailoverStateForTests()
  const origFetch = globalThis.fetch
  const origRc = process.env.PROVIDER_RAILCORE_KEY_1
  const origPnr = process.env.PROVIDER_RAPIDAPI_PNR_KEY_1
  const origSky = process.env.PROVIDER_SKYSCANNER_KEY_1
  const origTp = process.env.PROVIDER_TRAVELPAYOUTS_KEY_1

  try {
    process.env.PROVIDER_RAILCORE_KEY_1 = 'rc_secret_val_9991'
    process.env.PROVIDER_RAPIDAPI_PNR_KEY_1 = 'pnr_secret_val_9992'
    process.env.PROVIDER_SKYSCANNER_KEY_1 = 'sky_secret_val_9993'
    process.env.PROVIDER_TRAVELPAYOUTS_KEY_1 = 'tp_secret_val_9994'

    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.includes('railcore')) {
        return new Response(JSON.stringify({ message: 'Internal Server Error' }), { status: 500 })
      }
      if (u.includes('/between/')) {
        return new Response(JSON.stringify({
          success: true,
          data: [{ train_number: '12622', train_name: 'Tamil Nadu Exp', from_station_code: 'NDLS', to_station_code: 'MAS', departure_time: '21:05', arrival_time: '06:15', duration_minutes: 1990 }]
        }), { status: 200 })
      }
      if (u.includes('skyscanner')) {
        return new Response(JSON.stringify({ message: 'Monthly limit reached', 'retry-after': '60' }), { status: 429, headers: { 'x-ratelimit-requests-remaining': '0' } })
      }
      if (u.includes('travelpayouts')) {
        return new Response(JSON.stringify({
          success: true,
          currency: 'inr',
          data: [{ airline: '6E', flight_number: '2114', origin: 'DEL', destination: 'MAA', departure_at: '2026-12-05T10:00:00Z', price: 4850, duration: 165, transfers: 0 }]
        }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }

    const railRes = await searchTrainsViaAdapter({ from: 'NDLS', to: 'MAS', date: '2026-12-05' })
    assert.equal(railRes.ok, true)
    assert.equal(railRes.providerId, 'irctc-pnr-status')
    assert.equal(railRes.routes[0].trainNumber, '12622')

    const flightRes = await searchFlightsViaAdapter({ depIata: 'DEL', arrIata: 'MAA', date: '2026-12-05' })
    assert.equal(flightRes.ok, true)
    assert.equal(flightRes.provenance.providerId, 'travelpayouts')
    assert.equal(flightRes.data.rows[0].sourceBadge, 'CACHED_AFFILIATE')

    const snapStr = JSON.stringify(getFailoverDiagnosticsSnapshot())
    for (const sec of ['rc_secret_val_9991', 'pnr_secret_val_9992', 'sky_secret_val_9993', 'tp_secret_val_9994']) {
      assert.equal(snapStr.includes(sec), false, `Diagnostics snapshot leaked raw secret ${sec}`)
    }
  } finally {
    globalThis.fetch = origFetch
    for (const [k, v] of [['PROVIDER_RAILCORE_KEY_1', origRc], ['PROVIDER_RAPIDAPI_PNR_KEY_1', origPnr], ['PROVIDER_SKYSCANNER_KEY_1', origSky], ['PROVIDER_TRAVELPAYOUTS_KEY_1', origTp]]) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
})

test('K8.6 /api/providers diagnostics fails closed in simulated production and reveals zero raw keys in localhost dev', async () => {
  let outStatus = 200
  let outBody = null
  const mockRes = {
    setHeader() {},
    status(c) { outStatus = c; return this },
    json(b) { outBody = b; return this }
  }

  // Simulated Vercel production without Clerk admin token -> 401 or 403 fail-closed
  const origRegion = process.env.VERCEL_REGION
  process.env.VERCEL_REGION = 'bom1'
  try {
    await handleProvidersDiagnostics({ headers: { host: 'travelmate.app' } }, mockRes)
    assert.ok(outStatus === 401 || outStatus === 403, `Expected fail-closed 401/403 in production, got ${outStatus}`)
    assert.equal(outBody.ok, false)
  } finally {
    if (origRegion === undefined) delete process.env.VERCEL_REGION
    else process.env.VERCEL_REGION = origRegion
  }

  // Localhost dev access -> 200 redacted keys only
  await handleProvidersDiagnostics({ headers: { host: 'localhost:5173' } }, mockRes)
  assert.equal(outStatus, 200)
  assert.equal(outBody.ok, true)
  assert.ok(Array.isArray(outBody.keys))
  assert.ok(outBody.featureFlags && typeof outBody.featureFlags.enableErrorFirewall === 'boolean')
  assert.ok(outBody.snapshotCapabilities && typeof outBody.snapshotCapabilities.gtfsSnapshotMode === 'string')
})

test('CHG-01: Feature flags and env clash quarantine default safely for zero-cost mode', async () => {
  const { getFeatureFlags, isModePairEnabled } = await import('../server/config/featureFlags.js')
  const flags = getFeatureFlags({
    ENABLE_ERROR_FIREWALL: 'true',
    ERROR_FIREWALL_MODE: 'enforce',
    ROUTING_V3_MODES: 'train+only,train+train'
  })
  assert.equal(flags.enableErrorFirewall, true)
  assert.equal(flags.errorFirewallMode, 'enforce')
  assert.equal(isModePairEnabled('train+only', { ROUTING_V3_MODES: 'train+only' }), true)
  assert.equal(isModePairEnabled('train+bus', { ROUTING_V3_MODES: 'train+only' }), false)

  const cfg = getServerConfig({
    envOverride: {
      RAILKIT_BASE_URL: 'https://railkit.in',
      IRCTC_API_BASE_URL: 'https://irctc1.p.rapidapi.com',
      TRAIN_API_PROVIDER: 'rapidapi-irctc1',
      RAIL_PROVIDER: 'auto'
    }
  })
  assert.ok(cfg.diagnostics.quarantinedProviders.includes('railkit'))
  assert.ok(cfg.diagnostics.quarantinedProviders.includes('irctc1'))
  assert.equal(cfg.diagnostics.snapshotCapabilities.hostingBudgetUsd, 0)
})

test('CHG-02: HTTP 400 INVALID_QUERY does not trip circuit breaker & inner adapter cache prevents duplicate upstream calls', async () => {
  resetFailoverStateForTests()

  // 1. 400 Bad Query must classify as INVALID_QUERY and never increment failure counter or open circuit
  for (let i = 0; i < 5; i++) {
    const cls = classifyUpstreamOutcome({ httpStatus: 400, payload: { message: 'Unknown IATA code XXX' } })
    assert.equal(cls.errorClass, ERROR_CLASS.INVALID_QUERY)
    recordAttemptOutcome({ keyLabel: 'tp_400/k1', providerId: 'travelpayouts', ok: false, errorClass: cls.errorClass, message: cls.message })
  }
  const availAfter400s = isKeyAvailable('tp_400/k1', 'travelpayouts')
  assert.equal(availAfter400s.allowed, true, '400 INVALID_QUERY must never trip provider circuit breaker')

  // 2. Repeated searchTrainsViaAdapter + searchFlightsViaAdapter must hit inner cache cleanly
  const origFetch = globalThis.fetch
  const origRc = process.env.PROVIDER_RAILCORE_KEY_1
  const origTp = process.env.PROVIDER_TRAVELPAYOUTS_KEY_1
  let railCalls = 0
  let tpCalls = 0
  try {
    process.env.PROVIDER_RAILCORE_KEY_1 = 'rc_cache_test_991'
    process.env.PROVIDER_TRAVELPAYOUTS_KEY_1 = 'tp_cache_test_992'
    globalThis.fetch = async (url) => {
      const u = String(url)
      if (u.includes('railcore')) {
        railCalls += 1
        return new Response(JSON.stringify({
          success: true,
          data: { trains: [{ train_number: '12622', train_name: 'Tamil Nadu Exp', from_station_code: 'NDLS', to_station_code: 'MAS', departure_time: '21:05', arrival_time: '06:15', duration_minutes: 1990 }] }
        }), { status: 200 })
      }
      if (u.includes('travelpayouts')) {
        tpCalls += 1
        return new Response(JSON.stringify({
          success: true,
          currency: 'inr',
          data: [{ airline: '6E', flight_number: '2114', origin: 'DEL', destination: 'BOM', departure_at: '2026-12-12T10:00:00Z', price: 4200, duration: 130, transfers: 0 }]
        }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }

    const r1 = await searchTrainsViaAdapter({ from: 'NDLS', to: 'MAS', date: '2026-12-12' })
    const r2 = await searchTrainsViaAdapter({ from: 'NDLS', to: 'MAS', date: '2026-12-12' })
    assert.equal(r1.ok, true)
    assert.equal(r2.ok, true)
    assert.equal(r2.fromInnerCache, true)
    assert.equal(railCalls, 1, 'Second identical rail search must hit inner cache (1 upstream call total)')

    const f1 = await searchFlightsViaAdapter({ depIata: 'DEL', arrIata: 'BOM', date: '2026-12-12', preferCachedAffiliate: true })
    const f2 = await searchFlightsViaAdapter({ depIata: 'DEL', arrIata: 'BOM', date: '2026-12-12', preferCachedAffiliate: true })
    assert.equal(f1.ok, true)
    assert.equal(f2.ok, true)
    assert.equal(f2.fromInnerCache, true)
    assert.equal(tpCalls, 1, 'Second identical flight search must hit inner cache (1 upstream call total)')
  } finally {
    globalThis.fetch = origFetch
    if (origRc === undefined) delete process.env.PROVIDER_RAILCORE_KEY_1
    else process.env.PROVIDER_RAILCORE_KEY_1 = origRc
    if (origTp === undefined) delete process.env.PROVIDER_TRAVELPAYOUTS_KEY_1
    else process.env.PROVIDER_TRAVELPAYOUTS_KEY_1 = origTp
  }
})
