import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { extractStationCode, stationCodes, stationCode } from '../api/trains/_rapidapiRail.js'
import { findDirectGtfsTrips } from '../server/services/gtfsService.js'
import { resolveMapEndpoints } from '../src/utils/routeMapResolver.js'

describe('Wave 1: Station Master, 2-6 Letter City Groups, GTFS Rail Isolation & RouteMap Resolver', () => {
  it('T2/d: 2-6 letter city names resolve to multi-station city groups instead of literal city strings', () => {
    const delhiCodes = stationCodes('Delhi')
    assert.ok(delhiCodes.includes('NDLS'), `Expected NDLS in Delhi codes, got ${delhiCodes}`)
    assert.ok(delhiCodes.includes('NZM'), `Expected NZM in Delhi codes, got ${delhiCodes}`)
    assert.ok(!delhiCodes.includes('DELHI'), `Must not emit invalid code DELHI, got ${delhiCodes}`)

    const mumbaiCodes = stationCodes('Mumbai')
    assert.ok(mumbaiCodes.includes('CSMT') || mumbaiCodes.includes('MMCT'), `Expected Mumbai terminals, got ${mumbaiCodes}`)
    assert.ok(!mumbaiCodes.includes('MUMBAI'), `Must not emit invalid code MUMBAI, got ${mumbaiCodes}`)

    const puneCodes = stationCodes('Pune')
    assert.ok(puneCodes.includes('PUNE'), `Expected PUNE, got ${puneCodes}`)

    assert.equal(extractStationCode('Delhi'), '')
    assert.equal(extractStationCode('Mumbai'), '')
    assert.equal(extractStationCode('India (KYJ)'), 'KYJ')
  })

  it('T2/d: renamed station aliases canonicalize to active IRCTC code first', () => {
    assert.equal(stationCode('MGS'), 'DDU', 'MGS should canonicalize to DDU for modern provider calls')
    assert.equal(stationCode('ALD'), 'PRYJ', 'ALD should canonicalize to PRYJ for modern provider calls')
    assert.equal(stationCode('HBJ'), 'RKMP', 'HBJ should canonicalize to RKMP for modern provider calls')
    assert.ok(stationCodes('MGS').includes('MGS') && stationCodes('MGS').includes('DDU'))
  })

  it('W1.1: passenger stations in processed & shared station masters have real city names (no KYJ=India bug)', () => {
    const processed = JSON.parse(fs.readFileSync(path.resolve('data/processed/stations.json'), 'utf8'))
    const kyjProcessed = processed.find((s) => s.code === 'KYJ')
    assert.ok(kyjProcessed, 'KYJ must exist in data/processed/stations.json')
    assert.equal(kyjProcessed.city, 'Kayankulam', `Expected KYJ city Kayankulam, got ${kyjProcessed.city}`)

    const indiaPassenger = processed.filter(
      (s) => s.passengerStation !== false && s.active !== false && String(s.city || '').trim().toLowerCase() === 'india'
    )
    assert.equal(indiaPassenger.length, 0, `Found ${indiaPassenger.length} passenger stations with city="India" in data/processed/stations.json`)
  })

  it('W1.3: GTFS rail search must NOT inject bus stops or unrelated 12km stations into fromCodes/toCodes', () => {
    const res = findDirectGtfsTrips({ from: 'KYJ', to: 'RJY', date: '2027-01-08', mode: 'rail', limit: 20 })
    assert.equal(res.ok, true)
    assert.deepEqual(res.fromCodes, ['KYJ'], `Expected exact ['KYJ'], got ${res.fromCodes}`)
    assert.deepEqual(res.toCodes, ['RJY'], `Expected exact ['RJY'], got ${res.toCodes}`)
    const busPollution = [...(res.fromCodes || []), ...(res.toCodes || [])].filter((c) => /:/.test(c))
    assert.equal(busPollution.length, 0, `Bus IDs leaked into rail GTFS search: ${busPollution.slice(0, 5)}`)
  })

  it('W1.4: RouteMap resolves any valid Indian station pair (e.g. KYJ -> RJY) instead of defaulting to Delhi -> Mumbai', () => {
    const resolved = resolveMapEndpoints({ from: 'India (KYJ)', to: 'Rajahmundry (RJY)', transportMode: 'Train' })
    assert.equal(resolved.isFallbackDefault, false, 'Should not fall back to Delhi->Mumbai when KYJ/RJY coords exist')
    assert.ok(resolved.labels[0].includes('Kayankulam') || resolved.labels[0].includes('KYJ'), `Unexpected from label: ${resolved.labels[0]}`)
    assert.ok(resolved.labels[1].includes('Rajahmundry') || resolved.labels[1].includes('RJY'), `Unexpected to label: ${resolved.labels[1]}`)
    assert.ok(resolved.points[0][0] > 8 && resolved.points[0][0] < 11, 'KYJ latitude should be ~9.18')
    assert.ok(resolved.points[1][0] > 16 && resolved.points[1][0] < 18, 'RJY latitude should be ~16.98')

    // Regression: Multimodal combo (Home -> Planner default) must not crash on missing combo.legs
    const mm = resolveMapEndpoints({ from: 'Delhi', to: 'Mumbai', transportMode: 'Multimodal', routeCombo: 'Train + Bus' })
    assert.equal(mm.isFallbackDefault, false)
    assert.equal(mm.points.length, 3)
    assert.ok(mm.labels[1].includes('Transfer'))
  })
})
