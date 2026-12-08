# Phase 1 Root Cause Investigation (`/docs/pipeline/ROOT_CAUSES.md`)

**Date:** 2 December 2026 | **Branch:** `fix/keys-gtfs-pipeline` | **Status:** **Read-Only Diagnosis Complete — Awaiting User `"approved"`**  
**Agents:** Pipeline Tracer (`83`), Config & Secrets (`80`), GTFS Data (`81`), Provider Integration (`82`), Debugger (`21`)

---

## 1. Executive Summary: Why the Site & TravelMate AI Appear Broken/Weak

Our 12 end-to-end stage traces (`req-p1-01` through `req-p1-12`) and 1-call-per-key live probes proved **six interlocking architectural failures**—NOT missing keys:

1. **You DO have working live keys—almost none of the new ones are wired!**
   - `RAILCORE_API_KEY` (`200`, `557 ms`), `RAILRADAR_API_KEY` (`200`, `725 ms`), `TRAVELPAYOUTS_API_TOKEN` (`200`, `1,297 ms`), `DUFFEL_API_KEY` (`200` sandbox, `863 ms`), `DELHI_OTD_API_KEY` (`200`, `530 KB` live protobuf), `UPSTASH` line 82 (`200 PONG`), and `GEMINI_API_KEY` (`200`, `50` models) ALL work live today—yet **7 of them are completely unused** by HTTP execution code!
2. **`Gemini` model rot causes `17s–38s` hanging waterfalls & silent `smart-copilot` fallbacks:**
   - `server/adapters/aiProvider.js:66-74` still tries 5 retired/404 Gemini models (`gemini-1.5-flash`, `gemini-2.0-flash`, `gemini-1.5-flash-latest`, `gemini-1.5-pro`, `gemini-pro`), then loops over dynamic `/v1beta/models` hitting **`-preview-tts` (`400`/`429`)** and `gemma-4` (`9s–12s` aborts). Result: **TravelMate AI timed out at `38.15 seconds` (`req-p1-09`) and `16.71 seconds` (`req-p1-10`)**, threw errors that `api/assistant.js:620-656` silently disguised as `HTTP 200 mode: "smart-copilot"`, and **never queried real rail/bus/flight/GTFS routes**.
3. **Browser `apiClient.js` aborts at `15,000 ms`, hiding backend work & errors:**
   - `src/services/apiClient.js:9` enforces `timeoutMs = 15_000` while Skyscanner cold retries take `26–28s` and AI waterfalls took `17–38s`, triggering browser-side `"The request timed out"` and UI fallbacks into `"Provider unavailable"` (`LiveTransportApi.js:8-18`).
4. **Rail failover chain is single-provider & misclassifies valid empty responses:**
   - `api/trains/search.js` and `live-station.js` call ONLY `irctc-indian-railway-pnr-status` (never failing over to working `RailCore` `500/mo`, `RailRadar` `100/mo`, or `RailKit`). Worse, on `req-p1-03` (`BZA` station board), RapidAPI returned `HTTP 200 { success: false, message: "No trains found for this station" }`, which `api/trains/live-station.js:45-68` threw as **`HTTP 502 "Live station board unavailable."`** instead of checking RailCore/RailRadar or returning honest empty status. And `/between` calls to RapidAPI lack berth-level WL availability, while `/fare` returns price-only payloads without seat counts.
5. **`.env.local` has severe clashes, duplicate URLs, and production flag pollution:**
   - Duplicate `UPSTASH_REDIS_REST_URL` (`line 80` throws `FETCH_ERROR`, `line 82` works `200`), duplicate `GEMINI_API_KEY` (`line 8` `[INACTIVE]` vs `line 86` live), `TRAIN_API_PROVIDER="rapidapi-irctc1"` vs `RAIL_PROVIDER=auto`, `RAILKIT_BASE_URL=https://railkit.in` (HTML site instead of SDK), **`SAMBANOVA_FALLBACK_MODEL` bracket placeholder unread-guarded in `api/assistant.js:481`**, `VERCEL="1"` / `VERCEL_ENV="production"` pulled into local `.env.local` altering security/CORS branches (`api/_security.js:94,176`), `bareNodeHadKeys: false` outside Vite (`vite.config.js:109`), and `VITE_GEMINI_API_KEY` exposed in `.env*.example`.
