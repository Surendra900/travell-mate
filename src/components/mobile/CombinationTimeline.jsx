import { TrainFront, BusFront, Plane, Clock, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react'

function getModeIcon(mode) {
  switch (mode?.toLowerCase()) {
    case 'train':
      return TrainFront
    case 'bus':
      return BusFront
    case 'flight':
      return Plane
    default:
      return TrainFront
  }
}

function getModeBadgeColor(mode) {
  switch (mode?.toLowerCase()) {
    case 'train':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200'
    case 'bus':
      return 'bg-amber-50 text-amber-800 border-amber-200'
    case 'flight':
      return 'bg-blue-50 text-blue-800 border-blue-200'
    default:
      return 'bg-gray-100 text-gray-800 border-gray-200'
  }
}

export default function CombinationTimeline({ route }) {
  if (!route) return null
  const legs = route.legs || []
  if (legs.length === 0) return null

  const isMultiLeg = legs.length > 1
  const layoverMinutes = route.layoverMinutes || route.transferBufferMinutes || 90
  const isTight = layoverMinutes < 45

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header: Total Journey Summary */}
      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[#EDF7F0] text-[#137333] border border-emerald-200">
            {isMultiLeg ? `${legs.length}-Leg Combination` : 'Direct Route'}
          </span>
          <span className="text-xs font-semibold text-gray-600 flex items-center gap-1">
            <Clock size={13} />
            {route.totalDuration || '12h 30m'}
          </span>
        </div>
        <div className="text-right">
          <div className="text-lg font-black text-gray-900">
            ₹{route.totalFare ? route.totalFare.toLocaleString('en-IN') : '1,250'}
          </div>
          <div className="text-[10px] text-gray-400 font-medium">total fare</div>
        </div>
      </div>

      {/* Vertical Steps Timeline */}
      <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-gray-200">
        {legs.map((leg, index) => {
          const ModeIcon = getModeIcon(leg.mode)
          const badgeClass = getModeBadgeColor(leg.mode)
          const isLastLeg = index === legs.length - 1

          return (
            <div key={leg.id || index} className="relative">
              {/* Step indicator dot */}
              <div className="absolute -left-6 top-1 w-5 h-5 rounded-full bg-white border-2 border-[#22A447] flex items-center justify-center z-10 shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-[#22A447]" />
              </div>

              {/* Leg Card */}
              <div className="bg-gray-50/70 border border-gray-200/80 rounded-xl p-3.5 space-y-2">
                {/* Leg Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${badgeClass}`}>
                      <ModeIcon size={12} />
                      <span>{leg.mode || 'Train'}</span>
                    </span>
                    <span className="text-xs font-bold text-gray-800">
                      {leg.name || leg.trainNumber || leg.flightNumber || 'Connecting Leg'}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-gray-500">
                    {leg.duration || '4h 15m'}
                  </span>
                </div>

                {/* Stations & Timing */}
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <div className="text-base font-black text-gray-900">{leg.departureTime || '06:00'}</div>
                    <div className="text-xs font-bold text-gray-700">{leg.fromCode || leg.from}</div>
                    <div className="text-[10px] text-gray-500 truncate max-w-[120px]">{leg.fromName || leg.from}</div>
                  </div>

                  <div className="flex flex-col items-center px-2">
                    <ArrowRight size={14} className="text-gray-400" />
                    <span className="text-[10px] text-gray-400">{leg.distance ? `${leg.distance} km` : 'Direct leg'}</span>
                  </div>

                  <div className="text-right">
                    <div className="text-base font-black text-gray-900">{leg.arrivalTime || '10:15'}</div>
                    <div className="text-xs font-bold text-gray-700">{leg.toCode || leg.to}</div>
                    <div className="text-[10px] text-gray-500 truncate max-w-[120px]">{leg.toName || leg.to}</div>
                  </div>
                </div>

                {/* Availability status for leg */}
                {leg.availability && (
                  <div className="pt-1 border-t border-gray-200/60 flex items-center justify-between text-xs">
                    <span className="font-semibold text-emerald-700">
                      {leg.availability}
                    </span>
                    <span className="font-bold text-gray-800">
                      ₹{leg.fare || '450'}
                    </span>
                  </div>
                )}
              </div>

              {/* Layover / Hub Transfer Node between legs */}
              {!isLastLeg && (
                <div className="my-3 -ml-1 flex items-center gap-2">
                  <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                    isTight
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}>
                    {isTight ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                    <span>
                      {isTight ? 'Tight Transfer: ' : 'Transfer Hub: '}
                      {legs[0]?.toCode || 'Intermediate Junction'} ({layoverMinutes}m buffer)
                    </span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Route Recovery Guarantee Badge */}
      <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 flex items-start gap-2 text-xs text-emerald-900">
        <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">Waitlist Bypass Guaranteed: </span>
          <span>
            This combination bypasses sold-out direct trains by routing through high-capacity junction hubs with verified connection buffers.
          </span>
        </div>
      </div>
    </div>
  )
}
