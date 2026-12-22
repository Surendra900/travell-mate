import { useRef, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Siren,
  PhoneCall,
  ShieldCheck,
  BookOpen,
  ArrowRight,
  Ticket,
  DownloadCloud,
  Printer,
  Copy,
  CheckCircle2,
  QrCode,
  TrainFront,
  BusFront,
  Plane,
  RefreshCw,
  Smartphone,
  ExternalLink
} from 'lucide-react'
import EmergencyCard from '../components/EmergencyCard'
import EmergencyToolkit from '../components/EmergencyToolkit'
import OfflineTravelerPassModal from '../components/OfflineTravelerPassModal'
import { emergencyCards } from '../data/emergencyData'
import { getSavedPlans, getOfflinePack, saveOfflinePack } from '../utils/storage'
import { warmOfflineCache } from '../utils/offlineMode'
import { usePageMetadata } from '../hooks/usePageMetadata'
import MobileBottomNav from '../components/mobile/MobileBottomNav'

const SAMPLE_OFFLINE_ROUTE = {
  id: 'sample-pass-ndls-hwh',
  isSample: true,
  tier: 'tier1',
  tierLabel: 'ILLUSTRATIVE SAMPLE ONLY (Rail + Rail)',
  tierBadge: 'Sample Split-Ticket Preview',
  fareFormatted: 'Sample only (verify live fare)',
  totalDuration: '15h 10m',
  hubCity: 'Kanpur Central (CNB)',
  transferBuffer: '90 min',
  leg1: {
    mode: 'Train',
    service: '12302 New Delhi Rajdhani Express',
    from: 'New Delhi (NDLS)',
    to: 'Kanpur Central (CNB)',
    depart: '16:55',
    arrive: '21:35',
    fare: 1450,
    departureTime: '16:55',
    arrivalTime: '21:35'
  },
  leg2: {
    mode: 'Train',
    service: '12382 Poorva Express',
    from: 'Kanpur Central (CNB)',
    to: 'Howrah Junction (HWH)',
    depart: '23:05',
    arrive: '08:05',
    fare: 850,
    departureTime: '23:05',
    arrivalTime: '08:05'
  }
}