6. **`India_GTFS` (`90` feeds, `11` live GTFS-RT) is completely unintegrated (`req-p1-04`, `05`, `08`):**
   - Buses return **`503 provider-unconfigured`** (`0` results) even on corridors covered by live APSRTC (`54,812` trips, `2,434` live vehicles) & TGSRTC (`56,977` trips), Delhi OTD (`5,074` live vehicles), and `indian-railways` (`10,389` trips vs ~`5,208` 2016 DataMeet trips). Meanwhile `LiveResultsPanel.jsx:271-281` falls back to `generateMultimodalRoutes` estimates.

---

## 2. Stage-by-Stage Evidence Across All 12 Traced Searches (`req-p1-01` .. `req-p1-12`)

Every trace followed: `.env.local -> bare/loaded process.env -> config -> adapter -> HTTP call(s) -> raw shape -> normalization -> handler output -> UI behavior`.
*(Common Stage 1 bug on ALL 12 traces: `bareNodeHadKeys: false` — plain Node scripts/functions without `vite` cannot read `.env.local`.)*

| ID | Category & Query | HTTP Upstream Calls & Statuses | Elapsed | Route Output / What Happened at Each Boundary | Real Loss / Bug Located (`file:line`) |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **`req-p1-01`** | **Train Search:** `New Delhi (NDLS) -> Chennai (MAS)` (`2026-12-05`) | 1. Upstash `/pipeline` GET (`200`, `651ms`)<br>2. Upstash `/pipeline` EXPIRE/LOCK (`200`, `339ms`)<br>3. `irctc-indian-railway-pnr-status` `/between/NDLS/MAS?date=05-12-2026` (`200`, `703ms`, `ok=true`)<br>4. Upstash `/pipeline` SET (`200`, `84ms`) | `1,999.9 ms` | `HTTP 200`, `mode: "live"`, `count: 5` (`PROVENANCE.LIVE`) | Direct `5` Saturday trains work when primary `***602a` has quota; **zero failover** to `RailCore`/`RailRadar` once primary hits limit; `available` berth counts omitted (`fieldProvenance.availability = UNAVAILABLE`) requiring separate check (`api/trains/search.js:152-174`, `server/adapters/railAdapter.js:176`). |
| **`req-p1-02`** | **Train Availability/Fare:** `12622 NDLS -> MAS` (`3A GN`) | 1–2. Upstash (`200`)<br>3. `irctc-pnr-status` `/fare?from=NDLS&to=MAS&quota=GN&train=12622&class=3A` (`200`, `611ms`)<br>4. Upstash SET (`200`) | `871.9 ms` | `HTTP 200`, `mode: "live"`, `resultCount: 1` | Calling `/fare` **returns ticket fare only, NO live seat count / WL number**, yet endpoint name is `seat-availability.js`! Does not try RailCore/RailRadar seat-availability endpoints; silently degrades to DataMeet distance fare slab (`HTTP 200`!) on error (`api/trains/seat-availability.js:34,63-88`). |
| **`req-p1-03`** | **Train Live Station:** `BZA` (Vijayawada) | 1–2. Upstash (`200`)<br>3. `irctc-pnr-status` `/station/BZA/trains` (`200`, `353ms`, `json ok=false msg="No trains found for this station"`) | `460.7 ms` | **`HTTP 502` `mode: "provider-error"` `"Live station board unavailable."`** | **Bug (`api/trains/live-station.js:45-68`):** Upstream returned `HTTP 200` `No trains found`, handler threw an error -> `502` instead of failing over to `RailCore /v1/stations/BZA/live` (verified `HTTP 200` on NDLS) or classifying empty result vs provider failure! |
| **`req-p1-04`** | **Bus Search:** `Delhi -> Jaipur` (`2026-12-05`) | Upstash cache misses (`200`) only; **0 bus HTTP calls** | `186.7 ms` | **`HTTP 503` `provider-unconfigured`**, `count: 0` | Ignores `India_GTFS` (`delhi` RT+static, `rsrtc` intercity schedules) and `DELHI_OTD_API_KEY`; UI `LiveResultsPanel.jsx:271-281` falls back to `generateMultimodalRoutes` estimates. |
| **`req-p1-05`** | **Bus Search:** `Hyderabad -> Vijayawada` (`2026-12-05`) | Upstash (`200`) only; **0 bus HTTP calls** | `179.0 ms` | **`HTTP 503` `provider-unconfigured`**, `count: 0` | Corridor has **live APSRTC (`54,812` trips, `2,434` active vehicles)** & **TGSRTC (`56,977` trips)** in `India_GTFS`, completely unused by `api/buses/search.js` & `server/adapters/busAdapter.js:37-51`. |
| **`req-p1-06`** | **Flight Search:** `Delhi -> Mumbai` (`2026-12-06`) | 1–2. Upstash (`200`)<br>3. `skyscanner-flights4` `/api/v1/search` (`200`, `1,951ms`, `15` INR results)<br>4. Upstash SET (`200`) | `2,183.3 ms` | `HTTP 200`, `mode: "live"`, `15` flights | Warm works, but **cold latency can hit `15s–26s`** (`API_AUDIT.md`) which browser `apiClient.js:9` **kills at `15,000 ms`**! Also ignores `TRAVELPAYOUTS_API_TOKEN`, `DUFFEL_API_KEY`, and `AERODATABOX_API_KEY` (`api/flights/search.js:282-367`). |
| **`req-p1-07`** | **Flight Search:** `Prayagraj (PRYJ) -> Kolkata (HWH)` | 1–2. Upstash (`200`)<br>3. `skyscanner-flights4` `IXD->CCU` (`200`, `4,530ms`, `9` results)<br>4. Upstash SET (`412ms`) | `5,066.1 ms` | `HTTP 200`, `mode: "live"`, `9` flights | Airport resolution works (`PRYJ -> IXD`, `HWH -> CCU`), `5.06s` warm; still no failover if Skyscanner `75/100` quota runs out. |
| **`req-p1-08`** | **Combination Recovery:** `Delhi (NDLS) -> Chennai (MAS)` | Upstash (`200`, `390ms`); runs local binary `raptor_csr.bin` | `424.6 ms` | `HTTP 200`, `mode: "success"`, `3` tiered routes | Local CSR graph uses `~2016` DataMeet snapshot (`5,208` trains, **lacks weekday running bitmask** & `India_GTFS` regional rail/bus legs). |
| **`req-p1-09`** | **TravelMate AI Chat #1:** `"What trains run from Delhi to Chennai on 2026-12-05?"` | 1. Upstash (`200`)<br>2–6. 5x retired Gemini models -> **`404`**<br>7. `/v1beta/models` -> `200`<br>8. `-2.5-flash-preview-tts` -> **`400`**<br>9. `-2.5-pro-preview-tts` -> **`429`**<br>10. `gemma-4-26b` -> **`TIMEOUT 12,005ms`**<br>11. `gemma-4-31b` -> **`TIMEOUT 12,009ms`**<br>12. `gemini-flash-latest` -> **`TIMEOUT 12,009ms`** | **`38,151.9 ms`** | **`HTTP 200` `mode: "smart-copilot"`**, `reply: "I've set up your route... Tap SEARCH..."` | **CRITICAL ROOT CAUSE:** (a) Dead Gemini model list (`aiProvider.js:66-74`) + unfiltered TTS/Gemma dynamic list (`line 149-158`) burned `38s` and crashed! (b) `api/assistant.js:620-656` **swallowed the error** and replied HTTP `200` `smart-copilot`! (c) Browser `TravelMateAiChat` has no API access to real GTFS/live schedules anyway! |
| **`req-p1-10`** | **TravelMate AI Chat #2:** `"Are there APSRTC buses from Hyderabad to Vijayawada tomorrow?"` | 1. Upstash (`200`)<br>2–6. 5x **`404`**<br>7. `/models` (`200`)<br>8. `400` TTS<br>9. `429` TTS<br>10. `12s TIMEOUT` Gemma<br>11. `503` Gemma<br>12. `503` Gemini Flash | **`16,710.7 ms`** | **`HTTP 200` `mode: "smart-copilot"`** (`reply` tells user *"Tap SEARCH to see live train availability"*!!) | Assistant hallucinated/mismatched response text referencing trains/Search without checking GTFS APSRTC buses and masked `503`/`TIMEOUT` completely (`api/assistant.js:620-656`)! |
| **`req-p1-11`** | **Home Assistant #1 (`parse_query`):** `"Tomorrow morning train from Delhi to Patna for 2 passengers"` | 1. Upstash (`200`)<br>2–6. 5x **`404`**<br>7. `/models` (`200`)<br>8–9. `400`/`429` TTS<br>10. `gemma-4-26b` `200` (`8,106ms`) | **`10,198.4 ms`** | `HTTP 200`, `mode: "grounded-query"`, `data: { origin, destination, ... }` | Took **`10.2s`** (10 HTTP calls) on a simple parse; console logged **`"AI query parser failed or invalid schema: Unexpected token '*'"`** earlier when markdown `*` leaked, silently dropping LLM output (`api/assistant.js:422-439`, `aiProvider.js:1160+`). |
| **`req-p1-12`** | **Home Assistant #2 (`parse_query`):** `"Find live buses from Vijayawada to Hyderabad tonight"` | `gemma-4-26b` (`503`) -> 5x `404` -> `/models` -> `400`/`429` TTS -> `gemma-4-31b` `9s TIMEOUT` -> `gemini-flash-latest` `503` -> `gemini-flash-lite-latest` (`200`, `993ms`) | **`17,609.5 ms`** | `HTTP 200`, `mode: "grounded-query"`, `data: { origin, destination, ... }` | **`17.6s`** exceeds typical `15s` client patience just to parse 7 words, and **only extracts fields — never surfaces coverage/GTFS bus status!** |

