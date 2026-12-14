/**
 * Unified System Health Endpoint (/api/health -> /api/assistant?action=health)
 * Public uptime response returns status/version/timestamp ONLY (no provider/cache details).
 * `?action=providers` delegates strictly to protected `handleProvidersDiagnostics` (401/403/200).
 */
import { handleProvidersDiagnostics } from './_providers.js'

export default async function handler(req, res) {
  if (req.query?.action === 'providers' || req.query?.view === 'providers') {
    return handleProvidersDiagnostics(req, res)
  }
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Content-Type', 'application/json')

  return res.status(200).json({
    ok: true,
    status: 'healthy',
    version: '2.5.1',
    timestamp: new Date().toISOString()
  })
}
