# 04 — The Error Firewall Architecture & Flowcharts (Design D2)

> **Core Guarantee:** Every candidate itinerary passes through deterministic verification checkpoints before anything reaches the screen. **ZERO itineraries that fail a HARD predicate ever reach the UI.** Unconfirmed limits or partial prices are **always** visibly `LABEL`led; silent fallbacks are banned.

---

## 1. Plain-English Walkthrough of the Master Error Firewall

1. **Purpose:** Act as a strict airport-security checkpoint between raw travel APIs/databases and the user's screen so broken dates, fake fares, wrong hubs, missing train numbers, and impossible transfers get caught before the user sees them.
2. **Everyday Analogy:** A food-safety inspector checking ingredients, expiration dates, allergy warnings, and exact prices on the receipt before a waiter is allowed to carry any tray out of the kitchen.
3. **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Search `KYJ -> VSKP` returns a `Train+Train` transfer (`ERS -> ERN`) whose hub name got stamped `"Cochin International Airport"` and `sameTerminal = true` while Leg 2 has `fare = null` (`[OBSERVED]` screenshot 2). Stage 5 (`Transfer Gate`) catches `EF-GE-002` (`"Airport"` name on rail-rail swap + different station codes `ERS != ERN`) -> **`DROP`**! Meanwhile, a valid `Rail + Bus` route with missing STU bus price passes all HARD gates -> Stage 6 attaches **`LABEL EF-FR-002`** (`"Schedule verified; Bus fare check on RTC"`).
4. **What goes wrong without it:** Old templates, misnamed transfer banners, midnight date bugs, and unlabelled WL trains reach users silently (`[OBSERVED]` across Phase 1 & screenshots 1–2).
5. **Pipeline Position:** Surrounds Stages 1–8 cleanly, culminating in a strict pre-UI **`evaluateItineraryFirewall()`** barrier directly before HTTP JSON serialization and React rendering.

---

## 2. Master Error Firewall Flowchart

```mermaid
flowchart TD
    U["User Query: From, To, Date, Mode, Urgency, Pax (reqId assigned)"] --> S1{"Stage 1: Input & Resolution Gate"}
    S1 -- "Ambiguous city / unresolved stop" --> ASK["ASK-THE-USER: Disambiguation Prompt (EF-IN-001)"]
    S1 -- "Past date < Today IST" --> FAIL1["DROP + HONEST EMPTY (EF-BK-001)"]
    S1 -- "Valid canonical O/D + Date" --> S2{"Stage 2: Provider Fetch & Raw Schema Gate"}

    S2 -- "429 Quota / 502 / Timeout / HTML (all sources down)" --> FAIL2["HONEST FAILURE / STALE ONLY IF LABELLED (EF-PV-001/002)"]
    S2 -- "JSON schema valid + Provenance tagged" --> S3{"Stage 3: Data Contract & Quality Gate"}

    S3 -- "Speed > mode bound / backward hop / pickup_type=1" --> S3D["DROP CORRUPT EDGE (EF-DQ-001 / EF-TR-002)"]
    S3 -- "Expired calendar window (pattern only)" --> S3L["REPAIR/TAG PATTERN_ONLY + LABEL (EF-PR-002)"]
    S3 -- "Clean normalized graph & legs" --> S4{"Stage 4: Leg Verification Gate"}

    S4 -- "Missing vehicleNo / wrong origin running day" --> S4D["DROP LEG (EF-TR-001 / EF-TR-003)"]
    S4 -- "Synthetic ESTIMATE fare" --> S4F["DROP / STRIP FAKE FARE (EF-FR-001)"]
    S4 -- "Valid verified legs" --> S5{"Stage 5: Mode Composition & Transfer Gate"}

    S5 -- "Cycle / detour > bound / MCT fail / terminal swap lie / ground > 45km" --> S5D["DROP COMBINATION (EF-GE-001/002, EF-TM-001/002)"]
    S5 -- "Train>300km -> Flight <4h (or <6h unprotected)" --> S5L["LABEL HIGH DELAY RISK (EF-TM-003)"]
    S5 -- "Deterministic missing totalDur from verified epochs" --> S5R["REPAIR totalDurationMin cleanly"]
    S5 -- "Valid candidate itineraries" --> S6{"Stage 6: Fare & Status Assembly"}

    S6 -- "Partial totalFare with null leg" --> S6D["DROP SYNTHETIC TOTAL (EF-FR-001)"]
    S6 -- "Leg fare null (Bus/schedule) or Cached Affiliate" --> S6L["LABEL PARTIAL PRICE / AFFILIATE (EF-FR-002, EF-PR-002)"]
    S6 -- "Full valid fares + status" --> S7{"Stage 7: Final D1 Predicate Firewall + Mode Filter"}

    S7 -- "Wrong preferredMode / Duplicate / Fails any HARD D1" --> S7D["DROP + Log ErrorCode + Metric++"]
    S7 -- "Waitlist / Unverified rail status" --> S7L["SUPPRESS OR DEMOTE WITH SOFT LABEL (EF-AV-002)"]
    S7 -- "0 Passing Itineraries Remaining" --> EMP["VALID EMPTY + Real Nearby Date / Gateway Alternatives"]
    S7 -- ">= 1 Clean Pass/Label/Repair Itineraries" --> S8["Stage 8: Rank (Confirmation Tier + TOPSIS) -> Explain + Render UI"]
```

