# Root Cause Analysis (`/docs/accuracy/ROOT_CAUSES.md`)

**Date:** 2 December 2026 | **Branch:** `fix/accuracy-engine` (Read-Only Diagnosis)  
**Scope:** Architectural & implementation root causes mapping every failure class in `FAILURES.md` (`F01`–`F38`) and `API_AUDIT.md` to exact files and lines.

---

## Class 1 — Broken City/Station Resolution (`F01`, `F07`–`F11`, `F31`, `F34`)
- **Primary Cause (`server/services/routeEngine.js:176-211`):**
  - `resolveStationCode(input)` checks `CITY_PRIMARY_STATIONS[query]` and `stationByCode.has(query)` **without first extracting parenthesized station codes** `(NDLS)`, `(MAS)`, `(VSKP)` emitted by `StationAutocomplete.jsx:61` (`"${item.city} (${code})"`).
  - Unmatched inputs fall through to line `206`: `'VISAKHAPATNAM (VSKP)'.includes(s.city.toUpperCase())`. Because `stations.json` contains city strings like `"Patna"`, `"Delhi"`, `"Madras"`, `"Visakhapatnam (VSKP)"` resolves to **`PNBE` (Patna!)**, `"Delhi (NDLS)"` resolves to **`DLI` (Old Delhi)**, `"Chennai (MAS)"` resolves to **`MS`**, `"Mumbai (MMCT)"` resolves to **`CSTM`**, and `"Hyderabad (SC)"` resolves to **`HYB`**.
- **Metro Terminal & Alias Blindness (`server/services/routeEngine.js:438-446`, `api/trains/search.js:116-124,188`):**
  - `findDirectTrainRoutes` checks only one station pair (`fromCode -> toCode`), so `SBC -> HYB` (`F34`) finds `0` trains while `SC`/`KCG` carry Hyderabad's main trains; `GHY -> DIB` (`F31`) fails completely because airport code `DIB` is unlinked from Dibrugarh rail (`DBRG`).
  - Meanwhile live `api/trains/search.js` builds `candidatePairs(fromCodes, toCodes).slice(0, 4)` and executes `if (rows.length) break` (`line 188`), dropping `NZM -> MAS` Rajdhani/Duronto/Garib Rath services whenever `NDLS -> MAS` returns at least 1 row.

## Class 2 — Permissive Ellipse & Missing Corridor Geometry ("Delhi → Chennai via Pune / Kanpur / Ahmedabad") (`F02`, `F03`, `F06`, `F31`)
- **Exact Mathematical Root Cause (`src/utils/multimodalRouter.js:30-32`, `server/services/routeEngine.js:581-604`):**
  - Both engines rely solely on a naive triangle inequality ratio `(d(O, H) + d(H, D)) / d(O, D) <= 1.35` plus `d(H, D) < d(O, D)`.
  - For Delhi (`NDLS`) → Chennai (`MAS`) (`d_direct = 1,756 km`), an ellipse of eccentricity $e = 1/1.35 \approx 0.74$ spans semi-minor radius $\approx 1,185$ km! Thus:
    - **Pune (`PUNE`):** $d_1=1173 + d_2=914 = 2087 \implies \text{ratio} = \mathbf{1.1885 \le 1.35}$ and $914 < 1756$ (**passes!**)
    - **Ahmedabad (`ADI`) / Vadodara (`BRC`) / Kopar (`KOPR`):** similarly `<= 1.35` (**passes!**)
    - **Kanpur (`CNB`) / Mughalsarai (`MGS`):** ratio $\approx 1.07$–$1.19 \le 1.35$ (**passes!**)
  - Neither engine enforces a **cross-track perpendicular distance / forward-cone angle bound**, **minimum hub leg fraction**, or **same-metro exclusion** (`F06`: allows `DLI -> NZM -> MAS` changing stations 10 km apart inside Delhi!).
  - Furthermore, `findConnectingRoutes` ranks hubs by total station train volume (`stationTrainCounts`, `line 601`) rather than corridor optimality (`duration + detour + risk`), guaranteeing busy off-axis rail junctions (`KOPR`, `BRC`, `CNB`, `MGS`) enter the top `8` hubs. Even worse, on `GHY -> DBRG` (when `DIB` bypassed direct matching), `CNB` (Kanpur, 1,400 km west!) appeared as top transfer hub (`F31`).

## Class 3 — Wrong Sorting, UI Inversion, Fake Estimates & Combo Bias (`F04`, `F27`, `F30`–`F38`)
- **Direct-After-Combos Inversion (`src/components/LiveResultsPanel.jsx:268-278,476-595`):**
  - Even when direct trains exist, `LiveResultsPanel` fetches `/api/recovery` and (on failure or empty) generates fake `ESTIMATE` routes (`multimodalRouter.js:68-356` skipping direct whenever `directDist > 250 km`) **and renders Split-Route Combinations at lines `476–529` ABOVE Direct Services (`541–614`)**.
- **Duplicate Tiers & Unsorted Candidates (`server/services/routeEngine.js:689-690,791-822`):**
  - `leg1Candidates` and `leg2Candidates` are sliced arbitrarily (`slice(0, 3)`) without sorting by speed/departure, and `rankItinerariesIntoTiers` falls back to `valid[1] || valid[0]` (`line 815`), outputting the identical junction (`CNB`, `MGS`, `BZA`, `JTJ`, `ET`) across all 3 tiers (`F02`, `F29`–`F37`).
