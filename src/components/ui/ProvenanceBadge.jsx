import React from 'react'
import { Radio, Database, Calculator, AlertTriangle, CalendarCheck } from 'lucide-react'

export function ProvenanceBadge({
  source = 'TIMETABLE',
  timestamp = '',
  className = ''
}) {
  const norm = String(source || 'TIMETABLE').trim().toUpperCase()

  if (norm === 'LIVE_PROVIDER_DATA' || (norm.includes('LIVE') && !norm.includes('SCHEDULE'))) {
    return (
      <span
        title={timestamp ? `Live provider confirmed at ${timestamp}` : 'Live data confirmed from official provider'}
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant ${className}`.trim()}
      >
        <Radio size={11} className="text-light-primary" />
        <span>LIVE DATA{timestamp ? ` (${timestamp})` : ''}</span>
      </span>
    )
  }

  if (norm === 'LIVE_SCHEDULE_ONLY') {
    return (
      <span
        title="Live provider schedule verified. Confirm live seat availability at booking portal."
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant ${className}`.trim()}
      >
        <CalendarCheck size={11} className="text-light-primary" />
        <span>LIVE SCHEDULE</span>
      </span>
    )
  }

  if (norm === 'PROVIDER_VERIFICATION_REQUIRED') {
    return (
      <span
        title="Provider verification required on official booking portal."
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-warning-container text-on-warning-container border border-warning/30 ${className}`.trim()}
      >
        <AlertTriangle size={11} className="text-warning" />
        <span>VERIFY PROVIDER</span>
      </span>
    )
  }

  if (norm.includes('TIMETABLE') || norm.includes('GTFS') || norm.includes('DATASET')) {
    return (
      <span
        title="Official timetable dataset. Times are scheduled."
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-info-container text-on-info-container border border-info/30 ${className}`.trim()}
      >
        <Database size={11} className="text-info" />
        <span>TIMETABLE</span>
      </span>
    )
  }

  // ESTIMATE (computed / parametric heuristic)
  return (
    <span
      title="Computed route estimate. Fares and frequencies are approximate; verify on official portal."
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant ${className}`.trim()}
    >
      <Calculator size={11} className="text-light-on-surface-variant" />
      <span>ESTIMATE</span>
    </span>
  )
}
