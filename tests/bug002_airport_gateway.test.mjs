import test from 'node:test'
import assert from 'node:assert/strict'
import { sameCityOrCluster, evaluateServerItineraryFirewall } from '../server/services/errorFirewall.js'
import { resolveNearestAirportsForPlace, discoverMultimodalJourneys } from '../server/services/multimodalEngine.js'
import { findGatewayEntry, findCuratedGatewaysForPlace } from '../shared/utils/airportGateways.js'

test('BUG-002: Curated airport-to-city gateway table blocks cross-city crow-flies airport equivalence across hill & non-urban destinations', () => {
  const nonLocalCases = [
    ['SML', 'IXC', 115],   // Shimla <-> Chandigarh Airport
    ['KLK', 'IXC', 30],    // Kalka <-> Chandigarh Airport
    ['CAPE', 'TRV', 90],   // Kanyakumari <-> Trivandrum Airport
    ['DJ', 'IXB', 68],     // Darjeeling <-> Bagdogra Airport
    ['GTOK', 'IXB', 124],  // Gangtok <-> Bagdogra Airport
    ['NAINITAL', 'PGH', 65],
    ['MUSSOORIE', 'DED', 58],
    ['MNALI', 'KUU', 50],
    ['SVDK', 'IXJ', 50]
  ]

  for (const [place, iata, expectedRoadKm] of nonLocalCases) {
    assert.equal(
      sameCityOrCluster(place, 'train', iata, 'flight'),
      false,
      `${place} must NOT match distant gateway airport ${iata} as same city/cluster`
    )
    const entry = findGatewayEntry(place, iata)
    assert.ok(entry, `Expected curated gateway entry for ${place} -> ${iata}`)
    assert.equal(entry.roadDistanceKm, expectedRoadKm)
    assert.ok(entry.sourceUrl && entry.checkedAt, `Gateway entry ${place} -> ${iata} must carry source URL & checkedAt date`)

    const resolved = resolveNearestAirportsForPlace(entry.placeName, place)
    const gwMatch = resolved.find((a) => a.iataCode === iata)
    assert.ok(gwMatch, `Expected ${iata} in resolveNearestAirportsForPlace(${entry.placeName})`)
    assert.equal(gwMatch.isLocalAirport, false, `${iata} must be marked non-local gateway for ${place}`)
  }

  // Genuine local hill airports stay local (SLV -> SML, DHM -> Dharamshala)
  assert.equal(sameCityOrCluster('SML', 'train', 'SLV', 'flight'), true)
  assert.equal(sameCityOrCluster('DHM', 'train', 'DHM', 'flight'), true)
  assert.ok(findCuratedGatewaysForPlace('Darjeeling').length >= 1)
})

test('BUG-002: Error Firewall DROPs incomplete gateway-ending itineraries from complete results and allows only explicitly separated nearestAirportOptions', () => {
  const truncatedRoute = {
    id: 'bad_cape_ixc_complete',
    combinationPair: 'train+flight',
    transfer: { sameTerminal: false, groundTransferKm: 8, mctMinutes: 180, waitingMinutes: 220, feasible: true },
    legs: [
      { mode: 'Train', vehicleNumber: '16650', fromCode: 'CAPE', toCode: 'TVC', depart: '04:00', arrive: '06:00', departureDate: '2027-01-05', arrivalDate: '2027-01-05', durationMin: 120, provenance: 'TIMETABLE' },
      { mode: 'Flight', vehicleNumber: '6E-773', fromCode: 'TRV', toCode: 'IXC', depart: '10:00', arrive: '13:30', departureDate: '2027-01-05', arrivalDate: '2027-01-05', durationMin: 210, fare: 12500, fareSource: 'LIVE_API', provenance: 'LIVE_PROVIDER_DATA' }
    ]
  }
  const completeGate = evaluateServerItineraryFirewall(truncatedRoute, {
    requestedOrigin: 'CAPE',
    requestedDest: 'SML',
    todayYmd: '2026-12-10',
    allowLegacyTimetableFallback: true,
    allowUnpricedSoftLabels: true
  })
  assert.equal(completeGate.decision, 'DROP')
  assert.ok(completeGate.hardFindings.some((f) => f.code === 'EF-GE-003'))

  const fallbackGate = evaluateServerItineraryFirewall(
    { ...truncatedRoute, isNearestAirportFallback: true },
    {
      requestedOrigin: 'CAPE',
      requestedDest: 'SML',
      todayYmd: '2026-12-10',
      allowLegacyTimetableFallback: true,
      allowUnpricedSoftLabels: true,
      allowNearestAirportFallback: true
    }
  )
  assert.notEqual(fallbackGate.decision, 'DROP')
  assert.ok(fallbackGate.softFindings.some((f) => /onward travel not included/i.test(f.detail)))
})

test('BUG-002: discoverMultimodalJourneys separates DEL->IXB (Bagdogra) for Gangtok into nearestAirportOptions unless onward leg exists', async () => {
  const mm = await discoverMultimodalJourneys({
    from: 'Delhi (NDLS)',
    to: 'Gangtok',
    date: '2027-01-05',
    preferredMode: 'All',
    includeEstimatedFares: false,
    providers: {
      getRailLegs: async () => ({ ok: false, routes: [] }),
      getFlightLegs: async ({ depIata, arrIata, date }) => {
        if (depIata === 'DEL' && arrIata === 'IXB') {
          return {
            ok: true,
            routes: [{
              id: '6e-del-ixb',
              mode: 'Flight',
              code: '6E-512',
              serviceName: 'IndiGo 6E-512',
              operator: '6E',
              from: 'DEL',
              to: 'IXB',
              fromCode: 'DEL',
              toCode: 'IXB',
              departure: '09:00',
              arrival: '11:15',
              durationMinutes: 135,
              departureDate: date,
              price: 5400,
              fareSource: 'LIVE_API',
              provenance: 'LIVE_PROVIDER_DATA'
            }]
          }
        }
        return { ok: false, routes: [] }
      },
      getBusLegs: async () => ({ ok: false, routes: [] })
    }
  })

  assert.equal(
    mm.combinations.some((c) => c.legs.some((l) => l.toCode === 'IXB')),
    false,
    'Route terminating at IXB (124 km from Gangtok) must NOT appear as a complete route in combinations'
  )
  assert.ok(mm.nearestAirportOptions.length >= 1, 'Expected DEL->IXB inside nearestAirportOptions')
  assert.equal(mm.nearestAirportOptions[0].endpointGap.airportIata, 'IXB')
  assert.equal(mm.nearestAirportOptions[0].endpointGap.roadDistanceKm, 124)
  assert.equal(mm.nearestAirportOptions[0].endpointGap.onwardIncluded, false)
  assert.match(mm.nearestAirportOptions[0].endpointGap.notice, /onward travel not included/i)
})
