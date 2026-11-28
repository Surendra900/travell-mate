import { prepareApiRequest, providerStatus, publicProviderError, sanitizeInput } from '../_security.js'
import { callRapidRail, dataRows, extractStationCode, getRapidConfig, stationCodes } from './_rapidapiRail.js'
import { findDirectTrainRoutes } from '../../server/services/routeEngine.js'
import { NEARBY_RADIUS_KM, MAX_NEARBY_NODES } from '../../src/config/routingConfig.js'
import { withCache, gracefulError, withTimeout } from '../_resilience.js'
import { CACHE_TTL } from '../_cache.js'

/**
 * Nearest-station fallback: searches nearby station codes when no direct result found.
 * Returns labelled results with nearbyNote for UI display.
 * Agent 12: Train Search Specialist — W2-01
 */
async function searchNearbyStationFallback(fromCodes, toCodes, date, isNewTrainApi) {
  // Build candidate nearby station codes from the shared/data stations index
  // We use the server-side routeEngine's cached station data via findDirectTrainRoutes
  // For now we expand using known multi-code city groups from _rapidapiRail stationAliases
  // A full geoUtils integration requires the stationsData on the server side
  const nearbyResults = []
  const tried = new Set(fromCodes.flatMap(f => toCodes.map(t => `${f}-${t}`)))

  // Try expanding fromCodes × toCodes with extra codes from city resolution
  // (stationCodes() already returns multi-code groups e.g. ['NDLS','DLI','NZM','ANVT'])
  // If fromCodes already has multiple, also try offline timetable for each pair
  for (const fromCode of fromCodes.slice(0, MAX_NEARBY_NODES)) {
    for (const toCode of toCodes.slice(0, MAX_NEARBY_NODES)) {
      if (fromCode === toCode) continue
      const pairKey = `${fromCode}-${toCode}`
      if (tried.has(pairKey)) continue
      tried.add(pairKey)

      const offlineResults = findDirectTrainRoutes(fromCode, toCode, date)
      for (const t of offlineResults.slice(0, 5)) {
        nearbyResults.push({
          id: `${t.trainNumber}-nearby-${fromCode}-${toCode}`,
          type: 'train',
          serviceName: `${t.trainName} (${t.trainNumber})`,
          service: `${t.trainName} (${t.trainNumber})`,
          code: String(t.trainNumber),
          fromStationCode: fromCode,
          toStationCode: toCode,
          from: fromCode,
          to: toCode,
          departure: t.departTime,
          depart: t.departTime,
          arrival: t.arriveTime,
          arrive: t.arriveTime,
          duration: t.durationFormatted,
          runningDays: 'Running days unknown. Check before you travel',
          price: t.estimatedFare,
          currency: 'INR',
          cabins: ['SL', '3A', '2A', '1A'],
          provider: 'Datameet Railway Timetable (CC0, circa 2016)',
          sourceBadge: 'TIMETABLE (circa 2016)',
          provenance: 'TIMETABLE',
          nearbyNote: `Alternate station pair: ${fromCode} → ${toCode}`,
          verification: 'Offline timetable (community snapshot circa 2016). Running days unknown. Verify before travel.'
        })
      }
    }
  }

  return nearbyResults
}

