/**
 * Pure Client + Server Error Firewall Predicates (CHG-03 / Design D1 & D2)
 * Browser-safe (zero Node built-ins) so it enforces the exact same HARD/SOFT
 * invariants in both `server/services/errorFirewall.js` and `LiveResultsPanel.jsx`.
 */

const DAY_MS = 86_400_000

export const ERROR_CATALOG_META = Object.freeze({
  'EF-IN-001': { name: 'Unresolved Station/Stop', severity: 'SOFT', action: 'LABEL' },
  'EF-BK-001': { name: 'Past Date or Beyond ARP Window', severity: 'HARD', action: 'DROP' },
  'EF-PV-001': { name: 'Provider HTTP/Schema Error', severity: 'HARD', action: 'DROP' },
  'EF-PV-002': { name: 'Quota Exhausted / Degraded Fallback', severity: 'SOFT', action: 'LABEL' },
  'EF-DQ-001': { name: 'Impossible Speed or Corrupt Graph Edge', severity: 'HARD', action: 'DROP' },
  'EF-PR-001': { name: 'Missing, Estimated or Sandbox Provenance', severity: 'HARD', action: 'DROP' },
  'EF-PR-002': { name: 'Cached Affiliate or Expired Feed Pattern', severity: 'SOFT', action: 'LABEL' },
  'EF-TR-001': { name: 'Missing Vehicle or Stop Identifiers', severity: 'HARD', action: 'DROP' },
  'EF-TR-002': { name: 'Non-Commercial Halt or Unconfirmed Stop Pair', severity: 'HARD', action: 'DROP' },
  'EF-TR-003': { name: 'Non-Running Day at Origin', severity: 'HARD', action: 'DROP' },
  'EF-TM-001': { name: 'Non-Monotonic Timestamps or Rollover Bug', severity: 'HARD', action: 'DROP' },
  'EF-TM-002': { name: 'Violated Mode-Pair Minimum Connection Time', severity: 'HARD', action: 'DROP' },
  'EF-TM-003': { name: 'Unlabeled Long-Train-to-Flight Delay Risk', severity: 'SOFT', action: 'LABEL' },
  'EF-FR-001': { name: 'Estimated Fare or Partial Numeric Total', severity: 'HARD', action: 'DROP' },
  'EF-FR-002': { name: 'Missing Live Fare (Schedule-Only)', severity: 'SOFT', action: 'LABEL' },
  'EF-GE-001': { name: 'Corridor Detour, Cycle or Ground Hop > 45km', severity: 'HARD', action: 'DROP' },
  'EF-GE-002': { name: 'Terminal Mislabeling or False sameTerminal', severity: 'HARD', action: 'DROP' },
  'EF-GE-003': { name: 'Endpoint Cluster Swap or Extension Notice', severity: 'SOFT', action: 'LABEL' },
  'EF-AV-001': { name: 'Incompatible Coach Class for Train Type', severity: 'HARD', action: 'DROP' },
  'EF-AV-002': { name: 'Waitlisted / Unverified Seat Availability', severity: 'SOFT', action: 'LABEL' },
  'EF-DUP-001': { name: 'Duplicate Itinerary Signature', severity: 'HARD', action: 'DROP' },
  'EF-MD-001': { name: 'Requested Transport Mode Contradiction', severity: 'HARD', action: 'DROP' }
})

export function todayIstYmd() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
}

export function diffDaysIso(aYmd, bYmd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(aYmd || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(bYmd || ''))) {
    return null
  }
  const a = Date.parse(`${aYmd}T00:00:00Z`)
  const b = Date.parse(`${bYmd}T00:00:00Z`)
  return Math.round((a - b) / DAY_MS)
}

