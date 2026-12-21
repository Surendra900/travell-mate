import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Bookmark,
  CalendarDays,
  CheckCircle2,
  DownloadCloud,
  Hotel,
  Plane,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  TrainFront,
  BusFront,
  Clock,
  MapPin
} from 'lucide-react'
import PnrPredictorModal from '../components/PnrPredictorModal'
import OfflinePassModal from '../components/OfflinePassModal'
import {
  attachPnrStatus,
  deletePlan,
  getOfflinePack,
  getSavedPlans,
  saveOfflinePack,
  setLoadedPlan,
  updateSavedPlan
} from '../utils/storage'
import { calculatePlanQualityScore, planVerdict, scoreBreakdown } from '../utils/scoring'
import { getPNRStatus } from '../services/LiveTransportApi'
import { usePageMetadata } from '../hooks/usePageMetadata'
import { isSupabaseConfigured, syncSavedPlans, getCurrentUserId } from '../utils/supabaseClient'
import MobileBottomNav from '../components/mobile/MobileBottomNav'

function serviceValue(service, ...keys) {
  for (const key of keys) {
    if (service?.[key] !== undefined && service?.[key] !== null && service?.[key] !== '') {
      return service[key]
    }
  }
  return ''
}

function iconFor(mode) {
  return mode === 'Flight' ? Plane : mode === 'Bus' ? BusFront : TrainFront
}

