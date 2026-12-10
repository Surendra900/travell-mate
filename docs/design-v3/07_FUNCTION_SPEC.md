# 07 — Function & Module Specification (Design D5)

> Every module and function name below matches `04_ERROR_FIREWALL.md` (`EF-*` codes) and `03_CORRECTNESS_SPECIFICATION.md` (`P-*` predicates) verbatim, preceded by its 5-part **Plain English First** explanation.

---

## Module Pipeline Map

| Module | Function | Plain-English Role | Primary File Target (Phase 4) |
| :--- | :--- | :--- | :--- |
| **`resolve`** | `resolveTravelInput()` | Translates messy user typing into verified IDs + detects ambiguities | `server/services/inputResolver.js` |
| **`timetable`** | `loadVerifiedSnapshot()` | Loads GTFS & CSR graphs while applying `DQ-*` physics & expiry gates | `server/services/gtfsService.js` |
| **`fuse`** | `fetchAndFuseProviders()` | Calls live providers within quotas, coalesces cache, tags strict provenance | `server/adapters/*`, `api/_cache.js` |
| **`search`** | `findDirectAndMcRaptorLegs()` | Finds direct services & Pareto rail/bus legs via McRAPTOR | `server/services/raptorEngine.js` |
| **`compose`** | `composeModeGraphMlCsp()` | Builds 2-leg & 3+ leg multimodal itineraries across stratified hubs | `server/services/multimodalEngine.js` |
| **`check`** | `checkLegAndTransferContracts()` | Verifies commercial halts, origin-date running days, MCT, geometry | `server/services/errorFirewall.js` |
| **`price`** | `assembleStrictPricing()` | Sums verified INR fares only; voids partial sums (`P-FAR-01`) | `src/utils/itineraryNormalizer.js` |
| **`predict`** | `predictTransferDelayRisk()` | Computes connection miss probability & financial risk tier (deterministic fallback + gated ML hook) | `server/services/corridorGeometry.js` |
| **`rank`** | `rankSafeMultiCriteria()` | Buckets by confirmation tier, then applies risk-adjusted TOPSIS & mode diversity | `server/services/multimodalEngine.js` |
| **`verify`** | `runFinalErrorFirewall()` | Enforces ALL 17 D1 predicates as the mandatory pre-UI barrier | `server/services/errorFirewall.js` |
| **`explain`** | `explainAndFormatResponse()` | Generates transparent transfer instructions, risk badges & honest empties | `api/recovery.js` |
| **`monitor`** | `recordFirewallTelemetry()` | Tracks `EF-*` drop/label metrics & shadow-mode comparison diffs | `server/services/firewallMetrics.js` |

---

## Detailed Function Specifications (Plain English First + Contracts + Pseudocode)

### 1. `resolveTravelInput({ from, to, date, preferredMode, maxTransfers, urgency, maxBudget, pax })` (`resolve`)
- **1-Sentence Purpose:** Clean user-supplied city/station names, travel date, and mode options into verified station/airport cluster IDs or return an `ASK-THE-USER` prompt instead of guessing.
- **Everyday Analogy:** A booking clerk double-checking whether "Delhi" means all Delhi stations or specifically "Old Delhi (DLI)" before printing a ticket.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `"Mughalsarai (MGS)"` resolves automatically via `station_aliases` to `{ code: "DDU", cluster: "DDU_RAIL" }`; `"2026-12-09"` on `2026-12-10` triggers `EF-BK-001` rejection.
- **What goes wrong without it:** Old aliases fail lookups cleanly, substring stop search pulls wrong-city bus stops `[OBSERVED]`, or invalid past dates burn paid provider calls.
- **Where in flow:** Stage 1 (Entry Gate).
- **Preconditions:** Raw query parameters. **Postconditions:** Normalized `{ ok, action: 'PASS'|'ASK-THE-USER'|'DROP', origin, dest, travelDate, daysAhead, errorCode }`.
```text
function resolveTravelInput(raw):
  if empty(raw.from) or empty(raw.to): return { action: 'DROP', code: 'EF-IN-001' }
  date = normalizeIsoDateIst(raw.date)
  if date < todayIst(): return { action: 'DROP', code: 'EF-BK-001' }
  oMatch = matchStationOrAirportOrCity(raw.from)
  dMatch = matchStationOrAirportOrCity(raw.to)
  if oMatch.ambiguous or dMatch.ambiguous: return { action: 'ASK-THE-USER', code: 'EF-IN-001', candidates }
  return { action: 'PASS', origin: oMatch.canonical, dest: dMatch.canonical, travelDate: date, daysAhead: diffDays(date, todayIst()) }
```

