# TASK_BOARD: Train Search Accuracy, Complete Schema & System-Wide Coverage (`fix/train-accuracy`)

**Orchestrator:** Agent `00` (CTO) | **Date:** 8 December 2026 | **Branch:** `fix/train-accuracy`  
**Phase Status:** **WAVES 1–5 COMPLETE ON `fix/train-accuracy` — RELEASE GATEKEEPER: `GO` FOR BRANCH MERGE / `CONDITIONAL NO-GO` FOR PROD DEPLOY PENDING PRE-EXISTING `npm audit` `react-router-dom` UPGRADE & `DATA_GAPS.md` REVIEW**  
**Reports:** [`FAILURES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/FAILURES.md) · [`ROOT_CAUSES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/ROOT_CAUSES.md) · [`STATION_COVERAGE.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/STATION_COVERAGE.md) · [`DATA_GAPS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/DATA_GAPS.md) · [`CHECKLIST.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/CHECKLIST.md)

---

## Completed Waves (Approved & Verified on `fix/train-accuracy`)

### Wave 1 — Station Master Cleanliness, Multi-Station Resolution & RouteMap (`T2`, `T3`, Root Causes `d`)
- [x] **W1.1 Fix `"India (CODE)"` & legacy station data (`shared/data/stations.json`, `data/processed/stations.json`, `api/trains/station-search.js`, `StationAutocomplete.jsx`):** Synced all `8,999` stations cleanly (`KYJ` -> `Kayankulam, Kerala`), ensured GTFS station stops carry canonical `city`/`state`, and added `suppressNextFocusRef` in `StationAutocomplete.jsx` so Mobile Chrome/WebKit dropdowns do not re-open on selection.
- [x] **W1.2 Fix 2–6 letter city bug, 1-letter codes & multi-station expansion (`api/trains/_rapidapiRail.js`, `shared/utils/stationResolver.js`, `api/trains/search.js`):** Prioritized `city_groups.json` & `station_aliases.json` (`MGS->DDU`, `ALD->PRYJ`, `HBJ->RKMP`) before regex matching, updated station code regex `{1,6}` to support 1-letter junctions (`R`, `G`, `J`), recovered HTML-sanitized trailing codes (`"India KYJ"`), and expanded multi-station city queries across top terminals.
- [x] **W1.3 Isolate GTFS rail mode (`server/services/gtfsService.js`):** Gated `12 km` spatial bus-stop matching away from `mode === 'rail'` and raised the SQL candidate window (`Math.max(limit * 8, 1200)`) so afternoon/evening corridor & suburban trains are not truncated prior to weekday filtering.
- [x] **W1.4 Fix `RouteMap.jsx` Delhi–Mumbai fallback (`src/utils/routeMapResolver.js`, `src/components/RouteMap.jsx`):** Resolves all `8,999` station coordinates directly so `Kayankulam (KYJ) -> Rajahmundry (RJY)` renders its true South-East rail corridor cleanly.

### Wave 2 — Canonical Schema, Normalization, Dates, Fares & Availability (`T1`, `T3`, `T4`, `T5`, Root Causes `b, c, e, f, g, h, i`)
- [x] **W2.1 Fix `class_code` / `classCode` mapping & `"General / Unreserved"` (`server/services/trainClassCatalog.js`):** Reads `class_code || classCode || classType || code` without collapsing classes onto `'3A'`, added `GN`, preserving exact per-class fares (`SL ₹620`, `3E ₹1500`, `3A ₹1605`, `2A ₹2290`).
- [x] **W2.2 True Provenance & Zero Guessed Fares (`Rule 4`, `trainClassCatalog.js`):** Disabled distance-slab `ESTIMATE` guessing on direct `/api/trains/search` (`includeEstimatedFares: false` -> `"Not available from our sources"`), and added Indian Railways fare-band validation (`validateIndianRailFareBand`).
- [x] **W2.3 Per-Class & Per-Quota Availability (`T5`, `railAdapter.js`, `api/_cache.js`):** Passed `class`, `quota`, `date` to `irctc-pnr-status /fare`, added `quota` & normalized `classCode` to `trains_search_v5` cache keys, and excluded upstream errors from caching (`_skipCache`).
- [x] **W2.4 Complete Schema, Boarding-Relative Dates, Running Days & Fusion (`T1`, `T2`, `T3`, `i`):** Subtracted boarding `dep_day_offset`, emitted boarding-relative dates & `+Nd` markers, fixed `parseDurationMinutes` multi-day durations, filtered `RailRadar` by true running day, preserved full `trainOrigin`/`trainDestination` & `stopsBetween`, and fused sources strictly by normalized 5-digit `trainNumber` + date.

### Wave 3 — 3-State Honest Error/Empty UX, Date Guards, AI Grounding & UI Polish (`T6`, `T7`)
- [x] **W3.1 Strict 3-State Outcome Separation (`api/trains/search.js`, `LiveResultsPanel.jsx`, `api/assistant.js`, `Planner.jsx`):** Rejected past dates (`400 PAST_DATE`), surfaced `>60d` ARP notices, classified `{status: false, data: []}` as upstream failure, rendered degraded timetable + retry banners with `requestId`, gated client `generateMultimodalRoutes` fallback to `Multimodal` mode only, and added real `alternateDates` hints on `EMPTY_VALID`.
- [x] **W3.2 Fix UI & CSS Overlap (`src/index.css`, `LiveResultsPanel.jsx`, `ProvenanceBadge.jsx`):** Layered `.input` inside `@layer components` (`36px` left icon clearance on `08-01-2027` / `1 traveller`), replaced `': '` with `"Not available from our sources"`, fixed object provenance resolution (`Live Data` vs `Scheduled Timetable`), and rendered full train cards with WL (amber) vs AVAILABLE (green) styling.
- [x] **W3.3 API & Data Gaps Brief ([DATA_GAPS.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/DATA_GAPS.md) — `T7`):** Published transparent gap inventory across `RailCore`, `RailRadar`, `irctc-pnr-status`, `India_GTFS`, `trains.json`, and `stations.json`.

### Wave 4 — System-Wide Station Coverage Sweep (`S1`)
- [x] **W4.1 Built `/tests/coverage/` Sweep (`station_coverage_sweep.test.mjs`, `live_spot_fixtures.json`):** Ran `250` stratified active trains across `852` stations (`817` pairs incl. overnight offsets) + `30` recorded live `RailCore` spot checks (`< 6%` monthly quota).
- [x] **W4.2 Scorecard & [STATION_COVERAGE.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/STATION_COVERAGE.md):** Eliminated 1-letter junction drops & suburban truncation misses, raising Oracle 1 sweep recall from `95.49%` (`35` misses) to **`100.0%` (`0` misses across `817` pairs / `852` stations)**.

### Wave 5 — Full Verification, Blind Audit & Release Gatekeeper (`T8`, `T9`)
- [x] **W5.1 Golden Cases & Fault Injection (`tests/golden/train-cases.json`, `train_golden_verification.test.mjs`):** `21` golden cases + `7` fault injections (`401/403/429/timeout/malformed/status:false/500`) + valid-empty (`3/3` suites pass).
- [x] **W5.2 Campaign & Blind Audit:** `runCampaign.mjs` (`50` consecutive iterations, `2,970` scenarios, `0` failures, `100%` pass) + `independentAudit.mjs` (`107` blind scenarios, `107` passed, `0` failed).
- [x] **W5.3 Desktop & Mobile Playwright (Chromium + WebKit), Build, Audit & Security:** `train_e2e_browser.test.mjs` (`4/4` Chromium & WebKit Desktop/Mobile pass, zero console/page errors), `C-08` (`4/4`), `C-09`/`C-12` (`11/11`), `security-secret-scan.mjs` (`0` leaks across `877` files), `audit.mjs` (`1,333` files pass), and `vite build` (`8.58s`, `1,774` modules) pass.

### Release Gatekeeper (`Agent 22`) Sign-Off
- **Branch Verification (`fix/train-accuracy`):** **GO** for review/merge — all train accuracy (`T1`–`T9`), station coverage (`S1`: `100%` across `817` pairs / `852` stations), E2E browser, security, and build checks pass.
- **Pre-Existing Condition Outside Scope:** `tests/c13_dependency_vulnerabilities.test.mjs` flags `1` pre-existing `npm audit --omit=dev` high vulnerability (`react-router-dom`) — user sign-off needed prior to commercial production deploy alongside reviewing [`DATA_GAPS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/DATA_GAPS.md).
