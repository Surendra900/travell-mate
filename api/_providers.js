/**
 * Protected Operator Provider & GTFS Diagnostics Endpoint (K7)
 * Routed via `/api/health?action=providers` or `/api/providers`.
 * Never prints, logs, or returns raw API keys; always fails closed (401/403) without verified admin publicMetadata role.
 */
import { prepareApiRequest } from './_security.js'
import { getServerConfig } from '../server/config/envConfig.js'
import { getProviderHealthSummary } from '../server/adapters/providerRegistry.js'
import { getFirewallTelemetrySnapshot } from '../server/services/errorFirewall.js'

export async function handleProvidersDiagnostics(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Content-Type', 'application/json')

  const gate = await prepareApiRequest(req, res, {
    methods: ['GET'],
    requireAuth: true,
    requiredRole: 'admin',
    rateLimit: 20
  })
  if (!gate) return

  const cfg = getServerConfig({ forceDiskScan: true })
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

export default handleProvidersDiagnostics
