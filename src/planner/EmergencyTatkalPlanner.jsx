import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  Clock,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Ticket,
  TrainFront,
  Wifi,
  Copy,
  CheckSquare,
  Square,
  UserCheck,
  Zap,
  ShieldCheck,
  Plus,
  Trash2,
  Check,
  Info,
  Shield
} from 'lucide-react'
import { tatkalRules } from '../data/journeyData'
import { localDateIso, getISTClockParts } from '../utils/date'
import { getCabinOptions, getRouteInputLabels, servicesForMode, transportPlaces } from '../data/transportData'
import TatkalEmergencyTimer from '../components/TatkalEmergencyTimer'
import SeatAvailabilityChecker from './SeatAvailabilityChecker'
import SourceBadge from '../components/SourceBadge'
import StationAutocomplete from '../components/StationAutocomplete'
import GlossaryTooltip from '../components/GlossaryTooltip'

function Field({ label, children }) {
  return (
    <label className="block text-sm font-bold text-slate-800">
      <span className="mb-1.5 block text-xs font-bold text-slate-600 uppercase tracking-wider">{label}</span>
      {children}
    </label>
  )
}

const cityOptions = transportPlaces.map((item) => item.city)

function trainClassOptions() {
  return getCabinOptions('Train').filter((item) => !item.toLowerCase().includes('general'))
}

function isTatkalWindowOpen(classType = '') {
  const ist = getISTClockParts()
  const currentMinutes = ist.totalMinutes
  const isAc = /(ac|cc|ec|1a|2a|3a|3e)/i.test(classType)
  const start = isAc ? 10 * 60 : 11 * 60
  const end = start + 60
  return {
    isAc,
    open: currentMinutes >= start && currentMinutes <= end,
    startText: isAc ? '10:00 AM for AC Tatkal' : '11:00 AM for Non-AC Tatkal',
    alarm5: isAc ? '9:55 AM' : '10:55 AM',
    alarm10: isAc ? '9:50 AM' : '10:50 AM'
  }
}

function trainKey(item = {}, index = 0) {
  return String(item.id || item.code || `${item.service || item.serviceName || 'train'}-${index}`)
}

function normalizedCabins(item = {}) {
  const value = item.cabins || item.classes || []
  if (Array.isArray(value)) return value
  if (typeof value === 'string') return value.split(/[,/|]/).map((entry) => entry.trim()).filter(Boolean)
  return []
}

function displayFare(item = {}) {
  const value = item.price ?? item.fare
  return value === null || value === undefined || value === '' ? 'Check provider' : `₹${value}`
}