---

## 3. Additional Cross-Cutting Root Causes (`file:line`)

1. **`api/_security.js:94,176` Environment Illusion:** `.env.local:31-32` contains `VERCEL="1"` and `VERCEL_ENV="production"` (from Vercel CLI env pull). Any runtime check evaluating `Boolean(process.env.VERCEL)` behaves as if deployed on Vercel production while running locally!
2. **`server/adapters/railAdapter.js` Quota Headers Mismatch:** `irctc-pnr-status` returned `404` when queried via `/autocomplete/station?query=NDLS` (whereas `railAdapter.js:330` uses path `/autocomplete/station/${query}`), and neither `railAdapter.js` nor `flightAdapter.js` currently forwards `x-ratelimit-requests-remaining` / `Retry-After` to persistent Redis quota stores (`K5`).
3. **`api/trains/pnr.js:3-9, 86-90`:** Uses a separate homegrown `usableSecret()` that fails to recognize bracketed `[INACTIVE]` placeholders (unlike `readSecretEnv()`), and builds PNR URLs independently of the unified adapter/config layer.
4. **GTFS Real-Time Unpolled (`India_GTFS`):** Public feeds at `https://maps.reclaim.city/{apsrtc,delhi,tgsrtc,mtc,bengaluru,mumbai,tricity,amts,gurugram,hr,osrtc}/rt/vehicle_positions.{pb,json}` & `status.json` responded **`HTTP 200`** with `2,434` active APSRTC vehicles and `5,074` active Delhi vehicles updated within seconds (`feed_time: 1796212683`), yet nothing in `busAdapter.js` or UI polls them.