---

### 2. `loadVerifiedSnapshot({ dbPath, travelDate, allowExpiredPatternFallback })` (`timetable`)
- **1-Sentence Purpose:** Read static rail and bus timetables cleanly while filtering out speed-corrupted segments and flagging expired feeds.
- **Everyday Analogy:** Pulling reference books from the library shelf after tearing out misprinted pages where a local bus claims to move at jet speed (`564 km/h` `[OBSERVED]`).
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Segments `03443 GODA->KTHN (564.5 km/h)` and `dtSec === 0` (`[OBSERVED]`) fail `DQ-SPD-01` and are quarantined; Andaman Express `16031` (`cal_end = 20261017` `[OBSERVED]`) is tagged `patternExpired = true` (`EF-PR-002`) so downstream hydration knows live confirmation is mandatory.
- **What goes wrong without it:** Teleporting trains create bogus 5-minute cross-district links, while silently expired GTFS feeds either drop active trains or hallucinate discontinued seasonal specials.
- **Where in flow:** Stage 3 (Timetable Snapshot & Quality Gate).
- **I/O & Contract:** In: `{ dbPath, travelDate }` -> Out: `{ graphCsr, quarantinedCount, expiredTripIds }`; Pre: readable DB; Post: all edges obey `speed <= maxModeSpeed && dt > 0`; Errors: `EF-DQ-001`, `EF-PR-002`.
```text
function loadVerifiedSnapshot(cfg):
  for each segment in readGtfsSegments(cfg.dbPath):
    if segment.dtSec <= 0 or segment.speedKmh > maxModeSpeed(segment.mode) or absModZ(segment.speedKmh) > 3.5:
      quarantine(segment, 'EF-DQ-001')
  return buildCsrAndCalendarIndex(cleanSegments)
```

---

### 3. `fetchAndFuseProviders({ origin, dest, hubs, date, preferredMode, cache })` (`fuse`)
- **1-Sentence Purpose:** Fetch live rail and flight data through distributed Redis caching first, skipping unneeded modes (`preferredMode`) and fusing provider fields strictly without inventing defaults.
- **Everyday Analogy:** Calling ONLY the airline and train offices you actually need—and checking today's shared notepad first—instead of calling 13 railway counters on every single `"Bus only"` search `[OBSERVED]`.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** User selects `preferredMode = "Flight"`. `fetchAndFuseProviders()` skips all 13 RailCore calls (`[OBSERVED]` waste today) and queries Travelpayouts cached airfares (`<= 600 req/min` free) first!
- **What goes wrong without it:** Quota exhausts (`RailCore 100/day` burned in 7 searches `[OBSERVED]`) and cache mismatches return blank availability.
- **Where in flow:** Stage 2 (Provider Fetch & Fusion).
- **I/O & Contract:** In: `{ origin, dest, hubs, date, preferredMode }` -> Out: `{ liveRailByPair, flightResultsByPair, busResultsByPair, providerStatus }`; Pre: valid canonical codes; Post: every returned row carries strict provenance & `dataAgeMs`; Errors: `EF-PV-001`, `EF-PV-002`, `EF-PR-002`.
```text
function fetchAndFuseProviders(req):
  if req.preferredMode in ['All', 'Train']:
    liveRail = cachedFetch('rail_search', req.origin, req.dest, req.date)
  if req.preferredMode in ['All', 'Flight']:
    flights = cachedFetch('flights_search', req.airportPairs, req.date)
  return fuseStrictWithoutEstimates(liveRail, flights, buses)
```

