import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HALT_STATUS,
  UNVERIFIED_HALT_LABEL,
  MAX_HALT_CACHE_TTL_MS,
  buildHaltCacheKey,
  clearCommercialHaltCacheForTests,
  getCachedHaltStatus,
  setCachedHaltStatus,
  createRailRadarCommercialHaltAdapter,
  verifyCandidateItinerariesCommercialHalts
} from '../server/services/commercialHaltVerifier.js'
import { evaluateServerItineraryFirewall, runFinalErrorFirewall } from '../server/services/errorFirewall.js'

const MOCK_RAILRADAR_SCHEDULES = {
  '12269': new Map([['MAS', true], ['BZA', true], ['BPQ', true], ['NGP', true], ['ET', false], ['RKMP', true], ['VGLJ', true], ['GWL', true], ['NZM', true]]),
  '12270': new Map([['NZM', true], ['GWL', true], ['VGLJ', true], ['RKMP', true], ['ET', false], ['NGP', true], ['BPQ', true], ['BZA', true], ['MAS', true]]),
  '12431': new Map([['TVC', true], ['QLN', true], ['ERS', true], ['CLT', true], ['MAJN', true], ['MAO', true], ['PNVL', true], ['BRC', true], ['KOTA', true], ['NZM', true]]),
  '12625': new Map([['TVC', true], ['KYJ', true], ['CNGR', true], ['ERN', true], ['TCR', true], ['CBE', true], ['BZA', true], ['NGP', true], ['ET', true], ['NDLS', true]]),
  '18568': new Map([['QLN', true], ['KYJ', true], ['ERN', true], ['TCR', true], ['CBE', true], ['KPD', true], ['BZA', true], ['RJY', true], ['DVD', true], ['VSKP', true]]),
  '12515': new Map([['CBE', true], ['ERN', true], ['KPD', true], ['BZA', true], ['RJY', true], ['VSKP', true], ['HWH', true], ['SCL', true]]),
  '06010': new Map([['QLN', true], ['ERN', true], ['CBE', true], ['KPD', true], ['MAS', true]]),
  '12951': new Map([['MMCT', true], ['ST', true], ['BRC', true], ['RTM', true], ['KOTA', true], ['NDLS', true]]),
  '12301': new Map([['HWH', true], ['DDU', true], ['PRYJ', true], ['CNB', true], ['NDLS', true]]),
  '22436': new Map([['NDLS', true], ['CNB', true], ['PRYJ', true], ['BSB', true]]),
  '20502': new Map([['AGTL', true], ['GHY', true], ['NJP', true], ['PNBE', true], ['CNB', true], ['ANVT', true]]),
  '16525': new Map([['CAPE', true], ['TVC', true], ['KYJ', true], ['ERN', true], ['CBE', true], ['SBC', true]]),
  '16316': new Map([['TVCN', true], ['KYJ', true], ['ERS', true], ['CBE', true], ['SBC', true], ['MYS', true]]),
  '12864': new Map([['SMVB', true], ['BZA', true], ['VSKP', true], ['BBS', true], ['HWH', true]]),
  '12842': new Map([['HWH', true], ['BBS', true], ['VSKP', true], ['RJY', true], ['BZA', true], ['MAS', true]]),
  '12704': new Map([['SC', true], ['BZA', true], ['RJY', true], ['VSKP', true], ['BBS', true], ['HWH', true]]),
  '12432': new Map([['NZM', true], ['KOTA', true], ['BRC', true], ['PNVL', true], ['TVC', true]]),
  '16317': new Map([['CAPE', true], ['KYJ', true], ['ERS', true], ['CBE', true], ['MAS', true], ['BZA', true], ['NGP', true], ['ET', true], ['JAT', true]]),
  '16650': new Map([['NCJ', true], ['TVC', true], ['KYJ', true], ['ERN', true], ['CLT', true], ['MAQ', true]]),
  '16128': new Map([['GUV', true], ['ERN', true], ['KYJ', true], ['TVC', true], ['NCJ', true], ['MS', true]])
}

