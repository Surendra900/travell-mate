/**
 * Corridor Geometry, Detour Rejection, MCT & Transfer Risk Model (R1c, R1e, R5a)
 * Pure mathematical functions governing India great-circle geometry, perpendicular cross-track deviation,
 * forward projection, mode-pair Minimum Connection Times (MCT), and delay-exceedance miss risk.
 */

const EARTH_RADIUS_KM = 6371
const RAIL_CIRCUS_FACTOR = 1.16

export function haversineKm(c1, c2) {
  if (!c1 || !c2) return null
  const lat1 = Number(c1.lat ?? c1.latitude ?? c1[0])
  const lng1 = Number(c1.lng ?? c1.longitude ?? c1[1])
  const lat2 = Number(c2.lat ?? c2.latitude ?? c2[0])
  const lng2 = Number(c2.lng ?? c2.longitude ?? c2[1])
  if (!Number.isFinite(lat1) || !Number.isFinite(lng1) || !Number.isFinite(lat2) || !Number.isFinite(lng2)) {
    return null
  }
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function bearingRad(c1, c2) {
  const lat1 = Number(c1.lat ?? c1.latitude ?? c1[0]) * (Math.PI / 180)
  const lng1 = Number(c1.lng ?? c1.longitude ?? c1[1]) * (Math.PI / 180)
  const lat2 = Number(c2.lat ?? c2.latitude ?? c2[0]) * (Math.PI / 180)
  const lng2 = Number(c2.lng ?? c2.longitude ?? c2[1]) * (Math.PI / 180)
  const y = Math.sin(lng2 - lng1) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1)
  return Math.atan2(y, x)
}

/**
 * Signed spherical cross-track distance (km) from intermediate Hub H to great-circle path O -> D.
 */
export function crossTrackKm(origin, hub, dest) {
  const d13 = haversineKm(origin, hub)
  if (!d13 || d13 <= 0) return 0
  const delta13 = d13 / EARTH_RADIUS_KM
  const theta13 = bearingRad(origin, hub)
  const theta12 = bearingRad(origin, dest)
  const sinXtd = Math.sin(delta13) * Math.sin(theta13 - theta12)
  return Math.abs(Math.asin(Math.max(-1, Math.min(1, sinXtd))) * EARTH_RADIUS_KM)
}

/**
 * Law-of-cosines normalized forward projection along O -> D in [0..1].
 * Values < 0 mean hub lies BEHIND origin; > 1 means hub lies BEYOND destination (overshoot).
 */
export function alongTrackFraction(origin, hub, dest, directDistKm = null) {
  const dOD = directDistKm ?? haversineKm(origin, dest)
  const d1 = haversineKm(origin, hub)
  const d2 = haversineKm(hub, dest)
  if (!dOD || dOD < 1 || d1 === null || d2 === null) return 0.5
  return (dOD ** 2 + d1 ** 2 - d2 ** 2) / (2 * dOD ** 2)
}

/**
 * Strict Corridor Validator (Rules G1-G3, R1c):
 * Blocks geographic detours like Pune (485km off-axis) on Delhi -> Chennai,
 * same-city transfers (DLI -> NZM -> MAS), backtracking, and overshoot.
 */
