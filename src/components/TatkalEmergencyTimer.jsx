import { useEffect, useMemo, useRef, useState } from 'react'
import { AlarmClock, BellOff, Clock, TrainFront, Zap, CheckCircle2, AlertCircle } from 'lucide-react'

function nextWindow(hour) {
  const now = new Date()
  const target = new Date(now)
  target.setHours(hour, 0, 0, 0)
  if (target <= now) target.setDate(target.getDate() + 1)
  return target
}

function formatDelta(ms) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hh = String(Math.floor(total / 3600)).padStart(2, '0')
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const ss = String(total % 60).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

function beep() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return
    const ctx = new AudioContext()
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = 880
    oscillator.connect(gain)
    gain.connect(ctx.destination)
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.04)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.7)
    oscillator.start()
    oscillator.stop(ctx.currentTime + 0.75)
  } catch {}
}

export default function TatkalEmergencyTimer({ classType = 'Sleeper' }) {
  const [now, setNow] = useState(() => new Date())
  const [alarmEnabled, setAlarmEnabled] = useState(false)
  const [alarmLeadMinutes, setAlarmLeadMinutes] = useState(5)
  const [alarmFired, setAlarmFired] = useState(false)
  const lastActive = useRef(false)

  const isAc = /AC|1A|2A|3A|3E|CC|EC|Business|Premium/i.test(classType)
  const targetAc = useMemo(() => nextWindow(10), [now.toDateString()])
  const targetNonAc = useMemo(() => nextWindow(11), [now.toDateString()])

  const target = isAc ? targetAc : targetNonAc
  const diff = target - now
  const diffAc = targetAc - now
  const diffNonAc = targetNonAc - now

  const active = diff <= alarmLeadMinutes * 60 * 1000
  const urgent = diff <= 5 * 60 * 1000

  // Check if Tatkal window is currently open (10:00 to 11:00 for AC, 11:00 to 12:00 for Non-AC)
  const currentHour = now.getHours()
  const isAcWindowLive = currentHour === 10
  const isNonAcWindowLive = currentHour === 11
  const isCurrentClassWindowLive = isAc ? isAcWindowLive : isNonAcWindowLive

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!lastActive.current && active && alarmEnabled && !alarmFired) {
      setAlarmFired(true)
      beep()
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`Tatkal reminder: ${alarmLeadMinutes} minutes left`, {
          body: 'Open the official IRCTC portal, keep OTP/payment ready, and prepare your backup route.'
        })
      }
      window.alert(`Tatkal window reminder: ${alarmLeadMinutes} minutes left. Keep OTP, payment and backup route ready.`)
    }
    lastActive.current = active
  }, [active, alarmEnabled, alarmFired, alarmLeadMinutes])

  async function enableAlarm() {
    setAlarmEnabled(true)
    setAlarmFired(false)
    beep()
    if ('Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission() } catch {}
    }
  }

  function disableAlarm() {
    setAlarmEnabled(false)
    setAlarmFired(false)
    lastActive.current = false
  }

  return (
    <section className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg tv:p-8 grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center shadow-sm">
      <div className="lg:col-span-7 flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-md">
            <Clock size={14} aria-hidden="true" /> Tatkal Window Countdown (IST)
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
            IST Sync (UTC+5:30)
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-3">
          <h3 className="font-headline text-display-lg-mobile md:text-display-lg tv:text-[54px] tabular-nums tracking-tight text-light-on-surface" data-testid="tatkal-countdown-display">
            {isCurrentClassWindowLive ? 'LIVE NOW' : formatDelta(diff)}
          </h3>
          {isCurrentClassWindowLive && (
            <span className="inline-flex items-center gap-1 rounded-full bg-light-primary px-3 py-1 text-label-md uppercase text-light-on-primary">
              <Zap size={12} aria-hidden="true" /> Window Open
            </span>
          )}
        </div>

        <p className="text-body-md tv:text-body-lg text-light-on-surface-variant">
          System Clock: <strong className="tabular-nums text-light-on-surface">{now.toLocaleTimeString()}</strong> · Active Mode: <strong className="text-warning font-semibold">{isAc ? 'AC Classes (10:00 AM IST)' : 'Non-AC / Sleeper (11:00 AM IST)'}</strong>
        </p>

        {/* Alarm & Readiness Controls */}
        <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
          <label className="inline-flex items-center gap-gutter-sm text-label-md text-light-on-surface-variant">
            <span>Reminder lead:</span>
            <select
              className="rounded-md border border-light-outline-variant bg-light-surface-container-low pl-3 pr-8 py-2 min-h-[44px] text-body-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
              value={alarmLeadMinutes}
              onChange={(e) => {
                setAlarmLeadMinutes(Number(e.target.value))
                setAlarmFired(false)
              }}
            >
              <option value={5}>5 minutes before opening</option>
              <option value={10}>10 minutes before opening</option>
              <option value={15}>15 minutes before opening</option>
            </select>
          </label>

          <button
            type="button"
            className={`inline-flex items-center gap-gutter-xs rounded-md px-gutter-md py-2 min-h-[44px] tv:min-h-[52px] font-label text-label-md transition-colors duration-state-change cursor-pointer ${
              alarmEnabled
                ? 'bg-light-primary text-light-on-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:border-light-primary'
            }`}
            onClick={enableAlarm}
          >
            <AlarmClock size={15} className={alarmEnabled ? 'text-light-on-primary' : 'text-warning'} aria-hidden="true" />
            <span>{alarmEnabled ? `Alarm Active (${alarmLeadMinutes}m)` : 'Set browser alarm'}</span>
          </button>

          {alarmEnabled && (
            <button
              type="button"
              className="rounded-md bg-light-error-container hover:bg-red-200 px-3 py-2 min-h-[44px] text-label-md font-semibold text-light-on-error-container border border-light-error/30 cursor-pointer"
              onClick={disableAlarm}
              aria-label="Disable Tatkal Reminder Alarm"
            >
              <BellOff size={14} className="mr-1 inline" aria-hidden="true" /> Disable
            </button>
          )}
        </div>

        {(urgent || active) && !isCurrentClassWindowLive && (
          <div className="flex items-center gap-2 text-label-md">
            {urgent ? (
              <span className="rounded-full bg-warning px-3 py-1 font-semibold text-white flex items-center gap-1.5">
                <AlertCircle size={14} aria-hidden="true" /> Final 5 Mins · Prepare IRCTC Session
              </span>
            ) : (
              <span className="rounded-full bg-warning-container border border-warning/30 px-3 py-1 font-semibold text-on-warning-container flex items-center gap-1.5">
                <Clock size={13} aria-hidden="true" /> Prep Window Active ({alarmLeadMinutes}m lead)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Dual Window Tracker */}
      <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-gutter-sm">
        <div className={`p-gutter-md rounded-md border flex items-center justify-between transition ${
          isAc ? 'bg-warning-container/60 border-warning text-on-warning-container' : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
        }`}>
          <div>
            <span className="font-label text-label-md block">AC Tatkal (2A, 3A, CC){isAc ? ' · Active' : ''}</span>
            <p className="mt-0.5 tabular-nums font-semibold text-title-md text-light-on-surface" data-testid="tatkal-diff-ac">{isAcWindowLive ? 'OPEN' : formatDelta(diffAc)}</p>
          </div>
          <span className="tabular-nums text-label-md font-semibold">10:00 AM</span>
        </div>

        <div className={`p-gutter-md rounded-md border flex items-center justify-between transition ${
          !isAc ? 'bg-warning-container/60 border-warning text-on-warning-container' : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant'
        }`}>
          <div>
            <span className="font-label text-label-md block">Non-AC Tatkal (SL, 2S){!isAc ? ' · Active' : ''}</span>
            <p className="mt-0.5 tabular-nums font-semibold text-title-md text-light-on-surface" data-testid="tatkal-diff-nonac">{isNonAcWindowLive ? 'OPEN' : formatDelta(diffNonAc)}</p>
          </div>
          <span className="tabular-nums text-label-md font-semibold">11:00 AM</span>
        </div>
      </div>
    </section>
  )
}