---

## 3. Stage-by-Stage Checkpoints (`Stage 1` to `Stage 8`)

| Stage | Module Owner | Checks Run | Possible Outcomes | Telemetry Logged (`reqId` tagged) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Input & Resolution** | `resolveTravelInput()` | Non-empty O/D, valid `YYYY-MM-DD >= todayIST`, >60d ARP check (`EF-BK-001`), exact code vs ambiguous city match (`EF-IN-001`) | `PASS`, `ASK-THE-USER`, `DROP` | `reqId`, raw O/D strings, resolved cluster IDs, resolution source |
| **2. Provider Response** | `fetchAndFuseProviders()` | HTTP status, JSON content-type (rejects HTML `[OBSERVED]` RailKit `EF-PV-001`), payload schema validation, freshness TTL & `dataAgeMs` (`EF-PR-002`), quota headroom | `PASS`, `LABEL` (cached/stale), `DROP` (malformed) | `reqId`, `providerId`, `httpStatus`, `dataAgeMs`, `errorClass` |
| **3. Data Contract & Quality** | `loadVerifiedSnapshot()` | Mandatory fields non-empty, IST epoch parseable, rail speed `<=180 km/h`, bus `<=120 km/h` (`EF-DQ-001`), halt flag `!= 1` | `PASS`, `LABEL` (`PATTERN_ONLY`), `DROP` | `reqId`, quarantined edge count, expired trip count |
| **4. Leg Generation** | `findDirectAndMcRaptorLegs()` | Origin-date subtraction (`depDate - dayOffset`), commercial halt confirmation (`EF-TR-002`), class valid for train type (`EF-AV-001`), ban `fareSource='ESTIMATE'` (`EF-FR-001`) | `PASS`, `LABEL`, `DROP` | `reqId`, rejected legs by `EF-TR-*` |
| **5. Transfer & Assembly** | `composeModeGraphMlCsp()`, `checkLegAndTransferContracts()`, `predictTransferDelayRisk()` | Strict forward epoch `waitMin >= MCT` (`EF-TM-002`), midnight rollover (+1d `EF-TM-001`), corridor detour (`EF-GE-001`), rail-rail airport-name ban (`EF-GE-002`), `sameTerminal` integrity, `>45km` cap, cycle ban, `Train->Flight` risk (`EF-TM-003`) | `PASS`, `REPAIR` (exact duration diff), `LABEL`, `DROP` | `reqId`, mode pair counts, dropped pair reason |
| **6. Fare Assembly** | `assembleStrictPricing()` | Sum ONLY verified real INR fares (`EF-FR-001`), set `totalFare = null` if ANY leg missing fare, attach explicit partial-price label (`EF-FR-002`) | `PASS`, `REPAIR` (null out synthetic partial total), `LABEL`, `DROP` | `reqId`, missing-fare leg ratios per mode |
| **7. Final Pre-UI Firewall & Filter** | `runFinalErrorFirewall()`, `recordFirewallTelemetry()` | Enforces ALL `20` D1 predicates (`P-INP-01` .. `P-MOD-01`), `preferredMode` strict filter (`EF-MD-001`), global dedup (`EF-DUP-001`), status gate (`EF-AV-002`) | `PASS`, `LABEL`, `DROP` | `reqId`, `firewallDropsByCode`, `firewallLabelsByCode`, `falsePositiveShadowFlag` |
| **8. Explanation, Rank & Render** | `rankSafeMultiCriteria()`, `explainAndFormatResponse()` | Attach honest transfer guide, separate-ticket warning, deep links matched to exact `fromCode`/`toCode`/`date`, confirmation tier + TOPSIS | `RESULTS`, `PARTIAL_LABELLED`, `VALID_EMPTY_WITH_ALTERNATIVES`, `HONEST_FAILURE` | `reqId`, rendered count, confirmation tier distribution |