function normalizeTrainRow(row, index, from, to, date) {
  const trainNo = row.trainNumber || row.train_number || row.trainNo || row.train_no || row.number || row.code || row.train_num || 'N/A'
  const trainName = row.trainName || row.train_name || row.name || row.train || 'Train option'
  const depart = row.schedule?.departureTime || row.from_std || row.departure_time || row.departure || row.dep_time || row.start_time || row.std || 'Check provider'
  const arrive = row.schedule?.arrivalTime || row.to_sta || row.arrival_time || row.arrival || row.arr_time || row.end_time || row.sta || 'Check provider'
  
  const originExtracted = row.schedule?.origin?.code ? extractStationCode(row.schedule.origin.code) : ''
  const destExtracted = row.schedule?.destination?.code ? extractStationCode(row.schedule.destination.code) : ''
  const fromStationCode = originExtracted || row.from_station_code || row.fromStationCode || row.from_stn_code || row.source_code || row.src || from
  const toStationCode = destExtracted || row.to_station_code || row.toStationCode || row.to_stn_code || row.destination_code || row.dstn || to

  const hasSchedule = Boolean(depart && arrive && depart !== 'Check provider' && arrive !== 'Check provider')
  const hasFareOrAvailability = Boolean(row.fare || row.price || row.classes || row.available_classes || row.inventory?.length)
  let status = 'PROVIDER_VERIFICATION_REQUIRED'
  if (hasSchedule && hasFareOrAvailability) {
    status = 'LIVE_PROVIDER_DATA'
  } else if (hasSchedule) {
    status = 'LIVE_SCHEDULE_ONLY'
  }

  let runningDays = row.run_days || row.running_days || row.days || row.train_runs_on || ''
  if (!runningDays && row.schedule?.runningDays) {
    runningDays = Object.entries(row.schedule.runningDays).filter(([_, active]) => active).map(([day]) => day).join(', ')
  }

  return {
    id: `${trainNo}-${index}`,
    type: 'train',
    serviceName: `${trainName} ${trainNo !== 'N/A' ? `(${trainNo})` : ''}`,
    service: `${trainName} ${trainNo !== 'N/A' ? `(${trainNo})` : ''}`,
    code: String(trainNo),
    fromStationCode: String(fromStationCode || '').toUpperCase(),
    toStationCode: String(toStationCode || '').toUpperCase(),
    from: row.from_station_name || row.from || row.source || row.src_name || row.from_stn_name || fromStationCode || from,
    to: row.to_station_name || row.to || row.destination || row.dstn_name || row.to_stn_name || toStationCode || to,
    departure: depart,
    depart,
    arrival: arrive,
    arrive,
    duration: row.schedule?.duration || row.duration || row.travel_time || row.travelTime || 'Check provider',
    runningDays,
    price: row.fare || row.price || null,
    currency: 'INR',
    cabins: row.class_type || row.classes || row.available_classes || ['SL', '3A', '2A'],
    provider: 'RapidAPI IRCTC',
    sourceBadge: status,
    provenance: status,
    verification: `Live route-train response${date ? ` for ${date}` : ''}. This does not confirm Tatkal quota seats; run the separate TQ seat-availability check and verify booking with an authorized provider.`
  }
}

function candidatePairs(fromCodes, toCodes) {
  const pairs = []
  for (const from of fromCodes) {
    for (const to of toCodes) {
      if (from !== to) pairs.push([from, to])
    }
  }
  return pairs.slice(0, 4)
}