function makeMockAdapter(counter = { calls: 0 }) {
  return {
    name: 'RailRadarMock',
    async fetchTrainCommercialStops(trainNo) {
      counter.calls += 1
      const map = MOCK_RAILRADAR_SCHEDULES[String(trainNo)]
      if (!map) return { ok: false, errorClass: 'HTTP_404', status: 404, message: 'Train not found' }
      return { ok: true, source: 'RailRadar', stopMap: map }
    }
  }
}

function makeCombo(id, legs, { fare = 1200, duration = 600 } = {}) {
  return {
    id,
    combinationPair: legs.map((l) => l.mode.toLowerCase()).join('+'),
    totalFare: fare,
    totalDurationMin: duration,
    legs
  }
}

function makeTrainLeg(trainNumber, fromCode, toCode, fare = 600, { depart = '08:00', arrive = '14:00' } = {}) {
  return {
    mode: 'Train',
    trainNumber,
    vehicleNumber: trainNumber,
    service: `EXP (${trainNumber})`,
    from: fromCode,
    to: toCode,
    fromCode,
    toCode,
    depart,
    arrive,
    departureDate: '2026-12-31',
    arrivalDate: '2026-12-31',
    durationMin: 360,
    fare,
    fareProvider: 'IRCTC',
    provenance: 'API'
  }
}

test('BUG-008: Train 12269 at Itarsi (ET) is VERIFIED_NO_PASSENGER_STOP and HARD DROPPED by Error Firewall', async () => {
  clearCommercialHaltCacheForTests()
  const itarsiCombo = makeCombo('IT-12269', [
    makeTrainLeg('12269', 'MAS', 'ET', 950, { depart: '08:00', arrive: '14:00' }),
    makeTrainLeg('16317', 'ET', 'JAT', 1100, { depart: '16:00', arrive: '22:00' })
  ])
  const validCombo = makeCombo('OK-16317', [
    makeTrainLeg('16317', 'MAS', 'BZA', 400, { depart: '08:00', arrive: '14:00' }),
    makeTrainLeg('16317', 'BZA', 'JAT', 1200, { depart: '16:00', arrive: '22:00' })
  ])

  const { stats } = await verifyCandidateItinerariesCommercialHalts([itarsiCombo, validCombo], {
    adapter: makeMockAdapter(),
    timetableVersion: 'v-test-1'
  })

  assert.equal(itarsiCombo.hasVerifiedNoPassengerStop, true)
  assert.equal(itarsiCombo.legs[0].haltVerificationStatus, HALT_STATUS.VERIFIED_NO_PASSENGER_STOP)
  assert.equal(validCombo.hasVerifiedNoPassengerStop, false)
  assert.equal(validCombo.legs[0].haltVerificationStatus, HALT_STATUS.VERIFIED_PASSENGER_STOP)
  assert.ok(stats.verifiedNoPassengerStops >= 1)

  const fw = runFinalErrorFirewall([itarsiCombo, validCombo], {
    requestedOrigin: 'MAS',
    requestedDest: 'JAT',
    requestedMode: 'All',
    includeEstimatedFares: false
  })
  assert.equal(fw.dropped.length, 1)
  assert.equal(fw.dropped[0].id, 'IT-12269')
  assert.ok(fw.dropped[0].findings.some((f) => f.code === 'EF-HL-001'))
  assert.equal(fw.passed.length, 1)
  assert.equal(fw.passed[0].id, 'OK-16317')
})

