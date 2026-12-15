import test from 'node:test'
import assert from 'node:assert/strict'
import { formatFareProvenanceLabel } from '../src/utils/fareProvenance.js'
import { normalizeLeg, normalizeRecoveryItinerary } from '../src/utils/itineraryNormalizer.js'
import { findSameTrainIntermediateSplits } from '../server/services/gtfsService.js'

test('BUG-006: formatFareProvenanceLabel labels from recorded provider/provenance and never stamps Flight as IRCTC live', () => {
  const skyFlight = {
    mode: 'Flight',
    fare: 17068.42,
    fareSource: 'LIVE_API',
    provider: 'Skyscanner Flights',
    provenance: 'LIVE_PROVIDER_DATA'
  }
  const tpFlight = {
    mode: 'Flight',
    fare: 6200,
    fareSource: 'CACHED_AFFILIATE',
    provider: 'Travelpayouts (Aviasales)',
    provenance: 'CACHED_AFFILIATE'
  }
  const anonymousLiveFlight = {
    mode: 'Flight',
    fare: 9500,
    fareSource: 'LIVE_API',
    provider: 'IRCTC', // defensive test: even if mis-propagated, Flight never displays IRCTC
    provenance: 'LIVE_PROVIDER_DATA'
  }
  const railCoreTrain = {
    mode: 'Train',
    fare: 1450,
    fareSource: 'LIVE_API',
    provider: 'RailCore',
    provenance: 'LIVE_PROVIDER_DATA'
  }
  const irctcTrain = {
    mode: 'Train',
    fare: 1580,
    fareSource: 'LIVE_API',
    provider: 'IRCTC',
    provenance: 'LIVE_PROVIDER_DATA'
  }

  assert.equal(formatFareProvenanceLabel(skyFlight), 'Skyscanner live')
  assert.doesNotMatch(formatFareProvenanceLabel(skyFlight), /irctc/i)
  assert.equal(formatFareProvenanceLabel(tpFlight), 'Travelpayouts quote')
  assert.equal(formatFareProvenanceLabel(anonymousLiveFlight), 'provider live')
  assert.equal(formatFareProvenanceLabel(railCoreTrain), 'RailCore live')
  assert.equal(formatFareProvenanceLabel(irctcTrain), 'IRCTC live')
})

test('BUG-006: Display rounding preserves exact stored float fare in normalized model', () => {
  const it = normalizeRecoveryItinerary({
    id: 'flt_raw_float',
    legs: [{
      mode: 'Flight',
      code: '6E-773',
      serviceName: 'IndiGo 6E-773',
      from: 'TRV',
      to: 'IXC',
      depart: '10:00',
      arrive: '13:30',
      durationMin: 210,
      fare: 17068.42,
      fareSource: 'LIVE_API',
      provider: 'Skyscanner Flights',
      provenance: 'LIVE_PROVIDER_DATA'
    }]
  }, { passengers: 1, includeEstimatedFares: false })

  assert.equal(it.leg1.fare, 17068.42, 'Stored leg.fare must stay exact unrounded float')
  assert.equal(it.totalFare, 17068.42, 'Stored totalFare must stay exact unrounded float')
  assert.equal(it.fareFormatted, '₹17,068', 'Display fareFormatted rounds cleanly')
})

test('BUG-006: GTFS 2-PNR split legs and normalized GTFS legs stamp TIMETABLE provenance instead of ESTIMATE', () => {
  const normGtfs = normalizeLeg({
    mode: 'Train',
    trainNumber: '18568',
    trainName: 'QLN VSKP EXPRES',
    fromCode: 'KYJ',
    toCode: 'BZA',
    depart: '20:20',
    arrive: '17:00',
    durationMin: 1240,
    source: 'GTFS_STATIC',
    provenance: 'GTFS_STATIC'
  }, 1, { includeEstimatedFares: false })
  assert.equal(normGtfs.provenance, 'TIMETABLE')
  assert.equal(normGtfs.scheduleSource, 'GTFS_STATIC')

  const cuts = findSameTrainIntermediateSplits({
    trainNumber: '18568',
    fromCode: 'KYJ',
    toCode: 'VSKP',
    date: '2027-01-08',
    limit: 2
  })
  if (cuts.length > 0) {
    assert.equal(cuts[0].leg1.provenance, 'TIMETABLE')
    assert.equal(cuts[0].leg2.provenance, 'TIMETABLE')
    assert.equal(cuts[0].leg1.scheduleSource, 'GTFS_STATIC')
  }
})