export function validateCorridorHub({
  originCoords,
  hubCoords,
  destCoords,
  originCode,
  hubCode,
  destCode,
  originCluster,
  hubCluster,
  destCluster,
  isEndCapGateway = false,
  modePair = 'train+train'
}) {
  if (hubCode === originCode || hubCode === destCode) {
    return { valid: false, reason: 'hub_equals_endpoint' }
  }
  if (hubCluster && (hubCluster === originCluster || hubCluster === destCluster)) {
    return { valid: false, reason: 'same_city_terminal_hub' }
  }
  if (!originCoords || !hubCoords || !destCoords) {
    return { valid: false, reason: 'missing_coordinates' }
  }

  const dOD = haversineKm(originCoords, destCoords)
  const d1 = haversineKm(originCoords, hubCoords)
  const d2 = haversineKm(hubCoords, destCoords)

  if (!dOD || dOD < 40 || d1 === null || d2 === null) {
    return { valid: false, reason: 'trivial_corridor' }
  }

  const isFlightMix = modePair.includes('flight')
  const allowEndCap = Boolean(isEndCapGateway)

  // Rule G1: Prevent micro-hops like 10km suburban split on a 1,000km trip (relaxed to 15km for airport end-cap feeders)
  const minLegKm = allowEndCap ? 15 : Math.min(60, Math.max(25, dOD * 0.14))
  if (d1 < minLegKm || d2 < minLegKm) {
    return { valid: false, reason: 'micro_leg_below_minimum' }
  }

  // Rule G2: Ellipse detour ratio bound per mode pair & corridor length
  const maxDetour = dOD <= 600
    ? (isFlightMix ? 1.28 : 1.20)
    : (isFlightMix ? 1.25 : 1.16)
  const detourRatio = (d1 + d2) / dOD

  if (detourRatio > maxDetour) {
    return { valid: false, reason: `detour_ratio_${detourRatio.toFixed(3)}_exceeds_${maxDetour}`, detourRatio }
  }

  // Strictly block backward overshoot legs while permitting end-cap airport gateways (e.g. TVC on CAPE->SML ~0.975)
  const maxLegFrac = allowEndCap ? 0.99 : (isFlightMix ? 0.95 : 0.92)
  if (d1 >= dOD * maxLegFrac || d2 >= dOD * maxLegFrac) {
    return { valid: false, reason: 'no_meaningful_forward_progress', detourRatio }
  }

  // Rule G3: Cross-track perpendicular distance + forward projection bounds
  const xtdKm = crossTrackKm(originCoords, hubCoords, destCoords)
  const maxXtdKm = Math.max(120, dOD * (isFlightMix ? 0.28 : 0.21))
  if (xtdKm > maxXtdKm) {
    return { valid: false, reason: `cross_track_${Math.round(xtdKm)}km_exceeds_${Math.round(maxXtdKm)}km`, detourRatio, xtdKm }
  }

  const proj = alongTrackFraction(originCoords, hubCoords, destCoords, dOD)
  const minProj = allowEndCap ? -0.04 : (isFlightMix ? 0.04 : 0.06)
  const maxProj = allowEndCap ? 1.04 : (isFlightMix ? 0.96 : 0.94)
  if (proj < minProj || proj > maxProj) {
    return { valid: false, reason: `out_of_corridor_projection_${proj.toFixed(2)}`, detourRatio, xtdKm, proj }
  }

  return {
    valid: true,
    directDistKm: dOD,
    leg1Km: d1,
    leg2Km: d2,
    detourRatio,
    crossTrackKm: xtdKm,
    alongTrackFraction: proj
  }
}

/**
 * Estimates real rail distance between two coordinates when per-stop cumulative distance isn't in snapshot.
 */
export function estimateSegmentRailDistanceKm(fromCoords, toCoords, fullTrainDistKm = 0) {
  const crow = haversineKm(fromCoords, toCoords)
  if (!crow || crow <= 0) return fullTrainDistKm > 0 ? Math.min(350, fullTrainDistKm) : 200
  const est = Math.round(crow * RAIL_CIRCUS_FACTOR)
  if (fullTrainDistKm > 0 && est > fullTrainDistKm * 1.15) {
    return Math.round(fullTrainDistKm)
  }
  return Math.max(25, est)
}

/**
 * Realistic Indian Railways distance-slab fare estimator per train class & category.
 */
export function estimateRailFareInr(distKm, trainType = 'EXP', classCode = '3A') {
  const d = Math.max(50, Number(distKm) || 250)
  const t = String(trainType || '').toUpperCase()
  const cls = String(classCode || '3A').toUpperCase()

  const baseRatesPerKm = {
    '1A': 4.10,
    'EC': 3.60,
    '2A': 2.35,
    '3A': 1.62,
    '3E': 1.48,
    'CC': 1.45,
    'SL': 0.62,
    '2S': 0.36
  }
  const perKm = baseRatesPerKm[cls] ?? 1.62
  const fixedMin = cls === 'SL' ? 145 : cls === '2S' ? 50 : 505
  let surcharge = 0
  if (t.includes('VANDE') || t.includes('VB')) surcharge = Math.round(d * 0.45)
  else if (t.includes('RAJ') || t.includes('SHATABDI') || t.includes('DUR')) surcharge = Math.round(d * 0.25)
  else if (t === 'SF' || t.includes('SUPER')) surcharge = 45

  return Math.max(fixedMin, Math.round(d * perKm + surcharge))
}

