# Design v3 Orchestrator Review Log (Passes 1–7)

> Tracks every multi-agent pass conducted by the Orchestrator and specialist agents (`110` Diagnostic Scientist, `111` Reference Solver Engineer, `112` Error Firewall Architect, `113` Data Quality Scientist, `114` Change Control Manager, `115` Design Red Team, `116` Plain-English Explainer) prior to user approval.

---

## Pass 1 — Experimental Diagnosis (`110` & `113`)
- Built zero-import `tools/diagnostics/data_quality_scan.mjs` (streaming SQLite audit over all `12,875,712` `stop_times` rows, `18` GTFS feeds, `8,999` stations, `147` airports).
- Initial full-table `.all()` OOMed Node 4 GB heap and sequential SQL `GROUP BY` over 12.8M rows timed out at >60s -> refactored to indexed `feed_id` streaming (`14s` runtime).
- Initial `reference_solver.mjs` `OR st1.stop_id` disabled `idx_st_master_trip` SQLite index (`>60s` per hub scan) -> refactored to strict indexed `st1.master_code IN (...)` (`158 ms` per corridor!).
- Configured an isolated timetable-only diagnostic app server (`127.0.0.1:5179`, `RAIL_PROVIDER=timetable`, `FLIGHT_PROVIDER=travelpayouts`, no Upstash mutations) alongside live real-provider queries on `127.0.0.1:5173` (`30` quota cap respected; `35` RailCore daily reserve kept intact) + production checks on `https://travelmate-app-blue.vercel.app`.
- Audited raw `gtfs.db` stop lists, `.env.local` clashes (`10` total config clashes), `.vercelignore`, `raptorEngine.js`, `multimodalEngine.js`, `api/recovery.js`, `gtfsService.js`, `itineraryNormalizer.js`, and `api/_security.js`.

## Pass 2 — Phase 2 Design Authoring (`112`, `113`, `116`)
- Authored `GLOSSARY.md` (evidence tags, Firewall actions, Indian Railways terms).
- Authored `03_CORRECTNESS_SPECIFICATION.md` (`17` `HARD`/`SOFT` D1 predicates, all plain-English-first).
- Authored `04_ERROR_FIREWALL.md` (Master Mermaid flowchart, 8 stage checkpoints, mode-pair failure flow/matrix for all 10 mode pairs, complete `EF-*` Error Catalog, monitoring & shadow mode).
- Authored `05_ADVANCED_ALGORITHMS_AND_MODELS.md` (comparative matrix across 11 routing methods, McRAPTOR + Hub-Indexed ML-CSP + Risk-Adjusted TOPSIS + ML activation gates).
- Authored `06_DATA_CONTRACTS_AND_QUALITY.md` (`DQ-*` ingestion gates, observed phase-1 stats, `.vercelignore` parity rule).
- Authored `07_FUNCTION_SPEC.md` (all 12 modular functions matched 1:1 to predicates & `EF-*` codes).
- Authored `08_VERIFICATION_STRATEGY.md` (differential, property-based, metamorphic, fault injection, golden replay, mutation testing, gated mode-pair rollout).
- Authored `09_WORKED_EXAMPLES.md` (paper simulations for `MAS->JAT`, all 10 mode pairs, and edge cases).
- Authored `10_DATA_AND_PLAN_REQUIREMENTS.md` (verified URLs, free/paid limits on `2026-12-10`, 100/1k/10k call maths).

## Pass 3 — Design Red Team Attack (`115`)
Red Team attempted to break our own Error Firewall specification & `error_firewall_prototype.mjs`:
1. **Attack 1 (`EF-TM-001` Duration-vs-Epoch Contradiction Leak):** Red Team injected a leg departing `23:30 Dec 31`, arriving `00:25 Jan 02` (`dayOffset` wrongly bumped `+2` instead of `+1`), while `durationMin = 55`. Original `error_firewall_prototype.mjs` only checked `arrMs <= depMs` (`1495 > 0`), letting the 24-hour wrong-date leg PASS!
   - **Revision (`Pass 4`):** Added exact span check `Math.abs(((arrMs - depMs) / 60000) - durMin) > 15` to `error_firewall_prototype.mjs` and `04_ERROR_FIREWALL.md`.
2. **Attack 2 (`Same-Train 2-PNR Split` Bypass Spoof):** Original `error_firewall_prototype.mjs` allowed `MCT = 2m` whenever `itinerary.sameTrainNoChange` was truthy, without verifying same vehicle number and same station code!
   - **Revision (`Pass 4`):** Enforced `type === 'same-train-split' && mode === 'train' && prevNum === vNum && prevTo === fCode` before granting `2m` MCT.
