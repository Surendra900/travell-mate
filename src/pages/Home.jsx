import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  TrainFront,
  BusFront,
  Plane,
  ArrowLeftRight,
  Compass,
  CheckCircle2,
  Clock,
  Search,
  Calendar,
  MapPin
} from 'lucide-react'
import { localDateIso } from '../utils/date'
import StationAutocomplete from '../components/StationAutocomplete'
const PnrPredictorModal = lazy(() => import('../components/PnrPredictorModal'))
import MobileSearchCard from '../components/mobile/MobileSearchCard'
import MobileBottomNav from '../components/mobile/MobileBottomNav'
const NaturalLanguageQueryInput = lazy(() => import('../components/NaturalLanguageQueryInput'))
import { usePageMetadata } from '../hooks/usePageMetadata'

const modes = [
  { id: 'Multimodal', label: 'All Combinations', icon: Compass },
  { id: 'Train', label: 'Trains Only', icon: TrainFront },
  { id: 'Bus', label: 'Buses', icon: BusFront },
  { id: 'Flight', label: 'Flights', icon: Plane }
]

const popularCorridors = [
  { from: 'Delhi (NDLS)', to: 'Patna (PNBE)', label: 'Delhi ⇄ Patna', desc: 'Bypass waitlist via Kanpur hub' },
  { from: 'Delhi (NDLS)', to: 'Mumbai (MMCT)', label: 'Delhi ⇄ Mumbai', desc: 'Bypass via Vadodara/Kota' },
  { from: 'Hyderabad (SC)', to: 'Bengaluru (SBC)', label: 'Hyderabad ⇄ Bengaluru', desc: 'Connecting express via Guntakal' },
  { from: 'Howrah (HWH)', to: 'Chennai (MAS)', label: 'Kolkata ⇄ Chennai', desc: 'Corridor via Kharagpur & Vijayawada' }
]