export function parseHmMinutes(hhmm) {
  const m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

export function toIstEpochMs(dateStr, hhmm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return null
  const hm = parseHmMinutes(hhmm)
  if (hm === null) return null
  const hh = String(Math.floor(hm / 60)).padStart(2, '0')
  const mm = String(hm % 60).padStart(2, '0')
  const ms = Date.parse(`${dateStr}T${hh}:${mm}:00+05:30`)
  return Number.isFinite(ms) ? ms : null
}

export function modePairMctMinutes(mode1, mode2, sameTerminal = false) {
  const a = String(mode1 || '').toLowerCase()
  const b = String(mode2 || '').toLowerCase()
  if (a === 'flight' && b === 'flight') return sameTerminal ? 90 : 180
  if (a === 'flight' || b === 'flight') {
    if (a === 'train' && b === 'flight') return 180
    return sameTerminal ? 90 : 120
  }
  if (a === 'train' && b === 'train') return sameTerminal ? 60 : 120
  if (a === 'bus' && b === 'bus') return sameTerminal ? 30 : 60
  return sameTerminal ? 60 : 90
}

export function buildItinerarySignature(itinerary = {}) {
  const legs = Array.isArray(itinerary?.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary?.leg1, itinerary?.leg2].filter(Boolean)
  const legSig = legs.map((l) => {
    const vNum = String(l.vehicleNumber || l.trainNumber || l.code || l.service || '').trim().toUpperCase()
    const f = String(l.fromCode || l.fromStationCode || '').trim().toUpperCase()
    const t = String(l.toCode || l.toStationCode || '').trim().toUpperCase()
    const d = String(l.departureDate || l.depDate || '').slice(0, 10)
    return `${vNum}:${f}->${t}@${d}`
  }).join('|')
  return `${itinerary.combinationPair || 'route'}::${legSig}`
}

/**
 * Stage 6 Repair: Ensures `totalFare` is NEVER populated numerically when any leg has null fare.
 */
export function assembleStrictPricing(itinerary, passengers = 1) {
  if (!itinerary) return itinerary
  const pax = Math.max(1, Number(passengers || itinerary.passengers) || 1)
  const legs = Array.isArray(itinerary.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary.leg1, itinerary.leg2].filter(Boolean)

  if (!legs.length) return itinerary

  let knownPerPax = 0
  let missingCount = 0
  for (const l of legs) {
    const fs = String(l?.fareSource || '').toUpperCase()
    const f = Number(l?.fare ?? l?.price)
    if (fs !== 'ESTIMATE' && Number.isFinite(f) && f > 0) {
      knownPerPax += f
    } else {
      missingCount += 1
    }
  }

  const knownFareTotal = knownPerPax > 0 ? knownPerPax * pax : null
  const totalFare = missingCount === 0 && knownFareTotal ? knownFareTotal : null
  return {
    ...itinerary,
    totalFare,
    estimatedFare: totalFare,
    knownFareTotal,
    hasMissingLegFare: missingCount > 0
  }
}

/**
 * Evaluates all pure D1 predicates applicable in both Node & Browser.
 */
export function evaluatePureItineraryFirewall(itinerary, {
  requestedMode = 'All',
  todayYmd = todayIstYmd(),
  isProd = false,
  seenSignatures = null,
  includeEstimatedFares = false
} = {}) {
  const findings = []
  const push = (code, severity, action, detail) => findings.push({ code, severity, action, detail })

  const legs = Array.isArray(itinerary?.legs) && itinerary.legs.length
    ? itinerary.legs
    : [itinerary?.leg1, itinerary?.leg2].filter(Boolean)

  if (!legs.length) {
    push('EF-TR-001', 'HARD', 'DROP', 'Itinerary contains zero legs')
    return buildDecision(findings)
  }

  // EF-DUP-001
  if (seenSignatures instanceof Set) {
    const sig = buildItinerarySignature(itinerary)
    if (seenSignatures.has(sig)) {
      push('EF-DUP-001', 'HARD', 'DROP', `Duplicate itinerary signature ${sig}`)
    } else {
      seenSignatures.add(sig)
    }
  }

  // EF-MD-001
  const reqNorm = String(requestedMode || 'All').trim().toLowerCase()
  const canonicalReq = reqNorm === 'rail' ? 'train' : (reqNorm === 'air' ? 'flight' : reqNorm)
  if (['train', 'bus', 'flight'].includes(canonicalReq)) {
    const mismatched = legs.some((l) => String(l?.mode || '').trim().toLowerCase() !== canonicalReq)
    if (mismatched) {
      push('EF-MD-001', 'HARD', 'DROP', `Requested mode ${requestedMode}, got ${legs.map((l) => l.mode).join('+')}`)
    }
  }

  let prevArrMs = null
  const visitedNodes = []

  for (let i = 0; i < legs.length; i++) {
    const l = legs[i]
    const mode = String(l.mode || l.type || '').trim().toLowerCase()
    const vNum = String(l.vehicleNumber || l.trainNumber || l.code || l.service || l.id || '').trim()
    const fCode = String(l.fromCode || l.fromStationCode || l.originCode || l.fromIata || '').toUpperCase().trim()
    const tCode = String(l.toCode || l.toStationCode || l.destCode || l.toIata || '').toUpperCase().trim()
    const depTime = l.depart || l.departureTime || l.departure || ''
    const arrTime = l.arrive || l.arrivalTime || l.arrival || ''
    const depDateRaw = String(l.departureDate || l.depDate || '').slice(0, 10)
    const arrDateRaw = String(l.arrivalDate || l.arrDate || '').slice(0, 10) || depDateRaw
    const provStr = String(typeof l.provenance === 'object' ? (l.provenance?.source || l.source || '') : (l.provenance || l.source || '')).toUpperCase()
    const legFare = l.fare ?? l.price ?? null

    // EF-TR-001
    if (!vNum || !fCode || !tCode || (fCode === tCode && legs.length === 1)) {
      push('EF-TR-001', 'HARD', 'DROP', `Leg ${i + 1} missing required identifiers (${vNum}|${fCode}|${tCode})`)
    }

    // EF-GE-001 (cycle check)
    if (tCode && visitedNodes.includes(tCode) && itinerary.type !== 'same-train-split') {
      push('EF-GE-001', 'HARD', 'DROP', `Cycle/revisited node ${tCode}`)
    }
    if (fCode) visitedNodes.push(fCode)

    // EF-TM-001 & EF-TM-002
    const depMs = toIstEpochMs(depDateRaw, depTime)
    const arrMs = toIstEpochMs(arrDateRaw, arrTime)
    const durMin = Number(l.durationMin ?? l.durationMinutes)
    if (depMs === null || arrMs === null) {
      push('EF-TM-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) missing parseable IST date/time timestamps`)
    } else if (arrMs <= depMs) {
      push('EF-TM-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) non-increasing timestamps ${depDateRaw} ${depTime} -> ${arrDateRaw} ${arrTime}`)
    } else if (Number.isFinite(durMin) && durMin > 0 && Math.abs(((arrMs - depMs) / 60000) - durMin) > 20) {
      push('EF-TM-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) duration ${durMin}m diverges from IST span ${Math.round((arrMs - depMs) / 60000)}m`)
    }

    if (prevArrMs !== null && depMs !== null) {
      const waitMin = Math.round((depMs - prevArrMs) / 60000)
      const prevLeg = legs[i - 1]
      const prevTo = String(prevLeg.toCode || prevLeg.toStationCode || prevLeg.destCode || '').toUpperCase().trim()
      const prevNum = String(prevLeg.vehicleNumber || prevLeg.trainNumber || prevLeg.code || '').trim()
      const transferObj = (Array.isArray(itinerary.transfers) ? itinerary.transfers[i - 1] : null) || (i === 1 ? itinerary.transfer : null)
      const sameTerm = Boolean(prevTo && fCode && prevTo === fCode && (transferObj ? transferObj.sameTerminal === true : itinerary.transfer?.sameTerminal === true))
      const isSameTrainSplit = (itinerary.type === 'same-train-split' || itinerary.type === 'same-train-2pnr') &&
        mode === 'train' && String(prevLeg.mode || prevLeg.type || '').toLowerCase() === 'train' &&
        prevNum && prevNum === vNum && prevTo === fCode

      if (waitMin <= 0) {
        push('EF-TM-001', 'HARD', 'DROP', `Backward transfer timing at leg ${i + 1}: waitMin=${waitMin}`)
      } else {
        const reqMct = isSameTrainSplit ? 2 : modePairMctMinutes(prevLeg.mode || prevLeg.type, mode, sameTerm)
        if (waitMin < reqMct) {
          push('EF-TM-002', 'HARD', 'DROP', `Transfer wait ${waitMin}m < MCT ${reqMct}m (${prevLeg.mode}->${mode}, sameTerminal=${sameTerm})`)
        }
        if (String(prevLeg.mode || '').toLowerCase() === 'train' && mode === 'flight' && (Number(prevLeg.distanceKm) || 350) > 300) {
          if ((transferObj?.delayFinancialRisk ?? itinerary.transfer?.delayFinancialRisk) !== 'HIGH') {
            push('EF-TM-003', 'SOFT', 'LABEL', 'Long-distance Train-to-Flight transfer requires HIGH delay risk notice')
          }
        }
      }
    }
    if (arrMs !== null) prevArrMs = arrMs

    // EF-BK-001
    if (depDateRaw && todayYmd) {
      if (depDateRaw < todayYmd) {
        push('EF-BK-001', 'HARD', 'DROP', `Past departure date ${depDateRaw} < ${todayYmd}`)
      } else if (mode === 'train') {
        const ahead = diffDaysIso(depDateRaw, todayYmd)
        if (ahead !== null && ahead > 60) {
          push('EF-BK-001', 'SOFT', 'LABEL', `Date ${depDateRaw} is ${ahead}d ahead (>60d IRCTC ARP booking window)`)
        }
      }
    }

    // EF-PR-001 & EF-PR-002
    if (!provStr || provStr === 'ESTIMATE') {
      push('EF-PR-001', 'HARD', 'DROP', `Leg ${i + 1} missing or estimated provenance (${provStr})`)
    } else if (isProd && provStr === 'SANDBOX_TEST') {
      push('EF-PR-001', 'HARD', 'DROP', `SANDBOX_TEST blocked in production on leg ${i + 1}`)
    } else if (provStr === 'TIMETABLE') {
      push('EF-PR-001', 'SOFT', 'LABEL', `Leg ${i + 1} backed by legacy static TIMETABLE — verify live status`)
    } else if (provStr === 'CACHED_AFFILIATE' || l.fareSource === 'CACHED_AFFILIATE') {
      push('EF-PR-002', 'SOFT', 'LABEL', `Leg ${i + 1} uses cached affiliate quote — confirm live airline price`)
    } else if (l.patternOnly || l.calendarExpired) {
      push('EF-PR-002', 'SOFT', 'LABEL', `Leg ${i + 1} uses seasonal timetable pattern beyond feed end_date — verify live status`)
    }

    // EF-FR-001 & EF-FR-002
    const fsVal = String(l.fareSource || '').toUpperCase()
    if (!includeEstimatedFares && fsVal === 'ESTIMATE' && Number(legFare) > 0) {
      push('EF-FR-001', 'HARD', 'DROP', `Leg ${i + 1} (${vNum}) shows synthetic ESTIMATE fare ₹${legFare}`)
    } else if (legFare === null || legFare === undefined || Number(legFare) <= 0) {
      push('EF-FR-002', 'SOFT', 'LABEL', mode === 'bus' ? 'STU Bus schedule only — verify fare on RTC portal' : `Leg ${i + 1} (${vNum}) live fare unavailable`)
    }

    // EF-AV-001 & EF-AV-002
    if (mode === 'train' && Array.isArray(l.availableClasses) && l.availableClasses.length > 0 && l.selectedClass) {
      if (!l.availableClasses.some((c) => c.code === l.selectedClass)) {
        push('EF-AV-001', 'HARD', 'DROP', `Class ${l.selectedClass} unsupported on train ${vNum}`)
      }
    }
    const availText = String(l.availabilityText || '').toUpperCase()
    if (/WL|WAITLIST|REGRET|NOT AVAILABLE/.test(availText) || itinerary.confirmationTier === 'UNVERIFIED' || itinerary.confirmationTier === 'WAITLISTED') {
      push('EF-AV-002', 'SOFT', 'LABEL', `Availability requires IRCTC verification (${availText || itinerary.confirmationTier})`)
    }
  }

  // EF-FR-001 total fare consistency
  const anyUnpriced = legs.some((l) => l.fare === null || l.fare === undefined || Number(l.fare) <= 0)
  if (anyUnpriced && itinerary.totalFare !== null && itinerary.totalFare !== undefined && Number(itinerary.totalFare) > 0) {
    push('EF-FR-001', 'HARD', 'DROP', `Partial numeric totalFare ₹${itinerary.totalFare} shown while a leg lacks fare`)
  }

  // EF-GE-002 & EF-GE-001 transfer sanity + cycle prevention across all transfer boundaries (2-leg & 3+ leg)
  if (legs.length >= 2) {
    const visitedNodes = new Set()
    const firstFrom = String(legs[0]?.fromCode || legs[0]?.fromStationCode || '').toUpperCase().trim()
    if (firstFrom) visitedNodes.add(firstFrom)
    for (let i = 0; i < legs.length; i++) {
      const fC = String(legs[i]?.fromCode || legs[i]?.fromStationCode || '').toUpperCase().trim()
      const tC = String(legs[i]?.toCode || legs[i]?.toStationCode || '').toUpperCase().trim()
      if (fC && tC && fC === tC) {
        push('EF-GE-001', 'HARD', 'DROP', `Self-loop leg at ${fC}`)
        break
      }
      if (tC) {
        if (visitedNodes.has(tC)) {
          push('EF-GE-001', 'HARD', 'DROP', `Cycle/repeated station ${tC} in multi-leg itinerary`)
          break
        }
        visitedNodes.add(tC)
      }
      if (i > 0) {
        const l1 = legs[i - 1]
        const l2 = legs[i]
        const tObj = (Array.isArray(itinerary.transfers) ? itinerary.transfers[i - 1] : null) || (i === 1 ? itinerary.transfer : null)
        if (tObj) {
          const hubName = String(tObj.hubName || (i === 1 ? itinerary.hubName : '') || '')
          if (String(l1.mode || '').toLowerCase() === 'train' && String(l2.mode || '').toLowerCase() === 'train') {
            if (/airport/i.test(hubName)) {
              push('EF-GE-002', 'HARD', 'DROP', `Rail+Rail transfer wrongly labeled "${hubName}"`)
            }
            if (tObj.sameTerminal === true && l1.toCode && l2.fromCode && String(l1.toCode).toUpperCase() !== String(l2.fromCode).toUpperCase()) {
              push('EF-GE-002', 'HARD', 'DROP', `sameTerminal=true despite ${l1.toCode} !== ${l2.fromCode}`)
            }
          }
          if (Number(tObj.groundTransferKm) > 45) {
            push('EF-GE-001', 'HARD', 'DROP', `Ground transfer ${tObj.groundTransferKm}km > 45km limit`)
          }
        }
      }
    }
  }

  return buildDecision(findings)
}

export function buildDecision(findings = []) {
  const hardFindings = findings.filter((f) => f.severity === 'HARD')
  const softFindings = findings.filter((f) => f.severity === 'SOFT')
  const decision = hardFindings.length > 0 ? 'DROP' : (softFindings.length > 0 ? 'LABEL' : 'PASS')
  return { decision, hardFindings, softFindings, findings }
}

/**
 * Browser-safe Stage 7 Pre-UI Gate for `LiveResultsPanel.jsx`.
 */
export function filterItinerariesClientFirewall(itineraries = [], opts = {}) {
  const seenSignatures = new Set()
  const passed = []
  const dropped = []

  for (const item of itineraries || []) {
    const repaired = assembleStrictPricing(item, opts.passengers)
    const evalRes = evaluatePureItineraryFirewall(repaired, {
      ...opts,
      seenSignatures
    })
    if (evalRes.decision === 'DROP') {
      dropped.push({ id: repaired.id, findings: evalRes.hardFindings })
      continue
    }
    passed.push({
      ...repaired,
      firewallStatus: evalRes.decision,
      firewallLabels: evalRes.softFindings.map((f) => ({ code: f.code, detail: f.detail }))
    })
  }
  return { passed, dropped }
}
