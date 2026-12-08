/**
 * Canonical Airports Directory & Fuzzy/Phonetic Search Module (R2f)
 */
import airportsData from '../../shared/data/airports.json' with { type: 'json' }
import cityGroupsData from '../../shared/data/city_groups.json' with { type: 'json' }
import { damerauLevenshtein, jaroWinkler, indianPhoneticKey, extractParenCode } from '../../shared/utils/stationResolver.js'

export const AIRPORTS = Array.isArray(airportsData) ? airportsData : []

const CITY_AIRPORT_PRIORITY = new Map()
for (const grp of Array.isArray(cityGroupsData) ? cityGroupsData : []) {
  for (const al of [grp.city, ...(grp.aliases || [])]) {
    if (grp.airports?.[0]) CITY_AIRPORT_PRIORITY.set(al.toLowerCase(), grp.airports[0])
  }
}

export function searchAirports(query = '', limit = 10) {
  const q = String(query || '').trim()
  if (!q) return AIRPORTS.slice(0, limit)

  const paren = extractParenCode(q)
  if (paren) {
    const exact = AIRPORTS.find((a) => a.iataCode === paren)
    if (exact) return [exact]
  }

  const lower = q.toLowerCase()
  const upper = q.toUpperCase()
  const qPhon = indianPhoneticKey(lower)
  const cityPriorityIata = CITY_AIRPORT_PRIORITY.get(lower)

  const scored = []
  for (const a of AIRPORTS) {
    const iata = String(a.iataCode || '').toUpperCase()
    const name = String(a.name || '').toLowerCase()
    const city = String(a.city || '').toLowerCase()
    const state = String(a.state || '').toLowerCase()

    let score = 0
    if (iata === upper || iata === cityPriorityIata) score = 1.0
    else if (city === lower) score = 0.96
    else if (iata.startsWith(upper)) score = 0.90
    else if (city.startsWith(lower) || name.startsWith(lower)) score = 0.86
    else if (qPhon.length >= 4 && (indianPhoneticKey(city) === qPhon || indianPhoneticKey(name).startsWith(qPhon))) score = 0.85
    else if (lower.length >= 4) {
      const dist = damerauLevenshtein(lower, city)
      const sim = Math.max(1 - dist / Math.max(lower.length, city.length || 1), jaroWinkler(lower, city), jaroWinkler(lower, name) * 0.9)
      if (sim >= 0.70 || state.includes(lower)) score = Math.max(sim, 0.70)
    }

    if (score > 0) scored.push({ airport: a, score })
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.airport)
}

export function formatAirportLabel(airport) {
  if (!airport) return ''
  return `${airport.city} Airport (${airport.iataCode})`
}