---

## 4. Terms of Use & `India_GTFS` Governance Flags (`Rule 4`, `K6`, `G1` — Decisions Needed Before Phase 2)

1. **Multi-Account / Multi-Key Terms Audit (`K6`, `Rule 4`):**
   - **RailCore:** Prohibits multiple free accounts/keys per app; requires `<= 24h` live / `<= 30d` static caching limit + clickable `"Data from RailCore"` (`railcore.tech`) attribution. -> *Compliant with single key (`***mmIq`).*
   - **RapidAPI (`***602a` vs `***e15f`):** RapidAPI ToS prohibits multiple free accounts to evade quota limits. `.env.local` has two 50-char RapidAPI keys: `***602a` (`RAPIDAPI_PNR_KEY`, `RAPIDAPI_FLIGHT_KEY`, `RAPIDAPI_KEY`) and **`***e15f`** (`AERODATABOX_API_KEY`). **STOP & ASK #1:** Please confirm whether `***e15f` is under the **same** RapidAPI account (different app key, allowed) or a **second** free RapidAPI account (if second account for same provider quota evasion, we must NOT cross-rotate them!).
   - **Travelpayouts:** Cache allowed (`X-Access-Token`), requires affiliate click attribution when booking links are rendered.
   - **Duffel (`duffel_test_`):** Sandbox test key **must remain development/test only** (`provenance: 'SANDBOX_TEST'`), never shown as purchasable live airline inventory in production!
   - **Delhi OTD:** Official govt portal (`otd.delhi.gov.in`); respects source attribution.