/**
 * Mode-pair & hub-tier Minimum Connection Time (R1e)
 */
export function getModePairMct({ leg1Mode = 'train', leg2Mode = 'train', isMajorHub = true, crossTerminal = false } = {}) {
  const m1 = String(leg1Mode).toLowerCase()
  const m2 = String(leg2Mode).toLowerCase()
  if (m1 === 'train' && m2 === 'train') {
    if (crossTerminal) return 105
    return isMajorHub ? 45 : 35
  }
  if (m2 === 'flight') return 180 // Check-in, security & terminal transfer
  if (m1 === 'flight') return 120 // Deboarding, baggage & station transfer
  if (m1 === 'bus' || m2 === 'bus') return crossTerminal ? 90 : 60
  return 60
}

/**
 * Computes Zero-Inflated Log-Logistic (Fisk) P(Leg1 delay > available buffer) risk profile.
 * Smooth, heavy-tailed, mode-aware, and continuous at buffer = 0 without artificial discontinuities.
 */
export function calculateTransferMissRisk({
  slackMinutes,
  mctMinutes,
  leg1DistanceKm = 500,
  leg1Mode = 'train',
  trainType = 'EXP',
  observedDelayMinutes = null,
  remainingDistRatio = 1.0,
  isNorthFogMonth = false
}) {
  const slack = Number(slackMinutes)
  const mct = Number(mctMinutes) || 45
  if (!Number.isFinite(slack) || slack < mct) {
    return {
      feasible: false,
      bufferMinutes: Number.isFinite(slack) ? slack - mct : -1,
      missProbability: 0.95,
      confidencePercent: 5,
      riskLevel: 'HIGH',
      explanation: `Layover ${slack}m is below required Minimum Connection Time (${mct}m).`
    }
  }

  const remRatio = Math.max(0, Math.min(1, Number(remainingDistRatio) || 1.0))
  const effectiveObserved = Math.max(0, Number(observedDelayMinutes) || 0) * Math.sqrt(remRatio)
  const buffer = slack - mct - effectiveObserved
  if (buffer <= 0) {
    return {
      feasible: false,
      bufferMinutes: Math.round(buffer),
      missProbability: 0.92,
      confidencePercent: 8,
      riskLevel: 'HIGH',
      explanation: `Live/expected delay exceeds layover buffer by ${Math.abs(Math.round(buffer))}m.`
    }
  }

  const modeNorm = String(leg1Mode || 'train').toLowerCase()
  const distKm = Math.max(25, Number(leg1DistanceKm) || 400)
  const isPriorityTrain = /RAJ|SHATABDI|VB|VANDE|DUR/i.test(String(trainType || ''))

  let pi0 = 0.30
  let alpha = 32 + 0.045 * distKm
  let beta = 1.5
  let fogMult = 1.6

  if (modeNorm === 'flight' || modeNorm === 'air') {
    pi0 = 0.65; alpha = 22; beta = 2.0; fogMult = 1.3
  } else if (modeNorm === 'bus') {
    pi0 = 0.35; alpha = 25 + 0.06 * distKm; beta = 1.7; fogMult = 1.2
  } else if (isPriorityTrain) {
    pi0 = 0.45; alpha = 18 + 0.025 * distKm; beta = 1.8; fogMult = 1.5
  }

  if (isNorthFogMonth) alpha *= fogMult
  const pMiss = Number(Math.max(0.02, Math.min(0.90, (1 - pi0) / (1 + (buffer / alpha) ** beta))).toFixed(3))

  const riskLevel = pMiss <= 0.18 ? 'LOW' : (pMiss <= 0.38 ? 'MEDIUM' : 'HIGH')

  return {
    feasible: true,
    bufferMinutes: Math.round(buffer),
    missProbability: pMiss,
    confidencePercent: Math.round((1 - pMiss) * 100),
    riskLevel,
    explanation: `${Math.round(buffer)}m safety buffer above ${mct}m MCT (~${Math.round(pMiss * 100)}% baseline delay miss-risk)`
  }
}