---

## 4. Mode-Pair Specific Failure Flowcharts & Check Matrices (All 10 Mode Combinations)

### Diagram A: Core Failure Interception Across Cross-Modal Chains
```mermaid
flowchart LR
    PAIR["Pair Router"] --> TT["Train+Train"]
    PAIR --> TF["Train<->Flight"]
    PAIR --> TB["Bus<->Train / Bus+Bus"]
    PAIR --> FF["Flight+Flight / Bus<->Flight"]
    PAIR --> L3["3+ Legs (ML-CSP)"]

    TT --> C_TT["Check commercial halt, origin day-offset, ERS vs ERN sameTerminal=false, ban 'Airport' label"]
    TF --> C_TF["Check Rail->Air MCT>=180m, station-to-IATA road <=45km, HIGH delay financial-loss label, cached affiliate"]
    TB --> C_TB["Check GTFS bus stand vs rail station gap >=60m, missing STU fare label, expired/unverified timetable"]
    FF --> C_FF["Check decoupled Airport Hub budget (no rail starvation), separate-PNR baggage 180m MCT, 240km end-cap gateway"]
    L3 --> C_L3["Check acyclic visitedNodes, strict monotonic epoch chain across all 3 legs, no null-total partial sum"]
```

### Complete Mode-Pair Error Specification Table

