/**
 * Protected Operator Provider & GTFS Diagnostics Endpoint (K7)
 * Routed via `/api/health?action=providers` or `/api/providers` (Vercel/Vite rewrite -> `/api/assistant?action=providers`).
 * Never prints, logs, or returns raw API keys; fails closed in production without authenticated admin claim.
 */
import { prepareApiRequest } from './_security.js'
import { getServerConfig } from '../server/config/envConfig.js'
import { getProviderHealthSummary } from '../server/adapters/providerRegistry.js'
import { getFirewallTelemetrySnapshot } from '../server/services/errorFirewall.js'

function isLocalDevelopment(req, cfg) {
  const host = String(req.headers?.host || '').toLowerCase()
  return !cfg.isVercelProd && (
    cfg.nodeEnv === 'development' ||
    cfg.nodeEnv === 'test' ||
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1')
  )
}

export async function handleProvidersDiagnostics(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Content-Type', 'application/json')

  const cfg = getServerConfig({ forceDiskScan: true })
  if (!isLocalDevelopment(req, cfg)) {
    const gate = await prepareApiRequest(req, res, {
      methods: ['GET'],
      requireAuth: true,
      requiredRole: 'admin',
      rateLimit: 20
    })
    if (!gate) return
  }

  const summary = getProviderHealthSummary()
  return res.status(200).json({
    ok: true,
    generatedAt: summary.timestamp,
    cache: summary.cache,
    providers: summary.providers,
    keys: summary.diagnostics.keys,
    capabilitiesFreshness: summary.diagnostics.capabilitiesFreshness,
    featureFlags: cfg.diagnostics.featureFlags,
    snapshotCapabilities: cfg.diagnostics.snapshotCapabilities,
    firewallTelemetry: getFirewallTelemetrySnapshot(),
    configDiagnostics: summary.diagnostics.configDiagnostics
  })
}
