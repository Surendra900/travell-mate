import assert from 'node:assert/strict'
import { evaluateItineraryFirewall } from './error_firewall_prototype.mjs'

const cleanRef = {
  id: 'clean_1',
  combinationPair: 'train+train',
  hubCode: 'ET',
  transfer: { hubCode: 'ET', hubName: 'ITARSI JN', sameTerminal: true, groundTransferKm: 0 },
  legs: [
    { mode: 'Train', vehicleNumber: '12641', fromCode: 'MS', toCode: 'ET', depart: '08:40', arrive: '06:40', departureDate: '2026-12-31', arrivalDate: '2027-01-01', durationMin: 1320, fare: 1765, fareSource: 'LIVE_API', provenance: 'LIVE_PROVIDER_DATA' },
    { mode: 'Train', vehicleNumber: '12751', fromCode: 'ET', toCode: 'JAT', depart: '22:45', arrive: '23:25', departureDate: '2027-01-01', arrivalDate: '2027-01-02', durationMin: 1480, fare: 1965, fareSource: 'LIVE_API', provenance: 'LIVE_PROVIDER_DATA' }
  ],
  totalFare: 3730
}

const rClean = evaluateItineraryFirewall(cleanRef, { requestedOrigin: 'MAS', requestedDest: 'JAT', requestedMode: 'All' })
// Note: 12641 runs Wed from CAPE (MS on Thu); let's check what decision returns
console.log('Clean Ref test:', rClean.decision, rClean.findings)

// 1. Duration-vs-Epoch mismatch (Red Team Attack #1)
const badRollover = structuredClone(cleanRef)
badRollover.legs[0].arrivalDate = '2027-01-02' // wrong +1 extra day while durationMin stays 1320
const rRoll = evaluateItineraryFirewall(badRollover, { requestedOrigin: 'MAS', requestedDest: 'JAT' })
assert.equal(rRoll.decision, 'DROP')
assert.ok(rRoll.hardFindings.some((f) => f.code === 'EF-TM-001'))

// 2. Airport mislabeling & sameTerminal=true lie (Screenshot 2: ERS -> ERN)
const airportLie = {
  id: 'ers_ern_lie',
  combinationPair: 'train+train',
  hubCode: 'ERS',
  transfer: { hubCode: 'ERS', hubName: 'Cochin International Airport', sameTerminal: true, groundTransferKm: 0 },
  legs: [
    { mode: 'Train', vehicleNumber: '16316', fromCode: 'KYJ', toCode: 'ERS', depart: '18:24', arrive: '20:30', departureDate: '2027-01-08', arrivalDate: '2027-01-08', durationMin: 126, fare: null, provenance: 'GTFS_STATIC' },
    { mode: 'Train', vehicleNumber: '18568', fromCode: 'ERN', toCode: 'DVD', depart: '23:00', arrive: '22:48', departureDate: '2027-01-08', arrivalDate: '2027-01-09', durationMin: 1428, fare: null, provenance: 'GTFS_STATIC' }
  ],
  totalFare: null
}
const rAir = evaluateItineraryFirewall(airportLie, { requestedOrigin: 'KYJ', requestedDest: 'VSKP' })
assert.equal(rAir.decision, 'DROP')
assert.ok(rAir.hardFindings.some((f) => f.code === 'EF-GE-002'))

// 3. Synthetic Partial totalFare & ESTIMATE fare
const fakeFare = structuredClone(cleanRef)
fakeFare.legs[1].fare = null
fakeFare.totalFare = 1765
const rFare = evaluateItineraryFirewall(fakeFare, { requestedOrigin: 'MAS', requestedDest: 'JAT' })
assert.equal(rFare.decision, 'DROP')
assert.ok(rFare.hardFindings.some((f) => f.code === 'EF-FR-001'))

