# 11 — Change Proposal (BEFORE -> AFTER Implementation Blueprint)

> **APPROVAL GATE NOTICE:** ZERO product files (`src/`, `server/`, `api/`, `shared/`, `tests/`) have been modified. Every snippet below is strictly **`PROPOSED, NOT APPLIED`** and will ONLY be committed one Change ID per commit on `feat/error-firewall-engine` **after you explicitly reply `"approved"`**.

---

## 1. Complete Proposed Change Registry

| Change ID | File / Module | BEFORE (Current Observed Behaviour) | AFTER (Proposed Behaviour) | Fixes Error Class / Root Cause | Algorithm / Function | Risk | Proof Test | Rollback Strategy | Data / Plan Dependency |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`CHG-01`** | `.env.local`, `.vercelignore`, `server/config/envConfig.js` | `10` config clashes (duplicate URL/API keys, `RAILKIT_BASE_URL` HTML host, unsubscribed `irctc1`), AND `.vercelignore:13` excludes `2.32 GB` `gtfs.db` so live Vercel prod drops ALL `18` GTFS feeds & STU buses (`[OBSERVED]`). | Deduplicate env flags, quarantine HTML `railkit` until SDK wired, host `gtfs.db` + McRAPTOR router on persistent Node worker (`~$5–10/mo`) with Vercel proxy assertion (`503` if degraded). | Data & Deployment Drift (`RC-01`, `EF-PV-001`, `DQ-DEP-01`) | `loadVerifiedSnapshot()`, startup config validator | **Low** | `T-DEP-01`, `npm run audit` | Revert env/vercel config; point Vercel env back to local proxy flag. | Hosting (\$5–\$10/mo) (`Q1`) |
| **`CHG-02`** | `api/recovery.js`, `server/adapters/railAdapter.js`, `api/_cache.js` | `hydrateMultimodalWithLiveRail()` fires **13 uncached live rail calls** per uncached outer key EVEN when `preferredMode` is `'Bus'` or `'Flight'`, AND calls `fetchFares: false` so rail returns `fare: null` (`[OBSERVED]`). | Partition inner Redis cache cleanly on `(rail_search:from:to:date)` + `(avail:train:from:to:cls:date)`, skip rail hydration when `preferredMode` excludes Train, and enable batch live fare hydration on top ranked splits. | Implementation Bug & Quota Exhaustion (`RC-02`, `EF-PV-002`, `EF-FR-002`) | `fetchAndFuseProviders()` | **Low** | `T-CACHE-01`, `T-FAULT-PV02` | Toggle `ENABLE_INNER_ADAPTER_CACHE=false`. | RailCore Starter (`₹699/mo`) (`Q2`) |
| **`CHG-03`** | `server/services/errorFirewall.js` *(NEW)*, `api/recovery.js`, `src/utils/itineraryNormalizer.js`, `src/components/LiveResultsPanel.jsx` | No unified post-assembly predicate gate; broken hub labels, wrong-mode cards, unrolled dates, synthetic/partial totals leak directly to UI (`[OBSERVED]`). | Place **`runFinalErrorFirewall()`** + **`assembleStrictPricing()`** directly ahead of JSON response serialization (`api/recovery.js`) and React UI (`LiveResultsPanel.jsx`), enforcing all `21` `EF-*` checks & logging telemetry via **`recordFirewallTelemetry()`**. | All Implementation & Data Leaks (`EF-TR-*`, `EF-TM-*`, `EF-FR-*`, `EF-GE-*`, `EF-MD-001`) | `runFinalErrorFirewall()`, `assembleStrictPricing()`, `recordFirewallTelemetry()` | **Low** (Pure protective filter; logged in Shadow Mode) | Property tests `T-PRED-*` + Mutation suite (`>=95%`) | Feature flag `ENABLE_ERROR_FIREWALL=false`. | None (0 cost) |
| **`CHG-04`** | `server/services/raptorEngine.js`, `server/services/multimodalEngine.js`, `api/recovery.js` | `multimodalEngine.js:738` merges airport gateways (`COK`) onto rail codes (`ERS`), stamping `"Cochin International Airport"` on Train+Train legs (`[OBSERVED]` screenshot 2); `raptorEngine.js:789` & `recovery.js:197` hardcode `sameTerminal: true` even when `l1.toCode !== l2.fromCode`! | Strictly decouple rail hubs from airport names (`hubDisplayName` uses `railName` whenever both legs are Train/Bus); compute `sameTerminal = (l1.toCode === l2.fromCode && distKm < 1.5)` dynamically with real station-to-station coords & MCT (`120m` cross-station). | Implementation Bug (`RC-03`, `EF-GE-002`, `EF-TM-002`) | `checkLegAndTransferContracts()` | **Low** | Golden Test `T-GOLD-ERS-ERN` (`EF-GE-002`) | Revert terminal naming helper commit (`git revert <sha>`). | None (`stations.json` coord cleanup `CHG-05`) |
| **`CHG-05`** | ETL Scripts (`data/etl/*`), `server/services/gtfsService.js`, `shared/data/stations.json` | `gtfs.db` has `1,535` rail speed outliers (`564.5 km/h`), `13,518` bus outliers, `21,721` zero-duration segments, `915` expired rail trips, uniform `0/0` commercial flags, and `129` bad station coords / `4,528` missing zones (`[OBSERVED]`). | Add ETL ingestion gate (`DQ-SPD-01`: `180 km/h` rail, `120 km/h` bus, `MAD |z| <= 3.5`, `dt > 0`); fix `129` corrupt station coords; isolate `expired` trips with explicit `PATTERN_ONLY` tag + verify live. Add halt override & `live /schedule` halt verifier. | Data Quality Defects (`RC-01`, `EF-DQ-01`, `EF-TR-002`, `EF-PR-002`) | `loadVerifiedSnapshot()` | **Medium** | `T-DQ-01`, Differential recall suite | Keep previous `raptor_csr.bin` snapshot backup. | Live API / halt overrides (`OR-02`, `OR-03`) |
| **`CHG-06`** | `server/services/multimodalEngine.js` | `preferredMode` (`Train`, `Bus`, `Flight`) only alters sort score instead of filtering out disallowed combinations (`[OBSERVED]` lines `629, 988, 1053`), causing `Flight` queries to return `train+train`. | Enforce strict mode filtering BEFORE tier construction AND inside `runFinalErrorFirewall` (`EF-MD-001`), returning honest empty + nearby alternatives when 0 valid routes match. | Implementation Bug (`EF-MD-001`) | `rankSafeMultiCriteria()`, `runFinalErrorFirewall()` | **Low** | Metamorphic test `T-PRED-MD01` | Flag `STRICT_MODE_FILTER=false`. | None (0 cost) |
| **`CHG-07`** | `server/services/multimodalEngine.js`, `api/recovery.js` | `flightQueries` caps at `.slice(0, 6)` using rail-biased hub sorting (`[OBSERVED]` lines `750–780`), starving `flight+flight` (`0` results on `MAS->JAT`, `KYJ->VSKP`, `NDLS->MAS`) + letting `Duffel SANDBOX_TEST` run or time out slowly. | Reserve independent **Tier B Airport Hub Pool** (top `4` domestic aviation hubs independent of rail degree) querying Travelpayouts v3 free discovery (`600/min`); ban `SANDBOX_TEST` completely from user-facing results (`EF-PR-001`). | Algorithmic / Hub Starvation (`RC-05`, `EF-PR-001`) | Stratified Hub Selector (`compose`) | **Medium** | `T-MODE-FF01` (`Flight+Flight` coverage) | Revert to legacy `topAirportHubs` flag. | Travelpayouts v3 (`$0`) |
| **`CHG-08`** | `server/services/raptorEngine.js`, `server/services/gtfsService.js` | `findDirectTimetableRoutes` + `findDirectGtfsTrips` miss direct trains present in Reference Solver when station/alias expansions or strict GTFS expiry windows collide (`[OBSERVED]` Phase 1); `gtfsService` bus substring resolution (`LIMIT 120`) pulls wrong-city bus stops & blocks event loop with `45x60` SQLite cross-joins. | Implement unified **McRAPTOR + Origin-Date Reconciled Search** indexing station clusters cleanly (excluding metro/suburban clutter from intercity bus searches), pre-filtering bus stands strictly (`<= 15 km` + terminal keywords) BEFORE `LIMIT`. | Algorithm & Query Bug (`RC-04`, Direct Recall Gap) | `findDirectAndMcRaptorLegs()` | **Medium** | Differential `>= 99%` recall vs `reference_solver` | Feature flag `RAIL_ENGINE_V3=false`. | None (`Q1` for prod) |
| **`CHG-09`** | `server/services/multimodalEngine.js`, `api/recovery.js` | `multimodalEngine` only contains 2-leg nested loops (`l1 + l2`); **`3+ legs` (`maxTransfers = 2`) NEVER generate (`0` across all 108 runs `[OBSERVED]`)**, failing `Kanyakumari -> Shimla` (`Train/Bus -> Flight -> Bus`). | Implement bounded **Hub-Indexed ML-CSP** (`maxTransfers <= 2`, acyclic `visitedNodes`, cumulative detour `<= 1.32`, strict pairwise `EF-TM-001/002` checks across all `3` legs + compound risk). | Missing Algorithm Capability (`RC-06`, `3+ legs = 0`) | `composeModeGraphMlCsp()` | **High** (Combinatorial bounds required) | Golden `T-3LEG-CAPE-SML` + Property cycle tests | Feature flag `ENABLE_3LEG_MLCSP=false` (1-click off). | Travelpayouts (`$0`) + RailCore (`Q2`) |
| **`CHG-10`** | `api/recovery.js`, `server/services/gtfsService.js` | `findSameTrainQuotaExtensions` emits unverified `quota-extension` cards with `fare: null` pointing to `toCode = SVDK/MCTM` EVEN when direct `16031` seats aren't confirmed at extended stop (`[OBSERVED]` lines `467-500`), and omits live day/halt checks on splits. | Only promote `Quota-Extension` or `2-PNR Same-Train Split` when (a) halt is verified commercial (`P-HLT-01`) + origin-date verified (`P-DAY-01`), AND (b) live `/availability` proves downstream/split availability beats waitlisted direct (`AVL/CNF`), OR explicitly mark `UNVERIFIED_IDEA` below verified routes. | Rule / Cascade Logic Bug (`EF-GE-003`, `EF-AV-002`) | `rankSafeMultiCriteria()`, `explainAndFormatResponse()` | **Low** | Golden `T-CASCADE-01` | Flag `VERIFY_CASCADE_AVAIL=false`. | RailCore Starter (`Q2`) |
| **`CHG-11`** | `server/services/corridorGeometry.js`, `server/services/multimodalEngine.js` | `sortBy=best` uses coarse fixed `priorityRank` integers (`10, 28, 34, 48...`) mixing unverified rail equally near flights without financial miss-risk penalty. | Replace with **Confirmation-Tier Buckets (`CNF > MIXED > UNVERIFIED > WL`) + Risk-Adjusted TOPSIS** factoring `P_miss * C_rebook` + Pareto mode diversity. Reserve ML quantile hooks strictly behind calibration gates (`ECE < 0.03`). | Ranking & Uncertainty Model (`D3`) | `predictTransferDelayRisk()`, `rankSafeMultiCriteria()` | **Low** | Metamorphic & TOPSIS ordering tests | Flag `RANKING_V3_TOPSIS=false`. | Historical delay dataset only for optional ML (`offline`) |
| **`CHG-12`** | `server/adapters/busAdapter.js`, `src/hooks/*` *(Low-net follow-up)* | Bus partner adapter unconfigured (`configured: false`); only free STU GTFS works with `fare: null`; `navigator.connection` aggressively trips Low-Network UI banner (`Screenshot 3`). | Wire **redBus SeatSeller / AbhiBus Partner Adapter** behind allowlisted env config when KYB credentials added; tune Low-Network detector (`downlink < 0.4` sustained, never false-trigger on healthy 4G). | External Data Gap + UI Detection (`EF-FR-002`) | `fetchAndFuseProviders()` (`busAdapter.js`) | **Low** | Integration tests + E2E Playwright banner check | Keep `BUS_API_PROVIDER=fallback`. | SeatSeller / AbhiBus KYB (`Q2`, `Q6`) |
| **`CHG-13`** | `api/_security.js`, `server/services/gtfsService.js`, `api/trains/search.js` | `sanitizeInput()` strips `(` `)`, mutating `"Hyderabad (SC)"` -> `"Hyderabad SC"`. This (a) leaves `"sc"`/`"wl"` in `gtfsService.js` `rawNorm`, causing **0 GTFS bus matches (`503`)**, AND (b) breaks `api/trains/search.js:223` regex `/\([A-Z0-9]{1,6}\)/`! | Preserve safe parens OR parse canonical city & trailing code before stripping parens, fixing both bus GTFS stop lookup AND explicit-station terminal detection. | Implementation Bug (`RC-03`, Bus & Terminal Resolution Blackout) | `resolveTravelInput()`, `findDirectAndMcRaptorLegs()` | **Low** | Golden Tests `T-BUS-HYD-WGL` & `T-TRAIN-EXPLICIT` | Revert trailing-code regex helper. | None (`0` cost) |
| **`CHG-14`** | `server/services/trainClassCatalog.js`, `src/utils/itineraryNormalizer.js` | `matched.fare * pax` returns **`0` instead of `null`** when `matched.fare === null` & `pax >= 2` (`line 278` `[OBSERVED]`), AND `FLIGHT_CABIN_MULTIPLIERS` / `BUS_TYPE_MULTIPLIERS` fabricate `ESTIMATE` fares on cabin/bus switch (`lines 289–316`); `recalculateItineraryForSelections` drops `leg3` (`lines 399–400`). | Return `null` cleanly when fare unknown (`null * pax` prevented), return `UNAVAILABLE` instead of multiplier guesses for unpriced cabins/bus types, and recalculate `legs[]` arbitrarily (`3+` supported). | Implementation Bug (`EF-FR-001`, `3+ legs` UI recalc) | `assembleStrictPricing()` | **Low** | `T-PRED-FR01`, `T-RECALC-PAX` | Revert multiplier/pax fix commit. | None (`0` cost) |

