import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Sparkles, Clock, Ticket, WifiOff } from 'lucide-react'
import NormalPlanner from '../planner/NormalPlanner'
import EmergencyTatkalPlanner from '../planner/EmergencyTatkalPlanner'
import LowNetworkPlanner from '../planner/LowNetworkPlanner'
import { attachPnrStatus, consumeLoadedPlan, saveOfflinePack, savePlan } from '../utils/storage'
import { calculateTravelScore } from '../utils/scoring'
import MasterTrustPanel from '../components/MasterTrustPanel'
import LiveResultsPanel from '../components/LiveResultsPanel'
import PnrPredictorModal from '../components/PnrPredictorModal'
import { getPNRStatus, searchLiveTransport } from '../services/LiveTransportApi'
import { localDateIso } from '../utils/date'
import { getCabinOptions, getProviderDeepLink } from '../data/transportData'
import { usePageMetadata } from '../hooks/usePageMetadata'
import MobileBottomNav from '../components/mobile/MobileBottomNav'

const basePlan = {
  from: '',
  to: '',
  transportMode: 'Train',
  routeCombo: 'Train only',
  airline: 'All',
  date: localDateIso(),
  ticketType: 'Normal',
  quota: 'Normal',
  classType: 'Sleeper (SL)',
  passengers: 1,
  budget: 1500,
  urgency: 'Normal',
  readinessScore: 0
}

function getInitialPlan(search) {
  try {
    const params = new URLSearchParams(search)
    const from = params.get('from') || ''
    const to = params.get('to') || ''
    const date = params.get('date') || ''
    const requestedMode = params.get('transportMode')
    const urgency = params.get('urgency')
    const isTonight = urgency === 'Tonight' || params.get('urgent') === '12h'
    const passengers = Number(params.get('passengers')) || 1

    if (from || to || date || ['Train', 'Bus', 'Flight', 'Multimodal'].includes(requestedMode) || isTonight) {
      return {
        ...basePlan,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(date ? { date } : isTonight ? { date: localDateIso() } : {}),
        ...(isTonight ? { urgency: 'Tonight' } : urgency ? { urgency } : {}),
        ...(['Train', 'Bus', 'Flight', 'Multimodal'].includes(requestedMode) ? {
          transportMode: requestedMode,
          routeCombo: requestedMode === 'Multimodal' ? 'All Multi-Modal Combinations' : `${requestedMode} only`,
          classType: getCabinOptions(requestedMode === 'Multimodal' ? 'Train' : requestedMode)[0]
        } : {}),
        passengers
      }
    }
  } catch {}
  return basePlan
}

function selectedServicePatch(service, transport, fallbackSource = 'Saved provider result') {
  const name = service?.serviceName || service?.service || service?.trainName || service?.name || service?.operator || `${transport} option`
  const code = service?.code || service?.trainNo || service?.trainNumber || service?.flightNumber || service?.serviceNumber || ''
  return {
    selectedService: service,
    selectedServiceCode: code,
    selectedServiceName: name,
    selectedProvider: service?.provider || '',
    liveVerification: service?.verification || '',
    sourceBadge: service?.sourceBadge || fallbackSource
  }
}

