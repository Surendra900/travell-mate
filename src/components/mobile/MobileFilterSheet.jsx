import { useState, useEffect } from 'react'
import { SlidersHorizontal, X, Check, ArrowUpDown, Clock, Sun, Moon, Sunrise, Sunset } from 'lucide-react'

export default function MobileFilterSheet({
  sortBy = 'departure',
  onSortChange,
  filters = {},
  onFilterChange,
  onReset
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [localFilters, setLocalFilters] = useState(filters)

  useEffect(() => {
    setLocalFilters(filters)
  }, [filters])

  const activeFilterCount = Object.values(filters).filter(Boolean).length

  function toggleChip(key, value) {
    onFilterChange?.({
      ...filters,
      [key]: filters[key] === value ? null : value
    })
  }

  function handleApply() {
    onFilterChange?.(localFilters)
    setIsOpen(false)
  }

  return (
    <>
      {/* 1. Sticky Quick Filter Carousel */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200/90 py-2.5 px-4 overflow-x-auto no-scrollbar flex items-center gap-2 shadow-2xs">
        {/* All Filters Button */}
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={[
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition shrink-0 select-none cursor-pointer',
            activeFilterCount > 0
              ? 'bg-[#EDF7F0] text-[#137333] border-[#22A447]'
              : 'bg-gray-100 text-gray-700 border-gray-300 hover:bg-gray-200'
          ].join(' ')}
        >
          <SlidersHorizontal size={13} />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="w-4 h-4 rounded-full bg-[#22A447] text-white text-[10px] flex items-center justify-center font-bold">
              {activeFilterCount}
            </span>
          )}
        </button>

        {/* Quick Sort: Cheapest */}
        <button
          type="button"
          onClick={() => onSortChange?.(sortBy === 'price' ? 'departure' : 'price')}
          className={[
            'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border transition shrink-0 select-none cursor-pointer',
            sortBy === 'price'
              ? 'bg-[#EDF7F0] text-[#137333] border-[#22A447] font-bold'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          ].join(' ')}
        >
          <ArrowUpDown size={12} />
          <span>Cheapest</span>
        </button>

        {/* Quick Sort: Fastest */}
        <button
          type="button"
          onClick={() => onSortChange?.(sortBy === 'duration' ? 'departure' : 'duration')}
          className={[
            'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border transition shrink-0 select-none cursor-pointer',
            sortBy === 'duration'
              ? 'bg-[#EDF7F0] text-[#137333] border-[#22A447] font-bold'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          ].join(' ')}
        >
          <Clock size={12} />
          <span>Fastest</span>
        </button>

        {/* Quick Filter: AC Only */}
        <button
          type="button"
          onClick={() => toggleChip('acOnly', true)}
          className={[
            'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border transition shrink-0 select-none cursor-pointer',
            filters.acOnly
              ? 'bg-[#EDF7F0] text-[#137333] border-[#22A447] font-bold'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          ].join(' ')}
        >
          <span>AC Only</span>
        </button>

        {/* Quick Filter: Confirmed Only */}
        <button
          type="button"
          onClick={() => toggleChip('confirmedOnly', true)}
          className={[
            'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border transition shrink-0 select-none cursor-pointer',
            filters.confirmedOnly
              ? 'bg-[#EDF7F0] text-[#137333] border-[#22A447] font-bold'
              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          ].join(' ')}
        >
          <span>Confirmed Only</span>
        </button>
      </div>

      {/* 2. Full Filters Bottom Sheet Modal */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="filter-sheet-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs transition-opacity"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false)
          }}
        >
          <div className="w-full max-w-lg bg-white rounded-t-3xl shadow-2xl p-5 pb-8 space-y-5 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-200">
            {/* Header */}
            <div>
              <div className="w-12 h-1.5 bg-gray-300 rounded-full mx-auto mb-3" />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={18} className="text-[#22A447]" />
                  <h2 id="filter-sheet-title" className="text-lg font-bold text-gray-900">
                    Filter & Refine Results
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close filters"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Departure Time Slots */}
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500 block">
                Departure Time Window
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'morning', label: 'Early Morning', time: 'Before 6 AM', icon: Sunrise },
                  { id: 'day', label: 'Morning / Noon', time: '6 AM - 12 PM', icon: Sun },
                  { id: 'evening', label: 'Afternoon / Eve', time: '12 PM - 6 PM', icon: Sunset },
                  { id: 'night', label: 'Night Owl', time: 'After 6 PM', icon: Moon }
                ].map((slot) => {
                  const SlotIcon = slot.icon
                  const active = localFilters.timeSlot === slot.id
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() =>
                        setLocalFilters(prev => ({
                          ...prev,
                          timeSlot: active ? null : slot.id
                        }))
                      }
                      className={[
                        'p-3 rounded-xl border text-left transition cursor-pointer',
                        active
                          ? 'border-[#22A447] bg-[#EDF7F0] text-[#137333] ring-1 ring-[#22A447]'
                          : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <SlotIcon size={14} className={active ? 'text-[#22A447]' : 'text-gray-400'} />
                        {active && <Check size={14} className="text-[#22A447]" />}
                      </div>
                      <div className="text-xs font-bold">{slot.label}</div>
                      <div className="text-[10px] text-gray-500">{slot.time}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Checkbox Toggles */}
            <div className="space-y-3 pt-2 border-t border-gray-100">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-500 block">
                Preferences
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-gray-900">AC Coaches Only</div>
                  <div className="text-xs text-gray-500">Show only 1A, 2A, 3A, 3E, and CC</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(localFilters.acOnly)}
                  onChange={(e) =>
                    setLocalFilters(prev => ({ ...prev, acOnly: e.target.checked }))
                  }
                  className="w-5 h-5 rounded text-[#22A447] focus:ring-[#22A447] border-gray-300"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50/50 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-gray-900">Confirmed Seats Only</div>
                  <div className="text-xs text-gray-500">Hide waitlisted and regret options</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(localFilters.confirmedOnly)}
                  onChange={(e) =>
                    setLocalFilters(prev => ({ ...prev, confirmedOnly: e.target.checked }))
                  }
                  className="w-5 h-5 rounded text-[#22A447] focus:ring-[#22A447] border-gray-300"
                />
              </label>
            </div>

            {/* Footer Action Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setLocalFilters({})
                  onReset?.()
                  setIsOpen(false)
                }}
                className="flex-1 h-12 rounded-xl border border-gray-300 text-gray-700 font-bold text-sm hover:bg-gray-100 transition cursor-pointer"
              >
                Reset All
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="flex-1 h-12 rounded-xl bg-[#22A447] hover:bg-[#1B8338] text-white font-bold text-sm shadow-md transition cursor-pointer"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
