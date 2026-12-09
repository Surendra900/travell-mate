import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import * as gtfsService from '../server/services/gtfsService.js'
import {
  findDirectTimetableRoutes,
  findConnectingRaptorRoutes,
  collectCorridorRailLegs
} from '../server/services/raptorEngine.js'
import { discoverMultimodalJourneys } from '../server/services/multimodalEngine.js'
import { normalizeRecoveryItinerary } from '../src/utils/itineraryNormalizer.js'

const ROOT = process.cwd()

test('GTFS verification rejects 12269 Duronto at ET and on Thursday 2026-12-31, confirms 06:35 on Friday at RKMP', () => {
  assert.equal(typeof gtfsService.verifyGtfsLeg, 'function', 'gtfsService.verifyGtfsLeg must exist')

  const atEt = gtfsService.verifyGtfsLeg({
    trainNumber: '12269',
    fromCode: 'MAS',
    toCode: 'ET',
    date: '2026-12-31'
  })
  assert.equal(atEt.knownInGtfs, true)
  assert.equal(atEt.commercialStopValid, false, '12269 does not halt commercially at ET')
  assert.equal(atEt.runsOnDate, false)

  const atRkmpThu = gtfsService.verifyGtfsLeg({
    trainNumber: '12269',
    fromCode: 'MAS',
    toCode: 'RKMP',
    date: '2026-12-31'
  })
  assert.equal(atRkmpThu.commercialStopValid, true)
  assert.equal(atRkmpThu.runsOnDate, false, '12269 runs Mon/Fri only, never Thursday 2026-12-31')

  const atRkmpFri = gtfsService.verifyGtfsLeg({
    trainNumber: '12269',
    fromCode: 'MAS',
    toCode: 'RKMP',
    date: '2027-01-01'
  })
  assert.equal(atRkmpFri.commercialStopValid, true)
  assert.equal(atRkmpFri.runsOnDate, true)
  assert.equal(atRkmpFri.depTime, '06:35')
  assert.equal(atRkmpFri.depDate, '2027-01-01')

  const gtThu = gtfsService.verifyGtfsLeg({
    trainNumber: '12615',
    fromCode: 'MAS',
    toCode: 'NDLS',
    date: '2026-12-31'
  })
  assert.equal(gtThu.commercialStopValid, true)
  assert.equal(gtThu.runsOnDate, true)
  assert.equal(gtThu.depDate, '2026-12-31')
  assert.equal(gtThu.dayOffset, 2)
  assert.equal(gtThu.arrDate, '2027-01-02')
})

test('RAPTOR direct & split search on MAS -> JAT 2026-12-31 eliminates stale 12269/ET halts, rolls over dates, and respects includeEstimatedFares: false', () => {
  const directMasEt = findDirectTimetableRoutes({
    from: 'MAS',
    to: 'ET',
    date: '2026-12-31',
    includeEstimatedFares: false
  })
  assert.equal(
    directMasEt.some((t) => String(t.trainNumber) === '12269'),
    false,
    '12269 must not appear for MAS -> ET on Thursday 2026-12-31'
  )

  const splits = findConnectingRaptorRoutes({
    from: 'MAS',
    to: 'JAT',
    date: '2026-12-31',
    includeEstimatedFares: false,
    limit: 12
  })
  assert.ok(splits.length > 0, 'Expected valid MAS -> JAT split routes via active hubs')

  for (const r of splits) {
    assert.notEqual(
      String(r.leg1?.trainNumber),
      '12269',
      `12269 must not appear on Thu 2026-12-31 (found via ${r.hubCode})`
    )
    assert.equal(r.leg1.departureDate, '2026-12-31')
    assert.ok(r.leg1.arrivalDate, 'leg1.arrivalDate must be populated')
    assert.ok(r.leg2.departureDate, 'leg2.departureDate must be populated')
    assert.ok(r.leg2.arrivalDate, 'leg2.arrivalDate must be populated')

    assert.ok(
      r.leg2.departureDate >= r.leg1.arrivalDate,
      `leg2.departureDate (${r.leg2.departureDate}) must be >= leg1.arrivalDate (${r.leg1.arrivalDate})`
    )
    if (r.leg1.dayOffset >= 1 || r.leg1.arrivalDate > '2026-12-31') {
      assert.ok(
        r.leg2.departureDate >= '2027-01-01',
        `Overnight leg1 arrival must roll leg2.departureDate to >= 2027-01-01, got ${r.leg2.departureDate}`
      )
      assert.ok(
        String(r.leg2.bookingUrl || '').includes(`date=${r.leg2.departureDate}`),
        `leg2.bookingUrl must point to rolled-over date=${r.leg2.departureDate}`
      )
    }

    assert.equal(r.leg1.fare, null, 'includeEstimatedFares: false must not emit guessed INR fare')
    assert.equal(r.leg1.estimatedFare, null)
    assert.equal(r.leg1.fareSource, 'UNAVAILABLE')
    assert.equal(r.leg2.fare, null)
    assert.equal(r.totalFare, null)
  }

  // Also test Friday 2027-01-01: 12269 runs on Fridays, MUST STILL never halt at ET
  const friSplits = findConnectingRaptorRoutes({
    from: 'MAS',
    to: 'JAT',
    date: '2027-01-01',
    includeEstimatedFares: false,
    limit: 12
  })
  assert.equal(
    friSplits.some((r) => String(r.leg1?.trainNumber) === '12269' && r.hubCode === 'ET'),
    false,
    'Even on Friday, 12269 must not connect via ET because it has no commercial stop at ET'
  )

  const corridor = collectCorridorRailLegs({
    from: 'MAS',
    to: 'JAT',
    date: '2026-12-31',
    includeEstimatedFares: false
  })
  assert.ok(corridor.ok)
  for (const legs of Object.values(corridor.leg1ByHub || {})) {
    for (const l of legs) {
      assert.notEqual(String(l.trainNumber), '12269')
      assert.equal(l.fare, null)
    }
  }
})