---

## 2. Illustrative Code-Level Sketches (`PROPOSED, NOT APPLIED`)

> **Notice:** Short, illustrative design sketches only — zero product files have been edited.

### Sketch A (`CHG-03` + `CHG-04`): Firewall Gate & Honest Terminal Naming
```javascript
// PROPOSED, NOT APPLIED — server/services/errorFirewall.js (Stage 7 Barrier)
export function runFinalErrorFirewall(itinerary, ctx) {
  const findings = []
  // EF-MD-001: Enforce exact requestedMode
  if (ctx.requestedMode && !['All', 'Multimodal'].includes(ctx.requestedMode)) {
    const req = ctx.requestedMode.toLowerCase()
    if (itinerary.legs.some((l) => l.mode.toLowerCase() !== req)) {
      findings.push({ code: 'EF-MD-001', severity: 'HARD', action: 'DROP' })
    }
  }
  // EF-GE-002: Never allow Airport hub names on Rail-only or mismatched sameTerminal
  if (itinerary.legs.length >= 2 && itinerary.transfer) {
    const [l1, l2] = itinerary.legs
    const bothRail = l1.mode === 'Train' && l2.mode === 'Train'
    if (bothRail && /airport/i.test(itinerary.transfer.hubName || '')) {
      findings.push({ code: 'EF-GE-002', severity: 'HARD', action: 'DROP' })
    }
    if (itinerary.transfer.sameTerminal && l1.toCode !== l2.fromCode) {
      findings.push({ code: 'EF-GE-002', severity: 'HARD', action: 'DROP' })
    }
  }
  // EF-FR-001: Ban ESTIMATE or numeric totalFare when any leg is missing fare
  const missingFare = itinerary.legs.some((l) => l.fare === null || l.fare <= 0)
  if ((missingFare && Number(itinerary.totalFare) > 0) ||
      itinerary.legs.some((l) => l.fareSource === 'ESTIMATE')) {
    findings.push({ code: 'EF-FR-001', severity: 'HARD', action: 'DROP' })
  }
  const hard = findings.some((f) => f.severity === 'HARD')
  return { decision: hard ? 'DROP' : (findings.length ? 'LABEL' : 'PASS'), findings }
}
```

