import { useState } from 'react'
import { MapPinned, MessageSquareText, PhoneCall, RefreshCw, ShieldCheck, WifiOff, CheckCircle2 } from 'lucide-react'
import { getOfflinePack, getSavedPlans, saveOfflinePack } from '../utils/storage'
import { formatEmergencyLocation, getCachedEmergencyLocation, requestEmergencyLocation } from '../utils/locationSafety'
import { buildComboLegs, routeCombos } from '../data/transportData'

function savedAt(plan) {
  const value = new Date(plan?.timestamp || 0).getTime()
  return Number.isFinite(value) ? value : 0
}

function newestSavedPlan(pack) {
  const packedPlan = (pack?.savedRoutes || []).find((item) => item?.selectedService) || null
  const localPlan = getSavedPlans().find((item) => item?.selectedService) || null
  if (!packedPlan) return localPlan
  if (!localPlan) return packedPlan
  return savedAt(localPlan) >= savedAt(packedPlan) ? localPlan : packedPlan
}

function bestOfflineBackup(plan) {
  if (!plan) return null
  const backupCombo = routeCombos
    .filter((combo) => combo.label !== (plan.routeCombo || `${plan.transportMode || 'Train'} only`))
    .sort((a, b) => (b.emergencyFit + b.reliability + b.cost) - (a.emergencyFit + a.reliability + a.cost))[0]
  if (!backupCombo) return null
  return { ...backupCombo, legs: buildComboLegs(backupCombo, plan) }
}

function serviceValue(service, ...keys) {
  for (const key of keys) {
    if (service?.[key] !== undefined && service?.[key] !== null && service?.[key] !== '') return service[key]
  }
  return ''
}

function savedService(plan) {
  return plan?.selectedService || null
}

function locationSmsMessage(plan, service, location) {
  const serviceName = serviceValue(service, 'serviceName', 'service', 'trainName', 'name', 'operator')
  const serviceCode = serviceValue(service, 'code', 'trainNumber', 'trainNo', 'flightNumber', 'serviceNumber')
  const locationLine = location
    ? `${Number(location.latitude).toFixed(6)}, ${Number(location.longitude).toFixed(6)} :  ${formatEmergencyLocation(location)}`
    : 'GPS location unavailable. Please call me and ask for my nearest landmark.'

  return [
    'TRAVELMATE LOCATION SHARE',
    plan ? `Journey: ${plan.from || 'Origin'} to ${plan.to || 'Destination'}` : 'Journey: No saved route available',
    plan?.date ? `Travel date: ${plan.date}` : '',
    serviceName ? `Saved service: ${serviceName}${serviceCode ? ` (${serviceCode})` : ''}` : '',
    plan?.pnrNumber ? `PNR: ${plan.pnrNumber}` : '',
    plan?.pnrStatus?.currentStatus ? `PNR current status: ${plan.pnrStatus.currentStatus}` : '',
    plan?.pnrStatus?.bookingStatus ? `PNR booking status: ${plan.pnrStatus.bookingStatus}` : '',
    `Current location: ${locationLine}`,
    'Please contact me if I do not respond. For urgent danger in India, call 112.'
  ].filter(Boolean).join('\n')
}

