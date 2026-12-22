import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bus,
  CalendarDays,
  Clock,
  ExternalLink,
  MapPin,
  Plane,
  RefreshCw,
  Route,
  Save,
  SlidersHorizontal,
  Sparkles,
  TicketCheck,
  Train,
  Users,
  Volume2,
  VolumeX,
  CheckCircle2,
  Compass,
  Zap
} from 'lucide-react'
import BackupPlan from './BackupPlan'
import SourceBadge from './SourceBadge'
import ProvenanceBadge from './ProvenanceBadge'
import NearbyNodeLabel from './NearbyNodeLabel'
import { getProviderDeepLink } from '../data/transportData'
import { getPreCheckoutPreferencesAdvice, calculateChartingSchedule } from '../utils/irctcLifecycleRules'
import { speakRouteTier, stopSpeaking } from '../utils/voiceIntent'
import MultimodalTimelineCard from './MultimodalTimelineCard'
import StationHopperCard from './StationHopperCard'
import { generateStationHopperHacks } from '../utils/stationHopper'
import PnrPredictorModal from './PnrPredictorModal'
import WaitlistBypassContrast from './WaitlistBypassContrast'
import DelayContingencySimulator from './DelayContingencySimulator'
import FreshnessBanner from './FreshnessBanner'
import RouteExplainPanel from './RouteExplainPanel'
import { localDateIso } from '../utils/date'
import {
  normalizeRecoveryItinerary,
  sortItineraries,
  filterItineraries
} from '../utils/itineraryNormalizer'
import { filterItinerariesClientFirewall } from '../../shared/utils/itineraryFirewall'
import { normalizeTrainClassCode } from '../../server/services/trainClassCatalog'

const RouteMap = lazy(() => import('./RouteMap'))

const transportMeta = {
  Train: { icon: Train, label: 'Train' },
  Flight: { icon: Plane, label: 'Flight' },
  Bus: { icon: Bus, label: 'Bus' },
  Multimodal: { icon: Route, label: 'All Modes' }
}

function displayValue(value, fallback = 'Not available from our sources') {
  if (value === null || value === undefined || value === '') return fallback
  return value
}

function getAvailabilityBadgeStyle(text = '') {
  const upper = String(text || '').toUpperCase()
  if (upper.includes('AVAILABLE') || upper.includes('CURR_AVBL') || /\bCNF\b/.test(upper)) {
    return { pill: 'bg-light-secondary-container border-light-outline-variant text-light-primary', labelColor: 'text-light-primary', isConfirmed: true }
  }
  if (upper.includes('REGRET') || upper.includes('NOT AVAILABLE') || upper.includes('CANCEL') || upper === 'UNAVAILABLE' || upper.includes('NOT AVAILABLE FROM OUR SOURCES')) {
    return { pill: 'bg-light-surface-container border-light-outline-variant text-light-on-surface-variant', labelColor: 'text-light-on-surface-variant', isConfirmed: false }
  }
  // RAC / GNWL / RLWL / PQWL / TQWL / Waitlist — NEVER mark green available
  return { pill: 'bg-warning-container border-warning/30 text-on-warning-container', labelColor: 'text-on-warning-container', isConfirmed: false }
}

