/**
 * Curated Airport-to-City Gateway Registry (`shared/data/airport_city_gateways.json`)
 * Prevents airports in distant cities (e.g. IXC for Shimla SML, IXB for Gangtok, TRV for CAPE)
 * from silently impersonating the user's true requested destination without an onward leg.
 */
import gatewaysRaw from '../data/airport_city_gateways.json' with { type: 'json' }

const GATEWAYS = Array.isArray(gatewaysRaw) ? gatewaysRaw : []

export function getAllCuratedGateways() {
  return GATEWAYS
}

export function findCuratedGatewaysForPlace(query = '', railCode = '') {
  const codeUp = String(railCode || '').trim().toUpperCase()
  const cleanQuery = String(query || '').toLowerCase().replace(/\([^)]*\)/g, '').trim()

  const matches = GATEWAYS.filter((g) => {
    if (codeUp && g.placeCode.toUpperCase() === codeUp) return true
    if (cleanQuery && Array.isArray(g.cityAliases)) {
      return g.cityAliases.some((a) => cleanQuery === a || cleanQuery.includes(a))
    }
    return false
  })

  return matches
}

export function findGatewayEntry(placeCodeOrName = '', airportIata = '') {
  const iata = String(airportIata || '').trim().toUpperCase()
  if (!iata) return null
  const list = findCuratedGatewaysForPlace(placeCodeOrName, placeCodeOrName)
  return list.find((g) => g.airportIata.toUpperCase() === iata) || null
}
