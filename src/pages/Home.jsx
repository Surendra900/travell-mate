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
    <div className="min-h-screen bg-[#F4F5F7] text-[#1F2937]">

      {/* 1. HERO & SEARCH SECTION (Pure White, Centered ConfirmTkt-Style Layout) */}
      <section className="bg-white border-b border-gray-200 pt-8 pb-7 sm:pt-14 sm:pb-10 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto">
          
          {/* Centered Heading & Subtitle */}
          <div className="text-center space-y-2 mb-6">
            <h1 className="text-2xl sm:text-4xl font-extrabold text-black tracking-tight leading-tight">
              Find a way forward when direct trains are waitlisted
            </h1>
            <p className="text-gray-600 text-xs sm:text-base font-normal max-w-2xl mx-auto">
              Route Recovery Engine • When direct tickets are sold out or waitlisted
            </p>
          </div>

          {/* Mobile Search Card (< 768px: Above-the-fold stacked layout with circular swap & steppers) */}
          <div className="block md:hidden mb-4">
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

          {/* Desktop Search Card (>= 768px: Centered Mode Switcher + Unified Flat Search Bar) */}
          <div className="hidden md:block">
            {/* Centered Mode Selector Tabs */}
            <div className="flex justify-center mb-6">
              <div
                className="inline-flex items-center rounded-xl border border-gray-200 bg-gray-100/90 p-1 text-[13px] font-medium shadow-2xs"
                role="tablist"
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
                        'flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all select-none cursor-pointer',
                        active
                          ? 'bg-white text-[#15803D] font-bold shadow-xs'
                          : 'text-gray-600 hover:text-gray-900 font-medium'
                      ].join(' ')}
                    >
                      <Icon size={14} className={active ? 'text-[#15803D]' : 'text-gray-500'} />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Unified Flat Search Bar (ConfirmTkt Style) */}
            <form
              onSubmit={handleSearch}
              className="bg-white border border-gray-300 rounded-xl shadow-[0_4px_16px_rgba(0,0,0,0.06)] min-h-[76px] flex relative items-stretch divide-x divide-gray-200"
            >
              {/* Cell 1: From Station */}
              <div className="relative flex-1 px-4 py-3 flex items-center gap-3 pr-8 min-w-0">
                <MapPin size={20} className="text-gray-400 shrink-0 pointer-events-none" />
                <div className="flex-1 min-w-0">
                  <label htmlFor="home-from-input" className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider leading-none mb-1">
                    From
                  </label>
                  <StationAutocomplete
                    id="home-from-input"
                    label=""
                    flat
                    hideIcon
                    value={from}
                    onChange={setFrom}
                    placeholder="Station code or city (e.g. SBC, NDLS)"
                  />
                </div>

                {/* Swap Button: Centered ON the divider between From and To */}
                <button
                  type="button"
                  onClick={handleSwap}
                  title="Swap Origin and Destination"
                  aria-label="Swap departure and destination stations"
                  className="flex items-center justify-center w-8 h-8 rounded-full bg-white border border-gray-300 shadow-sm text-gray-600 hover:text-[#15803D] hover:border-[#15803D] hover:scale-105 transition absolute right-0 top-1/2 translate-x-1/2 -translate-y-1/2 z-20 cursor-pointer"
                >
                  <ArrowLeftRight size={14} className="stroke-[2.2]" />
                </button>
              </div>

              {/* Cell 2: To Station */}
              <div className="relative flex-1 px-4 py-3 flex items-center gap-3 pl-8 pr-4 min-w-0">
                <MapPin size={20} className="text-gray-400 shrink-0 pointer-events-none" />
                <div className="flex-1 min-w-0">
                  <label htmlFor="home-to-input" className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider leading-none mb-1">
                    To
                  </label>
                  <StationAutocomplete
                    id="home-to-input"
                    label=""
                    flat
                    hideIcon
                    value={to}
                    onChange={setTo}
                    placeholder="Station code or city (e.g. SC, PNBE)"
                  />
                </div>
              </div>

              {/* Cell 3: Departure Date + Quick Day Buttons */}
              <div className="w-80 xl:w-[340px] px-4 py-3 flex items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-2 min-w-[155px] flex-1">
                  <Calendar size={20} className="text-gray-400 shrink-0 pointer-events-none" />
                  <div className="min-w-0 flex-1">
                    <label htmlFor="home-travel-date" className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider leading-none mb-1">
                      Departure Date
                    </label>
                    <input
                      id="home-travel-date"
                      type="date"
                      value={date}
                      min={localDateIso()}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full text-[15px] sm:text-[16px] font-bold text-gray-900 outline-none bg-transparent tabular cursor-pointer"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDateOffset(0)}
                    className="px-2.5 py-1 text-[11px] font-bold border border-gray-200 rounded-md bg-gray-50 hover:bg-gray-100 text-gray-700 transition cursor-pointer select-none"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setDateOffset(1)}
                    className="px-2.5 py-1 text-[11px] font-bold border border-gray-200 rounded-md bg-gray-50 hover:bg-gray-100 text-gray-700 transition cursor-pointer select-none"
                  >
                    Tmrw
                  </button>
                </div>
              </div>

              {/* Cell 4: Solid ConfirmTkt Green SEARCH Button */}
              <button
                type="submit"
                data-testid="home-search-btn"
                className="w-36 bg-[#15803D] hover:bg-[#166534] text-white font-bold text-[15px] tracking-wider rounded-r-xl flex items-center justify-center gap-2 transition cursor-pointer select-none shadow-xs shrink-0"
              >
                <Search size={17} className="stroke-[2.5]" />
                <span>SEARCH</span>
              </button>
            </form>
          </div>

          {/* Quick Options Row */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-600">
            <div className="flex items-center gap-3">
              <label className="hidden md:flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={travelTonight}
                  onChange={(e) => setTravelTonight(e.target.checked)}
                  className="accent-[#15803D] w-3.5 h-3.5 rounded"
                />
                <span className="font-medium text-gray-800">Need to travel tonight? (12h)</span>
              </label>

              <span className="hidden md:inline text-gray-300">|</span>

              <button
                type="button"
                onClick={() => setShowPnrModal(true)}
                className="text-gray-700 hover:text-[#15803D] font-semibold transition cursor-pointer flex items-center gap-1.5"
              >
                <CheckCircle2 size={13} className="text-[#15803D]" />
                <span>Check PNR Confirmation</span>
              </button>
            </div>

            <Link
              to="/planner?mode=tatkal"
              className="text-[#15803D] hover:underline font-semibold flex items-center gap-1.5 transition"
            >
              <Clock size={13} className="text-[#15803D]" />
              <span>Open Tatkal Live Countdown Desk</span>
            </Link>
          </div>

          {/* Smart Parse Bar */}
          <div className="mt-5 min-h-[56px]">
            <Suspense fallback={<div className="h-[54px] animate-pulse rounded-xl bg-gray-50 border border-gray-200" />}>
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

          {/* High-Traffic Corridors Quick Buttons */}
          <div className="mt-5 pt-3.5 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
            <span className="text-gray-500 font-semibold text-[11px] uppercase tracking-wider shrink-0">Popular Routes:</span>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {popularCorridors.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => handleQuickRoute(c)}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-700 font-medium transition text-xs flex items-center gap-1 cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
                >
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

        </div>
      </section>

      {/* 2. WORKSPACE CONTENT (Clean flat cards matching ConfirmTkt / redBus) */}
      <div className="max-w-4xl mx-auto px-4 py-8 pb-24 md:pb-8 space-y-6">

        {/* How Route Recovery Works in 3 Steps */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
          <div className="pb-3 border-b border-gray-100 mb-4">
            <h2 className="text-[14px] font-bold text-gray-900 uppercase tracking-wide">
              How Route Recovery Works in 3 Steps
            </h2>
            <p className="text-[12px] text-gray-500 mt-0.5">
              Algorithmically recovers broken transit journeys through regional junction hubs when direct tickets are waitlisted.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/70">
              <span className="w-6 h-6 rounded-md bg-[#15803D] text-white flex items-center justify-center font-bold text-xs mb-2 shadow-2xs">1</span>
              <h3 className="text-[13px] font-bold text-gray-900 mb-1">Check Live Seat & Waitlist</h3>
              <p className="text-[12px] text-gray-600 leading-relaxed">
                Enter your travel stations. The system queries direct trains, buses, and flights across all operators.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/70">
              <span className="w-6 h-6 rounded-md bg-[#15803D] text-white flex items-center justify-center font-bold text-xs mb-2 shadow-2xs">2</span>
              <h3 className="text-[13px] font-bold text-gray-900 mb-1">Bypass Waitlists via Hubs</h3>
              <p className="text-[12px] text-gray-600 leading-relaxed">
                If direct tickets are waitlisted, our engine finds 1-transfer split routes via verified regional junction hubs with buffer rules.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/70">
              <span className="w-6 h-6 rounded-md bg-[#15803D] text-white flex items-center justify-center font-bold text-xs mb-2 shadow-2xs">3</span>
              <h3 className="text-[13px] font-bold text-gray-900 mb-1">Book with Clear Proof</h3>
              <p className="text-[12px] text-gray-600 leading-relaxed">
                Compare Budget, Balanced, and Fastest tiers. Tap direct pre-filled deep links to book officially on verified portals.
              </p>
            </div>
          </div>
        </div>

        {/* Direct Route Unavailable Explainer */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
          <div className="pb-3 border-b border-gray-100 mb-4">
            <h2 className="text-[14px] font-bold text-gray-900 uppercase tracking-wide">
              Direct route unavailable? Here is what TravelMate builds for you
            </h2>
            <p className="text-[12px] text-gray-500 mt-0.5">
              Intelligent multi-leg options constructed with verified connection time buffers:
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-gray-200 rounded-xl p-4 bg-white hover:border-gray-300 transition">
              <div className="flex items-center gap-1.5 text-[#15803D] font-bold text-[13px] mb-1.5">
                <TrainFront size={16} />
                <span>Train + Train</span>
              </div>
              <h3 className="text-[13px] font-bold text-gray-900 mb-1">Station Hopper Quota Hack</h3>
              <p className="text-[12px] text-gray-600 leading-relaxed">
                Connect two high-frequency express trains at an intermediate junction with verified Minimum Connection Time buffer.
              </p>
            </div>

            <div className="border border-gray-200 rounded-xl p-4 bg-white hover:border-gray-300 transition">
              <div className="flex items-center gap-1.5 text-amber-700 font-bold text-[13px] mb-1.5">
                <BusFront size={16} />
                <span>Train + AC Bus</span>
              </div>
              <h3 className="text-[13px] font-bold text-gray-900 mb-1">Rail to Intercity Bus</h3>
              <p className="text-[12px] text-gray-600 leading-relaxed">
                Take an express train to a regional hub, followed by an inter-state AC Volvo with 105+ min transfer guidance.
              </p>
            </div>

            <div className="border border-gray-200 rounded-xl p-4 bg-white hover:border-gray-300 transition">
              <div className="flex items-center gap-1.5 text-blue-700 font-bold text-[13px] mb-1.5">
                <Plane size={16} />
                <span>Train + Flight</span>
              </div>
              <h3 className="text-[13px] font-bold text-gray-900 mb-1">Feeder Rail to Airport</h3>
              <p className="text-[12px] text-gray-600 leading-relaxed">
                Fast feeder train to a major metropolitan airport with 210+ min check-in slack, followed by non-stop domestic flight.
              </p>
            </div>
          </div>
        </div>

        {/* Data Honesty Disclosure */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-gray-500 shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-[#15803D] shrink-0" />
            <span>Open GTFS timetable data + live provider feeds where available · No scraping · Zero credentials collected</span>
          </div>
          <div className="flex items-center gap-3 font-medium text-gray-600">
            <span>Direct official deep-links</span>
            <span>•</span>
            <span>100% Client-side storage</span>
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
