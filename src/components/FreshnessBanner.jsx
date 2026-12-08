/**
 * Live Provider Freshness, Provenance & Honest Degradation Banner (R3c, G4, U2, U3)
 * Displays exact source attribution (LIVE API / GTFS_STATIC SCHEDULED / CACHED_AFFILIATE / GTFS_RT),
 * IST update timestamp + age, and real upstream error context if primary live API degraded.
 */
import { Clock, AlertTriangle, Info, Database, Radio } from 'lucide-react'
import { useLiveFreshnessStream } from '../hooks/useLiveFreshnessStream'

function formatAgeBadge(ageSeconds) {
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0) return null
  if (ageSeconds < 60) return `${ageSeconds}s ago`
  const mins = Math.round(ageSeconds / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  return `${hrs}h ago`
}

export default function FreshnessBanner({ status = {}, transport = 'Train' }) {
  const {
    formattedTime,
    ageSeconds,
    isOutdated,
    sseConnected
  } = useLiveFreshnessStream({
    lastUpdated: status.lastUpdated || status.fetched_at,
    stale: Boolean(status.stale || status.degraded),
    enableSse: false
  })

  const isScheduledGtfs = status.source === 'GTFS_STATIC' || status.sourceBadge === 'SCHEDULED' || status.mode === 'scheduled-gtfs'
  const isAffiliateCache = status.sourceBadge === 'CACHED_AFFILIATE'
  const isSandbox = status.sourceBadge === 'SANDBOX_TEST'
  const showWarning = Boolean(
    status.stale ||
    status.degraded ||
    isOutdated ||
    status.outsideArpWindow ||
    status.mode === 'provider-unconfigured' ||
    isScheduledGtfs ||
    status.liveProviderError?.message
  )

  if (!status.lastUpdated && !status.fetched_at && !status.message && !showWarning) return null

  const ageLabel = formatAgeBadge(ageSeconds)

  return (
    <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        {(status.lastUpdated || status.fetched_at) && (
          <span className="inline-flex items-center gap-1.5 text-gray-700 font-medium">
            <Clock size={13} className="text-[#15803D]" />
            <span>Last updated: {formattedTime}</span>
            {ageLabel && <span className="text-gray-500">({ageLabel})</span>}
            {status.fromCache && <span className="text-gray-500">· cached</span>}
            {sseConnected && <span className="text-[#15803D] font-semibold inline-flex items-center gap-1"><Radio size={11} /> Live push</span>}
          </span>
        )}
        {status.provider && (
          <span className="px-2 py-0.5 rounded bg-white border border-gray-200 text-gray-700 font-medium inline-flex items-center gap-1">
            <Database size={11} className="text-slate-500" />
            Source: {status.provider}
            {status.source && <span className="text-slate-500">({status.source})</span>}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isScheduledGtfs && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-semibold">
            <Info size={13} className="text-sky-700 shrink-0" />
            <span>Scheduled GTFS Timetable — confirm live seats &amp; fares on IRCTC before booking</span>
          </span>
        )}
        {isAffiliateCache && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
            <Info size={13} className="text-amber-700 shrink-0" />
            <span>Cached affiliate airfare indicator — verify final fare on airline portal</span>
          </span>
        )}
        {isSandbox && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-900 font-semibold">
            <AlertTriangle size={13} className="text-purple-700 shrink-0" />
            <span>Sandbox test mode — not real bookable inventory</span>
          </span>
        )}
        {status.liveProviderError?.message && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-medium">
            <AlertTriangle size={13} className="text-amber-700 shrink-0" />
            <span>Live API detail: {status.liveProviderError.message}</span>
          </span>
        )}
        {(status.stale || status.degraded || isOutdated) && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
            <AlertTriangle size={13} className="text-amber-700 shrink-0" />
            <span>Data may be outdated — verify live on official portal</span>
          </span>
        )}
        {status.outsideArpWindow && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 font-semibold">
            <Info size={13} className="text-blue-700 shrink-0" />
            <span>Beyond 60-day IRCTC Advance Reservation Period (ARP)</span>
          </span>
        )}
        {status.mode === 'provider-unconfigured' && transport === 'Bus' && (
          <span role="status" className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
            <AlertTriangle size={13} className="text-amber-700 shrink-0" />
            <span>Commercial intercity bus API unconfigured; official portals linked directly</span>
          </span>
        )}
      </div>
    </div>
  )
}