function formatUpdatedShort(ts) {
  if (!ts) return null
  const ms = Date.parse(ts)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function ResultCard({ item, transport, plan, onBook, onSave }) {
  const itemMode = item.mode || (item.type === 'flight' ? 'Flight' : item.type === 'bus' ? 'Bus' : transport === 'Multimodal' ? 'Train' : transport)
  const name = item.trainName || item.serviceName || item.service || item.flightNumber || item.operator || `${itemMode} option`
  const code = item.trainNumber || item.code || item.trainNo || item.flightNumber || item.serviceNumber || ''
  const availableClasses = Array.isArray(item.availableClasses) ? item.availableClasses : []
  const [selectedClassCode, setSelectedClassCode] = useState(item.selectedClass || availableClasses[0]?.code || '')
  const [showStops, setShowStops] = useState(false)
  const matchedClass = availableClasses.find((c) => c.code === selectedClassCode) || availableClasses[0] || null

  const pax = Math.max(1, Number(plan?.passengers) || 1)
  const unitFare = matchedClass?.fare ?? item.price ?? item.fare ?? item.estimatedFare ?? item.amount ?? null
  const totalFareForPax = unitFare ? Number(unitFare) * pax : null
  const source = item.sourceBadge || 'Live API result'

  const departure = displayValue(item.departureDisplay || item.departure || item.depart || item.departureTime, 'Schedule unavailable')
  const arrival = displayValue(item.arrivalDisplay || item.arrival || item.arrive || item.arrivalTime, 'Schedule unavailable')
  const duration = displayValue(item.duration || item.travelTime, 'Not available from our sources')
  const rawAvailText = matchedClass?.availabilityText || matchedClass?.availabilityStatus || item.availabilityText || item.status || item.availability || item.availabilityNote
  const statusText = displayValue(rawAvailText, 'Not available from our sources')
  const availStyle = getAvailabilityBadgeStyle(statusText)
  const stopsBetween = Array.isArray(item.stopsBetween) ? item.stopsBetween : []
  const trainRouteSpan = (item.trainOrigin?.code && item.trainDestination?.code)
    ? `${item.trainOrigin.name || item.trainOrigin.code} (${item.trainOrigin.code}) -> ${item.trainDestination.name || item.trainDestination.code} (${item.trainDestination.code})`
    : null

  const directLink = getProviderDeepLink({
    transport: itemMode,
    from: item.from || item.fromStationCode || plan?.from,
    to: item.to || item.toStationCode || plan?.to,
    date: plan?.date,
    serviceCode: code,
    serviceName: name
  })

  return (
    <article className="live-result-card bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-4 sm:p-5 tv:p-7 hover:border-light-primary/60 transition shadow-sm">
      {/* Top Row: Operator/Number + Single Provenance + Price/Availability */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-light-outline-variant/60">
        {/* Left: Operator / Train / Flight / Bus Identity */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-label-sm uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant">
              {itemMode}
            </span>
            {code && <span className="text-label-md font-semibold px-2 py-0.5 rounded-sm bg-light-surface-container-low text-light-on-surface tabular-nums">{code}</span>}
            {item.trainType && <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-sm bg-light-surface-container text-light-on-surface-variant">{item.trainType}</span>}
            <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface truncate">{name}</h3>
            {item.distanceKm ? <span className="text-label-sm px-2 py-0.5 rounded-full bg-light-surface-container-low text-light-on-surface-variant tabular-nums">{item.distanceKm} km</span> : null}
            {item.quota && <span className="text-label-sm px-2 py-0.5 rounded-full bg-info-container text-on-info-container">Quota: {item.quota}</span>}
            <ProvenanceBadge provenance={item.provenance || source} />
          </div>
          {item.extendedTrainName && item.extendedTrainName !== name && (
            <p className="text-label-md text-light-on-surface-variant font-medium mt-1">{item.extendedTrainName}</p>
          )}
          <p className="text-label-md text-light-on-surface-variant mt-0.5">
            {item.operator || item.provider || 'Official Transit'} · Runs: {item.runsOn || item.onTime || 'Not available from our sources'}
          </p>
          {trainRouteSpan && (
            <p className="text-label-md text-light-on-surface-variant mt-0.5">Full Train Route: {trainRouteSpan}</p>
          )}
          {item.nearbyNote && <NearbyNodeLabel note={item.nearbyNote} distKm={item.nearbyDistKm ?? 0} />}
        </div>

        {/* Right: Single Scannable Fare + Availability Pill */}
        <div className="flex md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
          <p className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface tabular-nums">
            {totalFareForPax ? `₹${totalFareForPax.toLocaleString('en-IN')}` : 'Fare unavailable'}
          </p>
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-label-sm font-semibold ${availStyle.pill}`}>
            {statusText}
          </span>
        </div>
      </div>

      {/* Middle Row: IRCTC/Confirmtkt-Style Clear Departure -> Duration -> Arrival Track */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 my-3.5 p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant/60">
        <div className="min-w-0">
          <p className="font-headline text-title-md tv:text-headline-md text-light-on-surface tabular-nums">{departure}</p>
          {item.depDate && <p className="text-[11px] font-medium text-light-on-surface-variant tabular-nums">{item.depDate}</p>}
          <p className="text-label-md text-light-on-surface-variant truncate">
            {item.fromName ? `${item.fromName} (${item.fromStationCode || ''})` : (item.fromStationCode || item.from || plan?.from || 'Origin')}
          </p>
        </div>
        <div className="text-center px-2 sm:px-4">
          <p className="text-label-md text-light-on-surface font-semibold tabular-nums">{duration}</p>
          <div className="h-px w-20 sm:w-28 bg-light-outline-variant my-1.5 relative mx-auto">
            <span className="w-2 h-2 rounded-full bg-light-primary absolute left-1/2 -translate-x-1/2 -top-[3.5px]"></span>
          </div>
          <p className="text-[11px] text-light-on-surface-variant">{stopsBetween.length >= 2 ? `${stopsBetween.length - 1} stops` : 'Direct'}</p>
        </div>
        <div className="text-right min-w-0">
          <p className="font-headline text-title-md tv:text-headline-md text-light-on-surface tabular-nums">{arrival}</p>
          {item.arrDate && <p className="text-[11px] font-medium text-light-on-surface-variant tabular-nums">{item.arrDate}</p>}
          <p className="text-label-md text-light-on-surface-variant truncate">
            {item.toName ? `${item.toName} (${item.toStationCode || ''})` : (item.toStationCode || item.to || plan?.to || 'Destination')}
          </p>
        </div>
      </div>

      {/* Expandable Intermediate Stops */}
      {stopsBetween.length >= 2 && (
        <div className="pt-1 pb-2">
          <button
            type="button"
            onClick={() => setShowStops((v) => !v)}
            className="text-label-md font-semibold text-light-primary hover:underline cursor-pointer min-h-[36px]"
          >
            {showStops ? `Hide ${stopsBetween.length} stops` : `View route stops (${stopsBetween.length} stations)`}
          </button>
          {showStops && (
            <div className="mt-2 grid gap-1 rounded-md border border-light-outline-variant bg-light-surface-container-low p-3 text-label-md text-light-on-surface max-h-48 overflow-y-auto">
              {stopsBetween.map((s, idx) => (
                <div key={`${s.code}_${idx}`} className="flex items-center justify-between gap-2 border-b border-light-outline-variant/50 last:border-0 pb-1 last:pb-0">
                  <span className="font-semibold text-light-on-surface">{s.name || s.code} ({s.code})</span>
                  <span className="tabular-nums text-light-on-surface-variant">
                    {s.arr || '--:--'} / {s.dep || '--:--'}{s.dayOffset > 0 ? ` (+${s.dayOffset}d)` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Row: Coach Class Tiles + One Primary CTA */}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {availableClasses.length > 0 ? (
            availableClasses.map((cls) => {
              const activeCls = cls.code === (selectedClassCode || availableClasses[0]?.code)
              const clsTotal = cls.fare ? cls.fare * pax : null
              const clsStyle = getAvailabilityBadgeStyle(cls.availabilityText || cls.availabilityStatus)
              const updatedStr = formatUpdatedShort(cls.lastUpdatedAt)
              return (
                <button
                  key={cls.code}
                  type="button"
                  onClick={() => setSelectedClassCode(cls.code)}
                  className={`text-left border rounded-md px-3 py-1.5 min-h-[44px] transition cursor-pointer ${
                    activeCls
                      ? 'bg-light-secondary-container border-light-primary ring-1 ring-light-primary/30'
                      : 'bg-light-surface-container-low border-light-outline-variant hover:border-light-primary/50'
                  }`}
                  title={`${cls.fullName}: ${cls.fareBasis || cls.fareConditions || ''}${updatedStr ? ` · Updated ${updatedStr}` : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-label-md font-bold text-light-on-surface">{cls.code}</span>
                    <span className="text-label-md font-bold text-light-on-surface tabular-nums">
                      {clsTotal ? `₹${clsTotal.toLocaleString('en-IN')}` : 'Fare unavailable'}
                    </span>
                  </div>
                  <p className={`text-[11px] font-semibold mt-0.5 truncate max-w-[160px] ${clsStyle.labelColor}`}>
                    {cls.availabilityText || cls.availabilityStatus || 'Not available from our sources'}
                  </p>
                  {updatedStr && (
                    <p className="text-[10px] text-light-on-surface-variant mt-0.5 tabular-nums">Updated {updatedStr}</p>
                  )}
                </button>
              )
            })
          ) : (
            <div className={`text-left border rounded-md px-3 py-1.5 transition ${availStyle.pill}`}>
              <div className="flex items-center gap-2">
                <span className="text-label-md font-bold text-light-on-surface">{itemMode} Standard</span>
                <span className="text-label-md font-bold text-light-on-surface tabular-nums">
                  {totalFareForPax ? `₹${totalFareForPax.toLocaleString('en-IN')}` : 'Fare unavailable'}
                </span>
              </div>
              <p className={`text-[11px] font-semibold mt-0.5 ${availStyle.labelColor}`}>{statusText}</p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => onSave?.({ ...item, selectedClass: selectedClassCode, mode: itemMode })}
            className="min-h-[44px] tv:min-h-[52px] px-3 rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary text-light-on-surface-variant hover:text-light-on-surface inline-flex items-center justify-center cursor-pointer"
            title="Save to Trips"
            aria-label="Save to Trips"
          >
            <Save size={15} aria-hidden="true" />
          </button>
          <a
            href={directLink}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] tv:min-h-[52px] px-3.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary text-light-on-surface text-label-md font-semibold inline-flex items-center gap-1.5"
          >
            <span>Official Portal</span>
            <ExternalLink size={13} aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => onBook({ ...item, selectedClass: selectedClassCode, mode: itemMode })}
            data-testid="start-demo-booking-btn"
            className="min-h-[44px] tv:min-h-[52px] px-4 rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary text-label-lg font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <TicketCheck size={15} aria-hidden="true" />
            <span>Book on Portal</span>
          </button>
        </div>
      </div>
      <RouteExplainPanel item={item} />
    </article>
  )
}

const filterOptions = [
  { id: 'all', label: 'All Options' },
  { id: 'contrast', label: 'Bypass Contrast' },
  { id: 'budget', label: 'Under ₹1,000 (Paisa Vasool)' },
  { id: 'balanced', label: 'Sub-₹2,000 (Balanced)' },
  { id: 'fastest', label: 'Fastest (< 12h)' },
  { id: 'map', label: 'Route Map' },
  { id: 'simulator', label: 'Delay Simulator' }
]

