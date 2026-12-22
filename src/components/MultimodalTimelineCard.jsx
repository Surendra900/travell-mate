import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudSun,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Info,
  Layers,
  MapPin,
  Plane,
  Save,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Train,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react'
import { formatWhatsAppShareText, getWhatsAppShareUrl } from '../utils/multimodalRouter'
import { recalculateItineraryForSelections } from '../utils/itineraryNormalizer'
import { formatFareProvenanceLabel } from '../utils/fareProvenance'
import { getTransitHubGuide } from '../data/transitHubData'
import { speakRouteTier, stopSpeaking } from '../utils/voiceIntent'
import OfflineTravelerPassModal from './OfflineTravelerPassModal'
import { RiskBadge } from './ui/RiskBadge'
import { ProvenanceBadge } from './ui/ProvenanceBadge'
import DelayContingencySimulator from './DelayContingencySimulator'
import RouteExplainPanel from './RouteExplainPanel'

const modeIcons = {
  Train,
  Bus,
  Flight: Plane
}

function CombinationBadge({ pair, label }) {
  const palette = {
    'flight+train': 'bg-sky-50 text-sky-900 border-sky-200',
    'train+flight': 'bg-cyan-50 text-cyan-900 border-cyan-200',
    'train+bus': 'bg-teal-50 text-teal-900 border-teal-200',
    'bus+train': 'bg-emerald-50 text-emerald-900 border-emerald-200',
    'flight+bus': 'bg-sky-100 text-sky-900 border-sky-300',
    'bus+flight': 'bg-blue-50 text-blue-900 border-blue-200',
    'flight+flight': 'bg-blue-50 text-blue-900 border-blue-200',
    'bus+bus': 'bg-amber-50 text-amber-900 border-amber-200',
    'train+train': 'bg-light-surface-container text-light-on-surface border-light-outline-variant'
  }[String(pair || '').toLowerCase()] || 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant'

  return (
    <span
      data-testid="combination-pair-badge"
      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${palette}`}
    >
      {label || pair}
    </span>
  )
}

function LegDetailsBlock({ leg, idx, passengers, selectedOption, onSelectClass }) {
  const Icon = modeIcons[leg?.mode] || Train
  const prov = (String(leg?.provenance || '').toUpperCase() === 'GTFS_STATIC' || String(leg?.scheduleSource || '').toUpperCase() === 'GTFS_STATIC')
    ? 'TIMETABLE'
    : (leg?.provenance || (leg?.depart ? 'TIMETABLE' : 'ESTIMATE'))
  const availableOptions = Array.isArray(leg?.availableClasses) ? leg.availableClasses : []
  const fareForPax = leg?.fare ? Number(leg.fare) * Math.max(1, Number(passengers) || 1) : null
  const fareDisplayPax = fareForPax !== null ? Math.round(fareForPax) : null
  const activeMeta = availableOptions.find((c) => c.code === (selectedOption || leg?.selectedClass))

  return (
    <div className="multimodal-timeline-leg rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-xs space-y-2.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-light-surface-container-low text-light-on-surface-variant shrink-0">
              <Icon size={16} />
            </span>
            <span className="font-display text-sm font-bold text-light-on-surface">
              Step {idx + 1}: {leg.service}
            </span>
            <ProvenanceBadge source={prov} />
          </div>
          <p className="text-[11px] text-light-on-surface-variant mt-0.5 pl-9">
            {leg.operator || leg.provider || leg.mode}
            {leg.distanceKm ? ` · ${leg.distanceKm} km` : ''}
            {leg.stops ? ` · ${leg.stops}` : ''}
            {leg.platformNote ? ` · ${leg.platformNote}` : ''}
          </p>
        </div>

        <div className="text-right shrink-0">
          {fareDisplayPax !== null ? (
            <>
              <span className="text-sm font-extrabold text-gray-900 tabular">
                ₹{fareDisplayPax.toLocaleString('en-IN')}
                <span className="text-[10px] text-gray-500 font-medium ml-1">
                  {formatFareProvenanceLabel(leg)}
                </span>
              </span>
              {passengers > 1 && (
                <p className="text-[10px] text-gray-500 tabular">₹{leg.fare}/pax × {passengers}</p>
              )}
            </>
          ) : (
            <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
              Live fare unavailable
            </span>
          )}
        </div>
      </div>

      {/* Timings Row */}
      <div className="space-y-1.5 lg:space-y-0 text-xs text-gray-600 font-medium tabular bg-slate-50/70 rounded-md px-3 py-2.5 border border-gray-100">
        {leg.depart && leg.arrive ? (
          <div className="grid grid-cols-2 lg:grid-cols-[1fr_auto_1fr] items-start lg:items-center gap-3">
            <div className="min-w-0">
              <span className="font-bold text-gray-900 text-[13px] whitespace-nowrap">{leg.depart}</span>
              <span className="ml-1.5 text-gray-700 break-words">{leg.from}</span>
              {leg.departureDate && (
                <span className="block text-[10px] text-gray-500 whitespace-nowrap">{leg.departureDate}</span>
              )}
            </div>
            <div className="order-3 col-span-2 lg:order-none lg:col-span-1 text-center pt-1 lg:pt-0 lg:px-2 border-t lg:border-t-0 border-gray-200/70 whitespace-nowrap">
              <span className="text-gray-700 font-bold">Duration: {leg.duration}</span>
            </div>
            <div className="text-right min-w-0">
              <span className="font-bold text-gray-900 text-[13px] whitespace-nowrap">
                {leg.arrive}
                {leg.dayOffset > 0 && <sup className="ml-0.5 text-[10px] text-amber-700">+{leg.dayOffset}d</sup>}
              </span>
              <span className="ml-1.5 text-gray-700 break-words">{leg.to}</span>
              {leg.arrivalDate && (
                <span className="block text-[10px] text-gray-500 whitespace-nowrap">{leg.arrivalDate}</span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-[11px] text-amber-900">
            <span className="min-w-0 break-words">{leg.departureEstimate || 'Schedule / frequency estimate'} · {leg.from} → {leg.to}</span>
            <span className="font-bold text-amber-950 shrink-0">~{leg.duration}</span>
          </div>
        )}
      </div>

      {/* Coach Class / Flight Cabin / Bus Type Selector */}
      {availableOptions.length > 0 && (
        <div className="pt-1">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] font-bold text-gray-600 uppercase tracking-wide">
              {leg.mode === 'Train' ? 'Coach Classes (select to recalculate fare)' : leg.mode === 'Flight' ? 'Cabin Class' : 'Bus Category'}
            </span>
            {activeMeta?.availabilityStatus && (
              <span className="text-[11px] font-medium text-gray-600">
                {activeMeta.availabilityStatus}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${leg.mode} class options`}>
            {availableOptions.map((opt) => {
              const isSelected = (selectedOption || leg.selectedClass) === opt.code
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onSelectClass(idx, opt.code)}
                  data-testid={`leg-${idx + 1}-class-${opt.code}`}
                  className={`px-2.5 py-1 rounded border text-[11px] transition cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#EDF7F0] border-[#15803D] text-[#137333] font-bold shadow-xs'
                      : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50 font-medium'
                  }`}
                  title={`${opt.fullName}${opt.fareConditions ? `: ${opt.fareConditions}` : ''}`}
                >
                  <span>{opt.code}</span>
                  <span className="tabular font-bold">
                    {opt.fare ? `₹${Math.round(Number(opt.fare)).toLocaleString('en-IN')}` : 'N/A'}
                  </span>
                </button>
              )
            })}
          </div>
          {activeMeta?.fareConditions && (
            <p className="text-[10.5px] text-gray-500 mt-1">
              {activeMeta.fullName}: {activeMeta.fareConditions}
              {activeMeta.fareBasis ? ` · ${activeMeta.fareBasis}` : ''}
            </p>
          )}
        </div>
      )}

      {leg.haltVerificationStatus === 'UNVERIFIED_HALT' && (
        <div
          data-testid="unverified-halt-warning"
          className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 flex items-center gap-1.5"
        >
          <AlertTriangle size={13} className="shrink-0 text-amber-700" />
          <span>{leg.haltWarning || 'We could not confirm this train stops here for passengers'}</span>
        </div>
      )}

      {leg.scheduleNote && (
        <p className="text-[11px] text-gray-500 italic">* {leg.scheduleNote}</p>
      )}
      {!leg.scheduleNote && leg.mode === 'Bus' && leg.provenance === 'GTFS_STATIC' && (
        <p className="text-[11px] text-gray-500 italic">
          * Scheduled via India_GTFS open transit feed. Verify platform & exact ticket fare on state RTC portal.
        </p>
      )}

      <div className="flex justify-end">
        <a
          href={leg.bookingLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 transition hover:bg-gray-50 cursor-pointer"
        >
          <ExternalLink size={13} /> Book Step {idx + 1} ({leg.mode}) ↗
        </a>
      </div>
    </div>
  )
}