2. **`India_GTFS` (`reclaimchennai/India_GTFS`) Catalog Findings (`90` feeds, `G1`, `Rule 4`):**
   - **Expired Calendars (`3` feeds — DO NOT display as active):**
     - `delhi-metro` (ended `2025-12-31`)
     - `goa` (KTCL, ended `2025-08-01`)
     - `davangere` (ended `2026-11-29`)
   - **Explicitly Open-Licensed (`12` feeds — Safe for public/commercial use w/ attribution):**
     - `ODbL`: `bengaluru` (BMTC + live RT), `chennai-metro` (CMRL), `chennai-suburban` (CUMTA/SR)
     - `MIT` / `MIT-0`: `mumbai` (BEST+live RT), `mumbai-suburban` (WR/CR/Harbour/Trans-Harbour), `pune` (PMPML), `rajkot`, `hubballi`
     - `OTD Delhi terms`: `delhi` (DTC/Cluster buses + live RT), `delhi-rrts` (Namo Bharat)
   - **`licence: null` (`none stated` — `78` out of `90` feeds!):** Includes **`indian-railways`** (Community GTFS by Neo2308), **`apsrtc`** (with live RT), **`tgsrtc`** (with live RT), **`mtc`** (Chennai bus + live RT), **`kochi`**, **`thiruvananthapuram`**, **`hyderabad`** (OpenCity), **`kolkata`**, **`kolkata-metro`**, **`kolkata-suburban`**, **`delhi-suburban`**, **`ksrtc`**, **`msrtc`**, **`upsrtc`**, **`tnstc`**, **`gsrtc`**, **`osrtc`**. Repo README states *"Where a source states none, the data is shared here for public-interest use as it is. Check each source before commercial use."*
   - **STOP & ASK #2:** Proposed feed starter bundle (`G1`) is:
     - **National Rail Backbone:** `indian-railways` (`3.6 MB`, `10,389` trains, `8,550` stops, `"none stated"` — paired with live API confirmation per `G4`)
     - **Statewide Buses w/ Live RT:** `apsrtc` (`22.4 MB`), `tgsrtc` (`25.8 MB`), plus `hr`, `osrtc`, `gsrtc`, `ksrtc`, `msrtc`, `tnstc`, `upsrtc`, `kerala-ksrtc` (optional extended state set — note `~100 MB+` total, all `"none stated"`)
     - **Hub Metro / Suburban / City:** `delhi` (`OTD terms`), `delhi-rrts` (`OTD terms`), `delhi-suburban` (`none stated`), `mumbai` (`MIT-0`), `mumbai-suburban` (`MIT`), `bengaluru` (`ODbL`), `chennai-metro` (`ODbL`), `chennai-suburban` (`ODbL`), `mtc` (`none stated`), `hyderabad`, `kolkata`, `kolkata-metro`, `kolkata-suburban`, `kochi`, `thiruvananthapuram` (plus expired `delhi-metro` marked strictly *historical/timetable-reference only — ended 2025-12-31* OR excluded from active routing).
     - Please confirm: **(a)** Approve integrating the `"none stated"` feeds (`indian-railways`, `apsrtc`, `tgsrtc`, etc.) for this build/evaluation while flagging them clearly in `/docs/DATA_SOURCES.md` before commercial launch? **(b)** Approve excluding the 3 expired feeds (`goa`, `davangere`, `delhi-metro`) from active scheduled routing (`G1`)? **(c)** Confirm `.gitignore` exclusion vs Git LFS for `/data/gtfs/` zips?

---

**Stopping at Phase 1 Gate (`Rule 4`, `Rule 6`). Waiting for user `"approved"` and answers to Decisions #1–#3 above + `.env.local` cleanup permission.**