test('itineraryNormalizer propagates calendar rollover across legs and distinguishes LIVE_API fares from unavailable fares', () => {
  const unpricedRaw = {
    id: 'split_12615_NDLS_12425',
    type: 'split',
    combinationPair: 'train+train',
    hubCode: 'NDLS',
    hubName: 'NEW DELHI',
    legs: [
      {
        mode: 'Train',
        trainNumber: '12615',
        trainName: 'GRAND TRUNK EXP',
        fromCode: 'MAS',
        toCode: 'NDLS',
        depart: '18:15',
        arrive: '05:10',
        dayOffset: 2,
        durationMin: 2095,
        distanceKm: 2182
      },
      {
        mode: 'Train',
        trainNumber: '12425',
        trainName: 'JAMMU RAJDHANI',
        fromCode: 'NDLS',
        toCode: 'JAT',
        depart: '20:40',
        arrive: '05:00',
        dayOffset: 1,
        durationMin: 500,
        distanceKm: 577
      }
    ]
  }

  const normNoEst = normalizeRecoveryItinerary(unpricedRaw, {
    passengers: 1,
    preferredTrainClass: '3A',
    travelDate: '2026-12-31',
    includeEstimatedFares: false
  })

  assert.equal(normNoEst.leg1.departureDate, '2026-12-31')
  assert.equal(normNoEst.leg1.arrivalDate, '2027-01-02')
  assert.equal(normNoEst.leg2.departureDate, '2027-01-02', 'leg2 departing after leg1 (+2d) must roll to 2027-01-02')
  assert.equal(normNoEst.leg2.arrivalDate, '2027-01-03')
  assert.equal(normNoEst.leg1.fare, null)
  assert.equal(normNoEst.leg1.fareSource, 'UNAVAILABLE')
  assert.equal(normNoEst.leg2.fare, null)
  assert.equal(normNoEst.totalFare, null)
  assert.equal(normNoEst.hasMissingLegFare, true)
  for (const cls of normNoEst.leg1.availableClasses) {
    assert.equal(cls.fare, null, `Class ${cls.code} must not contain synthetic slab fare when includeEstimatedFares: false`)
  }

  // Test arrival early next morning + same-morning transfer rollover (e.g. 00:27 +1d -> 06:55 same day +1d)
  const sameMorningTransfer = normalizeRecoveryItinerary({
    id: 'split_early_morning',
    type: 'split',
    combinationPair: 'train+train',
    hubCode: 'ET',
    legs: [
      {
        mode: 'Train',
        trainNumber: '12611',
        trainName: 'TEST EXP 1',
        fromCode: 'MAS',
        toCode: 'ET',
        depart: '06:35',
        arrive: '00:27',
        dayOffset: 1,
        durationMin: 1072
      },
      {
        mode: 'Train',
        trainNumber: '11077',
        trainName: 'JHELUM EXPRESS',
        fromCode: 'ET',
        toCode: 'JAT',
        depart: '06:55',
        arrive: '10:00',
        dayOffset: 1,
        durationMin: 1625,
        source: 'API',
        availabilitySummary: [
          { classCode: 'SL', status: 'WAITLIST', text: 'RLWL35/WL35', fare: 635 },
          { classCode: '3A', status: 'WAITLIST', text: 'RLWL20/WL20', fare: 1640 },
          { classCode: '2A', status: 'REGRET', text: 'REGRET', fare: 2345 }
        ]
      }
    ]
  }, {
    passengers: 2,
    preferredTrainClass: '3A',
    travelDate: '2026-12-31',
    includeEstimatedFares: false
  })

  assert.equal(sameMorningTransfer.leg1.arrivalDate, '2027-01-01')
  assert.equal(sameMorningTransfer.leg2.departureDate, '2027-01-01', '00:27 (+1d) -> 06:55 wait is same morning 2027-01-01')
  assert.equal(sameMorningTransfer.leg2.arrivalDate, '2027-01-02')
  assert.equal(sameMorningTransfer.leg2.fare, 1640)
  assert.equal(sameMorningTransfer.leg2.fareSource, 'LIVE_API')
  assert.equal(sameMorningTransfer.leg2.availabilityText, 'RLWL20/WL20')
  assert.equal(sameMorningTransfer.totalFare, null, 'Because leg1 is unpriced, itinerary totalFare must be null instead of misleading ₹3280')
  assert.equal(sameMorningTransfer.knownFareTotal, 1640 * 2)
  assert.equal(sameMorningTransfer.hasMissingLegFare, true)
})

