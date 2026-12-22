import { useState, lazy, Suspense } from 'react'
import {
  ArrowRight,
  ArrowLeftRight,
  BusFront,
  CalendarDays,
  CheckCircle2,
  Clock,
  Compass,
  Layers,
  MapPin,
  Plane,
  ShieldAlert,
  Sparkles,
  Ticket,
  TrainFront,
  Users,
  Zap,
  SlidersHorizontal
} from 'lucide-react'
import BackupPlan from '../components/BackupPlan'
import TrainRunningStatus from './TrainRunningStatus'
import WeatherDisruptionAlert from '../components/WeatherDisruptionAlert'
// import RouteMap from '../components/RouteMap'
const RouteMap = lazy(() => import('../components/RouteMap'))
import StationAutocomplete from '../components/StationAutocomplete'
import WaitlistBypassContrast from '../components/WaitlistBypassContrast'
import DelayContingencySimulator from '../components/DelayContingencySimulator'
const NaturalLanguageQueryInput = lazy(() => import('../components/NaturalLanguageQueryInput'))
import { localDateIso } from '../utils/date'
import { IRCTC_QUOTAS } from '../utils/irctcLifecycleRules'
import {
  airlineOptions,
  getCabinOptions,
  getRouteInputLabels,
  transportModes,
  transportPlaces
} from '../data/transportData'

function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-gutter-xs text-label-md text-light-on-surface-variant">
      <span>{label}</span>
      {children}
    </label>
  )
}

function classOptions(mode) {
  return getCabinOptions(mode)
}

