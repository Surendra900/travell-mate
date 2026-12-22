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
      {/* 1. Mode Switcher (Stitch Pill Control) */}
      <div
        className="grid grid-cols-4 bg-light-surface-container p-1 rounded-full gap-1 w-full border border-light-outline-variant"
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
                'flex items-center justify-center gap-1 py-2 px-1 min-h-[40px] rounded-full font-label text-label-md transition-colors duration-state-change select-none cursor-pointer',
                active
                  ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              ].join(' ')}
            >
              <Icon size={14} className={active ? 'text-light-primary' : 'text-light-on-surface-variant'} aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {/* 2. Main Search Card */}
      <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant shadow-sm overflow-visible relative">
        
        {/* Origin (From) */}
        <div className="p-3 pr-14 relative border-b border-light-outline-variant/60">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-light-primary" />
            <label
              htmlFor="mobile-from-input"
              className="font-label text-label-sm text-light-on-surface-variant uppercase block"
            >
              From Station or City
            </label>
          </div>
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-light-primary shrink-0 pointer-events-none" aria-hidden="true" />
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
          className="absolute right-3 top-[78px] -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-center text-light-on-surface hover:text-light-primary hover:border-light-primary active:scale-95 transition cursor-pointer"
        >
          <ArrowUpDown size={15} className="text-light-primary" />
        </button>

        {/* Destination (To) */}
        <div className="p-3 pr-14 relative border-b border-light-outline-variant/60">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-light-error" />
            <label
              htmlFor="mobile-to-input"
              className="font-label text-label-sm text-light-on-surface-variant uppercase block"
            >
              To Destination
            </label>
          </div>
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-light-error shrink-0 pointer-events-none" aria-hidden="true" />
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
        <div className="p-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-3">
          <div
            className="flex-1 min-w-0 relative cursor-pointer"
            onClick={() => {
              const el = document.getElementById('mobile-travel-date')
              if (el) {
                try { el.showPicker?.() } catch {}
                el.focus()
              }
            }}
          >
            <label htmlFor="mobile-travel-date" className="font-label text-label-sm text-light-on-surface-variant uppercase mb-0.5 flex items-center gap-1.5 cursor-pointer">
              <Calendar size={12} className="text-light-on-surface-variant" aria-hidden="true" />
              <span>Departure Date</span>
            </label>
            <div className="relative flex items-center gap-2">
              <input
                id="mobile-travel-date"
                aria-label="Departure Date"
                type="date"
                value={date}
                min={localDateIso()}
                onClick={(e) => { try { e.currentTarget.showPicker?.() } catch {} }}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] text-base font-semibold text-light-on-surface bg-transparent outline-none tabular-nums cursor-pointer"
              />
            </div>
          </div>

          {/* Quick Date Chips (Today, Tomorrow) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDateOffset(0)}
              className="px-3 py-1.5 min-h-[36px] text-label-md font-semibold rounded-sm border border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:border-light-primary transition cursor-pointer select-none"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDateOffset(1)}
              className="px-3 py-1.5 min-h-[36px] text-label-md font-semibold rounded-sm border border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:border-light-primary transition cursor-pointer select-none"
            >
              Tomorrow
            </button>
          </div>
        </div>

        {/* Travellers & Preferences Row */}
        <button
          type="button"
          onClick={() => setIsPassengerSheetOpen(true)}
          className="w-full p-3.5 min-h-[52px] flex items-center justify-between text-left hover:bg-light-surface-container-low transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Users size={18} className="text-light-on-surface-variant shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-label text-label-sm text-light-on-surface-variant uppercase">
                Travellers &amp; Class
              </div>
              <div className="text-body-md font-semibold text-light-on-surface truncate">
                {travellerLabel}
              </div>
            </div>
          </div>
          <ChevronRight size={18} className="text-light-outline shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* 3. Travel Tonight Quick Checkbox */}
      <div className="flex items-center justify-between px-1">
        <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-[44px]">
          <input
            type="checkbox"
            checked={travelTonight}
            onChange={(e) => setTravelTonight(e.target.checked)}
            className="w-4 h-4 rounded-sm accent-light-primary border-light-outline-variant"
          />
          <span className="text-body-md text-light-on-surface">
            Need to travel tonight? <span className="text-light-primary font-semibold">(12h Urgent)</span>
          </span>
        </label>
      </div>

      {/* 4. Full-Width Primary Search CTA */}
      <button
        type="button"
        onClick={onSearch}
        className="w-full min-h-[48px] bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-title-md rounded-md shadow-sm flex items-center justify-center gap-2 transition-colors duration-state-change cursor-pointer active:scale-[0.99]"
      >
        <Search size={18} aria-hidden="true" />
        <span>Search {transportMode === 'Multimodal' ? 'Routes' : transportMode}</span>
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