| Mode Pair | Specific High-Risk Failures | Mandatory Firewall Checks Applied | Automatic Action if Triggered |
| :--- | :--- | :--- | :--- |
| **1. `train+train`** | (a) Transfer at non-commercial/technical halt; (b) Wrong running day (`dayOffset` not subtracted on leg 2); (c) `ERS -> ERN` or `NDLS -> NZM` tagged `sameTerminal=true` or `"Cochin International Airport"` (`[OBSERVED]`); (d) Midnight arrival spillover (`depDate` off by 1d); (e) Stale 2016 `TIMETABLE` left beside live legs; (f) `RLWL`/`PQWL` disguised or backtracking feeder (`SMBX -> JAT` `[OBSERVED]`). | `EF-TR-002`, `EF-TR-003`, `EF-TM-001`, `EF-TM-002`, `EF-GE-001`, `EF-GE-002`, `EF-PR-001/002`, `EF-FR-001` | `DROP` broken/misnamed/non-commercial transfers; `LABEL` `TIMETABLE_2016` / `UNVERIFIED` fares. |
| **2. `train+bus`** | (a) Train late arriving at rail station vs STU bus departing another bus stand across town (`>15km`) with `<90m` slack; (b) STU bus schedule has `fare: null` (`[OBSERVED]`) wrongly totalled; (c) Intercity route lacks SeatSeller/B2B private bus coverage (only urban GTFS matched wrongly by substring `[OBSERVED]` e.g. city stop named after distant town); (d) Bus overnight rollover. | `EF-GE-002`, `EF-TM-001/002` (MCT 60m/90m), `EF-FR-001/002`, `EF-DQ-001` (city radius stop filter `<= 15km`) | `DROP` out-of-city substring match bus stops or `<90m` cross-terminal transfers; `LABEL` unpriced STU bus leg. |
| **3. `train+flight`** | (a) Indian train delayed 2–4h causing 100% forfeiture of non-refundable air ticket on separate PNR; (b) Station-to-airport road transfer (`>45km` or `<180m` total slack including check-in closure & security); (c) Gateway airport beyond corridor ellipse (`>1.28` detour); (d) Travelpayouts cached airfare treated as guaranteed live seat. | `EF-TM-002` (`MCT >= 180m`), `EF-TM-003` (`HIGH` delay risk warning on >300km rail), `EF-GE-001` (`<= 45km` road transfer), `EF-PR-002` (`CACHED_AFFILIATE`), `EF-FR-001` | `DROP` `<180m` buffer or `>45km` ground leg; `LABEL` high delay/financial loss + cached affiliate airfare. |
| **4. `bus+train`** | (a) Bus stop in suburban city feed (`BMTC`/`MTC`/`DTC`) confused with intercity bus terminal; (b) Highway traffic delay (`Bus > 2h`) into `<60m` train slack; (c) Bus GTFS frequency / untimed `--:--` stop (`[OBSERVED]`); (d) Bus arriving after midnight failing `+1d` rollover to morning train. | `EF-TR-001` (ban `--:--`), `EF-TM-001`, `EF-TM-002` (`MCT >= 90m` cross-stand), `EF-TR-003` (train origin-day check), `EF-FR-002` | `DROP` untimed bus rows / `<90m` cross-terminal gap; `LABEL` missing STU bus price. |
| **5. `bus+bus`** | (a) Two city urban buses chained into absurd `50-stop` cross-state illusion; (b) Zero duration GTFS segment corruption (`dtSec === 0` `[OBSERVED]`, `13,518` MAD speed outliers); (c) Both legs `fare: null` showing synthetic ₹ total; (d) Bus stand mismatch (`MGBS` vs `JBS` vs `Uppal`). | `EF-DQ-001` (bus speed `<=120 km/h`, `dt > 0`), `EF-TM-002` (30m/60m MCT), `EF-GE-001` (urban feed intercity filter), `EF-FR-001/002` | `DROP` corrupt GTFS edge (`dtSec <= 0` or `>120 km/h`) or fake fare; `LABEL` schedule-only STU feeds. |
| **6. `bus+flight`** | (a) Bus drop-off far from airport terminal (`>45km` or highway toll without airport shuttle); (b) Missing airport check-in buffer (`<180m` total slack); (c) Uncovered intercity bus corridor leaving `0` options (`HONEST_EMPTY`). | `EF-TM-002` (`MCT >= 180m`), `EF-GE-001` (`<= 45km`), `EF-PR-002` (`CACHED_AFFILIATE`), `EF-FR-002` | `DROP` insufficient airport buffer; `LABEL` separate-ticket baggage & missing bus fare. |
| **7. `flight+train`** | (a) Baggage claim + airport exit (`90–150m`) + road ride to railway station under-estimated (`<120m` same-city / `<150m` >15km); (b) Same-day vs next-day train running-day error after late evening landing (`23:10` flight landing -> `01:20` train MUST check `depDate + 1` origin-day!); (c) Airport IATA wrongly shown on rail deep-link. | `EF-TM-002` (`>= 120m/150m`), `EF-TM-001` (post-landing rollover), `EF-TR-003`, `EF-GE-002`, `EF-FR-001` | `DROP` tight post-flight rail buffer (`<120m`); `LABEL` unbundled baggage reclaim warning. |
| **8. `flight+bus`** | (a) Late-night flight arriving after last STU bus departure (`Rollover -> missing next morning`); (b) Sub-60m airport-exit to bus-stand transfer; (c) Arrival time `"Check airline"` / estimated duration without verified landing date. | `EF-TR-001`, `EF-TM-001`, `EF-TM-002` (`>= 90m/120m`), `EF-FR-002` | `DROP` missing arrival timestamps or `<90m` MCT; `LABEL` missing STU fare. |
| **9. `flight+flight`** | (a) Hub starvation by rail-biased scorer causing `0` results (`[OBSERVED]` bug!); (b) Separate unbundled airlines (`IndiGo -> Air India Express`) needing baggage re-check & terminal change (`DEL T1 <-> T3`, `BOM T1 <-> T2`) treated with `60m` MCT (`>= 180m` required for unbundled self-transfer!); (c) `Skyscanner` `429` silently dropping to `Duffel SANDBOX_TEST` in UI without explicit ban/label (`EF-PR-001`). | **Fix hub pool starvation**; `EF-TM-002` (`>= 90m` same-terminal or `>= 180m` separate self-transfer), `EF-PR-001` (BAN `SANDBOX_TEST` in prod UI!), `EF-PR-002` (`CACHED_AFFILIATE` age) | `DROP` `SANDBOX_TEST` in prod or `<180m` separate-ticket cross-terminal transfer; `LABEL` Travelpayouts 48h cached fare + self-transfer baggage reclaim. |
| **10. `3+ legs` (`maxTransfers >= 2`)** | (a) Currently **0% generated** (`[OBSERVED]` `multimodalEngine.js` hardcoded 2 legs); (b) Combinatorial cycles (`A -> B -> A -> C`); (c) Cascading lateness across 2 unprotected transfers; (d) Partial numeric sum omitting 3rd leg fare; (e) Absurd cumulative detour (`d1+d2+d3 > 1.32 * dOD`). | `EF-GE-001` (acyclic `visitedNodes` + cumulative corridor bound `<= 1.32`), `EF-TM-001/002` on BOTH transfer links `(1->2)` and `(2->3)`, `EF-FR-001` across all 3+ legs, `EF-TM-003` compound risk score `1 - (1-p1)*(1-p2)` | `DROP` cycles, double backtracks, incomplete sums, or either failed MCT; `LABEL` compound separate-PNR delay exposure. |