// 4. Mode filter violation
const modeLeak = evaluateItineraryFirewall(cleanRef, { requestedOrigin: 'MAS', requestedDest: 'JAT', requestedMode: 'Flight' })
assert.equal(modeLeak.decision, 'DROP')
assert.ok(modeLeak.hardFindings.some((f) => f.code === 'EF-MD-001'))

// 5. Same-train-split spoof across two different train numbers (<60m)
const spoofSplit = structuredClone(cleanRef)
spoofSplit.type = 'same-train-split'
spoofSplit.legs[1].depart = '07:00'
spoofSplit.legs[1].arrive = '07:40'
spoofSplit.legs[1].departureDate = '2027-01-01'
spoofSplit.legs[1].arrivalDate = '2027-01-02'
spoofSplit.legs[1].durationMin = 1480
const rSpoof = evaluateItineraryFirewall(spoofSplit, { requestedOrigin: 'MAS', requestedDest: 'JAT' })
assert.equal(rSpoof.decision, 'DROP')
assert.ok(rSpoof.hardFindings.some((f) => f.code === 'EF-TM-002'))

// 6. Detour check (Delhi -> Pune -> Chennai)
const puneDetour = {
  id: 'del_pune_mas',
  combinationPair: 'train+flight',
  hubCode: 'PUNE',
  transfer: { hubCode: 'PNQ', hubName: 'Pune Airport', sameTerminal: false, groundTransferKm: 11 },
  legs: [
    { mode: 'Train', vehicleNumber: '12780', fromCode: 'NZM', toCode: 'PUNE', depart: '15:00', arrive: '16:00', departureDate: '2026-12-20', arrivalDate: '2026-12-21', durationMin: 1500, distanceKm: 1550, fare: 1850, fareSource: 'LIVE_API', provenance: 'LIVE_PROVIDER_DATA' },
    { mode: 'Flight', vehicleNumber: '6E-112', fromCode: 'PNQ', toCode: 'MAA', depart: '20:00', arrive: '21:45', departureDate: '2026-12-21', arrivalDate: '2026-12-21', durationMin: 105, fare: 4100, fareSource: 'CACHED_AFFILIATE', provenance: 'CACHED_AFFILIATE' }
  ],
  totalFare: 5950
}
const rPune = evaluateItineraryFirewall(puneDetour, { requestedOrigin: 'NDLS', requestedDest: 'MAS' })
assert.equal(rPune.decision, 'DROP')
assert.ok(rPune.hardFindings.some((f) => f.code === 'EF-GE-001'))
assert.ok(rPune.softFindings.some((f) => f.code === 'EF-TM-003'))

// 7. 3+ legs cycle check (A -> B -> A -> C)
const cycle3 = {
  id: 'cycle_3leg',
  combinationPair: 'bus+train+flight',
  legs: [
    { mode: 'Bus', vehicleNumber: 'TS-1', fromCode: 'WL', toCode: 'SC', depart: '06:00', arrive: '09:00', departureDate: '2026-12-22', arrivalDate: '2026-12-22', durationMin: 180, fare: null, provenance: 'GTFS_STATIC' },
    { mode: 'Train', vehicleNumber: '12728', fromCode: 'SC', toCode: 'WL', depart: '11:00', arrive: '13:00', departureDate: '2026-12-22', arrivalDate: '2026-12-22', durationMin: 120, fare: 220, provenance: 'GTFS_STATIC' },
    { mode: 'Flight', vehicleNumber: 'AI-501', fromCode: 'HYD', toCode: 'DEL', depart: '17:00', arrive: '19:30', departureDate: '2026-12-22', arrivalDate: '2026-12-22', durationMin: 150, fare: 5500, provenance: 'CACHED_AFFILIATE' }
  ],
  totalFare: null
}
const rCycle = evaluateItineraryFirewall(cycle3, { requestedOrigin: 'WL', requestedDest: 'DEL' })
assert.equal(rCycle.decision, 'DROP')
assert.ok(rCycle.hardFindings.some((f) => f.code === 'EF-GE-001'))

