# Multi-Provider API Evaluation & 30-Route Bake-Off (`/docs/accuracy/API_BAKEOFF.md`)

**Date:** 2 December 2026 | **Requirements:** `R10b`, `R10c`  
**Agents:** API Fusion (`16`), Train (`12`), Bus (`13`), Flight (`14`), Live Data Verifier (`18`), Verification Campaign Engineer (`73`)  
**Recording Corpus (Key-Stripped):** [`tests/campaign/recordings/bakeoff-2026-12-02.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tests/campaign/recordings/bakeoff-2026-12-02.json)  
**Target Travel Date Probed:** `2026-12-05` (Saturday IST, `05-12-2026`)

---

## 1. Scoring Rubric (`R10c`)

Every provider / candidate is evaluated across the mandated 6 dimensions:
- **Accuracy (35%):** Correct scheduled times, station/airport codes, operating-day filtering, non-hallucinated statuses & INR fares.
- **Freshness (20%):** Live operating-day schedules, timestamps (`generatedTimeStamp`), live running/delay availability vs static snapshots.
- **Coverage (15%):** Route coverage across India metros, Tier-2 towns, small hubs, secondary terminals (`LTT`, `NZM`, `TBM`, `SHM`), and regional airports (`GAU`, `DIB`, `IXD`, `VTZ`, `SAG`).
- **Reliability & Latency (10%):** HTTP 200 rate, timeout resilience, p50 / p95 response latency.
- **Cost & Quota (10%):** Free evaluation capacity and unit economics at 100 / 1,000 / 10,000 searches/day.
- **Terms & Continuity (10%):** Legal/commercial Clarity, HTTPS support, active maintenance status (strict ban on scraping / unofficial reverse-engineering).

---

## 2. Verified Candidate Landscape (`R10b`)

> [!IMPORTANT]
> **Decommissioned / Restricted Candidates:**
> - **Amadeus Self-Service APIs:** Permanently shut down on **17 July 2026** (verified in official Amadeus Developers retirement notices; enterprise IATA-accredited access only).
> - **Aviationstack Free Tier:** Strictly **non-commercial & HTTP-only** (`100` req/mo), lacks future departure date schedules; configured key returns `HTTP 401 invalid_access_key`.
> - **Scrapers / Unofficial App APIs (ConfirmTkt, IRCTC web, redBus web):** Explicitly prohibited under Rule 2 & commercial ToS.

| Mode | Candidate | Verification Source | Indicative Free / Starter Pricing (Verified 2 Dec 2026) | Key Capabilities | Status in Bake-Off |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Rail** | **`irctc-indian-railway-pnr-status`** (RapidAPI) | Official OpenAPI/MCP + Live 30-route probe | Current dev subscription: `100` req/period (`62` remaining) + `500,000` autocomplete (`499,994` remaining) | `/between/{from}/{to}?date=`, `/fare`, `/schedule`, `/live-train`, `/station/{code}/trains`, `/coach-position`, `/getPNRStatus`, `/autocomplete/station` | **LIVE PROBED (30/30 routes)** |
| **Rail** | **`irctc-train-api`** (RapidAPI `quantumbits1011`) | Official MCP + R10a live probe | `BASIC` = `10` req/month (`0` left — HTTP 429) | `/api/v1/trains-between-stations`, `/search-station` | **LIVE PROBED (`429` Quota Exhausted)** |
| **Rail** | **`irctc1`** (RapidAPI) | Repo code + R10a live probe | Requires separate paid subscription (`HTTP 403`) | `/api/v3/trainBetweenStations`, `/v2/checkSeatAvailability` | **LIVE PROBED (`403` Unsubscribed)** |
| **Rail** | **Open Static Timetable (`DataMeet` ~2016 snapshot)** | Local verified JSON + 30-route eval | Free / Open Data (`0` API burn, local `<5ms`) | Scheduled train hops without live availability/delays or modern running-day updates | **LOCAL BENCHMARKED (30/30 routes)** |
| **Rail** | **RailCore** (`railcore.in`) `[DOCS-ONLY / UNKEYED]` | Public pricing & API docs | ₹0 Free (`500` req) -> ₹699 (`40k`) -> ₹2,499 (`150k`) -> ₹6,499 (`500k`) | Commercial REST rail availability, schedules, live status, GST invoicing | Commercial Replacement Candidate |
| **Rail** | **RailKit** (`railkit.in`) `[DOCS-ONLY / UNKEYED]` | Public pricing docs | ₹0 (`50` req) -> ₹59 (`5k`) -> ₹149 (`20k`) | Low-cost startup rail API tiers | Budget Tier Candidate |
| **Rail** | **`irctc.dev`** / **RailRadar** `[DOCS-ONLY / UNKEYED]` | Public developer portals | `irctc.dev` (`10k` dev credits, ₹99+ UPI); `RailRadar` (`100/mo` free -> commercial) | Rapid prototyping & rail live tracking | Prototype Candidate |
| **Rail** | **CRIS / IRCTC Official Partner (PSP)** `[DOCS-ONLY / B2B]` | Indian Railways / IRCTC partner manual | ~₹50L bank guarantees + CERT-In security audit + weeks/months vetting | Official ticketing, live PRS inventory & booking settlement | Long-Term Official Target |
| **Flight** | **`skyscanner-flights4`** (RapidAPI) | Official MCP + 21-pair live probe | Current dev tier: `100` req/period (`77` remaining); requires partner licence before commercial caching/redistribution | Live INR flights, carriers, non-stop/layover legs, durations | **LIVE PROBED (21/21 airport pairs)** |
| **Flight** | **Duffel** (`duffel.com`) `[DOCS-ONLY / UNKEYED]` | Official pricing docs | Unlimited test sandbox (`live_mode: false`); prod `$3/order + 1% + 1,500 searches/order` then `$0.005/search` | Licensed airline offers & direct booking without IATA accreditation | Recommended Production Upgrade |
| **Flight** | **AeroDataBox** (`aerodatabox.com`) `[DOCS-ONLY / UNKEYED]` | Official API docs | ~600 RapidAPI units/mo free -> paid | Flight schedules, airport FIDS & delay tracking (no fares) | Schedule/Delay Supplement |
| **Flight** | **Aviationstack** | R10a probe + apilayer pricing | `100` req/mo HTTP-only **non-commercial** (`HTTP 401` on key) | Basic flight status only | **REJECTED ON FREE TIER** |
| **Flight** | **Amadeus Self-Service** | Official sunset notice | **Shut down 17 July 2026** | Decommissioned | **DISQUALIFIED (SUNSET)** |
| **Bus** | **redBus SeatSeller / AbhiBus / Travelyaari / TBO** `[DOCS-ONLY / B2B]` | Partner portals | B2B affiliate / commission onboarding + GST/KYC (no public free key) | Real seat inventory, operator fares, boarding points | Primary Commercial Path |
| **Bus** | **Open SRTC / GTFS Feeds** (`TGSRTC`, `KSRTC`, `UPSRTC`, `Delhi OTD`, `India_GTFS`) | Public open datasets (`ODbL` / `CC-BY` / `GODL`) | Free / Open Data (`0` API burn) | Published static bus stops & schedules (`TIMETABLE` only, no seat stock) | Honest Timetable Fallback |

---

## 3. Empirical 30-Route Stratified Bake-Off (`R10c`)

All 30 routes span 5 strata (`metro-metro`, `metro-small`, `small-small`, `overnight`, `edge/terminal/no-direct`) tested on **Saturday `2026-12-05`**:
- Note on Cross-Mode Station vs Airport Resolution: `R06` (`PUNE->ADI`) & `R12` (`ADI->BVC`) initially returned 0 rail results when queried with **airport IATA codes (`PNQ`, `AMD`)** before normalizing to railway codes (`PUNE`, `ADI`), demonstrating why canonical `stationId <-> airportIata` master resolution (`R2`) is mandatory before calling rail providers.

### Aggregate Observed Telemetry (`2 December 2026`)

| Provider / Source | Mode | Probed Routes | HTTP 200 Rate | Routes w/ Valid Results | Total Items Returned | Precision / Overlap vs Live IRCTC | Latency (`p50` / `p95` / `max`) | Remaining Quota After Bake-Off |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`irctc-indian-railway-pnr-status`** | Rail | `30` (plus `2` code-corrected re-runs) | **`30/30` (100%)** | **`29/30`** (`R25 BPL->DBRG` truly has 0 direct) | **`451` Saturday trains** (`+13` on `R06/R12` = `464`) | Reference Ground Truth (`100%`) | **`359 ms` / `712 ms` / `1,125 ms`** | **`62 / 100`** (`~499,994 / 500k` autocomplete) |
| **Static Timetable (`DataMeet` ~2016)** | Rail | `30` (`PUNE->ADI`, `ADI->BVC` aligned) | `N/A` (local) | `27/30` (`2` false empties: `SHM->CAPE`, `MAQ->CSMT`) | `371` legacy trains (incl. `17+4` on `R06/R12` = `392` minus outdated `PNQ/AMD`) | **`131 / 451` (`29.0%` Recall)** / **`35.3%` Precision** | `< 2 ms` warm (`~697 ms` cold load) | Unlimited (Local) |
| **`irctc-train-api`** | Rail | Probed in `R10a` | `0%` search (`429`) / `100%` autocomplete | Quota exhausted | `0` (`HTTP 429`) | N/A | `1,176 ms` autocomplete / `>15s` -> `429` | **`0 / 10` (`EXHAUSTED`)** |
| **`irctc1`** | Rail | Probed in `R10a` | `0%` (`403`) | Unsubscribed | `0` (`HTTP 403`) | N/A | `1,627 ms` | Unsubscribed |
| **`skyscanner-flights4`** | Flight | `21` unique Indian airport pairs | **`21/21` (100%)** | **`21/21`** (`17` w/ non-stop) | **`308` INR flight offers** | Live aggregator truth | **`6,568 ms` / `8,445 ms` / `10,587 ms`** (cold `>15s` risk noted in `R10a`) | **`77 / 100`** |
| **`Aviationstack`** | Flight | Probed in `R10a` | `0%` (`401`) | Invalid key + free plan non-commercial | `0` | N/A | `1,040 ms` | Unusable on free tier |
| **`BUS_API_*` (Current)** | Bus | All | `0%` (`503`) | Unconfigured | `0` | N/A | N/A | None configured |

### Highlights from Per-Route Divergence (Why Live + Current Master Data Matters)
1. **`R02 NDLS->CSMT`:** Live IRCTC returned `16` Saturday trains; static DataMeet returned `1` (`overlap = 1`), missing 15 active services (including CSMT/LTT Rajdhani/Duronto/Vande Bharat changes).
2. **`R10 MAS->MDU`:** Live returned `18` trains; static returned `1` (`overlap = 0`).
3. **`R28 SHM->CAPE` & `R30 MAQ->CSMT`:** Live returned `1` and `11` trains respectively; static DataMeet returned **`0`** (false-empty error if used as sole source).
4. **`R24 BPL->VGLJ` (Renamed Jhansi):** Static snapshot listed **`83`** trains blindly (no day-of-week filter); Saturday `2026-12-05` actually runs **`43`** trains (`29` matched IDs), leaving `54` phantom non-running trains if static data is shown un-filtered!
5. **`R01 NDLS->MAS`:** Both live (`5`) and static (`3`) matched `12622`, `12616`, `12434` cleanly; static missed `2` newer/alternate services.
6. **Autocomplete Accuracy (`irctc-indian-railway-pnr-status`):** `prayagraj` -> `PRYJ`, `ddu` -> `DDU`, `ayodhya` -> `AYC`, `jhansi` -> `JHS`, `secunderabad` -> `SC` (`5/5` exact matches, `p50 = 201 ms`).

---

## 4. Weighted Bake-Off Scorecards (`0–10` per criterion -> Weighted `0–100`)

### A. Rail Providers
| Candidate | Accuracy (35%) | Freshness (20%) | Coverage (15%) | Reliability / Latency (10%) | Cost / Quota (10%) | ToS / Continuity (10%) | Weighted Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`irctc-indian-railway-pnr-status` (Live)** | 9.2 (`3.22`) | 9.0 (`1.80`) | 9.5 (`1.43`) | 9.2 (`0.92`, p50 359ms) | 4.5 (`0.45`, only 100/mo free) | 6.5 (`0.65`, RapidAPI aggregator) | **`84.7 / 100` (Primary Active)** |
| **RailCore (Commercial Paid)** `[DOCS-ONLY]` | 9.0 (`3.15`) | 9.0 (`1.80`) | 9.5 (`1.43`) | 8.5 (`0.85` est.) | 9.2 (`0.92`, ₹699/40k) | 8.5 (`0.85`, B2B GST/SLA) | **`90.0 / 100` (Best Commercial Upgrade)** |
| **Static DataMeet (~2016 Open Snapshot)** | 3.5 (`1.23`, 29% recall) | 1.0 (`0.20`, ~2016 stale) | 8.0 (`1.20`) | 9.5 (`0.95` local) | 10.0 (`1.00`, free) | 9.5 (`0.95`, open licence) | **`55.3 / 100` (Offline/Fallback Only)** |
| **`irctc-train-api` (Configured Primary Bug)** | 5.0 (`1.75`) | 5.0 (`1.00`) | 6.0 (`0.90`) | 2.0 (`0.20`, `>15s` + `429`) | 1.0 (`0.10`, 10/mo limit) | 6.0 (`0.60`) | **`45.5 / 100` (Replace)** |
| **`irctc1` (Hardcoded in 4 handlers)** | 0.0 | 0.0 | 0.0 | 0.0 (`403` unsubscribed) | 2.0 (`0.20`) | 5.0 | **`< 10 / 100` (Remove/Flag)** |

### B. Flight Providers
| Candidate | Accuracy (35%) | Freshness (20%) | Coverage (15%) | Reliability / Latency (10%) | Cost / Quota (10%) | ToS / Continuity (10%) | Weighted Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`skyscanner-flights4` (Active)** | 9.0 (`3.15`) | 9.0 (`1.80`) | 9.5 (`1.43`, 21/21 Indian pairs) | 6.2 (`0.62`, p50 6.6s, cold `>15s`) | 4.5 (`0.45`, 100/mo free) | 6.0 (`0.60`, RapidAPI partner restriction) | **`80.5 / 100` (Primary Dev/Low-Vol)** |
| **Duffel** `[DOCS-ONLY]` | 9.5 (`3.33`) | 9.5 (`1.90`) | 9.0 (`1.35`) | 8.8 (`0.88`) | 8.5 (`0.85`, sandbox free + `$0.005`/search) | 9.5 (`0.95`, licensed GDS/NDC) | **`92.6 / 100` (Best Production Flight)** |
| **AeroDataBox** `[DOCS-ONLY]` | 8.0 (`2.80`) | 8.5 (`1.70`) | 8.5 (`1.28`, status/delay only) | 8.5 (`0.85`) | 7.5 (`0.75`, ~600 units free) | 8.5 (`0.85`) | **`82.3 / 100` (Flight Delay/Schedule Only)** |
| **Aviationstack (Free Key)** | 0.0 (`401`) | 0.0 | 4.0 | 0.0 | 1.0 (non-commercial) | 1.0 (no HTTPS, banned commercial) | **`< 10 / 100` (Retire Free Tier)** |
| **Amadeus Self-Service** | — | — | — | — | — | 0.0 (Sunset 17 Jul 2026) | **DISQUALIFIED** |

### C. Bus Providers
| Candidate | Accuracy (35%) | Freshness (20%) | Coverage (15%) | Reliability / Latency (10%) | Cost / Quota (10%) | ToS / Continuity (10%) | Weighted Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **redBus SeatSeller / AbhiBus / TBO B2B** `[DOCS-ONLY]` | 9.5 (`3.33`) | 9.5 (`1.90`) | 9.5 (`1.43`) | 8.5 (`0.85`) | 7.5 (`0.75`, commission model) | 9.5 (`0.95`, official B2B) | **`92.1 / 100` (Required Live Path)** |
| **Open SRTC / GTFS Feeds** `[OPEN-TIMETABLE]` | 7.2 (`2.52`, static routes) | 3.0 (`0.60`, seasonal) | 5.5 (`0.83`, SRTC states) | 9.5 (`0.95`, local) | 10.0 (`1.00`, free ODbL/GODL) | 9.5 (`0.95`) | **`68.5 / 100` (Honest Timetable Slot)** |
| **Synthetic `ESTIMATE` Fallback (Legacy Bug)** | 1.0 (`0.35`, fake fares/speeds) | 0.0 | — | — | — | 0.0 (violates Rule 1 & 3) | **REMOVED** |
