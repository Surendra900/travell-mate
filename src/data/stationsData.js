/**
 * Canonical Railway Stations & Multi-Modal Alias Search Module (R2f)
 * Uses shared `createTransitResolver` (Damerau-Levenshtein, Jaro-Winkler, Indian phonetics,
 * canonical city terminal clusters, historical aliases, and operational-cabin filtering).
 */
import stationsData from '../../shared/data/stations.json' with { type: 'json' }
import aliasesData from '../../shared/data/station_aliases.json' with { type: 'json' }
import cityGroupsData from '../../shared/data/city_groups.json' with { type: 'json' }
import airportsData from '../../shared/data/airports.json' with { type: 'json' }
import { createTransitResolver } from '../../shared/utils/stationResolver.js'

export const STATIONS = Array.isArray(stationsData)
  ? stationsData.filter((s) => s.passengerStation !== false && s.active !== false)
  : []

const resolver = createTransitResolver({
  stations: Array.isArray(stationsData) ? stationsData : [],
  cityGroups: Array.isArray(cityGroupsData) ? cityGroupsData : [],
  aliases: Array.isArray(aliasesData) ? aliasesData : [],
  airports: Array.isArray(airportsData) ? airportsData : []
})

export function resolveStationQuery(query = '', opts = {}) {
  return resolver.resolveStation(query, opts)
}

export function searchStations(query = '', limit = 10, opts = {}) {
  const q = String(query || '').trim()
  if (!q) {
    return STATIONS.filter((s) => s.isJunction).slice(0, limit)
  }
  const ranked = resolver.search(q, { limit, userGeo: opts.userGeo || null })
  return ranked.map((r) => r.station)
}

export function formatStationLabel(station) {
  if (!station) return ''
  return `${station.name} (${station.code})`
}
