import React from 'react'
import { ShieldCheck, ShieldAlert, AlertTriangle, AlertOctagon } from 'lucide-react'

export function RiskBadge({
  bufferMinutes = 120,
  riskLabel = '',
  maxDelayMinutes = null,
  className = ''
}) {
  let label = riskLabel
  if (!label) {
    if (bufferMinutes >= 120) label = 'Safe'
    else if (bufferMinutes >= 90) label = 'Moderate'
    else if (bufferMinutes >= 60) label = 'Tight'
    else label = 'High Risk'
  }

  const norm = label.toLowerCase()

  if (norm.includes('safe') || norm === 'low') {
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-light-secondary-container text-light-on-secondary-container border border-light-outline-variant ${className}`.trim()}>
        <ShieldCheck size={13} className="text-light-primary" />
        <span>Safe Buffer ({bufferMinutes}m)</span>
        {maxDelayMinutes != null && <span className="font-normal text-light-on-secondary-container">· Safe up to +{maxDelayMinutes}m delay</span>}
      </span>
    )
  }

  if (norm.includes('moderate') || norm === 'medium') {
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-info-container text-on-info-container border border-info/30 ${className}`.trim()}>
        <ShieldCheck size={13} className="text-info" />
        <span>Moderate ({bufferMinutes}m)</span>
      </span>
    )
  }

  if (norm.includes('tight')) {
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-warning-container text-on-warning-container border border-warning/30 ${className}`.trim()}>
        <AlertTriangle size={13} className="text-warning" />
        <span>Tight Layover ({bufferMinutes}m)</span>
      </span>
    )
  }

  // High Risk
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-light-error-container text-light-on-error-container border border-light-error/30 ${className}`.trim()}>
      <AlertOctagon size={13} className="text-light-error" />
      <span>High Risk ({bufferMinutes}m wait)</span>
    </span>
  )
}
