import { useEffect, useState } from 'react'
import { X, Minus, Plus, Users, Shield, Award } from 'lucide-react'

const classes = [
  { id: 'ALL', label: 'All Classes', badge: 'Any' },
  { id: 'SL', label: 'Sleeper', badge: 'SL' },
  { id: '3A', label: '3rd AC', badge: '3A' },
  { id: '2A', label: '2nd AC', badge: '2A' },
  { id: '1A', label: '1st AC', badge: '1A' },
  { id: 'CC', label: 'Chair Car', badge: 'CC' }
]

const quotas = [
  { id: 'GN', label: 'General', desc: 'Standard reservation' },
  { id: 'TQ', label: 'Tatkal', desc: 'Urgent next-day booking' },
  { id: 'LD', label: 'Ladies', desc: 'Female passenger quota' },
  { id: 'SS', label: 'Senior Citizen', desc: 'Lower berth priority (60+ yrs)' }
]

export default function PassengerBottomSheet({
  isOpen,
  onClose,
  initialPassengers = 1,
  initialClass = 'ALL',
  initialQuota = 'GN',
  onApply
}) {
  const [passengers, setPassengers] = useState(Number(initialPassengers) || 1)
  const [travelClass, setTravelClass] = useState(initialClass)
  const [quota, setQuota] = useState(initialQuota)

  useEffect(() => {
    if (isOpen) {
      setPassengers(Number(initialPassengers) || 1)
      setTravelClass(initialClass)
      setQuota(initialQuota)
    }
  }, [isOpen, initialPassengers, initialClass, initialQuota])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      window.addEventListener('keydown', handleKeyDown)
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  function increment() {
    setPassengers(prev => Math.min(6, prev + 1))
  }

  function decrement() {
    setPassengers(prev => Math.max(1, prev - 1))
  }

  function handleSave() {
    onApply?.({
      passengers,
      travelClass,
      quota
    })
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="passenger-sheet-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs transition-opacity duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-lg bg-white rounded-t-3xl shadow-2xl p-5 pb-8 space-y-6 max-h-[85vh] overflow-y-auto animate-in slide-in-from-bottom duration-250">
        
        {/* Handle bar & Header */}
        <div>
          <div className="w-12 h-1.5 bg-gray-300 rounded-full mx-auto mb-3" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={20} className="text-[#22A447]" />
              <h2 id="passenger-sheet-title" className="text-lg font-bold text-gray-900">
                Travellers & Travel Preferences
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close travellers sheet"
              className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 transition cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 1. Passenger Stepper */}
        <div className="bg-gray-50/80 border border-gray-200/80 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-sm font-bold text-gray-900">Number of Passengers</div>
            <div className="text-xs text-gray-500 mt-0.5">Maximum 6 passengers per booking</div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={decrement}
              disabled={passengers <= 1}
              aria-label="Decrease passenger count"
              className="w-10 h-10 rounded-full border border-gray-300 bg-white flex items-center justify-center text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-100 active:scale-95 transition shadow-2xs cursor-pointer"
            >
              <Minus size={16} />
            </button>
            <span className="w-6 text-center text-xl font-black text-gray-900 tabular">
              {passengers}
            </span>
            <button
              type="button"
              onClick={increment}
              disabled={passengers >= 6}
              aria-label="Increase passenger count"
              className="w-10 h-10 rounded-full border border-gray-300 bg-white flex items-center justify-center text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-100 active:scale-95 transition shadow-2xs cursor-pointer"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        {/* 2. Travel Class Pills */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
            <Award size={14} className="text-gray-400" />
            <span>Travel Class</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {classes.map((cls) => {
              const active = travelClass === cls.id
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => setTravelClass(cls.id)}
                  className={[
                    'p-2.5 rounded-xl border text-left transition select-none cursor-pointer',
                    active
                      ? 'border-[#22A447] bg-[#EDF7F0] text-[#137333] shadow-xs ring-1 ring-[#22A447]'
                      : 'border-gray-200 bg-white text-gray-800 hover:border-gray-300'
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">{cls.badge}</span>
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-[#22A447]" />}
                  </div>
                  <div className="text-[11px] text-gray-500 truncate mt-0.5">{cls.label}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* 3. Quota Selection */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
            <Shield size={14} className="text-gray-400" />
            <span>Booking Quota</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {quotas.map((q) => {
              const active = quota === q.id
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setQuota(q.id)}
                  className={[
                    'p-2.5 rounded-xl border text-left transition select-none cursor-pointer',
                    active
                      ? 'border-[#22A447] bg-[#EDF7F0] text-[#137333] shadow-xs ring-1 ring-[#22A447]'
                      : 'border-gray-200 bg-white text-gray-800 hover:border-gray-300'
                  ].join(' ')}
                >
                  <div className="text-xs font-bold">{q.label}</div>
                  <div className="text-[10px] text-gray-500 truncate mt-0.5">{q.desc}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Apply CTA */}
        <button
          type="button"
          onClick={handleSave}
          className="w-full h-12 bg-[#22A447] hover:bg-[#1B8338] active:bg-[#166C2E] text-white font-bold rounded-xl shadow-md shadow-[#22A447]/20 flex items-center justify-center transition cursor-pointer text-sm"
        >
          Apply Preferences
        </button>
      </div>
    </div>
  )
}
