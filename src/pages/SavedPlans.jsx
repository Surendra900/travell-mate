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
    <div className="min-h-screen bg-light-surface text-light-on-surface pb-28 md:pb-24">
      <div className="max-w-[1200px] tv:max-w-[1600px] mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl tv:py-12 flex flex-col gap-gutter-lg">
        {/* Page Header (Stitch Saved Trips Layout) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm mb-gutter-xs">
              <Bookmark size={13} className="text-light-primary" aria-hidden="true" />
              <span>Itinerary &amp; Pass Manager</span>
            </div>
            <h1 className="font-headline text-headline-lg tv:text-display-lg text-light-on-surface tracking-tight">
              My Trips &amp; Boarding Passes
            </h1>
            <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1">
              Access your upcoming departures, offline passes, and live PNR confirmation status.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/planner')}
            className="inline-flex items-center justify-center gap-gutter-xs self-start sm:self-auto px-gutter-md py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-lg tv:text-body-lg transition-colors duration-state-change cursor-pointer"
          >
            <span>Plan a New Trip</span>
          </button>
        </div>

        {/* Upcoming Journeys Section */}
        <section className="flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-title-md tv:text-headline-md text-light-on-surface flex items-center gap-2">
              <CalendarDays size={18} className="text-light-primary" aria-hidden="true" />
              <span>Upcoming Journeys</span>
            </h2>
            <div className="flex items-center gap-gutter-sm">
              {isSupabaseConfigured ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                  <CheckCircle2 size={12} className="text-light-primary" aria-hidden="true" />
                  <span>Cloud Synced</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                  <CheckCircle2 size={12} className="text-light-primary" aria-hidden="true" />
                  <span>Local Device Synced</span>
                </span>
              )}
              <span className="tabular-nums font-label text-label-md text-light-on-surface-variant">{plans.length} saved</span>
            </div>
          </div>

          {plans.length === 0 ? (
            <div data-testid="empty-saved-plans" className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-xl tv:p-14 flex flex-col items-center text-center gap-gutter-md">
              <div className="w-12 h-12 tv:w-14 tv:h-14 rounded-md bg-light-surface-container-low text-light-on-surface-variant flex items-center justify-center border border-light-outline-variant">
                <Bookmark size={22} aria-hidden="true" />
              </div>
              <div className="max-w-md">
                <h3 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">No saved journeys yet</h3>
                <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1 leading-relaxed">
                  When you find a route recovery option in the planner, save it here to access it instantly offline with 1-click boarding passes.
                </p>
              </div>
              <div className="flex justify-center">
                <Link to="/planner" className="inline-flex items-center gap-gutter-xs px-gutter-lg py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-lg tv:text-body-lg transition-colors duration-state-change">
                  <span>Explore Route Recovery</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md tv:gap-gutter-lg">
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
                  className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-md tv:p-gutter-lg shadow-sm hover:border-light-primary/60 transition flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/60">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-surface-container-low text-light-on-surface-variant text-label-md font-medium">
                        <CalendarDays size={12} className="text-light-primary" aria-hidden="true" />
                        <span>{plan.date || 'Date not selected'}</span>
                      </span>
                      <div className="w-8 h-8 rounded-sm bg-light-secondary-container text-light-primary border border-light-outline-variant flex items-center justify-center">
                        <ModeIcon size={16} aria-hidden="true" />
                      </div>
                    </div>

                    <div className="mt-3">
                      <span className="text-label-sm font-semibold uppercase tracking-wider text-light-primary">
                        {plan.transportMode || 'Train'} · {plan.ticketType || 'Normal'}
                      </span>
                      <h3 className="font-headline text-title-md tv:text-headline-md text-light-on-surface mt-0.5">{name}</h3>
                      <p className="text-body-md text-light-on-surface-variant flex items-center gap-1.5 mt-0.5">
                        <span>{plan.from || 'Origin'}</span>
                        <ArrowRight size={13} className="text-light-outline" aria-hidden="true" />
                        <span>{plan.to || 'Destination'}</span>
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 mt-3.5 p-3 rounded-md border border-light-outline-variant bg-light-surface-container-low text-label-md">
                      <div>
                        <span className="text-light-on-surface-variant block text-[11px] uppercase font-semibold">Service Code</span>
                        <strong className="text-light-on-surface font-semibold">{code || 'Verified Provider'}</strong>
                      </div>
                      <div>
                        <span className="text-light-on-surface-variant block text-[11px] uppercase font-semibold">Timings</span>
                        <strong className="text-light-on-surface font-semibold tabular-nums">
                          {departure || 'Pending'} {arrival ? `to ${arrival}` : ''}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-light-outline-variant/60">
                    <button
                      type="button"
                      onClick={() => openPlan(plan)}
                      className="text-label-md font-semibold text-light-primary hover:underline inline-flex items-center gap-1 min-h-[40px] cursor-pointer"
                    >
                      <span>View Details</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid={`view-pass-${plan.id}`}
                        onClick={() => setPassPlan(plan)}
                        className="px-3 py-1.5 min-h-[40px] rounded-md border border-light-outline-variant hover:border-light-primary text-label-md font-semibold text-light-on-surface inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <ShieldCheck size={14} className="text-light-primary" aria-hidden="true" />
                        <span>Boarding Pass</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setBookingPlan(plan)}
                        className="px-3 py-1.5 min-h-[40px] rounded-md border border-light-outline-variant hover:border-light-primary text-label-md font-semibold text-light-on-surface inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Ticket size={14} className="text-light-on-surface-variant" aria-hidden="true" />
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

        {/* Offline Pack Card (Stitch 3-Column Metrics) */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg tv:p-8 flex flex-col gap-gutter-lg">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
            <div>
              <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary uppercase">
                <ShieldCheck size={14} aria-hidden="true" /> Zero-network ready
              </span>
              <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface mt-1">Keep Your Journeys Available Offline</h2>
              <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1">
                Save at least one route to bundle offline timetables, transfer buffers, and boarding passes into device storage.
              </p>
            </div>

            <div className="flex items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                disabled={!canGeneratePack}
                onClick={makeOfflinePack}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-md tv:text-label-lg transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <DownloadCloud size={15} aria-hidden="true" />
                <span>{packCurrent ? 'Pack Up To Date' : 'Generate Offline Pack'}</span>
              </button>
              <button
                type="button"
                onClick={refresh}
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-on-surface font-label text-label-md tv:text-label-lg transition cursor-pointer"
              >
                <RotateCw size={14} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex items-center justify-between">
              <span className="text-body-md tv:text-body-lg text-light-on-surface-variant">Saved Routes</span>
              <span className="font-headline text-headline-md tv:text-headline-lg tabular-nums text-light-on-surface">{exactPlans.length}</span>
            </div>
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex items-center justify-between">
              <span className="text-body-md tv:text-body-lg text-light-on-surface-variant">Offline Cached</span>
              <span className="font-headline text-headline-md tv:text-headline-lg tabular-nums text-light-on-surface">{packedExactRoutes}</span>
            </div>
            <div className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex items-center justify-between">
              <span className="text-body-md tv:text-body-lg text-light-on-surface-variant">Offline Pack</span>
              <span className="font-headline text-title-md tv:text-headline-md text-light-primary">{offline ? 'Ready' : 'Pending'}</span>
            </div>
          </div>
        </section>

        {/* Detailed Plans & Automatic PNR status */}
        {plans.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">Trip Roster &amp; PNR Status</h2>
            <div className="grid gap-3">
              {plans.map((plan) => {
                const score = plan.planQualityScore || calculatePlanQualityScore(plan)
                const service = plan.selectedService || {}
                const pnr = plan.pnrNumber || ''
                const ModeIcon = iconFor(plan.transportMode)

                return (
                  <article
                    key={plan.id}
                    className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-light-primary/60 transition"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 rounded-md bg-light-surface-container-low text-light-primary border border-light-outline-variant flex items-center justify-center flex-shrink-0 mt-0.5">
                        <ModeIcon size={18} aria-hidden="true" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-label-md font-semibold text-light-primary">{plan.transportMode}</span>
                          <span className="text-label-md text-light-outline">·</span>
                          <span className="text-label-md text-light-on-surface-variant">{plan.date}</span>
                        </div>
                        <h4 className="font-headline text-title-md text-light-on-surface mt-0.5">
                          {serviceValue(service, 'serviceName', 'service', 'trainName', 'name', 'operator') ||
                            'Custom Route Plan'}
                        </h4>
                        <p className="text-body-md text-light-on-surface-variant">
                          {plan.from} to {plan.to} · {planVerdict(score)} (Score: {score}/100)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-end md:self-center">
                      <div className="text-right mr-3">
                        <span className="text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider block">
                          Automatic PNR status
                        </span>
                        <strong className="text-label-md font-semibold text-light-on-surface">
                          {pnr ? `PNR ${pnr}` : 'Direct Provider'}
                        </strong>
                      </div>

                      <button
                        type="button"
                        data-testid={`detail-pass-${plan.id}`}
                        onClick={() => setPassPlan(plan)}
                        className="min-h-[40px] px-3.5 text-label-md font-semibold rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary text-light-on-surface flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <ShieldCheck size={14} className="text-light-primary" aria-hidden="true" />
                        <span>Pass</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => remove(plan.id)}
                        className="min-h-[40px] px-3 text-label-md rounded-md border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-error-container text-light-error hover:border-light-error/40 transition cursor-pointer"
                        title="Delete saved plan"
                        aria-label="Delete saved plan"
                      >
                        <Trash2 size={14} aria-hidden="true" />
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