test('BUG-008: 19 affected fixture cases + 20+ known cases verify commercial stops vs no-passenger-stop vs unverified', async () => {
  clearCommercialHaltCacheForTests()
  // 19 affected fixture-style legs + 22 additional known trunk cases = 41 legs across 20+ combos
  const cases = [
    // 19 fixture legs
    ['18568', 'KYJ', 'BZA', true], ['18568', 'BZA', 'RJY', true], ['18568', 'KYJ', 'ERN', true],
    ['15905', 'KYJ', 'RJY', null], ['15905', 'CBE', 'RJY', null], // 15905 -> 404 -> UNVERIFIED
    ['12515', 'KYJ', 'RJY', false], ['12515', 'ERN', 'RJY', true], ['12515', 'KPD', 'VSKP', true],
    ['06010', 'KYJ', 'KPD', false], ['06010', 'ERN', 'MAS', true],
    ['16525', 'KYJ', 'ERN', true], ['16525', 'CAPE', 'ERN', true], ['16525', 'ERN', 'CBE', true],
    ['16316', 'KYJ', 'ERS', true], ['16316', 'TVCN', 'ERS', true], ['16316', 'ERS', 'SBC', true],
    ['12625', 'KYJ', 'ERN', true], ['12625', 'KYJ', 'ERS', false], ['12625', 'NGP', 'ET', true],
    // 22 more known cases (including 12269, 12270, 12431, Rajdhani, Vande Bharat, Coromandel)
    ['12269', 'MAS', 'ET', false], ['12269', 'MAS', 'BZA', true], ['12269', 'NGP', 'NZM', true],
    ['12270', 'NZM', 'ET', false], ['12270', 'NGP', 'MAS', true],
    ['12431', 'TVC', 'ET', false], ['12431', 'PNVL', 'BRC', true],
    ['12951', 'MMCT', 'BRC', true], ['12951', 'ST', 'NDLS', true],
    ['12301', 'HWH', 'CNB', true], ['12301', 'PRYJ', 'NDLS', true],
    ['22436', 'NDLS', 'CNB', true], ['22436', 'PRYJ', 'BSB', true],
    ['20502', 'CNB', 'PNBE', true], ['12864', 'SMVB', 'BZA', true],
    ['12864', 'VSKP', 'HWH', true], ['12842', 'HWH', 'BZA', true],
    ['12842', 'BZA', 'MAS', true], ['12704', 'SC', 'RJY', true],
    ['12432', 'NZM', 'KOTA', true], ['16650', 'NCJ', 'ERN', true],
    ['16128', 'ERN', 'KYJ', true]
  ]
  assert.ok(cases.length >= 40)

  const combos = cases.map(([tn, fr, to], idx) =>
    makeCombo(`C-${idx}`, [makeTrainLeg(tn, fr, to), { mode: 'Bus', service: 'RTC', fromCode: to, toCode: to, depart: '15:00', arrive: '16:00', durationMin: 60, fare: 100, provenance: 'TIMETABLE' }])
  )
  await verifyCandidateItinerariesCommercialHalts(combos, {
    adapter: makeMockAdapter(),
    perSearchCallCap: 50,
    dailyBudget: 50,
    timetableVersion: 'v-matrix-1'
  })

  for (let i = 0; i < cases.length; i++) {
    const [, , , expected] = cases[i]
    const status = combos[i].legs[0].haltVerificationStatus
    if (expected === true) assert.equal(status, HALT_STATUS.VERIFIED_PASSENGER_STOP, `Case ${i} expected commercial stop`)
    else if (expected === false) assert.equal(status, HALT_STATUS.VERIFIED_NO_PASSENGER_STOP, `Case ${i} expected no passenger stop`)
    else assert.equal(status, HALT_STATUS.UNVERIFIED_HALT, `Case ${i} expected unverified`)
  }
})

test('BUG-008: Cache key includes trainNo+stationCode+timetableVersion, caches negative stops, and invalidates on version change', async () => {
  clearCommercialHaltCacheForTests()
  const calls = { calls: 0 }
  const adapter = makeMockAdapter(calls)

  const c1 = [makeCombo('A', [makeTrainLeg('12269', 'MAS', 'ET'), makeTrainLeg('16317', 'ET', 'JAT')])]
  await verifyCandidateItinerariesCommercialHalts(c1, { adapter, timetableVersion: 'tt-2026-12-01' })
  assert.equal(calls.calls, 2)
  assert.equal(getCachedHaltStatus('12269', 'ET', 'tt-2026-12-01')?.status, HALT_STATUS.VERIFIED_NO_PASSENGER_STOP)
  assert.equal(buildHaltCacheKey('12269', 'ET', 'tt-2026-12-01'), '12269:ET:tt-2026-12-01')

  // Second search with same timetableVersion -> 0 new adapter calls (both positive and negative cached!)
  const c2 = [makeCombo('B', [makeTrainLeg('12269', 'MAS', 'ET'), makeTrainLeg('16317', 'ET', 'JAT')])]
  await verifyCandidateItinerariesCommercialHalts(c2, { adapter, timetableVersion: 'tt-2026-12-01' })
  assert.equal(calls.calls, 2)

  // Timetable version change invalidates cache automatically
  const c3 = [makeCombo('C', [makeTrainLeg('12269', 'MAS', 'ET'), makeTrainLeg('16317', 'ET', 'JAT')])]
  await verifyCandidateItinerariesCommercialHalts(c3, { adapter, timetableVersion: 'tt-2026-12-15' })
  assert.equal(calls.calls, 4)

  // TTL is capped at 30 days max even if larger TTL is requested
  setCachedHaltStatus('12269', 'MAS', 'tt-cap', { status: HALT_STATUS.VERIFIED_PASSENGER_STOP, source: 'RailRadar', ttlMs: MAX_HALT_CACHE_TTL_MS * 3 }, 1_000_000)
  const entry = getCachedHaltStatus('12269', 'MAS', 'tt-cap', 1_000_000)
  assert.equal(entry.expiresAt, 1_000_000 + MAX_HALT_CACHE_TTL_MS)
})