export default function NormalPlanner({
  plan,
  update,
  onBook,
  onFindTicket,
  onOpenLiveResults,
  onBookBackup,
  liveStatus = {},
  resultsOpen = false,
  toast
}) {
  const [activeInsightTab, setActiveInsightTab] = useState('map')
  const routeLabels = getRouteInputLabels(plan.transportMode)

  function handleTransportChange(value) {
    const nextClass = getCabinOptions(value === 'Multimodal' ? 'Train' : value)[0]
    const patch = {
      transportMode: value,
      classType: nextClass,
      ticketType: 'Normal',
      quota: 'Normal',
      routeCombo: value === 'Multimodal' ? 'All Multi-Modal Combinations' : `${value} only`,
      selectedService: null,
      selectedServiceName: '',
      selectedServiceCode: ''
    }

    if (value === 'Flight') {
      if (plan.from && /RJY/i.test(plan.from)) {
        patch.from = 'Rajahmundry (RJA)'
      }
      if (plan.to && (/VZM/i.test(plan.to) || /India/i.test(plan.to))) {
        patch.to = 'Visakhapatnam (VTZ)'
      }
    }

    update(patch)
  }

  const icons = { Train: TrainFront, Bus: BusFront, Flight: Plane, Multimodal: Layers }
  const plannerModeTabs = [...transportModes, 'Multimodal']
  const ModeIcon = icons[plan.transportMode] || TrainFront

  return (
    <div className="space-y-6">
      {/* Primary Search Card + Side Assistant Card (Stitch 12-Col 8:4 Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left 8 Columns: Main Search Interface */}
        <section className="lg:col-span-8 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md md:p-gutter-lg tv:p-8 flex flex-col gap-gutter-md">
          <span className="sr-only">Full route dashboard</span>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
            <div>
              <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">
                Where would you like to travel?
              </h2>
              <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-0.5">
                Compare verified schedules and availability across India.
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center p-1 rounded-full bg-light-surface-container border border-light-outline-variant gap-1 self-start" role="tablist" aria-label="Transport method">
              {plannerModeTabs.map((item) => {
                const Icon = icons[item] || TrainFront
                const active = plan.transportMode === item
                const label = item === 'Multimodal' ? 'All Modes' : item
                return (
                  <button
                    key={item}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleTransportChange(item)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] tv:min-h-[44px] rounded-full font-label text-label-md tv:text-label-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Grounded Natural-Language Query Input */}
          <div>
            <Suspense fallback={<div className="h-12 animate-pulse rounded-md bg-light-surface-container-low border border-light-outline-variant" />}>
              <NaturalLanguageQueryInput
                toast={toast}
                onApplyPlan={(parsed) => {
                  update({
                    ...(parsed.from ? { from: parsed.from } : {}),
                    ...(parsed.to ? { to: parsed.to } : {}),
                    ...(parsed.date ? { date: parsed.date } : {}),
                    ...(parsed.passengers ? { passengers: parsed.passengers } : {}),
                    ...(parsed.transportMode ? { transportMode: parsed.transportMode } : {}),
                    ...(parsed.budget ? { budget: parsed.budget } : {})
                  })
                }}
              />
            </Suspense>
          </div>

          {/* Route Grid: From ⇄ To with StationAutocomplete */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-gutter-sm items-end">
            <div>
              <StationAutocomplete
                id="planner-from-autocomplete"
                mode={plan.transportMode}
                label={routeLabels.from}
                value={plan.from}
                inputTestId="planner-from-input"
                placeholder={routeLabels.fromPlaceholder}
                onChange={(val) =>
                  update({
                    from: val,
                    selectedService: null,
                    selectedServiceName: '',
                    selectedServiceCode: ''
                  })
                }
              />
            </div>

            <div className="flex justify-center pb-0.5">
              <button
                type="button"
                onClick={() => update({ from: plan.to, to: plan.from })}
                aria-label="Swap route"
                className="w-10 h-10 tv:w-12 tv:h-12 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-secondary-container text-light-on-surface flex items-center justify-center transition-colors cursor-pointer"
              >
                <ArrowLeftRight size={15} aria-hidden="true" />
              </button>
            </div>

            <div>
              <StationAutocomplete
                id="planner-to-autocomplete"
                mode={plan.transportMode}
                label={routeLabels.to}
                value={plan.to}
                inputTestId="planner-to-input"
                placeholder={routeLabels.toPlaceholder}
                onChange={(val) =>
                  update({
                    to: val,
                    selectedService: null,
                    selectedServiceName: '',
                    selectedServiceCode: ''
                  })
                }
              />
            </div>
          </div>

          {/* Journey Meta Grid: Date, Passengers, Class, Quota/Airline */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
            <Field label="Departure date">
              <div
                className="relative cursor-pointer"
                onClick={() => {
                  const el = document.querySelector('[data-testid="planner-date-input"]')
                  if (el) {
                    try { el.showPicker?.() } catch {}
                    el.focus()
                  }
                }}
              >
                <CalendarDays size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" aria-hidden="true" />
                <input
                  type="date"
                  min={localDateIso()}
                  className="input pl-9 bg-light-surface-container-low tabular-nums cursor-pointer"
                  data-testid="planner-date-input"
                  value={plan.date}
                  onClick={(e) => { try { e.currentTarget.showPicker?.() } catch {} }}
                  onChange={(e) =>
                    update({
                      date: e.target.value,
                      selectedService: null,
                      selectedServiceName: '',
                      selectedServiceCode: ''
                    })
                  }
                />
              </div>
            </Field>

            <Field label="Passengers">
              <div className="relative">
                <Users size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" aria-hidden="true" />
                <select
                  className="input pl-9 bg-light-surface-container-low"
                  value={Number(plan.passengers || 1)}
                  onChange={(e) => update({ passengers: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5, 6].map((count) => (
                    <option key={count} value={count}>
                      {count} traveller{count > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </Field>

            <Field label={plan.transportMode === 'Train' ? 'Berth class' : 'Cabin'}>
              <select
                className="input bg-light-surface-container-low"
                value={plan.classType}
                onChange={(e) => update({ classType: e.target.value })}
              >
                {classOptions(plan.transportMode).map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </Field>

            {(plan.transportMode === 'Train' || plan.transportMode === 'Multimodal') && (
              <Field label="IRCTC quota">
                <select
                  data-testid="planner-quota-select"
                  className="input bg-light-surface-container-low"
                  value={['GN', 'SS', 'LD', 'TQ', 'PT'].includes(String(plan.quota || '').toUpperCase()) ? String(plan.quota).toUpperCase() : 'GN'}
                  onChange={(e) => update({ quota: e.target.value })}
                >
                  {IRCTC_QUOTAS.map((q) => (
                    <option key={q.code} value={q.code}>{q.label}</option>
                  ))}
                </select>
              </Field>
            )}

            {plan.transportMode === 'Flight' && (
              <Field label="Airline preference">
                <select
                  className="input bg-light-surface-container-low"
                  value={plan.airline || 'All'}
                  onChange={(e) =>
                    update({
                      airline: e.target.value,
                      selectedService: null,
                      selectedServiceName: '',
                      selectedServiceCode: ''
                    })
                  }
                >
                  {airlineOptions.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          {/* Urgent / Emergency Presets */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-md border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary cursor-pointer transition select-none text-label-md text-light-on-surface">
              <input
                type="checkbox"
                data-testid="planner-urgent-tonight-checkbox"
                checked={plan.urgency === 'Tonight'}
                onChange={(e) => {
                  const checked = e.target.checked
                  update({
                    urgency: checked ? 'Tonight' : 'Normal',
                    ...(checked ? { date: localDateIso() } : {})
                  })
                }}
                className="w-4 h-4 accent-light-primary rounded-sm"
              />
              <Clock size={14} className="text-warning" aria-hidden="true" />
              <span>Need to travel tonight? (12h)</span>
            </label>

            <label className="flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-md border border-info/30 bg-info-container/60 hover:border-info cursor-pointer transition select-none text-label-md text-on-info-container">
              <input
                type="checkbox"
                data-testid="planner-urgent-emergency-checkbox"
                checked={plan.urgency === 'Emergency'}
                onChange={(e) => {
                  const checked = e.target.checked
                  update({
                    urgency: checked ? 'Emergency' : 'Normal'
                  })
                }}
                className="w-4 h-4 accent-info rounded-sm"
              />
              <Zap size={14} className="text-info" aria-hidden="true" />
              <span>Urgent / Emergency (Prioritize Confirmed Flights)</span>
            </label>
          </div>

          {/* Primary Search Button */}
          <div>
            <button
              type="button"
              data-testid="planner-search-btn"
              onClick={() => (onFindTicket ? onFindTicket() : toast('Enter route details first.'))}
              className="w-full min-h-[48px] tv:min-h-[56px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-lg tv:text-body-lg flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer"
            >
              <Ticket size={17} aria-hidden="true" />
              <span>{plan.transportMode === 'Multimodal' ? 'Search Multi-Modal Combinations' : plan.transportMode === 'Flight' ? 'Search Available Flight Options' : plan.transportMode === 'Bus' ? 'Search Available Bus Options' : 'Search Schedules'}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <p className="mt-2 text-label-md text-center text-light-on-surface-variant">
              TravelMate aggregates verified schedules across IRCTC, state bus transports, and domestic carriers.
            </p>
          </div>
        </section>

        {/* Right 4 Columns: Active Selection & Backup Panel */}
        <aside className="lg:col-span-4 flex flex-col gap-gutter-md">
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md tv:p-6">
            <span className="font-label text-label-sm text-light-primary uppercase block mb-1">
              Active selection
            </span>
            <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">
              {plan.from || 'Origin'} to {plan.to || 'Destination'}
            </h3>
            <p className="tabular-nums text-label-md text-light-on-surface-variant mt-0.5">
              {plan.date} · {plan.transportMode} · {plan.classType}
            </p>

            {liveStatus.mode && liveStatus.mode !== 'idle' && (
              <button
                type="button"
                onClick={onOpenLiveResults}
                className="mt-3 w-full min-h-[44px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-md flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>View Latest Search Results</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="normal-backup-block">
            <BackupPlan plan={plan} compact onBookBackup={onBookBackup} />
          </div>
          {/* <TripComparison section */}
        </aside>
      </div>

      {/* Contextual Journey Intelligence Tabs */}
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md sm:p-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-light-outline-variant">
          <div>
            <h3 className="font-headline text-title-md text-light-on-surface">
              Journey Intelligence &amp; Recovery Tools
            </h3>
            <p className="text-body-md text-light-on-surface-variant mt-0.5">
              Inspect interactive route topology, bypass alternatives, delay impact, and weather hazards.
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 sm:flex-wrap w-full sm:w-auto" role="tablist" data-scroll-container="true">
            {[
              { id: 'map', label: 'Route Map', icon: Compass },
              { id: 'contrast', label: 'Bypass Contrast', icon: Zap },
              { id: 'simulator', label: 'Delay Simulator', icon: Clock },
              { id: 'tracker', label: 'Live Train Tracker', icon: Clock },
              { id: 'weather', label: 'Disruption Monitor', icon: ShieldAlert }
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeInsightTab === id}
                onClick={() => setActiveInsightTab(id)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md font-label text-label-md shrink-0 transition cursor-pointer ${
                  activeInsightTab === id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tab Panels */}
        <div className="mt-4">
          <div className={activeInsightTab === 'map' ? 'block' : 'hidden'}>
            <Suspense fallback={<div className="h-[300px] rounded border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-500 text-xs">Loading route visualizer...</div>}>
              <RouteMap plan={plan} />
            </Suspense>
          </div>

          <div className={activeInsightTab === 'contrast' ? 'block' : 'hidden'}>
            {!resultsOpen && (
              <WaitlistBypassContrast
                from={plan.from || 'New Delhi'}
                to={plan.to || 'Patna Jn'}
                date={plan.date}
              />
            )}
          </div>

          <div className={activeInsightTab === 'simulator' ? 'block' : 'hidden'}>
            <DelayContingencySimulator />
          </div>

          <div className={activeInsightTab === 'tracker' ? 'block' : 'hidden'}>
            <TrainRunningStatus plan={plan} toast={toast} />
          </div>

          <div className={activeInsightTab === 'weather' ? 'block' : 'hidden'}>
            <WeatherDisruptionAlert plan={plan} />
          </div>
        </div>
      </section>
    </div>
  )
}