// 8. Past Departure Date (EF-BK-001)
const pastDate = structuredClone(cleanRef)
pastDate.legs[0].departureDate = '2026-12-01'
pastDate.legs[0].arrivalDate = '2026-12-02'
const rPast = evaluateItineraryFirewall(pastDate, { requestedOrigin: 'MAS', requestedDest: 'JAT' })
assert.equal(rPast.decision, 'DROP')
assert.ok(rPast.hardFindings.some((f) => f.code === 'EF-BK-001'))

// 9. Clean Bus + Train on-corridor with null Bus fare -> SOFT LABEL EF-FR-002 (never DROP!)
const cleanBusRail = {
  id: 'clean_bus_rail',
  combinationPair: 'bus+train',
  hubCode: 'BZA',
  transfer: { hubCode: 'BZA', hubName: 'Vijayawada Bus Stand -> BZA', sameTerminal: false, groundTransferKm: 3 },
  legs: [
    { mode: 'Bus', vehicleNumber: 'APSRTC-BZA', fromCode: 'GNT', toCode: 'BZA', depart: '18:00', arrive: '19:15', departureDate: '2026-12-18', arrivalDate: '2026-12-18', durationMin: 75, fare: null, provenance: 'GTFS_STATIC' },
    { mode: 'Train', vehicleNumber: '12727', fromCode: 'BZA', toCode: 'VSKP', depart: '22:45', arrive: '06:00', departureDate: '2026-12-18', arrivalDate: '2026-12-19', durationMin: 435, fare: 750, fareSource: 'LIVE_API', provenance: 'LIVE_PROVIDER_DATA' }
  ],
  totalFare: null
}
const rBusRail = evaluateItineraryFirewall(cleanBusRail, { requestedOrigin: 'GNT', requestedDest: 'VSKP' })
assert.equal(rBusRail.decision, 'LABEL')
assert.equal(rBusRail.hardFindings.length, 0)
assert.ok(rBusRail.softFindings.some((f) => f.code === 'EF-FR-002'))

// 10. Tight Bus -> Flight < 180m MCT -> HARD DROP EF-TM-002
const tightBusAir = {
  id: 'tight_bus_air',
  combinationPair: 'bus+flight',
  hubCode: 'HYD',
  transfer: { hubCode: 'HYD', hubName: 'Hyderabad Airport', sameTerminal: false, groundTransferKm: 12 },
  legs: [
    { mode: 'Bus', vehicleNumber: 'TS-EXP', fromCode: 'WL', toCode: 'HYD', depart: '08:00', arrive: '11:30', departureDate: '2026-12-18', arrivalDate: '2026-12-18', durationMin: 210, fare: null, provenance: 'GTFS_STATIC' },
    { mode: 'Flight', vehicleNumber: '6E-404', fromCode: 'HYD', toCode: 'BOM', depart: '13:15', arrive: '14:45', departureDate: '2026-12-18', arrivalDate: '2026-12-18', durationMin: 90, fare: 4200, fareSource: 'CACHED_AFFILIATE', provenance: 'CACHED_AFFILIATE' }
  ],
  totalFare: null
}
const rTightAir = evaluateItineraryFirewall(tightBusAir, { requestedOrigin: 'WL', requestedDest: 'BOM' })
assert.equal(rTightAir.decision, 'DROP')
assert.ok(rTightAir.hardFindings.some((f) => f.code === 'EF-TM-002'))

// 11. Duplicate itinerary signature (EF-DUP-001)
const dupSeen = new Set()
const r1 = evaluateItineraryFirewall(cleanRef, { seenSignatures: dupSeen })
const r2 = evaluateItineraryFirewall(structuredClone(cleanRef), { seenSignatures: dupSeen })
assert.equal(r1.decision, 'PASS')
assert.equal(r2.decision, 'DROP')
assert.ok(r2.hardFindings.some((f) => f.code === 'EF-DUP-001'))

console.log('ALL 11 ADVERSARIAL & GOLDEN FIREWALL ASSERTIONS PASSED!')
