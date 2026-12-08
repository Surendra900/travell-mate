import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  normalizeTrainClassCode,
  getAvailableTrainClasses,
  validateIndianRailFareBand
} from '../server/services/trainClassCatalog.js'
import { findDirectGtfsTrips } from '../server/services/gtfsService.js'
import { searchTrainsViaAdapter, parseDurationMinutes } from '../server/adapters/railAdapter.js'
import searchHandler from '../api/trains/search.js'

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v },
    status(c) { this.statusCode = c; return this },
    json(b) { this.body = b; return this }
  }
}

describe('Wave 2: Class Fares, Boarding-Relative Dates, Schema Completeness & Error Separation', () => {
  it('T4/T5: classCode/class_code preserves per-class live fare & availability without overwriting 3A with last item', () => {
    const summary = [
      { classCode: 'SL', status: 'WAITLIST', text: 'GNWL110/WL88', fare: 620, lastUpdatedAt: '2026-12-08T12:42:38.001+05:30' },
      { class_code: '3E', status: 'REGRET', text: 'REGRET', fare: 1500, last_updated_at: '2026-12-08T12:42:58.001+05:30' },
      { classCode: '3A', status: 'WAITLIST', text: 'GNWL86/WL70', fare: 1605, lastUpdatedAt: '2026-11-30T08:10:23.001+05:30' },
      { classCode: '2A', status: 'WAITLIST', text: 'GNWL26/WL23', fare: 2290, lastUpdatedAt: '2026-12-07T18:07:08.001+05:30' }
    ]
    const classes = getAvailableTrainClasses({
      trainNumber: '18568',
      trainName: 'QLN VSKP EXP',
      trainType: 'MAIL_EXPRESS',
      distKm: 1345,
      liveClasses: ['SL', '3E', '3A', '2A'],
      availabilitySummary: summary,
      includeEstimatedFares: false
    })

    const sl = classes.find((c) => c.code === 'SL')
    const ac3e = classes.find((c) => c.code === '3E')
    const ac3a = classes.find((c) => c.code === '3A')
    const ac2a = classes.find((c) => c.code === '2A')

    assert.equal(sl?.fare, 620)
    assert.equal(sl?.availabilityText, 'GNWL110/WL88')
    assert.equal(ac3e?.fare, 1500)
    assert.equal(ac3e?.availabilityText, 'REGRET')
    assert.equal(ac3a?.fare, 1605, `3A fare corrupted to ${ac3a?.fare}`)
    assert.equal(ac3a?.availabilityText, 'GNWL86/WL70')
    assert.equal(ac2a?.fare, 2290)
    assert.equal(ac2a?.availabilityText, 'GNWL26/WL23')

    assert.equal(normalizeTrainClassCode('General / Unreserved'), 'GN')
    assert.equal(normalizeTrainClassCode('Unreserved'), 'GN')
  })

  it('T4/Rule 4: includeEstimatedFares=false leaves missing fares null instead of slab guesses, and validates IR fare bands', () => {
    const classes = getAvailableTrainClasses({
      trainNumber: '20693',
      trainName: 'JU SBC SUPERFAST',
      trainType: 'SF',
      distKm: null,
      availabilitySummary: [],
      includeEstimatedFares: false
    })
    assert.ok(classes.every((c) => c.fare === null && c.fareSource === 'UNAVAILABLE' && /Not available/i.test(c.fareBasis)))

    const okBand = validateIndianRailFareBand('3A', 1345, 1605)
    assert.equal(okBand.inRange, true)
    const badBand = validateIndianRailFareBand('3A', 1345, 25000)
    assert.equal(badBand.inRange, false)
  })

  it('T1/T3: GTFS emits boarding-relative dates (+0d dep, +1d arr), exact calendar running days, train origin/dest, and stopsBetween', () => {
    const kyj = findDirectGtfsTrips({ from: 'KYJ', to: 'RJY', date: '2027-01-08', mode: 'rail', limit: 20 })
    const t18568 = kyj.results.find((r) => r.trainNumber === '18568')
    assert.ok(t18568, '18568 must appear on Fri 2027-01-08')
    assert.equal(t18568.trainOrigin?.code, 'QLN')
    assert.equal(t18568.trainDestination?.code, 'VSKP')
    assert.equal(t18568.depDate, '2027-01-08')
    assert.equal(t18568.arrDate, '2027-01-09')
    assert.equal(t18568.departureDisplay, '20:20')
    assert.equal(t18568.arrivalDisplay, '19:28 (+1d)')
    assert.equal(t18568.runsOn, 'Fri')
    assert.ok(Array.isArray(t18568.stopsBetween) && t18568.stopsBetween.length >= 2)

    // Passing train 12629 (origin day +2d at BPL 00:10 -> NZM 11:40) must NOT show "(+2d)" to the BPL boarding user
    const bpl = findDirectGtfsTrips({ from: 'BPL', to: 'NDLS', date: '2026-12-10', mode: 'rail', limit: 30 })
    const t12629 = bpl.results.find((r) => r.trainNumber === '12629')
    if (t12629) {
      assert.equal(t12629.depDate, '2026-12-10')
      assert.equal(t12629.arrDate, '2026-12-10')
      assert.equal(t12629.departureDisplay, '00:10', `Boarding display leaked origin offset: ${t12629.departureDisplay}`)
      assert.equal(t12629.arrivalDisplay, '11:40', `Arrival display leaked origin offset: ${t12629.arrivalDisplay}`)
    }
  })

  it('T3/c/f: parseDurationMinutes handles multi-day day offsets without 24h truncation, and RailRadar filters by running day', async () => {
    assert.equal(parseDurationMinutes('10:00', '16:20', null, 1), 1820)

    const origFetch = globalThis.fetch
    globalThis.fetch = async (url) => {
      const s = String(url)
      if (s.includes('railcore') || s.includes('p.rapidapi.com')) {
        return new Response(JSON.stringify({ message: 'Auth skip' }), { status: 401 })
      }
      if (s.includes('railradar')) {
        return new Response(JSON.stringify({
          success: true,
          data: {
            trains: [
              { train: { number: '12625', name: 'KERALA EXP', runDays: ['MON', 'TUE'] }, from: { code: 'KTYM', departure: '15:00' }, to: { code: 'MAS', arrival: '05:00' } },
              { train: { number: '18568', name: 'WEEKLY FRI ONLY', runDays: ['FRI'] }, from: { code: 'KTYM', departure: '20:20' }, to: { code: 'MAS', arrival: '19:28' } }
            ]
          }
        }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }
    try {
      // 2026-12-14 is Monday; 18568 (FRI only) must be filtered out
      const res = await searchTrainsViaAdapter({ from: 'KTYM', to: 'MAS', date: '2026-12-14' })
      if (res.ok) {
        const nos = res.routes.map((r) => r.trainNumber)
        assert.ok(nos.includes('12625'), 'Monday train 12625 should be included')
        assert.ok(!nos.includes('18568'), 'Friday-only train 18568 should NOT be returned on Monday')
      }
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('T3/T6/a/h: rejects past dates (400), separates irctc-pnr-status {status:false} as error, and includes quota in cache key', async () => {
    const resPast = makeRes()
    let upstreamCalled = false
    const origFetch = globalThis.fetch
    globalThis.fetch = async (url) => {
      if (!String(url).includes('upstash')) upstreamCalled = true
      return new Response('{}', { status: 500 })
    }
    try {
      await searchHandler({ method: 'GET', query: { from: 'NDLS', to: 'CNB', date: '2025-01-10', class: '3A', quota: 'GN' } }, resPast)
      assert.equal(resPast.statusCode, 400)
      assert.equal(resPast.body?.errorClass, 'PAST_DATE')
      assert.equal(upstreamCalled, false, 'Past date must never waste live upstream API calls')

      // Check irctc-pnr-status { status: false, data: [] } fails cleanly instead of fake 0-trains
      globalThis.fetch = async (url) => {
        const s = String(url)
        if (s.includes('upstash')) return new Response(JSON.stringify([{ result: null }]), { status: 200 })
        if (s.includes('p.rapidapi.com')) return new Response(JSON.stringify({ status: false, message: 'Rate limited', data: [] }), { status: 200 })
        return new Response(JSON.stringify({ error: 'down' }), { status: 500 })
      }
      const errRes = makeRes()
      await searchHandler({ method: 'GET', query: { from: 'RJT', to: 'GHY', date: '2026-12-22', class: '3A', quota: 'TQ' } }, errRes)
      assert.notEqual(errRes.body?.outcome, 'EMPTY_VALID')
      assert.equal(errRes.statusCode, 502)
      assert.equal(errRes.body?.outcome, 'PROVIDER_ERROR')
    } finally {
      globalThis.fetch = origFetch
    }
  })
})