export default function OfflineOnlyMode({ status, toast }) {
  const [sharingLocation, setSharingLocation] = useState(false)
  const pack = getOfflinePack()
  const plan = newestSavedPlan(pack)
  const backup = bestOfflineBackup(plan)
  const service = savedService(plan)

  function refreshPack() {
    saveOfflinePack()
    toast?.('Offline pack updated on this device.')
    window.location.reload()
  }

  async function shareLocationBySms() {
    if (sharingLocation) return
    setSharingLocation(true)

    try {
      const result = await requestEmergencyLocation({ timeout: 12_000, maximumAge: 60_000 })
      const location = result.location || getCachedEmergencyLocation()
      const message = locationSmsMessage(plan, service, location)
      window.location.href = `sms:?body=${encodeURIComponent(message)}`
      toast?.(location
        ? 'SMS opened with your current location and saved journey. Review it and tap Send.'
        : 'SMS opened without GPS. Add a nearby landmark before tapping Send.')
    } finally {
      setSharingLocation(false)
    }
  }

  const serviceName = serviceValue(service, 'serviceName', 'service', 'trainName', 'name', 'operator')
  const serviceCode = serviceValue(service, 'code', 'trainNumber', 'trainNo', 'flightNumber', 'serviceNumber')
  const departure = serviceValue(service, 'departure', 'depart', 'departureTime')
  const arrival = serviceValue(service, 'arrival', 'arrive', 'arrivalTime')
  const fare = serviceValue(service, 'fare', 'price', 'amount')

  return (
    <main className="mx-auto max-w-[1200px] tv:max-w-[1600px] px-gutter-md md:px-page-margin py-gutter-lg tv:py-12 bg-light-surface min-h-screen text-light-on-surface">
      <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-10 shadow-sm">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-label-md border border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container">
          <WifiOff size={14} aria-hidden="true" /> Offline Mode Active
        </span>
        <h1 className="mt-4 font-headline text-headline-lg sm:text-display-lg tv:text-[54px] text-light-on-surface tracking-tight">TravelMate Offline Pack</h1>
        <p className="mt-2 max-w-3xl text-body-md sm:text-body-lg text-light-on-surface-variant leading-relaxed">
          Internet is unavailable, so live search, booking checks, API refresh, maps and heavy comparison panels are hidden. Your newest saved route, exact selected service, PNR and the last successfully checked PNR status remain available.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" className="btn-soft cursor-pointer" onClick={refreshPack}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh local pack
          </button>
          <button type="button" className="btn-primary cursor-pointer" onClick={shareLocationBySms} disabled={sharingLocation}>
            <MessageSquareText size={16} aria-hidden="true" /> {sharingLocation ? 'Getting location...' : 'Share location by SMS'}
          </button>
          <a className="btn-danger" href="tel:112">
            <PhoneCall size={16} aria-hidden="true" /> Call 112
          </a>
        </div>
        <p className="mt-3 text-label-md text-light-on-surface-variant">
          GPS can work without internet when device location is enabled. SMS requires cellular service, and you must review and send the message from your phone.
        </p>
      </section>

      {!plan ? (
        <section className="mt-6 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-10 shadow-sm">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-md bg-warning-container text-on-warning-container border border-warning/30 flex items-center justify-center shrink-0">
              <ShieldCheck size={20} aria-hidden="true" />
            </div>
            <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">No saved journey found</h2>
          </div>
          <p className="mt-2 text-body-md tv:text-body-lg text-light-on-surface-variant leading-relaxed">
            When internet returns, open Planner, check live results, choose one exact provider service and save it. That exact service will then appear here during no-network situations.
          </p>
        </section>
      ) : (
        <section className="mt-6 grid gap-gutter-lg lg:grid-cols-12 items-start">
          <article className="lg:col-span-7 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-label-sm font-semibold uppercase tracking-wider text-light-primary">Saved Journey Snapshot</span>
                <h2 className="mt-1 font-headline text-headline-md sm:text-headline-lg text-light-on-surface tracking-tight">{plan.from} to {plan.to}</h2>
                <p className="mt-1 text-body-md text-light-on-surface-variant">
                  Destination: {plan.to} · Mode: {plan.transportMode || 'Train'} · Date: {plan.date || 'Saved date'}
                </p>
                <p className="mt-1 text-body-md text-light-on-surface-variant">PNR: {plan.pnrNumber || (plan.bookingStatus ? 'No real PNR issued by demo booking' : 'Waiting for authorized booking provider')}</p>
                {plan.bookingReference && <p className="mt-1 text-body-md text-light-on-surface-variant">Booking reference: {plan.bookingReference}</p>}
                {plan.bookingStatus && <p className="mt-1 text-body-md text-light-on-surface-variant">Booking state: {plan.bookingStatus}</p>}
                {plan.pnrStatus && <p className="mt-1 text-body-md text-light-on-surface-variant">Saved PNR status: {plan.pnrStatus.currentStatus || plan.pnrStatus.bookingStatus || 'Passenger status saved'} · Chart {String(plan.pnrStatus.chartStatus || 'not returned')}</p>}
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-secondary-container px-3.5 py-1 text-label-md font-semibold text-light-on-secondary-container">
                <CheckCircle2 size={14} className="text-light-primary" aria-hidden="true" /> Offline ready
              </span>
            </div>
            {service ? (
              <div className="mt-5 rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 text-body-md text-light-on-surface space-y-1">
                <p><b>Exact saved service:</b> {serviceName || 'Provider service'} ({serviceCode || 'Code unavailable'})</p>
                <p><b>Path:</b> {serviceValue(service, 'from', 'source') || plan.from} to {serviceValue(service, 'to', 'destination') || plan.to}</p>
                <p><b>Timing:</b> <span className="tabular-nums">{departure || 'Check provider'} to {arrival || 'Check provider'}</span> · {serviceValue(service, 'duration', 'travelTime') || 'Duration unavailable'}</p>
                <p><b>Fare estimate:</b> <span className="tabular-nums">{fare ? `₹${fare}` : 'Check provider'}</span> · {serviceValue(service, 'status', 'availability') || 'Provider verification required'}</p>
                <p><b>Provider:</b> {service.provider || plan.selectedProvider || 'Provider verification required'}</p>
                <p className="pt-1 text-label-md text-light-on-surface-variant">This is the last saved provider result and PNR snapshot. Final live availability and current PNR status still need official verification.</p>
              </div>
            ) : (
              <div className="mt-5 rounded-md border border-warning/30 bg-warning-container p-4 text-body-md text-on-warning-container font-medium">
                No exact service is attached yet. When online, select a live result and save the trip.
              </div>
            )}
          </article>

          <article className="lg:col-span-5 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 shadow-sm">
            <h2 className="flex items-center gap-2 font-headline text-headline-md text-light-on-surface tracking-tight">
              <ShieldCheck className="text-light-primary" aria-hidden="true" /> Best practical backup
            </h2>
            {backup ? (
              <div className="mt-4 space-y-3">
                <p className="rounded-md border border-info/30 bg-info-container px-3.5 py-2 font-semibold text-on-info-container text-body-md">{backup.label}</p>
                {backup.legs.map((leg) => (
                  <p key={`${backup.label}-${leg.leg}`} className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3 text-body-md text-light-on-surface">
                    <b className="font-semibold">{leg.mode}:</b> {leg.service} · <span className="tabular-nums">{leg.depart} to {leg.arrive} · ₹{leg.fare}</span>
                  </p>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 text-body-md text-light-on-surface-variant">
                Save a journey with a selected train, bus or flight to see local multi-modal backup legs here.
              </p>
            )}
          </article>
        </section>
      )}
    </main>
  )
}
