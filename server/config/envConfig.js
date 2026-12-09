/**
 * Centralized Schema-Validated Server Configuration & Key Pool Registry (K1-K6)
 * Reads `.env` -> `.env.<NODE_ENV>` -> `.env.local` + `process.env`, strips whitespace/quotes/CRLF,
 * detects intra-file clashes & browser-leak prefixes (`VITE_`, `NEXT_PUBLIC_`, `REACT_APP_`),
 * rejects placeholders, and validates with Zod without ever logging secret values.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { getFeatureFlagsSnapshot } from './featureFlags.js'

const PLACEHOLDER_RE = /^(\[|<|\$\{|your[_-]|changeme|placeholder|example|replace[_-]|add[_-]|paste[_-]|dummy|sample|test_here|xxx)/i
const PUBLIC_LEAK_PREFIX_RE = /^(VITE_|NEXT_PUBLIC_|REACT_APP_)/
const SAFE_PUBLIC_ENV_NAMES = new Set([
  'VITE_CLERK_PUBLISHABLE_KEY',
  'VITE_SENTRY_DSN',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY'
])

export class ConfigValidationError extends Error {
  constructor(message, issues = []) {
    super(message)
    this.name = 'ConfigValidationError'
    this.code = 'CONFIG_VALIDATION_ERROR'
    this.issues = issues
  }
}

export function maskSecretValue(val = '') {
  const s = String(val || '').trim()
  if (!s) return '[EMPTY]'
  if (s.length <= 8) return `[len=${s.length}]`
  return `***${s.slice(-4)} (len=${s.length})`
}

export function cleanEnvValue(raw = '') {
  if (raw === undefined || raw === null) return ''
  let v = String(raw).replace(/\r/g, '').trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim()
  }
  if (!v || PLACEHOLDER_RE.test(v)) return ''
  return v
}

function isUrl(val) {
  if (!val) return true
  try {
    const u = new URL(val)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * Parses env files on disk without mutating or printing secrets, tracking duplicate/clash warnings.
 */
export function scanEnvFiles(rootDir = process.cwd()) {
  const envName = process.env.NODE_ENV || 'development'
  const candidateFiles = ['.env', `.env.${envName}`, '.env.local']
  const merged = {}
  const clashes = []
  const fileReports = []

  for (const fname of candidateFiles) {
    const fpath = path.join(rootDir, fname)
    if (!fs.existsSync(fpath)) continue
    const raw = fs.readFileSync(fpath, 'utf8')
    const lines = raw.split(/\r?\n/)
    const fileSeen = new Map()

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = lines[i].indexOf('=')
      if (eq <= 0) continue
      const key = lines[i].slice(0, eq).trim()
      const rawVal = lines[i].slice(eq + 1)
      const val = cleanEnvValue(rawVal)
      const isPlaceholder = !val && Boolean(rawVal.trim().replace(/^["']|["']$/g, ''))

      if (fileSeen.has(key)) {
        const prev = fileSeen.get(key)
        clashes.push({
          type: 'duplicate_in_file',
          file: fname,
          variable: key,
          lines: [prev.line, i + 1],
          prevTail: maskSecretValue(prev.raw),
          newTail: isPlaceholder ? '[PLACEHOLDER]' : maskSecretValue(val),
          resolution: val ? 'kept_non_placeholder_latest' : 'ignored_empty_override'
        })
      } else if (merged[key] !== undefined && merged[key] !== val && val) {
        clashes.push({
          type: 'override_across_files',
          file: fname,
          variable: key,
          prevTail: maskSecretValue(merged[key]),
          newTail: maskSecretValue(val)
        })
      }

      fileSeen.set(key, { line: i + 1, raw: rawVal.trim() })
      // Prefer valid non-placeholder values if duplicate placeholder appeared later, otherwise bottom-wins
      if (val) merged[key] = val
      else if (merged[key] === undefined) merged[key] = ''
    }
    fileReports.push({ file: fname, entries: fileSeen.size })
  }

  return { merged, clashes, fileReports }
}

const positiveInt = (def) => z.preprocess((v) => {
  if (v === '' || v === undefined || v === null) return def
  const n = Number(v)
  return Number.isFinite(n) ? n : v
}, z.number().int().min(1).max(1_000_000))

const optionalHttpsUrl = z.string().optional().default('').refine(isUrl, 'Must be valid http(s) URL')

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  RAIL_PROVIDER: z.enum(['auto', 'railcore', 'irctc-pnr-status', 'railradar', 'railkit', 'irctc-train-api', 'timetable']).default('auto'),
  FLIGHT_PROVIDER: z.enum(['auto', 'skyscanner', 'travelpayouts', 'aerodatabox', 'duffel', 'aviationstack']).default('auto'),
  BUS_API_PROVIDER: z.string().default('fallback'),
  RAIL_DAILY_BUDGET: positiveInt(80),
  FLIGHT_DAILY_BUDGET: positiveInt(80),
  BUS_DAILY_BUDGET: positiveInt(100),
  RAILCORE_BASE_URL: optionalHttpsUrl,
  RAILRADAR_BASE_URL: optionalHttpsUrl,
  TRAVELPAYOUTS_BASE_URL: optionalHttpsUrl,
  DELHI_OTD_BASE_URL: optionalHttpsUrl,
  UPSTASH_REDIS_REST_URL: optionalHttpsUrl
})