### Sketch B (`CHG-09`): Stratified Hubs + Bounded 3-Leg ML-CSP (`maxTransfers = 2`)
```javascript
// PROPOSED, NOT APPLIED — server/services/multimodalEngine.js
function selectStratifiedHubs(hubCatalog, { hasOriginAp, hasDestAp }) {
  // Tier B airports NEVER compete against rail leg counts (fixes Flight+Flight starvation)
  const airportHubs = [...hubCatalog.values()]
    .filter((h) => h.iataCode && !h.isGateway)
    .sort((a, b) => (b.airportTierScore - a.airportTierScore)).slice(0, 4)
  const railBusHubs = [...hubCatalog.values()]
    .filter((h) => h.railDegree > 0)
    .sort((a, b) => (b.railScore - a.railScore)).slice(0, 6)
  const gatewayHubs = [...hubCatalog.values()].filter((h) => h.isGateway).slice(0, 4)
  return { airportHubs, railBusHubs, gatewayHubs }
}

// Acyclic 3-leg expansion: only visits hubs inside ellipse with cumulative detour <= 1.32
function expandThreeLegPaths(origin, dest, maxTransfers, pools) {
  if (maxTransfers < 2) return []
  const out = []
  for (const h1 of pools.hubs) {
    for (const h2 of pools.hubs) {
      if (h1.code === h2.code || h2.code === origin || h1.code === dest) continue
      // Enforce strict progressive forward geometry & compound epoch checks:
      // wait1 >= mct(l1, l2), wait2 >= mct(l2, l3), detour3(O, h1, h2, D) <= 1.32
      out.push(...connectValidTriple(origin, h1, h2, dest, pools))
    }
  }
  return paretoPruneItineraries(out)
}
```