test('BUG-008: Fault injection (verifier down, quota 429, malformed JSON, conflicting DataMeet hint) never silently trusts static', async () => {
  // 1. Verifier down (network throw) -> UNVERIFIED_HALT with plain label
  clearCommercialHaltCacheForTests()
  const downAdapter = createRailRadarCommercialHaltAdapter({
    fetchImpl: async () => { throw new Error('ECONNREFUSED') }
  })
  const cDown = [makeCombo('D', [makeTrainLeg('18568', 'KYJ', 'BZA'), makeTrainLeg('12842', 'BZA', 'MAS')])]
  await verifyCandidateItinerariesCommercialHalts(cDown, { adapter: downAdapter, timetableVersion: 'tt-f1' })
  assert.equal(cDown[0].legs[0].haltVerificationStatus, HALT_STATUS.UNVERIFIED_HALT)
  assert.equal(cDown[0].legs[0].haltWarning, UNVERIFIED_HALT_LABEL)

  // 2. Quota exhausted (HTTP 429) -> UNVERIFIED_HALT
  clearCommercialHaltCacheForTests()
  const quotaAdapter = createRailRadarCommercialHaltAdapter({
    fetchImpl: async () => ({ status: 429, ok: false, json: async () => ({ error: 'rate limit' }) })
  })
  const c429 = [makeCombo('Q', [makeTrainLeg('18568', 'KYJ', 'BZA'), makeTrainLeg('12842', 'BZA', 'MAS')])]
  await verifyCandidateItinerariesCommercialHalts(c429, { adapter: quotaAdapter, timetableVersion: 'tt-f2' })
  assert.equal(c429[0].legs[0].haltVerificationStatus, HALT_STATUS.UNVERIFIED_HALT)

  // 3. Malformed response -> UNVERIFIED_HALT
  clearCommercialHaltCacheForTests()
  const badJsonAdapter = createRailRadarCommercialHaltAdapter({
    fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ weird: 'payload' }) })
  })
  const cBad = [makeCombo('M', [makeTrainLeg('18568', 'KYJ', 'BZA'), makeTrainLeg('12842', 'BZA', 'MAS')])]
  await verifyCandidateItinerariesCommercialHalts(cBad, { adapter: badJsonAdapter, timetableVersion: 'tt-f3' })
  assert.equal(cBad[0].legs[0].haltVerificationStatus, HALT_STATUS.UNVERIFIED_HALT)

  // 4. Conflicting sources (static DataMeet hint claims stop=true, live RailRadar says ET isHalt=false) -> trusts RailRadar & logs conflict
  clearCommercialHaltCacheForTests()
  const cConflict = [makeCombo('CF', [makeTrainLeg('12269', 'MAS', 'ET'), makeTrainLeg('16317', 'ET', 'JAT')])]
  const { stats } = await verifyCandidateItinerariesCommercialHalts(cConflict, {
    adapter: makeMockAdapter(),
    getStaticHint: () => ({ hasHint: true, hintedStop: true, source: 'datameet_static' }),
    timetableVersion: 'tt-f4'
  })
  assert.equal(cConflict[0].legs[0].haltVerificationStatus, HALT_STATUS.VERIFIED_NO_PASSENGER_STOP)
  assert.ok(stats.conflictsLogged >= 1)
})

