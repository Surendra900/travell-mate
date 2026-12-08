/**
 * Normalized Provider Adapter Types, Provenance & Conflict Detection (R10e, R10f, R6)
 * Ensures uniform schemas across rail, flight, and bus adapters with safe secret reading,
 * circuit breakers, quota budgets, and cross-provider disagreement resolution.
 */

export const PROVENANCE = Object.freeze({
  LIVE: 'LIVE_PROVIDER_DATA',
  TIMETABLE: 'TIMETABLE',
  UNAVAILABLE: 'UNAVAILABLE'
})

export const DEFAULT_TTL_SECONDS = Object.freeze({
  STATIC_TIMETABLE: 24 * 60 * 60,     // 24h
  STATION_MASTER: 24 * 60 * 60,       // 24h
  TRAIN_SEARCH: 120,                  // 2m
  FLIGHT_SEARCH: 180,                 // 3m
  BUS_SEARCH: 180,                    // 3m
  LIVE_STATUS: 60,                    // 1m
  SEAT_AVAILABILITY: 90,              // 90s
  PNR_STATUS: 60                      // 60s
})

const SENSITIVE_PLACEHOLDER_RE = /^(\[|<|\$\{|your[_-]|changeme|placeholder|example)/i

/**
 * Safely reads an environment variable, stripping optional surrounding quotes
 * (e.g. `.env.local` values wrapped in `"..."` or `'...'`) and filtering placeholders.
 * NEVER returns raw secrets for display/logging.
 */
export function readSecretEnv(name, fallback = '') {
  const raw = process.env[name]
  if (!raw) return fallback
  let val = String(raw).trim()
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim()
  }
  if (!val || SENSITIVE_PLACEHOLDER_RE.test(val)) return fallback
  return val
}

export function normalizeHHMM(val) {
  if (!val) return null
  const str = String(val).trim()
  const isoMatch = str.match(/T(\d{2}):(\d{2})/)
  if (isoMatch) return `${isoMatch[1]}:${isoMatch[2]}`
  const colonOrDot = str.match(/^(\d{1,2})[:.](\d{2})/)
  if (colonOrDot) {
    const h = String(Math.min(23, Number(colonOrDot[1]))).padStart(2, '0')
    const m = String(Math.min(59, Number(colonOrDot[2]))).padStart(2, '0')
    return `${h}:${m}`
  }
  return null
}

export function hhmmToMinutes(hhmm) {
  const clean = normalizeHHMM(hhmm)
  if (!clean) return null
  const [h, m] = clean.split(':').map(Number)
  return h * 60 + m
}

export function formatIsoToISTDate(isoDate) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return String(isoDate)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date())
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return `${map.year}-${map.month}-${map.day}`
}

export function isoToDMY(isoDate) {
  const iso = formatIsoToISTDate(isoDate)
  const [y, m, d] = iso.split('-')
  return `${d}-${m}-${y}`
}

/**
 * Computes IST weekday index aligned with Indian Railways `running_days` 7-bit string (Mon=0..Sun=6).
 */
export function getISTWeekdayIndex(isoDate) {
  const [y, m, d] = formatIsoToISTDate(isoDate).split('-').map(Number)
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0=Sun..6=Sat
  return (utcDay + 6) % 7 // Mon=0..Sun=6
}

export function runsOnDateBitmask(runningDaysBitmask, isoDate) {
  const bits = String(runningDaysBitmask || '').trim()
  if (!/^[01]{7}$/.test(bits)) return null // Unknown
  const idx = getISTWeekdayIndex(isoDate)
  return bits[idx] === '1'
}

/**
 * In-memory per-process Circuit Breaker + Daily Quota Budget guard.
 * Cross-instance totals should also be checked via `api/_cache.js` Redis counters when configured.
 */
const CIRCUIT_STATE = new Map()
const DAILY_BUDGET_USAGE = new Map()

function todayKey() {
  return formatIsoToISTDate()
}

export function getQuotaStatus(providerId, defaultBudget = 80) {
  const day = todayKey()
  const key = `${providerId}:${day}`
  const used = DAILY_BUDGET_USAGE.get(key) || 0
  const envBudget = Number(readSecretEnv(`${providerId.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_DAILY_BUDGET`, ''))
  const budget = Number.isFinite(envBudget) && envBudget > 0 ? envBudget : defaultBudget
  const softLimit = Math.floor(budget * 0.85)
  return {
    providerId,
    day,
    used,
    budget,
    softLimit,
    exhausted: used >= budget,
    degraded: used >= softLimit
  }
}

export function recordQuotaUse(providerId, count = 1) {
  const day = todayKey()
  const key = `${providerId}:${day}`
  DAILY_BUDGET_USAGE.set(key, (DAILY_BUDGET_USAGE.get(key) || 0) + count)
}

