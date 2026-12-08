import { findTransportPlace, routeCombos } from '../data/transportData.js'
import { STATIONS } from '../data/stationsData.js'
import { getTransitHubGuide, transitHubDirectory } from '../data/transitHubData.js'

const BY_CODE = new Map()
const BY_NAME_OR_CITY = new Map()

for (const st of STATIONS) {
  const code = String(st?.code || '').trim().toUpperCase()
  const lat = Number(st?.lat ?? st?.latitude)
  const lng = Number(st?.lon ?? st?.longitude)
  if (!code || !Number.isFinite(lat) || !Number.isFinite(lng)) continue
  const entry = {
    code,
    name: st.name || code,
    city: st.city && !/^india$/i.test(String(st.city).trim()) ? st.city : (st.name || code),
    state: st.state || '',
    lat,
    lng,
    station: `${st.name || code} (${code})`
  }
  BY_CODE.set(code, entry)
  const nameKey = String(st.name || '').trim().toLowerCase()
  if (nameKey && !BY_NAME_OR_CITY.has(nameKey)) BY_NAME_OR_CITY.set(nameKey, entry)
  const cityKey = String(entry.city || '').trim().toLowerCase()
  if (cityKey && !BY_NAME_OR_CITY.has(cityKey)) BY_NAME_OR_CITY.set(cityKey, entry)
}

function midpoint(a, b, offset = 0) {
  return [(a[0] + b[0]) / 2 + offset, (a[1] + b[1]) / 2 + offset]
}

export function resolvePlaceCoords(query = '') {
  const raw = String(query || '').trim()
  if (!raw) return null

  const parenCode = raw.toUpperCase().match(/\(([A-Z0-9]{1,6})\)/)?.[1]
  if (parenCode && BY_CODE.has(parenCode)) {
    const st = BY_CODE.get(parenCode)
    return {
      city: `${st.city} (${st.code})`,
      lat: st.lat,
      lng: st.lng,
      station: st.station,
      code: st.code,
      source: 'STATION_MASTER'
    }
  }

  const core = findTransportPlace(raw)
  if (core && Number.isFinite(core.lat) && Number.isFinite(core.lng)) {
    return { ...core, source: 'CORE_PLACES' }
  }

  const upper = raw.toUpperCase()
  if (/^[A-Z0-9]{1,6}$/.test(upper) && BY_CODE.has(upper)) {
    const st = BY_CODE.get(upper)
    return {
      city: `${st.city} (${st.code})`,
      lat: st.lat,
      lng: st.lng,
      station: st.station,
      code: st.code,
      source: 'STATION_MASTER'
    }
  }

  const cleaned = raw.replace(/\([^)]*\)/g, '').trim().toLowerCase()
  if (cleaned && BY_NAME_OR_CITY.has(cleaned)) {
    const st = BY_NAME_OR_CITY.get(cleaned)
    return {
      city: `${st.city} (${st.code})`,
      lat: st.lat,
      lng: st.lng,
      station: st.station,
      code: st.code,
      source: 'STATION_MASTER'
    }
  }

  return null
}

function resolveHubDetails(cityName) {
  if (!cityName) return null
  for (const [key, hub] of Object.entries(transitHubDirectory)) {
    if (key.toLowerCase() === cityName.toLowerCase() || cityName.toLowerCase().includes(key.toLowerCase())) {
      return hub
    }
  }
  return null
}

export function resolveMapEndpoints(plan = {}) {
  const hasUserRoute = Boolean(String(plan.from || '').trim() && String(plan.to || '').trim())
  const from = resolvePlaceCoords(plan.from || 'Delhi')
  const to = resolvePlaceCoords(plan.to || 'Mumbai')

  if (!from || !to || (from.lat === to.lat && from.lng === to.lng)) {
    const defaultFrom = findTransportPlace('Delhi')
    const defaultTo = findTransportPlace('Mumbai')
    return {
      isFallbackDefault: true,
      unavailableReason: hasUserRoute
        ? `Map coordinates unavailable for "${plan.from}" to "${plan.to}".`
        : null,
      combo: routeCombos[0],
      points: [[defaultFrom.lat, defaultFrom.lng], [defaultTo.lat, defaultTo.lng]],
      labels: [defaultFrom.city, defaultTo.city],
      places: [defaultFrom, defaultTo],
      junctionHub: null
    }
  }

  const combo =
    routeCombos.find((item) => item.label === plan.routeCombo) ||
    routeCombos.find((item) => item.label === `${plan.transportMode || 'Train'} only`) ||
    routeCombos[0]

  const start = [from.lat, from.lng]
  const end = [to.lat, to.lng]

  if (combo.sequence.length === 1) {
    return {
      isFallbackDefault: false,
      unavailableReason: null,
      combo,
      points: [start, end],
      labels: [from.city, to.city],
      places: [from, to],
      junctionHub: null
    }
  }

  let junctionCity = 'Nagpur'
  if ((from.city.includes('Delhi') || to.city.includes('Delhi')) && (from.city.includes('Mumbai') || to.city.includes('Mumbai'))) {
    junctionCity = 'Jaipur'
  } else if (from.city.includes('Bengaluru') || to.city.includes('Bengaluru') || from.city.includes('Chennai')) {
    junctionCity = 'Vijayawada'
  }

  const junctionPlace = findTransportPlace(junctionCity) || {
    city: junctionCity,
    lat: midpoint(start, end, 1.2)[0],
    lng: midpoint(start, end, 1.2)[1],
    station: `${junctionCity} Junction`
  }

  const stop = [junctionPlace.lat, junctionPlace.lng]
  const junctionHub = resolveHubDetails(junctionCity) || getTransitHubGuide({ junctionCity })

  return {
    isFallbackDefault: false,
    unavailableReason: null,
    combo,
    points: [start, stop, end],
    labels: [from.city, `${junctionCity} Junction Transfer`, to.city],
    places: [from, junctionPlace, to],
    junctionCity,
    junctionHub
  }
}
