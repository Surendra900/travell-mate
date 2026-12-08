# Phase 1 Root Cause Analysis (`/docs/trains/ROOT_CAUSES.md`)

**Date:** 8 December 2026 | **Branch:** `fix/train-accuracy` | **Scope:** Every systemic defect explaining the screenshot (`India (KYJ) -> Rajahmundry (RJY)`, `08-01-2027`, `"General / Unreserved"`) and `21` traced Phase 1 runs (`R01`–`R18`, `B01`–`B03`).

---

## Audit of All Likely Causes (`a` through `i`)

### Cause (a): Failures treated as "no trains", and fallback text that hides them
- **Status:** **CONFIRMED — CRITICAL**
- **Evidence:**
  1. `server/adapters/railAdapter.js:334-336`: For `irctc-pnr-status`, the handler checks `r.payload?.success === false` (`line 330`), NOT `r.payload?.status === false` (which is what that RapidAPI endpoint actually returns when it rejects or fails!). When `{ status: false, data: [] }` comes back (`B01`), `rows.length === 0` at `line 336` returns **`{ ok: true, isEmptyValid: true, data: [] }`** — turning an API failure into `"valid 0 trains"`.
  2. `api/trains/search.js:94-110`: `withCache('trains_search_v4', ...)` wraps the entire upstream fetch without checking `liveOut.ok && !liveOut.isEmptyValid`. Once a `0`-train payload is cached (`B01`), subsequent **`HTTP 500` upstream crashes (`B03`) return `HTTP 200 ok: true, count: 0`** instead of failing cleanly!
  3. `src/components/LiveResultsPanel.jsx:640-675` & `319-333`: On error/empty states in the UI, `BackupPlan` (`src/planner/NormalPlanner.jsx:357` + `src/components/BackupPlan.jsx:26-34`) and `generateMultimodalRoutes` (`LiveResultsPanel.jsx:319-333`) still fabricate static/heuristic backup route cards alongside or beneath failed searches.
  4. `api/assistant.js:239-266`: When `liveRail` fails (`!liveRail.ok`), if `gtfsRail` returns anything it sets `ok: results.length > 0`, mixing failure telemetry with partial local timetable output without structured 3-state separation for zero-result/error UX.

---

### Cause (b): Search implemented as "trains starting at boarding station" vs "trains passing through boarding before destination"
- **Status:** **PARTIALLY BROKEN ACROSS SOURCES & MISSING METADATA**
- **Evidence:**
  1. `server/services/gtfsService.js` queries `stop_times st1 JOIN stop_times st2 ON st1.trip_id = st2.trip_id ... AND st1.stop_sequence < st2.stop_sequence`, which correctly finds passing-through trains (`18568` originates at `QLN`, passes `KYJ` at seq 4 -> `RJY` at seq 30). **HOWEVER:**
     - `gtfsService.js` has **no train origin / final destination columns** extracted (`stop_sequence = 1` / `MAX(stop_sequence)`), nor intermediate stops between `KYJ` and `RJY`.
     - `data/gtfs/gtfs.db` `indian-railways` feed only contains `10,389` trips, **`915` of which already expired between `202608` and `202610` (`calendar.end_date < 20261208`)**, and excludes major passing trains present in `data/processed/trains.json` (`15905` Vivek Express on `KYJ -> RJY`, `4` in `trains.json` vs `1` in active GTFS; `73` vs `18` on `NDD -> RJY`; `85` vs `15` on `CLX -> BZA`).
  2. `server/services/raptorEngine.js:212-334`: Finds passing trains via stop index ordering (`bIdx < aIdx`), **buys passing-through at the cost of overwriting `originCode` with user boarding `oCode`**, erasing the train's actual origin (`QLN`/`CAPE`) and final destination (`VSKP`/`DBRG`). Moreover `/api/trains/search.js` does not reconcile `trains.json` / `raptorEngine` when GTFS has stale/expired calendars.

---

