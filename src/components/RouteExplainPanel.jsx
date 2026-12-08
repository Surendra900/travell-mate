/**
 * Inline Result Verification & Explanation Accordion (R8)
 * Discloses station resolution, corridor bounds, fare basis, running-day/MCT checks, and provider conflicts.
 */
import { useState } from 'react'
import { ShieldCheck, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react'

export default function RouteExplainPanel({ item, isSplit = false }) {
  const [open, setOpen] = useState(false)
  if (!item) return null

  const provenanceLabel = item.provenance === 'LIVE_PROVIDER_DATA'
    ? 'Live Provider Feed'
    : (item.provenance === 'TIMETABLE' ? 'Published Timetable' : 'Schedule / Fare Estimate')

  const checks = isSplit
    ? [
        `Corridor Geometry: Intermediate hub ${item.hubCode || item.hubCity} passes ellipse detour & cross-track bounds${item.detourRatio ? ` (${item.detourRatio}x direct path)` : ''}.`,
        `Transfer Buffer: ${item.transfer?.explanation || item.transferBuffer || 'MCT validated transfer buffer.'}`,
        `Fare Basis: Independent split tickets (${item.fareFormatted || 'check portal'}) — non-protected PNRs.`,
        `Provenance: ${provenanceLabel}.`
      ]
    : [
        `Station Codes: Verified ${(item.fromStationCode || item.from || '').slice(0, 24)} → ${(item.toStationCode || item.to || '').slice(0, 24)}.`,
        `Schedule & Day Check: ${item.runningDays || item.stops || 'Operating schedule checked'}${item.departureDateIST ? ` (${item.departureDateIST} IST)` : ''}.`,
        `Provenance: ${provenanceLabel}${item.provider ? ` (${item.provider})` : ''}.`,
        item.availabilityNote || item.verification || 'Verify live berth/seat availability on official partner checkout.'
      ]

  const hasConflict = Array.isArray(item.conflictFlags) && item.conflictFlags.length > 0

  return (
    <div className="mt-2 pt-2 border-t border-gray-100">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="min-h-[36px] inline-flex items-center gap-1.5 text-[12px] font-semibold text-gray-700 hover:text-[#15803D] transition cursor-pointer"
      >
        <ShieldCheck size={14} className="text-[#15803D]" />
        <span>Explain this result</span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {open && (
        <div className="mt-2 p-3 rounded-md bg-slate-50 border border-slate-200 text-[12px] text-gray-700 space-y-1.5">
          <ul className="list-disc pl-4 space-y-1">
            {checks.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          {hasConflict && (
            <div className="flex items-start gap-1.5 text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 mt-1">
              <AlertTriangle size={13} className="text-amber-700 shrink-0 mt-0.5" />
              <span>Provider notice: {item.conflictFlags.join(', ')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