test('BUG-008: Strict mode drops UNVERIFIED_HALT while non-strict labels & demotes below verified picks', () => {
  const verifiedIt = makeCombo('V1', [
    { ...makeTrainLeg('18568', 'KYJ', 'BZA', 700, { depart: '08:00', arrive: '14:00' }), haltVerificationStatus: HALT_STATUS.VERIFIED_PASSENGER_STOP, isCommercialHalt: true },
    { ...makeTrainLeg('12842', 'BZA', 'VSKP', 400, { depart: '16:00', arrive: '22:00' }), haltVerificationStatus: HALT_STATUS.VERIFIED_PASSENGER_STOP, isCommercialHalt: true }
  ], { fare: 1100, duration: 720 })

  const unverifiedIt = makeCombo('U1', [
    { ...makeTrainLeg('15905', 'KYJ', 'BZA', 500, { depart: '08:00', arrive: '14:00' }), haltVerificationStatus: HALT_STATUS.UNVERIFIED_HALT, isCommercialHalt: null, haltWarning: UNVERIFIED_HALT_LABEL },
    { ...makeTrainLeg('12842', 'BZA', 'VSKP', 350, { depart: '16:00', arrive: '22:00' }), haltVerificationStatus: HALT_STATUS.VERIFIED_PASSENGER_STOP, isCommercialHalt: true }
  ], { fare: 850, duration: 600 })

  // Non-strict: U1 passes with EF-HL-003 SOFT LABEL
  const nonStrict = runFinalErrorFirewall([unverifiedIt, verifiedIt], {
    requestedOrigin: 'KYJ',
    requestedDest: 'VSKP',
    requestedMode: 'All',
    strictCommercialHaltOnly: false
  })
  assert.equal(nonStrict.passed.length, 2)
  const u1Pass = nonStrict.passed.find((x) => x.id === 'U1')
  assert.ok(u1Pass.firewallLabels.some((f) => f.code === 'EF-HL-003' && f.detail.includes(UNVERIFIED_HALT_LABEL)))

  // Strict: U1 is HARD DROPPED with EF-HL-002
  const strict = runFinalErrorFirewall([unverifiedIt, verifiedIt], {
    requestedOrigin: 'KYJ',
    requestedDest: 'VSKP',
    requestedMode: 'All',
    strictCommercialHaltOnly: true
  })
  assert.equal(strict.passed.length, 1)
  assert.equal(strict.passed[0].id, 'V1')
  assert.equal(strict.dropped[0].id, 'U1')
  assert.ok(strict.dropped[0].findings.some((f) => f.code === 'EF-HL-002'))
})

test('BUG-008: Candidate-transfer-only filter skips single-leg direct trains and enforces perSearchCallCap & dailyBudget', async () => {
  clearCommercialHaltCacheForTests()
  const counter = { calls: 0 }
  const singleLeg = makeCombo('DIRECT-ONLY', [makeTrainLeg('12269', 'MAS', 'NZM')])
  const multiLeg = makeCombo('MULTI', [makeTrainLeg('18568', 'KYJ', 'BZA'), makeTrainLeg('12842', 'BZA', 'MAS')])

  await verifyCandidateItinerariesCommercialHalts([singleLeg, multiLeg], {
    adapter: makeMockAdapter(counter),
    perSearchCallCap: 1,
    dailyBudget: 5,
    timetableVersion: 'tt-cap'
  })
  // Single-leg skipped; multiLeg hit perSearchCallCap=1 -> 1 call total, 2nd leg UNVERIFIED_HALT
  assert.equal(counter.calls, 1)
  assert.equal(singleLeg.legs[0].haltVerificationStatus, undefined)
  assert.equal(multiLeg.legs[0].haltVerificationStatus, HALT_STATUS.VERIFIED_PASSENGER_STOP)
  assert.equal(multiLeg.legs[1].haltVerificationStatus, HALT_STATUS.UNVERIFIED_HALT)
})