export default function LiveResultsPanel({
  open,
  onClose,
  plan,
  results = [],
  status = {},
  onRetry,
  onBookResult,
  onSaveResult,
  onBookBackup,
  allowBackup = true
}) {
  const [activeFilter, setActiveFilter] = useState('all')
  const [sortBy, setSortBy] = useState('best')
  const [directSortBy, setDirectSortBy] = useState('departure')
  const [directConfirmedOnly, setDirectConfirmedOnly] = useState(false)
  const [comboPairFilter, setComboPairFilter] = useState('all')
  const [trainClassFilter, setTrainClassFilter] = useState('all')
  const [flightCabinFilter, setFlightCabinFilter] = useState('all')
  const [busTypeFilter, setBusTypeFilter] = useState('all')
  const [maxBudgetFilter, setMaxBudgetFilter] = useState('')
  const [departureWindowFilter, setDepartureWindowFilter] = useState('all')
  const [maxTransfersFilter, setMaxTransfersFilter] = useState('')
  const [confirmedOnly, setConfirmedOnly] = useState(false)
  const [showIrctcAdvisor, setShowIrctcAdvisor] = useState(false)
  const [visibleComboCount, setVisibleComboCount] = useState(8)

  const [showPnrModal, setShowPnrModal] = useState(false)
  const [isSpeakingTop, setIsSpeakingTop] = useState(false)

  const [recoveryRoutes, setRecoveryRoutes] = useState(null)
  const [nearestAirportRoutes, setNearestAirportRoutes] = useState([])
  const [recoveryMeta, setRecoveryMeta] = useState(null)
  const [recoveryLoading, setRecoveryLoading] = useState(false)

  useEffect(() => {
    if (!open || !plan?.from || !plan?.to) {
      setRecoveryRoutes(null)
      setNearestAirportRoutes([])
      setRecoveryMeta(null)
      return
    }

    let isSubscribed = true
    setRecoveryLoading(true)
    const prefTrainClass = normalizeTrainClassCode(plan?.classType || '3A')

    const normQuota = ['GN', 'SS', 'LD', 'TQ', 'PT'].includes(String(plan?.quota || '').toUpperCase())
      ? String(plan.quota).toUpperCase()
      : 'GN'

    const params = new URLSearchParams({
      from: plan.from,
      to: plan.to,
      date: plan.date || localDateIso(),
      passengers: String(Math.max(1, Number(plan?.passengers) || 1)),
      classType: prefTrainClass,
      quota: normQuota,
      preferredMode: plan?.transportMode || 'All',
      urgency: plan?.urgency || 'Normal',
      sortBy
    })
    if (maxBudgetFilter) params.set('maxBudget', String(maxBudgetFilter))

    fetch(`/api/recovery?${params.toString()}`)
      .then(res => res.ok ? res.json() : null)
      .then(json => {
        if (!isSubscribed) return
        const payload = json?.data
        const sourceList = (Array.isArray(payload?.combinations) && payload.combinations.length > 0)
          ? payload.combinations
          : (Array.isArray(payload?.rankedTiers) ? payload.rankedTiers : [])
        const nearestListRaw = Array.isArray(payload?.nearestAirportOptions) ? payload.nearestAirportOptions : []
        const pax = Math.max(1, Number(plan?.passengers) || 1)
        const normNearest = nearestListRaw
          .map((t) => normalizeRecoveryItinerary(t, {
            passengers: pax,
            preferredTrainClass: prefTrainClass,
            travelDate: plan.date || localDateIso(),
            includeEstimatedFares: false
          }))
          .filter(Boolean)
        setNearestAirportRoutes(normNearest)

        if (json?.ok && (sourceList.length > 0 || normNearest.length > 0)) {
          const normalized = sourceList
            .map((t) => normalizeRecoveryItinerary(t, {
              passengers: pax,
              preferredTrainClass: prefTrainClass,
              travelDate: plan.date || localDateIso(),
              includeEstimatedFares: false
            }))
            .filter(Boolean)
          const fwFiltered = filterItinerariesClientFirewall(normalized, {
            requestedMode: plan?.transportMode || 'All',
            passengers: pax,
            includeEstimatedFares: false
          }).passed
          setRecoveryRoutes(fwFiltered)
          setRecoveryMeta({
            availableCombinationPairs: payload.availableCombinationPairs || [],
            originAirport: payload.originAirport || null,
            destAirport: payload.destAirport || null,
            urgency: payload.urgency || plan?.urgency || 'Normal',
            quotaExtensionsCount: Number(payload.quotaExtensionsCount) || 0,
            feederSplitsCount: Number(payload.feederSplitsCount) || 0
          })
        } else {
          setRecoveryRoutes(null)
          setRecoveryMeta(null)
        }
      })
      .catch(() => {
        if (isSubscribed) {
          setRecoveryRoutes(null)
          setNearestAirportRoutes([])
          setRecoveryMeta(null)
        }
      })
      .finally(() => {
        if (isSubscribed) setRecoveryLoading(false)
      })

    return () => {
      isSubscribed = false
    }
  }, [open, plan?.from, plan?.to, plan?.date, plan?.passengers, plan?.classType, plan?.quota, plan?.transportMode, plan?.urgency, maxBudgetFilter])

  const multimodalRoutes = Array.isArray(recoveryRoutes) ? recoveryRoutes : []

  const combinationPairCounts = useMemo(() => {
    const counts = new Map()
    for (const r of multimodalRoutes) {
      const k = r.combinationPair || 'other'
      counts.set(k, (counts.get(k) || 0) + 1)
    }
    return counts
  }, [multimodalRoutes])

  const modeTriageBuckets = useMemo(() => {
    const rail = multimodalRoutes.filter((r) => !/flight|bus/i.test(r.combinationPair || ''))
    const flight = multimodalRoutes.filter((r) => /flight/i.test(r.combinationPair || ''))
    const bus = multimodalRoutes.filter((r) => /bus/i.test(r.combinationPair || ''))

    const lowestKnownFare = (list) => {
      const verified = list.filter((r) => !r.hasUnverifiedHalt)
      const pool = verified.length ? verified : []
      const vals = pool.map((r) => Number(r.knownFareTotal ?? r.totalFare)).filter((n) => Number.isFinite(n) && n > 0)
      return vals.length ? Math.min(...vals) : null
    }
    const fastestMins = (list) => {
      const verified = list.filter((r) => !r.hasUnverifiedHalt)
      const pool = verified.length ? verified : []
      const vals = pool.map((r) => Number(r.totalDurationMin)).filter((n) => Number.isFinite(n) && n > 0)
      return vals.length ? Math.min(...vals) : null
    }

    const railHasConfirmedLiveSeats = rail.some((r) =>
      Array.isArray(r.legs) && r.legs.length > 0 && r.legs.every((l) => Number(l.fare) > 0 && /avail|cnf/i.test(l.availabilityText || ''))
    )
    const railTicketsLimited = rail.length > 0 && !railHasConfirmedLiveSeats

    return {
      railCount: rail.length,
      railMinFare: lowestKnownFare(rail),
      railMinDuration: fastestMins(rail),
      railTicketsLimited,
      flightCount: flight.length,
      flightMinFare: lowestKnownFare(flight),
      flightMinDuration: fastestMins(flight),
      busCount: bus.length,
      busMinFare: lowestKnownFare(bus),
      busMinDuration: fastestMins(bus)
    }
  }, [multimodalRoutes])

  const displayedMultimodalRoutes = useMemo(() => {
    if (!multimodalRoutes || multimodalRoutes.length === 0) return []
    let filtered = [...multimodalRoutes]

    if (activeFilter === 'budget') {
      filtered = filtered.filter((r) => (r.knownFareTotal ?? r.totalFare ?? 99999) <= 1000)
    } else if (activeFilter === 'balanced') {
      filtered = filtered.filter((r) => (r.knownFareTotal ?? r.totalFare ?? 99999) <= 2000)
    } else if (activeFilter === 'fastest') {
      filtered = filtered.filter((r) => r.tier === 'emergency-express' || (r.totalDurationMin && r.totalDurationMin <= 720))
    }

    if (confirmedOnly) {
      filtered = filtered.filter((r) => r.confirmationTier === 'CONFIRMED')
    }

    if (comboPairFilter === 'group:rail') {
      filtered = filtered.filter((r) => !/flight|bus/i.test(r.combinationPair || ''))
    } else if (comboPairFilter === 'group:flight') {
      filtered = filtered.filter((r) => /flight/i.test(r.combinationPair || ''))
    } else if (comboPairFilter === 'group:bus') {
      filtered = filtered.filter((r) => /bus/i.test(r.combinationPair || ''))
    }

    filtered = filterItineraries(filtered, {
      combinationPair: comboPairFilter.startsWith('group:') ? 'all' : comboPairFilter,
      trainClass: trainClassFilter,
      flightCabin: flightCabinFilter,
      busType: busTypeFilter,
      maxBudget: maxBudgetFilter ? Number(maxBudgetFilter) : null,
      departureWindow: departureWindowFilter,
      maxTransfers: maxTransfersFilter !== '' ? Number(maxTransfersFilter) : null
    })

    const sortedRaw = sortItineraries(filtered, sortBy, {
      preferredMode: plan?.transportMode,
      preferredPair: plan?.routeCombo
    })
    const sorted = [
      ...sortedRaw.filter((r) => !r.hasUnverifiedHalt),
      ...sortedRaw.filter((r) => r.hasUnverifiedHalt)
    ]

    // In default "Best Overall" + "All Combinations" view, showcase top representatives across distinct
    // mode families first (Flight+Train, Train+Bus, Flight+Bus, Direct, Train+Train) before tail duplicates.
    if (sortBy === 'best' && comboPairFilter === 'all' && sorted.length > 3) {
      const firstByPair = []
      const rest = []
      const seenPairs = new Set()
      for (const r of sorted) {
        const key = r.combinationPair || 'other'
        if (!seenPairs.has(key)) {
          seenPairs.add(key)
          firstByPair.push(r)
        } else {
          rest.push(r)
        }
      }
      return [...firstByPair, ...rest]
    }
    return sorted
  }, [
    multimodalRoutes,
    activeFilter,
    comboPairFilter,
    trainClassFilter,
    flightCabinFilter,
    busTypeFilter,
    maxBudgetFilter,
    departureWindowFilter,
    maxTransfersFilter,
    confirmedOnly,
    sortBy,
    plan?.transportMode,
    plan?.routeCombo
  ])

  useEffect(() => {
    setVisibleComboCount(8)
  }, [
    plan?.from,
    plan?.to,
    plan?.date,
    comboPairFilter,
    trainClassFilter,
    flightCabinFilter,
    busTypeFilter,
    maxBudgetFilter,
    departureWindowFilter,
    sortBy
  ])

  // Sync plan filter if set from voice intent
  useEffect(() => {
    if (plan?.filter && ['budget', 'fastest', 'balanced', 'all', 'contrast', 'map', 'simulator'].includes(plan.filter)) {
      setActiveFilter(plan.filter)
    }
  }, [plan?.filter])

  // Stop speaking when panel closes or unmounts
  useEffect(() => {
    return () => {
      stopSpeaking()
    }
  }, [open])

  // Listen for voice events
  useEffect(() => {
    function handleVoiceFilter(e) {
      if (e.detail?.filter && ['budget', 'fastest', 'balanced', 'all', 'contrast', 'map', 'simulator'].includes(e.detail.filter)) {
        setActiveFilter(e.detail.filter)
      }
    }
    function handleVoiceReadTier(e) {
      const target = e.detail?.targetTier
      if (!multimodalRoutes || multimodalRoutes.length === 0) return
      let targetRoute = multimodalRoutes[0]
      if (target === 'emergency-express') {
        targetRoute = multimodalRoutes.find(r => r.tier === 'emergency-express') || multimodalRoutes[0]
      } else if (target === 'paisa-vasool') {
        targetRoute = multimodalRoutes.find(r => r.tier === 'paisa-vasool') || multimodalRoutes[0]
      } else if (target === 'smart-balanced') {
        targetRoute = multimodalRoutes.find(r => r.tier === 'smart-balanced') || multimodalRoutes[0]
      }
      if (targetRoute) {
        setIsSpeakingTop(true)
        speakRouteTier(targetRoute, {
          onEnd: () => setIsSpeakingTop(false),
          onError: () => setIsSpeakingTop(false)
        })
      }
    }

    window.addEventListener('travelmate:voice-filter', handleVoiceFilter)
    window.addEventListener('travelmate:voice-read-tier', handleVoiceReadTier)
    return () => {
      window.removeEventListener('travelmate:voice-filter', handleVoiceFilter)
      window.removeEventListener('travelmate:voice-read-tier', handleVoiceReadTier)
    }
  }, [multimodalRoutes])

  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  const stationHopperHacks = useMemo(() => {
    if (!open || plan?.transportMode !== 'Train') return []
    return generateStationHopperHacks({
      from: plan?.from,
      to: plan?.to,
      date: plan?.date
    })
  }, [open, plan?.from, plan?.to, plan?.date, plan?.transportMode])

  const sortedDirectResults = useMemo(() => {
    const parseTimeMins = (val) => {
      const m = String(val || '').match(/(\d{1,2}):(\d{2})/)
      return m ? Number(m[1]) * 60 + Number(m[2]) : 9999
    }
    const parseDurMins = (val) => {
      const s = String(val || '')
      const h = s.match(/(\d+)\s*h/i)
      const m = s.match(/(\d+)\s*m/i)
      if (h || m) return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0)
      const n = Number(s)
      return Number.isFinite(n) && n > 0 ? n : 99999
    }
    const list = (Array.isArray(results) ? results : []).filter((item) => {
      if (!directConfirmedOnly) return true
      const text = String(item.availabilityText || item.status || item.availability || '').toUpperCase()
      return text.includes('AVAILABLE') || text.includes('CURR_AVBL') || /\bCNF\b/.test(text)
    })
    return [...list].sort((a, b) => {
      if (directSortBy === 'price') {
        const pa = Number(a.price ?? a.fare ?? a.estimatedFare ?? 999999)
        const pb = Number(b.price ?? b.fare ?? b.estimatedFare ?? 999999)
        return pa - pb
      }
      if (directSortBy === 'duration') {
        return parseDurMins(a.duration || a.travelTime) - parseDurMins(b.duration || b.travelTime)
      }
      return parseTimeMins(a.departure || a.depart || a.departureTime) - parseTimeMins(b.departure || b.depart || b.departureTime)
    })
  }, [results, directSortBy, directConfirmedOnly])

  if (!open) return null

  const transport = plan.transportMode || 'Train'
  const transportPlural = transport === 'Multimodal' ? 'connections' : transport === 'Flight' ? 'flights' : transport === 'Bus' ? 'buses' : 'trains'
  const MetaIcon = transportMeta[transport]?.icon || Train
  const loading = Boolean(status.loading)
  const hasResults = results.length > 0

  return (
    <div id="live-results-section" className="live-results-workspace mt-4 mb-10 max-w-[1200px] tv:max-w-[1600px] mx-auto" aria-labelledby="live-results-title">
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-hidden">
        {/* Results Header */}
        <header className="live-results-header bg-light-surface-container-lowest border-b border-light-outline-variant px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-md border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low text-light-on-surface font-semibold text-label-md transition cursor-pointer"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to planner</span>
          </button>

          <div className="flex-1 min-w-0">
            <span className="hidden">Dedicated provider-results workspace</span>
            <h2 id="live-results-title" className="font-headline text-title-md sm:text-headline-md text-light-on-surface flex flex-wrap items-center gap-2">
              <MetaIcon size={18} className="text-light-primary shrink-0" aria-hidden="true" />
              <span>{plan.from || 'Origin'}</span>
              <ArrowRight size={14} className="text-light-outline shrink-0" aria-hidden="true" />
              <span>{plan.to || 'Destination'}</span>
            </h2>
            <p className="text-label-md text-light-on-surface-variant font-medium mt-0.5">
              {plan.date} · {plan.passengers || 1} Traveller(s) · {transport}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPnrModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-md bg-light-surface-container-low text-light-on-surface border border-light-outline-variant text-label-md font-semibold hover:border-light-primary transition cursor-pointer"
            >
              <Sparkles size={14} className="text-light-primary" aria-hidden="true" />
              <span>Check PNR</span>
            </button>
            <button
              type="button"
              onClick={onRetry}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary text-label-md font-semibold transition cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        <FreshnessBanner status={status} transport={transport} plan={plan} />

        {/* Results Body Layout */}
        <div className={`live-results-layout p-4 sm:p-6 grid gap-6 ${allowBackup ? "lg:grid-cols-[minmax(0,1fr)_320px]" : "grid-cols-1"}`}>
          <main className="order-2 min-w-0 lg:order-1 space-y-4">
            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 bg-light-surface-container-low p-1.5 rounded-md border border-light-outline-variant overflow-x-auto max-w-full text-label-md">
              <span className="text-label-sm font-semibold text-light-on-surface-variant flex items-center gap-1 shrink-0 px-2 uppercase">
                <SlidersHorizontal size={12} aria-hidden="true" /> View:
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {filterOptions.map((filter) => {
                  const isSelected = activeFilter === filter.id
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => setActiveFilter(filter.id)}
                      className={`px-3 py-1.5 min-h-[36px] rounded-sm text-label-md font-semibold transition cursor-pointer ${
                        isSelected
                          ? 'bg-light-primary text-light-on-primary shadow-sm'
                          : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {filter.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Waitlist Bypass Contrast View */}
            {(activeFilter === 'all' || activeFilter === 'contrast') && (
              <WaitlistBypassContrast
                directRoute={results[0] || null}
                splitRoute={multimodalRoutes[0] || null}
                from={plan?.from || 'Origin'}
                to={plan?.to || 'Destination'}
                date={plan?.date}
              />
            )}

            {/* Route Map View Tab */}
            {activeFilter === 'map' && (
              <div className="my-2">
                <Suspense fallback={<div className="h-[340px] rounded-lg bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant text-body-md">Loading route visualizer...</div>}>
                  <RouteMap plan={plan} />
                </Suspense>
              </div>
            )}

            {/* Delay Simulator Tab */}
            {activeFilter === 'simulator' && (
              <div className="my-2">
                <DelayContingencySimulator itinerary={multimodalRoutes[0] || null} />
              </div>
            )}

            {/* Direct Results Section (Phase 3 IRCTC/Confirmtkt Sort & Filter Bar) */}
            {activeFilter !== 'map' && activeFilter !== 'simulator' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3 pb-2 border-b border-light-outline-variant/60">
                  <div>
                    <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">
                      <span>{transport === 'Multimodal' ? 'Direct Train Services & Multi-Modal Direct' : transport === 'Flight' ? 'Direct Flight Services' : transport === 'Bus' ? 'Direct Bus Services' : 'Direct Train Services'}</span> ({sortedDirectResults.length})
                    </h3>
                  </div>

                  {/* IRCTC-style Visible Direct Sort & Confirmed Filter */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center p-1 rounded-md bg-light-surface-container-low border border-light-outline-variant gap-1" role="group" aria-label="Sort direct tickets">
                      {[
                        ['departure', 'Departure'],
                        ['duration', 'Duration'],
                        ['price', 'Price']
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setDirectSortBy(key)}
                          className={`px-2.5 py-1 min-h-[32px] rounded-sm text-label-md font-semibold transition cursor-pointer ${
                            directSortBy === key
                              ? 'bg-light-primary text-light-on-primary'
                              : 'text-light-on-surface-variant hover:text-light-on-surface'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-label-md font-semibold text-light-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={directConfirmedOnly}
                        onChange={(e) => setDirectConfirmedOnly(e.target.checked)}
                        className="accent-light-primary rounded-sm w-3.5 h-3.5"
                      />
                      <span>Available only</span>
                    </label>
                    <ProvenanceBadge provenance={hasResults ? (status.sourceBadge || 'LIVE_PROVIDER_DATA') : (status.sourceBadge || 'TIMETABLE')} />
                  </div>
                </div>

                {status.arpNotice && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <b>Advance Reservation Window Notice:</b> {status.arpNotice}
                  </div>
                )}

                {status.liveProviderFailed && hasResults && (
                  <div data-testid="degraded-live-provider-banner" className="rounded-md border border-warning/40 bg-warning-container p-3.5 text-label-md text-on-warning-container flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">
                        Live API error ({status.liveProviderError?.errorClass || 'UPSTREAM_ERROR'}): showing verified local GTFS timetable
                      </p>
                      <p className="mt-0.5">
                        {status.liveProviderError?.message || status.message}
                        {status.requestId ? ` (Ref: ${status.requestId})` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="btn-soft px-3 py-1.5 min-h-[36px] text-label-md font-semibold cursor-pointer"
                    >
                      Retry live search
                    </button>
                  </div>
                )}

                {status.error && (
                  <div data-testid="results-error-state" className="rounded-lg border border-light-error/30 bg-light-error-container/40 p-6 text-center mb-6">
                    <div className="w-11 h-11 rounded-md bg-light-error-container text-light-error mx-auto flex items-center justify-center mb-3">
                      <AlertTriangle size={22} aria-hidden="true" />
                    </div>
                    <h4 className="font-headline text-title-md text-light-on-error-container">
                      {status.mode === 'provider-unconfigured' ? `Live ${transport.toLowerCase()} provider not configured` : 'Unable to load direct provider results'}
                    </h4>
                    <p className="text-body-md text-light-on-error-container/90 max-w-lg mx-auto mt-1 leading-relaxed">
                      {status.error || 'The provider API is temporarily unreachable or returned an unexpected response.'}
                    </p>
                    {status.requestId && (
                      <p className="text-label-sm text-light-on-error-container mt-1 tabular-nums">Request ID: {status.requestId}</p>
                    )}
                    <button
                      type="button"
                      data-testid="error-retry-btn"
                      onClick={onRetry}
                      className="btn-primary mt-4 inline-flex items-center gap-2 px-4 py-2 text-label-md font-semibold cursor-pointer"
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>Retry provider search</span>
                    </button>
                  </div>
                )}

                {loading ? (
                  <div data-testid="results-skeleton-loader" className="grid gap-4 md:grid-cols-2">
                    {[0, 1].map((idx) => (
                      <div key={idx} className="h-44 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-5 animate-pulse">
                        <div className="h-4 bg-light-surface-container-high rounded-sm w-1/3 mb-4"></div>
                        <div className="h-7 bg-light-surface-container-high rounded-sm w-2/3 mb-4"></div>
                        <div className="h-4 bg-light-surface-container-high rounded-sm w-1/2"></div>
                      </div>
                    ))}
                  </div>
                ) : sortedDirectResults.length > 0 ? (
                  <div className="grid gap-4">
                    {sortedDirectResults.map((item, index) => (
                      <ResultCard
                        key={item.id || item.code || index}
                        item={item}
                        transport={transport}
                        plan={plan}
                        onBook={onBookResult}
                        onSave={onSaveResult}
                      />
                    ))}
                  </div>
                ) : !status.error ? (
                  <div data-testid="empty-direct-results" className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-8 text-center">
                    <div className="w-11 h-11 rounded-md bg-light-surface-container-low text-light-on-surface-variant mx-auto flex items-center justify-center mb-3 border border-light-outline-variant">
                      <Sparkles size={22} aria-hidden="true" />
                    </div>
                    <h4 className="font-headline text-title-md text-light-on-surface">
                      {directConfirmedOnly && hasResults
                        ? 'No confirmed / available seats match this filter'
                        : `No direct ${transport.toLowerCase()}s run on ${plan?.date || 'the selected date'}`}
                    </h4>
                    <p className="text-body-md text-light-on-surface-variant max-w-lg mx-auto mt-1.5 leading-relaxed">
                      {directConfirmedOnly && hasResults
                        ? 'Turn off "Available only" above to inspect waitlisted/RAC trains or view multi-leg recovery combinations below.'
                        : `${status.message || `Verified sources report 0 direct ${transportPlural} for this station pair and date.`} ${displayedMultimodalRoutes.length > 0 ? `TravelMate found ${displayedMultimodalRoutes.length} alternative multi-modal recovery options via regional transfer hubs below.` : ''}`}
                    </p>
                    {Array.isArray(status.alternateDates) && status.alternateDates.length > 0 && (
                      <div className="mt-3 text-label-md text-light-on-surface bg-light-surface-container-low border border-light-outline-variant rounded-md p-2.5 max-w-md mx-auto">
                        <span className="font-semibold">Next valid running dates (GTFS): </span>
                        {status.alternateDates.map((d) => `${d.date} (${d.sampleTrain})`).join(' · ')}
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs text-gray-600">
                  <b className="text-gray-900">Demo-booking notice:</b> Choose one provider row and use "Book on Portal" or start demo booking to attach that exact provider result to the saved plan and offline view, then start the guided demo checkout when ready.
                </div>
              </div>
            )}
          </main>

          {/* Backup / Side Column */}
          {allowBackup && (
            <aside className="order-1 min-w-0 lg:order-2 space-y-6">
              <div className="sticky top-6">
                <BackupPlan plan={plan} compact onBookBackup={onBookBackup} />
              </div>
            </aside>
          )}
        </div>

        {/* Full-Width Multi-Modal & Split-Route Combinations Workspace */}
        <div className="px-4 sm:px-5 pb-5 space-y-5">
            {/* Multi-Modal Smart Combinations Section */}
            {activeFilter !== 'map' && activeFilter !== 'simulator' && multimodalRoutes.length > 0 && (
              <section className="multimodal-container bg-white rounded-lg border border-gray-200 p-5 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-100">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#EDF7F0] text-[#137333] border border-[#C6E8D1] text-xs font-bold mb-1">
                      <Zap size={13} className="text-[#15803D]" />
                      <span>Intelligent Multi-Modal Journey Discovery</span>
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">
                      Multi-Modal &amp; Split-Route Combinations ({displayedMultimodalRoutes.length})
                    </h3>
                    <p className="text-xs text-gray-500">
                      Discovers Train, Flight, and Bus combinations across verified regional hubs{recoveryMeta?.destAirport ? ` (nearest airport: ${recoveryMeta.destAirport})` : ''}.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      aria-label="Sort combinations by"
                      data-testid="multimodal-sort-select"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800 cursor-pointer"
                    >
                      <option value="best">Sort: Best Overall</option>
                      <option value="cheapest">Sort: Cheapest First</option>
                      <option value="fastest">Sort: Fastest First</option>
                      <option value="fewest_transfers">Sort: Fewest Transfers</option>
                      <option value="most_comfortable">Sort: Most Comfortable</option>
                      <option value="preferred_mode">Sort: Preferred Mode</option>
                    </select>

                    {displayedMultimodalRoutes.length > 0 && (
                      <button
                        type="button"
                        data-testid="voice-read-top-tier"
                        onClick={() => {
                          if (isSpeakingTop) {
                            stopSpeaking()
                            setIsSpeakingTop(false)
                          } else {
                            setIsSpeakingTop(true)
                            speakRouteTier(displayedMultimodalRoutes[0], {
                              onEnd: () => setIsSpeakingTop(false),
                              onError: () => setIsSpeakingTop(false)
                            })
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          isSpeakingTop
                            ? 'bg-amber-100 text-amber-900 border border-amber-300 animate-pulse'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-800'
                        }`}
                      >
                        {isSpeakingTop ? <VolumeX size={14} className="text-amber-600" /> : <Volume2 size={14} />}
                        <span>{isSpeakingTop ? 'Stop Audio' : 'Listen to Top Option'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Urgent / Emergency Priority Notice */}
                {(plan?.urgency === 'Emergency' || recoveryMeta?.urgency === 'Emergency') && (
                  <div data-testid="urgent-emergency-banner" className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-950 flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      <b>Urgent / Emergency Recovery Active:</b> Confirmed Air &amp; Flight+Bus/Train connections are prioritized ahead of waitlisted rail and slow overnight splits.
                    </span>
                    {recoveryMeta?.quotaExtensionsCount > 0 && (
                      <span className="shrink-0 rounded-full bg-white border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                        {recoveryMeta.quotaExtensionsCount} Quota Hopper options
                      </span>
                    )}
                  </div>
                )}

                {/* Official IRCTC Pre-Checkout Preferences & Charting Guardrail Advisor */}
                {(() => {
                  const hasUpstreamShift = multimodalRoutes.some((r) => r.type === 'quota-extension' && String(r.whyPicked || '').includes('earlier stop'))
                  const firstTrainDep = results.find((r) => r.departureTime)?.departureTime || multimodalRoutes[0]?.leg1?.depart || '18:00'
                  const advice = getPreCheckoutPreferencesAdvice({
                    urgency: plan?.urgency || 'Normal',
                    travelDate: plan?.date || localDateIso(),
                    departTime: firstTrainDep,
                    quota: plan?.quota || 'GN',
                    passengers: plan?.passengers || 1,
                    bookingStrategy: hasUpstreamShift ? 'UPSTREAM_BOARDING_SHIFT' : null
                  })
                  const chartWin = calculateChartingSchedule({ travelDate: plan?.date || localDateIso(), departTime: firstTrainDep })
                  return (
                    <div data-testid="irctc-preference-advisor" className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          IRCTC Pre-Checkout Guide · 1st Chart ~{chartWin.firstChartTime} ({chartWin.firstChartDate}) · Auto-Upgrade: Recommended
                        </span>
                        <div className="flex items-center gap-2">
                          <a
                            href={chartWin.onlineChartsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-[#15803D] hover:underline inline-flex items-center gap-1"
                          >
                            <span>Chart Vacancy (CURR_AVBL)</span>
                            <ExternalLink size={11} />
                          </a>
                          <button
                            type="button"
                            onClick={() => setShowIrctcAdvisor((v) => !v)}
                            className="text-[11px] font-bold px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                          >
                            {showIrctcAdvisor ? 'Hide Rules' : 'Checkout Rules'}
                          </button>
                        </div>
                      </div>
                      {showIrctcAdvisor && (
                        <ul className="mt-2 pt-2 border-t border-slate-200 space-y-1 text-[11px] text-slate-700">
                          <li>• <b>Auto Upgradation:</b> {advice.considerAutoUpgradation.note}</li>
                          <li>• <b>Book Only If Confirmed:</b> {advice.bookOnlyIfConfirmed.note}</li>
                          <li>• <b>Vikalp vs Boarding Change:</b> {advice.avoidVikalp.note}</li>
                          <li>• <b>Boarding Cutoff (24h):</b> {advice.boardingCutoffGuard.cutoffNote}</li>
                          {advice.quotaWarnings.map((w, idx) => (
                            <li key={idx} className="text-amber-900 font-semibold">• {w}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })()}

                {/* Customer Decision Triage Buckets (Train vs Confirmed Higher-Cost Flight vs RTC Bus) */}
                {(modeTriageBuckets.flightCount > 0 || modeTriageBuckets.busCount > 0 || modeTriageBuckets.railTicketsLimited) && (
                  <div data-testid="mode-triage-buckets" className="mt-4 space-y-2.5">
                    {modeTriageBuckets.railTicketsLimited && (modeTriageBuckets.flightCount > 0 || modeTriageBuckets.busCount > 0) && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
                        <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          <b>Train tickets waitlisted or live IRCTC seat data unavailable:</b> compare budget rail options below against <b>confirmed Flight connections (higher fare)</b> or <b>state RTC / regional Bus options</b> before booking.
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <button
                        type="button"
                        data-testid="triage-bucket-rail"
                        onClick={() => setComboPairFilter(comboPairFilter === 'group:rail' ? 'all' : 'group:rail')}
                        className={`text-left rounded-lg border p-3 transition cursor-pointer ${
                          comboPairFilter === 'group:rail'
                            ? 'border-[#15803D] bg-[#EDF7F0] ring-1 ring-[#15803D]'
                            : 'border-gray-200 bg-slate-50/70 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-bold text-gray-900">
                          <span className="flex items-center gap-1.5"><Train size={14} className="text-sky-700" /> Rail (Lowest Cost)</span>
                          <span className="text-[11px] font-bold text-gray-600">{modeTriageBuckets.railCount}</span>
                        </div>
                        <p className="mt-1 text-[11px] font-semibold text-gray-700">
                          {modeTriageBuckets.railMinFare
                            ? `From ₹${modeTriageBuckets.railMinFare.toLocaleString('en-IN')}`
                            : 'Check live seats & fare on IRCTC'}
                        </p>
                        <span className={`inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          modeTriageBuckets.railTicketsLimited ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
                        }`}>
                          {modeTriageBuckets.railTicketsLimited ? 'Waitlist / Unpriced' : 'Live Rail Available'}
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="triage-bucket-flight"
                        disabled={modeTriageBuckets.flightCount === 0}
                        onClick={() => setComboPairFilter(comboPairFilter === 'group:flight' ? 'all' : 'group:flight')}
                        className={`text-left rounded-lg border p-3 transition ${
                          modeTriageBuckets.flightCount === 0
                            ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                            : comboPairFilter === 'group:flight'
                              ? 'border-[#15803D] bg-[#EDF7F0] ring-1 ring-[#15803D] cursor-pointer'
                              : 'border-sky-200 bg-sky-50/50 hover:bg-sky-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-bold text-gray-900">
                          <span className="flex items-center gap-1.5"><Plane size={14} className="text-sky-700" /> Flights &amp; Rail+Air</span>
                          <span className="text-[11px] font-bold text-gray-600">{modeTriageBuckets.flightCount}</span>
                        </div>
                        <p className="mt-1 text-[11px] font-semibold text-gray-800">
                          {modeTriageBuckets.flightMinFare
                            ? `From ₹${modeTriageBuckets.flightMinFare.toLocaleString('en-IN')} · Higher cost`
                            : (modeTriageBuckets.flightCount > 0 ? 'Live air schedules' : 'No flights discovered')}
                        </p>
                        <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">
                          {modeTriageBuckets.flightCount > 0 ? 'Confirmed Air Inventory' : 'Unavailable'}
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="triage-bucket-bus"
                        disabled={modeTriageBuckets.busCount === 0}
                        onClick={() => setComboPairFilter(comboPairFilter === 'group:bus' ? 'all' : 'group:bus')}
                        className={`text-left rounded-lg border p-3 transition ${
                          modeTriageBuckets.busCount === 0
                            ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                            : comboPairFilter === 'group:bus'
                              ? 'border-[#15803D] bg-[#EDF7F0] ring-1 ring-[#15803D] cursor-pointer'
                              : 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-bold text-gray-900">
                          <span className="flex items-center gap-1.5"><Bus size={14} className="text-emerald-700" /> Bus &amp; Rail+Bus</span>
                          <span className="text-[11px] font-bold text-gray-600">{modeTriageBuckets.busCount}</span>
                        </div>
                        <p className="mt-1 text-[11px] font-semibold text-gray-800">
                          {modeTriageBuckets.busMinFare
                            ? `From ₹${modeTriageBuckets.busMinFare.toLocaleString('en-IN')}`
                            : (modeTriageBuckets.busCount > 0 ? 'Scheduled GTFS RTC connections' : 'No direct RTC GTFS feed')}
                        </p>
                        <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900">
                          {modeTriageBuckets.busCount > 0 ? 'Road Backup Options' : 'Check state RTC'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Combination Mode Selector Pills */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by combination mode">
                  <button
                    type="button"
                    data-testid="confirmed-non-wl-filter"
                    onClick={() => setConfirmedOnly((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                      confirmedOnly
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    Confirmed Non-WL Only ({multimodalRoutes.filter((r) => r.confirmationTier === 'CONFIRMED').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setComboPairFilter('all')}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                      comboPairFilter === 'all'
                        ? 'bg-[#15803D] text-white border-[#15803D]'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    All Combinations ({multimodalRoutes.length})
                  </button>
                  {[
                    ['flight+train', 'Flight + Train'],
                    ['train+flight', 'Train + Flight'],
                    ['train+bus', 'Train + Bus'],
                    ['bus+train', 'Bus + Train'],
                    ['flight+bus', 'Flight + Bus'],
                    ['bus+flight', 'Bus + Flight'],
                    ['flight+flight', 'Flight + Flight'],
                    ['bus+bus', 'Bus + Bus'],
                    ['train+train', 'Train + Train'],
                    ['direct', 'Direct Only']
                  ].map(([pairKey, label]) => {
                    const cnt = pairKey === 'direct'
                      ? multimodalRoutes.filter((r) => r.transferCount === 0).length
                      : (combinationPairCounts.get(pairKey) || 0)
                    if (cnt === 0) return null
                    const active = comboPairFilter === pairKey
                    return (
                      <button
                        key={pairKey}
                        type="button"
                        data-testid={`combo-filter-${pairKey}`}
                        onClick={() => setComboPairFilter(pairKey)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-[#15803D] text-white border-[#15803D]'
                            : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {label} ({cnt})
                      </button>
                    )
                  })}
                </div>

                {/* Granular Class / Cabin / Bus / Time / Budget Filters */}
                <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-[11px] bg-slate-50/70 p-2.5 rounded-md border border-gray-200">
                  <select
                    aria-label="Filter by train class"
                    value={trainClassFilter}
                    onChange={(e) => setTrainClassFilter(e.target.value)}
                    className="rounded border border-gray-300 bg-white px-2 py-1 text-gray-800 font-medium"
                  >
                    <option value="all">Train Class: All</option>
                    <option value="SL">SL - Sleeper</option>
                    <option value="3E">3E - AC 3 Economy</option>
                    <option value="3A">3A - AC 3 Tier</option>
                    <option value="2A">2A - AC 2 Tier</option>
                    <option value="1A">1A - AC First</option>
                    <option value="CC">CC - AC Chair Car</option>
                    <option value="EC">EC - Executive Chair</option>
                    <option value="2S">2S - Second Sitting</option>
                  </select>

                  <select
                    aria-label="Filter by flight cabin"
                    value={flightCabinFilter}
                    onChange={(e) => setFlightCabinFilter(e.target.value)}
                    className="rounded border border-gray-300 bg-white px-2 py-1 text-gray-800 font-medium"
                  >
                    <option value="all">Flight Cabin: All</option>
                    <option value="Economy">Economy</option>
                    <option value="Premium Economy">Premium Economy</option>
                    <option value="Business">Business</option>
                    <option value="First Class">First Class</option>
                  </select>

                  <select
                    aria-label="Filter by bus type"
                    value={busTypeFilter}
                    onChange={(e) => setBusTypeFilter(e.target.value)}
                    className="rounded border border-gray-300 bg-white px-2 py-1 text-gray-800 font-medium"
                  >
                    <option value="all">Bus Type: All</option>
                    <option value="STU">STU / RTC Scheduled</option>
                    <option value="Ordinary">Ordinary</option>
                    <option value="Non-AC Seater">Non-AC Seater</option>
                    <option value="AC Seater">AC Seater</option>
                    <option value="AC Sleeper">AC Sleeper</option>
                    <option value="Volvo">Volvo / Multi-Axle</option>
                  </select>

                  <select
                    aria-label="Filter by departure time"
                    value={departureWindowFilter}
                    onChange={(e) => setDepartureWindowFilter(e.target.value)}
                    className="rounded border border-gray-300 bg-white px-2 py-1 text-gray-800 font-medium"
                  >
                    <option value="all">Departure: Any time</option>
                    <option value="morning">Morning (05:00-11:59)</option>
                    <option value="afternoon">Afternoon (12:00-16:59)</option>
                    <option value="evening">Evening (17:00-21:59)</option>
                    <option value="night">Night (22:00-04:59)</option>
                  </select>

                  <select
                    aria-label="Filter by max budget"
                    value={maxBudgetFilter}
                    onChange={(e) => setMaxBudgetFilter(e.target.value)}
                    className="rounded border border-gray-300 bg-white px-2 py-1 text-gray-800 font-medium"
                  >
                    <option value="">Budget: Any</option>
                    <option value="1500">Under ₹1,500</option>
                    <option value="3000">Under ₹3,000</option>
                    <option value="6000">Under ₹6,000</option>
                    <option value="10000">Under ₹10,000</option>
                  </select>
                </div>

                {/* Multimodal Cards */}
                {recoveryLoading ? (
                  <p className="mt-4 text-xs font-medium text-gray-700">Scanning real trains, flights, and regional buses across corridor hubs...</p>
                ) : displayedMultimodalRoutes.length === 0 ? (
                  <div className="mt-4 rounded-md border border-gray-200 bg-gray-50 p-5 text-center text-xs text-gray-600">
                    No journeys match the current filter selection. Try resetting filters or switching to All Combinations.
                  </div>
                ) : (
                  <div data-testid="multimodal-cards-grid" className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                    {displayedMultimodalRoutes.slice(0, visibleComboCount).map((route) => (
                      <MultimodalTimelineCard
                        key={route.id}
                        route={route}
                        passengers={plan?.passengers || 1}
                        onSave={onSaveResult}
                      />
                    ))}
                    {displayedMultimodalRoutes.length > visibleComboCount && (
                      <div className="pt-2 flex justify-center md:col-span-2">
                        <button
                          type="button"
                          data-testid="show-more-combos-btn"
                          onClick={() => setVisibleComboCount((c) => c + 12)}
                          className="rounded-md border border-gray-300 bg-white hover:bg-gray-50 px-4 py-2 text-xs font-semibold text-gray-800 shadow-xs transition cursor-pointer"
                        >
                          Show more combinations ({displayedMultimodalRoutes.length - visibleComboCount} remaining)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Nearest Airport Option Section (BUG-002: incomplete gateway airport routes never mixed into door-to-door combinations) */}
            {activeFilter !== 'map' && activeFilter !== 'simulator' && nearestAirportRoutes.length > 0 && (
              <section
                data-testid="nearest-airport-options-section"
                className="rounded-lg border border-amber-300 bg-amber-50/70 p-5 sm:p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-amber-200">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-300 text-[11px] font-bold mb-1">
                      Nearest airport option · Onward travel not included
                    </span>
                    <h3 className="text-base font-bold text-gray-900">
                      Regional Airport Gateway Options ({nearestAirportRoutes.length})
                    </h3>
                    <p className="text-xs text-amber-950 mt-0.5">
                      These routes terminate or originate at a nearby regional airport and require a separate taxi, bus, or rail transfer to reach your exact endpoint.
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {nearestAirportRoutes.map((route) => (
                    <div key={route.id} className="space-y-2">
                      {route.endpointGap && (
                        <div className="rounded-md border border-amber-300 bg-white px-3 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>Nearest airport: {route.endpointGap.airportName} ({route.endpointGap.airportIata})</strong>
                            {route.endpointGap.displayDistanceKm ? ` · ~${route.endpointGap.displayDistanceKm} km ${route.endpointGap.roadDistanceKm ? 'by road' : 'straight-line'} from ${route.endpointGap.targetPlace}` : ''}
                            {' · '}
                            <span className="font-bold text-rose-800">{route.endpointGap.notice || 'Onward travel not included'}</span>
                          </span>
                          {route.endpointGap.source && (
                            <span className="text-[10.5px] text-gray-600">{route.endpointGap.source}</span>
                          )}
                        </div>
                      )}
                      <MultimodalTimelineCard
                        route={route}
                        passengers={plan?.passengers || 1}
                        onSave={onSaveResult}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Station Hopper Quota Hacks */}
            {activeFilter !== 'map' && activeFilter !== 'simulator' && stationHopperHacks.length > 0 && (
              <StationHopperCard
                hacks={stationHopperHacks}
                from={plan?.from}
                to={plan?.to}
              />
            )}

            {/* Statutory Split Booking Disclosure */}
            <div
              data-testid="statutory-split-disclosure"
              className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-xs text-gray-600 leading-relaxed shadow-xs"
            >
              <b className="text-gray-900">Independent Booking Notice:</b> Treat each selected leg as a separate booking. A delay on one leg may cause you to miss the next leg. Refund, rebooking, and compensation rights depend on the provider, ticket terms, and applicable law; TravelMate does not guarantee those remedies. Maintain a safe transfer buffer and confirm each provider&apos;s terms.
            </div>
        </div>
      </section>

      <PnrPredictorModal open={showPnrModal} onClose={() => setShowPnrModal(false)} />
    </div>
  )
}
