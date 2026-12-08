/**
 * Unified Server Provider Health & Failover Diagnostics Registry (K7, U2)
 * Never exposes secret values; reports only keyLabel, masked tails, circuit state, and budget counters.
 */
import { getServerConfig } from '../config/envConfig.js'
import { getFailoverDiagnosticsSnapshot } from './failoverManager.js'
import { getRailConfig } from './railAdapter.js'
import { getFlightConfig } from './flightAdapter.js'
import { getBusConfig } from './busAdapter.js'

export function getProviderHealthSummary() {
  const cfg = getServerConfig()
  const rail = getRailConfig()
  const flight = getFlightConfig()
  const bus = getBusConfig()
  const snapshot = getFailoverDiagnosticsSnapshot()

  return {
    timestamp: snapshot.generatedAt,
    nodeEnv: cfg.nodeEnv,
    isVercelProd: cfg.isVercelProd,
    cache: {
      distributed: Boolean(cfg.endpoints.upstashUrl && cfg.endpoints.upstashToken),
      backend: cfg.endpoints.upstashUrl && cfg.endpoints.upstashToken ? 'upstash-redis' : 'in-memory-fallback'
    },
    providers: {
      rail: {
        configured: rail.configured,
        flag: rail.providerFlag,
        railcoreConfigured: rail.railcore.configured,
        pnrProviderConfigured: rail.pnrStatusProvider.configured,
        railradarConfigured: rail.railradar.configured
      },
      flight: {
        configured: flight.configured,
        flag: flight.providerFlag,
        skyscannerConfigured: flight.skyscanner.configured,
        travelpayoutsConfigured: flight.travelpayouts.configured,
        aviationstackConfigured: flight.aviationstack.configured,
        aerodataboxConfigured: flight.aerodatabox.configured
      },
      bus: {
        configured: bus.configured,
        provider: bus.provider,
        delhiOtdConfigured: (cfg.pools.delhiOtd?.length || 0) > 0
      }
    },
    diagnostics: snapshot
  }
}
