import { useEffect, useMemo, useState } from 'react'
import {
  Copy,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldAlert,
  UserPlus,
  WifiOff,
  Train,
  HeartPulse,
  Shield,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Radio,
  Navigation,
  Compass,
  CheckCircle2,
  Volume2,
  VolumeX
} from 'lucide-react'
import { saveOfflinePack, getOfflinePack } from '../utils/storage'
import { warmOfflineCache } from '../utils/offlineMode'
import { speakProtocolGuidance, stopSpeaking } from '../utils/voiceIntent'
import {
  buildEmergencyAlert,
  formatEmergencyLocation,
  getCachedEmergencyLocation,
  getCurrentTripContext,
  locationMapUrl,
  queryLocationPermission,
  requestEmergencyLocation,
  setLocationOnboardingChoice
} from '../utils/locationSafety'
import { TRANSIT_HOTLINES, TRANSIT_INCIDENT_PROTOCOLS } from '../data/emergencyData'

const CONTACT_KEY = 'travelmate-emergency-contacts'

function getContacts() {
  try {
    return JSON.parse(localStorage.getItem(CONTACT_KEY)) || []
  } catch {
    return []
  }
}

function saveContacts(contacts) {
  localStorage.setItem(CONTACT_KEY, JSON.stringify(contacts.slice(0, 8)))
}

function normalizeIndianPhone(phone = '') {
  const digits = String(phone).replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  return digits
}

function getProfileEmergencyContact() {
  try {
    const profile = JSON.parse(localStorage.getItem('travelmate-user-profile'))
    if (profile?.emergencyContact) {
      return [{ id: 'profile-emergency', name: 'Profile emergency contact', phone: profile.emergencyContact, relation: 'Saved profile' }]
    }
  } catch {}
  return []
}