export default function EmergencyTatkalPlanner({
  plan,
  update,
  onBookService,
  onFindLiveTrains,
  onOpenLiveResults,
  liveResults = [],
  liveStatus = {},
  toast
}) {
  const routeLabels = getRouteInputLabels('Train')
  const [targetTrainKey, setTargetTrainKey] = useState('')

  // 1-Click Master Data Passenger Auto-Fill State (Local Device Only: Zero IDs)
  const [passengers, setPassengers] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('travelmate-tatkal-master-list'))
      if (Array.isArray(saved) && saved.length) return saved
    } catch {}
    return [
      { id: 1, name: '', age: '', gender: 'M', berth: 'No Preference' }
    ]
  })

  // Pre-Tatkal Checklist State
  const [checklist, setChecklist] = useState({
    login: false,
    masterList: false,
    upiReady: false,
    clipboardReady: false,
    backupRoute: false
  })

  const localTrainServices = useMemo(
    () => servicesForMode({ ...plan, transportMode: 'Train' }, 'Train'),
    [plan.from, plan.to, plan.date, plan.budget]
  )
  const liveTatkalTrains = useMemo(
    () => (Array.isArray(liveResults) ? liveResults : []).filter((item) => !item.type || String(item.type).toLowerCase() === 'train'),
    [liveResults]
  )
  const hasLiveRows = liveStatus.mode === 'live' && liveTatkalTrains.length > 0
  const displayTrains = hasLiveRows ? liveTatkalTrains : localTrainServices
  const selectedTatkalTrain = displayTrains.find((item, index) => trainKey(item, index) === targetTrainKey) || null
  const bestTatkalTrain = displayTrains.slice().sort((a, b) => Number(b.reliability || 0) - Number(a.reliability || 0))[0] || null
  const emergencyClass = trainClassOptions().includes(plan.classType) ? plan.classType : 'Sleeper (SL)'
  const tatkalWindow = isTatkalWindowOpen(emergencyClass)
  const routeReady = Boolean(String(plan.from || '').trim() && String(plan.to || '').trim())
  const urgentPlan = {
    ...plan,
    transportMode: 'Train',
    routeCombo: 'Train only',
    classType: emergencyClass,
    ticketType: 'Tatkal / Emergency',
    quota: 'Tatkal / Emergency',
    urgency: 'Emergency',
    selectedService: selectedTatkalTrain || plan.selectedService || null
  }

  useEffect(() => {
    if (plan.transportMode !== 'Train' || plan.routeCombo !== 'Train only' || plan.ticketType !== 'Tatkal / Emergency') {
      update({
        transportMode: 'Train',
        routeCombo: 'Train only',
        ticketType: 'Tatkal / Emergency',
        quota: 'Tatkal / Emergency',
        urgency: 'Emergency',
        classType: emergencyClass
      })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setTargetTrainKey('')
  }, [plan.from, plan.to, plan.date, emergencyClass])

  useEffect(() => {
    if (hasLiveRows && liveTatkalTrains.length === 1) setTargetTrainKey(trainKey(liveTatkalTrains[0], 0))
  }, [hasLiveRows, liveTatkalTrains])

  useEffect(() => {
    function handlePassengersUpdated(e) {
      if (Array.isArray(e.detail?.passengers) && e.detail.passengers.length) {
        setPassengers(e.detail.passengers)
      }
    }
    window.addEventListener('travelmate:passengers-updated', handlePassengersUpdated)
    return () => window.removeEventListener('travelmate:passengers-updated', handlePassengersUpdated)
  }, [])

  function savePassengers(list) {
    setPassengers(list)
    try {
      localStorage.setItem('travelmate-tatkal-master-list', JSON.stringify(list))
    } catch {}
  }

  function addPassenger() {
    if (passengers.length >= 4) {
      toast?.('Tatkal regulations permit a maximum of 4 passengers per booking.')
      return
    }
    const next = [
      ...passengers,
      { id: Date.now(), name: '', age: '', gender: 'M', berth: 'No Preference' }
    ]
    savePassengers(next)
  }

  function removePassenger(id) {
    if (passengers.length <= 1) {
      toast?.('At least 1 passenger row is required.')
      return
    }
    savePassengers(passengers.filter(p => p.id !== id))
  }

  function clearAllPassengers() {
    try {
      localStorage.removeItem('travelmate-tatkal-master-list')
    } catch {}
    setPassengers([{ id: Date.now(), name: '', age: '', gender: 'M', berth: 'No Preference' }])
    toast?.('Cleared all saved passenger records from this device.')
  }

  function updatePassenger(id, field, value) {
    savePassengers(passengers.map(p => p.id === id ? { ...p, [field]: value } : p))
  }

  async function copySinglePassenger(p) {
    if (!p.name?.trim()) {
      toast?.('Enter passenger name first.')
      return
    }
    const formatted = `${p.name.trim()}, ${p.age || '30'}, ${p.gender}, ${p.berth}`
    try {
      await navigator.clipboard.writeText(formatted)
      toast?.(`Copied ${p.name.trim()} for IRCTC paste.`)
    } catch {
      toast?.('Failed to copy.')
    }
  }

  async function copyMasterData() {
    const valid = passengers.filter(p => p.name.trim())
    if (!valid.length) {
      toast?.('Enter at least one passenger name.')
      return
    }
    // IRCTC Fast-Fill comma format: Name, Age, Gender, Berth
    const formatted = valid.map(p => `${p.name.trim()}, ${p.age || '30'}, ${p.gender}, ${p.berth}`).join(' | ')
    try {
      await navigator.clipboard.writeText(formatted)
      toast?.('Master Passenger List copied. Ready for rapid IRCTC paste.')
      setChecklist(prev => ({ ...prev, clipboardReady: true }))
    } catch {
      toast?.('Failed to copy to clipboard.')
    }
  }

  function toggleChecklistItem(key) {
    setChecklist(prev => ({ ...prev, [key]: !prev[key] }))
  }

  function setAlarm(minutes) {
    toast?.(`Tatkal alarm prepared ${minutes} minutes before ${tatkalWindow.startText}. Browser alarm is a demo reminder; use a phone alarm for real booking.`)
  }

  function bookSelectedTrain(service = selectedTatkalTrain) {
    if (!service) {
      toast?.('Select a train first and verify the live provider details before proceeding.')
      return
    }
    onBookService?.(service, 'trains')
  }

  async function checkLiveTatkalTrains() {
    if (!routeReady) {
      toast?.('Enter From and To before checking live Tatkal trains.')
      return
    }
    setTargetTrainKey('')
    await onFindLiveTrains?.()
  }

  return (
    <div className="tatkal-layout space-y-6">
      {/* Top Countdown Engine */}
      <TatkalEmergencyTimer classType={emergencyClass} />

      <div className="grid gap-gutter-lg lg:grid-cols-12 items-start">
        {/* Left 7 Columns: Route Search & Trains Selection */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container border border-warning/30 text-on-warning-container font-label text-label-md">
                <Clock size={14} className="text-warning" aria-hidden="true" /> Tatkal Desk · IRCTC Opening Window Assistant
              </span>
              <a
                href="https://www.irctc.co.in/nget/train-search"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 min-h-[40px] text-label-md font-semibold text-light-on-surface hover:border-light-primary transition"
              >
                <ExternalLink size={13} className="text-light-primary" aria-hidden="true" /> Open IRCTC Portal
              </a>
            </div>

            {/* Statutory Assistive Disclaimer */}
            <div data-testid="tatkal-assistive-notice" className="mt-4 rounded-md border border-light-outline-variant bg-light-secondary-container p-gutter-md text-body-md text-light-on-secondary-container flex items-start gap-2.5">
              <Shield className="text-light-primary shrink-0 mt-0.5" size={16} aria-hidden="true" />
              <div className="leading-relaxed">
                <strong className="font-semibold">Assistive Preparation Tool:</strong> TravelMate does not automate booking, bypass captchas, or store user credentials. All reservations and payments are completed directly by you on official Indian Railways portals (<a href="https://www.irctc.co.in" target="_blank" rel="noopener noreferrer" className="underline font-semibold text-light-primary">irctc.co.in</a>) per statutory regulations.
              </div>
            </div>

            <h2 className="mt-4 font-headline text-headline-md tv:text-headline-lg text-light-on-surface tracking-tight">
              Tatkal route preparation
            </h2>
            <p className="mt-1.5 text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
              Verify corridor trains and check <GlossaryTooltip term="Tatkal">Tatkal Quota (TQ)</GlossaryTooltip> release schedules before booking opens at 10:00 AM (AC) or 11:00 AM (Non-AC).
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <StationAutocomplete
                  id="tatkal-from-autocomplete"
                  label={routeLabels.from}
                  value={plan.from}
                  inputTestId="tatkal-from-input"
                  placeholder={routeLabels.fromPlaceholder}
                  onChange={(val) => update({ from: val })}
                />
              </div>
              <div>
                <StationAutocomplete
                  id="tatkal-to-autocomplete"
                  label={routeLabels.to}
                  value={plan.to}
                  inputTestId="tatkal-to-input"
                  placeholder={routeLabels.toPlaceholder}
                  onChange={(val) => update({ to: val })}
                />
              </div>
              <Field label="Travel Date (Tomorrow / Next Day)">
                <input
                  className="input date-input bg-light-surface-container-low text-light-on-surface border-light-outline-variant rounded-md tabular-nums"
                  type="date"
                  min={localDateIso()}
                  value={plan.date}
                  onChange={(e) => update({ date: e.target.value })}
                />
              </Field>
              <Field label="Quota Class">
                <select
                  className="input min-h-[44px] text-body-md bg-light-surface-container-low text-light-on-surface border-light-outline-variant rounded-md"
                  aria-label="Quota Class"
                  value={emergencyClass}
                  onChange={(e) => update({ classType: e.target.value })}
                >
                  {trainClassOptions().map((item) => <option key={item}>{item}</option>)}
                </select>
                <span className="mt-1 block text-label-md text-light-on-surface-variant font-normal">General is hidden; only Tatkal-eligible classes shown.</span>
              </Field>
              <Field label="Passengers (Max 4 for Tatkal)">
                <select
                  className="input min-h-[44px] text-body-md bg-light-surface-container-low text-light-on-surface border-light-outline-variant rounded-md"
                  aria-label="Number of passengers"
                  value={Number(plan.passengers || 1)}
                  onChange={(e) => update({ passengers: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </Field>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <button
                className="btn-primary inline-flex min-h-[44px] tv:min-h-[52px] items-center justify-center gap-2 font-semibold cursor-pointer"
                type="button"
                onClick={checkLiveTatkalTrains}
                disabled={Boolean(liveStatus.loading)}
              >
                {liveStatus.loading ? <LoaderCircle className="animate-spin" size={18} /> : <Wifi size={18} />}
                {liveStatus.loading ? 'Checking live corridor trains...' : 'Check live Tatkal trains'}
              </button>
              <button
                className="btn-soft inline-flex min-h-[44px] tv:min-h-[52px] items-center justify-center gap-2 font-semibold text-light-on-surface cursor-pointer"
                type="button"
                onClick={() => onOpenLiveResults?.()}
                disabled={!liveTatkalTrains.length}
              >
                <ExternalLink size={18} /> Open full live results
              </button>
            </div>

            <div className={`mt-4 rounded-md border p-4 text-body-md ${hasLiveRows ? 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container' : liveStatus.mode === 'provider-error' || liveStatus.mode === 'provider-unconfigured' ? 'border-warning/30 bg-warning-container text-on-warning-container' : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-light-on-surface">{hasLiveRows ? `${liveTatkalTrains.length} live route train(s) returned` : liveStatus.loading ? 'Live provider check in progress' : 'Live Tatkal route check'}</p>
                <SourceBadge label={hasLiveRows ? 'Live API result' : liveStatus.sourceBadge || 'Provider check required'} />
              </div>
              <p className="mt-2 text-label-md leading-relaxed">{liveStatus.message || 'Enter your route and press Check live Tatkal trains to verify trains operating on this corridor.'}</p>
              <p className="mt-2 text-label-md font-semibold text-light-primary">Select any train below to check real-time Tatkal Quota (TQ) seat and <GlossaryTooltip term="WL">waitlist</GlossaryTooltip> availability.</p>
            </div>

            <div className="mt-5 rounded-md border border-warning/30 bg-warning-container/40 p-4 text-body-md text-light-on-surface">
              <p className="flex items-center gap-2 font-semibold text-light-on-surface"><Clock size={18} className="text-warning" aria-hidden="true" /> Tatkal release window</p>
              <p className="mt-2 text-label-md leading-relaxed text-light-on-surface-variant">{tatkalWindow.open ? 'Tatkal window is currently open for this class.' : `Tatkal tickets are not released right now. Booking opens at ${tatkalWindow.startText}.`}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-soft text-label-md font-semibold cursor-pointer" onClick={() => setAlarm(5)}><Bell size={14} className="mr-1 inline text-warning" /> Alarm 5m before ({tatkalWindow.alarm5})</button>
                <button type="button" className="btn-soft text-label-md font-semibold cursor-pointer" onClick={() => setAlarm(10)}><Bell size={14} className="mr-1 inline text-warning" /> Alarm 10m before ({tatkalWindow.alarm10})</button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" className="btn-primary inline-flex items-center gap-2 font-semibold cursor-pointer" onClick={() => bookSelectedTrain()}><Ticket size={18} />Prepare selected train</button>
              {bestTatkalTrain && (
                <button type="button" className="btn-soft text-label-md font-semibold cursor-pointer" onClick={() => { const index = displayTrains.indexOf(bestTatkalTrain); setTargetTrainKey(trainKey(bestTatkalTrain, index)); toast?.(`${bestTatkalTrain.service || bestTatkalTrain.serviceName} selected.`) }}>
                  <TrainFront size={14} className="mr-1 inline text-light-primary" /> Select first/best result
                </button>
              )}
            </div>
          </div>

          {/* Trains Listing */}
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant">
              <div>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">{hasLiveRows ? 'Live trains for Tatkal preparation' : 'Tatkal corridor train options'}</h3>
                <p className="mt-0.5 text-label-md text-light-on-surface-variant">{hasLiveRows ? 'Select a train and check TQ seat/WL availability below.' : 'Corridor routes shown. Click Check live Tatkal trains above for real-time schedule.'}</p>
              </div>
              <span className="rounded-full bg-light-secondary-container border border-light-outline-variant px-3 py-0.5 text-label-sm font-semibold text-light-on-secondary-container">{displayTrains.length} trains</span>
            </div>

            <div className="mt-4 max-h-[26rem] space-y-3 overflow-y-auto pr-1">
              {displayTrains.length === 0 && (
                <p className="rounded-md border border-warning/30 bg-warning-container p-3 text-label-md font-semibold text-on-warning-container">
                  No train rows are available. Check the route or refresh.
                </p>
              )}
              {displayTrains.map((item, index) => {
                const key = trainKey(item, index)
                const selected = targetTrainKey === key
                const cabins = normalizedCabins(item)
                return (
                  <article key={key} className={`rounded-md border p-4 text-body-md transition ${selected ? 'border-light-primary bg-light-secondary-container/40 ring-1 ring-light-primary/30' : 'border-light-outline-variant bg-light-surface-container-low hover:border-light-primary/50'}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="mb-1.5 flex flex-wrap gap-1.5">
                          <SourceBadge label={hasLiveRows ? item.sourceBadge || 'Live API result' : item.sourceBadge || 'Local planning dataset'} />
                          <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning-container px-2.5 py-0.5 text-on-warning-container text-[11px] font-semibold">TQ Eligible</span>
                        </div>
                        <h4 className="font-headline font-semibold text-light-on-surface text-title-md">{item.service || item.serviceName || 'Train option'}</h4>
                        <p className="mt-0.5 text-label-md text-light-on-surface-variant">{item.from || plan.from} to {item.to || plan.to}</p>
                      </div>
                      <span className="rounded-full bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant px-3 py-0.5 text-label-md font-bold tabular-nums">{displayFare(item)}</span>
                    </div>
                    <div className="mt-2.5 grid gap-1.5 text-label-md text-light-on-surface-variant sm:grid-cols-2">
                      <p><b>Train number:</b> <span className="tabular-nums font-medium text-light-on-surface">{item.code || 'N/A'}</span></p>
                      <p><b>Depart:</b> <span className="tabular-nums font-medium text-light-on-surface">{item.depart || item.departure || 'Check provider'}</span></p>
                      <p><b>Arrive:</b> <span className="tabular-nums font-medium text-light-on-surface">{item.arrive || item.arrival || 'Check provider'}</span></p>
                      <p><b>Classes:</b> {cabins.length ? cabins.join(', ') : 'Check provider'}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className={`rounded-md px-3.5 py-2 min-h-[40px] text-label-md font-semibold transition cursor-pointer ${selected ? 'bg-light-primary text-light-on-primary' : 'border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary'}`} onClick={() => setTargetTrainKey(key)}>
                        {selected ? 'Selected Train' : 'Select Train'}
                      </button>
                      <a
                        href="https://www.irctc.co.in/nget/train-search"
                        target="_blank"
                        rel="noreferrer noopener"
                        className="rounded-md border border-warning/30 bg-warning-container px-3.5 py-2 min-h-[40px] text-label-md font-semibold text-on-warning-container hover:bg-amber-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Ticket className="text-warning" size={13} aria-hidden="true" /> Book on IRCTC
                      </a>
                    </div>
                  </article>
                )
              })}
            </div>
            {routeReady && (
              <button className="btn-soft mt-4 inline-flex items-center gap-2 text-label-md font-semibold cursor-pointer" type="button" onClick={checkLiveTatkalTrains} disabled={Boolean(liveStatus.loading)}>
                <RefreshCw className={liveStatus.loading ? 'animate-spin' : ''} size={14} /> Refresh live train list
              </button>
            )}
          </div>

          {selectedTatkalTrain && hasLiveRows && (
            <SeatAvailabilityChecker plan={urgentPlan} selectedService={selectedTatkalTrain} forceTatkal hideTestButton toast={toast} />
          )}
        </div>

        {/* Right 5 Columns: Tatkal Auto-Fill Master Data & Pre-Tatkal Checklist */}
        <div className="lg:col-span-5 space-y-6">
          {/* 1-Click Master Data Passenger Auto-Fill Assistant */}
          <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg tv:p-8 shadow-sm">
            <div className="flex flex-wrap items-center justify-between border-b border-light-outline-variant pb-3 gap-2">
              <div>
                <span className="badge text-[10px] font-bold tracking-wide uppercase">
                  LOCAL DEVICE STORAGE
                </span>
                <h3 className="mt-1.5 font-headline text-title-md tv:text-headline-md text-light-on-surface">Passenger Master List</h3>
                <p className="text-label-md text-light-on-surface-variant">Pre-fill passengers for 1-click clipboard copy into IRCTC.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="clear-passengers-btn"
                  onClick={clearAllPassengers}
                  className="btn-soft inline-flex items-center gap-1 min-h-[38px] px-3 text-label-md font-semibold text-light-error hover:bg-light-error-container cursor-pointer"
                  title="Clear all saved passengers from this browser"
                >
                  <Trash2 size={13} /> Clear
                </button>
                <button
                  type="button"
                  data-testid="add-passenger-btn"
                  onClick={addPassenger}
                  className="btn-soft inline-flex items-center gap-1 min-h-[38px] px-3 text-label-md font-semibold text-light-primary hover:bg-light-secondary-container cursor-pointer"
                  disabled={passengers.length >= 4}
                  title="Add passenger (up to 4)"
                >
                  <Plus size={14} /> Add
                </button>
              </div>
            </div>

            {/* Strict Zero-ID Notice */}
            <div data-testid="zero-id-notice" className="mt-3 flex items-start gap-2 p-3 rounded-md border border-light-outline-variant bg-light-secondary-container text-label-md text-light-on-secondary-container">
              <ShieldCheck size={16} className="text-light-primary shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong>Zero-ID Policy (Zero ID Numbers Stored):</strong> TravelMate strictly NEVER stores or asks for Aadhaar, Passport, or Govt ID numbers. All data is kept locally on this device.
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {passengers.map((p, idx) => (
                <div key={p.id} className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3.5 text-label-md">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-semibold text-light-on-surface">Passenger #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copySinglePassenger(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[32px] rounded-sm border border-light-outline-variant bg-light-surface-container-lowest text-[11px] font-semibold text-light-on-surface hover:border-light-primary transition cursor-pointer"
                        title="Copy this passenger"
                      >
                        <Copy size={11} /> Copy
                      </button>
                      {passengers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePassenger(p.id)}
                          className="text-light-on-surface-variant hover:text-light-error transition p-1 cursor-pointer"
                          aria-label={`Remove Passenger ${idx + 1}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      className="input min-h-[44px] bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant rounded-md"
                      placeholder="Full Name (as per ticket)"
                      aria-label={`Passenger ${idx + 1} full name`}
                      value={p.name}
                      onChange={(e) => updatePassenger(p.id, 'name', e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        className="input min-h-[44px] bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant rounded-md"
                        placeholder="Age"
                        type="number"
                        min="1"
                        max="120"
                        aria-label={`Passenger ${idx + 1} age`}
                        value={p.age}
                        onChange={(e) => updatePassenger(p.id, 'age', e.target.value)}
                      />
                      <select
                        className="input min-h-[44px] bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant rounded-md"
                        aria-label={`Passenger ${idx + 1} gender`}
                        value={p.gender}
                        onChange={(e) => updatePassenger(p.id, 'gender', e.target.value)}
                      >
                        <option value="M">Male (M)</option>
                        <option value="F">Female (F)</option>
                        <option value="T">Transgender</option>
                      </select>
                    </div>
                  </div>
                  <div className="mt-2">
                    <select
                      className="input min-h-[44px] bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant rounded-md"
                      aria-label={`Passenger ${idx + 1} berth preference`}
                      value={p.berth}
                      onChange={(e) => updatePassenger(p.id, 'berth', e.target.value)}
                    >
                      <option value="No Preference">No Berth Preference (Fastest Confirmation)</option>
                      <option value="Lower">Lower Berth</option>
                      <option value="Middle">Middle Berth</option>
                      <option value="Upper">Upper Berth</option>
                      <option value="Side Lower">Side Lower</option>
                      <option value="Side Upper">Side Upper</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-light-outline-variant flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="copy-all-passengers-btn"
                className="btn-primary flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-label-md font-semibold cursor-pointer"
                onClick={copyMasterData}
              >
                <Copy size={14} /> 1-Click Copy All (IRCTC Fast-Fill Format)
              </button>
            </div>
          </div>

          {/* Pre-Tatkal Rapid Action Checklist */}
          <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg tv:p-8 shadow-sm">
            <div className="border-b border-light-outline-variant pb-3">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[10px] font-bold tracking-wide uppercase">
                TACTICAL CHECKLIST
              </span>
              <h3 className="mt-1.5 font-headline text-title-md tv:text-headline-md text-light-on-surface">Pre-Tatkal Golden Hour Checklist</h3>
              <p className="text-label-md text-light-on-surface-variant">Complete these 5 actions before the clock strikes 10:00 or 11:00 AM.</p>
            </div>

            <div className="mt-4 space-y-2 text-label-md">
              {[
                { key: 'login', text: 'Log in to IRCTC portal at 09:55 AM (AC) or 10:55 AM (Non-AC) to prevent captcha session expiration.' },
                { key: 'masterList', text: 'Verify Passenger Master List is pre-saved in your IRCTC profile under "My Profile".' },
                { key: 'upiReady', text: 'Payment App (Paytm / GPay / IRCTC iMobi) open and ready on your phone for rapid 1-tap OTP approval.' },
                { key: 'clipboardReady', text: 'Master passenger details copied to clipboard using the Auto-Fill tool above.' },
                { key: 'backupRoute', text: 'Multimodal backup route or station hopper alternative identified in TravelMate.' }
              ].map(({ key, text }) => {
                const checked = checklist[key]
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleChecklistItem(key)}
                    className={`w-full text-left flex items-start gap-2.5 p-3 rounded-md border transition cursor-pointer ${
                      checked ? 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container font-medium' : 'border-light-outline-variant bg-light-surface-container-low hover:border-light-primary text-light-on-surface'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare size={16} className="text-light-primary flex-shrink-0 mt-0.5" />
                    ) : (
                      <Square size={16} className="text-light-outline flex-shrink-0 mt-0.5" />
                    )}
                    <span className={`leading-relaxed text-label-md ${checked ? 'line-through text-light-on-surface-variant' : 'text-light-on-surface'}`}>
                      {text}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Official Tatkal Regulatory Guidance */}
          <div className="rounded-lg border border-warning/30 bg-warning-container p-4 text-label-md text-on-warning-container shadow-sm">
            <h3 className="font-headline text-title-md flex items-center gap-2 text-on-warning-container">
              <ShieldCheck size={16} className="text-warning" /> Tatkal Rules &amp; Legal Protocol
            </h3>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-label-md leading-relaxed">
              {tatkalRules.filter((rule) => !rule.toLowerCase().includes('urgent flight') && !rule.toLowerCase().includes('urgent bus')).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
              <li>Tatkal quota tickets do not permit senior citizen or concessionary fares.</li>
              <li>TravelMate is an assistive preparation tool; official booking and payment are completed directly on IRCTC.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