### Cause (c): Date logic — origin departure running-days vs boarding station date & day-offset subtraction
- **Status:** **CONFIRMED — HIGH IMPACT**
- **Evidence:**
  1. **GTFS `dep_day_offset` subtraction works internally**, `isServiceActiveOnYmd` checks `originYmd = addDaysYmd(date, -depDayOffset)` in `gtfsService.js`, **BUT**:
     - `gtfsService.js` formats boarding/alighting times with **origin-relative `(+Nd)` markers** (`"00:10 (+2d)"` on `12629` in `R04`, `"08:30 (+1d) -> 04:40 (+2d)"` on `15960` in `R17`) instead of **user-boarding-relative** markers (`+0d` departure on user's selected date `2026-12-10`, `+0d` or `+1d` arrival relative to user boarding!).
     - `gtfsService.js` hardcodes `runningDays: 'Check schedule'` instead of reading the `calendar` table (`monday..sunday`) already joined in SQLite (`Fri`, `Tue`, `Daily`, etc.).
  2. **`server/services/raptorEngine.js:212-334` ignores dates completely:** `findDirectTimetableRoutes` does **zero running-day checks** and returns `runningDays: 'Verify running days on IRCTC'`, returning weekly trains (`15905`, `22641`) on days they never run!
  3. **`server/adapters/railAdapter.js:340-348` (`RailRadar`):** Calls `/v1/trains/between/${fromCode}/${toCode}` **without `date`** and maps all returned rows regardless of whether `running_days` matches `isoDate` (or origin day-offset)!
  4. **`api/trains/search.js:73` Past Date & ARP Gap (`R15`, `R16`, `B02`):** `resolveTravelDate('2025-01-10')` accepts past dates without rejection, wasting live API calls and returning `502` or fake `"0 trains loaded"`. No notice is returned for dates beyond IRCTC's 60-day ARP (`R16`: `2027-06-15`).

---

### Cause (d): Station resolution — multi-station cities, wrong/stale `"India"` city labels, aliases, bus-stop pollution
- **Status:** **CONFIRMED — CRITICAL (`"India (KYJ)"` & `"Delhi"`/`"Mumbai"` Root Causes)**
- **Evidence:**
  1. **2–6 Letter City Name Bug (`api/trains/_rapidapiRail.js:47-53`):**
     ```js
     const clean = String(label || '').trim().toUpperCase()
     if (/^[A-Z0-9]{2,6}$/.test(clean)) return clean
     ```
     Runs **BEFORE** `keyToCodes` (`city_groups.json`)! Therefore typing `"Delhi"` (`5` chars) resolves to `['DELHI']` and `"Mumbai"` (`6` chars) resolves to `['MUMBAI']` (`R09-MULTI-DEL-BOM`) — invalid station codes that fail live API searches! Same affects `"Pune"`, `"Agra"`, `"Surat"`, `"Kota"`, `"Goa"`, `"Patna"`, `"Kochi"`, `"Thane"`.
  2. **Multi-Station Collapse to `[0]` (`api/trains/search.js:79-80`):**
     Even when `stationCodes()` returns multiple terminals (`Hyderabad -> ['SC', 'HYB', 'KCG']`, `Bengaluru -> ['SBC', 'YPR', 'SMVB']`, `Kolkata -> ['HWH', 'SDAH', 'KOAA', 'SHM']`, `Chennai -> ['MAS', 'MS', 'TBM']`), `api/trains/search.js` sets `primaryFrom = fromCodes[0]`, `primaryTo = toCodes[0]`, searching ONLY one station pair on live providers (`R10`, `R11`, `R17`).
  3. **`"India (KYJ)"` Root Cause (`data/processed/stations.json` & `api/trains/station-search.js:64-72`):**
     - `data/processed/stations.json` still contains **`4,561` stations with `city: "India"` and `state: "India"`**, including `KYJ` (`{ code: "KYJ", name: "KAYANKULAM JN", city: "India", state: "India" }`), and `shared/data/stations.json` still has `11` `"Unverified (India)"` entries + `4,528` entries with `zone: null`. Older builds/API consumers reading `data/processed/stations.json` (`server/adapters/aiProvider.js:893`) populate `city = "India"`, which `StationAutocomplete.jsx:176` (`${item.city} (${code})`) formats verbatim as **`"India (KYJ)"`** (shown in screenshot).
     - Furthermore, `api/trains/station-search.js:64-72` pushes GTFS stops **without a `city` property**, causing inconsistent formatting vs master stations.
  4. **Renamed Station Canonicalization (`R12`, `R13`):** Passing legacy `MGS` (`DDU`) or `ALD` (`PRYJ`) sends the deprecated code as `primaryFrom` to live APIs instead of preferring current official codes.
  5. **GTFS Rail Query Polluted by Bus Stops (`server/services/gtfsService.js:194`):** When `mode === 'rail'`, `resolveStopCodesInDb` still executes `12 km` spatial bus-stop matching, injecting `39`–`54` `APSRTC:*` / `TGSRTC:*` / `DTC` / `MTC` bus IDs into `fromCodes`/`toCodes` on every rail search (`R01` `toCodes` had `46` bus IDs!).
  6. **Interactive Map Fallback (`src/components/RouteMap.jsx:42-56`):** Because `findTransportPlace()` only knows ~35 cities (`transportData.js:corePlaces`), `India (KYJ) -> Rajahmundry (RJY)` (plus `NDD`, `CLX`, `MGS`, `ALD`, `GHY`) returns `null`, and `RouteMap.jsx` silently defaults to **`Delhi to Mumbai`** — matching the user's screenshot!

---

### Cause (e): Provider request parameters — wrong class normalization, omitted date/class/quota, endpoints
- **Status:** **CONFIRMED — CRITICAL**
- **Evidence:**
  1. **`"General / Unreserved"` -> `"3A"` (`server/services/trainClassCatalog.js:86-101` & `api/trains/search.js:74`):**
     UI `cabinOptions.Train` includes `'General / Unreserved'` (`src/data/transportData.js`). `api/trains/search.js:74` passes it raw as `preferredClass`, and `normalizeTrainClassCode('General / Unreserved')` (`trainClassCatalog.js:100`) falls through all regexes and defaults to **`'3A'`**! Wait — even worse: in `R01`, the user picked `"General / Unreserved"` (`GN`/unreserved), the system silently switched it to AC 3-Tier (`3A`) and priced it at ₹2,290 (`2A`)!
  2. **`RailRadar` omits date (`server/adapters/railAdapter.js:341`):** `/v1/trains/between/:from/:to` has no date query parameter and does not filter by `running_days`.
  3. **`irctc-pnr-status /fare` omits parameters (`server/adapters/railAdapter.js:435`):** Fails to pass `classCode`, `quota`, and `date` cleanly per request.

---

### Cause (f): Normalization bugs — `class_code` vs `classCode` collision, missing fields, 24h duration wrap, CSS UI overlap
- **Status:** **CONFIRMED — CRITICAL (Explains wrong ₹2,290 / ₹620 fares & missing train metadata)**
- **Evidence:**
  1. **`class_code` / `classCode` Dropped -> Wrong Class Fare Overwrites Selected Class (`server/services/trainClassCatalog.js:167` vs `server/adapters/railAdapter.js:225`):**
     - `railAdapter.js:225` normalizes RailCore's `availability_summary[].class_code` into `{ classCode: 'SL', fare: 620, ... }`.
     - **`trainClassCatalog.js:167` reads `const code = normalizeTrainClassCode(row?.classType || row?.code || '')` — ignoring `row.classCode` AND `row.class_code`!**
     - Consequently, EVERY row in `availability_summary` evaluates `normalizeTrainClassCode('')` -> **`'3A'`**, overwriting `liveMap.set('3A', row)` on every loop iteration so the **LAST array element** wins!
       - In **`R01` (`18568`)**: RailCore array ended with `{ class_code: '2A', fare: 2290 }`, so `3A` displayed **`₹2,290`** (true `3A` fare was `₹1,605`!).
       - In **`R03` (`12840`)**: RailCore array ended with `{ class_code: 'SL', fare: 620 }`, so `3A` displayed **`₹620`** (`LIVE_API`) instead of `₹1,575` (`REGRET`)!
       - Meanwhile `SL`, `3E`, and `2A` received NO live availability (`liveMap.get(code)` = `undefined`) and fell back to **`ESTIMATE` distance-slab numbers**!
  2. **Dropped Fields From RailCore (`server/adapters/railAdapter.js:201-270`):**
     - Drops `extended_train_name`, drops per-class `last_updated_at` & `confidence`, passes raw `train_type` (`MAIL_EXPRESS`) inconsistently, and `/routes/trains` lacks full route origin/destination (`QLN -> VSKP`) and intermediate stops (`stops`).
  3. **`24h` Duration Wrap (`server/adapters/railAdapter.js:137-149`):** `parseDurationMinutes` computes `if (diff <= 0) diff += 1440`, truncating `>24h` journeys (`30h 25m` -> `6h 25m`) whenever `duration_minutes` is absent from upstream (`irctc-pnr-status`, `RailRadar`, GTFS fallback text).
  4. **Missing GTFS Distance Defaults to `250 km` (`server/services/trainClassCatalog.js:172`):** When `distKm` is absent on GTFS/RAPTOR results (`R18` `ADI -> SBC`, 30h 25m!), `effDist` defaults to **`250 km`**, computing fake `ESTIMATE` fares like **₹633 for a 30-hour `2A` trip** and **₹505 for `3A` on `HWH -> MAS`**, violating Rule 4!
  5. **UI Icon Overlap (`src/index.css:202-213` vs `src/planner/NormalPlanner.jsx`):** Unlayered `.input { padding: 0 12px; }` overrides Tailwind `@tailwind utilities` `.pl-9` padding, causing the calendar icon to overlap `08-01-2027` and users icon to overlap `1 traveller` (visible directly in user screenshot `media_1796727734285_4801a842.jpg`).
  6. **Colon Placeholder (`src/components/LiveResultsPanel.jsx:59,79`):** Uses `': '` fallback string and displays `"Check Fare"` / `ESTIMATE` slab values alongside live results.

---

### Cause (g): Fares & availability fetched with wrong call / slab guessing
- **Status:** **CONFIRMED — HIGH IMPACT**
- **Evidence:**
  1. `RailCore /v1/routes/trains` returns an `availability_summary` (whose `confidence` is `low` and `last_updated_at` can be days old, e.g. `2026-11-30` on `18568` `3A` in `R01`), and `api/trains/search.js` does not surface stale timestamps/quotas or allow clean per-class/quota refresh via `/api/trains/seat-availability`.
  2. When a class is missing from `availability_summary` (`SL` after collision above, or GTFS/RAPTOR routes), `trainClassCatalog.js:182-184` invents `slabFare` (`ESTIMATE`) instead of `"Not available from our sources"` (Rule 4 violation).
  3. On live providers (`irctc-pnr-status` `/fare`), `fetchTrainFareViaAdapter` fails to supply per-class/quota/date cleanly, and `RailRadar /seats` returns `403 WRONG_PLAN` on our current plan tier (`docs/pipeline/COVERAGE.md`).

---

### Cause (h): Cache keys missing date, class, or quota
- **Status:** **CONFIRMED — HIGH IMPACT**
- **Evidence:**
  - `api/trains/search.js:94`:
    ```js
    withCache('trains_search_v4', { from: primaryFrom, to: primaryTo, date, preferredClass, preferGtfs }, ...)
    ```
    1. **`quota` (`GN` vs `TQ` vs `PT` vs `LD`) is completely missing** from the cache key (`R14-TATKAL-CACHE`)!
    2. `preferredClass` is hashed *before* `normalizeTrainClassCode` (`"3A"` vs `"AC 3 Tier"` create separate misses, while `"General / Unreserved"` and `"3A"` share corrupted output).
    3. Failed/0-result or stale provider errors are cached across callers (`B03`).

---

### Cause (i): Fusion merging by name instead of normalized train number + origin/boarding date
- **Status:** **CONFIRMED — PARTIAL / STRUCTURAL**
- **Evidence:**
  - `api/trains/search.js:99-108` deduplicates by `liveRoutes.map(r => r.trainNumber)` — which fails whenever:
    1. A live provider or GTFS returns leading-zero / suffix variations (`"18568 "` vs `"18568"`, trip IDs vs 5-digit numbers) OR when expanding multi-station cities produces the same train across overlapping terminals (or misses fusion when one source drops `trainNumber`).
    2. `gtfsService` vs `trains.json`/`raptorEngine` vs `RailCore` have conflicting train numbers/timings (`12841 Coromandel`: GTFS `15:10 -> 17:00` vs `trains.json` `14:50 -> 17:15` in `R11`) and **zero reconciliation metadata** is attached showing both sources or timestamps.
    3. Client-side helpers/normalizers must strictly key trains by normalized 5-digit `trainNumber` + `date`, never `trainName`.