---

## 3. Recommended Implementation Sequence & Verification Gates (Smallest Safe Steps)

1. **Wave 1 — Stop Leaks & Quota Drain (0 New Paid Plan Needed First):** `CHG-01` (env hygiene) -> `CHG-02` (inner cache & skip unneeded rail hydration) -> `CHG-03` (Error Firewall Front Gate in Shadow Mode first, then Enforce) -> `CHG-04` (Terminal identity / `ERS!=ERN` fix) -> `CHG-06` (`preferredMode` strict filter).
   - *What you get immediately:* Zero misnamed hubs (`"Cochin Airport"` gone), zero cross-mode pollution on `Bus`/`Flight` searches, zero silent quota waste, 100% Error Firewall protection on existing routes.
2. **Wave 2 — Fix Core Data Quality & Production Parity:** `CHG-05` (`DQ-SPD-01` outlier quarantine, fix `129` station coords, commercial halt verifier) + **`CHG-01b` (Persistent GTFS Host vs `.vercelignore`)** + **RailCore Starter (`₹699/mo`)**.
   - *What you get:* Live prod matches local dev with `12.8M` rows, live fares & seat availability appear across splits (`no more missing RailCore fares`).
3. **Wave 3 — New Routing Algorithms One Mode Pair at a Time (`50` Clean Shadow Runs per Gate):**
   - `train+only` + `train+train` (`CHG-08` McRAPTOR + `CHG-10` verified cascades) -> Gate -> Enable.
   - `train+bus` / `bus+train` / `bus+bus` (`CHG-08` bus stand proximity index) -> Gate -> Enable.
   - `flight+only`, `flight+flight`, `train<->flight`, `bus<->flight` (`CHG-07` decoupled Tier-B Airport hubs) -> Gate -> Enable.
   - `3+ legs` (`CHG-09` Bounded ML-CSP + `CHG-11` TOPSIS ranking) -> Gate -> Enable.
4. **Wave 4 — External Commercial Inventory (`SeatSeller` Bus + `Duffel` Live Air + UI Follow-ups `CHG-12`):** Unlock nationwide private bus fares & live air ticketing; tune Low-Network UI threshold cleanly.
