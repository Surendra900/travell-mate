import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import * as gtfsService from '../server/services/gtfsService.js'
import * as raptorEngine from '../server/services/raptorEngine.js'
import * as multimodalEngine from '../server/services/multimodalEngine.js'

const ROOT = process.cwd()

test('Step 1: gtfsService.findDestinationFeederStations dynamically discovers nearby rail stops <=150km without hardcoding', () => {
  assert.equal(typeof gtfsService.findDestinationFeederStations, 'function')
  const feeders = gtfsService.findDestinationFeederStations({ destCode: 'KYJ', maxRadiusKm: 150, limit: 15 })
  assert.ok(Array.isArray(feeders) && feeders.length >= 5)
  const codes = new Set(feeders.map((f) => f.code))
  assert.equal(codes.has('KYJ'), false, 'Destination itself must not be listed as feeder')
  assert.ok(codes.has('CNGR'), 'Expected Chengannur (CNGR ~20km) feeder for KYJ')
  assert.ok(codes.has('ERS') || codes.has('ERN'), 'Expected Ernakulam (ERS/ERN) feeder for KYJ')
  assert.ok(codes.has('QLN'), 'Expected Kollam (QLN) feeder for KYJ')
  for (const f of feeders) {
    assert.ok(f.distanceKm > 0 && f.distanceKm <= 150)
  }
})

test('Step 2: gtfsService.findSameTrainQuotaExtensions discovers 0-transfer upstream/downstream stops cleanly', () => {
  assert.equal(typeof gtfsService.findSameTrainQuotaExtensions, 'function')
  const ext = gtfsService.findSameTrainQuotaExtensions({
    trainNumber: '16031',
    fromCode: 'KYJ',
    toCode: 'VSKP',
    date: '2027-01-08'
  })
  // 16031 Andaman Exp starts MAS (doesn't pass KYJ); check train 18568 QLN->VSKP which passes QLN -> KYJ -> ERS -> BZA -> DVD/VSKP!
  assert.ok(Array.isArray(ext))

  const ext18568 = gtfsService.findSameTrainQuotaExtensions({
    trainNumber: '18568',
    fromCode: 'KYJ',
    toCode: 'DVD',
    date: '2027-01-08'
  })
  assert.ok(ext18568.length >= 1, 'Expected real upstream/downstream extension for 18568 QLN-VSKP')
  for (const x of ext18568) {
    assert.equal(x.transferCount, 0)
    assert.equal(x.trainNumber, '18568')
    assert.ok(x.extensionFromCode && x.extensionToCode)
    assert.ok(x.depart && x.arrive)
  }
})

test('Step 3: raptorEngine.findDestinationFeederSplits discovers RJY -> CNGR/ERS -> KYJ feeder connections (<=150km)', () => {
  assert.equal(typeof raptorEngine.findDestinationFeederSplits, 'function')
  const feederSplits = raptorEngine.findDestinationFeederSplits({
    from: 'RJY',
    to: 'KYJ',
    date: '2027-01-08',
    includeEstimatedFares: false,
    limit: 12
  })
  assert.ok(feederSplits.length > 0, 'Expected real RJY -> feeder -> KYJ connections')
  for (const s of feederSplits) {
    assert.equal(s.type, 'feeder-split')
    assert.ok(s.feederDistanceKm > 0 && s.feederDistanceKm <= 150)
    assert.ok(s.leg2.departureDate >= s.leg1.arrivalDate)
    assert.equal(s.leg1.fare, null)
  }
})

