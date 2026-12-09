/**
 * Feature Flags & Gradual Mode-Pair Rollout Controls (CHG-01)
 * Supports instant zero-deploy env rollback for Error Firewall, Inner Cache,
 * Strict Mode Filtering, and per-mode-pair v3 routing gates.
 */

const VALID_FIREWALL_MODES = new Set(['enforce', 'shadow', 'off'])
const VALID_3LEG_MODES = new Set(['cascade_only', 'always', 'off'])

function parseBoolEnv(raw, defaultValue) {
  if (raw === undefined || raw === null || raw === '') return defaultValue
  const norm = String(raw).trim().toLowerCase()
  if (['true', '1', 'yes', 'on'].includes(norm)) return true
  if (['false', '0', 'no', 'off'].includes(norm)) return false
  return defaultValue
}

function parseModeSet(raw = '') {
  return new Set(
    String(raw || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  )
}

export function getFeatureFlags(envOverride = null) {
  const env = envOverride || process.env

  const enableFirewallBool = parseBoolEnv(env.ENABLE_ERROR_FIREWALL, true)
  const rawFwMode = String(env.ERROR_FIREWALL_MODE || (enableFirewallBool ? 'enforce' : 'off')).trim().toLowerCase()
  const errorFirewallMode = enableFirewallBool
    ? (VALID_FIREWALL_MODES.has(rawFwMode) ? rawFwMode : 'enforce')
    : 'off'

  const rawThreeLeg = String(env.ENABLE_3LEG_MLCSP || 'off').trim().toLowerCase()
  const threeLegMode = VALID_3LEG_MODES.has(rawThreeLeg)
    ? rawThreeLeg
    : (parseBoolEnv(env.ENABLE_3LEG_MLCSP, false) ? 'cascade_only' : 'off')

  // Mode Pairs #1-#4 enabled after 50-seed gates + golden verification;
  // override via ROUTING_V3_MODES='train+only,train+train,train+bus,bus+train,bus+bus' for instant rollback to Mode Pair #3.
  const enabledModePairs = parseModeSet(
    env.ROUTING_V3_MODES !== undefined
      ? env.ROUTING_V3_MODES
      : 'train+only,train+train,train+bus,bus+train,bus+bus,flight+only,train+flight,flight+train,bus+flight,flight+bus,flight+flight'
  )

  return {
    enableErrorFirewall: errorFirewallMode !== 'off',
    errorFirewallMode,
    shadowModeV3: parseBoolEnv(env.SHADOW_MODE_V3, true),
    enableInnerAdapterCache: parseBoolEnv(env.ENABLE_INNER_ADAPTER_CACHE, true),
    strictModeFilter: parseBoolEnv(env.STRICT_MODE_FILTER, true),
    allowLegacyTimetableFallback: parseBoolEnv(env.ALLOW_LEGACY_TIMETABLE_FALLBACK, true),
    allowUnpricedSoftLabels: parseBoolEnv(env.ALLOW_UNPRICED_SOFT_LABELS, true),
    verifyCascadeAvail: parseBoolEnv(env.VERIFY_CASCADE_AVAIL, true),
    railEngineV3: parseBoolEnv(env.RAIL_ENGINE_V3, false),
    rankingV3Topsis: parseBoolEnv(env.RANKING_V3_TOPSIS, false),
    enable3LegMlCsp: threeLegMode,
    routingV3Modes: [...enabledModePairs]
  }
}

export function isModePairEnabled(modePair, envOverride = null) {
  const pair = String(modePair || '').trim().toLowerCase()
  if (!pair) return false
  const flags = getFeatureFlags(envOverride)
  return flags.routingV3Modes.includes('all') || flags.routingV3Modes.includes(pair)
}

export function getFeatureFlagsSnapshot(envOverride = null) {
  return getFeatureFlags(envOverride)
}
