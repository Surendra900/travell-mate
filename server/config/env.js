/**
 * TravelMate Server Environment Configuration & Runtime Validator
 * Delegates to centralized Zod-validated `envConfig.js`.
 */
import { getServerConfig as getUnifiedConfig } from './envConfig.js'

export function getServerConfig(opts = {}) {
  const cfg = getUnifiedConfig(opts)
  return {
    databaseUrl: process.env.DATABASE_URL || '',
    directUrl: process.env.DIRECT_URL || '',
    sambanovaKey: cfg.pools.sambanova[0]?.value || '',
    geminiKey: cfg.pools.gemini[0]?.value || '',
    rapidApiKey: cfg.pools.irctcPnrStatus[0]?.value || '',
    rapidApiHost: cfg.endpoints.pnrHost,
    openRouteServiceKey: '',
    nodeEnv: cfg.nodeEnv,
    unified: cfg
  }
}

export function validateServerEnv() {
  const cfg = getUnifiedConfig()
  const issues = [...cfg.diagnostics.validationErrors, ...cfg.diagnostics.securityWarnings]
  const hasLlm = cfg.pools.gemini.length > 0 || cfg.pools.sambanova.length > 0
  const hasLiveRail = cfg.pools.railcore.length > 0 || cfg.pools.irctcPnrStatus.length > 0 || cfg.pools.railradar.length > 0

  if (!hasLlm) {
    issues.push('Neither GEMINI_API_KEY nor SAMBANOVA_API_KEY is configured.')
  }
  if (!hasLiveRail) {
    issues.push('No live rail provider key is configured.')
  }
  return {
    valid: cfg.diagnostics.validationErrors.length === 0,
    warnings: issues,
    hasLlm,
    hasLiveRail
  }
}