---

### 4. `findDirectAndMcRaptorLegs({ origin, dest, date, hubs, snapshot, liveRail })` (`search`)
- **1-Sentence Purpose:** Discover ALL direct trains and Pareto-optimal scheduled rail/bus segments using McRAPTOR across exact `originDate = depDate - dayOffset` calendars.
- **Everyday Analogy:** Spreading out across every platform on the railway network round-by-round, keeping only the fastest and cheapest train arrivals at each station.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** On `MS -> BPL` (`2026-12-31`), Train `12641` reaches `MS` on `dayOffset = 1`, so `originDate = 2026-12-30` (`Wed`), confirming it runs on `2026-12-31`! Meanwhile, hub stops with `pickup_type === 1` are skipped before leg emission.
- **What goes wrong without it:** Direct trains visible on ConfirmTkt vanish when GTFS expiry flags aren't reconciled with DataMeet/Live (`missedDirectTrainsByApp`), or wrong-day legs leak through.
- **Where in flow:** Stage 4 (Leg Generation).
- **I/O & Contract:** In: `{ origin, dest, date, hubs, snapshot, liveRail }` -> Out: `{ directs, leg1ByHub, leg2ByHub }`; Pre: clean snapshot; Post: all legs obey `P-DAY-01` & `P-HLT-01`; Errors: `EF-TR-001`, `EF-TR-002`, `EF-TR-003`, `EF-AV-001`.
```text
function findDirectAndMcRaptorLegs(origin, dest, date, snapshot, liveRail):
  directs = mergeUniqueByTrainNo(liveRail.direct, snapshot.queryDirect(origin, dest, date))
  for each leg in directs + mcRaptorRound1 + mcRaptorRound2:
    assert originYmd = addDays(leg.depDate, -leg.boardingDayOffset)
    if not isRunning(leg.serviceId, originYmd, snapshot, liveRail): drop(leg, 'EF-TR-003')
    if leg.pickupType == 1 or leg.dropOffType == 1: drop(leg, 'EF-TR-002')
  return { directs, leg1ByHub, leg2ByHub }
```

---

### 5. `composeModeGraphMlCsp({ origin, dest, date, hubCatalog, legPools, maxTransfers, preferredMode })` (`compose`)
- **1-Sentence Purpose:** Build valid 1-leg, 2-leg, and 3+ leg (`maxTransfers <= 2`) combinations across role-stratified hubs (`Rail Junction`, `Airport`, `Gateway`) using Multi-Label Constrained Shortest Path.
- **Everyday Analogy:** Snapping Lego tracks together across train tracks, bus roads, and flight paths — with a strict checklist rule that you never visit the same city twice or exceed 2 transfers.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Kanyakumari -> Shimla` (`maxTransfers = 2`): Label tracks `(path=[CAPE, TVC/TRV, IXC, SML], modes=Train+Flight+Bus, lastArrMs, visited={CAPE,TVC,TRV,IXC}, transfers=2)`. `Flight+Flight` gets dedicated `Tier B` airport hubs (`DEL`, `BOM`, `BLR`, `HYD`) so rail hubs never crowd it out `[OBSERVED]`.
- **What goes wrong without it:** `3+ legs` NEVER appear `[OBSERVED]` (`maxLegsSeen <= 2`), and `Flight+Flight` dies whenever a city lacks major rail overlap (`[OBSERVED]`).
- **Where in flow:** Stage 5 (Mode Composition).
- **I/O & Contract:** In: stratified hubs + mode pools -> Out: acyclic 1/2/3-leg candidate itineraries; Pre: `hubCatalog` built; Post: `no cycles`, `detour <= bound`; Errors: `EF-GE-001`, `EF-MD-001`.
```text
function composeModeGraphMlCsp(origin, dest, maxTransfers, pools):
  routes = [...directs, ...assembleTwoLegPairs(pools)]
  if maxTransfers >= 2:
    routes.push(...expandBoundedThreeLegMlCsp(origin, dest, pools, maxDetour=1.32))
  return paretoPrunePerModePair(routes)