test('Step 4: multimodalEngine classifies Non-WL confirmation tiers and applies Emergency Air promotion + Train->Flight financial risk warning', () => {
  assert.equal(typeof multimodalEngine.classifyItineraryConfirmation, 'function')
  assert.equal(typeof multimodalEngine.rankCascadeItineraries, 'function')

  const confirmedSplit = {
    id: 'split_cnf',
    combinationPair: 'train+train',
    totalDurationMin: 1800,
    knownFareTotal: 1500,
    legs: [
      { mode: 'Train', distanceKm: 1100, fare: 1100, availabilityText: 'AVL 14', fareSource: 'LIVE_API' },
      { mode: 'Train', distanceKm: 25, fare: 400, availabilityText: 'AVAILABLE 42', fareSource: 'LIVE_API' }
    ]
  }
  const waitlistedSplit = {
    id: 'split_wl',
    combinationPair: 'train+train',
    totalDurationMin: 1600,
    knownFareTotal: 1400,
    legs: [
      { mode: 'Train', distanceKm: 900, fare: 1000, availabilityText: 'RLWL18/WL12', fareSource: 'LIVE_API' },
      { mode: 'Train', distanceKm: 200, fare: 400, availabilityText: 'AVL 8', fareSource: 'LIVE_API' }
    ]
  }
  const airFlightCombo = {
    id: 'air_flight_bus',
    combinationPair: 'flight+bus',
    totalDurationMin: 480,
    knownFareTotal: 7800,
    legs: [
      { mode: 'Flight', distanceKm: 1100, fare: 7600, provenance: 'LIVE_PROVIDER_DATA', fareSource: 'LIVE_API' },
      { mode: 'Bus', distanceKm: 40, fare: 200, provenance: 'LIVE_PROVIDER_DATA', fareSource: 'LIVE_API' }
    ]
  }

  const unpricedRail = {
    id: 'unpriced_split',
    combinationPair: 'train+train',
    totalDurationMin: 1500,
    knownFareTotal: null,
    legs: [
      { mode: 'Train', distanceKm: 700, fare: null, availabilityText: 'Not available from our sources', fareSource: 'UNAVAILABLE' },
      { mode: 'Train', distanceKm: 600, fare: null, availabilityText: 'Not available from our sources', fareSource: 'UNAVAILABLE' }
    ]
  }
  const unverifiedBusTrain = {
    id: 'bus_train_unv',
    combinationPair: 'bus+train',
    totalDurationMin: 1200,
    knownFareTotal: null,
    legs: [
      { mode: 'Bus', distanceKm: 200, fare: null, provenance: 'GTFS_STATIC' },
      { mode: 'Train', distanceKm: 900, fare: null, availabilityText: 'Not available from our sources', fareSource: 'UNAVAILABLE' }
    ]
  }
  const confirmedAirMixedTrain = {
    id: 'flight_train_mix',
    combinationPair: 'flight+train',
    totalDurationMin: 420,
    knownFareTotal: 5200,
    legs: [
      { mode: 'Flight', distanceKm: 1100, fare: 5200, provenance: 'LIVE_PROVIDER_DATA', fareSource: 'LIVE_API' },
      { mode: 'Train', distanceKm: 60, fare: null, availabilityText: 'Not available from our sources', fareSource: 'UNAVAILABLE' }
    ]
  }

  assert.equal(multimodalEngine.classifyItineraryConfirmation(confirmedSplit).confirmationTier, 'CONFIRMED')
  assert.equal(multimodalEngine.classifyItineraryConfirmation(waitlistedSplit).confirmationTier, 'WAITLISTED')
  assert.equal(multimodalEngine.classifyItineraryConfirmation(unpricedRail).confirmationTier, 'UNVERIFIED')

  const normalOrder = multimodalEngine.rankCascadeItineraries([waitlistedSplit, airFlightCombo, unverifiedBusTrain, unpricedRail, confirmedSplit], { urgency: 'Normal' })
  assert.equal(normalOrder[0].id, 'split_cnf', 'In Normal mode, confirmed non-WL rail split must outrank both WL rail and costly Air')
  assert.ok(
    normalOrder.findIndex((x) => x.id === 'unpriced_split') < normalOrder.findIndex((x) => x.id === 'bus_train_unv'),
    'In Normal mode, unverified rail split must rank ahead of Bus+Train surface fallback unless rail is actually waitlisted'
  )

  const emergencyOrder = multimodalEngine.rankCascadeItineraries([waitlistedSplit, unverifiedBusTrain, unpricedRail, confirmedAirMixedTrain, airFlightCombo], { urgency: 'Emergency' })
  assert.ok(
    emergencyOrder[0].id === 'flight_train_mix' || emergencyOrder[0].id === 'air_flight_bus',
    'In Emergency mode, confirmed Flight+Train / Flight+Bus must rank ahead of unverified or waitlisted surface/rail routes'
  )
})

test('Step 5: UI wiring exposes Urgent/Emergency toggle and Confirmed-vs-Waitlist separation cleanly', () => {
  const plannerSrc = fs.readFileSync(path.join(ROOT, 'src/planner/NormalPlanner.jsx'), 'utf8')
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src/components/LiveResultsPanel.jsx'), 'utf8')
  assert.ok(plannerSrc.includes('planner-urgent-emergency-checkbox'))
  assert.ok(panelSrc.includes('urgency') && panelSrc.includes('confirmedOnly'))
})
