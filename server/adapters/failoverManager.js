/**
 * Key-Pool Failover State Machine, Persistent Quota Counters & Provenance Tracker (K4, K5, K7, U2)
 * - Classifies HTTP/network errors accurately (401/403 INVALID_KEY no-retry, 403 WRONG_PLAN,
 *   429 RATE_LIMITED w/ Retry-After cooldown, QUOTA_EXHAUSTED, 5XX/TIMEOUT retry, MALFORMED, EMPTY_VALID).
 * - Tracks per-key minute, daily, and monthly quota usage (persisted to Upstash Redis when active).
 * - Reserves final 20% of rail daily budget strictly for direct user rail searches over background polling.
 */
import { performance } from 'node:perf_hooks'
import { getServerConfig } from '../config/envConfig.js'
import { resetCacheForTests } from '../../api/_cache.js'

export const ERROR_CLASS = Object.freeze({
  NONE: 'NONE',
  INVALID_KEY: 'INVALID_KEY',
  WRONG_PLAN: 'WRONG_PLAN',
  RATE_LIMITED: 'RATE_LIMITED',
  QUOTA_EXHAUSTED: 'QUOTA_EXHAUSTED',
  UPSTREAM_5XX: 'UPSTREAM_5XX',
  TIMEOUT: 'TIMEOUT',
  NETWORK_ERROR: 'NETWORK_ERROR',
  MALFORMED_RESPONSE: 'MALFORMED_RESPONSE',
  INVALID_QUERY: 'INVALID_QUERY',
  EMPTY_VALID: 'EMPTY_VALID',
  BUDGET_RESERVED: 'BUDGET_RESERVED'
})

const DEFAULT_MONTHLY_CAPS = Object.freeze({
  'railcore': 500,
  'irctc-pnr-status': 100,
  'railradar': 100,
  'railkit': 50,
  'skyscanner-flights4': 100,
  'travelpayouts': 100_000,
  'duffel': 10_000,
  'aerodatabox': 400,
  'delhi-otd': 50_000,
  'gemini': 15_000
})

const DEFAULT_DAILY_CAPS = Object.freeze({
  'railcore': 100,
  'irctc-pnr-status': 40,
  'railradar': 25,
  'railkit': 20,
  'skyscanner-flights4': 40,
  'travelpayouts': 5_000,
  'duffel': 500,
  'aerodatabox': 100,
  'delhi-otd': 5_000,
  'gemini': 1_500
})

const keyStates = new Map()
const providerStates = new Map()
const capabilityTimestamps = new Map()
const inFlightCoalesce = new Map()

function todayISTKey() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return `${m.year}-${m.month}-${m.day}`
}

function monthISTKey() {
  return todayISTKey().slice(0, 7)
}

function minuteKey() {
  return Math.floor(Date.now() / 60_000)
}

function ensureKeyState(keyLabel, providerId) {
  const day = todayISTKey()
  const month = monthISTKey()
  const min = minuteKey()
  let st = keyStates.get(keyLabel)
  if (!st) {
    st = {
      keyLabel,
      providerId,
      status: 'READY',
      invalidPermanent: false,
      invalidReason: null,
      cooldownUntil: 0,
      quotaResetAt: 0,
      consecutiveFailures: 0,
      minuteBucket: min,
      minuteCount: 0,
      dayBucket: day,
      dayCount: 0,
      monthBucket: month,
      monthCount: 0,
      providerRemaining: null,
      providerLimit: null,
      lastLatencyMs: null,
      lastSuccessAt: null,
      lastErrorClass: ERROR_CLASS.NONE,
      lastErrorAt: null,
      lastErrorMessage: null
    }
    keyStates.set(keyLabel, st)
  }
  if (st.minuteBucket !== min) {
    st.minuteBucket = min
    st.minuteCount = 0
  }
  if (st.dayBucket !== day) {
    st.dayBucket = day
    st.dayCount = 0
    if (st.status === 'QUOTA_EXHAUSTED' && Date.now() >= st.quotaResetAt) st.status = 'READY'
  }
  if (st.monthBucket !== month) {
    st.monthBucket = month
    st.monthCount = 0
    st.quotaResetAt = 0
    if (st.status === 'QUOTA_EXHAUSTED') st.status = 'READY'
  }
  return st
}

