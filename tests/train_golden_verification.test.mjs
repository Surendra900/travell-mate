/**
 * T8: Golden Train Verification Suite + Fault Injection + Schema Invariants
 * Executes all >=20 cases from tests/golden/train-cases.json + failure injection (401/403/429/timeout/malformed/500/empty-valid)
 * using zero paid live quota.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import searchHandler from '../api/trains/search.js'
import { resetCacheForTests } from '../api/_cache.js'
import { resetFailoverStateForTests } from '../server/adapters/failoverManager.js'

const GOLDEN = JSON.parse(fs.readFileSync(path.resolve('tests/golden/train-cases.json'), 'utf8')).cases

let reqCounter = 1
function makeReq(query) {
  reqCounter += 1
  return {
    method: 'GET',
    query,
    headers: { 'x-forwarded-for': `10.10.${Math.floor(reqCounter / 250)}.${reqCounter % 250}` }
  }
}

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

describe('T8: Golden Train Verification & Fault Injection', () => {
  it('Golden cases manifest has >= 20 stratified test cases covering screenshot, junctions, halts, multi-city, renamed & errors', () => {
    assert.ok(GOLDEN.length >= 20, `Expected >=20 golden cases, found ${GOLDEN.length}`)
  })

  it('Executes all 21 golden cases cleanly against /api/trains/search with RailCore fixture replay', async () => {
    const prevKey = process.env.RAILCORE_API_KEY
    process.env.RAILCORE_API_KEY = prevKey || 'test-golden-railcore-key'
    const origFetch = globalThis.fetch
    // Deterministic RailCore mock supplying realistic screenshot response on KYJ->RJY and valid [] elsewhere (relying on GTFS)
    globalThis.fetch = async (url) => {
      const s = String(url)
      if (s.includes('upstash')) return new Response(JSON.stringify([{ result: null }]), { status: 200 })
      if (s.includes('railcore') && s.includes('from=KYJ') && s.includes('to=RJY') && s.includes('date=2027-01-08')) {
        return new Response(JSON.stringify({
          success: true,
          data: {
            trains: [{
              train_number: '18568',
              from_station_code: 'KYJ',
              from_station_name: 'Kayamkulam Junction',
              to_station_code: 'RJY',
              to_station_name: 'Rajahmundry',
              train_name: 'QLN VSKP EXP',
              extended_train_name: 'Visakhapatnam Weekly Express',
              departure_time: '20:20',
              arrival_time: '19:28',
              duration_minutes: 1388,
              distance_km: 1345,
              train_type: 'MAIL_EXPRESS',
              classes: ['SL', '3E', '3A', '2A'],
              running_days: ['FRI'],
              availability_summary: [
                { class_code: 'SL', status: 'WAITLIST', text: 'GNWL110/WL88', fare: 620, last_updated_at: '2026-12-08T12:42:38.001+05:30' },
                { class_code: '3E', status: 'REGRET', text: 'REGRET', fare: 1500, last_updated_at: '2026-12-08T12:42:58.001+05:30' },
                { class_code: '3A', status: 'WAITLIST', text: 'GNWL86/WL70', fare: 1605, last_updated_at: '2026-11-30T08:10:23.001+05:30' },
                { class_code: '2A', status: 'WAITLIST', text: 'GNWL26/WL23', fare: 2290, last_updated_at: '2026-12-07T18:07:08.001+05:30' }
              ]
            }]
          }
        }), { status: 200 })
      }
      if (s.includes('railcore')) {
        return new Response(JSON.stringify({ success: true, data: { trains: [] } }), { status: 200 })
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 })
    }

    try {
      for (const tc of GOLDEN) {
        resetCacheForTests()
        resetFailoverStateForTests()
        const res = makeRes()
        await searchHandler(makeReq(tc.query), res)
        assert.equal(res.statusCode, tc.expectedHttp, `${tc.id}: expected HTTP ${tc.expectedHttp}, got ${res.statusCode} (${res.body?.message})`)

        if (tc.expectedOutcome) assert.equal(res.body?.outcome, tc.expectedOutcome, `${tc.id}: outcome mismatch`)
        if (tc.expectedErrorClass) assert.equal(res.body?.errorClass, tc.expectedErrorClass, `${tc.id}: errorClass mismatch`)
        if (tc.expectedPrimaryFrom) assert.equal(res.body?.fromStationCode, tc.expectedPrimaryFrom, `${tc.id}: primaryFrom mismatch`)
        if (tc.expectedPrimaryTo) assert.equal(res.body?.toStationCode, tc.expectedPrimaryTo, `${tc.id}: primaryTo mismatch`)
        if (tc.expectedNormalizedClass) assert.equal(res.body?.selectedClass, tc.expectedNormalizedClass, `${tc.id}: class mismatch`)
        if (tc.expectedQuota) assert.equal(res.body?.quota, tc.expectedQuota, `${tc.id}: quota mismatch`)
        if (tc.expectedArpExceeded) assert.equal(res.body?.arpWindowExceeded, true, `${tc.id}: expected arpWindowExceeded=true`)
        if (tc.expectedCount !== undefined) assert.equal(res.body?.count, tc.expectedCount, `${tc.id}: count mismatch`)
        if (tc.minTrains) assert.ok((res.body?.count || 0) >= tc.minTrains, `${tc.id}: expected >= ${tc.minTrains} trains, got ${res.body?.count}`)

        if (tc.mustContainTrain) {
          const hit = (res.body?.routes || []).find((r) => String(r.trainNumber) === tc.mustContainTrain)
          assert.ok(hit, `${tc.id}: missing expected train ${tc.mustContainTrain}`)
          if (tc.expectedFirstStopOrigin) assert.equal(hit.trainOrigin?.code, tc.expectedFirstStopOrigin, `${tc.id}: origin mismatch`)
          if (tc.expectedLastStopDest) assert.equal(hit.trainDestination?.code, tc.expectedLastStopDest, `${tc.id}: dest mismatch`)
          if (tc.expectedArrRelativeOffset !== undefined) assert.equal(hit.arrRelativeDayOffset, tc.expectedArrRelativeOffset)
          if (tc.expectedBoardingDisplay) assert.equal(hit.departureDisplay, tc.expectedBoardingDisplay)
        }

        // Invariant: EVERY returned train MUST have number, name, source, boarding station & date, no guessed direct slab fares
        for (const r of (res.body?.routes || [])) {
          assert.ok(r.trainNumber && r.trainName, `${tc.id}: train missing number or name`)
          assert.ok(r.fromStationCode && r.toStationCode, `${tc.id}: missing boarding/alighting code`)
          assert.ok(r.depDate && r.arrDate, `${tc.id}: missing depDate/arrDate`)
          assert.ok(r.provenance?.provider, `${tc.id}: missing provenance`)
          if (r.fare !== null) {
            assert.equal(r.fareSource, 'LIVE_API', `${tc.id}: non-null fare must be LIVE_API, got ${r.fareSource}`)
          } else {
            assert.equal(r.fareSource, 'UNAVAILABLE', `${tc.id}: null fare must say UNAVAILABLE`)
          }
        }
      }
    } finally {
      globalThis.fetch = origFetch
      if (prevKey === undefined) delete process.env.RAILCORE_API_KEY
      else process.env.RAILCORE_API_KEY = prevKey
      resetCacheForTests()
      resetFailoverStateForTests()
    }
  })

  it('Fault Injection: 401, 403, 429, timeout abort, malformed JSON, empty-by-error & 500 NEVER return empty-valid 200', async () => {
    const faults = [
      { name: '401_UNAUTHORIZED', resp: () => new Response(JSON.stringify({ message: 'Bad key' }), { status: 401 }), expectedClass: 'INVALID_KEY' },
      { name: '403_WRONG_PLAN', resp: () => new Response(JSON.stringify({ message: 'Forbidden plan' }), { status: 403 }), expectedClass: 'WRONG_PLAN' },
      { name: '429_RATE_LIMIT', resp: () => new Response(JSON.stringify({ message: 'Rate limit exceeded' }), { status: 429 }), expectedClass: 'RATE_LIMIT' },
      { name: 'TIMEOUT_ABORT', resp: () => { throw new DOMException('Aborted', 'AbortError') }, expectedClass: 'TIMEOUT' },
      { name: 'MALFORMED_JSON', resp: () => new Response('<html>502 Bad Gateway</html>', { status: 200 }), expectedClass: 'MALFORMED_RESPONSE' },
      { name: 'EMPTY_BY_ERROR_STATUS_FALSE', resp: () => new Response(JSON.stringify({ status: false, message: 'Quota empty', data: [] }), { status: 200 }), expectedClass: 'UPSTREAM_5XX' },
      { name: 'UPSTREAM_500', resp: () => new Response(JSON.stringify({ error: 'Crash' }), { status: 500 }), expectedClass: 'UPSTREAM_5XX' }
    ]

    const prevKey = process.env.RAILCORE_API_KEY
    process.env.RAILCORE_API_KEY = prevKey || 'test-golden-railcore-key'
    const origFetch = globalThis.fetch
    try {
      for (const f of faults) {
        resetCacheForTests()
        resetFailoverStateForTests()
        globalThis.fetch = async (url) => {
          if (String(url).includes('upstash')) return new Response(JSON.stringify([{ result: null }]), { status: 200 })
          return f.resp()
        }
        const res = makeRes()
        // RJT -> GHY has 0 GTFS direct trains, so upstream error MUST produce 502 PROVIDER_ERROR (never 200 empty!)
        await searchHandler(makeReq({ from: 'RJT', to: 'GHY', date: '2026-12-28', class: '3A', quota: 'GN' }), res)
        assert.equal(res.statusCode, 502, `${f.name}: expected HTTP 502, got ${res.statusCode}`)
        assert.equal(res.body?.ok, false, `${f.name}: ok must be false`)
        assert.equal(res.body?.outcome, 'PROVIDER_ERROR', `${f.name}: must return PROVIDER_ERROR`)
        assert.ok(res.body?.requestId, `${f.name}: must include requestId`)
      }

      // Now verify valid-empty 200 works strictly when providers return valid HTTP 200 empty arrays
      resetCacheForTests()
      resetFailoverStateForTests()
      globalThis.fetch = async (url) => {
        const s = String(url)
        if (s.includes('upstash')) return new Response(JSON.stringify([{ result: null }]), { status: 200 })
        if (s.includes('railcore')) return new Response(JSON.stringify({ success: true, data: { trains: [] } }), { status: 200 })
        if (s.includes('railradar')) return new Response(JSON.stringify({ success: true, data: { trains: [] } }), { status: 200 })
        return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 })
      }
      const validEmpty = makeRes()
      await searchHandler(makeReq({ from: 'RJT', to: 'GHY', date: '2026-12-28', class: '3A', quota: 'GN' }), validEmpty)
      assert.equal(validEmpty.statusCode, 200)
      assert.equal(validEmpty.body?.ok, true)
      assert.equal(validEmpty.body?.outcome, 'EMPTY_VALID')
      assert.equal(validEmpty.body?.mode, 'empty-valid')
    } finally {
      globalThis.fetch = origFetch
      if (prevKey === undefined) delete process.env.RAILCORE_API_KEY
      else process.env.RAILCORE_API_KEY = prevKey
      resetCacheForTests()
      resetFailoverStateForTests()
    }
  })
})
