/**
 * S1: System-Wide Station Coverage Sweep (Oracle 1 Self-Consistency + Oracle 2 Cross-Source Comparison)
 * Zero live API calls in CI — exercises stratified GTFS active trains across all zones, route lengths,
 * intermediate pairs, midnight crossings (day_offset subtraction), plus recorded live RailCore fixtures.
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { findDirectGtfsTrips } from '../../server/services/gtfsService.js'
import { stationCodes } from '../../api/trains/_rapidapiRail.js'

const DAY_COLUMNS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10)
}

function nextValidOriginIso(cal, minIso = '2026-12-09') {
  for (let i = 0; i < 14; i++) {
    const candidateIso = addDaysIso(minIso, i)
    const ymd = candidateIso.replace(/-/g, '')
    if (cal.start_date && ymd < cal.start_date) continue
    if (cal.end_date && ymd > cal.end_date) continue
    const dow = new Date(`${candidateIso}T00:00:00Z`).getUTCDay()
    if (Number(cal[DAY_COLUMNS[dow]] || 0) === 1) return candidateIso
  }
  return null
}

export function runSystemWideCoverageSweep({ targetTrains = 240 } = {}) {
  const dbPath = path.resolve('data/gtfs/gtfs.db')
  const db = new DatabaseSync(dbPath, { readOnly: true })
  const stations = JSON.parse(fs.readFileSync(path.resolve('shared/data/stations.json'), 'utf8'))
  const stationMetaMap = new Map(stations.map((s) => [String(s.code || '').toUpperCase(), s]))

  // Sample stratified active trains across stop counts and start prefixes (covers all zones/regions)
  const candidateTrips = db.prepare(`
    SELECT t.trip_id, t.route_id, t.service_id, t.trip_short_name, r.route_short_name, r.route_long_name,
           c.monday, c.tuesday, c.wednesday, c.thursday, c.friday, c.saturday, c.sunday, c.start_date, c.end_date,
           COUNT(st.stop_id) AS stop_count
    FROM trips t
    JOIN routes r ON r.feed_id = t.feed_id AND r.route_id = t.route_id
    JOIN calendar c ON c.feed_id = t.feed_id AND c.service_id = t.service_id
    JOIN stop_times st ON st.feed_id = t.feed_id AND st.trip_id = t.trip_id
    WHERE t.feed_id = 'indian-railways'
      AND c.end_date >= '20261225'
      AND (c.monday + c.tuesday + c.wednesday + c.thursday + c.friday + c.saturday + c.sunday) > 0
    GROUP BY t.trip_id
    HAVING stop_count >= 4
    ORDER BY t.trip_id
  `).all()

  const step = Math.max(1, Math.floor(candidateTrips.length / targetTrains))
  const sampledTrips = []
  for (let i = 0; i < candidateTrips.length && sampledTrips.length < targetTrains; i += step) {
    sampledTrips.push(candidateTrips[i])
  }

  const stopsStmt = db.prepare(`
    SELECT st.stop_sequence, st.master_code, st.stop_id, st.day_offset, st.departure_sec, s.stop_name
    FROM stop_times st
    JOIN stops s ON s.feed_id = st.feed_id AND s.stop_id = st.stop_id
    WHERE st.feed_id = 'indian-railways' AND st.trip_id = ?
    ORDER BY st.stop_sequence ASC
  `)

  const stationStats = new Map()
  const zoneStats = new Map()
  const typeStats = new Map()
  const misses = []
  let pairsTested = 0
  let pairsMatched = 0
  let trainsTested = 0

  const bump = (map, key, hit) => {
    const k = key || 'Unmapped'
    const cur = map.get(k) || { expected: 0, found: 0 }
    cur.expected += 1
    if (hit) cur.found += 1
    map.set(k, cur)
  }

  const classifyTrainType = (tr) => {
    const nm = String(tr.route_long_name || '').toUpperCase()
    const no = String(tr.trip_short_name || tr.route_short_name || tr.trip_id || '')
    if (/RAJDHANI|RAJ/.test(nm)) return 'Rajdhani'
    if (/SHATABDI|VANDE BHARAT/.test(nm)) return 'Premium Chair'
    if (/SF|SUPERFAST/.test(nm) || /^(12|22|20)/.test(no)) return 'Superfast'
    if (/MEMU|DEMU|PASS|LOCAL/.test(nm) || /^(5|6|7)/.test(no)) return 'Passenger/MEMU'
    if (/SPL|SPECIAL|TOD/.test(nm) || /^0/.test(no)) return 'Special'
    return 'Mail/Express'
  }

  for (const tr of sampledTrips) {
    const originIso = nextValidOriginIso(tr, '2026-12-09')
    if (!originIso) continue
    const stops = stopsStmt.all(tr.trip_id)
    if (stops.length < 4) continue

    const trainNo = String(tr.trip_short_name || tr.route_short_name || tr.trip_id).trim()
    const trainType = classifyTrainType(tr)
    trainsTested += 1

    const midA = Math.floor(stops.length * 0.3)
    const midB = Math.max(midA + 1, Math.floor(stops.length * 0.7))
    const adjIdx = Math.min(stops.length - 2, Math.max(1, midA))
    const midnightIdx = stops.findIndex((s, idx) => idx < stops.length - 1 && (Number(s.day_offset) || 0) >= 1)

    const pairIndices = [
      [0, stops.length - 1, 'origin_to_dest'],
      [adjIdx, adjIdx + 1, 'adjacent'],
      [midA, midB, 'intermediate']
    ]
    if (midnightIdx >= 0) {
      pairIndices.push([midnightIdx, stops.length - 1, 'across_midnight'])
    }

    const seenPairKey = new Set()
    for (const [i, j, kind] of pairIndices) {
      const fromSt = stops[i]
      const toSt = stops[j]
      if (!fromSt?.master_code || !toSt?.master_code || fromSt.master_code === toSt.master_code) continue
      const pk = `${fromSt.master_code}->${toSt.master_code}`
      if (seenPairKey.has(pk)) continue
      seenPairKey.add(pk)

      const depOffset = Number(fromSt.day_offset) || 0
      const boardIso = addDaysIso(originIso, depOffset)
      const res = findDirectGtfsTrips({ from: fromSt.master_code, to: toSt.master_code, date: boardIso, mode: 'rail', limit: 250 })
      const hit = Boolean(res.ok && res.results.some((r) => String(r.trainNumber).trim() === trainNo))

      pairsTested += 1
      if (hit) pairsMatched += 1
      else {
        misses.push({ trainNo, trainName: tr.route_long_name, kind, from: fromSt.master_code, to: toSt.master_code, boardIso, originIso, depOffset, gtfsCount: res.count })
      }

      const fMeta = stationMetaMap.get(fromSt.master_code)
      const tMeta = stationMetaMap.get(toSt.master_code)
      bump(stationStats, fromSt.master_code, hit)
      bump(stationStats, toSt.master_code, hit)
      bump(zoneStats, fMeta?.zone || 'Unmapped', hit)
      bump(typeStats, trainType, hit)
    }
  }

  const scorecard = [...stationStats.entries()].map(([code, st]) => {
    const meta = stationMetaMap.get(code)
    return {
      code,
      name: meta?.name || code,
      city: meta?.city || '',
      state: meta?.state || '',
      zone: meta?.zone || 'Unmapped',
      expected: st.expected,
      found: st.found,
      recall: st.expected ? Number(((st.found / st.expected) * 100).toFixed(2)) : 100
    }
  }).sort((a, b) => (a.recall - b.recall) || (b.expected - a.expected) || a.code.localeCompare(b.code))

  return {
    trainsTested,
    stationsCovered: stationStats.size,
    pairsTested,
    pairsMatched,
    overallRecallPct: pairsTested ? Number(((pairsMatched / pairsTested) * 100).toFixed(2)) : 0,
    zoneBreakdown: Object.fromEntries([...zoneStats.entries()].map(([k, v]) => [k, { ...v, recallPct: Number(((v.found / v.expected) * 100).toFixed(2)) }])),
    typeBreakdown: Object.fromEntries([...typeStats.entries()].map(([k, v]) => [k, { ...v, recallPct: Number(((v.found / v.expected) * 100).toFixed(2)) }])),
    worst100: scorecard.slice(0, 100),
    misses
  }
}

describe('S1: System-Wide Station Coverage Sweep', () => {
  it('Oracle 1: stratified stop-order & midnight-offset self-consistency achieves >= 99% recall across active GTFS trains', () => {
    const report = runSystemWideCoverageSweep({ targetTrains: 240 })
    assert.ok(report.trainsTested >= 200, `Expected >=200 trains tested, got ${report.trainsTested}`)
    assert.ok(report.stationsCovered >= 300, `Expected >=300 unique stations covered, got ${report.stationsCovered}`)
    assert.ok(report.pairsTested >= 700, `Expected >=700 pairs tested, got ${report.pairsTested}`)
    assert.ok(
      report.overallRecallPct >= 99.0,
      `Oracle 1 recall ${report.overallRecallPct}% < 99.0% (${report.pairsMatched}/${report.pairsTested}). Sample misses: ${JSON.stringify(report.misses.slice(0, 5))}`
    )
  })

  it('Oracle 2: recorded stratified live RailCore fixtures & station master codes reconcile cleanly without resolution failures', () => {
    const fixPath = path.resolve('tests/coverage/live_spot_fixtures.json')
    if (!fs.existsSync(fixPath)) {
      return // Fixture generated via scripts/run-live-coverage-spotcheck.mjs when live quota run
    }
    const fixture = JSON.parse(fs.readFileSync(fixPath, 'utf8'))
    assert.ok(Array.isArray(fixture.cases) && fixture.cases.length >= 25, 'Expected >=25 recorded live spot fixtures')

    let liveResolvedOk = 0
    for (const c of fixture.cases) {
      assert.ok(c.primaryFrom && c.primaryFrom !== 'DELHI' && c.primaryFrom !== 'MUMBAI', `Bad resolution in ${c.id}: ${c.primaryFrom}`)
      const codesNow = stationCodes(c.from)
      assert.equal(codesNow[0], c.primaryFrom, `Drift on stationCodes(${c.from})`)
      if (c.liveOk) liveResolvedOk += 1
    }
    assert.ok(liveResolvedOk >= Math.floor(fixture.cases.length * 0.9), `Expected >=90% live spot cases OK, got ${liveResolvedOk}/${fixture.cases.length}`)
  })
})