function ensureProviderState(providerId) {
  let st = providerStates.get(providerId)
  if (!st) {
    st = {
      providerId,
      consecutiveFailures: 0,
      openUntil: 0,
      lastStatus: 'READY',
      lastSuccessAt: null,
      lastErrorClass: ERROR_CLASS.NONE
    }
    providerStates.set(providerId, st)
  }
  return st
}

async function persistQuotaAsync(st) {
  try {
    const cfg = getServerConfig()
    if (!cfg.endpoints.upstashUrl || !cfg.endpoints.upstashToken) return
    const cmds = [
      ['INCR', `travelmate:quota:${st.keyLabel}:m:${st.minuteBucket}`],
      ['EXPIRE', `travelmate:quota:${st.keyLabel}:m:${st.minuteBucket}`, 120],
      ['INCR', `travelmate:quota:${st.keyLabel}:d:${st.dayBucket}`],
      ['EXPIRE', `travelmate:quota:${st.keyLabel}:d:${st.dayBucket}`, 172_800],
      ['INCR', `travelmate:quota:${st.keyLabel}:mo:${st.monthBucket}`],
      ['EXPIRE', `travelmate:quota:${st.keyLabel}:mo:${st.monthBucket}`, 2_764_800]
    ]
    await fetch(`${cfg.endpoints.upstashUrl}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.endpoints.upstashToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmds)
    }).catch(() => {})
  } catch {}
}

export function classifyUpstreamOutcome({ httpStatus, error, payload, text, headers }) {
  if (error) {
    if (error.name === 'AbortError' || error.code === 'SEARCH_TIMEOUT' || /timeout|aborted/i.test(error.message || '')) {
      return { errorClass: ERROR_CLASS.TIMEOUT, retryable: true, message: error.message || 'Upstream request timed out' }
    }
    return { errorClass: ERROR_CLASS.NETWORK_ERROR, retryable: true, message: error.message || 'Network connection failed' }
  }

  const hdrRemaining = headers?.get?.('x-ratelimit-requests-remaining') ?? headers?.get?.('x-ratelimit-remaining') ?? null
  const msg = String(payload?.message || payload?.error?.message || payload?.error?.code || text || '').slice(0, 220)

  if (httpStatus === 401) {
    return { errorClass: ERROR_CLASS.INVALID_KEY, retryable: false, message: msg || 'Unauthorized API key (HTTP 401)' }
  }
  if (httpStatus === 403) {
    if (/plan|upgrade|subscription|subscribed|not subscribed/i.test(msg)) {
      return { errorClass: ERROR_CLASS.WRONG_PLAN, retryable: false, message: msg || 'Plan subscription does not cover endpoint (HTTP 403)' }
    }
    return { errorClass: ERROR_CLASS.INVALID_KEY, retryable: false, message: msg || 'Forbidden / invalid API key (HTTP 403)' }
  }
  if (httpStatus === 429) {
    if (/monthly|quota.*exceeded|exceeded.*quota|0\s*remaining/i.test(msg) || hdrRemaining === '0') {
      return { errorClass: ERROR_CLASS.QUOTA_EXHAUSTED, retryable: false, message: msg || 'Provider quota exhausted (HTTP 429)' }
    }
    const retrySec = Number(headers?.get?.('retry-after') || 0) || 60
    return { errorClass: ERROR_CLASS.RATE_LIMITED, retryable: true, cooldownMs: Math.min(600_000, Math.max(5_000, retrySec * 1000)), message: msg || 'Rate limit exceeded (HTTP 429)' }
  }
  if (httpStatus >= 500) {
    return { errorClass: ERROR_CLASS.UPSTREAM_5XX, retryable: true, message: msg || `Provider server error (HTTP ${httpStatus})` }
  }
  if (httpStatus >= 400) {
    // 4xx input/path errors (e.g. bad IATA code) must NEVER blame provider health or trip circuit breaker
    return { errorClass: ERROR_CLASS.INVALID_QUERY, retryable: false, message: msg || `Rejected query / bad parameter HTTP ${httpStatus}` }
  }
  return { errorClass: ERROR_CLASS.NONE, retryable: false, message: 'OK' }
}

export function isKeyAvailable(keyLabel, providerId, { isBackgroundPoll = false } = {}) {
  const st = ensureKeyState(keyLabel, providerId)
  const pst = ensureProviderState(providerId)
  const now = Date.now()
  if (st.invalidPermanent) return { allowed: false, reason: ERROR_CLASS.INVALID_KEY }
  if (pst.openUntil > now) return { allowed: false, reason: pst.lastErrorClass || ERROR_CLASS.UPSTREAM_5XX }
  if (st.cooldownUntil > now) return { allowed: false, reason: ERROR_CLASS.RATE_LIMITED }
  if (st.quotaResetAt > now) return { allowed: false, reason: ERROR_CLASS.QUOTA_EXHAUSTED }

  const dailyCap = DEFAULT_DAILY_CAPS[providerId] ?? 100
  const monthlyCap = DEFAULT_MONTHLY_CAPS[providerId] ?? 500
  if (st.providerRemaining !== null && Number(st.providerRemaining) <= 0) {
    return { allowed: false, reason: ERROR_CLASS.QUOTA_EXHAUSTED }
  }
  if (st.monthCount >= monthlyCap) return { allowed: false, reason: ERROR_CLASS.QUOTA_EXHAUSTED }
  if (st.dayCount >= dailyCap) return { allowed: false, reason: ERROR_CLASS.QUOTA_EXHAUSTED }
  if (isBackgroundPoll && st.dayCount >= Math.floor(dailyCap * 0.8)) {
    return { allowed: false, reason: ERROR_CLASS.BUDGET_RESERVED }
  }
  return { allowed: true, reason: null }
}

export function recordAttemptOutcome({
  keyLabel,
  providerId,
  capability = 'general',
  ok,
  errorClass = ERROR_CLASS.NONE,
  message = '',
  latencyMs = 0,
  cooldownMs = 0,
  headers = null
}) {
  const st = ensureKeyState(keyLabel, providerId)
  const pst = ensureProviderState(providerId)
  const now = Date.now()

  st.minuteCount += 1
  st.dayCount += 1
  st.monthCount += 1
  st.lastLatencyMs = Number(latencyMs.toFixed(1))

  const rem = headers?.get?.('x-ratelimit-requests-remaining') ?? headers?.get?.('x-ratelimit-remaining')
  const lim = headers?.get?.('x-ratelimit-requests-limit') ?? headers?.get?.('x-ratelimit-limit')
  if (rem !== null && rem !== undefined && rem !== '') st.providerRemaining = Number(rem)
  if (lim !== null && lim !== undefined && lim !== '') st.providerLimit = Number(lim)

  persistQuotaAsync(st)

  if (ok || errorClass === ERROR_CLASS.EMPTY_VALID) {
    st.status = 'HEALTHY'
    st.consecutiveFailures = 0
    st.cooldownUntil = 0
    st.lastSuccessAt = new Date(now).toISOString()
    st.lastErrorClass = errorClass === ERROR_CLASS.EMPTY_VALID ? ERROR_CLASS.EMPTY_VALID : ERROR_CLASS.NONE
    st.lastErrorMessage = errorClass === ERROR_CLASS.EMPTY_VALID ? (message || 'Empty valid result') : null

    pst.consecutiveFailures = 0
    pst.openUntil = 0
    pst.lastStatus = 'HEALTHY'
    pst.lastSuccessAt = st.lastSuccessAt
    capabilityTimestamps.set(capability, st.lastSuccessAt)
    return
  }

  st.lastErrorClass = errorClass
  st.lastErrorAt = new Date(now).toISOString()
  st.lastErrorMessage = String(message || errorClass).slice(0, 220)
  if (errorClass === ERROR_CLASS.INVALID_QUERY) {
    return
  }
  st.consecutiveFailures += 1

  if (errorClass === ERROR_CLASS.INVALID_KEY) {
    st.invalidPermanent = true
    st.status = 'INVALID_KEY'
    st.invalidReason = st.lastErrorMessage
  } else if (errorClass === ERROR_CLASS.WRONG_PLAN) {
    st.status = 'WRONG_PLAN'
    st.cooldownUntil = now + 3_600_000
  } else if (errorClass === ERROR_CLASS.QUOTA_EXHAUSTED) {
    st.status = 'QUOTA_EXHAUSTED'
    const resetSec = Number(headers?.get?.('x-ratelimit-requests-reset') || 0) || 86_400
    st.quotaResetAt = now + Math.min(31 * 86_400_000, Math.max(3_600_000, resetSec * 1000))
  } else if (errorClass === ERROR_CLASS.RATE_LIMITED) {
    st.status = 'RATE_LIMITED'
    st.cooldownUntil = now + (cooldownMs || 60_000)
  } else {
    st.status = 'DEGRADED'
    if (st.consecutiveFailures >= 3) {
      pst.consecutiveFailures = st.consecutiveFailures
      pst.openUntil = now + 90_000
      pst.lastStatus = 'CIRCUIT_OPEN'
      pst.lastErrorClass = errorClass
    }
  }
}

/**
 * Executes an ordered failover chain across healthy keys/providers,
 * coalescing concurrent identical calls and capping upstream attempts.
 */
export async function executeWithFailover({
  capability,
  coalesceKey = null,
  candidates = [],
  maxAttempts = 3,
  isBackgroundPoll = false,
  retryDelayMs = 250,
  invoke
}) {
  if (coalesceKey && inFlightCoalesce.has(coalesceKey)) {
    const shared = await inFlightCoalesce.get(coalesceKey)
    return { ...shared, coalesced: true }
  }

  const runner = (async () => {
    const attemptsLog = []
    let upstreamAttempts = 0

    for (const candidate of candidates) {
      if (upstreamAttempts >= maxAttempts) break
      const { keyLabel, providerId } = candidate
      const gate = isKeyAvailable(keyLabel, providerId, { isBackgroundPoll })
      if (!gate.allowed) {
        attemptsLog.push({ keyLabel, providerId, skipped: true, errorClass: gate.reason })
        continue
      }

      const maxPerCandidate = 2
      for (let tryIdx = 0; tryIdx < maxPerCandidate && upstreamAttempts < maxAttempts; tryIdx++) {
        upstreamAttempts += 1
        const t0 = performance.now()
        try {
          const out = await invoke(candidate, tryIdx)
          const latencyMs = performance.now() - t0
          const headers = out?.headers || null

          if (out?.isEmptyValid) {
            recordAttemptOutcome({ keyLabel, providerId, capability, ok: true, errorClass: ERROR_CLASS.EMPTY_VALID, message: out.message, latencyMs, headers })
            attemptsLog.push({ keyLabel, providerId, status: out.httpStatus || 200, errorClass: ERROR_CLASS.EMPTY_VALID, elapsedMs: Number(latencyMs.toFixed(1)) })
            return {
              ok: true,
              isEmptyValid: true,
              data: out.data,
              message: out.message || 'No matching services found for query.',
              provenance: {
                source: 'API',
                provider: candidate.providerName || providerId,
                providerId,
                keyLabel,
                fetched_at: new Date().toISOString(),
                dataAgeMs: 0,
                confidence: candidate.confidence ?? 0.95
              },
              attempts: attemptsLog
            }
          }

          if (out?.ok) {
            recordAttemptOutcome({ keyLabel, providerId, capability, ok: true, latencyMs, headers })
            attemptsLog.push({ keyLabel, providerId, status: out.httpStatus || 200, errorClass: ERROR_CLASS.NONE, elapsedMs: Number(latencyMs.toFixed(1)) })
            return {
              ok: true,
              isEmptyValid: false,
              data: out.data,
              message: out.message || null,
              provenance: {
                source: candidate.source || 'API',
                provider: candidate.providerName || providerId,
                providerId,
                keyLabel,
                fetched_at: new Date().toISOString(),
                dataAgeMs: out.dataAgeMs ?? 0,
                confidence: candidate.confidence ?? 0.95
              },
              attempts: attemptsLog
            }
          }

          const classified = classifyUpstreamOutcome({
            httpStatus: out?.httpStatus || 502,
            payload: out?.payload,
            text: out?.text,
            headers
          })
          recordAttemptOutcome({
            keyLabel,
            providerId,
            capability,
            ok: false,
            errorClass: out?.malformed ? ERROR_CLASS.MALFORMED_RESPONSE : classified.errorClass,
            message: out?.errorMessage || classified.message,
            latencyMs,
            cooldownMs: classified.cooldownMs,
            headers
          })
          attemptsLog.push({
            keyLabel,
            providerId,
            status: out?.httpStatus || 502,
            errorClass: out?.malformed ? ERROR_CLASS.MALFORMED_RESPONSE : classified.errorClass,
            message: out?.errorMessage || classified.message,
            elapsedMs: Number(latencyMs.toFixed(1))
          })

          // Never retry 401/403 invalid key, wrong plan, quota exhausted, or 429 on same key
          if (!classified.retryable || classified.errorClass === ERROR_CLASS.RATE_LIMITED) break
          if (tryIdx === 0 && retryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, retryDelayMs))
          }
        } catch (err) {
          const latencyMs = performance.now() - t0
          const classified = classifyUpstreamOutcome({ error: err })
          recordAttemptOutcome({
            keyLabel,
            providerId,
            capability,
            ok: false,
            errorClass: classified.errorClass,
            message: classified.message,
            latencyMs
          })
          attemptsLog.push({
            keyLabel,
            providerId,
            status: err.name === 'AbortError' ? 504 : 502,
            errorClass: classified.errorClass,
            message: classified.message,
            elapsedMs: Number(latencyMs.toFixed(1))
          })
          if (!classified.retryable) break
          if (tryIdx === 0 && retryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, retryDelayMs))
          }
        }
      }
    }

    const lastFailure = attemptsLog.filter((a) => a.errorClass && a.errorClass !== ERROR_CLASS.NONE).slice(-1)[0] || null
    return {
      ok: false,
      isEmptyValid: false,
      data: null,
      errorClass: lastFailure?.errorClass || ERROR_CLASS.QUOTA_EXHAUSTED,
      message: lastFailure?.message || 'All configured providers for this capability failed or exhausted quota.',
      attempts: attemptsLog
    }
  })()

  if (coalesceKey) inFlightCoalesce.set(coalesceKey, runner)
  try {
    return await runner
  } finally {
    if (coalesceKey) inFlightCoalesce.delete(coalesceKey)
  }
}

export function getFailoverDiagnosticsSnapshot() {
  const cfg = getServerConfig()
  const keyRows = []
  const now = Date.now()
  for (const list of Object.values(cfg.pools)) {
    for (const item of list) {
      const st = ensureKeyState(item.keyLabel, item.providerId)
      const dailyCap = DEFAULT_DAILY_CAPS[item.providerId] ?? 100
      const monthlyCap = DEFAULT_MONTHLY_CAPS[item.providerId] ?? 500
      keyRows.push({
        keyLabel: item.keyLabel,
        envVar: item.envVar,
        providerId: item.providerId,
        masked: item.masked,
        plan: item.plan,
        envMode: item.envMode,
        status: st.invalidPermanent ? 'INVALID_KEY' : (st.cooldownUntil > now ? 'COOLDOWN_429' : st.status),
        lastErrorClass: st.lastErrorClass,
        lastErrorMessage: st.lastErrorMessage,
        lastSuccessAt: st.lastSuccessAt,
        lastLatencyMs: st.lastLatencyMs,
        quotaUsedToday: st.dayCount,
        quotaRemainingToday: Math.max(0, dailyCap - st.dayCount),
        quotaUsedMonth: st.monthCount,
        quotaRemainingMonth: st.providerRemaining !== null ? st.providerRemaining : Math.max(0, monthlyCap - st.monthCount),
        providerHeaderLimit: st.providerLimit
      })
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    capabilitiesFreshness: Object.fromEntries(capabilityTimestamps.entries()),
    keys: keyRows,
    configDiagnostics: cfg.diagnostics
  }
}

export function resetFailoverStateForTests() {
  keyStates.clear()
  providerStates.clear()
  capabilityTimestamps.clear()
  inFlightCoalesce.clear()
  resetCacheForTests()
}

export function getTestFetchTag() {
  if (!process.env.NODE_TEST_CONTEXT) return 'live'
  if (!globalThis.__tmAdapterFetchIds) globalThis.__tmAdapterFetchIds = new WeakMap()
  if (!globalThis.__tmAdapterFetchSeq) globalThis.__tmAdapterFetchSeq = 0
  if (typeof globalThis.fetch === 'function') {
    if (!globalThis.__tmAdapterFetchIds.has(globalThis.fetch)) {
      globalThis.__tmAdapterFetchIds.set(globalThis.fetch, ++globalThis.__tmAdapterFetchSeq)
    }
    return `tf_${globalThis.__tmAdapterFetchIds.get(globalThis.fetch)}`
  }
  return 'tf_0'
}
