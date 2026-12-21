import { useState } from 'react'
import {
  MapPin,
  ArrowUpDown,
  Calendar,
  Users,
  Search,
  Sparkles,
  TrainFront,
  BusFront,
  Plane,
  ChevronRight
} from 'lucide-react'
import StationAutocomplete from '../StationAutocomplete'
import PassengerBottomSheet from './PassengerBottomSheet'
import { localDateIso } from '../../utils/date'

const modes = [
  { id: 'Multimodal', label: 'All', icon: Sparkles },
  { id: 'Train', label: 'Trains', icon: TrainFront },
  { id: 'Bus', label: 'Buses', icon: BusFront },
  { id: 'Flight', label: 'Flights', icon: Plane }
]

export default function MobileSearchCard({
  from,
  setFrom,
  to,
  setTo,
  date,
  setDate,
  transportMode,
  setTransportMode,
  travellers,
  setTravellers,
  travelClass = 'ALL',
  setTravelClass,
  quota = 'GN',
  setQuota,
  travelTonight,
  setTravelTonight,
  onSearch,
  onSwap
}) {
  const [isPassengerSheetOpen, setIsPassengerSheetOpen] = useState(false)

  function setDateOffset(days) {
    const d = new Date()
    d.setDate(d.getDate() + days)
    setDate(d.toISOString().split('T')[0])
  }

  // Format date display (e.g. "Mon, 01 Dec")
  let formattedDate = date
  try {
    const d = new Date(date + 'T00:00:00')
    formattedDate = d.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short'
    })
  } catch {
    formattedDate = date
  }

  const travellerLabel = `${travellers} ${Number(travellers) === 1 ? 'Traveller' : 'Travellers'}${
    travelClass && travelClass !== 'ALL' ? ` · ${travelClass}` : ''
  }${quota && quota !== 'GN' ? ` · ${quota}` : ''}`

  return (
    <div className="w-full space-y-3">
      {/* 1. Mode Switcher (Segmented Control) */}
      <div
        className="grid grid-cols-4 bg-gray-100/90 p-1 rounded-xl gap-1 w-full border border-gray-200/80 shadow-2xs"
        role="tablist"
        aria-label="Transport Mode Selection"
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
                'flex items-center justify-center gap-1.5 py-2 px-1 rounded-lg text-xs font-semibold transition-all select-none cursor-pointer',
                active
                  ? 'bg-white text-[#15803D] shadow-xs font-bold'
                  : 'text-gray-700 hover:text-gray-900'
              ].join(' ')}
            >
              <Icon size={14} className={active ? 'text-[#15803D]' : 'text-gray-600'} />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {/* 2. Main Search Card */}
      <div className="bg-white rounded-2xl border border-gray-300 shadow-sm overflow-visible relative">
        
        {/* Origin (From) */}
        <div className="p-3.5 pr-14 relative border-b border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <label
              htmlFor="mobile-from-input"
              className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block"
            >
              From Station or City
            </label>
          </div>
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-gray-400 shrink-0 pointer-events-none" />
            <div className="flex-1 min-w-0">
              <StationAutocomplete
                id="mobile-from-input"
                label=""
                flat
                hideIcon
                value={from}
                onChange={setFrom}
                mode={transportMode === 'Flight' ? 'Flight' : 'Train'}
                placeholder="Station code or city (e.g. NDLS)"
              />
            </div>
          </div>
        </div>

        {/* Floating Swap Button centered on divider */}
        <button
          type="button"
          onClick={onSwap}
          aria-label="Swap departure and destination stations"
          className="absolute right-3 top-[84px] -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white border border-gray-300 shadow-md flex items-center justify-center text-gray-700 hover:text-[#15803D] hover:border-[#15803D] active:scale-95 transition-transform cursor-pointer"
        >
          <ArrowUpDown size={15} className="text-[#15803D]" />
        </button>

        {/* Destination (To) */}
        <div className="p-3.5 pr-14 relative border-b border-gray-100">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            <label
              htmlFor="mobile-to-input"
              className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block"
            >
              To Destination
            </label>
          </div>
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-gray-400 shrink-0 pointer-events-none" />
            <div className="flex-1 min-w-0">
              <StationAutocomplete
                id="mobile-to-input"
                label=""
                flat
                hideIcon
                value={to}
                onChange={setTo}
                mode={transportMode === 'Flight' ? 'Flight' : 'Train'}
                placeholder="Station code or city (e.g. PNBE)"
              />
            </div>
          </div>
        </div>

        {/* Departure Date & Quick Chips */}
        <div className="p-3.5 border-b border-gray-100 flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0 relative">
            <label htmlFor="mobile-travel-date" className="text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Calendar size={12} className="text-gray-500" />
              <span>Departure Date</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="mobile-travel-date"
                aria-label="Departure Date"
                type="date"
                value={date}
                min={localDateIso()}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] text-base font-bold text-gray-900 bg-transparent outline-none cursor-pointer"
              />
            </div>
          </div>

          {/* Quick Date Chips (Today, Tomorrow) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDateOffset(0)}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 active:bg-emerald-50 active:text-[#22A447] active:border-emerald-200 transition cursor-pointer select-none"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDateOffset(1)}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 active:bg-emerald-50 active:text-[#22A447] active:border-emerald-200 transition cursor-pointer select-none"
            >
              Tomorrow
            </button>
          </div>
        </div>

        {/* Travellers & Preferences Row */}
        <button
          type="button"
          onClick={() => setIsPassengerSheetOpen(true)}
          className="w-full p-3.5 flex items-center justify-between text-left hover:bg-gray-50/60 active:bg-gray-100 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Users size={18} className="text-gray-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">
                Travellers & Class
              </div>
              <div className="text-sm font-bold text-gray-900 truncate">
                {travellerLabel}
              </div>
            </div>
          </div>
          <ChevronRight size={18} className="text-gray-400 shrink-0" />
        </button>
      </div>

      {/* 3. Travel Tonight Quick Checkbox */}
      <div className="flex items-center justify-between px-1">
        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={travelTonight}
            onChange={(e) => setTravelTonight(e.target.checked)}
            className="w-4 h-4 rounded text-[#22A447] focus:ring-[#22A447] border-gray-300"
          />
          <span className="text-xs font-medium text-gray-700">
            Need to travel tonight? <span className="text-emerald-700 font-bold">(12h Urgent)</span>
          </span>
        </label>
      </div>

      {/* 4. Full-Width Primary Search CTA */}
      <button
        type="button"
        onClick={onSearch}
        className="w-full h-12 bg-[#15803D] hover:bg-[#166534] active:bg-[#14532D] text-white font-bold text-base rounded-xl shadow-md shadow-[#15803D]/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99]"
      >
        <Search size={18} className="stroke-[2.5]" />
        <span>SEARCH {transportMode === 'Multimodal' ? 'ROUTES' : transportMode.toUpperCase()}</span>
      </button>

      {/* Passenger & Preferences Bottom Sheet */}
      <PassengerBottomSheet
        isOpen={isPassengerSheetOpen}
        onClose={() => setIsPassengerSheetOpen(false)}
        initialPassengers={travellers}
        initialClass={travelClass}
        initialQuota={quota}
        onApply={(data) => {
          setTravellers(String(data.passengers))
          setTravelClass?.(data.travelClass)
          setQuota?.(data.quota)
        }}
      />
    </div>
  )
}