3. **Attack 3 (False Positive Risk on Multi-Terminal Flights & City Clusters):** Naive string check `legs[0].fromCode === requestedOrigin` would falsely DROP valid Chennai flights departing **`MAA` (airport)** when searching **`MAS` (rail terminal)** or trains departing **`PER`/`MS`**.
   - **Revision (`Pass 4`):** Specified city-cluster + 60km-airport radius equivalence for `EF-GE-003`, turning intra-city rail swaps (`MAS -> PER/MS`) into explicit **`SOFT LABEL`** terminal notices rather than false `DROP`s.
4. **Attack 4 (Flight+Flight Starvation Blindspot in Current Selector):** Observed `topAirportHubs` only got `<= 4` hubs and shared `slice(0, 6)` with rail hubs `[OBSERVED]`.
   - **Revision (`Pass 4`):** Dedicated `Tier B` pure-airport hub quota independent of rail leg count (`05_ADVANCED_ALGORITHMS_AND_MODELS.md`).
5. **Attack 5 (Adversarial Firewall Mutation Testing Catch — `DEL -> PUNE -> MAS` Slipthrough):** Running `tools/diagnostics/test_firewall_mutations.mjs` (`11` test cases) revealed that pure detour-ellipse check `ratio > 1.28` failed to block **`Delhi (NDLS) -> Pune (PUNE) -> Chennai (MAS)`** because haversine `ratio = 1.187 < 1.28`, even though Pune lies **485 km off-axis (`crossTrackKm`)**!
   - **Revision (`Pass 4` Verified):** Added explicit perpendicular cross-track guard (`dOD > 250 && crossTrackKm > max(120, 0.22 * dOD)`) to `tools/diagnostics/error_firewall_prototype.mjs`, `03_CORRECTNESS_SPECIFICATION.md` (`P-GEO-01`), and `04_ERROR_FIREWALL.md` (`EF-GE-001`). Re-ran `test_firewall_mutations.mjs`: **11/11 assertions passing** (`Clean Ref PASS []`, all bad mutations `DROP`, `Bus+Train null fare` `LABEL`).
6. **Attack 6 (Pass 6 Pre-Audit Catch — Function & Error-Code Bijection):** Cross-script found `4` upstream stage `EF-*` codes missing from `03_CORRECTNESS_SPECIFICATION.md` and `7` stage handler aliases in `04_ERROR_FIREWALL.md` differing from `07_FUNCTION_SPEC.md`. Unified 100% (`21/21` `EF-*` bijection + `12/12` function match across `04`, `07`, `11`).

## Passes 5, 6 & 7 — Final Empirical Integration, Worked Simulation & Traceability Sign-Off
- **Pass 5 (Worked Simulations & Adversarial Checks):** Simulated all `15` worked scenarios in `09_WORKED_EXAMPLES.md` (incl. `MAS->JAT 2026-12-31`, `ERS->ERN` airport lie, all 10 mode combinations including `3+ legs CAPE->SML`, provider failures, missing halt data, missing leg fares, midnight rollovers) AND executed `11/11` adversarial tests in `tools/diagnostics/test_firewall_mutations.mjs` cleanly (`0` failures).
- **Pass 6 (100% Symbol & Schema Bijection Audit):**
  - `21 / 21` `EF-*` error codes matched identically between `03_CORRECTNESS_SPECIFICATION.md` and `04_ERROR_FIREWALL.md` (`missingIn3: []`, `missingIn4: []`, `ef7MissingFrom4: []`).
  - `12 / 12` canonical function names (`resolveTravelInput` .. `recordFirewallTelemetry`) matched across `04_ERROR_FIREWALL.md`, `07_FUNCTION_SPEC.md`, and `11_CHANGE_PROPOSAL.md` (`100%` true).
  - Checked all internal markdown links (`0` broken links after `02_ROOT_CAUSES.md` creation), evidence tags (`[OBSERVED]`/`[DOCUMENTED]`/`[INFERRED]`/`[REPORTED]`/`[UNKNOWN]`), and `"ILLUSTRATIVE, NOT REAL DATA"` notices.
- **Pass 7 (Final End-to-End Traceability Review):** Confirmed all **9 Ranked Root Causes (`02_ROOT_CAUSES.md`)**, **all `1,328` HARD drops & `3,012` SOFT labels (`01_DIAGNOSIS.md`)**, and **`18` concrete Phase 1 real cases (`12_BEFORE_AFTER.md`)** map 1-to-1 to named **`CHG-01` .. `CHG-14`**, **`EF-*` detectors**, and **named verification tests (`08_VERIFICATION_STRATEGY.md`)**, with **`0` product files touched** (`git status` verified).