```

---

### 6. `checkLegAndTransferContracts(leg1, leg2, hubInfo)` (`check`)
- **1-Sentence Purpose:** Verify every leg-to-leg handoff has monotonically increasing IST timestamps, valid mode-pair MCT, honest terminal/station labels, and road distance `<= 45 km`.
- **Everyday Analogy:** Measuring the doorway width and walking minutes between Platform 3 and the airport bus stand before promising a traveler they can make the connection.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Train 16316 -> ERS (20:30)` to `Train 18568 -> ERN (23:00)`: Because `l1.toCode ('ERS') !== l2.fromCode ('ERN')`, `sameTerminal = false`, `hubName = "Ernakulam Jn (ERS) -> Ernakulam Town (ERN)"`, `groundKm = 3.5 km`, **NEVER** `"Cochin International Airport"` (`EF-GE-002`).
- **What goes wrong without it:** Cross-station changes claim `"Same terminal"` (`[OBSERVED]`), wrong dates produce negative buffers, and train+train connections get airport labels.
- **Where in flow:** Stage 5 (Transfer Gate).
- **I/O & Contract:** In: `(leg1, leg2, hubInfo)` -> Out: verified transfer object or `null` + drop code; Post: `waitMin >= effMct && groundKm <= 45`; Errors: `EF-TM-001`, `EF-TM-002`, `EF-TM-003`, `EF-GE-002`.
```text
function checkLegAndTransferContracts(l1, l2, hubInfo):
  waitMin = (l2.depEpochMs - l1.arrEpochMs) / 60000
  sameTerminal = (l1.mode == l2.mode) and (l1.toCode == l2.fromCode) and (distKm(l1.toCoords, l2.fromCoords) < 1.5)
  if distKm > 45 or waitMin < requiredMct(l1.mode, l2.mode, sameTerminal): return { drop: 'EF-TM-002' }
  hubName = (l1.mode == 'Flight' or l2.mode == 'Flight') ? hubInfo.airportName : railTransferLabel(l1, l2)
  return { waitMin, sameTerminal, hubName, delayRisk: predictTransferDelayRisk(l1, l2, waitMin) }
```

---

### 7. `assembleStrictPricing(legs, transfer, passengers)` (`price`)
- **1-Sentence Purpose:** Sum ONLY verified real INR fares across ALL legs, strictly setting `totalFare = null` if even one leg has missing/unpriced status.
- **Everyday Analogy:** Printing `"Total: Needs bus fare at counter"` instead of pretending a `₹1,200` flight covers a `₹1,200` Trip Total `[OBSERVED]`.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Flight = ₹4,200`, `STU Bus = null` -> returns `{ totalFare: null, knownFareTotal: 4200, hasMissingLegFare: true, missingFareLegs: ['Leg 2 (Bus)'] }`.
- **What goes wrong without it:** Synthetic estimates (`₹1.2/km`) or partial subtotals mislead users into thinking an entire journey costs `₹1,240` (`[REPORTED]` Screenshot 1).
- **Where in flow:** Stage 6 (Fare Assembly).
- **I/O & Contract:** In: `(legs, transfer, pax)` -> Out: pricing summary; Pre: validated legs; Post: `(any missing => totalFare === null) && zero ESTIMATE fares`; Errors: `EF-FR-001`, `EF-FR-002`.
```text
function assembleStrictPricing(legs, pax):
  if any(l.fareSource == 'ESTIMATE' for l in legs): return { error: 'EF-FR-001' }
  known = sum(l.fare for l in legs if l.fare > 0)
  missing = [l for l in legs if not (l.fare > 0)]
  return { totalFare: missing.length ? null : known * pax, knownFareTotal: known * pax, hasMissingLegFare: missing.length > 0 }
