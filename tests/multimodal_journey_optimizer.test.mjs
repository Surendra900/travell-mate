/**
 * TDD Test Suite: Intelligent Multi-Modal Journey Optimizer & Complete Leg/Class Details
 * Tests written BEFORE implementation per `.agents/skills/tdd-workflow/SKILL.md`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  getAvailableTrainClasses,
  recalculateLegClassFare,
  TRAIN_CLASS_METADATA
} from '../server/services/trainClassCatalog.js'
import { searchRecoveryRoutes } from '../server/services/routeEngine.js'
import { discoverMultimodalJourneys, rankCascadeItineraries } from '../server/services/multimodalEngine.js'
import { calculateTransferMissRisk, validateCorridorHub } from '../server/services/corridorGeometry.js'
import {
  normalizeRecoveryItinerary,
  recalculateItineraryForSelections,
  sortItineraries,
  filterItineraries
} from '../src/utils/itineraryNormalizer.js'

test('TDD-1: Indian Railways supports all 8 canonical classes & excludes unsupported coaches per train type', () => {
  const expectedCodes = ['SL', '3A', '3E', '2A', '1A', 'CC', 'EC', '2S']
  for (const code of expectedCodes) {
    assert.ok(TRAIN_CLASS_METADATA[code], `Missing metadata for class ${code}`)
    assert.ok(TRAIN_CLASS_METADATA[code].fullName, `Missing fullName for class ${code}`)
  }

  const vb = getAvailableTrainClasses({ trainNumber: '22436', trainName: 'VANDE BHARAT EXP', trainType: 'VB', distKm: 750 })
  const vbCodes = vb.map((c) => c.code)
  assert.deepEqual(vbCodes, ['CC', 'EC'], 'Vande Bharat must offer only CC and EC')
  assert.ok(!vbCodes.includes('SL'), 'Vande Bharat must not fabricate Sleeper (SL)')

  const raj = getAvailableTrainClasses({ trainNumber: '12951', trainName: 'MUMBAI RAJDHANI', trainType: 'RAJ', distKm: 1384 })
  const rajCodes = raj.map((c) => c.code)
  assert.deepEqual(rajCodes, ['3A', '2A', '1A'], 'Rajdhani must offer AC tiers 3A/2A/1A only')
  assert.ok(!rajCodes.includes('2S') && !rajCodes.includes('SL'), 'Rajdhani must not expose 2S or SL')

  const exp = getAvailableTrainClasses({ trainNumber: '12626', trainName: 'KERALA EXPRESS', trainType: 'SF', distKm: 900 })
  const expCodes = exp.map((c) => c.code)
  assert.ok(expCodes.includes('SL') && expCodes.includes('3A') && expCodes.includes('2A'), 'Superfast Express must include SL, 3A, 2A')
  assert.ok(exp.every((c) => c.fare > 0 && c.fareSource === 'ESTIMATE'), 'Static trains must expose estimated slab fare honestly')

  // Live API classes & availability override estimates cleanly
  const withLive = getAvailableTrainClasses({
    trainNumber: '12626',
    trainName: 'KERALA EXPRESS',
    trainType: 'SF',
    distKm: 900,
    liveClasses: ['SL', '3A', '2A'],
    availabilitySummary: [
      { classType: 'SL', status: 'RAC 14', fare: 515 },
      { classType: '3A', status: 'WL 8', fare: 1340 }
    ]
  })
  const live3A = withLive.find((c) => c.code === '3A')
  assert.equal(live3A.fare, 1340)
  assert.equal(live3A.fareSource, 'LIVE_API')
  assert.equal(live3A.availabilityStatus, 'WL 8')
})

test('TDD-2: searchRecoveryRoutes populates unified trainNumber/Name/duration/fare/booking + availableClasses on every leg', () => {
  const res = searchRecoveryRoutes({ from: 'NDLS', to: 'CAPE', date: '2026-12-10' })
  assert.equal(res.ok, true)
  assert.ok(res.rankedTiers.length > 0, 'Expected at least 1 recovery tier for NDLS -> CAPE')

  const tier = res.rankedTiers[0]
  assert.ok(tier.leg1 && tier.leg2, 'Split route must include leg1 and leg2')

  for (const leg of [tier.leg1, tier.leg2]) {
    assert.ok(leg.trainNumber && leg.vehicleNumber, 'Both trainNumber and vehicleNumber must be present')
    assert.ok(leg.trainName && leg.vehicleName, 'Both trainName and vehicleName must be present')
    assert.ok(!/^train service$/i.test(leg.vehicleName), 'Must never fall back to literal "train service"')
    assert.ok(leg.durationMin > 0 && leg.durationFormatted && leg.durationFormatted !== ': ', 'Duration must be formatted')
    assert.ok(leg.estimatedFare > 0 && leg.fare > 0, 'Both estimatedFare and fare must be populated')
    assert.ok(leg.bookingUrl && leg.bookingLink, 'Both bookingUrl and bookingLink must be populated')
    assert.ok(Array.isArray(leg.availableClasses) && leg.availableClasses.length >= 2, 'Leg must expose authentic class options')
  }
})

test('TDD-3: discoverMultimodalJourneys builds genuine multi-modal pairs (never locks into Train+Train only & never fabricates data)', async () => {
  const mockProviders = {
    getTrainRoutes: () => ({
      directRoutes: [
        {
          id: 'dir-tr-12626',
          mode: 'train',
          trainNumber: '12626',
          trainName: 'KERALA EXPRESS',
          trainType: 'SF',
          originCode: 'NDLS',
          destCode: 'CAPE',
          departTime: '20:10',
          arriveTime: '02:30',
          durationMinutes: 2780,
          distanceKm: 3054,
          estimatedFare: 4990,
          provenance: 'TIMETABLE'
        }
      ],
      splitRoutes: [
        {
          id: 'split-bpl-1',
          modePair: 'train+train',
          hubCode: 'BPL',
          hubCity: 'Bhopal',
          slackMinutes: 140,
          totalDurationMin: 2700,
          totalFare: 4296,
          leg1: {
            mode: 'train', trainNumber: '12002', trainName: 'SHATABDI EXP', trainType: 'SHTB',
            from: 'NDLS', to: 'BPL', depart: '06:00', arrive: '14:25', durationMin: 505,
            distanceKm: 702, estimatedFare: 1650, provenance: 'TIMETABLE'
          },
          leg2: {
            mode: 'train', trainNumber: '16318', trainName: 'HIMSAGAR EXP', trainType: 'EXP',
            from: 'BPL', to: 'CAPE', depart: '16:45', arrive: '03:00', durationMin: 2055,
            distanceKm: 2350, estimatedFare: 2646, provenance: 'TIMETABLE'
          }
        }
      ],
      leg1ByHub: {
        BPL: [
          {
            mode: 'train', trainNumber: '12002', trainName: 'SHATABDI EXP', trainType: 'SHTB',
            from: 'NDLS', to: 'BPL', depart: '06:00', arrive: '14:25', durationMin: 505,
            distanceKm: 702, estimatedFare: 1650, provenance: 'TIMETABLE',
            toCoords: { lat: 23.2689, lng: 77.413 }
          }
        ],
        HYB: [
          {
            mode: 'train', trainNumber: '12724', trainName: 'TELANGANA EXP', trainType: 'SF',
            from: 'NDLS', to: 'HYB', depart: '16:00', arrive: '14:00', durationMin: 1320,
            distanceKm: 1677, estimatedFare: 2750, provenance: 'TIMETABLE',
            toCoords: { lat: 17.392, lng: 78.469 }
          }
        ]
      },
      leg2ByHub: {
        BPL: [
          {
            mode: 'train', trainNumber: '16318', trainName: 'HIMSAGAR EXP', trainType: 'EXP',
            from: 'BPL', to: 'CAPE', depart: '16:45', arrive: '03:00', durationMin: 2055,
            distanceKm: 2350, estimatedFare: 2646, provenance: 'TIMETABLE',
            fromCoords: { lat: 23.2689, lng: 77.413 }
          }
        ],
        TRV: [
          {
            mode: 'train', trainNumber: '16381', trainName: 'KANYAKUMARI EXP', trainType: 'EXP',
            from: 'TVC', to: 'CAPE', depart: '14:30', arrive: '16:30', durationMin: 120,
            distanceKm: 87, estimatedFare: 155, provenance: 'TIMETABLE',
            fromCoords: { lat: 8.4875, lng: 76.9525 }
          }
        ]
      }
    }),
    getFlightLegs: async ({ depIata, arrIata }) => {
      if (depIata === 'DEL' && arrIata === 'TRV') {
        return {
          ok: true,
          routes: [
            {
              type: 'flight',
              serviceName: 'IndiGo 6E-2104',
              code: '6E-2104',
              operator: 'IndiGo',
              from: 'DEL (DEL)',
              to: 'TRV (TRV)',
              departure: '07:15',
              arrival: '10:35',
              duration: '3h 20m',
              durationMinutes: 200,
              stops: 'Non-stop',
              price: 5890,
              cabins: ['Economy', 'Flexi Plus'],
              provider: 'Skyscanner Flights',
              provenance: 'LIVE_PROVIDER_DATA'
            }
          ]
        }
      }
      if (depIata === 'BHO' && arrIata === 'TRV') {
        return {
          ok: true,
          routes: [
            {
              type: 'flight',
              serviceName: 'Air India AI-634',
              code: 'AI-634',
              operator: 'Air India',
              from: 'BHO (BHO)',
              to: 'TRV (TRV)',
              departure: '18:00',
              arrival: '21:10',
              duration: '3h 10m',
              durationMinutes: 190,
              stops: '1 stop',
              price: 6200,
              cabins: ['Economy', 'Business'],
              provider: 'Travelpayouts (Aviasales)',
              provenance: 'CACHED_AFFILIATE'
            }
          ]
        }
      }
      return { ok: false, routes: [] }
    },
    getBusLegs: async ({ from, to }) => {
      // Simulate real APSRTC/Kerala GTFS bus ONLY on TRV -> CAPE
      if (/TRV|thiruvananthapuram|trivandrum/i.test(from) && /CAPE|kanyakumari/i.test(to)) {
        return {
          ok: true,
          routes: [
            {
              type: 'bus',
              serviceName: 'KSRTC Super Fast (TRV-CAPE)',
              operator: 'Kerala RTC (GTFS)',
              code: 'KL-SF-108',
              from: 'Thampanoor Bus Stand (TRV)',
              to: 'Kanyakumari Bus Stand (CAPE)',
              departure: '13:00',
              arrival: '15:30',
              duration: '2h 30m',
              durationMinutes: 150,
              price: null, // Unpriced GTFS bus — must stay null, NOT fake ₹0 or invented!
              cabins: ['Super Fast'],
              provider: 'India_GTFS',
              provenance: 'GTFS_STATIC'
            }
          ]
        }
      }
      return { ok: false, configured: false, routes: [] }
    }
  }

  const out = await discoverMultimodalJourneys({
    from: 'New Delhi (NDLS)',
    to: 'Kanyakumari (CAPE)',
    date: '2026-12-10',
    passengers: 2,
    providers: mockProviders,
    haltVerifierOpts: {
      adapter: {
        name: 'MockRailRadar',
        fetchTrainCommercialStops: async () => ({
          ok: true,
          stopMap: new Map([['NDLS', true], ['BPL', true], ['TVC', true], ['CAPE', true], ['HYB', true]])
        })
      }
    }
  })

  assert.equal(out.ok, true)
  const combos = out.combinations || []
  const pairs = new Set(combos.map((c) => c.combinationPair))

  assert.ok(pairs.has('flight+train'), 'Must discover Flight + Train via TRV hub')
  assert.ok(pairs.has('flight+bus'), 'Must discover Flight + Bus via TRV hub')
  assert.ok(pairs.has('train+train'), 'May include Train + Train when valid')
  assert.ok(combos.some((c) => c.combinationPair !== 'train+train'), 'Must NEVER lock into Train+Train only when other valid combinations exist')

  // Verify Flight + Train transfer time calculation & MCT (DEL->TRV arr 10:35, TVC->CAPE dep 14:30 => 235m >= 90m MCT)
  const flTr = combos.find((c) => c.combinationPair === 'flight+train')
  assert.ok(flTr.transfer.waitingMinutes >= 200)
  assert.equal(flTr.transfer.feasible, true)
  assert.equal(flTr.passengers, 2)
  assert.equal(flTr.totalFare, (5890 + 155) * 2, 'Total fare must multiply both legs by 2 passengers')

  // Verify Flight + Bus honesty when Bus fare is missing from GTFS
  const flBus = combos.find((c) => c.combinationPair === 'flight+bus')
  assert.equal(flBus.hasMissingLegFare, true, 'Must flag missing Bus fare cleanly instead of inventing a price')
  assert.ok(flBus.missingFareLegs.includes('Leg 2 (Bus)'))
  assert.equal(flBus.knownFareTotal, 5890 * 2)

  // Verify rankedTiers showcases mode diversity rather than cloning Train+Train 3 times
  const tierPairs = new Set(out.rankedTiers.map((t) => t.combinationPair))
  assert.ok(tierPairs.size >= 2, `Expected diverse rankedTiers, got ${[...tierPairs].join(', ')}`)
})

test('TDD-4: MCT validator blocks tight Flight connections & LiveResultsPanel normalizer handles both legacy and unified payloads', async () => {
  const tightMock = {
    getTrainRoutes: () => ({
      directRoutes: [],
      splitRoutes: [],
      leg1ByHub: {
        BHO: [
          {
            mode: 'train', trainNumber: '12002', trainName: 'SHATABDI EXP', trainType: 'SHTB',
            from: 'NDLS', to: 'BPL', depart: '06:00', arrive: '14:25', durationMin: 505,
            distanceKm: 702, estimatedFare: 1650, provenance: 'TIMETABLE',
            toCoords: { lat: 23.2689, lng: 77.413 }
          }
        ]
      },
      leg2ByHub: {}
    }),
    getFlightLegs: async ({ depIata, arrIata }) => {
      if (depIata === 'BHO' && arrIata === 'MAA') {
        return {
          ok: true,
          routes: [
            {
              type: 'flight', serviceName: 'IndiGo 6E-111', code: '6E-111',
              from: 'BHO', to: 'MAA',
              departure: '15:30', // Only 65 min after 14:25 arrival (< 180 min Train->Flight MCT!)
              arrival: '17:30', durationMinutes: 120, price: 4100, provenance: 'LIVE_PROVIDER_DATA'
            }
          ]
        }
      }
      return { ok: false, routes: [] }
    },
    getBusLegs: async () => ({ ok: false, routes: [] })
  }

  const out = await discoverMultimodalJourneys({
    from: 'NDLS', to: 'MAS', date: '2026-12-10', includeHighRisk: false, providers: tightMock
  })
  assert.equal(out.combinations.filter((c) => c.combinationPair === 'train+flight').length, 0, 'Must reject Train->Flight with only 65m connection (<180m MCT)')

  // Normalization check against exact SS1 screenshot bug payload
  const rawRaptorTier = {
    id: 'split-bpl',
    tier: 'paisa-vasool',
    hubCode: 'BPL',
    hubCity: 'Bhopal Junction',
    totalDurationMin: 3825,
    totalFare: 4296,
    leg1: {
      mode: 'train',
      trainNumber: '12622',
      trainName: 'TAMIL NADU EXP',
      trainType: 'SF',
      from: 'NDLS',
      to: 'BPL',
      depart: '06:15',
      arrive: '14:05',
      durationMin: 470,
      estimatedFare: 1120,
      provenance: 'TIMETABLE',
      bookingUrl: 'https://www.irctc.co.in/nget/train-search'
    },
    leg2: {
      mode: 'train',
      trainNumber: '12618',
      trainName: 'MANGALA EXP',
      trainType: 'SF',
      from: 'BPL',
      to: 'CAPE',
      depart: '16:20',
      arrive: '03:15',
      durationMin: 2095,
      estimatedFare: 3176,
      provenance: 'TIMETABLE',
      bookingUrl: 'https://www.irctc.co.in/nget/train-search'
    }
  }

  const normalized = normalizeRecoveryItinerary(rawRaptorTier, { passengers: 1 })
  assert.equal(normalized.leg1.service, 'TAMIL NADU EXP (12622)')
  assert.equal(normalized.leg1.duration, '7h 50m')
  assert.equal(normalized.leg1.fare, 1120)
  assert.ok(normalized.leg1.bookingLink.startsWith('https://'))
  assert.ok(!normalized.leg1.service.includes('train service'))

  // Class change recalculates price live
  const with2A = recalculateLegClassFare(normalized.leg1, '2A')
  assert.ok(with2A.fare > normalized.leg1.fare, '2A class must cost more than 3A/default slab')
  const updatedRoute = recalculateItineraryForSelections(normalized, { 0: '2A' }, { passengers: 2 })
  assert.equal(updatedRoute.totalFare, (with2A.fare + normalized.leg2.fare) * 2)
})

test('TDD-5: Multi-criteria sorting and filtering (cheapest, fastest, fewest_transfers, combinationType, trainClass)', () => {
  const itineraries = [
    {
      id: 'it-tt',
      combinationPair: 'train+train',
      transferCount: 1,
      totalDurationMin: 2700,
      totalFare: 4200,
      legs: [{ mode: 'Train', depart: '06:00', selectedClass: '3A', availableClasses: [{ code: 'SL', fare: 1500 }, { code: '3A', fare: 4200 }] }, { mode: 'Train', depart: '17:00', selectedClass: '3A', availableClasses: [{ code: '3A', fare: 2000 }] }],
      transfer: { riskLevel: 'LOW', waitingMinutes: 140 }
    },
    {
      id: 'it-ft',
      combinationPair: 'flight+train',
      transferCount: 1,
      totalDurationMin: 420,
      totalFare: 6400,
      legs: [{ mode: 'Flight', depart: '07:15', cabin: 'Economy' }, { mode: 'Train', depart: '13:00', selectedClass: 'SL', availableClasses: [{ code: 'SL', fare: 180 }, { code: '2A', fare: 900 }] }],
      transfer: { riskLevel: 'LOW', waitingMinutes: 150 }
    },
    {
      id: 'it-direct',
      combinationPair: 'train+only',
      transferCount: 0,
      totalDurationMin: 2900,
      totalFare: 3900,
      legs: [{ mode: 'Train', depart: '20:00', selectedClass: 'SL', availableClasses: [{ code: 'SL', fare: 1100 }, { code: '3A', fare: 3900 }] }],
      transfer: null
    }
  ]

  assert.equal(sortItineraries(itineraries, 'cheapest')[0].id, 'it-direct')
  assert.equal(sortItineraries(itineraries, 'fastest')[0].id, 'it-ft')
  assert.equal(sortItineraries(itineraries, 'fewest_transfers')[0].id, 'it-direct')

  const ftOnly = filterItineraries(itineraries, { combinationPair: 'flight+train' })
  assert.equal(ftOnly.length, 1)
  assert.equal(ftOnly[0].id, 'it-ft')

  const morningOnly = filterItineraries(itineraries, { departureWindow: 'morning' })
  assert.equal(morningOnly.length, 2, 'Morning window (05:00-11:59) should match 06:00 and 07:15')

  const slCapable = filterItineraries(itineraries, { trainClass: 'SL' })
  assert.equal(slCapable.length, 2, 'Only itineraries where EVERY train leg supports SL should match SL filter')
})

test('CHG-14: Normalizer preserves CACHED_AFFILIATE flight fares, prevents null*pax=0, bans synthetic multiplier guesses & supports 3 legs', () => {
  // 1. Travelpayouts CACHED_AFFILIATE flight fare must NEVER be mis-stamped 'ESTIMATE' even with includeEstimatedFares=false
  const rawFlight = {
    id: 'tp-del-bom-1',
    legs: [{
      mode: 'Flight',
      from: 'DEL',
      to: 'BOM',
      fromCode: 'DEL',
      toCode: 'BOM',
      depart: '08:00',
      arrive: '10:15',
      durationMin: 135,
      fare: 6953,
      provenance: 'CACHED_AFFILIATE',
      fareSource: 'CACHED_AFFILIATE',
      sourceBadge: 'CACHED_AFFILIATE'
    }]
  }
  const normFlight = normalizeRecoveryItinerary(rawFlight, { passengers: 1, includeEstimatedFares: false })
  assert.equal(normFlight.leg1.fare, 6953)
  assert.equal(normFlight.leg1.fareSource, 'CACHED_AFFILIATE')

  // Switching to unquoted Business cabin must return null/UNAVAILABLE rather than fabricated multiplier ESTIMATE
  const biz = recalculateLegClassFare(normFlight.leg1, 'Business', 2)
  assert.equal(biz.fare, null)
  assert.equal(biz.fareForAllPassengers, null)
  assert.equal(biz.fareSource, 'UNAVAILABLE')

  // 2. Null train fare * 2 passengers must stay null (NEVER 0)
  const rawUnpricedTrain = {
    legs: [{
      mode: 'Train',
      trainNumber: '16031',
      trainName: 'ANDAMAN EXP',
      fromCode: 'MAS',
      toCode: 'JAT',
      depart: '05:15',
      arrive: '12:55',
      durationMin: 3340,
      provenance: 'TIMETABLE'
    }]
  }
  const normUnpriced = normalizeRecoveryItinerary(rawUnpricedTrain, { passengers: 2, includeEstimatedFares: false })
  const slUnpriced = recalculateLegClassFare(normUnpriced.leg1, 'SL', 2)
  assert.equal(slUnpriced.fare, null)
  assert.equal(slUnpriced.fareForAllPassengers, null, 'null * 2 must NEVER evaluate to 0')

  // 3. 3-leg recalculation preserves and updates leg3
  const raw3 = {
    legs: [
      { mode: 'Train', trainNumber: '16316', fromCode: 'KYJ', toCode: 'ERS', depart: '06:00', arrive: '08:30', durationMin: 150, estimatedFare: 200 },
      { mode: 'Flight', fromCode: 'COK', toCode: 'DEL', depart: '11:30', arrive: '14:30', durationMin: 180, fare: 5500, provenance: 'CACHED_AFFILIATE', fareSource: 'CACHED_AFFILIATE' },
      { mode: 'Train', trainNumber: '12057', fromCode: 'NDLS', toCode: 'KLK', depart: '17:15', arrive: '21:15', durationMin: 240, estimatedFare: 600 }
    ]
  }
  const norm3 = normalizeRecoveryItinerary(raw3, { passengers: 1, includeEstimatedFares: true })
  assert.equal(norm3.legs.length, 3)
  assert.ok(norm3.leg3 && norm3.leg3.fromCode === 'NDLS')
  const updated3 = recalculateItineraryForSelections(norm3, { 2: 'CC' }, { passengers: 2 })
  assert.ok(updated3.leg3 !== null && updated3.legs.length === 3)
})

test('CHG-06: Strict preferredMode filter blocks mismatched legs across Flight, Bus & Train searches (T-PRED-MD01)', async () => {
  const { discoverMultimodalJourneys, matchesRequestedMode } = await import('../server/services/multimodalEngine.js')
  const sampleMixed = [
    { legs: [{ mode: 'Train' }] },
    { legs: [{ mode: 'Train' }, { mode: 'Bus' }] },
    { legs: [{ mode: 'Flight' }] }
  ]
  assert.deepEqual(sampleMixed.filter((it) => matchesRequestedMode(it, 'Flight')).map((it) => it.legs[0].mode), ['Flight'])
  assert.deepEqual(sampleMixed.filter((it) => matchesRequestedMode(it, 'Train')).length, 1)
  assert.deepEqual(sampleMixed.filter((it) => matchesRequestedMode(it, 'Bus')).length, 0)

  const fakeProviders = {
    getTrainRoutes: () => ({ ok: true, directRoutes: [{ trainNumber: '12622', trainName: 'Tamil Nadu Exp', fromCode: 'NDLS', toCode: 'MAS', depart: '21:05', arrive: '06:15', durationMin: 1990 }], splitRoutes: [], feederSplits: [], leg1ByHub: {}, leg2ByHub: {}, hubs: [] }),
    getFlightLegs: async () => ({ ok: true, routes: [{ serviceName: 'IndiGo 6E-2114', code: '6E-2114', from: 'DEL', to: 'MAA', departure: '10:00', arrival: '12:50', durationMinutes: 170, price: 4900, fareSource: 'CACHED_AFFILIATE', provenance: 'CACHED_AFFILIATE' }] }),
    getBusLegs: async () => ({ ok: false, routes: [] })
  }

  const flightOnly = await discoverMultimodalJourneys({
    from: 'New Delhi (NDLS)',
    to: 'Chennai Central (MAS)',
    date: '2026-12-20',
    preferredMode: 'Flight',
    includeEstimatedFares: false,
    providers: fakeProviders
  })
  assert.equal(flightOnly.directCount, 0, 'preferredMode=Flight must return zero rail directs')
  assert.ok(flightOnly.combinations.every((c) => c.legs.every((l) => l.mode === 'Flight')), 'preferredMode=Flight must contain ZERO Train or Bus legs')
  assert.ok(flightOnly.rankedTiers.every((t) => t.legs.every((l) => l.mode === 'Flight')))

  const trainOnly = await discoverMultimodalJourneys({
    from: 'New Delhi (NDLS)',
    to: 'Chennai Central (MAS)',
    date: '2026-12-20',
    preferredMode: 'Train',
    includeEstimatedFares: false,
    providers: fakeProviders
  })
  assert.ok(trainOnly.combinations.every((c) => c.legs.every((l) => l.mode === 'Train')), 'preferredMode=Train must contain ZERO Flight or Bus legs')
})

test('CHG-20: Log-Logistic P_miss, end-cap gateway validation, and Hard-Gated TOPSIS ranking invariants', () => {
  // 1. Log-Logistic mode awareness & smoothness near buffer=0
  const railRisk = calculateTransferMissRisk({ slackMinutes: 120, mctMinutes: 45, leg1DistanceKm: 900, leg1Mode: 'Train', trainType: 'EXP' })
  const airRisk = calculateTransferMissRisk({ slackMinutes: 120, mctMinutes: 45, leg1DistanceKm: 900, leg1Mode: 'Flight' })
  assert.ok(airRisk.missProbability < railRisk.missProbability, 'Flight leg should have lower delay miss-risk than 900km Mail/Exp train at equal buffer')

  // 2. End-cap gateway relaxation for CDG -> SML (~58km) on CAPE -> SML
  const gw = validateCorridorHub({
    originCoords: { lat: 8.08, lng: 77.55 },
    hubCoords: { lat: 30.67, lng: 76.79 },
    destCoords: { lat: 31.10, lng: 77.17 },
    originCode: 'CAPE', hubCode: 'IXC', destCode: 'SML',
    isEndCapGateway: true,
    modePair: 'flight+bus'
  })
  assert.equal(gw.valid, true, `End-cap gateway IXC on CAPE->SML must pass: ${gw.reason || 'ok'}`)

  // 3. Hard-Gated TOPSIS keeps over-budget CONFIRMED Flight strictly above WAITLISTED Train
  const confirmedOverBudget = {
    id: 'air-over',
    combinationPair: 'flight+only',
    totalDurationMin: 180,
    knownFareTotal: 7500,
    legs: [{ mode: 'Flight', fare: 7500, fareSource: 'LIVE_API', status: 'AVAILABLE' }]
  }
  const waitlistedCheap = {
    id: 'rail-wl',
    combinationPair: 'train+only',
    totalDurationMin: 1800,
    knownFareTotal: 900,
    legs: [{ mode: 'Train', fare: 900, availabilityText: 'GNWL45/WL30' }]
  }
  const ranked = rankCascadeItineraries([waitlistedCheap, confirmedOverBudget], { maxBudget: 3000 })
  assert.equal(ranked[0].id, 'air-over', 'Over-budget CONFIRMED flight (bucket 1.7) must rank strictly above WAITLISTED train (bucket 4)')
  assert.equal(ranked[0].confirmationBucket, 1.7)
  assert.equal(ranked[1].confirmationBucket, 4)
  assert.ok(ranked[0].topsisScore >= 0 && ranked[0].topsisScore <= 1)
})