---

## 5. Error Catalog (`EF-*` Rules Matched 1-to-1 to Functions & Tests)

> *Every rule's 5-part plain-English explanation (purpose, analogy, tiny illustrative example, failure mode if omitted, pipeline stage) is authored alongside its exact predicate in [`03_CORRECTNESS_SPECIFICATION.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/03_CORRECTNESS_SPECIFICATION.md).*

| Code | Name & Description | Detector Predicate (Exact Logic) | Severity & Action | Honest User Message | Logged Fields | Proof Test ID |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`EF-IN-001`** | Ambiguous or Unresolved Station/Airport | `resolvedCodes.length === 0` OR multiple equally scored unrelated cities | `SOFT/GATE` `ASK-THE-USER` | `"We found multiple stations matching '<text>'. Please choose one:"` | `reqId, rawInput, candidateMatches` | `T-INPUT-01` |
| **`EF-BK-001`** | Past Departure Date or Out-of-ARP Window | `depDate < todayIST` (`HARD`) OR `daysAhead(depDate) > 60` (`SOFT`) | `HARD` `DROP` (past) / `SOFT` `LABEL` (>60d) | Past: `"Departure date has passed."` / >60d: `"Outside 60-day IRCTC booking window; schedules shown, booking opens later."` | `reqId, depDate, todayIST, daysAhead` | `T-PRED-BK01` |
| **`EF-PV-001`** | Provider HTTP/Parse/HTML Malformed Error | `!res.ok` OR HTML returned on JSON endpoint (`RailKit [OBSERVED]`) OR invalid schema | `HARD` `DROP` (candidate provider payload) | If all providers fail: `"Live provider temporarily unreachable. No unverified bookings shown."` | `reqId, providerId, httpStatus, contentType` | `T-FAULT-PV01` |
| **`EF-PV-002`** | Provider Quota Exhausted / Silent Fallback Blocked | `quotaRemaining <= 0` OR `429 RATE_LIMITED`; blocks fallback disguise | `HARD` on disguise / `LABEL` on honest degradation | `"Live <mode> quota exhausted; showing verified static timetable schedules only (no live seats/prices)."` | `reqId, providerId, quotaRemaining, degradedTo` | `T-FAULT-PV02` |
| **`EF-DQ-001`** | Data Quality / Impossible Physics Outlier | `dtMin <= 0` OR `speedKmh > maxModeSpeed` (`180` rail, `120` bus) OR bad coords `[5..38, 67..98]` | `HARD` `DROP` (corrupt edge/stop) | Hidden cleanly at ingestion/stage 3; user never sees `564 km/h` teleport legs. | `reqId, feedId, tripId, speedKmh, dtMin` | `T-DQ-01` |
| **`EF-PR-001`** | Missing, Estimated, or Sandbox Provenance in Prod | `!provenance` OR `provenance === 'ESTIMATE'` OR (`isProd && provenance === 'SANDBOX_TEST'`) | `HARD` `DROP` (note: legacy `TIMETABLE` flagged `SOFT LABEL`) | Sandbox/estimate dropped silently; legacy 2016 fallback shows `"Legacy static schedule — verify live running status"` | `reqId, legIdx, vehicleId, provenance` | `T-PRED-PR01` |
| **`EF-PR-002`** | Stale / Cached / Expired Feed Data | `isLiveStatus && ageMs > TTL` (`HARD`) OR `calEndDate < travelYmd` OR `provenance === 'CACHED_AFFILIATE'` (`SOFT`) | `HARD` `DROP` (stale seat count) / `SOFT` `LABEL` (affiliate/pattern) | `"Cached flight insight / unconfirmed seasonal train pattern — confirm final availability before payment."` | `reqId, providerId, dataAgeMs, calEndDate` | `T-PRED-PR02` |
| **`EF-TR-001`** | Missing Vehicle ID, Stop Code, or Invalid Stop Order | `!vNum \|\| !fromCode \|\| !toCode \|\| stopSeqFrom >= stopSeqTo` | `HARD` `DROP` | Hidden cleanly; prevents blank-name train cards. | `reqId, legIdx, rawSummary` | `T-PRED-TR01` |
| **`EF-TR-002`** | Non-Commercial Halt or Unconfirmed Stop Pair | `pickupType === 1 \|\| dropOffType === 1 \|\| !stopPairExists` (`HARD` on static/verified; `SOFT LABEL` if API differs and GTFS unflagged) | `HARD` `DROP` / `SOFT` `LABEL` | If dropped, excluded; if unconfirmed in GTFS halt DB: `"Verify commercial halt eligibility on IRCTC."` | `reqId, trainNo, fromCode, toCode, pickupType, dropOffType` | `T-PRED-TR02` |
| **`EF-TR-003`** | Non-Running Day (`originDate` mismatch) | `!isActiveCalendarOrLiveDay(serviceId, depDate - depDayOffset)` | `HARD` `DROP` (on static/GTFS) / `SOFT` `LABEL` (on live divergence) | Excluded from results if train does not operate on shifted origin date. | `reqId, trainNo, depDate, dayOff, originYmd` | `T-PRED-TR03` |
| **`EF-TM-001`** | Non-Monotonic Timestamps or Broken Midnight Rollover | `!depMs \|\| !arrMs \|\| arrMs <= depMs \|\| leg[i+1].depMs <= leg[i].arrMs` | `HARD` `DROP` | Hidden cleanly (or deterministic `REPAIR` ONLY if `depMs` + verified `durMin` exist; dropped if conflicting dates). | `reqId, legIdx, depIso, arrIso` | `T-PRED-TM01` |
| **`EF-TM-002`** | Violated Mode-Pair MCT or Insufficient Transit Time | `waitMin < max(modePairMct, groundTransitMin + 25)` OR `waitMin > maxAllowedWait` | `HARD` `DROP` | Hidden cleanly from feasible routes. | `reqId, pair, waitMin, reqMct, groundMin` | `T-PRED-TM02` |
| **`EF-TM-003`** | Unlabeled High Delay / Financial Forfeiture Risk | `leg[i].mode === 'Train' && distKm > 300 && leg[i+1].mode === 'Flight' && risk !== 'HIGH'` | `SOFT` `LABEL` | `"HIGH DELAY RISK: Unprotected Train-to-Flight transfer — train delays can forfeit flight ticket."` | `reqId, waitMin, leg1DistKm, riskProb` | `T-PRED-TM03` |
| **`EF-FR-001`** | Fabricated Estimate Fare or Partial Numeric `totalFare` | `fareSource === 'ESTIMATE'` OR (`hasNullLegFare && Number(totalFare) > 0`) | `HARD` `DROP` (`REPAIR` allowed to null `totalFare` at Stage 6 before Stage 7!) | Never shows invented fare; missing leg shows `"Fare Unavailable"`. | `reqId, totalFare, legFares, fareSources` | `T-PRED-FR01` |
| **`EF-FR-002`** | Missing Partial Fare (Schedule-Only STU Bus or Unfetched Rail) | `leg.fare === null \|\| leg.fare <= 0` | `SOFT` `LABEL` | `"Schedule verified; <Mode> fare unavailable — check operator/IRCTC before booking."` | `reqId, legIdx, mode` | `T-PRED-FR02` |
| **`EF-GE-001`** | Corridor Detour Violation, Cycle, or Excessive Ground Hop | `detourRatio > alpha` OR `(dOD > 250 && crossTrackKm > max(120, 0.22 * dOD))` OR `groundTransferKm > 45` OR `visitedNodes.includes(tCode)` | `HARD` `DROP` | Excluded cleanly (prevents Pune detour on Delhi-Chennai and cycles). | `reqId, hubCode, detourRatio, crossTrackKm, groundKm, cycleNode` | `T-PRED-GE01` |
| **`EF-GE-002`** | Terminal/Airport Identity Mislabeling or `sameTerminal` Lie | `(bothTrain && /airport/i.test(hubName)) \|\| (sameTerminal && l1.toCode !== l2.fromCode)` | `HARD` `DROP` (`REPAIR` forbidden once mismatched — fix upstream builder, Firewall DROPs any leak!) | Hidden cleanly so users never see airport names on train-train swaps. | `reqId, hubName, l1To, l2From, sameTerm` | `T-PRED-GE02` |
| **`EF-GE-003`** | Unlabelled Endpoint Mismatch / Quota Extension Violation | `firstFrom !~ O` OR `lastTo !~ D` (outside city group & not explicitly `quota-extension` with legal notice) | `HARD` `DROP` (if unlabelled) / `SOFT` `LABEL` (city-group terminal swap e.g. `MAS -> MS`) | City swap: `"Departs from nearby city terminal <PER/MS>, not <MAS>."` | `reqId, reqO, reqD, actualO, actualD, type` | `T-PRED-GE03` |
| **`EF-AV-001`** | Invalid Coach Class for Train Type | `selectedClass` incompatible with train equipment (e.g. `SL` on Shatabdi/Vande Bharat) | `HARD` `DROP` / `REPAIR` to valid default class if verified | Excluded / switched to valid chair-car class (`CC`/`EC`). | `reqId, trainNo, trainType, badClass` | `T-PRED-AV01` |
| **`EF-AV-002`** | Waitlisted / Unverified Rail Status Not Labelled | `status in [WL, REGRET, UNAVAILABLE]` lacking explicit warning or mixed above `CNF` | `SOFT` `LABEL` (strict rank demotion) | `"Waitlisted / Unverified seats — check live IRCTC status before splitting."` | `reqId, trainNo, statusText` | `T-PRED-AV02` |
| **`EF-DUP-001`** | Duplicate Itinerary Signature | Identical normalized `(legs[].vehicleId, legs[].from, legs[].to, legs[].depDate)` seen earlier | `HARD` `DROP` | Removed silently before display. | `reqId, signature` | `T-PRED-DUP01` |
| **`EF-MD-001`** | Mode Filter Contradiction | `preferredMode in [Train,Bus,Flight]` AND `legs.some(l => l.mode !== preferredMode)` | `HARD` `DROP` | Filtered cleanly; shows empty+alternatives if requested single mode has 0 runs. | `reqId, preferredMode, legModes` | `T-PRED-MD01` |