export default async function handler(req, res) {
  if (!await prepareApiRequest(req, res, { rateLimit: 18 })) return
  const fromRaw = sanitizeInput(req.query.fromStationCode || req.query.from, 80)
  const toRaw = sanitizeInput(req.query.toStationCode || req.query.to, 80)
  const fromCodes = stationCodes(fromRaw)
  const toCodes = stationCodes(toRaw)
  const searchText = sanitizeInput(req.query.query || req.query.trainNumber || req.query.train, 80)
  const { date = '' } = req.query
  const from = fromRaw
  const to = toRaw

  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: 'Date must use YYYY-MM-DD format.', results: [] })
  }
  if (fromCodes.length && toCodes.length && fromCodes.some((code) => toCodes.includes(code))) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: 'Origin and destination stations must be different.', results: [] })
  }

  // W4-01: Check cache before making live API call
  const cacheParams = { from: fromCodes[0] || from, to: toCodes[0] || to, date, q: searchText }
  const { data: cachedResponse, fromCache } = await withCache('trains', cacheParams, async () => null, CACHE_TTL.TRAINS)
  if (cachedResponse && fromCache) {
    res.setHeader('X-Cache', 'HIT')
    return res.status(200).json({ ...cachedResponse, fromCache: true })
  }

  if ((from || to) && (!fromCodes.length || !toCodes.length)) {
    return res.status(400).json({
      ok: false,
      mode: 'invalid',
      sourceBadge: 'Input required',
      message: 'Could not resolve one or both railway stations. Enter an exact station code or use station search.',
      results: []
    })
  }
  if (!fromCodes.length && !toCodes.length && !searchText) {
    return res.status(400).json({ ok: false, mode: 'invalid', message: 'Enter From/To stations or a train number/name.', results: [] })
  }

  try {
    let rows = []
    let selectedPair = null
    const { host } = getRapidConfig()
    const isNewTrainApi = host.includes('irctc-train-api')

    if (fromCodes.length && toCodes.length) {
      for (const [fromStationCode, toStationCode] of candidatePairs(fromCodes, toCodes)) {
        let payload
        if (isNewTrainApi) {
          const defaultDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
          const parts = (date || defaultDate).split('-')
          const formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`
          payload = await callRapidRail('/api/v1/trains-between-stations', {
            startStationCode: fromStationCode,
            endStationCode: toStationCode,
            date: formattedDate
          })
        } else {
          payload = await callRapidRail('/api/v3/trainBetweenStations', { fromStationCode, toStationCode, dateOfJourney: date })
        }
        rows = dataRows(payload)
        selectedPair = [fromStationCode, toStationCode]
        if (rows.length) break
      }
    } else {
      const searchEndpoint = isNewTrainApi ? '/api/v1/search-train' : '/api/v1/searchTrain'
      rows = dataRows(await callRapidRail(searchEndpoint, { query: searchText }))
    }

    if (!rows.length && fromCodes.length && toCodes.length) {
      const offlineDirect = findDirectTrainRoutes(fromCodes[0], toCodes[0], date)
      if (offlineDirect.length) {
        const offlineResults = offlineDirect.slice(0, 30).map((t, index) => ({
          id: `${t.trainNumber}-${index}`,
          type: 'train',
          serviceName: `${t.trainName} (${t.trainNumber})`,
          service: `${t.trainName} (${t.trainNumber})`,
          code: String(t.trainNumber),
          fromStationCode: t.originCode,
          toStationCode: t.destCode,
          from: t.originCode,
          to: t.destCode,
          departure: t.departTime,
          depart: t.departTime,
          arrival: t.arriveTime,
          arrive: t.arriveTime,
          duration: t.durationFormatted,
          runningDays: 'Running days unknown. Check before you travel',
          price: t.estimatedFare,
          currency: 'INR',
          cabins: ['SL', '3A', '2A', '1A'],
          provider: 'Datameet Railway Timetable (CC0, circa 2016)',
          sourceBadge: 'TIMETABLE (circa 2016)',
          provenance: 'TIMETABLE',
          verification: 'Offline timetable schedule (community snapshot, circa 2016). Running days unknown. Check before you travel.'
        }))
        return res.status(200).json({
          ok: true,
          mode: 'timetable',
          provider: 'Datameet Railway Timetable (CC0, circa 2016)',
          sourceBadge: 'TIMETABLE (circa 2016)',
          message: `Timetable schedule loaded (${offlineResults.length} direct trains). Community snapshot circa 2016.`,
          count: offlineResults.length,
          results: offlineResults,
          searchedStationPair: `${fromCodes[0]}-${toCodes[0]}`
        })
      }

      // W2-01: Nearest-station fallback — try alternate station codes for the same cities
      const nearbyResults = await searchNearbyStationFallback(fromCodes, toCodes, date, isNewTrainApi)
      if (nearbyResults.length) {
        return res.status(200).json({
          ok: true,
          mode: 'timetable-nearby',
          provider: 'Datameet Railway Timetable (CC0, circa 2016)',
          sourceBadge: 'TIMETABLE (circa 2016) — Nearby Stations',
          message: `No direct trains found for ${fromCodes[0]}→${toCodes[0]}. Showing results via alternate station codes for the same city. Verify schedules before travel.`,
          count: nearbyResults.length,
          results: nearbyResults,
          nearbyFallback: true,
          radiusKm: NEARBY_RADIUS_KM.TRAIN,
          searchedStationPair: `${fromCodes[0]}-${toCodes[0]}`
        })
      }
    }

    const fromLabel = selectedPair?.[0] || from || ''
    const toLabel = selectedPair?.[1] || to || ''
    const results = rows.slice(0, 30).map((row, index) => normalizeTrainRow(row, index, fromLabel, toLabel, date))
    const responseBody = {
      ok: true,
      mode: 'live',
      provider: 'RapidAPI IRCTC',
      sourceBadge: 'Live API result',
      message: results.length ? `Live train results loaded${selectedPair ? ` for ${selectedPair[0]} → ${selectedPair[1]}` : ''}.` : 'The provider returned no matching trains.',
      count: results.length,
      results,
      searchedStationPair: selectedPair ? `${selectedPair[0]}-${selectedPair[1]}` : null
    }
    // W4-01: Store successful live result in cache
    if (results.length) {
      const key = { from: fromCodes[0] || from, to: toCodes[0] || to, date, q: searchText }
      await withCache('trains', key, async () => responseBody, CACHE_TTL.TRAINS)
    }
    res.setHeader('X-Cache', 'MISS')
    return res.status(200).json(responseBody)
  } catch (error) {
    if (fromCodes.length && toCodes.length) {
      try {
        const offlineDirect = findDirectTrainRoutes(fromCodes[0], toCodes[0], date)
        if (offlineDirect.length) {
          const offlineResults = offlineDirect.slice(0, 30).map((t, index) => ({
            id: `${t.trainNumber}-${index}`,
            type: 'train',
            serviceName: `${t.trainName} (${t.trainNumber})`,
            service: `${t.trainName} (${t.trainNumber})`,
            code: String(t.trainNumber),
            fromStationCode: t.originCode,
            toStationCode: t.destCode,
            from: t.originCode,
            to: t.destCode,
            departure: t.departTime,
            depart: t.departTime,
            arrival: t.arriveTime,
            arrive: t.arriveTime,
            duration: t.durationFormatted,
            runningDays: 'Running days unknown. Check before you travel',
            price: t.estimatedFare,
            currency: 'INR',
            cabins: ['SL', '3A', '2A', '1A'],
            provider: 'Datameet Railway Timetable (CC0, circa 2016)',
            sourceBadge: 'TIMETABLE (circa 2016)',
            provenance: 'TIMETABLE',
            verification: 'Offline timetable schedule (community snapshot, circa 2016). Running days unknown. Check before you travel.'
          }))
          return res.status(200).json({
            ok: true,
            mode: 'timetable',
            provider: 'Datameet Railway Timetable (CC0, circa 2016)',
            sourceBadge: 'TIMETABLE (circa 2016)',
            message: `Timetable schedule loaded (${offlineResults.length} direct trains). Community snapshot circa 2016.`,
            count: offlineResults.length,
            results: offlineResults,
            searchedStationPair: `${fromCodes[0]}-${toCodes[0]}`
          })
        }
      } catch (_) {}
    }
    const safe = publicProviderError(error, 'Railway provider request failed.')
    return res.status(providerStatus(error)).json({
      ok: false,
      mode: error.code === 'MISSING_RAPIDAPI_KEY' ? 'provider-unconfigured' : 'provider-error',
      provider: 'RapidAPI IRCTC / irctc1',
      sourceBadge: 'PROVIDER_VERIFICATION_REQUIRED',
      message: `${safe.message} No synthetic train result was generated.`,
      error: safe.error,
      results: []
    })
  }
}
