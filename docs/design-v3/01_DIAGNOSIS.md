# 01 — Experimental Diagnosis Report (Phase 1)

> **Date:** 10 December 2026 | **Agents:** Diagnostic Scientist (`110`), Data Quality Scientist (`113`), Reference Solver Engineer (`111`)  
> **Raw Evidence Files:** [`phase1_diagnosis_results.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/out/phase1_diagnosis_results.json), [`phase1_raw_samples.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/out/phase1_raw_samples.json), [`data_quality_report.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/out/data_quality_report.json)  
> **Quota Hygiene:** Consumed **`0` live RailCore credits** during the bulk `108 + 60` sweep via an isolated `RAIL_PROVIDER=timetable` diagnostic server (`127.0.0.1:5179`), preserving `35` remaining daily RailCore credits on live `127.0.0.1:5173` after capturing `3` cached/live full recoveries (`MAS->JAT`, `KYJ->VSKP`, `RJY->KYJ`).

---

## 1. Experiment Scope Executed `[OBSERVED]`

1. **Multimodal Searches (`111` total HTTP requests across `12` OD corridors):**
   - **`3` Live Real-API Searches (`127.0.0.1:5173`):** `Chennai (MAS) -> Jammu Tawi (JAT)` (`2026-12-31`), `Kayankulam (KYJ) -> Visakhapatnam (VSKP)` (`2027-01-08`), `Rajahmundry (RJY) -> Kayankulam (KYJ)` (`2027-01-08`).
   - **`108` Systematic Multimodal Sweeps (`127.0.0.1:5179`):** `12` diverse corridors × `9` combinations varying `preferredMode` (`All`, `Train`, `Bus`, `Flight`), `urgency` (`Normal`, `Emergency`, `Tonight`), `maxTransfers` (`1`, `2`), and `sortBy` (`best`, `cheapest`, `fastest`).
   - **`3` Production Parity Probes (`https://travelmate-app-blue.vercel.app`):** Verified identical Upstash Redis cache bleed (`31`, `31`, `34` results) while `.vercelignore:13` excludes `data/gtfs/` (`2,318.9 MB`) from cold Vercel execution.
2. **Single-Mode Searches (`60` HTTP requests across `20` corridors):**
   - `20` Direct Train (`/api/trains/search`), `20` Direct Bus (`/api/buses/search`), `20` Direct Flight (`/api/flights/search`).
3. **Full GTFS & Master Data Quality Audit (`tools/diagnostics/data_quality_scan.mjs`):**
   - Streaming scan over all `12,875,712` `stop_times` rows (`18` GTFS feeds), `84,389` GTFS stops, `8,999` canonical stations, and `147` airports.

---

## 2. Failure Taxonomy & Observed Counts (`4,364` Audited Itineraries)

Auditing all `4,364` itineraries emitted across the `171` HTTP runs with [`error_firewall_prototype.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/error_firewall_prototype.mjs):

| Outcome / Code | Error Name | Finding Hits | Distinct Itineraries Affected | Layer Located | Cause Summary |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Total Evaluated** | — | **`11,551` findings** | **`4,364` (`100%`)** | All | `24` (`0.5%`) clean `PASS`; `3,012` (`69.0%`) `LABEL`; **`1,328` (`30.4%`) `HARD DROP`** |
| **`EF-FR-002`** | Missing Live Fare (Train / Schedule-Only Bus) | `7,572` | `~3,650+` | Provider & Hydration | `hydrateMultimodalWithLiveRail` passes `fetchFares: false`; RailCore Free `500/mo` & `irctc-pnr-status` `0/100`; STU bus GTFS omits fares |
| **`EF-PR-001`** | Legacy 2016 CC0 `TIMETABLE` Fallback | `2,499` | `~2,100+` | Leg Generation (`raptorEngine`) | Old `datameet` JSON (`2016`) mixed alongside live/2026 GTFS routes on un-hydrated hubs (`MAS->JAT BZA/NGP`, `KYJ->VSKP`, `RJY->KYJ`) |
| **`EF-MD-001`** | Mode Filter Contradiction (`HARD`) | `897` | `897` | Composition / Ranking | `preferredMode = 'Bus' \| 'Flight'` still returns `train+train` & `train+only` cards (`11/12` runs violated!) |
| **`EF-TM-002`** | Violated Mode-Pair MCT (`HARD`) | `257` | `257` | Transfer Assembly | `Wait 55m < 60m` (`MAS-JAT 12641->16031` at `ET`/`BPL`), `Wait 100m < 120m` (`NDLS-MAS Flight->Train`), `Wait 1m < 2m` (`SBC-MAS`) |
| **`EF-TR-002`** | Legacy Alias / Unconfirmed Halt (`HARD`) | `163` | `163` | Leg Generation (`raptorEngine`) | Legacy 2016 station codes (`BCT`, `MGS`, `ALD`) vs modern GTFS (`MMCT`, `DDU`, `PRYJ`) + GTFS `indian-railways` `0/0` halt blindness |
| **`EF-FR-001`** | Synthetic / Mis-Tagged `'ESTIMATE'` Fare (`HARD`) | `114` | **`114` (`100%` of Flights!)** | Normalization (`itineraryNormalizer`) | `itineraryNormalizer.js:265` mis-stamps real `Travelpayouts` `CACHED_AFFILIATE` fares (`₹7,682`, `₹6,953`) as `fareSource: 'ESTIMATE'` |
| **`EF-DUP-001`** | Duplicate Itinerary Signature (`HARD`) | `49` | `49` | Assembly (`api/recovery.js`) | Duplicate `(train, hub, date)` emitted from parallel static + RAPTOR paths |
| **`EF-GE-002`** *(Observed in Live UI)* | Airport Name Leak & False `sameTerminal` (`HARD`) | Triggered on screenshot `KYJ->VSKP` | Live `ERS->ERN` | Hub Builder (`multimodalEngine` + `recovery`) | Gateway `COK` overwrote hubName `"Cochin International Airport"` onto `Train+Train`; `sameTerminal: true` hardcoded even when `ERS != ERN` |

---

## 3. Observed Results Per Mode Pair (Across All `111` Multimodal Runs)

| Mode Combination | Queries Run | Total Itineraries Generated | `PASS` | `LABEL` (`SOFT`) | `DROP` (`HARD`) | Key Mode-Specific Observed Behaviour |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`live:train+only`** | `3` | `11` | `1` | `9` | `1` | `16031` quota-extensions (`MCTM`, `SVDK`) lack fares & availability verification; `TIMETABLE` legacy mixed in (`15905`, `12515`) |
| **`live:train+train`** | `3` | `85` | `11` | `67` | `7` | `Wait < 60m` MCT drops (`5`), `EF-DUP-001` (`2`), `12842->16031` legacy `TIMETABLE`, `16031->19223 SMBX` partial unpriced `LIVE` split |
| **`train+only`** | `108` | `657` | `1` | `481` | `175` | `EF-MD-001` (`146`), `EF-TR-002` legacy `BCT`/`MGS`/`ALD` (`36`), `EF-PR-001` (`117`), `EF-FR-002` (`655`) |
| **`train+train`** | `108` | `3,216` | `11` | `2,174` | `1,031` | `EF-MD-001` (`716`), `EF-TM-002` (`243`), `EF-TR-002` (`118`), `EF-DUP-001` (`45`), `EF-PR-001` (`2,309`) |
| **`flight+only`** | `108` | `35` | `0` | `0` | **`35` (`100%`)** | Every flight mis-tagged `fareSource='ESTIMATE'` (`EF-FR-001: 35`); `8` leaked on non-Flight queries |
| **`flight+train`** | `108` | `79` | `0` | `0` | **`79` (`100%`)** | Every leg 1 flight stamped `ESTIMATE` (`EF-FR-001: 79`), `9` `<120m` MCT drops, `27` mode filter leaks |
| **`train+flight`** | `108` | **`0`** | — | — | — | **ZERO generated** across all 12 corridors (hub pair caps & date mismatch) |
| **`train+bus`** | `108` | **`0`** | — | — | — | **ZERO generated** (`sanitizeInput` strips `(` `)` -> breaks `gtfsService` bus stop names + SeatSeller unconfigured) |
| **`bus+train`** | `108` | **`0`** | — | — | — | **ZERO generated** (`sanitizeInput` paren bug + bus stand mismatch) |
| **`bus+bus`** | `108` | **`0`** | — | — | — | **ZERO generated** |
| **`bus+flight` / `flight+bus`** | `108` | **`0`** | — | — | — | **ZERO generated** |
| **`flight+flight`** | `108` | **`0`** | — | — | — | **ZERO generated** (Tier-B aviation hubs starved by `topAirportHubs` + `slice(0, 6)` + Skyscanner `-5/mo` exhausted) |
| **`3+ legs` (`maxTransfers=2`)** | `12` explicit `maxTransfers=2` | **`0`** | — | — | — | **ZERO generated** (`maxLegsSeen = 2`; `multimodalEngine.js:924` hardcodes 2-leg nested loop) |

---

## 4. Single-Mode Search Audit (`60` Requests + Direct Recall Audit)

- **Direct Train (`/api/trains/search` — `20` corridors):**
  - `17 / 20` (`85%`) returned `HTTP 200` (`281` rows total; `100%` unpriced `EF-FR-002` under timetable mode).
  - **`3 / 20` (`15%`) returned `HTTP 502 Provider Error`** (`MAS->JAT 2026-12-31`, `RJY->KYJ 2027-01-08`, `CAPE->SML 2026-12-25`) whenever live RailCore was bypassed because GTFS trips like `16031` (`cal_end=20261017`) had expired calendars (`915` expired GTFS rail trips `[OBSERVED]`).
  - **Reference Solver Direct Recall Comparison:** Across matched corridors, Reference Solver found `155` active GTFS direct trains; the App found **`154`** of those plus extra non-expired/suburban routes (`281` total), **missing `1` direct train (`12972 ADI -> BRC`)**. *(Note: because `reference_solver` honors GTFS `cal_end < 20261210` strictly, `16031` is also affected by expired GTFS data on `MAS->JAT`.)*
- **Direct Bus (`/api/buses/search` — `20` corridors):**
  - **`20 / 20` (`100%`) returned `HTTP 503`!** Even **`Hyderabad (SC) -> Warangal (WL)`** returned `503` despite **`5` verified TGSRTC buses existing directly in `gtfsService`** `[OBSERVED]`, broken by `sanitizeInput()` (`api/_security.js:21`) stripping `(` and `)`.
- **Direct Flight (`/api/flights/search` — `20` corridors):**
  - **`20 / 20` (`100%`) failed on isolated `5179`**: `10+` corridors (`MAS-JAT`, `KYJ-VSKP`, `RJY-KYJ`, `HYD-VTZ`, `CAPE-SML`) failed **`HTTP 400`** because `sanitizeInput()` + missing 2-letter rail aliases (`SC`, `JAT`, `KYJ`, `RJY`, `CAPE`, `SML`) failed IATA mapping (`"Unable to resolve airport IATA code for Hyderabad SC"`); remaining metro pairs (`DEL-BOM`, `NDLS-MAS`, `SBC-MAS`, `NDLS-PNBE`) hit **`HTTP 502`** when `Travelpayouts` returned `EMPTY_VALID`/rate-limit and tripped `failoverManager`'s circuit breaker (`MALFORMED_RESPONSE, skipped: true`).

---

## 5. Offline GTFS & Master Station Data Quality Summary

From `tools/diagnostics/data_quality_scan.mjs` (`12,875,712` rows scanned in `14s`):
- **`expiredCalendarByFeed`: `915` expired rail trips** (`indian-railways` `end_date < 20261210`, incl. `16031`, `12919`, `19223`).
- **`haltFlagDistribution`: `204,155 / 204,155` (`100%`)** of GTFS `indian-railways` stop_times have `pickup_type = 0, drop_off_type = 0` — commercial vs technical halts are completely indistinguishable in local GTFS.
- **`hasShapeDistTraveledColumn: false`** — distance monotonicity cannot be verified from `gtfs.db`.
- **`railSpeedStats` (`191,088` segments):** median `53.8 km/h`, MAD `14.7 km/h`, **`1,535` robust outliers** ($|z| > 3.5$), up to **`564.5 km/h`** (`03443 GODA->KTHN`) & **`425.2 km/h`** (`01053 DDU->BXR`).
- **`busSpeedStats` (`211,256` sampled segments):** median `21.6 km/h`, MAD `3.6 km/h`, **`13,518` robust outliers** + `21,721` zero-duration segments (`dtSec === 0`).
- **`shared/data/stations.json` (`8,999` stations):** **`129` corrupt/missing/zero coordinates** (`BVAC`, `DNGD`, `ARVI`), **`4,528` (`50.3%`) missing railway zone**, while `sharedIndiaCityLabels = 0`.
