import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Save, UserRound, Info, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus.js'

const PROFILE_KEY = 'travelmate-user-profile'

export function getUserProfile() {
  try { return JSON.parse(localStorage.getItem(PROFILE_KEY)) || null } catch { return null }
}

function saveProfile(profile) {
  localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...profile, savedAt: new Date().toISOString(), localOnly: true }))
}

function FieldLabel({ htmlFor, label, optional }) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold text-light-on-surface mb-1">
      {label}
      {optional && <span className="ml-1 text-[11px] font-normal text-light-on-surface-variant">(optional)</span>}
    </label>
  )
}

function FormInput({ id, ...props }) {
  return (
    <input
      id={id}
      className="w-full min-h-[40px] px-3 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface text-sm placeholder-light-outline focus:outline-none focus:border-light-primary focus:ring-1 focus:ring-light-primary transition shadow-xs"
      {...props}
    />
  )
}

export default function OnboardingModal({ toast, forceOpen = false, onClose }) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const [profile, setProfile] = useState({ name: '', phone: '', email: '', irctcUsername: '', emergencyContact: '' })

  function close() {
    setOpen(false)
    onClose?.()
  }

  const dialogRef = useDialogFocus({ isOpen: open, onClose: close })

  useEffect(() => {
    if (!forceOpen) return
    const existing = getUserProfile()
    if (existing) setProfile((old) => ({ ...old, ...existing }))
    setSaved(false)
    setOpen(true)
  }, [forceOpen])

  const validProfile = useMemo(() => (
    profile.name.trim().length >= 2 &&
    (!profile.phone || /^[0-9]{10}$/.test(profile.phone.trim())) &&
    (!profile.email || /.+@.+\..+/.test(profile.email.trim()))
  ), [profile])

  function handleSave() {
    if (!validProfile) {
      toast?.('Use a name with at least 2 characters and valid optional phone/email fields.')
      return
    }
    saveProfile(profile)
    window.dispatchEvent(new Event('travelmate:profile-updated'))
    setSaved(true)
    toast?.('Local device profile saved.')
  }

  if (!open) return null

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Edit local TravelMate profile"
      aria-labelledby="profile-modal-title"
      aria-describedby="profile-modal-desc"
    >
      <div className="bg-light-surface-container-lowest w-full max-w-lg tv:max-w-2xl rounded-t-xl sm:rounded-lg border border-light-outline-variant shadow-lg max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-light-outline-variant bg-light-surface-container-low shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-DEFAULT bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <UserRound size={16} />
            </div>
            <div>
              <h2 id="profile-modal-title" className="font-headline text-title-md tv:text-headline-md font-bold text-light-on-surface">
                Local Device Profile
              </h2>
              <p className="text-label-md text-light-on-surface-variant">Stored only in this browser</p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            className="w-11 h-11 flex items-center justify-center rounded-md text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary cursor-pointer"
            aria-label="Close profile dialog"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 tv:px-8 tv:py-6">
          <p id="profile-modal-desc" className="text-body-md text-light-on-surface-variant leading-relaxed mb-4">
            This is not an account or identity verification. Clerk handles sign-in when configured.
            These optional details stay in this browser and are cleared when the signed-in account changes or signs out.
          </p>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="pm-name" label="Full name" />
              <FormInput
                id="pm-name"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                placeholder="Passenger name as on government ID"
                autoComplete="name"
              />
            </div>
            <div>
              <FieldLabel htmlFor="pm-phone" label="Phone number" optional />
              <FormInput
                id="pm-phone"
                inputMode="numeric"
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                placeholder="10-digit mobile"
                autoComplete="tel"
              />
            </div>
            <div>
              <FieldLabel htmlFor="pm-email" label="Email" optional />
              <FormInput
                id="pm-email"
                type="email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                placeholder="name@domain.in"
                autoComplete="email"
              />
            </div>
            <div>
              <FieldLabel htmlFor="pm-irctc" label="IRCTC username" optional />
              <FormInput
                id="pm-irctc"
                value={profile.irctcUsername}
                onChange={(e) => setProfile({ ...profile, irctcUsername: e.target.value })}
                placeholder="For manual portal entry"
                autoComplete="username"
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="pm-emergency" label="Emergency contact phone" optional />
              <FormInput
                id="pm-emergency"
                inputMode="numeric"
                value={profile.emergencyContact}
                onChange={(e) => setProfile({ ...profile, emergencyContact: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                placeholder="Family or trusted contact"
              />
            </div>

            {/* High-Contrast Clear Info Box */}
            <div className="sm:col-span-2 flex gap-2.5 p-3 rounded-md bg-warning-container border border-warning/30">
              <Info size={16} className="text-on-warning-container shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-label-md text-on-warning-container leading-relaxed font-medium">
                Local browser storage is convenient, not a secure identity store. Do not enter passwords, card data, OTPs, Aadhaar numbers or passport numbers here.
              </p>
            </div>

            <button
              className="sm:col-span-2 inline-flex items-center justify-center gap-2 min-h-[44px] tv:min-h-[52px] px-6 rounded-md bg-light-primary hover:bg-light-primary-container text-light-on-primary font-semibold text-label-lg transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:opacity-50 disabled:cursor-not-allowed shadow-sm cursor-pointer"
              type="button"
              onClick={handleSave}
              disabled={!validProfile}
            >
              <Save size={16} />
              Save local profile
            </button>
          </div>

          {saved && (
            <div
              className="mt-3.5 flex gap-2.5 p-3 rounded-md border border-light-outline-variant bg-light-secondary-container"
              role="status"
            >
              <CheckCircle2 size={16} className="text-light-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-light-on-secondary-container text-label-md">Local profile saved</p>
                <p className="text-label-md text-light-on-secondary-container/90 mt-0.5">No OTP or identity verification was performed.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