---

## 6. User-Facing Outcome Contracts & Shadow Monitoring

### Four Allowed User-Facing Outcomes
1. **Verified Results (`PASS`):** Clear cards with exact station codes, rolling IST dates, real fares, confirmation tier, and booking links.
2. **Partial Results with Visible Limits (`LABEL`):** Schedule-verified legs shown ONLY with unmistakable color badges (`"Estimated/Cached Airfare"`, `"STU Bus — Verify Fare on APSRTC"`, `"High Delay Risk: Separate PNR"`).
3. **Valid Empty Result with Real Alternatives (`VALID_EMPTY`):** Zero matching itineraries after strict Firewall pruning -> displays **"No valid direct or verified transfer routes found on `<date>`"**, plus **real verified +/-1 day alternatives** (`findAlternateGtfsDates`) or nearby railhead/airport suggestions — NEVER fakes a bus or waitlist!
4. **Honest Provider Failure (`HONEST_FAILURE`):** All live sources failed/exhausted -> displays transparent banner explaining *which* mode data source failed and offering static schedule fallback ONLY if opted-in or visibly badged.

### Production Monitoring & Shadow Mode Rollout
- Increment counters in Prometheus/Upstash metrics per `EF-*` code & mode pair: `firewall_drops_total{code, mode_pair}`, `firewall_labels_total{code, mode_pair}`.
- **Alert Triggers:** Any `EF-GE-002` or `EF-FR-001` spike (`> 1%` of candidate assemblies) triggers immediate Pager/Slack warning indicating upstream builder regression; `EF-PV-002 > 10%` alerts quota exhaustion!
- **Shadow Mode:** During Phase 4 rollout, both **Old Router** and **New Engine + Firewall** run on incoming queries (Async mirror without blocking response initially); logs record exact diffs (`diff_dropped_by_new`, `diff_new_directs_found`, `diff_false_positive_suspects`) before flipping feature flags per mode pair.
