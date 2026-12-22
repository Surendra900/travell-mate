/**
 * CombinationRouteCard — Agent 02: Frontend
 * Full multi-leg route card with transfer risk badges and provenance.
 * Per docs/UI_UX_SPEC.md §5
 *
 * @param {{ route: import('../types/routeSchema').TravelRoute }} props
 */
import { TrainFront, BusFront, Plane } from 'lucide-react'
import ProvenanceBadge from './ProvenanceBadge.jsx'
import TransferRiskBadge from './TransferRiskBadge.jsx'
import NearbyNodeLabel from './NearbyNodeLabel.jsx'

function ModeIcon({ mode, className = "w-4 h-4 text-[#15803D]" }) {
  if (mode === 'Flight') return <Plane className={className} />
  if (mode === 'Bus') return <BusFront className={className} />
  return <TrainFront className={className} />
}

function LegCard({ leg, stepNumber, labelledById }) {
  return (
    <div
      className="relative rounded-md border border-light-outline-variant bg-light-surface-container-low p-3.5 text-label-md"
      aria-labelledby={labelledById}
    >
      <div id={labelledById} className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-semibold text-light-on-surface flex items-center gap-1.5">
          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-light-primary text-light-on-primary text-[10px] font-bold">
            {stepNumber}
          </span>
          <ModeIcon mode={leg.mode} className="w-4 h-4 text-light-primary" />
          <span>Leg {stepNumber}: {leg.mode}</span>
        </span>
        <ProvenanceBadge provenance={leg.provenance} />
      </div>

      {leg.serviceName && (
        <p className="text-light-on-surface font-semibold">{leg.serviceName}</p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-light-on-surface-variant text-label-md mt-1">
        <span className="font-medium text-light-on-surface">{leg.from?.name ?? leg.from}</span>
        {leg.depart && <span className="tabular-nums font-semibold text-light-on-surface">{leg.depart}</span>}
        <span aria-hidden="true">→</span>
        <span className="font-medium text-light-on-surface">{leg.to?.name ?? leg.to}</span>
        {leg.arrive && <span className="tabular-nums font-semibold text-light-on-surface">{leg.arrive}</span>}
      </div>

      {leg.nearbyNote && (
        <NearbyNodeLabel note={leg.nearbyNote} distKm={leg.nearbyDistKm} />
      )}

      <div className="flex items-center gap-3 mt-1.5 text-light-on-surface-variant text-label-md">
        {leg.durationMin && <span className="tabular-nums">{Math.floor(leg.durationMin / 60)}h {leg.durationMin % 60}m</span>}
        {leg.fare != null && <span className="font-semibold text-light-on-surface tabular-nums">₹{leg.fare.toLocaleString('en-IN')}</span>}
      </div>

      {leg.bookingLink && (
        <a
          href={leg.bookingLink}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-block text-label-md font-semibold text-light-primary hover:underline"
        >
          Book Leg {stepNumber}
        </a>
      )}
    </div>
  )
}

export default function CombinationRouteCard({ route }) {
  if (!route?.legs?.length) return null

  const legs = route.legs
  const totalFare = route.totalFare
  const totalMin = route.totalDurationMin
  const modeLabels = legs.map(l => l.mode).join(' + ')

  return (
    <article
      className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4 sm:p-5 shadow-sm"
      aria-label={`Combination route: ${modeLabels}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-3 border-b border-light-outline-variant/60">
        <div>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold mb-1">
            {legs.length}-Leg Combination: {modeLabels}
          </span>
          <div className="text-label-md text-light-on-surface-variant mt-0.5">
            {totalMin != null && <span className="tabular-nums font-medium">{Math.floor(totalMin / 60)}h {totalMin % 60}m total</span>}
            {totalFare != null && <span className="tabular-nums font-bold text-light-primary"> · ₹{totalFare.toLocaleString('en-IN')}</span>}
          </div>
        </div>
        <ProvenanceBadge provenance={route.provenance} />
      </div>

      {/* Connected Stepped Legs + Transfer badges */}
      <div className="relative pl-4 border-l-2 border-light-outline-variant flex flex-col gap-3">
        {legs.map((leg, i) => {
          const labelId = `leg-heading-${i}`
          return (
            <div key={i}>
              <LegCard leg={leg} stepNumber={i + 1} labelledById={labelId} />

              {/* Transfer badge between legs */}
              {i < legs.length - 1 && leg.transferInfo && (
                <div className="my-2.5 px-1">
                  <TransferRiskBadge
                    risk={leg.transferInfo.risk}
                    bufferMinutes={leg.transferInfo.bufferMinutes}
                    mctMinutes={leg.transferInfo.mctMinutes}
                    message={leg.transferInfo.message}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </article>
  )
}