export default function SavedPlans({ toast }) {
  usePageMetadata({
    title: 'Saved Trips & Offline Passes | TravelMate',
    description: 'View saved itineraries, offline digital passes, connection readiness scores, and PNR tracking.'
  })

  const [plans, setPlans] = useState([])
  const [bookingPlan, setBookingPlan] = useState(null)
  const [passPlan, setPassPlan] = useState(null)
  const [offline, setOffline] = useState(null)
  const [pnrLoading, setPnrLoading] = useState({})
  const [showPnrModal, setShowPnrModal] = useState(false)
  const autoPnrStarted = useRef(false)
  const navigate = useNavigate()

  useEffect(() => {
    const local = getSavedPlans()
    setPlans(local)
    setOffline(getOfflinePack())

    if (isSupabaseConfigured) {
      const uid = getCurrentUserId()
      syncSavedPlans(uid, local).then((synced) => {
        if (Array.isArray(synced) && synced.length) {
          setPlans(synced)
        }
      }).catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (autoPnrStarted.current || !plans.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return
    }
    const pending = plans.filter((p) => /^\d{10}$/.test(p.pnrNumber || '') && !p.pnrStatus).slice(0, 3)
    if (!pending.length) return
    autoPnrStarted.current = true
    pending.forEach((plan) => refreshPnr(plan, { automatic: true }))
  }, [plans])

  const exactPlans = plans.filter((plan) => plan.from && plan.to && plan.selectedService)
  const latestPlanTime = exactPlans.reduce((latest, plan) => Math.max(latest, new Date(plan.timestamp || 0).getTime()), 0)
  const offlineTime = offline?.generatedAt ? new Date(offline.generatedAt).getTime() : 0
  const packedExactRoutes = (offline?.savedRoutes || []).filter((plan) => plan.selectedService).length
  const packCurrent = Boolean(offline && exactPlans.length && offlineTime >= latestPlanTime && packedExactRoutes >= exactPlans.length)
  const canGeneratePack = exactPlans.length > 0 && !packCurrent

  function refresh() {
    setPlans(getSavedPlans())
    setOffline(getOfflinePack())
  }

  function openPlan(plan) {
    setLoadedPlan(plan)
    navigate('/planner')
  }

  function remove(id) {
    setPlans(deletePlan(id))
    toast('Saved plan deleted.')
  }

  function makeOfflinePack() {
    if (!exactPlans.length) return toast('Select and save an exact service first.')
    if (packCurrent) return toast('Offline pack is already up to date.')
    const pack = saveOfflinePack()
    setOffline(pack)
    toast('Offline pack generated with your saved journeys.')
  }

  async function refreshPnr(plan, { automatic = false } = {}) {
    const pnr = String(plan.pnrNumber || '').replace(/\D/g, '').slice(0, 10)
    if (!/^\d{10}$/.test(pnr)) return
    setPnrLoading((x) => ({ ...x, [plan.id]: true }))
    const data = await getPNRStatus({ pnr })
    if (data.result) {
      attachPnrStatus(plan, data.result)
      saveOfflinePack()
    }
    setPnrLoading((x) => ({ ...x, [plan.id]: false }))
    refresh()
    if (!automatic) {
      toast(data.result ? 'PNR status refreshed.' : `PNR status unavailable: ${data.message || 'provider unavailable'}`)
    }
  }

  async function handleBookingSaved(completedPlan) {
    if (!bookingPlan?.id || !completedPlan?.selectedService) return
    let updated = updateSavedPlan(bookingPlan.id, completedPlan)
    if (!updated) return toast('The saved plan could not be updated.')
    if (updated.pnrNumber && navigator.onLine !== false) {
      const data = await getPNRStatus({ pnr: updated.pnrNumber })
      if (data.result) updated = attachPnrStatus(updated, data.result) || updated
    }
    saveOfflinePack()
    refresh()
    toast(updated.pnrNumber ? 'Booking PNR and status saved.' : 'Demo booking saved.')
  }

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface pb-16">
      {/* Top Hero */}
      <section className="bg-light-surface-container-lowest border-b border-light-outline-variant py-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-secondary-container border border-light-outline-variant text-light-on-secondary-container text-xs font-bold mb-1.5">
              <Bookmark size={13} className="text-light-primary" />
              <span>Itinerary & Pass Manager</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-light-on-surface tracking-tight">
              My Trips & Boarding Passes
            </h1>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Access your upcoming departures, offline passes, and live PNR confirmation status.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/planner')}
            className="h-10 px-4 rounded-sm bg-light-primary hover:bg-light-primary-container text-light-on-primary text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <span>Plan a New Trip</span>
          </button>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 pb-24 md:pb-8 space-y-6">
        {/* Upcoming Journeys Section */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-bold text-light-on-surface flex items-center gap-2">
              <CalendarDays size={18} className="text-light-primary" />
              <span>Upcoming Journeys</span>
            </h2>
            <div className="flex items-center gap-2">
              {isSupabaseConfigured && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-xs font-bold border border-light-outline-variant">
                  <CheckCircle2 size={12} className="text-light-primary" />
                  <span>Cloud Synced</span>
                </span>
              )}
              <span className="text-xs font-medium text-light-on-surface-variant">{plans.length} total saved</span>
            </div>
          </div>

          {plans.length === 0 ? (
            <div data-testid="empty-saved-plans" className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-8 sm:p-10 text-center shadow-xs">
              <div className="w-12 h-12 rounded-md bg-light-surface-container-low text-light-outline mx-auto flex items-center justify-center mb-3 border border-light-outline-variant">
                <Bookmark size={22} />
              </div>
              <h3 className="text-base font-bold text-gray-900">No saved journeys yet</h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto mt-1 leading-relaxed">
                When you find an optimal route recovery option in the planner, save it here to access it instantly offline with 1-click boarding passes.
              </p>
              <div className="mt-4 flex justify-center">
                <Link to="/planner" className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold transition">
                  <span>Explore Route Recovery</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {plans.slice(0, 2).map((plan) => {
              const service = plan.selectedService || {}
              const ModeIcon = iconFor(plan.transportMode)
              const name =
                serviceValue(service, 'serviceName', 'service', 'trainName', 'name', 'operator') ||
                `${plan.transportMode || 'Travel'} Journey`
              const code = serviceValue(service, 'code', 'trainNumber', 'trainNo', 'flightNumber', 'serviceNumber')
              const departure = serviceValue(service, 'departure', 'depart', 'departureTime')
              const arrival = serviceValue(service, 'arrival', 'arrive', 'arrivalTime')

              return (
                <article
                  key={plan.id}
                  className="bg-white rounded-lg border border-gray-200 p-4 shadow-xs hover:border-gray-300 transition flex flex-col justify-between"
                >
                  <div>
                    {/* Date chip & mode */}
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-gray-100">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-gray-100 text-gray-700 text-xs font-medium">
                        <CalendarDays size={12} className="text-gray-400" />
                        <span>{plan.date || 'Date not selected'}</span>
                      </span>
                      <div className="w-8 h-8 rounded bg-gray-50 text-[#15803D] border border-gray-200 flex items-center justify-center">
                        <ModeIcon size={16} />
                      </div>
                    </div>

                    {/* Title & Route */}
                    <div className="mt-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                        {plan.transportMode || 'Train'} · {plan.ticketType || 'Normal'}
                      </span>
                      <h3 className="text-base font-bold text-gray-900 mt-0.5">{name}</h3>
                      <p className="text-xs font-medium text-gray-600 flex items-center gap-1.5 mt-0.5">
                        <span>{plan.from || 'Origin'}</span>
                        <ArrowRight size={13} className="text-gray-400" />
                        <span>{plan.to || 'Destination'}</span>
                      </p>
                    </div>

                    {/* Meta details */}
                    <div className="grid grid-cols-2 gap-2 mt-3.5 p-2.5 rounded border border-gray-200 bg-gray-50 text-xs">
                      <div>
                        <span className="text-gray-400 block text-[10px] uppercase font-semibold">Service Code</span>
                        <strong className="text-gray-900 font-semibold">{code || 'Verified Provider'}</strong>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[10px] uppercase font-semibold">Timings</span>
                        <strong className="text-gray-900 font-semibold tabular">
                          {departure || 'Pending'} {arrival ? `to ${arrival}` : ''}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => openPlan(plan)}
                      className="text-xs font-semibold text-[#15803D] hover:underline inline-flex items-center gap-1"
                    >
                      <span>View Details</span>
                      <ArrowRight size={13} />
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`view-pass-${plan.id}`}
                        onClick={() => setPassPlan(plan)}
                        className="px-2.5 py-1 rounded border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1 transition"
                      >
                        <ShieldCheck size={13} className="text-[#137333]" />
                        <span>Boarding Pass</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setBookingPlan(plan)}
                        className="px-2.5 py-1 rounded border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1 transition"
                      >
                        <Ticket size={13} className="text-gray-600" />
                        <span>Booking</span>
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          )}
        </section>

        {/* Offline Pack Generator */}
        <section className="bg-white rounded-lg border border-gray-200 p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-gray-100">
            <div>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#137333]">
                <ShieldCheck size={13} /> Zero-Network Ready
              </span>
              <h2 className="text-base font-bold text-gray-900 mt-0.5">Keep Your Journeys Available Offline</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Download route schedules, offline passes, and encrypted vault IDs directly into device storage.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canGeneratePack}
                onClick={makeOfflinePack}
                className="h-9 px-3.5 rounded bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <DownloadCloud size={14} />
                <span>{packCurrent ? 'Pack Up To Date' : 'Generate Offline Pack'}</span>
              </button>
              <button
                type="button"
                onClick={refresh}
                className="h-9 px-3 rounded border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold flex items-center gap-1 transition"
              >
                <RotateCw size={13} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
            <div className="p-3 rounded border border-gray-200 bg-gray-50/70 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-500">Saved Routes</span>
              <strong className="text-base font-bold text-gray-900 tabular">{exactPlans.length}</strong>
            </div>
            <div className="p-3 rounded border border-gray-200 bg-gray-50/70 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-500">Offline Cached</span>
              <strong className="text-base font-bold text-gray-900 tabular">{packedExactRoutes}</strong>
            </div>
            <div className="p-3 rounded border border-gray-200 bg-gray-50/70 flex items-center justify-between">
              <span className="text-xs font-medium text-gray-500">Offline Pack</span>
              <strong className="text-base font-bold text-gray-900">{offline ? 'Ready' : 'Pending'}</strong>
            </div>
          </div>
        </section>

        {/* Detailed Plans & Automatic PNR status */}
        {plans.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-gray-900">Trip Roster & PNR Status</h2>
            <div className="grid gap-3">
              {plans.map((plan) => {
                const score = plan.planQualityScore || calculatePlanQualityScore(plan)
                const service = plan.selectedService || {}
                const pnr = plan.pnrNumber || ''
                const checking = Boolean(pnrLoading[plan.id])
                const ModeIcon = iconFor(plan.transportMode)

                return (
                  <article
                    key={plan.id}
                    className="bg-white rounded-lg border border-gray-200 p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-gray-300 transition"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-lg bg-[#F4F5F7] text-gray-700 border border-gray-200 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <ModeIcon size={18} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-sky-700">{plan.transportMode}</span>
                          <span className="text-xs text-gray-400">·</span>
                          <span className="text-xs font-medium text-gray-500">{plan.date}</span>
                        </div>
                        <h4 className="text-base font-bold text-gray-900 mt-0.5">
                          {serviceValue(service, 'serviceName', 'service', 'trainName', 'name', 'operator') ||
                            'Custom Route Plan'}
                        </h4>
                        <p className="text-xs text-gray-500">
                          {plan.from} to {plan.to} · {planVerdict(score)} (Score: {score}/100)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-end md:self-center">
                      <div className="text-right mr-3">
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">
                          Automatic PNR status
                        </span>
                        <strong className="text-xs font-bold text-gray-800">
                          {pnr ? `PNR ${pnr}` : 'Direct Provider'}
                        </strong>
                      </div>

                      <button
                        type="button"
                        data-testid={`detail-pass-${plan.id}`}
                        onClick={() => setPassPlan(plan)}
                        className="h-9 px-3 text-xs font-semibold rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 flex items-center gap-1.5 shadow-xs transition"
                      >
                        <ShieldCheck size={14} className="text-[#166534]" />
                        <span>Pass</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => remove(plan.id)}
                        className="h-9 px-2.5 text-xs rounded-lg border border-gray-300 bg-white hover:bg-red-50 text-red-600 hover:border-red-200 shadow-xs transition"
                        title="Delete saved plan"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )}
      </div>

      <OfflinePassModal
        open={Boolean(passPlan)}
        onClose={() => setPassPlan(null)}
        plan={passPlan}
      />
      <PnrPredictorModal
        open={showPnrModal}
        onClose={() => setShowPnrModal(false)}
      />

      {/* Persistent Mobile Bottom Navigation */}
      <MobileBottomNav />
    </div>
  )
}