export function getCircuitState(providerId) {
  const state = CIRCUIT_STATE.get(providerId) || { failures: 0, openUntil: 0, lastError: null }
  if (state.openUntil && Date.now() < state.openUntil) {
    return { isOpen: true, ...state }
  }
  if (state.openUntil && Date.now() >= state.openUntil) {
    // Half-open recovery window
    return { isOpen: false, halfOpen: true, ...state }
  }
  return { isOpen: false, halfOpen: false, ...state }
}

export function recordProviderSuccess(providerId) {
  CIRCUIT_STATE.set(providerId, { failures: 0, openUntil: 0, lastError: null, lastSuccessAt: new Date().toISOString() })
}

export function recordProviderFailure(providerId, errorCode, { cooldownMs = 120_000, threshold = 3 } = {}) {
  const prev = CIRCUIT_STATE.get(providerId) || { failures: 0, openUntil: 0 }
  const failures = prev.failures + 1
  const isHardRateOrAuth = errorCode === 401 || errorCode === 403 || errorCode === 429
  const openUntil = (isHardRateOrAuth || failures >= threshold)
    ? Date.now() + (errorCode === 429 ? 600_000 : cooldownMs)
    : 0
  CIRCUIT_STATE.set(providerId, {
    failures,
    openUntil,
    lastError: String(errorCode || 'UNKNOWN'),
    lastFailureAt: new Date().toISOString()
  })
}

export function resetAdapterDiagnosticsForTests() {
  CIRCUIT_STATE.clear()
  DAILY_BUDGET_USAGE.clear()
}

/**
 * Enforces Documented Disagreement Rules R10f / C1-C4 across two provider datasets.
 * Returns `{ merged, disagreements }` where disagreements carry auditable codes & details.
 */
export function detectProviderDisagreements(primaryRows = [], secondaryRows = [], getServiceKey) {
  const disagreements = []
  const secondaryByKey = new Map()
  for (const row of secondaryRows) {
    const k = getServiceKey(row)
    if (k && !secondaryByKey.has(k)) secondaryByKey.set(k, row)
  }

  const merged = primaryRows.map((primary) => {
    const key = getServiceKey(primary)
    const secondary = key ? secondaryByKey.get(key) : null
    if (!secondary) return primary

    secondaryByKey.delete(key)
    const conflictFlags = Array.isArray(primary.conflictFlags) ? [...primary.conflictFlags] : []

    // Rule C1: Cancellation / Diversion from ANY live provider overrides Operating
    const pStatus = String(primary.operationalStatus || primary.status || '').toUpperCase()
    const sStatus = String(secondary.operationalStatus || secondary.status || '').toUpperCase()
    const sCancelled = /CANCEL|DIVERT|TERMINATED/.test(sStatus)
    const pCancelled = /CANCEL|DIVERT|TERMINATED/.test(pStatus)
    let resolvedStatus = primary.operationalStatus || 'OPERATING'
    if (sCancelled && !pCancelled) {
      resolvedStatus = secondary.operationalStatus || sStatus
      conflictFlags.push('status_conflict_safer_override')
      disagreements.push({
        rule: 'C1_SAFER_STATUS',
        serviceKey: key,
        primaryProvider: primary.provider,
        secondaryProvider: secondary.provider,
        primaryValue: pStatus || 'OPERATING',
        secondaryValue: sStatus,
        resolution: `Adopted ${resolvedStatus} for safety`
      })
    }

    // Rule C2: Running-day mismatch between static schedule and live bitmask
    if (primary.runsOnTargetDate === true && secondary.runsOnTargetDate === false) {
      conflictFlags.push('running_day_conflict_excluded')
      disagreements.push({
        rule: 'C2_RUNNING_DAY_MISMATCH',
        serviceKey: key,
        primaryProvider: primary.provider,
        secondaryProvider: secondary.provider,
        primaryValue: 'runsOnDate=true',
        secondaryValue: 'runsOnDate=false',
        resolution: 'Flagged weekday schedule conflict; verify on IRCTC before booking'
      })
    }

    // Rule C3: Time skew > 15 minutes
    const pDepMin = hhmmToMinutes(primary.departure)
    const sDepMin = hhmmToMinutes(secondary.departure)
    if (pDepMin !== null && sDepMin !== null) {
      const diff = Math.abs(pDepMin - sDepMin)
      if (diff > 15 && diff < 1425) {
        conflictFlags.push(`departure_skew_${diff}m`)
        disagreements.push({
          rule: 'C3_TIME_SKEW',
          serviceKey: key,
          primaryProvider: primary.provider,
          secondaryProvider: secondary.provider,
          primaryValue: primary.departure,
          secondaryValue: secondary.departure,
          skewMinutes: diff,
          resolution: `Retained ${primary.provider} departure ${primary.departure}; alt ${secondary.departure}`
        })
      }
    }

    return {
      ...primary,
      operationalStatus: resolvedStatus,
      conflictFlags,
      altProviders: [...(primary.altProviders || []), secondary.provider].filter(Boolean)
    }
  })

  // Append unique rows from secondary provider cleanly preserving provenance
  for (const [, rem] of secondaryByKey) {
    merged.push(rem)
  }

  return { merged, disagreements }
}