export default function Planner({ status, toast, language = 'en' }) {
  usePageMetadata({
    title: 'Route Finder & Tatkal Desk | TravelMate',
    description: 'Multimodal split route discovery across trains, buses, and flights with verified connection buffers and Tatkal countdown assistance.'
  })

  const location = useLocation()
  const lastSearchedParamsRef = useRef('')
  const [manualMode, setManualMode] = useState(() => {
    try {
      const p = new URLSearchParams(location.search)
      if (p.get('mode') === 'tatkal' || p.get('mode') === 'emergency' || p.get('urgency') === 'Emergency') {
        return 'emergency'
      }
      if (p.get('mode') === 'low-network') {
        return 'low-network'
      }
    } catch {}
    return 'normal'
  })
  const [plan, setPlan] = useState(() => getInitialPlan(location.search))
  const [resultsOpen, setResultsOpen] = useState(false)
  const [liveResults, setLiveResults] = useState([])
  const [liveStatus, setLiveStatus] = useState({ loading: false, mode: 'idle', message: '' })
  const [pendingVoiceAction, setPendingVoiceAction] = useState(null)
  const [isDemoMode, setIsDemoMode] = useState(false)
  const [showPnrModal, setShowPnrModal] = useState(false)

  const applyVoiceDetail = (detail = {}) => {
    if (detail.mode) setManualMode(detail.mode === 'emergency' ? 'tatkal' : detail.mode)
    if (detail.plan && Object.keys(detail.plan).length) {
      setPlan((old) => ({ ...old, ...detail.plan }))
    }
    setPendingVoiceAction({
      action: detail.action || 'fill-planner',
      plan: detail.plan || {},
      mode: detail.mode || null,
      filter: detail.filter || null,
      targetTier: detail.targetTier || null,
      token: Date.now()
    })
  }

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const from = params.get('from') || ''
    const to = params.get('to') || ''
    const date = params.get('date') || ''
    const requestedMode = params.get('transportMode')
    const demoParam = params.get('demo') === 'true'
    const modeParam = params.get('mode')
    const urgency = params.get('urgency')
    const passengers = Number(params.get('passengers')) || 1

    if (demoParam) setIsDemoMode(true)
    if (modeParam === 'tatkal' || modeParam === 'emergency' || urgency === 'Emergency') {
      setManualMode('emergency')
    } else if (modeParam === 'pnr') {
      setShowPnrModal(true)
    } else if (modeParam === 'low-network') {
      setManualMode('low-network')
    } else {
      setManualMode('normal')
    }

    const isTonight = urgency === 'Tonight' || params.get('urgent') === '12h'
    const resolvedTransport = ['Train', 'Bus', 'Flight', 'Multimodal'].includes(requestedMode) ? requestedMode : 'Train'

    let updatedFields = null
    if (from || to || date || ['Train', 'Bus', 'Flight', 'Multimodal'].includes(requestedMode) || isTonight) {
      updatedFields = {
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(date ? { date } : isTonight ? { date: localDateIso() } : {}),
        ...(isTonight ? { urgency: 'Tonight' } : urgency ? { urgency } : {}),
        ...(['Train', 'Bus', 'Flight', 'Multimodal'].includes(requestedMode) ? {
          transportMode: resolvedTransport,
          routeCombo: resolvedTransport === 'Multimodal' ? 'Train + Bus' : `${resolvedTransport} only`,
          classType: getCabinOptions(resolvedTransport === 'Multimodal' ? 'Train' : resolvedTransport)[0]
        } : {}),
        ...(passengers ? { passengers } : {})
      }
      setPlan((old) => ({ ...old, ...updatedFields }))
    }

    // Auto-trigger search if both from and to are present in URL params (C-08)
    if (from.trim() && to.trim()) {
      const searchKey = `${from.trim()}|${to.trim()}|${date || (isTonight ? localDateIso() : basePlan.date)}|${resolvedTransport}|${urgency || 'Normal'}`
      if (lastSearchedParamsRef.current !== searchKey) {
        lastSearchedParamsRef.current = searchKey
        const searchPlan = {
          ...basePlan,
          ...(updatedFields || {}),
          from: from.trim(),
          to: to.trim(),
          date: date || (isTonight ? localDateIso() : basePlan.date),
          transportMode: resolvedTransport,
          urgency: isTonight ? 'Tonight' : (urgency || 'Normal'),
          passengers
        }
        setResultsOpen(true)
        runLiveSearch(searchPlan, { announce: true })
      }
    }
  }, [location.search])

  useEffect(() => {
    const loaded = consumeLoadedPlan()
    if (loaded) {
      setPlan((old) => ({ ...old, ...loaded }))
      if (loaded.mode) setManualMode(loaded.mode)
      toast('Loaded saved plan into planner.')
    }

    try {
      const pending = JSON.parse(localStorage.getItem('travelmate-pending-voice-command'))
      if (pending) {
        localStorage.removeItem('travelmate-pending-voice-command')
        applyVoiceDetail(pending)
      }
    } catch {
      localStorage.removeItem('travelmate-pending-voice-command')
    }
  }, [toast])

  useEffect(() => {
    function handleVoiceUpdate(event) {
      applyVoiceDetail(event.detail || {})
    }

    window.addEventListener('travelmate:voice-planner', handleVoiceUpdate)
    return () => window.removeEventListener('travelmate:voice-planner', handleVoiceUpdate)
  }, [toast])



  useEffect(() => {
    if (!pendingVoiceAction) return undefined
    const request = pendingVoiceAction
    setPendingVoiceAction(null)

    const timer = window.setTimeout(async () => {
      const nextPlan = { ...enrichedPlan, ...request.plan }
      const action = request.action

      if (action === 'open-demo-booking') {
        openBooking(nextPlan)
        return
      }
      if (action === 'check-live') {
        setResultsOpen(true)
        await runLiveSearch(nextPlan)
        return
      }
      if (action === 'check-tatkal-live') {
        await runLiveSearch({
          ...nextPlan,
          transportMode: 'Train',
          routeCombo: 'Train only',
          ticketType: 'Tatkal / Emergency',
          quota: 'Tatkal / Emergency',
          urgency: 'Emergency'
        })
        return
      }
      if (action === 'apply-filter') {
        setResultsOpen(true)
        if (request.filter) {
          window.dispatchEvent(new CustomEvent('travelmate:voice-filter', { detail: { filter: request.filter } }))
        }
        return
      }
      if (action === 'show-backup') {
        setResultsOpen(true)
        return
      }
      if (action === 'read-tier') {
        setResultsOpen(true)
        window.dispatchEvent(new CustomEvent('travelmate:voice-read-tier', { detail: { targetTier: request.targetTier } }))
        return
      }
    }, 60)

    return () => window.clearTimeout(timer)
  }, [pendingVoiceAction])

  useEffect(() => {
    const routePrefix = `${plan.from?.trim() || ''}|${plan.to?.trim() || ''}|${plan.date || ''}|${plan.transportMode || 'Train'}|`
    const currentKey = `${routePrefix}${plan.urgency || 'Normal'}`
    if (lastSearchedParamsRef.current && currentKey === lastSearchedParamsRef.current) {
      return
    }
    if (lastSearchedParamsRef.current && lastSearchedParamsRef.current.startsWith(routePrefix) && (plan.urgency === 'Emergency' || plan.urgency === 'Normal')) {
      lastSearchedParamsRef.current = currentKey
      return
    }
    setLiveResults([])
    setLiveStatus({ loading: false, mode: 'idle', message: '' })
    setResultsOpen(false)
  }, [plan.transportMode, plan.from, plan.to, plan.date, plan.airline, plan.urgency])

  useEffect(() => {
    try {
      localStorage.setItem('travelmate-current-plan', JSON.stringify({
        from: plan.from || '',
        to: plan.to || '',
        transportMode: plan.transportMode || 'Train',
        date: plan.date || '',
        updatedAt: new Date().toISOString()
      }))
    } catch {}
  }, [plan.from, plan.to, plan.transportMode, plan.date])

  const [onlineOverride, setOnlineOverride] = useState(false)
  const forcedOffline = status.online === false
  const forcedLowSignal = status.recommendedMode === 'low-network' && !onlineOverride && status.online !== false
  const mode = (forcedOffline || forcedLowSignal) ? 'low-network' : manualMode
  const enrichedPlan = useMemo(() => ({
    ...plan,
    mode,
    readinessScore: plan.readinessScore || 0,
    travelScore: calculateTravelScore({ ...plan, mode })
  }), [plan, mode])

  function update(fields) {
    setPlan((old) => ({ ...old, ...fields }))
  }

  function routeReady(nextPlan = enrichedPlan) {
    return Boolean(String(nextPlan.from || '').trim() && String(nextPlan.to || '').trim())
  }

  function openBooking(nextPlan = enrichedPlan) {
    if (!routeReady(nextPlan)) {
      toast('Enter From and To before opening ticket booking.')
      return
    }
    const transport = nextPlan.transportMode || 'Train'
    const link = getProviderDeepLink({
      transport,
      from: nextPlan.from,
      to: nextPlan.to,
      date: nextPlan.date,
      serviceCode: nextPlan.selectedService?.code,
      serviceName: nextPlan.selectedService?.serviceName || nextPlan.selectedServiceName
    })
    if (typeof window !== 'undefined') {
      window.open(link, '_blank', 'noopener,noreferrer')
    }
    toast(`Opening official booking portal (${transport}). Direct booking on operator site.`)
  }

  function openBackupBooking(combo, leg = null) {
    if (!routeReady()) {
      toast('Enter From and To before booking a backup leg.')
      return
    }
    const transportFromLeg = leg?.mode || enrichedPlan.transportMode
    const link = getProviderDeepLink({
      transport: transportFromLeg,
      from: leg?.from || enrichedPlan.from,
      to: leg?.to || enrichedPlan.to,
      date: enrichedPlan.date,
      serviceCode: leg?.code,
      serviceName: leg?.service
    })
    if (typeof window !== 'undefined') {
      window.open(link, '_blank', 'noopener,noreferrer')
    }
    toast(`Opening official portal for backup leg (${transportFromLeg}).`)
  }

  function openServiceBooking(service, groupKey) {
    if (!routeReady()) {
      toast('Enter From and To before booking a ticket.')
      return
    }
    const transportFromGroup = groupKey === 'flights' ? 'Flight' : groupKey === 'buses' ? 'Bus' : 'Train'
    const selected = selectedServicePatch(service, transportFromGroup, 'Planning result')
    setPlan((current) => ({ ...current, ...selected, transportMode: transportFromGroup, routeCombo: `${transportFromGroup} only` }))
    const link = getProviderDeepLink({
      transport: transportFromGroup,
      from: enrichedPlan.from,
      to: enrichedPlan.to,
      date: enrichedPlan.date,
      serviceCode: selected.selectedServiceCode,
      serviceName: selected.selectedServiceName
    })
    setResultsOpen(false)
    if (typeof window !== 'undefined') {
      window.open(link, '_blank', 'noopener,noreferrer')
    }
    toast(`Opening official portal for ${selected.selectedServiceName || transportFromGroup}.`)
  }

  async function runLiveSearch(nextPlan, { announce = true } = {}) {
    const rawTransport = nextPlan.transportMode || 'Train'
    const isMultiModal = rawTransport === 'Multimodal'
    const transport = isMultiModal ? 'Train' : rawTransport
    const from = nextPlan.from || ''
    const to = nextPlan.to || ''

    if (!from.trim() || !to.trim()) {
      const missingRoute = { ok: false, mode: 'invalid', results: [], message: 'Enter From and To first.' }
      if (announce) toast(missingRoute.message)
      return missingRoute
    }

    setLiveStatus({
      loading: true,
      mode: 'checking',
      message: isMultiModal ? 'Searching Trains, Flights, and Multi-Modal combinations...' : `Checking ${transport} provider endpoint...`,
      error: ''
    })
    try {
      let data
      let results = []
      if (isMultiModal) {
        const [trainRes, flightRes, busRes] = await Promise.allSettled([
          searchLiveTransport({
            transport: 'Train',
            from,
            to,
            date: nextPlan.date,
            passengers: nextPlan.passengers || 1,
            classType: nextPlan.classType || '3A',
            quota: ['GN', 'SS', 'LD', 'TQ', 'PT'].includes(String(nextPlan.quota || '').toUpperCase())
              ? String(nextPlan.quota).toUpperCase()
              : (String(nextPlan.quota || '').toLowerCase().includes('tatkal') ? 'TQ' : 'GN')
          }),
          searchLiveTransport({
            transport: 'Flight',
            from,
            to,
            date: nextPlan.date,
            passengers: nextPlan.passengers || 1,
            airline: nextPlan.airline || 'All'
          }),
          searchLiveTransport({
            transport: 'Bus',
            from,
            to,
            date: nextPlan.date,
            passengers: nextPlan.passengers || 1
          })
        ])
        const trRows = trainRes.status === 'fulfilled' && Array.isArray(trainRes.value?.results)
          ? trainRes.value.results.map((r) => ({ ...r, mode: 'Train' }))
          : []
        const flRows = flightRes.status === 'fulfilled' && Array.isArray(flightRes.value?.results)
          ? flightRes.value.results.map((r) => ({ ...r, mode: 'Flight' }))
          : []
        const busRows = busRes.status === 'fulfilled' && Array.isArray(busRes.value?.results)
          ? busRes.value.results.map((r) => ({ ...r, mode: 'Bus' }))
          : []
        results = [...trRows, ...flRows, ...busRows]
        const primaryData = (trainRes.status === 'fulfilled' ? trainRes.value : null) || { ok: results.length > 0 }
        data = {
          ...primaryData,
          ok: results.length > 0 || Boolean(primaryData?.ok),
          results,
          sourceBadge: results.length > 0 ? 'MULTI-MODAL DISCOVERY' : (primaryData?.sourceBadge || 'FALLBACK'),
          message: `Found ${trRows.length} trains, ${flRows.length} flights, ${busRows.length} buses (plus hub combinations below).`
        }
      } else {
        data = await searchLiveTransport({
          transport,
          from,
          to,
          date: nextPlan.date,
          passengers: nextPlan.passengers || 1,
          classType: nextPlan.classType || '3A',
          quota: ['GN', 'SS', 'LD', 'TQ', 'PT'].includes(String(nextPlan.quota || '').toUpperCase())
            ? String(nextPlan.quota).toUpperCase()
            : (String(nextPlan.quota || '').toLowerCase().includes('tatkal') ? 'TQ' : 'GN'),
          airline: nextPlan.airline || 'All'
        })
        results = Array.isArray(data.results) ? data.results : []
      }
      const normalized = { ...data, results }
      setLiveResults(results)
      setLiveStatus({
        loading: false,
        outcome: data.outcome || (data.ok === false ? 'PROVIDER_ERROR' : (results.length > 0 ? 'RESULTS' : 'EMPTY_VALID')),
        mode: data.mode || (data.ok ? 'ready' : 'fallback'),
        message: data.message || `${transport} provider checked.`,
        error: data.ok === false ? (data.message || `${transport} provider request failed.`) : '',
        requestId: data.requestId || null,
        errorClass: data.errorClass || null,
        liveProviderFailed: Boolean(data.liveProviderFailed),
        liveProviderError: data.liveProviderError || null,
        arpWindowExceeded: Boolean(data.arpWindowExceeded || data.outsideArpWindow),
        arpNotice: data.arpNotice || null,
        alternateDates: data.alternateDates || [],
        sourceBadge: data.sourceBadge,
        provider: data.provider,
        lastUpdated: data.lastUpdated,
        stale: Boolean(data.stale),
        degraded: Boolean(data.degraded),
        fromCache: Boolean(data.fromCache),
        outsideArpWindow: Boolean(data.arpWindowExceeded || data.outsideArpWindow),
        disagreements: data.disagreements || []
      })
      if (announce) {
        toast(results.length ? `${results.length} ${transport.toLowerCase()} provider result(s) loaded.` : data.message || `No ${transport.toLowerCase()} provider rows returned.`)
      }
      return normalized
    } catch (err) {
      const payload = err?.payload || {}
      setLiveResults([])
      setLiveStatus({
        loading: false,
        mode: payload.mode || 'provider-error',
        message: payload.message || err.message || `${transport} provider unavailable.`,
        error: payload.message || err.message || `${transport} provider request failed.`,
        sourceBadge: payload.sourceBadge || 'UNAVAILABLE',
        lastUpdated: new Date().toISOString()
      })
      if (announce) toast(payload.message || err.message)
      return { ok: false, mode: payload.mode || 'provider-error', results: [] }
    }
  }

  async function handleLiveSearch() {
    const currentKey = `${enrichedPlan.from?.trim() || ''}|${enrichedPlan.to?.trim() || ''}|${enrichedPlan.date || ''}|${enrichedPlan.transportMode || 'Train'}|${enrichedPlan.urgency || 'Normal'}`
    lastSearchedParamsRef.current = currentKey
    setResultsOpen(true)
    return runLiveSearch(enrichedPlan)
  }

  async function handleTatkalLiveSearch() {
    const tatkalPlan = {
      ...enrichedPlan,
      transportMode: 'Train',
      routeCombo: 'Train only',
      ticketType: 'Tatkal / Emergency',
      quota: 'Tatkal / Emergency',
      urgency: 'Emergency'
    }
    const currentKey = `${tatkalPlan.from?.trim() || ''}|${tatkalPlan.to?.trim() || ''}|${tatkalPlan.date || ''}|Train|Emergency`
    lastSearchedParamsRef.current = currentKey
    setResultsOpen(true)
    return runLiveSearch(tatkalPlan)
  }

  async function handleAssistantPlanApplied(nextPlan) {
    return runLiveSearch({ ...enrichedPlan, ...nextPlan }, { announce: false })
  }

  function openLiveResultBooking(item) {
    const transport = enrichedPlan.transportMode || 'Train'
    const selected = selectedServicePatch(
      item,
      transport,
      liveStatus.mode === 'live' ? 'Live API result' : 'Provider status'
    )
    const link = getProviderDeepLink({
      transport,
      from: item.from || enrichedPlan.from,
      to: item.to || enrichedPlan.to,
      date: enrichedPlan.date,
      serviceCode: selected.selectedServiceCode,
      serviceName: selected.selectedServiceName
    })
    if (typeof window !== 'undefined') {
      window.open(link, '_blank', 'noopener,noreferrer')
    }
    toast(`Opening official portal for ${selected.selectedServiceName || transport}.`)
  }

  function saveLiveResult(item) {
    const transport = enrichedPlan.transportMode || 'Train'
    const selected = selectedServicePatch(
      item,
      transport,
      liveStatus.mode === 'live' ? 'Live API result' : 'Provider status'
    )
    const saved = savePlan({ ...enrichedPlan, ...selected })
    setPlan((current) => ({ ...current, ...selected, id: saved.id }))
    toast(`${saved.selectedService?.serviceName || `${transport} option`} saved with this plan and available in offline mode.`)
  }

  async function handleBookingSaved(completedPlan) {
    if (!completedPlan?.selectedService) {
      toast('Select a specific train, flight or bus before saving a booking.')
      return
    }

    let saved = savePlan(completedPlan)

    if (saved.pnrNumber && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const data = await getPNRStatus({ pnr: saved.pnrNumber })
      if (data.result) saved = attachPnrStatus(saved, data.result) || saved
    }

    saveOfflinePack()
    setPlan((current) => ({
      ...current,
      id: saved.id,
      selectedService: saved.selectedService,
      selectedServiceName: saved.selectedServiceName,
      selectedServiceCode: saved.selectedServiceCode,
      pnrNumber: saved.pnrNumber,
      pnrStatus: saved.pnrStatus,
      bookingReference: saved.bookingReference,
      bookingStatus: saved.bookingStatus
    }))

    toast(saved.pnrNumber
      ? 'Booking PNR and latest status were saved automatically for Saved Plans and offline mode.'
      : 'The selected service was saved. This demo does not issue a real PNR; an authorized booking response will attach it automatically.')
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-8 sm:py-8">
      {/* 4-Step Progress Indicator Header */}
      <div className="mb-6 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-3.5 shadow-xs">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-light-primary">
            <span className="w-5 h-5 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center text-[11px]">1</span>
            <span>Search Route</span>
          </div>
          <div className="flex items-center gap-2 font-medium text-light-on-surface-variant">
            <span className="w-5 h-5 rounded-full bg-light-surface-container text-light-on-surface-variant flex items-center justify-center text-[11px]">2</span>
            <span>Select Option</span>
          </div>
          <div className="flex items-center gap-2 font-medium text-light-on-surface-variant">
            <span className="w-5 h-5 rounded-full bg-light-surface-container text-light-on-surface-variant flex items-center justify-center text-[11px]">3</span>
            <span>Passenger Details</span>
          </div>
          <div className="flex items-center gap-2 font-medium text-light-on-surface-variant">
            <span className="w-5 h-5 rounded-full bg-light-surface-container text-light-on-surface-variant flex items-center justify-center text-[11px]">4</span>
            <span>Verified Pass</span>
          </div>
        </div>
      </div>

      <section className="flex flex-col items-stretch justify-between gap-5 lg:flex-row lg:items-end pb-5 border-b border-light-outline-variant">
        <div>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant">
            Network: {(forcedOffline || forcedLowSignal) ? 'automatic low-network' : 'online'}
          </span>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-light-on-surface sm:text-3xl">
            {manualMode === 'tatkal' || manualMode === 'emergency' ? 'Tatkal Desk' : 'Journey Planner'}
          </h1>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm text-light-on-surface-variant">
            {manualMode === 'tatkal' || manualMode === 'emergency'
              ? 'Dual-window countdown, verified Tatkal Quota availability, and local passenger preparation.'
              : 'Plan train, flight and bus journeys with verified provider schedules and smart split-routing alternatives.'}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            data-testid="planner-pnr-status-btn"
            onClick={() => setShowPnrModal(true)}
            className="flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container-low text-xs sm:text-sm font-semibold transition w-full sm:w-auto cursor-pointer"
          >
            <Ticket size={16} className="text-light-primary" />
            <span>Check PNR Status</span>
          </button>

          <div className="planner-mode-tabs bg-light-surface-container-low border border-light-outline-variant shadow-xs grid grid-cols-2 gap-1 rounded-sm p-1 w-full sm:w-auto">
            {[
              ['normal', 'Route Finder'],
              ['tatkal', 'Tatkal Desk']
            ].map(([value, label]) => {
              const active = manualMode === value || (value === 'tatkal' && manualMode === 'emergency')
              const isTatkalTab = value === 'tatkal'
              return (
                <button
                  key={value}
                  type="button"
                  data-testid={`planner-tab-${value}`}
                  className={`min-h-[38px] rounded-sm px-3 py-1.5 text-xs font-semibold sm:px-4 sm:text-sm transition cursor-pointer ${
                    active
                      ? isTatkalTab
                        ? 'bg-warning text-white'
                        : 'bg-light-primary text-light-on-primary'
                      : isTatkalTab
                        ? 'border border-warning/30 bg-warning-container text-on-warning-container hover:bg-amber-200/70'
                        : 'text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                  onClick={() => {
                    if (forcedLowSignal && !forcedOffline) setOnlineOverride(true)
                    if (!forcedOffline) setManualMode(value)
                  }}
                  disabled={forcedOffline}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Urgent Departure Mode Active Banner (Master Spec Section 8) */}
      {plan.urgency === 'Tonight' && manualMode !== 'tatkal' && (
        <div
          data-testid="urgent-tonight-banner"
          className="mt-5 rounded-lg border border-amber-300 bg-amber-50/90 p-4 text-amber-950 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-amber-500/20 text-amber-800 flex items-center justify-center shrink-0">
              <Clock size={18} />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-amber-950 flex items-center gap-2">
                <span>Urgent Departure Preset Active (12h)</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-amber-200 text-amber-900">
                  DEPART TONIGHT
                </span>
              </div>
              <p className="text-xs text-amber-800 mt-0.5">
                Prioritizing multimodal recovery routes departing within the next 12 hours from current time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPlan((p) => ({ ...p, urgency: 'Normal' }))}
            className="text-xs font-semibold px-3 py-1.5 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 transition shrink-0 cursor-pointer"
          >
            Reset to All Departures
          </button>
        </div>
      )}

      {isDemoMode && (
        <div
          data-testid="demo-mode-banner"
          className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-amber-500/20 text-amber-800 flex items-center justify-center shrink-0">
              <Sparkles size={18} />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-amber-950 flex items-center gap-2">
                <span>Demo scenario: illustrative availability</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-amber-200 text-amber-900">
                  DEMO MODE
                </span>
              </div>
              <p className="text-xs text-amber-800 mt-0.5">
                Timetable schedules and junction transfers are real computed facts from the canonical graph. Seat availability statuses are illustrative for demonstration purposes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsDemoMode(false)}
            className="text-xs font-semibold px-3 py-1.5 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 transition shrink-0 cursor-pointer"
          >
            Exit Demo Mode
          </button>
        </div>
      )}

      {(forcedOffline || forcedLowSignal) && (
        <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50/90 p-4 text-amber-950 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-amber-500/20 text-amber-800 flex items-center justify-center shrink-0">
              <WifiOff size={18} />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-amber-950 flex items-center gap-2">
                <span>Automatic Offline Shift Enabled</span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-amber-200 text-amber-900">
                  LOW-NETWORK ACTIVE
                </span>
              </div>
              <p className="text-xs text-amber-800 mt-0.5">
                The connection is unavailable or weak for live results. TravelMate switched to local transit datasets and offline storage.
              </p>
            </div>
          </div>
          {!forcedOffline && (
            <button
              type="button"
              data-testid="stay-live-online-btn"
              onClick={() => setOnlineOverride(true)}
              className="text-xs font-bold px-3 py-1.5 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 transition shrink-0 cursor-pointer"
            >
              Stay in Live Online Mode
            </button>
          )}
        </div>
      )}

      <section className="mt-6">
        {mode === 'tatkal' || mode === 'emergency' ? (
          <EmergencyTatkalPlanner
            plan={enrichedPlan}
            update={update}
            onBook={() => openBooking()}
            onBookService={openServiceBooking}
            onBookBackup={undefined}
            onFindLiveTrains={handleTatkalLiveSearch}
            onOpenLiveResults={() => setResultsOpen(true)}
            liveResults={liveResults}
            liveStatus={liveStatus}
            toast={toast}
          />
        ) : mode === 'low-network' ? (
          <LowNetworkPlanner plan={enrichedPlan} update={update} onBook={() => openBooking()} onBookService={openServiceBooking} toast={toast} status={status} />
        ) : (
          <NormalPlanner plan={enrichedPlan} update={update} onBook={() => openBooking()} onFindTicket={handleLiveSearch} onOpenLiveResults={() => setResultsOpen(true)} onBookBackup={openBackupBooking} liveStatus={liveStatus} resultsOpen={resultsOpen} toast={toast} />
        )}
      </section>

      <LiveResultsPanel
        open={resultsOpen}
        onClose={() => setResultsOpen(false)}
        plan={enrichedPlan}
        results={liveResults}
        status={liveStatus}
        onRetry={handleLiveSearch}
        onBookResult={openLiveResultBooking}
        onSaveResult={saveLiveResult}
        onBookBackup={openBackupBooking}
        allowBackup={manualMode !== 'tatkal' && manualMode !== 'emergency'}
      />

      <div className="mt-12">
        <MasterTrustPanel compact />
      </div>

      <PnrPredictorModal
        open={showPnrModal}
        onClose={() => setShowPnrModal(false)}
      />

      {/* Persistent Mobile Bottom Navigation */}
      <MobileBottomNav />
    </div>
  )
}