export default function SafetyMode({ toast }) {
  usePageMetadata({
    title: 'Passes & Safety Hub | TravelMate',
    description: 'Emergency dialers, SOS coordination, offline digital travel passes, and passenger safety guides for Indian transit journeys.'
  })

  const [activeTab, setActiveTab] = useState('passes')
  const [savedPlans, setSavedPlans] = useState([])
  const [offlinePack, setOfflinePack] = useState(null)
  const [selectedPassRoute, setSelectedPassRoute] = useState(null)
  const [syncingOffline, setSyncingOffline] = useState(false)
  const [copiedSummary, setCopiedSummary] = useState(false)
  const crisisPanelRef = useRef(null)

  useEffect(() => {
    try {
      setSavedPlans(getSavedPlans() || [])
      setOfflinePack(getOfflinePack())
    } catch {
      // LocalStorage fallback
    }
  }, [])

  function openEmergencyActions() {
    setActiveTab('sos')
    crisisPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.setTimeout(() => {
      crisisPanelRef.current?.querySelector('select, button, input')?.focus({ preventScroll: true })
    }, 450)
  }

  async function handleSyncOfflinePack() {
    setSyncingOffline(true)
    try {
      const pack = saveOfflinePack()
      setOfflinePack(pack)
      const res = await warmOfflineCache()
      if (res.ok) {
        toast?.(`Offline trip pack ready: ${res.saved} assets cached locally for no-network use.`)
      } else {
        toast?.('Offline trip pack snapshot saved to local device cache.')
      }
    } catch {
      toast?.('Offline trip pack saved to local browser cache.')
    } finally {
      setSyncingOffline(false)
    }
  }

  function handleCopyPass(route) {
    const text = [
      `TRAVELMATE OFFLINE BOARDING PASS`,
      `Route: ${route.leg1?.from} to ${route.leg2?.to}`,
      `Total Fare: ${route.fareFormatted} | Duration: ${route.totalDuration}`,
      `----------------------------------------`,
      `STEP 1: ${route.leg1?.service} (${route.leg1?.mode})`,
      `Depart: ${route.leg1?.depart || route.leg1?.departureTime} from ${route.leg1?.from}`,
      `Arrive: ${route.leg1?.arrive || route.leg1?.arrivalTime} at ${route.hubCity}`,
      `Fare: ₹${route.leg1?.fare}`,
      `----------------------------------------`,
      `JUNCTION TRANSFER: ${route.hubCity}`,
      `Buffer: ${route.transferBuffer}`,
      `----------------------------------------`,
      `STEP 2: ${route.leg2?.service} (${route.leg2?.mode})`,
      `Depart: ${route.leg2?.depart || route.leg2?.departureTime} from ${route.hubCity}`,
      `Arrive: ${route.leg2?.arrive || route.leg2?.arrivalTime} at ${route.leg2?.to}`,
      `Fare: ₹${route.leg2?.fare}`,
      `----------------------------------------`,
      `EMERGENCY HELPLINES: 139 (RailMadad) | 112 (National Emergency)`
    ].join('\n')

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedSummary(true)
        toast?.('Offline boarding pass copied to clipboard.')
        setTimeout(() => setCopiedSummary(false), 2500)
      })
    }
  }

  function handlePrintPass(route) {
    setSelectedPassRoute(route)
    setTimeout(() => {
      window.print()
    }, 300)
  }

  // Determine routes to display
  const displayRoutes = savedPlans.length > 0
    ? savedPlans.map((p, idx) => ({
        id: p.id || `saved-${idx}`,
        tierLabel: p.tierLabel || 'Saved Journey Pass',
        fareFormatted: p.totalFare ? `₹${p.totalFare}` : 'Verify fare on portal',
        totalDuration: p.duration || p.totalDuration || 'Unavailable',
        hubCity: p.transferHub || p.hub || 'Direct / Unspecified',
        transferBuffer: p.transferBuffer || 'Check operator buffer',
        leg1: {
          mode: p.leg1Mode || p.transportMode || 'Train',
          service: p.selectedService?.trainName || p.selectedService?.serviceName || p.leg1Service || 'Saved Leg 1',
          from: p.from || 'Origin Station',
          to: p.transferHub || p.hub || p.to || 'Destination',
          depart: p.selectedService?.departureTime || p.selectedService?.depart || 'Unavailable',
          arrive: p.selectedService?.arrivalTime || p.selectedService?.arrive || 'Unavailable',
          fare: p.selectedService?.fare ?? null
        },
        leg2: {
          mode: p.leg2Mode || 'Train',
          service: p.leg2Service || 'Connecting Leg (if applicable)',
          from: p.transferHub || p.hub || 'Transfer Junction',
          to: p.to || 'Destination Station',
          depart: p.leg2Depart || 'Unavailable',
          arrive: p.leg2Arrive || p.selectedService?.arrivalTime || 'Unavailable',
          fare: p.leg2Fare ?? null
        }
      }))
    : [SAMPLE_OFFLINE_ROUTE]

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface pb-28 md:pb-24">
      <div className="max-w-[1200px] tv:max-w-[1600px] mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl tv:py-12 flex flex-col gap-gutter-lg">

        {/* Emergency Notice & Unified 3-Tab Hero (Stitch Passes & Transit Safety Layout) */}
        <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg tv:p-10 flex flex-col items-center text-center gap-gutter-md">
          <div
            data-testid="safety-statutory-notice"
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md tv:text-label-lg"
          >
            <Siren size={15} className="text-light-error shrink-0" aria-hidden="true" />
            <span>TravelMate is not an emergency service. In an emergency call 112.</span>
          </div>

          <div className="max-w-2xl tv:max-w-3xl">
            <h1 className="font-headline text-headline-lg tv:text-display-lg text-light-on-surface tracking-tight">
              Passes &amp; Transit Safety
            </h1>
            <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1 leading-relaxed">
              Offline digital boarding passes, 24/7 national transit helplines (112 &amp; 139), live GPS sharing with explicit consent, and zero-network station guides.
            </p>
          </div>

          {/* Single Unified Section Switcher */}
          <div
            role="tablist"
            aria-label="Passes and Safety Sections"
            className="inline-flex flex-wrap items-center justify-center p-1.5 rounded-lg sm:rounded-full bg-light-surface-container border border-light-outline-variant gap-gutter-xs"
          >
            {[
              { id: 'passes', label: 'Offline Boarding Passes', icon: Ticket, testId: 'tab-offline-passes' },
              { id: 'sos', label: 'Transit Helplines (112 / 139)', icon: PhoneCall, testId: 'tab-safety-helplines', dangerText: true },
              { id: 'guides', label: 'Station Guides', icon: BookOpen, testId: 'tab-station-guides' }
            ].map(({ id, label, icon: Icon, testId, dangerText }) => {
              const active = activeTab === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  data-testid={testId}
                  aria-selected={active}
                  onClick={() => (id === 'sos' ? openEmergencyActions() : setActiveTab(id))}
                  className={[
                    'inline-flex items-center gap-gutter-xs px-gutter-md py-2 tv:px-6 tv:py-3 rounded-full font-label text-label-md tv:text-label-lg transition-colors duration-state-change min-h-[44px] tv:min-h-[52px] cursor-pointer',
                    active
                      ? (dangerText ? 'bg-light-error text-light-on-error' : 'bg-light-primary text-light-on-primary')
                      : (dangerText ? 'text-light-error hover:bg-light-error-container' : 'text-light-on-surface-variant hover:text-light-on-surface')
                  ].join(' ')}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Tab 1: Offline Boarding Passes & Trip Pack (P1) */}
        <div className={activeTab === 'passes' ? 'block space-y-6' : 'hidden'}>
          {/* PWA & Offline Status Banner */}
          <div data-testid="pwa-offline-status" className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-md md:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex items-start gap-gutter-md">
              <div className="w-11 h-11 rounded-md bg-light-secondary-container text-light-primary flex items-center justify-center shrink-0">
                <Smartphone size={20} aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h2 className="font-headline text-title-md tv:text-headline-md text-light-on-surface">Local-First PWA Offline Trip Pack</h2>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-label-sm bg-light-secondary-container text-light-on-secondary-container">
                    <ShieldCheck size={12} aria-hidden="true" /> Ready
                  </span>
                </div>
                <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1">
                  Cached locally in browser storage. Works offline inside low-connectivity rail tunnels.
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="sync-offline-pack-btn"
              onClick={handleSyncOfflinePack}
              disabled={syncingOffline}
              className="inline-flex items-center justify-center gap-gutter-xs self-start sm:self-center px-gutter-md py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-label text-label-md tv:text-label-lg hover:border-light-primary transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw size={15} className={syncingOffline ? 'animate-spin text-light-primary' : 'text-light-primary'} aria-hidden="true" />
              <span>{syncingOffline ? 'Caching Assets...' : 'Sync / Refresh Cache'}</span>
            </button>
          </div>

          {/* Passes List */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">Active Digital Boarding Passes</h2>
                <p className="text-body-md tv:text-body-lg text-light-on-surface-variant">
                  Zero-network itinerary cards with leg-by-leg departure details and station transfer buffers.
                </p>
              </div>
              {savedPlans.length === 0 && (
                <span className="inline-flex items-center self-start px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                  Illustrative Sample Pass
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4">
              {displayRoutes.map((route) => (
                <article
                  key={route.id}
                  className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 flex flex-col gap-gutter-md"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant/60">
                    <div className="flex flex-col gap-gutter-xs">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <span className="px-2.5 py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-sm">
                          {route.tierLabel}
                        </span>
                        <span className="tabular-nums text-label-md text-light-on-surface-variant">
                          Hub: {route.hubCity} · {route.transferBuffer} buffer
                        </span>
                      </div>
                      <h3 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface mt-1">
                        {route.leg1.from} to {route.leg2.to}
                      </h3>
                      <p className="text-body-md tv:text-body-lg text-light-on-surface-variant">
                        Total duration: <strong className="tabular-nums text-light-on-surface">{route.totalDuration}</strong> · Estimated fare: <strong className="tabular-nums text-light-on-surface">{route.fareFormatted}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
                      <button
                        type="button"
                        data-testid="view-offline-pass-btn"
                        onClick={() => setSelectedPassRoute(route)}
                        className="inline-flex items-center gap-gutter-xs px-gutter-md py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-md tv:text-label-lg transition-colors cursor-pointer"
                      >
                        <QrCode size={15} aria-hidden="true" />
                        <span>View Digital Pass</span>
                      </button>

                      <button
                        type="button"
                        data-testid="print-pass-btn"
                        onClick={() => handlePrintPass(route)}
                        className="inline-flex items-center gap-gutter-xs px-3 py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-on-surface font-label text-label-md transition-colors cursor-pointer"
                        title="Print or Save PDF"
                      >
                        <Printer size={15} aria-hidden="true" />
                        <span>Print</span>
                      </button>

                      <button
                        type="button"
                        data-testid="copy-pass-summary-btn"
                        onClick={() => handleCopyPass(route)}
                        className="inline-flex items-center gap-gutter-xs px-3 py-2.5 min-h-[44px] tv:min-h-[52px] rounded-md bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-on-surface font-label text-label-md transition-colors cursor-pointer"
                        title="Copy Pass text summary"
                      >
                        {copiedSummary ? <CheckCircle2 size={15} className="text-light-primary" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                        <span>{copiedSummary ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Legs preview strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                    <div className="p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-center gap-3">
                      <div className="w-9 h-9 rounded-sm bg-info-container text-on-info-container flex items-center justify-center shrink-0">
                        <TrainFront size={18} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-label-sm font-semibold text-light-on-surface-variant uppercase">Leg 1: Trunk</div>
                        <div className="text-body-md font-semibold text-light-on-surface truncate">{route.leg1.service}</div>
                        <div className="text-label-md text-light-on-surface-variant tabular-nums">{route.leg1.depart} {route.leg1.from} to {route.leg1.arrive} {route.hubCity}</div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-center gap-3">
                      <div className="w-9 h-9 rounded-sm bg-light-secondary-container text-light-primary flex items-center justify-center shrink-0">
                        <TrainFront size={18} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-label-sm font-semibold text-light-on-surface-variant uppercase">Leg 2: Connecting</div>
                        <div className="text-body-md font-semibold text-light-on-surface truncate">{route.leg2.service}</div>
                        <div className="text-label-md text-light-on-surface-variant tabular-nums">{route.leg2.depart} {route.hubCity} to {route.leg2.arrive} {route.leg2.to}</div>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>

        {/* Tab 2: 1-Tap Transit Helplines & GPS Share (P2) */}
        <div className={activeTab === 'sos' ? 'block' : 'hidden'}>
          <div ref={crisisPanelRef} tabIndex={-1} className="outline-none safety-tool-shell">
            <EmergencyToolkit toast={toast} />
          </div>
        </div>

        {/* Tab 3: Station Layover Guides */}
        <div className={activeTab === 'guides' ? 'block' : 'hidden'}>
          <div className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-10">
            <div className="mb-6">
              <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">Safety Information &amp; Station Guides</h2>
              <p className="text-body-md tv:text-body-lg text-light-on-surface-variant mt-1">Official guidance for Indian railway and road transit security.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tv:gap-6">
              {emergencyCards.map((item) => (
                <EmergencyCard key={item.id} item={item} />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Offline Boarding Pass Modal */}
      {selectedPassRoute && (
        <OfflineTravelerPassModal
          route={selectedPassRoute}
          onClose={() => setSelectedPassRoute(null)}
        />
      )}

      {/* Persistent Mobile Bottom Navigation */}
      <MobileBottomNav />
    </div>
  )
}