- **Fake Metrics & Combo Bias (`LiveResultsPanel.jsx:86`, `scoring.js:121`, `stationHopper.js:127-159`, `transportData.js:419-529`):**
  - Every `ResultCard` stamps a hardcoded `★ 4.6` badge (`line 86`); `scoring.js:121` awards `+2` exclusively to `'+'` combos over direct routes; `stationHopper.js` fabricates `estimatedExtraFare: 160/180` and `confirmedProbability: 88/89`; `transportData.js` manufactures `broadBusCatalogue` / `DEMO-*` fallback rows.

## Class 4 — Incomplete & Corrupted Station Master Data (`F12`–`F14`, `F17`–`F21`)
- **Dataset Corruption (`shared/data/stations.json`):** Out of `8,995` stations, **`4,561` list `city: "India"`** (nearly 51%!), **`4,596` list `state: "India"`**, and **`293` have missing/zero coordinates**—causing substring filters, city clustering, and Haversine calculations to fail silently.
- **Siloed / Stale Manifests:** `data/processed/manifest.json` reports `"October 2026"` with `47` stations / `22` bus terminals / `17` airports, whereas runtime `shared/data/*` mixes `8,995` stations + `5,208` schedules from **`datameet/railways` circa 2016** (`dataset_version.json`), `147` OurAirports entries, `22` bus terminals, and only `24` renamed aliases.
- **Hardcoded Flight Subset & Zero Fuzzy Search:** `api/flights/search.js:86-93` checks a 56-code `VERIFIED_IATA_SET` (rejecting `Prayagraj IXD`, `Ujjain -> IDR`), `src/data/stationsData.js:32-55` uses only literal `.includes(q)` returning `[]` on single-character typos (`Allhabad`, `Vijyawada`, `Secundrabad`, `Trivandrm`, `Kolkatta`).

## Class 5 — Timezone, Calendar Date, Overnight & Policy Staleness (`F22`, `F27`, `F29`, `F38`)
- **Date Truncation in Slack Calculation (`src/utils/combinationEngine.js:35-61`, `server/services/routeEngine.js:693-696`):**
  - `parseTimeMinutes` parses ONLY `HH:mm` and discards ISO calendar dates. An itinerary arriving `2026-12-07T10:00` and departing backward on `2026-12-06T12:00` wraps `(1440 - arrMin) + depMin = +120 min (LOW risk)`! Multi-day (+24h/+48h) layovers collapse modulo `1440`. Running days are never checked on trains (`routeEngine.js:508`: `"Running days unknown"`).
- **UTC vs. IST & Obsolete Railway Rules (`Home.jsx:111`, `voiceIntent.js:161-194`, `EmergencyTatkalPlanner.jsx:49`, `pnrPredictor.js:131,208`, `scoring.js:103`):**
  - `Home.jsx:111` & `voiceIntent.js` call `.toISOString().split('T')[0]` (shifting `"Today"`/`"Tmrw"` back 1 day between `00:00–05:30 IST`); `EmergencyTatkalPlanner` uses browser local clock instead of `Asia/Kolkata`; `pnrPredictor.js` quotes obsolete `4-hour` charting (updated June 2025 to `8h`/`9 PM`); `scoring.js:103` assumes `90-day` ARP (cut to `60 days` eff. Nov 2024).

## Class 6 — Units & Hardcoded Distance Assumptions (`F05`, `F28`)
- **Hardcoded Split-Leg `150` km Fare (`server/services/routeEngine.js:714-715`):** `estimateTrainFare(150, ...)` ignores geodesic/route leg distance completely, outputting **`₹986`** for 100 km hops (`DDU-NYN-PRYJ`) and 2,100 km transcontinental splits (`NDLS-CNB-MAS`) alike.

## Class 7 — Broken Provider Wiring, Fusion Mismatches & Cache Flaws (`F15`, `F16`, `F23`–`F26`, `F28`)
- **Provider Host Cross-Wiring (`api/trains/_rapidapiRail.js:103-105`, `api/trains/search.js:169-185`, `API_AUDIT.md`):**
  - `.env.local` combines `RAPIDAPI_TRAIN_HOST="irctc-train-api.p.rapidapi.com"` (10 req/mo, now `429 0/10`) with `IRCTC_API_BASE_URL="https://irctc1.p.rapidapi.com"` (`HTTP 403 unsubscribed`), so `callRapidRail` sends `irctc-train-api` headers + paths to `irctc1`! Meanwhile the active subscribed host (`irctc-indian-railway-pnr-status`, `99/100` remaining, HTTP 200) isn't wired to train search, `seat-availability.js:37` strips `date`, and `LiveTransportApi.js:44` calls missing `/api/trains/by-station`.
- **Uncached Flights & Asymmetric Fusion (`api/flights/search.js:3,166,309-397`):**
  - `withCache` is imported but never called; cold Skyscanner queries exceed its `15s` timeout while warm hits return `1.36s`; Aviationstack returns `401 invalid_access_key` (and when active previously bypassed `flight_date` silently and merged undated rows with dated Skyscanner rows).
- **Cache Key & Upstash REST Bugs (`api/trains/search.js:145,267`, `api/_cache.js:99-106`):**
  - Cache key omits `class`, `quota`, `passengers`, and raw origin/dest station string; Upstash `setCached` posts `{ value, ex }` JSON to `/set/${key}` instead of Upstash `/pipeline` or query `?EX=ttlSec`, and Redis env vars are unconfigured.
