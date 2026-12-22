import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Copy, MapPin, MessageCircle, Phone, Send } from 'lucide-react'
import { emergencyFlows, emergencyNumber } from '../data/emergencyData'
import { usePageMetadata } from '../hooks/usePageMetadata'

const CONTACT_KEY = 'travelmate-emergency-contacts'

function getContacts() {
  try {
    return JSON.parse(localStorage.getItem(CONTACT_KEY)) || []
  } catch {
    return []
  }
}

function normalizeIndianPhone(phone = '') {
  const digits = String(phone).replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  return digits
}

const FLOW_ALIASES = {
  '139-railways': 'theft',
  '139': 'theft',
  '112': 'medical',
  '108': 'medical'
}

export default function EmergencyDetail({ toast }) {
  const { id } = useParams()
  const resolvedId = FLOW_ALIASES[id] || id
  const flow = emergencyFlows[resolvedId]

  usePageMetadata({
    title: flow?.title ? `${flow.title} | TravelMate Emergency Guide` : 'Emergency Guide | TravelMate',
    description: 'Emergency step-by-step assistance, official helpline dialers, and coordinate sharing.'
  })

  if (!flow) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link to="/safety" className="btn-soft inline-flex items-center gap-2"><ArrowLeft size={16} />Back to Safety Mode</Link>
        <h1 className="mt-6 text-3xl font-black text-gray-900">Emergency flow not found</h1>
      </div>
    )
  }

  async function copy(text, label = 'Copied') {
    try {
      await navigator.clipboard.writeText(text)
      toast?.(label)
    } catch {
      toast?.('Copy failed. Long press and copy manually.')
    }
  }

  function captureLocation() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve('Location unavailable. Enter nearest landmark manually.')
        return
      }
      navigator.geolocation.getCurrentPosition((pos) => {
        resolve(`https://maps.google.com/?q=${pos.coords.latitude},${pos.coords.longitude}`)
      }, () => resolve('Location permission denied. Share nearest landmark manually.'), { enableHighAccuracy: true, timeout: 9000 })
    })
  }

  async function shareMedicalLocation(channel = 'sms') {
    const loc = await captureLocation()
    const contacts = getContacts()
    const first = contacts.find((item) => normalizeIndianPhone(item.phone))
    const message = `MEDICAL EMERGENCY\nMy current location: ${loc}\nPlease call me and help me reach ambulance ${emergencyNumber.ambulance} / emergency ${emergencyNumber.primary}.`
    await copy(message, 'Medical location alert copied.')

    if (!first) {
      toast?.('No saved emergency contact. Alert copied; add a contact in Safety Mode.')
      return
    }

    if (channel === 'whatsapp') {
      window.open(`https://wa.me/${normalizeIndianPhone(first.phone)}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')
      toast?.('Opening WhatsApp for saved emergency contact. Press send to confirm.')
      return
    }

    window.location.href = `sms:${first.phone}?body=${encodeURIComponent(message)}`
    toast?.('Opening SMS for saved emergency contact. Press send to confirm.')
  }

  const points = flow.importantPoints || flow.checklist || []
  const medicalTarget = getContacts().find((item) => normalizeIndianPhone(item.phone))

  return (
    <div className="mx-auto max-w-[1200px] tv:max-w-[1600px] px-gutter-md md:px-page-margin py-gutter-lg tv:py-12 bg-light-surface min-h-screen text-light-on-surface">
      <Link to="/safety" className="btn-soft inline-flex items-center gap-2"><ArrowLeft size={16} aria-hidden="true" />Back to Passes &amp; Safety</Link>
      <section className="mt-6 grid gap-gutter-lg lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 shadow-sm">
          <span className="badge">Country context: India · Official helpline numbers</span>
          <h1 className="mt-4 font-headline text-headline-lg tv:text-display-lg tracking-tight text-light-on-surface">{flow.title}</h1>
          <p className="mt-2 text-body-md tv:text-body-lg text-light-on-surface-variant">{flow.summary}</p>

          <div className="mt-6 rounded-md border border-light-error/30 bg-light-error-container p-gutter-md">
            <p className="text-label-md font-semibold text-light-on-error-container">{flow.callType} number</p>
            <p className="mt-1 font-headline text-3xl tv:text-4xl font-bold text-light-on-error-container tabular-nums">{flow.number}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href={`tel:${flow.number}`} className="btn-danger inline-flex items-center gap-2"><Phone size={18} aria-hidden="true" />Call Now</a>
              <button type="button" className="btn-soft inline-flex items-center gap-2 cursor-pointer" onClick={() => copy(flow.number, 'Number copied.')}><Copy size={18} aria-hidden="true" />Copy</button>
            </div>
          </div>

          {id === 'medical' && (
            <div className="mt-5 rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md text-label-md text-light-on-surface-variant">
              <h2 className="font-headline text-title-md text-light-on-surface">Medical location alert</h2>
              <p className="mt-1.5 leading-relaxed">This shows who receives the location alert. Browser security requires you to confirm SMS/WhatsApp/dialer in your phone app.</p>
              <p className="mt-3 rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-3 font-semibold text-light-on-surface">SMS/WhatsApp target: {medicalTarget ? `${medicalTarget.name} · ${medicalTarget.phone}` : 'No saved emergency contact yet. Add one in Safety Mode first.'}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn-primary inline-flex items-center gap-2 cursor-pointer" onClick={() => shareMedicalLocation('sms')}><MapPin size={16} aria-hidden="true" />Open SMS with location</button>
                <button type="button" className="btn-soft inline-flex items-center gap-2 cursor-pointer" onClick={() => shareMedicalLocation('whatsapp')}><MessageCircle size={16} aria-hidden="true" />Open WhatsApp</button>
                <a className="btn-danger inline-flex items-center gap-2" href={`tel:${emergencyNumber.ambulance}`}><Send size={16} aria-hidden="true" />Call Ambulance {emergencyNumber.ambulance}</a>
              </div>
            </div>
          )}

          <div className="mt-6 rounded-md border border-warning/30 bg-warning-container p-3.5 text-label-md text-on-warning-container">
            <b>Accuracy policy:</b> Emergency numbers follow official Indian helpline directories. In urgent danger, dial 112 directly.
          </div>
        </div>

        <section className="lg:col-span-7 bg-light-surface-container-lowest rounded-lg border border-light-outline-variant p-gutter-lg tv:p-8 shadow-sm">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/60">
            <h2 className="font-headline text-headline-md tv:text-headline-lg text-light-on-surface">Important points</h2>
          </div>
          <div className="mt-4 grid gap-3">
            {points.map((step, idx) => (
              <div key={step} className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3.5 text-body-md tv:text-body-lg text-light-on-surface flex items-start gap-3">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-light-primary text-light-on-primary text-label-sm shrink-0 mt-0.5 tabular-nums">{idx + 1}</span>
                <span>{step}</span>
              </div>
            ))}
          </div>
        </section>
      </section>
    </div>
  )
}