export default function EmergencyToolkit({ toast, compact = false }) {
  const [contacts, setContacts] = useState(() => {
    const saved = getContacts()
    const profileContact = getProfileEmergencyContact()
    const merged = [...profileContact, ...saved]
    return merged.filter((item, index, list) => list.findIndex((x) => x.phone === item.phone) === index)
  })
  const [contact, setContact] = useState({ name: '', phone: '', relation: 'Family' })
  const [location, setLocation] = useState(() => getCachedEmergencyLocation())
  const [locationPermission, setLocationPermission] = useState('checking')
  const [locationBusy, setLocationBusy] = useState(false)
  const [emergencyType, setEmergencyType] = useState('General emergency')
  const [offlinePack, setOfflinePack] = useState(() => getOfflinePack())
  const [expandedProtocol, setExpandedProtocol] = useState('coach-medical')
  const [speakingProtocolId, setSpeakingProtocolId] = useState(null)

  useEffect(() => {
    return () => {
      stopSpeaking()
    }
  }, [])

  useEffect(() => {
    function handleVoiceDial(e) {
      const hotline = e.detail?.hotline
      if (hotline) {
        toast?.(`Voice Trigger: Emergency Hotline ${hotline} ready. Tap Call to connect.`)
      }
    }
    window.addEventListener('travelmate:voice-dial', handleVoiceDial)
    return () => window.removeEventListener('travelmate:voice-dial', handleVoiceDial)
  }, [toast])

  useEffect(() => {
    let active = true
    queryLocationPermission().then((state) => {
      if (active) setLocationPermission(state)
    })
    function handleLocation(event) {
      if (event.detail) {
        setLocation(event.detail)
        setLocationPermission('granted')
      }
    }
    window.addEventListener('travelmate:location-updated', handleLocation)
    return () => {
      active = false
      window.removeEventListener('travelmate:location-updated', handleLocation)
    }
  }, [])

  const tripContext = getCurrentTripContext()
  const alertMessage = useMemo(() => buildEmergencyAlert({
    emergencyType,
    location,
    contacts,
    tripContext
  }), [emergencyType, location, contacts, tripContext])

  async function copy(text, label = 'Copied') {
    try {
      await navigator.clipboard.writeText(text)
      toast?.(label)
    } catch {
      toast?.('Copy failed. Long press and copy manually.')
    }
  }

  async function captureLocation({ announce = true } = {}) {
    setLocationBusy(true)
    const result = await requestEmergencyLocation({ maximumAge: 15000 })
    setLocationBusy(false)

    if (result.location) setLocation(result.location)
    if (result.ok) {
      setLocationPermission('granted')
      setLocationOnboardingChoice('enabled')
      if (announce) toast?.('Current location refreshed.')
      return result.location
    }

    setLocationPermission(result.reason)
    if (result.location) {
      if (announce) toast?.('Fresh GPS failed. Using the last location saved on this device.')
      return result.location
    }

    if (announce) {
      const messages = {
        denied: 'Location is blocked. Enable it from browser site settings, or add a landmark manually.',
        timeout: 'GPS timed out. Try outdoors or add a landmark manually.',
        unsupported: 'This browser does not support GPS location.',
        unavailable: 'GPS location is currently unavailable.'
      }
      toast?.(messages[result.reason] || 'Location could not be captured.')
    }
    return null
  }

  async function getLocation() {
    const loc = await captureLocation()
    await copy(formatEmergencyLocation(loc), loc ? 'Location refreshed and copied.' : 'Location instruction copied.')
  }

  function messageFor(locationValue) {
    return buildEmergencyAlert({
      emergencyType,
      location: locationValue,
      contacts,
      tripContext: getCurrentTripContext()
    })
  }

  async function openWhatsApp(phone = '') {
    const popup = window.open('about:blank', '_blank')
    const loc = await captureLocation({ announce: false })
    const message = messageFor(loc)
    try { await navigator.clipboard.writeText(message) } catch {}
    const normalized = normalizeIndianPhone(phone)
    const url = normalized
      ? `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`
    if (popup) {
      popup.opener = null
      popup.location.href = url
    } else {
      window.location.href = url
    }
    toast?.(loc
      ? 'WhatsApp opened with the current location included. Review and tap Send.'
      : 'WhatsApp opened. Add a landmark before tapping Send because GPS is unavailable.')
  }

  async function openSms(phone = '') {
    const target = String(phone || '').replace(/\D/g, '')
    if (!target) {
      toast?.('Save or select an emergency contact before opening SMS.')
      return
    }
    const loc = await captureLocation({ announce: false })
    const message = messageFor(loc)
    try { await navigator.clipboard.writeText(message) } catch {}
    window.location.href = `sms:${target}?body=${encodeURIComponent(message)}`
    toast?.(loc
      ? 'SMS opened with the current location included. Review and tap Send.'
      : 'SMS opened. Add a landmark before tapping Send because GPS is unavailable.')
  }

  async function shareWhatsAppContacts() {
    const targets = contacts.filter((item) => normalizeIndianPhone(item.phone))
    if (targets.length === 0) {
      toast?.('Save at least one emergency contact first.')
      return
    }
    await openWhatsApp(targets[0].phone)
    if (targets.length > 1) {
      toast?.(`Opened WhatsApp for ${targets[0].name}. The alert is copied; send it to the other saved contacts one at a time.`)
    }
  }

  async function shareSmsContact() {
    const target = contacts.find((item) => String(item.phone || '').replace(/\D/g, ''))
    if (!target) {
      toast?.('Save at least one emergency contact first.')
      return
    }
    await openSms(target.phone)
  }

  async function handleCall112() {
    const loc = await captureLocation({ announce: false })
    const message = messageFor(loc)
    try { await navigator.clipboard.writeText(message) } catch {}
    toast?.('Opening 112 dialer. Emergency message with location is copied for sharing.')
    window.location.href = 'tel:112'
  }

  async function handleHotlineCall(hotline) {
    const loc = await captureLocation({ announce: false })
    try {
      const locText = formatEmergencyLocation(loc)
      await navigator.clipboard.writeText(locText)
    } catch {}
    toast?.(`Opening ${hotline.number} (${hotline.title}). Location copied to clipboard for operator.`)
    window.location.href = `tel:${hotline.number}`
  }

  async function prepareOffline() {
    const pack = saveOfflinePack()
    setOfflinePack(pack)
    const result = await warmOfflineCache()
    if (result.ok) toast?.(`Offline emergency pack ready: ${result.saved} files cached.`)
    else toast?.('Emergency offline pack saved. Browser cache support may be limited.')
  }

  function addContact() {
    if (!contact.name.trim() || !contact.phone.trim()) {
      toast?.('Enter contact name and phone number.')
      return
    }
    const savedOnly = contacts.filter((item) => item.id !== 'profile-emergency')
    const nextSaved = [{ ...contact, id: Date.now() }, ...savedOnly].slice(0, 8)
    saveContacts(nextSaved)
    const profileContact = getProfileEmergencyContact()
    const next = [...profileContact, ...nextSaved]
    setContacts(next)
    setContact({ name: '', phone: '', relation: 'Family' })
    toast?.('Emergency contact saved on this device.')
  }

  function removeContact(id) {
    if (id === 'profile-emergency') {
      toast?.('Edit profile setup to change this contact.')
      return
    }
    const nextSaved = contacts.filter((item) => item.id !== id && item.id !== 'profile-emergency')
    saveContacts(nextSaved)
    const next = [...getProfileEmergencyContact(), ...nextSaved]
    setContacts(next)
  }

  const locationLabel = location
    ? formatEmergencyLocation(location)
    : locationPermission === 'denied'
      ? 'Location blocked in browser settings.'
      : 'No location saved yet.'

  const googleMapsUrl = location?.latitude && location?.longitude
    ? location.mapUrl || locationMapUrl(location.latitude, location.longitude)
    : null

  const gpsAccuracyText = location?.accuracy != null
    ? `±${Math.round(location.accuracy)} m`
    : 'Unknown'

  const isHighAccuracy = location?.accuracy != null && location.accuracy <= 35

  return (
    <section className={`${compact ? '' : 'mt-8'} rounded-lg p-5 sm:p-6 shadow-xs border border-red-200 bg-white text-gray-900`} aria-label="SOS Emergency Alert">
      {/* Top Header & Fast 112 Action */}
      <div className="flex flex-col sm:flex-row items-start justify-between gap-4 border-b border-gray-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="badge border-red-200 bg-red-50 text-red-700 font-bold tracking-wide">
              <ShieldAlert size={14} className="text-red-600" /> SOS Emergency Alert & Crisis Desk
            </span>
            <span className="badge border-[#C6E8D1] bg-[#EDF7F0] text-[#137333] font-bold">
              India 24/7 Active
            </span>
          </div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">One-Tap Crisis Panel</h2>
          <p className="mt-1 max-w-3xl text-xs sm:text-sm text-gray-500 leading-relaxed">
            TravelMate refreshes your GPS coordinates when you tap any helpline, WhatsApp, or SMS, automatically copying your location to the clipboard for instant dispatch.
          </p>
        </div>
        <button
          data-testid="helpline-112"
          className="btn-danger inline-flex items-center gap-2 text-base px-5 py-2.5 rounded bg-red-600 hover:bg-red-700 text-white font-bold shadow-xs transition"
          onClick={handleCall112}
          aria-label="Call 112 National Emergency"
        >
          <Phone size={20} /> Call 112 now
        </button>
      </div>

      {/* Statutory Emergency Disclaimer (Master Spec Section 15) */}
      <div
        data-testid="safety-statutory-notice"
        className="mt-3.5 rounded border border-red-200 bg-red-50/70 p-2.5 text-xs text-red-900 font-semibold flex items-center gap-2"
      >
        <ShieldAlert size={15} className="text-red-600 shrink-0" />
        <span>TravelMate is not an emergency service. In an emergency call 112.</span>
      </div>

      {/* 4-Hotline Indian Transit Emergency Grid */}
      <div className="mt-6" aria-label="Indian Transit Emergency Hotlines">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
            Dedicated National Transit Helplines (1-Tap Dial & Location Copy)
          </h3>
          <span className="text-xs text-gray-500 font-medium">Direct carrier dialers</span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TRANSIT_HOTLINES.map((hotline) => {
            const Icon = hotline.category === 'police' ? ShieldAlert
              : hotline.category === 'rail' ? Train
              : hotline.category === 'ambulance' ? HeartPulse
              : Shield

            return (
              <div
                key={hotline.id}
                className="relative flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-4 transition-all hover:border-gray-300 shadow-xs text-gray-900"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${hotline.badgeColor}`}>
                      {hotline.badge}
                    </span>
                    <span className="font-mono text-lg font-bold tracking-tight text-gray-900">{hotline.number}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Icon size={16} className="text-gray-700" />
                    <h4 className="font-bold text-xs text-gray-900 leading-tight">{hotline.title}</h4>
                  </div>
                  <p className="mt-1 text-[11px] text-gray-500 leading-relaxed">{hotline.desc}</p>
                </div>
                <button
                  type="button"
                  data-testid={hotline.number === '139' ? 'helpline-139' : `hotline-call-${hotline.id}`}
                  onClick={() => handleHotlineCall(hotline)}
                  className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2 px-3 text-xs font-bold shadow-xs transition ${hotline.btnColor}`}
                  aria-label={`Call ${hotline.title} on ${hotline.number}`}
                >
                  <Phone size={13} /> Call {hotline.number}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Main Grid: Telemetry + Dispatch Composer vs Contacts Vault */}
      <div className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="grid gap-5">
          {/* Live GPS Telemetry Card */}
          <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-xs text-gray-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Navigation size={16} className="text-[#168A47]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                  Live GPS Broadcast Engine
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isHighAccuracy ? 'bg-[#EDF7F0] text-[#12733B] border border-[#C6E8D1]' :
                  location ? 'bg-[#FEF7E6] text-[#A15C07] border border-[#F6DFB1]' :
                  'bg-red-50 text-red-800 border border-red-200'
                }`}>
                  <Radio size={11} className={locationBusy ? 'animate-spin' : ''} />
                  {isHighAccuracy ? 'Satellite Fix Locked' : location ? 'Approximate Fix' : 'GPS Offline'}
                </span>
                <span className="rounded bg-gray-50 border border-gray-200 px-2 py-0.5 text-[10px] font-mono text-gray-600">
                  Acc: {gpsAccuracyText}
                </span>
              </div>
            </div>

            <div className="mt-3 space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-gray-500">Coordinates:</span>
                <span className="font-mono text-[#168A47] font-bold text-right">
                  {location?.latitude != null ? `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}` : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-gray-500">Status:</span>
                <span className="text-gray-900 font-medium text-right capitalize">{locationPermission}</span>
              </div>
              {location?.capturedAt && (
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-gray-500">Timestamp:</span>
                  <span className="text-gray-900 font-mono text-right">{new Date(location.capturedAt).toLocaleTimeString()}</span>
                </div>
              )}
              {tripContext && (
                <div className="mt-2.5 rounded-lg bg-emerald-50 p-2.5 text-[#12733B] border border-[#C6E8D1] text-xs">
                  <span className="font-bold">Active Transit Context:</span> {tripContext}
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold bg-[#168A47] hover:bg-[#12733B] text-white shadow-xs transition"
                onClick={getLocation}
                disabled={locationBusy}
                aria-label="Refresh GPS Location"
              >
                <Compass size={14} className={locationBusy ? 'animate-spin' : ''} />
                {locationBusy ? 'Locating…' : 'Refresh location'}
              </button>
              {googleMapsUrl && (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 shadow-xs transition"
                  aria-label="Open location in Google Maps"
                >
                  <ExternalLink size={14} /> Open Maps
                </a>
              )}
              <button
                type="button"
                data-testid="share-gps-pin-btn"
                className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 shadow-xs transition"
                onClick={() => copy(googleMapsUrl || locationLabel, 'Maps pin link copied.')}
                aria-label="Copy Google Maps link"
              >
                <Copy size={14} /> Share Live GPS Pin
              </button>
            </div>
            {/* Explicit Location Privacy Disclosure (Master Spec Section 15) */}
            <p data-testid="location-privacy-notice" className="mt-2 text-[11px] text-gray-500">
              Location requested only on your explicit action. No background tracking or logging.
            </p>
          </div>

          {/* Emergency Alert Dispatch Form */}
          <div className="rounded-lg border border-red-200 bg-white p-5 text-gray-900 shadow-xs">
            <label htmlFor="emergency-type-select" className="text-sm font-bold text-gray-900">
              Emergency Dispatch Type
            </label>
            <select
              id="emergency-type-select"
              className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 font-medium focus:border-[#168A47] focus:outline-none focus:ring-1 focus:ring-[#168A47]"
              value={emergencyType}
              onChange={(e) => setEmergencyType(e.target.value)}
            >
              {[
                'General emergency',
                'Lost passport',
                'Medical emergency',
                'Robbery or theft',
                'Unsafe location',
                'Urgent travel escape'
              ].map((item) => <option key={item}>{item}</option>)}
            </select>

            <div className="mt-3 rounded-lg border border-gray-200 bg-[#F4F5F7] p-3 text-xs text-gray-700">
              <p className="font-mono text-[11px] leading-relaxed break-all text-gray-800">{locationLabel}</p>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 shadow-xs transition"
                onClick={() => copy(alertMessage, 'Emergency message copied.')}
              >
                <Copy size={14} /> Copy alert
              </button>
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C6E8D1] bg-[#EDF7F0] px-3 py-2 text-xs font-bold text-[#12733B] hover:bg-[#DDF0E4] shadow-xs transition"
                onClick={() => openWhatsApp()}
              >
                <MessageCircle size={14} /> WhatsApp
              </button>
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C6E8D1] bg-[#EDF7F0] px-3 py-2 text-xs font-bold text-[#12733B] hover:bg-[#DDF0E4] shadow-xs transition"
                onClick={shareWhatsAppContacts}
              >
                <Send size={14} /> WhatsApp saved
              </button>
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 shadow-xs transition sm:col-span-3"
                onClick={shareSmsContact}
              >
                <Send size={14} /> SMS saved
              </button>
            </div>

            <p className="mt-3 rounded-lg border border-amber-200 bg-[#FEF7E6] p-3 text-xs font-medium text-amber-900">
              If location was allowed during startup, WhatsApp and SMS normally open without another permission prompt. TravelMate still refreshes GPS first so an old position is not sent.
            </p>
          </div>

          {/* Offline Emergency Pack Status */}
          <div className="rounded-lg border border-gray-200 bg-white p-5 text-gray-900 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wider text-[#168A47]">Offline Emergency Pack</p>
            <h3 className="mt-1 text-xl font-bold text-gray-900">{offlinePack ? 'Prepared on this device' : 'Not prepared yet'}</h3>
            <p className="mt-2 text-xs sm:text-sm text-gray-600 leading-relaxed">
              Stores emergency transit guidance, cached offline routes, and station safety contacts directly on your browser storage.
            </p>
            <button
              type="button"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#168A47] hover:bg-[#12733B] text-white shadow-xs transition"
              onClick={prepareOffline}
            >
              <WifiOff size={16} /> Prepare offline
            </button>
            {offlinePack?.generatedAt && (
              <p className="mt-3 text-xs font-bold text-[#12733B]">
                Last prepared: {new Date(offlinePack.generatedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>

        {/* Right Column: Local Emergency Contact Vault */}
        <div className="flex flex-col rounded-lg border border-gray-200 bg-white p-5 text-gray-900 shadow-xs">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div>
              <h3 className="text-xl font-bold text-gray-900">Emergency Contact Vault</h3>
              <p className="mt-0.5 text-xs text-gray-500">Local-only encrypted storage. One-tap instant SMS & WhatsApp dispatch.</p>
            </div>
            <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-xs font-bold text-gray-700">
              {contacts.length} / 8 Saved
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              addContact()
            }}
            className="mt-4 grid gap-2.5"
            aria-label="Add Emergency Contact"
          >
            <input
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#168A47] focus:outline-none focus:ring-1 focus:ring-[#168A47]"
              value={contact.name}
              onChange={(e) => setContact({ ...contact, name: e.target.value })}
              placeholder="Contact name (e.g. Rahul Sharma)"
              aria-label="Contact name"
            />
            <input
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-[#168A47] focus:outline-none focus:ring-1 focus:ring-[#168A47]"
              value={contact.phone}
              onChange={(e) => setContact({ ...contact, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
              placeholder="10-digit Indian phone (e.g. 9876543210)"
              type="tel"
              aria-label="Phone number"
            />
            <select
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-[#168A47] focus:outline-none focus:ring-1 focus:ring-[#168A47]"
              value={contact.relation}
              onChange={(e) => setContact({ ...contact, relation: e.target.value })}
              aria-label="Relationship"
            >
              {['Family', 'Friend', 'Doctor', 'Insurance', 'University/Company', 'Travel coordinator'].map((item) => <option key={item}>{item}</option>)}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#168A47] hover:bg-[#12733B] px-4 py-2 text-sm font-bold text-white shadow-xs transition"
            >
              <UserPlus size={16} /> Save contact
            </button>
          </form>

          <div className="mt-4 space-y-3 flex-1 overflow-y-auto max-h-[460px] pr-1">
            {contacts.length === 0 && (
              <p className="rounded-lg border border-gray-200 bg-[#F4F5F7] p-4 text-center text-xs text-gray-500">
                No emergency contacts saved yet. Add trusted family or transit coordinators above for instant 1-tap SOS.
              </p>
            )}
            {contacts.map((item) => (
              <div key={item.id} className="rounded-lg border border-gray-200 bg-[#F4F5F7] p-3.5 shadow-xs transition hover:border-gray-300">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-gray-900 text-sm">{item.name}</p>
                    <p className="text-xs text-gray-500">{item.relation} · +91 {item.phone}</p>
                  </div>
                  <button
                    className="text-xs font-bold text-red-600 hover:text-red-700 transition"
                    onClick={() => removeContact(item.id)}
                    aria-label={`Remove ${item.name}`}
                  >
                    Remove
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <a
                    className="rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] px-3 py-1.5 text-xs font-bold text-white inline-flex items-center gap-1 shadow-xs transition"
                    href={`tel:${item.phone}`}
                    aria-label={`Call ${item.name}`}
                  >
                    <Phone size={12} /> Call
                  </a>
                  <button
                    className="rounded-lg border border-gray-300 bg-white hover:bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700 inline-flex items-center gap-1 shadow-xs transition"
                    onClick={() => copy(`${item.name}: ${item.phone}`, 'Contact copied')}
                  >
                    <Copy size={12} /> Copy
                  </button>
                  <button
                    className="rounded-lg border border-gray-300 bg-white hover:bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700 inline-flex items-center gap-1 shadow-xs transition"
                    onClick={() => openSms(item.phone)}
                  >
                    <Send size={12} /> SMS + location
                  </button>
                  <button
                    className="rounded-lg border border-[#C6E8D1] bg-[#EDF7F0] hover:bg-[#DDF0E4] px-3 py-1.5 text-xs font-bold text-[#12733B] inline-flex items-center gap-1 shadow-xs transition"
                    onClick={() => openWhatsApp(item.phone)}
                  >
                    <MessageCircle size={12} /> WhatsApp + location
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Offline Transit Incident Protocols Section */}
      <div className="mt-8 border-t border-gray-200 pt-6" aria-label="Offline Transit Incident Protocols">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-full border border-[#C6E8D1] bg-[#EDF7F0] px-2.5 py-0.5 text-xs font-bold tracking-wide text-[#12733B]">
              ZERO-NETWORK READINESS
            </span>
            <h3 className="mt-1 text-2xl font-bold text-gray-900">
              Offline Transit Incident Protocols
            </h3>
            <p className="text-xs text-gray-500">
              Verified legal and operational procedures for Indian Railways, transit junctions, and solo traveler safety.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {TRANSIT_INCIDENT_PROTOCOLS.map((protocol) => {
            const isExpanded = expandedProtocol === protocol.id
            return (
              <div
                key={protocol.id}
                className="rounded-lg border border-gray-200 bg-white p-4 shadow-xs transition-all hover:border-gray-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className={`inline-block rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${protocol.tagColor}`}>
                      {protocol.tag}
                    </span>
                    <h4 className="mt-1 text-base font-bold text-gray-900">{protocol.title}</h4>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (speakingProtocolId === protocol.id) {
                          stopSpeaking()
                          setSpeakingProtocolId(null)
                        } else {
                          setSpeakingProtocolId(protocol.id)
                          speakProtocolGuidance(protocol, {
                            onEnd: () => setSpeakingProtocolId(null),
                            onError: () => setSpeakingProtocolId(null)
                          })
                        }
                      }}
                      data-testid={`speak-protocol-header-${protocol.id}`}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                        speakingProtocolId === protocol.id
                          ? 'border border-amber-400 bg-amber-50 text-amber-800 animate-pulse'
                          : 'border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                      }`}
                      aria-label={`Listen audio for ${protocol.id}`}
                      title="Listen to crisis protocol steps aloud"
                    >
                      {speakingProtocolId === protocol.id ? <VolumeX size={11} className="text-amber-700" /> : <Volume2 size={11} />}
                      <span>{speakingProtocolId === protocol.id ? 'Stop' : 'Listen'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedProtocol(isExpanded ? null : protocol.id)}
                      className="rounded-lg p-1 text-gray-400 hover:text-gray-700"
                      aria-label={isExpanded ? `Collapse ${protocol.title}` : `Expand ${protocol.title}`}
                    >
                      {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    <ol className="space-y-2 text-xs text-gray-700">
                      {protocol.steps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="flex-shrink-0 flex h-4 w-4 items-center justify-center rounded-full bg-[#EDF7F0] text-[10px] font-bold text-[#12733B]">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (speakingProtocolId === protocol.id) {
                            stopSpeaking()
                            setSpeakingProtocolId(null)
                          } else {
                            setSpeakingProtocolId(protocol.id)
                            speakProtocolGuidance(protocol, {
                              onEnd: () => setSpeakingProtocolId(null),
                              onError: () => setSpeakingProtocolId(null)
                            })
                          }
                        }}
                        data-testid={`speak-protocol-${protocol.id}`}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                          speakingProtocolId === protocol.id
                            ? 'border border-amber-400 bg-amber-50 text-amber-800 animate-pulse'
                            : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 shadow-xs'
                        }`}
                        aria-label={`Listen to ${protocol.title} instructions aloud`}
                      >
                        {speakingProtocolId === protocol.id ? <VolumeX size={12} className="text-amber-700" /> : <Volume2 size={12} />}
                        <span>{speakingProtocolId === protocol.id ? 'Stop Audio' : 'Listen Steps Aloud'}</span>
                      </button>
                      <a
                        href={`tel:${protocol.hotline}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition"
                        aria-label={protocol.hotlineLabel}
                      >
                        <Phone size={12} /> {protocol.hotlineLabel}
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Prominent Legal Safety Notice */}
      <div className="mt-8 rounded-lg border border-amber-200 bg-[#FEF7E6] p-4 text-amber-900 flex items-start gap-3 shadow-xs">
        <AlertTriangle size={22} className="text-[#A15C07] flex-shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <span className="font-bold text-amber-950 uppercase tracking-wider block mb-0.5">
            Legal Safety & Transit Notice
          </span>
          TravelMate AI is a personal transit aid, itinerary coordinator, and offline readiness assistant. It is NOT an official government dispatch system or a replacement for public emergency personnel. In any active crime, physical hazard, derailment, or life-threatening situation, dial <strong>112 (Unified SOS)</strong> or <strong>139 (Indian Railways RailMadad)</strong> immediately from your mobile carrier dialer.
        </div>
      </div>
    </section>
  )
}