function collectKeyPool(rawEnv, pairs) {
  const pool = []
  const seenSecrets = new Set()
  for (const item of pairs) {
    const val = cleanEnvValue(rawEnv[item.envVar])
    if (!val) continue
    // Prevent adding the exact same raw secret under multiple key labels for the SAME provider
    const dedupSig = `${item.providerId}:${val}`
    if (seenSecrets.has(dedupSig)) continue
    seenSecrets.add(dedupSig)
    pool.push({
      keyLabel: item.keyLabel,
      envVar: item.envVar,
      providerId: item.providerId,
      masked: maskSecretValue(val),
      value: val,
      plan: item.plan || 'free',
      envMode: item.envMode || 'live',
      priority: item.priority ?? pool.length + 1
    })
  }
  return pool
}

let cachedDiskScan = null

/**
 * Loads, merges, validates, and returns the canonical runtime config.
 * Caches disk file scan unless `reload: true`, while always merging live `process.env`
 * dynamically so tests or runtime env updates apply immediately without stale snapshots.
 */
export function getServerConfig({ reload = false, strict = false, envOverride = null, rootDir = null, forceDiskScan = false } = {}) {
  const effectiveRoot = rootDir || process.cwd()
  const isNodeTest = Boolean(process.env.NODE_TEST_CONTEXT)
  const skipDiskScan = Boolean(envOverride) || (isNodeTest && !rootDir && !forceDiskScan)
  if (!skipDiskScan && (!cachedDiskScan || reload)) {
    cachedDiskScan = scanEnvFiles(effectiveRoot)
  }
  const scanned = skipDiskScan ? { merged: {}, clashes: [], fileReports: [] } : cachedDiskScan
  const rawEnv = {}

  // Fill from disk env files first
  for (const [k, v] of Object.entries(scanned.merged)) {
    if (v) rawEnv[k] = v
  }
  // Overlay live process.env / envOverride (test harnesses & production Vercel injected vars)
  const overlaySource = envOverride || process.env
  for (const [k, v] of Object.entries(overlaySource)) {
    if (v === undefined || v === null) continue
    const cleaned = cleanEnvValue(v)
    if (cleaned) rawEnv[k] = cleaned
    else if (envOverride && String(v).trim() === '') delete rawEnv[k]
  }

  // Flag public leak hazards if someone put a private server key into a VITE_/NEXT_PUBLIC_/REACT_APP_ variable
  const securityWarnings = []
  for (const k of Object.keys(rawEnv)) {
    if (PUBLIC_LEAK_PREFIX_RE.test(k) && !SAFE_PUBLIC_ENV_NAMES.has(k) && /KEY|TOKEN|SECRET|PASS|AUTH/i.test(k)) {
      securityWarnings.push(`Public client prefix hazard detected on variable "${k}" (never prefix private keys with VITE_/NEXT_PUBLIC_/REACT_APP_)`)
    }
  }

  // Detect test/live environment clashes
  const duffelKey = rawEnv.PROVIDER_DUFFEL_KEY_1 || rawEnv.DUFFEL_API_KEY || ''
  const duffelMode = duffelKey.startsWith('duffel_test_') ? 'test_sandbox' : (duffelKey.startsWith('duffel_live_') ? 'live' : (duffelKey ? 'unknown_prefix' : 'unconfigured'))
  const isTrueVercelProd = Boolean(process.env.VERCEL_REGION || process.env.NOW_REGION || (rawEnv.NODE_ENV === 'production' && !fs.existsSync(path.join(effectiveRoot, '.env.local'))))

  // Detect host-vs-provider legacy clashes and isolate non-JSON/unsubscribed providers
  const legacyClashes = [...scanned.clashes]
  const quarantinedProviders = []
  if (rawEnv.TRAIN_API_PROVIDER && rawEnv.RAIL_PROVIDER && rawEnv.TRAIN_API_PROVIDER !== rawEnv.RAIL_PROVIDER) {
    legacyClashes.push({
      type: 'flag_clash',
      variables: ['TRAIN_API_PROVIDER', 'RAIL_PROVIDER'],
      detail: `Legacy TRAIN_API_PROVIDER="${rawEnv.TRAIN_API_PROVIDER}" clashes with RAIL_PROVIDER="${rawEnv.RAIL_PROVIDER}". Using RAIL_PROVIDER.`
    })
  }
  if (rawEnv.IRCTC_API_BASE_URL && rawEnv.IRCTC_API_BASE_URL.includes('irctc1.p.rapidapi.com')) {
    quarantinedProviders.push('irctc1')
    legacyClashes.push({
      type: 'unsubscribed_legacy_host',
      variables: ['IRCTC_API_BASE_URL'],
      detail: 'Legacy irctc1.p.rapidapi.com returns 403 unsubscribed; isolated from active primary chain.'
    })
  }
  if (rawEnv.RAILKIT_BASE_URL === 'https://railkit.in') {
    quarantinedProviders.push('railkit')
    legacyClashes.push({
      type: 'wrong_base_url_sdk_required',
      variables: ['RAILKIT_BASE_URL'],
      detail: 'https://railkit.in serves HTML; RailKit quarantined until railkit Node SDK is wired.'
    })
  }
  if (rawEnv.VERCEL === '1' && !isTrueVercelProd) {
    legacyClashes.push({
      type: 'local_vercel_pull_flag',
      variables: ['VERCEL', 'VERCEL_ENV'],
      detail: 'VERCEL="1" in local .env.local without VERCEL_REGION; treated cleanly as local development.'
    })
  }

  // Zero-cost ($0) local vs Vercel bundle capability probe
  const hasGtfsDb = fs.existsSync(path.join(effectiveRoot, 'data', 'gtfs', 'gtfs.db'))
  const hasCsrBin = fs.existsSync(path.join(effectiveRoot, 'shared', 'data', 'raptor_csr.bin'))
  const snapshotCapabilities = {
    gtfsSnapshotMode: hasGtfsDb ? 'full_sqlite' : (hasCsrBin ? 'csr_binary_only' : 'missing'),
    hasGtfsDb,
    hasCsrBin,
    hostingBudgetUsd: 0
  }

  const normalizedForZod = {
    NODE_ENV: rawEnv.NODE_ENV || 'development',
    RAIL_PROVIDER: ['auto', 'railcore', 'irctc-pnr-status', 'railradar', 'railkit', 'irctc-train-api', 'timetable'].includes(String(rawEnv.RAIL_PROVIDER || '').toLowerCase())
      ? String(rawEnv.RAIL_PROVIDER || 'auto').toLowerCase()
      : 'auto',
    FLIGHT_PROVIDER: ['auto', 'skyscanner', 'travelpayouts', 'aerodatabox', 'duffel', 'aviationstack'].includes(String(rawEnv.FLIGHT_PROVIDER || '').toLowerCase())
      ? String(rawEnv.FLIGHT_PROVIDER || 'auto').toLowerCase()
      : 'auto',
    BUS_API_PROVIDER: rawEnv.BUS_API_PROVIDER || 'fallback',
    RAIL_DAILY_BUDGET: rawEnv.RAIL_DAILY_BUDGET,
    FLIGHT_DAILY_BUDGET: rawEnv.FLIGHT_DAILY_BUDGET,
    BUS_DAILY_BUDGET: rawEnv.BUS_DAILY_BUDGET,
    RAILCORE_BASE_URL: (rawEnv.RAILCORE_BASE_URL || 'https://ir.railcore.tech/v1').replace(/\/+$/, ''),
    RAILRADAR_BASE_URL: (rawEnv.RAILRADAR_BASE_URL || 'https://api.railradar.in').replace(/\/+$/, ''),
    TRAVELPAYOUTS_BASE_URL: (rawEnv.TRAVELPAYOUTS_BASE_URL || 'https://api.travelpayouts.com').replace(/\/+$/, ''),
    DELHI_OTD_BASE_URL: (rawEnv.DELHI_OTD_BASE_URL || 'https://otd.delhi.gov.in').replace(/\/+$/, ''),
    UPSTASH_REDIS_REST_URL: (rawEnv.PROVIDER_UPSTASH_URL_1 || rawEnv.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '')
  }

  const parsed = envSchema.safeParse(normalizedForZod)
  const validationErrors = parsed.success
    ? []
    : parsed.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`)

  if (strict && (validationErrors.length > 0 || securityWarnings.length > 0)) {
    throw new ConfigValidationError(
      `Invalid configuration detected: ${[...validationErrors, ...securityWarnings].join('; ')}`,
      [...validationErrors, ...securityWarnings]
    )
  }

  const valid = parsed.success ? parsed.data : envSchema.parse({
    NODE_ENV: 'development',
    RAIL_PROVIDER: 'auto',
    FLIGHT_PROVIDER: 'auto',
    BUS_API_PROVIDER: 'fallback',
    RAIL_DAILY_BUDGET: 80,
    FLIGHT_DAILY_BUDGET: 80,
    BUS_DAILY_BUDGET: 100
  })

  // Note: Per Rule 4 (Multi-Account Terms), ***602a and ***e15f are kept isolated per provider product, never cross-rotated.
  const pools = {
    railcore: collectKeyPool(rawEnv, [
      { keyLabel: 'trains_railcore/key_1', envVar: 'PROVIDER_RAILCORE_KEY_1', providerId: 'railcore', plan: 'free_500_mo', priority: 1 },
      { keyLabel: 'trains_railcore/key_2', envVar: 'PROVIDER_RAILCORE_KEY_2', providerId: 'railcore', plan: 'free_500_mo', priority: 2 },
      { keyLabel: 'trains_railcore/legacy', envVar: 'RAILCORE_API_KEY', providerId: 'railcore', plan: 'free_500_mo', priority: 3 }
    ]),
    irctcPnrStatus: collectKeyPool(rawEnv, [
      { keyLabel: 'trains_rapid_pnr/key_1', envVar: 'PROVIDER_RAPIDAPI_PNR_KEY_1', providerId: 'irctc-pnr-status', plan: 'free_100_period', priority: 1 },
      { keyLabel: 'trains_rapid_pnr/legacy', envVar: 'RAPIDAPI_PNR_KEY', providerId: 'irctc-pnr-status', plan: 'free_100_period', priority: 2 },
      { keyLabel: 'trains_rapid_pnr/shared', envVar: 'RAPIDAPI_KEY', providerId: 'irctc-pnr-status', plan: 'free_100_period', priority: 3 }
    ]),
    railradar: collectKeyPool(rawEnv, [
      { keyLabel: 'trains_railradar/key_1', envVar: 'PROVIDER_RAILRADAR_KEY_1', providerId: 'railradar', plan: 'free_100_mo', priority: 1 },
      { keyLabel: 'trains_railradar/legacy', envVar: 'RAILRADAR_API_KEY', providerId: 'railradar', plan: 'free_100_mo', priority: 2 }
    ]),
    railkit: collectKeyPool(rawEnv, [
      { keyLabel: 'trains_railkit/key_1', envVar: 'PROVIDER_RAILKIT_KEY_1', providerId: 'railkit', plan: 'free_50_mo', priority: 1 },
      { keyLabel: 'trains_railkit/legacy', envVar: 'RAILKIT_API_KEY', providerId: 'railkit', plan: 'free_50_mo', priority: 2 }
    ]),
    skyscanner: collectKeyPool(rawEnv, [
      { keyLabel: 'flights_skyscanner/key_1', envVar: 'PROVIDER_SKYSCANNER_KEY_1', providerId: 'skyscanner-flights4', plan: 'free_100_period', priority: 1 },
      { keyLabel: 'flights_skyscanner/legacy', envVar: 'RAPIDAPI_FLIGHT_KEY', providerId: 'skyscanner-flights4', plan: 'free_100_period', priority: 2 },
      { keyLabel: 'flights_skyscanner/shared', envVar: 'RAPIDAPI_KEY', providerId: 'skyscanner-flights4', plan: 'free_100_period', priority: 3 }
    ]),
    travelpayouts: collectKeyPool(rawEnv, [
      { keyLabel: 'flights_travelpayouts/key_1', envVar: 'PROVIDER_TRAVELPAYOUTS_KEY_1', providerId: 'travelpayouts', plan: 'free_affiliate', priority: 1 },
      { keyLabel: 'flights_travelpayouts/legacy', envVar: 'TRAVELPAYOUTS_API_TOKEN', providerId: 'travelpayouts', plan: 'free_affiliate', priority: 2 }
    ]),
    duffel: collectKeyPool(rawEnv, [
      { keyLabel: 'flights_duffel/key_1', envVar: 'PROVIDER_DUFFEL_KEY_1', providerId: 'duffel', plan: duffelMode, envMode: duffelMode, priority: 1 },
      { keyLabel: 'flights_duffel/legacy', envVar: 'DUFFEL_API_KEY', providerId: 'duffel', plan: duffelMode, envMode: duffelMode, priority: 2 }
    ]),
    aerodatabox: collectKeyPool(rawEnv, [
      { keyLabel: 'flights_aerodatabox/key_1', envVar: 'PROVIDER_AERODATABOX_KEY_1', providerId: 'aerodatabox', plan: 'rapidapi_free', priority: 1 },
      { keyLabel: 'flights_aerodatabox/legacy', envVar: 'AERODATABOX_API_KEY', providerId: 'aerodatabox', plan: 'rapidapi_free', priority: 2 }
    ]),
    delhiOtd: collectKeyPool(rawEnv, [
      { keyLabel: 'bus_delhi_otd/key_1', envVar: 'PROVIDER_DELHI_OTD_KEY_1', providerId: 'delhi-otd', plan: 'free_govt', priority: 1 },
      { keyLabel: 'bus_delhi_otd/legacy', envVar: 'DELHI_OTD_API_KEY', providerId: 'delhi-otd', plan: 'free_govt', priority: 2 }
    ]),
    gemini: collectKeyPool(rawEnv, [
      { keyLabel: 'ai_gemini/key_1', envVar: 'PROVIDER_GEMINI_KEY_1', providerId: 'gemini', plan: 'free_tier', priority: 1 },
      { keyLabel: 'ai_gemini/legacy', envVar: 'GEMINI_API_KEY', providerId: 'gemini', plan: 'free_tier', priority: 2 }
    ]),
    sambanova: collectKeyPool(rawEnv, [
      { keyLabel: 'ai_sambanova/key_1', envVar: 'PROVIDER_SAMBANOVA_KEY_1', providerId: 'sambanova', plan: 'api_key', priority: 1 },
      { keyLabel: 'ai_sambanova/legacy', envVar: 'SAMBANOVA_API_KEY', providerId: 'sambanova', plan: 'api_key', priority: 2 }
    ])
  }

  const config = {
    loadedAt: new Date().toISOString(),
    nodeEnv: valid.NODE_ENV,
    isVercelProd: isTrueVercelProd,
    flags: {
      railProvider: valid.RAIL_PROVIDER,
      flightProvider: valid.FLIGHT_PROVIDER,
      busProvider: valid.BUS_API_PROVIDER,
      aviationstackCommercial: String(rawEnv.AVIATIONSTACK_COMMERCIAL || 'false').toLowerCase() === 'true',
      apiRequireAuth: String(rawEnv.API_REQUIRE_AUTH || 'false').toLowerCase() === 'true'
    },
    budgets: {
      railDaily: valid.RAIL_DAILY_BUDGET,
      flightDaily: valid.FLIGHT_DAILY_BUDGET,
      busDaily: valid.BUS_DAILY_BUDGET
    },
    endpoints: {
      railcoreBaseUrl: valid.RAILCORE_BASE_URL,
      railradarBaseUrl: valid.RAILRADAR_BASE_URL,
      pnrHost: rawEnv.RAPIDAPI_PNR_HOST || 'irctc-indian-railway-pnr-status.p.rapidapi.com',
      pnrEndpoint: rawEnv.RAPIDAPI_PNR_ENDPOINT || '/getPNRStatus/{pnr}',
      skyscannerHost: rawEnv.RAPIDAPI_FLIGHT_HOST || 'skyscanner-flights4.p.rapidapi.com',
      aerodataboxHost: rawEnv.AERODATABOX_HOST || 'aerodatabox.p.rapidapi.com',
      travelpayoutsBaseUrl: valid.TRAVELPAYOUTS_BASE_URL,
      delhiOtdBaseUrl: valid.DELHI_OTD_BASE_URL,
      aviationstackBaseUrl: (rawEnv.AVIATIONSTACK_BASE_URL || 'https://api.aviationstack.com/v1').replace(/\/+$/, ''),
      sambanovaBaseUrl: (rawEnv.SAMBANOVA_BASE_URL || 'https://api.sambanova.ai/v1').replace(/\/+$/, ''),
      sambanovaModel: rawEnv.SAMBANOVA_ASSISTANT_MODEL || rawEnv.SAMBANOVA_MODEL || 'Meta-Llama-3.3-70B-Instruct',
      sambanovaFallbackModel: cleanEnvValue(rawEnv.SAMBANOVA_FALLBACK_MODEL) || 'Meta-Llama-3.3-70B-Instruct',
      upstashUrl: valid.UPSTASH_REDIS_REST_URL,
      upstashToken: cleanEnvValue(rawEnv.PROVIDER_UPSTASH_TOKEN_1 || rawEnv.UPSTASH_REDIS_REST_TOKEN)
    },
    pools,
    security: {
      clerkPublishableKey: rawEnv.VITE_CLERK_PUBLISHABLE_KEY || '',
      clerkSecretKey: rawEnv.CLERK_SECRET_KEY || '',
      clerkIssuerUrl: rawEnv.CLERK_ISSUER_URL || rawEnv.CLERK_JWT_ISSUER || '',
      clerkAudience: rawEnv.CLERK_AUDIENCE || '',
      allowedOrigins: (rawEnv.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
    },
    b2bBus: {
      url: rawEnv.BUS_API_URL || '',
      key: rawEnv.BUS_API_KEY || '',
      allowedHosts: (rawEnv.BUS_API_ALLOWED_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    },
    legacy: {
      aviationstackKey: cleanEnvValue(rawEnv.AVIATIONSTACK_API_KEY),
      rapidLegacyTrainHost: rawEnv.RAPIDAPI_TRAIN_HOST || 'irctc-train-api.p.rapidapi.com',
      rapidLegacyTrainKey: cleanEnvValue(rawEnv.RAPIDAPI_KEY)
    },
    diagnostics: {
      fileReports: scanned.fileReports,
      clashes: legacyClashes,
      quarantinedProviders,
      snapshotCapabilities,
      featureFlags: getFeatureFlagsSnapshot(overlaySource),
      validationErrors,
      securityWarnings
    }
  }

  return config
}

export function getRedactedConfigSummary(opts = {}) {
  const cfg = getServerConfig(opts)
  const poolSummary = {}
  for (const [name, list] of Object.entries(cfg.pools)) {
    poolSummary[name] = list.map((k) => ({
      keyLabel: k.keyLabel,
      envVar: k.envVar,
      providerId: k.providerId,
      masked: k.masked,
      plan: k.plan,
      envMode: k.envMode
    }))
  }
  return {
    loadedAt: cfg.loadedAt,
    nodeEnv: cfg.nodeEnv,
    isVercelProd: cfg.isVercelProd,
    flags: cfg.flags,
    featureFlags: cfg.diagnostics.featureFlags,
    budgets: cfg.budgets,
    cacheConfigured: Boolean(cfg.endpoints.upstashUrl && cfg.endpoints.upstashToken),
    pools: poolSummary,
    diagnostics: cfg.diagnostics
  }
}
