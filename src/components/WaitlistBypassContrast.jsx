import React from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldAlert,
  Sparkles,
  TrainFront,
  Zap
} from 'lucide-react'
import { RiskBadge } from './ui/RiskBadge'
import { ProvenanceBadge } from './ui/ProvenanceBadge'
import { localDateIso } from '../utils/date'

export default function WaitlistBypassContrast({
  directRoute = null,
  splitRoute = null,
  from = 'Origin',
  to = 'Destination',
  date = localDateIso(),
  className = ''
}) {
  const hasRealDirect = Boolean(directRoute && (directRoute.trainNumber || directRoute.vehicleNumber || directRoute.service || directRoute.trainName))
  const hasRealSplit = Boolean(splitRoute && (splitRoute.leg1 || (Array.isArray(splitRoute.legs) && splitRoute.legs.length > 0)))
  const hasAnyRealData = hasRealDirect || hasRealSplit

  const direct = hasRealDirect ? directRoute : null
  const split = hasRealSplit ? splitRoute : null

  const leg1 = split?.leg1 || split?.legs?.[0] || null
  const leg2 = split?.leg2 || split?.legs?.[1] || null

  const directAvail = direct?.availabilitySummary?.[0]
  const directStatus = directAvail?.text || direct?.availabilityText || direct?.status || (hasRealDirect ? 'Check live seats on IRCTC' : 'No live direct route')
  const directFareText = direct?.fareFormatted || (Number(direct?.fare ?? directAvail?.fare) > 0 ? `₹${Number(direct?.fare ?? directAvail?.fare).toLocaleString('en-IN')}` : 'Live fare unavailable')
  const directBookingUrl = direct?.bookingUrl || direct?.bookingLink || `https://www.confirmtkt.com/rbooking/trains-between-stations?fromStationCode=${encodeURIComponent(direct?.fromStationCode || from)}&toStationCode=${encodeURIComponent(direct?.toStationCode || to)}&date=${encodeURIComponent(date)}`

  const splitSlack = split?.transfer?.waitingMinutes ?? split?.slackMinutes ?? null
  const splitMaxDelay = Math.max(0, (splitSlack ?? 0) - (split?.transfer?.mctMinutes ?? 45))
  const splitFareText = split?.fareFormatted || (Number(split?.totalFare) > 0 ? `₹${Number(split.totalFare).toLocaleString('en-IN')}` : 'Verify fare on portal')
  const splitDurationText = split?.totalDuration || split?.totalDurationFormatted || '--'
  const splitProv = split?.worstProvenance || split?.provenance || 'TIMETABLE'
  const directProv = typeof direct?.provenance === 'string' ? direct.provenance : (direct?.provenance?.source || 'TIMETABLE')

  const isSplitAvailConfirmed = Boolean(
    leg1?.availabilityText && /avail|cnf/i.test(leg1.availabilityText) &&
    (!leg2 || (leg2?.availabilityText && /avail|cnf/i.test(leg2.availabilityText)))
  )

  return (
    <section
      data-testid="waitlist-bypass-contrast"
      className={`rounded-lg border border-gray-200 bg-white p-5 sm:p-6 shadow-xs ${className}`.trim()}
    >
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-100">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-950 font-black text-xs uppercase tracking-wider">
            <Zap size={13} className="text-amber-700" />
            Waitlist Bypass Engine
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-slate-950 mt-1.5 flex items-center gap-2">
            <span>Direct vs. Split-Route Recovery Contrast</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare the direct train bottleneck against verified multimodal or regional hub recovery alternatives.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <ProvenanceBadge source={hasRealSplit ? splitProv : (hasRealDirect ? directProv : 'TIMETABLE')} />
        </div>

        {!hasAnyRealData && (
          <div data-testid="contrast-empty-notice" className="w-full mt-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 flex items-center gap-2">
            <AlertTriangle size={15} className="text-amber-600 shrink-0" />
            <span>
              Run a search above for <b>{from}</b> to <b>{to}</b> on <b>{date}</b> to load real schedules and recovery connections. Simulated sample itineraries are never displayed.
            </span>
          </div>
        )}
      </div>

      {/* Side-by-Side Comparison Grid */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 relative">
        {/* Left Side: The Direct Train (Waitlist Wall) */}
        <div
          data-testid="contrast-direct-card"
          className="rounded-2xl border-2 border-red-200 bg-red-50/40 p-5 sm:p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-red-100 gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-red-800 flex items-center gap-1.5">
                <ShieldAlert size={15} className="text-red-600" />
                Direct Train Status (Waitlist Wall)
              </span>
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-red-100 text-red-900 border border-red-300">
                {directStatus}
              </span>
            </div>

            {direct ? (
              <>
                <div className="mt-4">
                  <h3 className="text-lg font-black text-slate-900">
                    {direct.trainName || direct.serviceName || direct.service || 'Direct Train'}
                    {(direct.trainNumber || direct.vehicleNumber) && (
                      <span className="text-xs text-slate-500 ml-1.5">({direct.trainNumber || direct.vehicleNumber})</span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {direct.fromName || from} ({direct.fromStationCode || from}) to {direct.toName || to} ({direct.toStationCode || to}) · Direct Route
                  </p>
                </div>

                <div className="my-4 grid grid-cols-3 items-center gap-2 text-center sm:text-left bg-white/80 rounded-xl p-3 border border-red-100">
                  <div>
                    <div className="text-lg font-black text-slate-900">{direct.departureTime || direct.departTime || direct.depart || '--:--'}</div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase">{direct.fromStationCode || from}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-xs font-semibold text-slate-500 flex items-center justify-center gap-1">
                      <Clock size={12} />
                      <span>{direct.duration || direct.durationFormatted || '--'}</span>
                    </div>
                    <div className="text-[10px] text-red-600 font-bold mt-0.5">No Transfers</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-black text-slate-900">{direct.arrivalDisplay || direct.arrivalTime || direct.arriveTime || direct.arrive || '--:--'}</div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase">{direct.toStationCode || to}</div>
                  </div>
                </div>

                <div className="rounded-xl bg-red-100/70 border border-red-200 p-3 text-xs text-red-950 space-y-1">
                  <p className="font-bold">Direct Availability Assessment:</p>
                  <p className="text-[11px] leading-relaxed">
                    If live seats are waitlisted or unavailable on this trunk train, compare verified multi-leg rail, flight, or bus recovery connections on the right.
                  </p>
                </div>
              </>
            ) : (
              <div className="my-6 rounded-xl bg-white/80 border border-red-100 p-4 text-xs text-slate-600">
                {hasAnyRealData
                  ? `No direct train operated on ${date} between ${from} and ${to}. Review verified split or multimodal recovery options beside this panel.`
                  : 'Waiting for search results — no direct train loaded yet.'}
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-red-100 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">
              Fare: <b className="text-slate-900">{direct ? directFareText : 'Unavailable'}</b>
            </span>
            {direct && (
              <a
                href={directBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-300 bg-white hover:bg-red-50 text-xs font-bold text-red-800 transition shadow-sm"
              >
                <span>Check IRCTC WL</span>
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>

        {/* Right Side: Split-Route Recovery Alternative */}
        <div
          data-testid="contrast-split-card"
          className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 p-5 sm:p-6 flex flex-col justify-between shadow-sm"
        >
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-emerald-100 gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                <Sparkles size={15} className="text-emerald-700" />
                Split-Route Alternative (Waitlist Bypass)
              </span>
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center gap-1">
                <CheckCircle2 size={12} />
                <span>{isSplitAvailConfirmed ? 'Live Seats Found' : (split ? 'Verify Seats on Portal' : 'Awaiting Search')}</span>
              </span>
            </div>

            {split && leg1 ? (
              <>
                <div className="mt-4">
                  <h3 className="text-lg font-black text-slate-900 flex items-center gap-2 flex-wrap">
                    <span>{split.transferCount === 0 ? `Direct ${leg1.mode}` : `Via ${split.hubCity || split.hubName || leg1.toCode} Hub`}</span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                      {split.transferCount === 0 ? 'Direct' : `${split.transferCount || 1} Transfer`}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {split.whyPicked || split.rationale || `Verified ${split.combinationLabel || 'multimodal'} recovery itinerary.`}
                  </p>
                </div>

                <div className="my-4 space-y-2.5">
                  <div className="rounded-xl bg-white p-3 border border-emerald-200 text-xs">
                    <div className="flex items-center justify-between font-bold text-slate-900 gap-2">
                      <span className="flex items-center gap-1.5 text-sky-800">
                        <TrainFront size={14} />
                        Leg 1 ({leg1.mode}): {leg1.service || leg1.serviceName || '--'}
                      </span>
                      <span className="text-emerald-700 shrink-0">
                        {leg1.availabilityText || (leg1.fare ? `₹${leg1.fare} (${leg1.fareSource || 'live'})` : 'Verify on portal')}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between text-slate-600 text-[11px] gap-1">
                      <span>{leg1.depart || '--:--'} ({leg1.fromCode || leg1.from}) {leg1.departureDate || ''}</span>
                      <span className="text-slate-600 font-medium">to</span>
                      <span>{leg1.arrive || '--:--'} ({leg1.toCode || leg1.to}) {leg1.arrivalDate || ''}</span>
                    </div>
                  </div>

                  {leg2 && (
                    <>
                      <div className="flex flex-wrap items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-100/60 border border-emerald-200 text-xs gap-1">
                        <span className="font-bold text-emerald-950 flex items-center gap-1">
                          <Clock size={12} />
                          <span>Transfer Buffer: {splitSlack ?? '--'}m</span>
                        </span>
                        <RiskBadge
                          bufferMinutes={splitSlack ?? 0}
                          maxDelayMinutes={splitMaxDelay}
                          riskLabel={split.riskLevel || 'Safe'}
                        />
                      </div>

                      <div className="rounded-xl bg-white p-3 border border-emerald-200 text-xs">
                        <div className="flex items-center justify-between font-bold text-slate-900 gap-2">
                          <span className="flex items-center gap-1.5 text-blue-800">
                            <TrainFront size={14} />
                            Leg 2 ({leg2.mode}): {leg2.service || leg2.serviceName || '--'}
                          </span>
                          <span className="text-emerald-700 shrink-0">
                            {leg2.availabilityText || (leg2.fare ? `₹${leg2.fare} (${leg2.fareSource || 'live'})` : 'Verify on portal')}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center justify-between text-slate-600 text-[11px] gap-1">
                          <span>{leg2.depart || '--:--'} ({leg2.fromCode || leg2.from}) {leg2.departureDate || ''}</span>
                          <span className="text-slate-600 font-medium">to</span>
                          <span>{leg2.arrive || '--:--'} ({leg2.toCode || leg2.to}) {leg2.arrivalDate || ''}</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="my-6 rounded-xl bg-white/80 border border-emerald-100 p-4 text-xs text-slate-600">
                No verified split or multimodal recovery itinerary is loaded yet for {from} → {to}.
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-600">
                Total: <b className="text-slate-900 text-base">{split ? splitFareText : 'Unavailable'}</b>
              </span>
              {split && (
                <span className="text-[11px] text-slate-500 ml-2">
                  · {splitDurationText}
                </span>
              )}
            </div>

            {leg1 && (
              <div className="flex items-center gap-2">
                {leg1.bookingLink && (
                  <a
                    href={leg1.bookingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold text-xs shadow-sm transition"
                  >
                    <span>Book Leg 1 ↗</span>
                  </a>
                )}
                {leg2?.bookingLink && (
                  <a
                    href={leg2.bookingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition"
                  >
                    <span>Book Leg 2 ↗</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Statutory Independent Booking Disclosure */}
      <div
        data-testid="statutory-split-disclosure"
        className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed"
      >
        <b className="text-slate-900">Statutory Booking Notice:</b> These are independent bookings. If one leg is delayed, other operators owe you nothing and TravelMate cannot guarantee refunds or compensation. Always maintain safe transfer buffers.
      </div>
    </section>
  )
}