export default function Home({ toast }) {
  usePageMetadata({
    title: 'TravelMate: Multimodal Disruption & Route Recovery Engine',
    description: 'Independent multimodal route discovery and recovery engine for Indian transit disruptions, Tatkal countdown assistance, and offline digital travel passes.'
  })

  const navigate = useNavigate()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [date, setDate] = useState(localDateIso())
  const [transportMode, setTransportMode] = useState('Multimodal')
  const [travellers, setTravellers] = useState('1')
  const [travelClass, setTravelClass] = useState('ALL')
  const [quota, setQuota] = useState('GN')
  const [travelTonight, setTravelTonight] = useState(false)
  const [showPnrModal, setShowPnrModal] = useState(false)

  useEffect(() => {
    function handleApplyPlanEvent(e) {
      const p = e.detail || {}
      if (p.from) setFrom(p.from)
      if (p.to) setTo(p.to)
      if (p.date) setDate(p.date)
      if (p.transportMode) setTransportMode(p.transportMode)
      if (p.passengers) setTravellers(String(p.passengers))
      if (p.action === 'swap') handleSwap()
      if (p.action === 'open_tatkal') navigate('/planner?mode=tatkal')
      if (p.action === 'open_pnr') setShowPnrModal(true)
    }

    function handleTriggerSearch(e) {
      const p = e.detail || {}
      const searchFrom = p.from || from
      const searchTo = p.to || to
      const searchDate = p.date || date
      const searchMode = p.transportMode || transportMode
      const searchTravellers = p.passengers ? String(p.passengers) : travellers

      if (searchFrom && searchTo) {
        navigate('/planner', {
          state: {
            from: searchFrom,
            to: searchTo,
            date: searchDate,
            transportMode: searchMode,
            passengers: Number(searchTravellers) || 1,
            autoSearch: true
          }
        })
      }
    }

    window.addEventListener('travelmate:apply-plan', handleApplyPlanEvent)
    window.addEventListener('travelmate:trigger-search', handleTriggerSearch)
    return () => {
      window.removeEventListener('travelmate:apply-plan', handleApplyPlanEvent)
      window.removeEventListener('travelmate:trigger-search', handleTriggerSearch)
    }
  }, [from, to, date, transportMode, travellers, navigate])

  function handleSwap() {
    const temp = from
    setFrom(to)
    setTo(temp)
  }

  function handleQuickRoute(corridor) {
    setFrom(corridor.from)
    setTo(corridor.to)
  }

  function setDateOffset(days) {
    setDate(localDateIso(new Date(), days))
  }

  function handleSearch(e) {
    e?.preventDefault()
    if (!from.trim() || !to.trim()) {
      toast?.('Please select both departure and destination stations.')
      return
    }
    const targetMode = transportMode || 'Train'
    const params = new URLSearchParams({
      from: from.trim(),
      to: to.trim(),
      date,
      transportMode: targetMode,
      passengers: travellers
    })
    if (travelClass && travelClass !== 'ALL') params.set('classType', travelClass)
    if (quota && quota !== 'GN') params.set('quota', quota)
    if (travelTonight) {
      params.set('urgency', 'Tonight')
      params.set('urgent', '12h')
      params.set('date', localDateIso())
    }
    navigate(`/planner?${params.toString()}`)
  }

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface">

      {/* 1. HERO & SEARCH SECTION (Stitch Editorial Surface) */}
      <section className="bg-light-surface-container-lowest border-b border-light-outline-variant pt-3 pb-section sm:pt-12 tv:pt-16 tv:pb-16 px-gutter-md md:px-page-margin">
        <div className="max-w-[1200px] tv:max-w-[1600px] mx-auto flex flex-col items-center">
          
          {/* Centered Heading & Subtitle */}
          <div className="text-center space-y-1.5 sm:space-y-2.5 mb-3 sm:mb-gutter-lg max-w-2xl tv:max-w-4xl">
            <h1 className="font-headline text-[30px] leading-[36px] md:text-display-lg tv:text-[54px] tv:leading-[62px] text-light-on-surface tracking-tight">
              Find a way forward when direct trains are waitlisted
            </h1>
            <p className="text-light-on-surface-variant text-body-md sm:text-body-lg tv:text-xl font-normal">
              Smart 1-transfer Rail, Bus &amp; Flight recovery routes via verified junction hubs.
            </p>
          </div>

          {/* Mobile Search Card (< 768px) */}
          <div className="block md:hidden w-full mb-4">
            <MobileSearchCard
              from={from}
              setFrom={setFrom}
              to={to}
              setTo={setTo}
              date={date}
              setDate={setDate}
              transportMode={transportMode}
              setTransportMode={setTransportMode}
              travellers={travellers}
              setTravellers={setTravellers}
              travelClass={travelClass}
              setTravelClass={setTravelClass}
              quota={quota}
              setQuota={setQuota}
              travelTonight={travelTonight}
              setTravelTonight={setTravelTonight}
              onSearch={handleSearch}
              onSwap={handleSwap}
            />
          </div>

          {/* Desktop / Tablet / TV Search Card (>= 768px) */}
          <div className="hidden md:flex flex-col items-center w-full">
            {/* Centered Mode Selector Pill Track */}
            <div className="flex justify-center mb-gutter-md">
              <div
                className="inline-flex items-center rounded-full border border-light-outline-variant bg-light-surface-container p-1 gap-gutter-xs"
                role="tablist"
                aria-label="Transport modes"
              >
                {modes.map(({ id, label, icon: Icon }) => {
                  const active = transportMode === id
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTransportMode(id)}
                      className={[
                        'flex items-center gap-gutter-xs px-gutter-md py-2 tv:px-6 tv:py-3 rounded-full font-label text-label-lg tv:text-body-lg transition-colors duration-state-change select-none cursor-pointer min-h-[40px] tv:min-h-[50px]',
                        active
                          ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      ].join(' ')}
                    >
                      <Icon size={16} className={active ? 'text-light-primary' : 'text-light-on-surface-variant'} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Unified Search Card */}
            <div className="w-full max-w-5xl tv:max-w-6xl bg-light-surface-container-lowest border border-light-outline-variant rounded-lg shadow-sm p-gutter-md md:p-gutter-lg tv:p-8 flex flex-col gap-gutter-md">
              <form
                onSubmit={handleSearch}
                className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm tv:gap-gutter-md items-stretch"
              >
                {/* From & To Pair with Recessed Surface */}
                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-gutter-xs bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-xs">
                  <div className="flex flex-col px-gutter-sm py-1.5 min-w-0">
                    <label htmlFor="home-from-input" className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      From
                    </label>
                    <div className="flex items-center gap-gutter-xs mt-0.5 min-w-0">
                      <MapPin size={16} className="text-light-primary shrink-0 pointer-events-none" aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <StationAutocomplete
                          id="home-from-input"
                          label=""
                          flat
                          hideIcon
                          value={from}
                          onChange={setFrom}
                          placeholder="Station or code (SBC)"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={handleSwap}
                      title="Swap Origin and Destination"
                      aria-label="Swap departure and destination stations"
                      className="inline-flex items-center justify-center w-9 h-9 tv:w-11 tv:h-11 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-secondary-container hover:border-light-primary transition-colors duration-state-change cursor-pointer"
                    >
                      <ArrowLeftRight size={15} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-col px-gutter-sm py-1.5 min-w-0">
                    <label htmlFor="home-to-input" className="font-label text-label-sm text-light-on-surface-variant uppercase">
                      To
                    </label>
                    <div className="flex items-center gap-gutter-xs mt-0.5 min-w-0">
                      <MapPin size={16} className="text-light-error shrink-0 pointer-events-none" aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <StationAutocomplete
                          id="home-to-input"
                          label=""
                          flat
                          hideIcon
                          value={to}
                          onChange={setTo}
                          placeholder="Station or code (PNBE)"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Departure Date + Quick Pills */}
                <div className="lg:col-span-4 flex items-center justify-between gap-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-md py-2">
                  <div
                    className="flex flex-col flex-1 min-w-[155px] cursor-pointer"
                    onClick={() => {
                      const el = document.getElementById('home-travel-date')
                      if (el) {
                        try { el.showPicker?.() } catch {}
                        el.focus()
                      }
                    }}
                  >
                    <label htmlFor="home-travel-date" className="font-label text-label-sm text-light-on-surface-variant uppercase cursor-pointer">
                      Departure
                    </label>
                    <div className="relative flex items-center mt-0.5">
                      <Calendar size={16} className="absolute left-0 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none" aria-hidden="true" />
                      <input
                        id="home-travel-date"
                        type="date"
                        value={date}
                        min={localDateIso()}
                        onClick={(e) => { try { e.currentTarget.showPicker?.() } catch {} }}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full bg-transparent border-0 p-0 pl-6 text-body-md tv:text-body-lg font-semibold text-light-on-surface tabular-nums focus:ring-0 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => setDateOffset(0)}
                      className="px-2.5 py-1.5 min-h-[36px] rounded-sm bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-md text-light-on-surface hover:border-light-primary transition-colors duration-state-change cursor-pointer"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateOffset(1)}
                      className="px-2.5 py-1.5 min-h-[36px] rounded-sm bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-md text-light-on-surface hover:border-light-primary transition-colors duration-state-change cursor-pointer"
                    >
                      Tmrw
                    </button>
                  </div>
                </div>

                {/* Primary Search CTA */}
                <div className="lg:col-span-2 flex">
                  <button
                    type="submit"
                    data-testid="home-search-btn"
                    className="w-full min-h-[48px] tv:min-h-[56px] inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-3 rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-lg tv:text-body-lg transition-colors duration-state-change cursor-pointer"
                  >
                    <Search size={17} aria-hidden="true" />
                    <span>Search</span>
                  </button>
                </div>
              </form>

              {/* Urgent & Quick Options */}
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs text-body-md tv:text-body-lg">
                <label className="inline-flex items-center gap-gutter-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={travelTonight}
                    onChange={(e) => setTravelTonight(e.target.checked)}
                    className="rounded-sm border-light-outline-variant accent-light-primary w-4 h-4"
                  />
                  <span className="text-body-md tv:text-body-lg text-light-on-surface">Need to travel tonight? (12h)</span>
                </label>

                <div className="flex flex-wrap items-center gap-gutter-md">
                  <button
                    type="button"
                    onClick={() => setShowPnrModal(true)}
                    className="inline-flex items-center gap-gutter-xs font-label text-label-md tv:text-label-lg text-light-primary hover:underline cursor-pointer min-h-[44px]"
                  >
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>Check PNR Confirmation</span>
                  </button>
                  <Link
                    to="/planner?mode=tatkal"
                    className="inline-flex items-center gap-gutter-xs font-label text-label-md tv:text-label-lg text-light-primary hover:underline min-h-[44px]"
                  >
                    <Clock size={15} aria-hidden="true" />
                    <span>Tatkal Live Countdown</span>
                  </Link>
                </div>
              </div>

              {/* Integrated Natural-Language Smart Parse Bar */}
              <div className="pt-gutter-sm border-t border-light-outline-variant min-h-[56px]">
                <Suspense fallback={<div className="h-[54px] animate-pulse rounded-md bg-light-surface-container-low border border-light-outline-variant" />}>
                  <NaturalLanguageQueryInput
                    toast={toast}
                    onApplyPlan={(parsed) => {
                      if (parsed.from) setFrom(parsed.from)
                      if (parsed.to) setTo(parsed.to)
                      if (parsed.date) setDate(parsed.date)
                      if (parsed.passengers) setTravellers(String(parsed.passengers))
                      if (parsed.transportMode) setTransportMode(parsed.transportMode)
                    }}
                  />
                </Suspense>
              </div>
            </div>
          </div>

          {/* Popular Routes Chips */}
          <div className="mt-gutter-md flex flex-wrap items-center justify-center gap-gutter-sm max-w-4xl tv:max-w-6xl">
            <span className="font-label text-label-sm tv:text-label-md text-light-on-surface-variant uppercase">Popular routes:</span>
            {popularCorridors.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => handleQuickRoute(c)}
                className="inline-flex items-center gap-gutter-xs px-3.5 py-1.5 min-h-[36px] tv:min-h-[44px] rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-md tv:text-label-lg hover:border-light-primary hover:bg-light-secondary-container hover:text-light-on-secondary-container transition-colors duration-state-change cursor-pointer"
              >
                <span>{c.label}</span>
              </button>
            ))}
          </div>

        </div>
      </section>

      {/* 2. WORKSPACE CONTENT */}
      <div className="max-w-[1200px] tv:max-w-[1600px] mx-auto px-gutter-md md:px-page-margin py-gutter-xl pb-28 md:pb-12 flex flex-col gap-gutter-xl">

        {/* How Route Recovery Works in 3 Steps */}
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg md:p-gutter-xl tv:p-10">
          <div className="mb-gutter-lg">
            <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface mb-gutter-xs">
              How Route Recovery Works in 3 Steps
            </h2>
            <p className="text-body-md tv:text-body-lg text-light-on-surface-variant">
              When direct tickets are waitlisted, TravelMate finds reliable 1-transfer routes through major regional junctions.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md tv:gap-gutter-lg items-stretch">
            <article className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md tv:p-gutter-lg flex flex-col gap-gutter-sm h-full">
              <div className="flex items-center gap-gutter-sm">
                <span className="inline-flex items-center justify-center w-7 h-7 tv:w-9 tv:h-9 rounded-sm bg-light-primary text-light-on-primary font-semibold text-label-md tv:text-title-md tabular-nums">1</span>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Check Live Seat &amp; Waitlist</h3>
              </div>
              <p className="text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
                Enter your travel stations. The system queries direct trains, buses, and flights across all operators.
              </p>
            </article>

            <article className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md tv:p-gutter-lg flex flex-col gap-gutter-sm h-full">
              <div className="flex items-center gap-gutter-sm">
                <span className="inline-flex items-center justify-center w-7 h-7 tv:w-9 tv:h-9 rounded-sm bg-light-primary text-light-on-primary font-semibold text-label-md tv:text-title-md tabular-nums">2</span>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Bypass Waitlists via Hubs</h3>
              </div>
              <p className="text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
                If direct tickets are waitlisted, our engine finds 1-transfer split routes via verified regional junction hubs with buffer rules.
              </p>
            </article>

            <article className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md tv:p-gutter-lg flex flex-col gap-gutter-sm h-full">
              <div className="flex items-center gap-gutter-sm">
                <span className="inline-flex items-center justify-center w-7 h-7 tv:w-9 tv:h-9 rounded-sm bg-light-primary text-light-on-primary font-semibold text-label-md tv:text-title-md tabular-nums">3</span>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Book with Clear Proof</h3>
              </div>
              <p className="text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
                Compare Budget, Balanced, and Fastest tiers. Tap direct pre-filled links to book officially on verified portals.
              </p>
            </article>
          </div>
        </div>

        {/* Direct Route Unavailable Explainer */}
        <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg md:p-gutter-xl tv:p-10">
          <div className="mb-gutter-lg">
            <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface mb-gutter-xs">
              Direct route unavailable? Here is what TravelMate builds for you
            </h2>
            <p className="text-body-md tv:text-body-lg text-light-on-surface-variant">
              Every multi-leg suggestion includes generous layover slack so a minor delay will not break your trip.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md tv:gap-gutter-lg items-stretch">
            <article className="border border-light-outline-variant rounded-md p-gutter-md tv:p-gutter-lg bg-light-surface-container-lowest flex flex-col justify-between gap-gutter-sm h-full">
              <div className="flex flex-col gap-gutter-sm">
                <span className="inline-flex items-center gap-gutter-xs self-start px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-md">
                  <TrainFront size={15} aria-hidden="true" />
                  <span>Train + Train</span>
                </span>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Station Hopper Quota Hack</h3>
                <p className="text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
                  Connect two high-frequency express trains at an intermediate junction with a verified connection buffer.
                </p>
              </div>
              <div className="pt-gutter-sm border-t border-light-outline-variant font-semibold tabular-nums text-label-md text-light-primary">
                Min buffer: 90 mins
              </div>
            </article>

            <article className="border border-light-outline-variant rounded-md p-gutter-md tv:p-gutter-lg bg-light-surface-container-lowest flex flex-col justify-between gap-gutter-sm h-full">
              <div className="flex flex-col gap-gutter-sm">
                <span className="inline-flex items-center gap-gutter-xs self-start px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-md">
                  <BusFront size={15} aria-hidden="true" />
                  <span>Train + AC Bus</span>
                </span>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Rail to Intercity Bus</h3>
                <p className="text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
                  Take an express train to a regional hub, followed by an inter-state AC Volvo with 105+ min transfer guidance.
                </p>
              </div>
              <div className="pt-gutter-sm border-t border-light-outline-variant font-semibold tabular-nums text-label-md text-warning">
                Min buffer: 105 mins
              </div>
            </article>

            <article className="border border-light-outline-variant rounded-md p-gutter-md tv:p-gutter-lg bg-light-surface-container-lowest flex flex-col justify-between gap-gutter-sm h-full">
              <div className="flex flex-col gap-gutter-sm">
                <span className="inline-flex items-center gap-gutter-xs self-start px-2.5 py-1 rounded-full bg-info-container text-on-info-container font-label text-label-md">
                  <Plane size={15} aria-hidden="true" />
                  <span>Train + Flight</span>
                </span>
                <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Feeder Rail to Airport</h3>
                <p className="text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
                  Fast feeder train to a major metropolitan airport with 210+ min check-in slack, followed by non-stop domestic flight.
                </p>
              </div>
              <div className="pt-gutter-sm border-t border-light-outline-variant font-semibold tabular-nums text-label-md text-info">
                Min buffer: 210 mins
              </div>
            </article>
          </div>
        </div>

        {/* Data Honesty Disclosure */}
        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-3 text-body-md tv:text-body-lg text-light-on-surface-variant">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-light-primary shrink-0" aria-hidden="true" />
            <span>Open GTFS timetable data + live provider feeds where available · No scraping · Zero credentials collected</span>
          </div>
          <div className="flex items-center gap-3 font-label text-label-md text-light-on-surface">
            <span>Direct official links</span>
            <span aria-hidden="true">·</span>
            <span>100% local storage</span>
          </div>
        </div>

      </div>

      {/* PNR Modal */}
      {showPnrModal && (
        <Suspense fallback={null}>
          <PnrPredictorModal open={showPnrModal} onClose={() => setShowPnrModal(false)} />
        </Suspense>
      )}

      {/* Persistent Mobile Bottom Navigation */}
      <MobileBottomNav />
    </div>
  )
}
