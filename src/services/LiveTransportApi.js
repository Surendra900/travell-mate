/**
 * Live Transport Client API Bridge (R3, R4, R8)
 * Preserves all canonical exports across Planner, PNRTracker, LiveStationDashboard, TrainRunningStatus, and SeatAvailabilityChecker,
 * passes full cache-partitioning query parameters, and fixes `/api/trains/by-station` -> `/api/trains/live-station`.
 */
import { requestApiJson } from './apiClient'

function unavailable(kind, message) {
  return {
    ok: false,
    mode: 'unavailable',
    provider: 'Provider unavailable',
    sourceBadge: 'Provider unavailable',
    message: message || `${kind} provider could not be reached.`,
    results: [],
    result: null
  }
}

export async function searchLiveTransport({
  transport,
  from,
  to,
  date,
  adults = 1,
  passengers,
  trainNumber = '',
  airline = 'All',
  classType = '3A',
  quota = 'GN'
}) {
  const normalized = String(transport || '').toLowerCase()
  const endpoint = {
    train: '/api/trains/search', trains: '/api/trains/search',
    flight: '/api/flights/search', flights: '/api/flights/search',
    bus: '/api/buses/search', buses: '/api/buses/search'
  }[normalized] || '/api/trains/search'

  const pax = Math.max(1, Number(passengers || adults || 1))
  const params = new URLSearchParams({
    from: from || '',
    to: to || '',
    date: date || '',
    adults: String(pax),
    passengers: String(pax)
  })
  if (trainNumber) params.set('trainNumber', trainNumber)
  if (normalized === 'flight' || normalized === 'flights') params.set('airline', airline || 'All')
  if (!endpoint.includes('flights') && !endpoint.includes('buses')) {
    if (classType) params.set('class', String(classType))
    if (quota) params.set('quota', String(quota))
  }
  return requestApiJson(`${endpoint}?${params}`)
}

export async function getTrainRunningStatus({ trainNumber, startDay = '0' }) {
  const data = await requestApiJson(`/api/trains/status?${new URLSearchParams({ trainNumber: trainNumber || '', startDay: String(startDay ?? '0') })}`)
  return data || unavailable('Train status')
}

export async function getPNRStatus({ pnr }) {
  const data = await requestApiJson(`/api/trains/pnr?${new URLSearchParams({ pnr: pnr || '' })}`)
  return data || unavailable('PNR')
}

export async function getLiveStation({ fromStationCode, stationCode = '', toStationCode = '', hours = '4' }) {
  const code = fromStationCode || stationCode || ''
  const data = await requestApiJson(`/api/trains/live-station?${new URLSearchParams({ fromStationCode: code, stationCode: code, toStationCode: toStationCode || '', hours: String(hours || '4') })}`)
  return data || unavailable('Live station')
}

export async function getTrainsByStation({ stationCode }) {
  const data = await requestApiJson(`/api/trains/live-station?${new URLSearchParams({ stationCode: stationCode || '', fromStationCode: stationCode || '' })}`)
  return data || unavailable('Trains by station')
}

export async function searchStations({ query }) {
  const data = await requestApiJson(`/api/trains/station-search?${new URLSearchParams({ query: query || '' })}`)
  return data || unavailable('Station search')
}

export async function getSeatAvailability({ trainNo, fromStationCode, toStationCode, classType = 'SL', quota = 'GN', date = '' }) {
  const params = new URLSearchParams({
    trainNo: trainNo || '',
    fromStationCode: fromStationCode || '',
    toStationCode: toStationCode || '',
    classType,
    quota,
    date
  })
  const data = await requestApiJson(`/api/trains/seat-availability?${params}`)
  return data || unavailable('Seat availability')
}