```

---

### 8. `predictTransferDelayRisk(leg1, leg2, waitMin, mctMin, modelArtifacts)` (`predict`)
- **1-Sentence Purpose:** Estimate missed-connection probability and financial exposure (`LOW`/`MEDIUM`/`HIGH`) using calibrated quantile latency models when enabled or deterministic log-logistic curves otherwise.
- **Everyday Analogy:** Looking up historical monsoon train delay odds on a corridor before promising a passenger a 2-hour flight connection will hold.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Leg 1 (Train 1200 km)` arriving with `195m` buffer vs `180m` MCT (`15m` margin) yields `missProbability = 0.42`, `delayFinancialRisk = "HIGH"` (`EF-TM-003`).
- **What goes wrong without it:** Vulnerable connections rank equal to safe 6-hour buffers without warning travelers they risk losing a non-refundable flight ticket.
- **Where in flow:** Stage 5 (Transfer Risk) & Stage 8 Ranking.
- **I/O & Contract:** In: `(leg1, leg2, waitMin, mctMin)` -> Out: `{ missProbability, confidencePercent, riskLevel, delayFinancialRisk }`; Post: `missProbability in [0, 1]`; Errors: `EF-TM-003`.
```text
function predictTransferDelayRisk(l1, l2, waitMin, mctMin, mlArtifacts):
  if mlArtifacts?.calibratedReady: return evalQuantileDelayModel(l1, waitMin, mlArtifacts)
  tailProb = logLogisticExceedance(waitMin - mctMin, l1.distanceKm, l1.trainType)
  finRisk = (l1.mode == 'Train' and l2.mode == 'Flight' and l1.distanceKm > 300) ? 'HIGH' : (tailProb > 0.25 ? 'MEDIUM' : 'LOW')
  return { missProbability: tailProb, delayFinancialRisk: finRisk }
```

---

### 9. `rankSafeMultiCriteria(validItineraries, { urgency, sortBy, maxBudget })` (`rank`)
- **1-Sentence Purpose:** Sort Firewall-verified itineraries strictly by booking safety tier (`CONFIRMED` > `MIXED` > `UNVERIFIED` > `WAITLIST`), then rank inside each bucket by Risk-Adjusted TOPSIS + mode-pair diversity.
- **Everyday Analogy:** Placing confirmed non-waitlisted routes cleanly at the top shelf first, then picking the best balance of speed, total price, and connection safety on that shelf.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Confirmed `Flight (₹6,500, 3h)` + Confirmed `Train+Train (₹2,200, 28h)` always outrank Waitlisted `Direct (WL 54, ₹1,580)` cleanly in Default/Normal & Emergency modes.
- **What goes wrong without it:** Waitlisted direct dead-ends push valid confirmed splits off page 1, or unverified static cards tie against live confirmed seats.
- **Where in flow:** Stage 8 (Ranking).
- **I/O & Contract:** In: Firewall-approved list -> Out: diversified ranked itineraries; Pre: `all(DROP-free)`; Post: `CONFIRMED > UNVERIFIED > WAITLIST`; Errors: none (`ranking only`).
```text
function rankSafeMultiCriteria(items, opts):
  buckets = partitionByConfirmationTier(items) // CNF -> MIXED -> UNVERIFIED -> WL
  return flatten(buckets.map(b => scoreTopsisRiskAdjusted(b, opts)))
```

---

