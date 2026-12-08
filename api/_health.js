/**
 * Unified System & Provider Health Endpoint (/api/health -> /api/assistant?action=health)
 * Reports feature flags, adapter configuration, circuit states, and cache backend without leaking secrets.
 */
import { getProviderHealthSummary } from '../server/adapters/providerRegistry.js'
import { handleProvidersDiagnostics } from './_providers.js'

export default async function handler(req, res) {
  if (req.query?.action === 'providers' || req.query?.view === 'providers') {
    return handleProvidersDiagnostics(req, res)
  }
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Content-Type', 'application/json')

  const summary = getProviderHealthSummary()
  const { rail, flight, bus } = summary.providers

  return res.status(200).json({
    ok: true,
    status: 'healthy',
    version: '2.5.1',
    timestamp: summary.timestamp,
    cache: summary.cache,
    providers: {
      rail: rail.configured,
      flights: flight.configured,
      buses: bus.configured,
      cache: summary.cache.distributed,
      details: summary.providers
    }
  })
}