test('discoverMultimodalJourneys enforces no 12269 on Thu 2026-12-31 and zero guessed rail fares with includeEstimatedFares: false', async () => {
  const mm = await discoverMultimodalJourneys({
    from: 'MAS',
    to: 'JAT',
    date: '2026-12-31',
    passengers: 1,
    classCode: '3A',
    includeEstimatedFares: false
  })
  assert.equal(mm.ok, true)
  const railSplits = (mm.combinations || []).filter((c) => c.combinationPair === 'train+train')
  for (const r of railSplits) {
    assert.notEqual(String(r.leg1?.vehicleNumber), '12269')
    assert.ok(r.leg2.departureDate >= r.leg1.arrivalDate, `date rollover broken on ${r.id}`)
    assert.equal(r.leg1.fare, null)
  }
})

test('LiveResultsPanel does not fall back to fake client generateMultimodalRoutes heuristic', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/LiveResultsPanel.jsx'), 'utf8')
  assert.equal(
    src.includes('generateMultimodalRoutes'),
    false,
    'LiveResultsPanel must never fall back to synthetic client generateMultimodalRoutes guesses'
  )
  assert.ok(
    src.includes('mode-triage-buckets'),
    'LiveResultsPanel must render customer mode triage cards (Rail vs Flight vs Bus)'
  )
})

test('WaitlistBypassContrast never displays hardcoded 12304/22436/20502 mock schedules or synthetic fares', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/WaitlistBypassContrast.jsx'), 'utf8')
  for (const forbidden of ['12304', 'Poorva', '22436', '20502', '₹1,580', '₹1,240', '42 Seats', '18 Seats']) {
    assert.equal(
      src.includes(forbidden),
      false,
      `WaitlistBypassContrast must not hardcode fake mock string "${forbidden}"`
    )
  }
})

test('KYJ -> VSKP multimodal separates ERS/ERN rail interchange from COK airport and discovers Flight/Bus alternatives', async () => {
  const mm = await discoverMultimodalJourneys({
    from: 'Kayankulam (KYJ)',
    to: 'Visakhapatnam (VSKP)',
    date: '2027-01-08',
    passengers: 1,
    includeEstimatedFares: false
  })
  assert.equal(mm.ok, true)
  const combos = mm.combinations || []
  const railSplits = combos.filter((c) => c.combinationPair === 'train+train')
  for (const r of railSplits) {
    assert.equal(
      /airport/i.test(r.transfer?.hubName || r.hubName || ''),
      false,
      `Rail+Rail transfer must never be mislabeled as an airport: ${r.transfer?.hubName || r.hubName}`
    )
    if (r.leg1?.toCode && r.leg2?.fromCode && r.leg1.toCode !== r.leg2.fromCode) {
      assert.equal(
        r.transfer?.sameTerminal,
        false,
        `Different stations (${r.leg1.toCode} -> ${r.leg2.fromCode}) must set sameTerminal = false`
      )
    }
  }
  const hasNonTrainAlternative = combos.some((c) => /flight|bus/i.test(c.combinationPair || ''))
  assert.equal(
    hasNonTrainAlternative,
    true,
    `Expected real Flight or Bus multimodal alternatives on KYJ -> VSKP, got pairs: ${(mm.availableCombinationPairs || []).join(', ')}`
  )
})

test('CHG-04: normalizeRecoveryItinerary never copies Airport onto Rail+Rail nor marks ERS!=ERN sameTerminal', async () => {
  const { normalizeRecoveryItinerary } = await import('../src/utils/itineraryNormalizer.js')
  const norm = normalizeRecoveryItinerary({
    combinationPair: 'train+train',
    hubCode: 'ERS',
    hubName: 'Ernakulam Junction (ERS) → Ernakulam Town (ERN)',
    hubCity: 'Kochi',
    transfer: { waitingMinutes: 150, mctMinutes: 120, sameTerminal: false, groundTransferKm: 3.5 },
    leg1: { mode: 'Train', trainNumber: '16316', fromCode: 'KYJ', toCode: 'ERS', depart: '18:24', arrive: '20:30', durationMin: 126 },
    leg2: { mode: 'Train', trainNumber: '18568', fromCode: 'ERN', toCode: 'DVD', depart: '23:00', arrive: '22:48', durationMin: 1428 }
  }, { includeEstimatedFares: false })
  assert.equal(/airport/i.test(norm.transfer.hubName), false)
  assert.equal(norm.transfer.sameTerminal, false)
  assert.equal(norm.transfer.mctMinutes, 120)
})