### 10. `runFinalErrorFirewall(itinerary, context)` (`verify`)
- **1-Sentence Purpose:** Execute EVERY D1 correctness predicate (`P-INP-01` .. `P-MOD-01`) as an un-bypassable pre-UI barrier, classifying outcomes strictly as `PASS`, `REPAIR`, `LABEL`, or `DROP`.
- **Everyday Analogy:** The final boarding-gate barcode scanner: no matter how a ticket was printed upstream, a failed check drops the pass immediately.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `route_1` arrives with `preferredMode = 'Flight'` yet carries `combinationPair = 'train+train'`. `runFinalErrorFirewall()` catches `EF-MD-001` (`HARD`) -> `DROP` before UI renders a single card!
- **What goes wrong without it:** Upstream helper regressions (like `"Airport"` strings or missing rollovers) pass straight to users' phones.
- **Where in flow:** Stage 7 (Final Firewall Gate right before HTTP response & React render).
- **I/O & Contract:** In: `(itinerary, ctx)` -> Out: `{ decision: 'PASS'|'LABEL'|'DROP', hardFindings, softFindings }`; Post: `HARD count == 0` for any output displayed; Errors: ALL `EF-*` catalog rules.
```text
function runFinalErrorFirewall(itinerary, ctx):
  findings = []
  assertProvenanceAndFreshness(itinerary, findings)          // EF-PR-001, EF-PR-002
  assertModeFilterCompliance(itinerary, ctx, findings)      // EF-MD-001
  assertNoDuplicateSignature(itinerary, ctx, findings)      // EF-DUP-001
  assertAllLegsIdsTimesHaltsAndDays(itinerary, findings)    // EF-TR-001/2/3, EF-TM-001, EF-BK-001, EF-AV-001/2
  assertAllTransfersMctAndTerminalLabels(itinerary, findings) // EF-TM-002/3, EF-GE-001/2/3
  assertStrictFaresNoSyntheticTotals(itinerary, findings)   // EF-FR-001, EF-FR-002
  if any(f.severity == 'HARD' for f in findings): return { decision: 'DROP', findings }
  if any(f.severity == 'SOFT' for f in findings): return { decision: 'LABEL', findings }
  return { decision: 'PASS', findings: [] }
```

---

### 11. `explainAndFormatResponse(passingItineraries, firewallSummary, ctx)` (`explain`)
- **1-Sentence Purpose:** Build plain-English route explanations, legal notices, honest alternatives when empty, and verified deep links matching exact leg endpoints.
- **Everyday Analogy:** A clear itinerary printout summarizing platform transfers, warning labels, and exact clickable booking buttons for each leg, or pointing to tomorrow's train when today is empty.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** When Firewall drops all `bus+only` routes on an uncovered highway, emits `outcome = 'VALID_EMPTY_WITH_ALTERNATIVES'` instead of silent mock buses.
- **What goes wrong without it:** Empty screens leave travelers stranded without +/-1 day options, or UI links point to wrong terminal codes.
- **Where in flow:** Stage 8 (Output Serialization).
- **I/O & Contract:** In: passing list + Firewall stats -> Out: HTTP JSON response envelope; Post: every soft label converted into visible badge text.
```text
function explainAndFormatResponse(routes, fwStats, ctx):
  if routes.length == 0: return buildHonestEmptyWithRealAlternates(ctx, fwStats)
  return { ok: true, results: routes.map(attachBadgesAndDeepLinks), firewallSummary: fwStats }
```

---

### 12. `recordFirewallTelemetry({ reqId, modePair, findings, shadowDiff })` (`monitor`)
- **1-Sentence Purpose:** Log structured non-PII counters (`EF-*` codes, false-positive audits, shadow mode diffs) without ever logging API keys or user identities (`Zero-PII` / DPDP Act 2023 compliance).
- **Everyday Analogy:** A silent black-box flight recorder counting how many baggage errors security caught per shift, without writing down passenger names.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Logs `{ reqId: "req_81c", modePair: "train+train", droppedCodes: ["EF-GE-002"], ms: 42 }` — zero passenger names, phones, tokens, or API secrets emitted.
- **What goes wrong without it:** Regressions go unnoticed in production until users upload screenshots of broken routes.
- **Where in flow:** Async telemetry sink after Stage 7/8.
- **I/O & Contract:** In: `{ reqId, modePair, findings, shadowDiff }` -> Out: Redis counter increments + structured log; Post: strict Zero-PII & Zero-Secret invariant.
```text
function recordFirewallTelemetry(evt):
  for f in evt.findings:
    incrCounter(`fw:${f.severity}:${f.code}:${evt.modePair}`)
  emitStructuredLog({ reqId: evt.reqId, decision: evt.decision, codes: evt.codes })
```