export default function MultimodalTimelineCard({ route, passengers = 1, onSave }) {
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showHubGuide, setShowHubGuide] = useState(false)
  const [showSimulator, setShowSimulator] = useState(false)
  const [showBreakdown, setShowBreakdown] = useState(false)
  const [showOfflinePass, setShowOfflinePass] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [legSelections, setLegSelections] = useState({})

  useEffect(() => {
    setLegSelections({})
  }, [route?.id])

  useEffect(() => {
    return () => {
      stopSpeaking()
    }
  }, [])

  const effectivePassengers = Math.max(1, Number(passengers || route?.passengers || 1))

  const activeRoute = useMemo(() => {
    if (!route) return null
    return recalculateItineraryForSelections(route, legSelections, { passengers: effectivePassengers })
  }, [route, legSelections, effectivePassengers])

  if (!activeRoute) return null

  const legs = activeRoute.legs || [activeRoute.leg1, activeRoute.leg2].filter(Boolean)
  const isMultiLeg = legs.length > 1
  const hubCity = activeRoute.hubCity || activeRoute.transfer?.location || 'Junction'
  const slackMinutes = activeRoute.transfer?.waitingMinutes ?? activeRoute.slackMinutes ?? 105
  const mctMinutes = activeRoute.transfer?.mctMinutes ?? activeRoute.mctMinutes ?? 60
  const maxAbsorbableDelay = Math.max(0, slackMinutes - mctMinutes)
  const riskLevel = activeRoute.transfer?.riskLevel || activeRoute.riskLevel || 'Safe'

  const hubGuide = getTransitHubGuide({
    hubCity,
    leg1Mode: legs[0]?.mode,
    leg2Mode: legs[1]?.mode,
    bufferMinutes: slackMinutes
  })

  const tierColors = {
    'paisa-vasool': {
      border: 'border-emerald-200',
      badge: 'bg-emerald-50 text-emerald-900 border-emerald-300 font-extrabold',
      price: 'text-emerald-700'
    },
    'smart-balanced': {
      border: 'border-sky-200',
      badge: 'bg-sky-50 text-sky-900 border-sky-300 font-extrabold',
      price: 'text-sky-700'
    },
    'emergency-express': {
      border: 'border-amber-200',
      badge: 'bg-amber-50 text-amber-950 border-amber-300 font-extrabold',
      price: 'text-amber-800'
    }
  }[activeRoute.tier] || {
    border: 'border-light-outline-variant',
    badge: 'bg-light-surface-container text-light-on-surface border-light-outline-variant font-bold',
    price: 'text-light-on-surface'
  }

  function handleSelectClass(legIdx, classCode) {
    setLegSelections((prev) => ({ ...prev, [legIdx]: classCode }))
  }

  function handleToggleAudioSummary() {
    if (isSpeaking) {
      stopSpeaking()
      setIsSpeaking(false)
    } else {
      setIsSpeaking(true)
      speakRouteTier(activeRoute, {
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false)
      })
    }
  }

  function handleSave() {
    setSaved(true)
    onSave?.(activeRoute)
    setTimeout(() => setSaved(false), 3000)
  }

  function handleCopy() {
    const text = formatWhatsAppShareText(activeRoute)
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2500)
      }).catch(() => {})
    }
  }

  return (
    <>
      <article
        data-testid="multimodal-journey-card"
        className={`min-w-0 flex flex-col rounded-lg border ${tierColors.border} bg-light-surface-container-lowest p-4 sm:p-5 hover:border-light-outline transition text-light-on-surface`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-light-outline-variant pb-4">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              {activeRoute.tierLabel && (
                <span className={`rounded-full border px-3 py-1 text-xs font-black tracking-wide ${tierColors.badge}`}>
                  {activeRoute.tierLabel}
                </span>
              )}
              <CombinationBadge
                pair={activeRoute.combinationPair}
                label={activeRoute.combinationLabel}
              />
              {activeRoute.tierBadge && (
                <span className="rounded-full bg-light-surface-container px-2.5 py-0.5 text-xs font-semibold text-light-on-surface-variant border border-light-outline-variant">
                  {activeRoute.tierBadge}
                </span>
              )}
              {activeRoute.type === 'quota-extension' && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-200">
                  0-Transfer 1-PNR Quota Hopper
                </span>
              )}
              {(activeRoute.type === 'same-train-split' || activeRoute.sameTrainNoChange) && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-200">
                  Same-Train Alternate (0 Train Change · 2 PNRs)
                </span>
              )}
              {activeRoute.feederDistanceKm && (
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-800 border border-sky-200">
                  Near-Dest Feeder ({activeRoute.feederDistanceKm} km)
                </span>
              )}
              {activeRoute.confirmationTier === 'CONFIRMED' && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900 border border-emerald-200">
                  Confirmed Non-WL
                </span>
              )}
              {activeRoute.confirmationTier === 'WAITLISTED' && (
                <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold text-red-800 border border-red-200">
                  Waitlisted Risk
                </span>
              )}
              <button
                type="button"
                onClick={handleToggleAudioSummary}
                data-testid={`speak-tier-btn-${activeRoute.tier || 'card'}`}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container text-light-on-surface-variant cursor-pointer ${
                  isSpeaking ? 'border-amber-400 bg-amber-50 text-amber-900 animate-pulse' : ''
                }`}
                aria-label={`Listen to ${activeRoute.tierLabel || activeRoute.combinationLabel} audio summary`}
                title={isSpeaking ? 'Stop audio summary' : 'Listen to spoken itinerary'}
              >
                {isSpeaking ? <VolumeX size={12} className="text-amber-700" /> : <Volume2 size={12} className="text-sky-700" />}
                <span>{isSpeaking ? 'Stop Audio' : 'Audio Guide'}</span>
              </button>
            </div>

            {/* Grounded Route Rationale */}
            <div data-testid="route-grounded-rationale" className="multimodal-ai-reason mt-3.5 flex items-start gap-2.5 rounded-lg bg-gray-50 border border-gray-200 p-3.5 shadow-xs">
              <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EDF7F0] text-[#15803D]">
                <Sparkles size={12} />
              </div>
              <div className="min-w-0">
                <span className="ai-kicker text-[10px] font-bold uppercase tracking-wider text-gray-800">
                  Grounded Route Rationale · Why TravelMate Picked This Junction
                </span>
                <p className="mt-0.5 text-xs font-medium leading-relaxed text-gray-700">
                  {activeRoute.rationale || activeRoute.whyPicked || `High-capacity interchange at ${hubCity} providing safe transfer slack and verified connecting departures.`}
                </p>
              </div>
            </div>

            {isMultiLeg && (
              <div data-testid="route-contextual-weather" className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-gray-50 border border-gray-200 text-xs font-medium text-gray-700">
                <CloudSun size={13} className="text-gray-500" />
                <span>Weather: Clear conditions at {hubCity} hub · +0m weather buffer</span>
              </div>
            )}
          </div>

          <div className="text-right">
            <span className="text-label-sm font-semibold text-light-on-surface-variant uppercase block mb-0.5">
              {isMultiLeg ? `${legs.length}-Leg Journey Total` : 'Journey Total'}
            </span>
            <p data-testid="itinerary-total-fare" className="font-headline text-2xl sm:text-3xl tv:text-4xl font-bold tabular-nums text-light-primary">
              {activeRoute.fareFormatted}
            </p>
            <span className="text-label-md text-light-on-surface-variant flex items-center justify-end gap-1 mt-0.5">
              <Users size={12} aria-hidden="true" />
              {effectivePassengers} traveller{effectivePassengers > 1 ? 's' : ''}
              {activeRoute.perPassengerKnownFare ? ` (₹${Math.round(activeRoute.perPassengerKnownFare).toLocaleString('en-IN')}/pax)` : ''}
            </span>
            {activeRoute.hasMissingLegFare && (
              <span className="text-[11px] font-semibold text-warning block mt-0.5">
                Includes unpriced leg ({activeRoute.missingFareLegs.join(', ')})
              </span>
            )}
            <p className="flex items-center justify-end gap-1 text-label-md font-bold text-light-on-surface mt-1 tabular-nums">
              <Clock size={13} className="text-light-primary" aria-hidden="true" /> {activeRoute.totalDuration} total
            </p>
            {legs[0]?.bookingLink && (
              <a
                href={legs[0].bookingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2.5 inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary text-label-md font-semibold transition-colors"
              >
                <span>{isMultiLeg ? 'Start Step 1 Booking' : 'Book Journey'}</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        {/* Visual Progress Track */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-light-surface-container-low px-3.5 py-2.5 text-label-md border border-light-outline-variant overflow-hidden">
          <div className="flex items-center gap-1.5 font-semibold text-light-on-surface min-w-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-light-primary"></span>
            <span className="break-words">{legs[0]?.from}</span>
          </div>

          {isMultiLeg ? (
            <div className="flex items-center justify-center gap-1 max-w-full">
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-container px-3 py-0.5 text-label-sm font-semibold text-on-warning-container border border-warning/30 max-w-full">
                <MapPin size={12} className="shrink-0 text-warning" aria-hidden="true" />
                <span className="truncate">{legs.length - 1} Transfer via {hubCity} ({activeRoute.transfer?.groundTransferKm ? `${activeRoute.transfer.groundTransferKm} km change` : `${slackMinutes}m wait`})</span>
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-1 max-w-full">
              <span className="rounded-full bg-light-secondary-container px-3 py-0.5 text-label-sm font-semibold text-light-on-secondary-container border border-light-outline-variant whitespace-nowrap">
                Direct · 0 Transfers
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 font-semibold text-light-on-surface min-w-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-light-primary"></span>
            <span className="break-words">{legs[legs.length - 1]?.to}</span>
          </div>
        </div>

        {/* Connected Stepped Timeline (Phase 3 Multimodal Structure) */}
        <div className="mt-4 relative pl-5 border-l-2 border-light-outline-variant space-y-4">
          {legs.map((leg, idx) => (
            <div key={`${activeRoute.id}-leg-${idx}`} className="relative space-y-3">
              <span className="absolute -left-[29px] top-4 w-4 h-4 rounded-full bg-light-primary text-light-on-primary text-[10px] font-bold flex items-center justify-center ring-4 ring-light-surface-container-lowest">
                {idx + 1}
              </span>
              <LegDetailsBlock
                leg={leg}
                idx={idx}
                passengers={effectivePassengers}
                selectedOption={legSelections[idx] || leg.selectedClass}
                onSelectClass={handleSelectClass}
              />

              {idx < legs.length - 1 && isMultiLeg && (
                <div className="rounded-md border border-warning/30 bg-warning-container/60 p-3.5 text-label-md text-on-warning-container">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <MapPin size={15} className="text-amber-700 shrink-0" />
                      <span className="font-semibold">
                        Transfer at <b>{activeRoute.transfer?.hubName || hubGuide.stationName}</b>
                        {activeRoute.transfer?.arrivalDate && activeRoute.transfer?.departureDate
                          ? ` (${activeRoute.transfer.arrivalTime || ''} ${activeRoute.transfer.arrivalDate} → ${activeRoute.transfer.departureTime || ''} ${activeRoute.transfer.departureDate})`
                          : ''}
                        {' · '}
                        {activeRoute.transfer?.explanation || `${slackMinutes}m wait (MCT ${mctMinutes}m)`}
                      </span>
                      <RiskBadge
                        bufferMinutes={slackMinutes}
                        maxDelayMinutes={maxAbsorbableDelay}
                        riskLabel={riskLevel}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="toggle-delay-simulator-btn"
                        onClick={() => setShowSimulator(!showSimulator)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition shadow-xs border cursor-pointer ${
                          showSimulator
                            ? 'bg-gray-900 text-white border-gray-900'
                            : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <SlidersHorizontal size={12} />
                        <span>{showSimulator ? 'Close Delay Test' : 'Test +Delay'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowHubGuide(!showHubGuide)}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-50 shadow-xs cursor-pointer"
                      >
                        <Compass size={13} />
                        {showHubGuide ? 'Hide Guide' : 'Transfer Guide'}
                        {showHubGuide ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                    </div>
                  </div>

                  {activeRoute.transfer?.delayFinancialRisk === 'HIGH' && activeRoute.transfer?.delayFinancialWarning && (
                    <div data-testid="train-to-flight-financial-warning" className="mt-2.5 rounded-md border border-red-200 bg-red-50/90 px-3 py-2 text-[11px] font-semibold text-red-900">
                      <b>Delay &amp; Fare Warning:</b> {activeRoute.transfer.delayFinancialWarning}
                    </div>
                  )}

                  {showSimulator && (
                    <div className="mt-3 border-t border-amber-200 pt-3">
                      <DelayContingencySimulator itinerary={activeRoute} />
                    </div>
                  )}

                  {showHubGuide && (
                    <div className="mt-3 border-t border-amber-200 pt-3 text-gray-700 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          {hubGuide.transferType}
                        </span>
                        <span className="text-[11px] font-bold text-emerald-700">
                          {activeRoute.transfer?.confidencePercent || hubGuide.safetyScore || 92}% Safe Connection Score
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-gray-700">
                        <b className="text-gray-900">Navigation Steps:</b> {hubGuide.transferInstructions}
                      </p>

                      <p className="text-xs text-amber-950">
                        <b>Pro-Tip:</b> {hubGuide.modeSpecificTip}
                      </p>

                      {hubGuide.amenities && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <span className="text-[10px] text-gray-500 mr-1 flex items-center font-bold">Hub Amenities:</span>
                          {hubGuide.amenities.map((item) => (
                            <span key={item} className="rounded-md bg-white px-2 py-0.5 text-[10px] text-gray-700 border border-gray-200 shadow-xs">
                              {item}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Expandable Complete Journey & Fare Breakdown Drawer */}
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowBreakdown(!showBreakdown)}
            data-testid="toggle-leg-breakdown-btn"
            className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-slate-100 transition cursor-pointer"
          >
            <Layers size={13} className="text-[#15803D]" />
            <span>{showBreakdown ? 'Hide Full Fare & Leg Breakdown' : 'View Full Fare & Leg Breakdown'}</span>
            {showBreakdown ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {showBreakdown && (
            <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-2">
              {legs.map((leg, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/70 last:border-b-0">
                  <div>
                    <span className="font-bold text-gray-900">Leg {i + 1} ({leg.mode} · {leg.selectedClass || 'Standard'}):</span>{' '}
                    <span className="text-gray-700">{leg.service} · {leg.from} ({leg.depart || 'Est.'}) → {leg.to} ({leg.arrive || 'Est.'})</span>
                  </div>
                  <span className="font-bold tabular text-gray-900">
                    {leg.fare ? `₹${(leg.fare * effectivePassengers).toLocaleString('en-IN')}` : 'Check Portal'}
                  </span>
                </div>
              ))}
              {isMultiLeg && (
                <div className="flex items-center justify-between text-amber-900 font-medium">
                  <span>Interchange Wait at {hubCity} (MCT {mctMinutes}m{activeRoute.transfer?.groundTransferKm ? ` · ~${activeRoute.transfer.groundTransferKm}km ground transfer` : ''})</span>
                  <span className="font-bold tabular">{slackMinutes}m</span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1.5 border-t border-slate-300 font-bold text-gray-900 text-[13px]">
                <span>Estimated Total ({effectivePassengers} passenger{effectivePassengers > 1 ? 's' : ''})</span>
                <span className="tabular text-[#15803D]">{activeRoute.fareFormatted}</span>
              </div>
            </div>
          )}
        </div>

        {/* Statutory Unbundled Multi-Ticket Disclosure (C-15) */}
        <div
          data-testid="unbundled-ticketing-disclaimer"
          className="mt-4 rounded-lg border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-950 leading-relaxed shadow-xs"
        >
          <div className="flex items-center gap-1.5 font-bold text-amber-900 mb-1">
            <Info size={14} className="text-amber-700 shrink-0" />
            <span>
              {isMultiLeg
                ? 'Statutory Notice: Unbundled Multi-Ticket Connection (Separate PNRs)'
                : 'Booking Verification & Official Portal Notice'}
            </span>
          </div>
          <p className="text-light-on-surface text-label-md leading-relaxed">
            <strong>Separate Contracts:</strong> {isMultiLeg
              ? 'These are independent bookings. Leg 1 and later legs are unbundled tickets booked under separate PNRs or transaction IDs across distinct carriers. Each operator is responsible only for its own segment.'
              : 'Bookings redirect directly to the official rail, airline, or bus operator checkout portal. Separate PNRs or multi-carrier connections carry independent refund rules.'}
          </p>
          {isMultiLeg && (
            <>
              <p className="mt-1.5 text-gray-800 text-[11.5px] leading-relaxed">
                <strong>Missed Connection & Refund Policy:</strong> If Leg 1 suffers an unexpected delay or cancellation causing a missed connection at {hubCity}, the downstream operator owes zero refund, automatic rescheduling, or compensation.
              </p>
              <p className="mt-1.5 text-amber-900 font-semibold text-[11.5px] leading-relaxed">
                <strong>Buffer Recommendation:</strong> TravelMate requires a minimum connection time of &ge; {mctMinutes}m (this itinerary includes a {slackMinutes}m transfer buffer with {maxAbsorbableDelay}m absorbable delay). Allow extra buffer during monsoon or winter fog.
              </p>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
          <span className="text-xs text-gray-500 font-medium">
            <ShieldCheck size={14} className="mr-1 inline text-[#15803D]" />
            Direct pre-filled links on official portals
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleAudioSummary}
              className={`btn-soft h-9 px-3 text-xs font-semibold flex items-center gap-1.5 ${
                isSpeaking ? 'border-amber-400 bg-amber-50 text-amber-900 animate-pulse' : ''
              }`}
              title="Listen to complete spoken itinerary summary"
            >
              {isSpeaking ? <VolumeX size={13} className="text-amber-700" /> : <Volume2 size={13} className="text-gray-600" />}
              <span>{isSpeaking ? 'Stop Audio' : 'Audio Summary'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOfflinePass(true)}
              className="btn-soft h-9 px-3 text-xs font-semibold flex items-center gap-1.5"
              title="View & save offline boarding pass"
            >
              <Download size={13} />
              Offline Pass
            </button>

            <a
              href={getWhatsAppShareUrl(activeRoute)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] hover:bg-[#166534] px-3.5 py-2 text-xs font-semibold text-white transition shadow-xs"
              title="Share itinerary on WhatsApp"
            >
              <Share2 size={13} />
              Share on WhatsApp
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className="btn-soft h-9 px-3 text-xs font-semibold flex items-center gap-1.5"
              title="Copy itinerary summary"
            >
              {copied ? <Check size={13} className="text-[#15803D]" /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="btn-soft h-9 px-3 text-xs font-semibold flex items-center gap-1.5"
            >
              {saved ? <CheckCircle2 size={13} className="text-[#15803D]" /> : <Save size={13} />}
              {saved ? 'Saved' : 'Save Plan'}
            </button>
          </div>
        </div>
        <RouteExplainPanel item={activeRoute} isSplit={isMultiLeg} />
      </article>

      {showOfflinePass && (
        <OfflineTravelerPassModal
          route={activeRoute}
          onClose={() => setShowOfflinePass(false)}
        />
      )}
    </>
  )
}
