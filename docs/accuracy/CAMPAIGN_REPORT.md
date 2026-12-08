# TravelMate AI Verification Campaign Report (`/docs/accuracy/CAMPAIGN_REPORT.md`)

**Date:** 2 December 2026  
**Requirements:** `R7a`–`R7g`, `R9a`  
**Branch:** `fix/accuracy-engine`  
**Primary Execution Artifacts:**
- Campaign Summary JSON: [`tests/campaign/campaign_summary.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tests/campaign/campaign_summary.json)
- Independent Blind Audit JSON: [`tests/campaign/independent_audit.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tests/campaign/independent_audit.json)
- Dated Key-Stripped API Replay Corpus: [`tests/campaign/recordings/bakeoff-2026-12-02.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tests/campaign/recordings/bakeoff-2026-12-02.json)

---

## 1. Executive Verification Summary

| Metric / Gate | Observed Result | Source Artifact |
| :--- | :--- | :--- |
| **Campaign Execution Date** | `2 December 2026` (post-final code edit) | `tests/campaign/campaign_summary.json` |
| **Consecutive Clean Iterations** | **`50 / 50`** (`iterationsCompleted: 50`) | `tests/campaign/runCampaign.mjs` |
| **Total Campaign Scenarios** | **`2,970`** (`1,200` seeded + `1,770` golden slice checks) | `tests/campaign/campaign_summary.json` |
| **Campaign Failures** | **`0`** (`passRatePercent: 100%`) | `tests/campaign/campaign_summary.json` |
| **95% Wilson CI Lower Bound** | **`99.87%`** ($n = 2,970, z = 1.96$) | `tests/campaign/campaign_summary.json` |
| **Evaluation Latency (`ms`)** | **`p50 = 0.4 ms`**, **`p95 = 25.91 ms`**, **`p99 = 48.03 ms`**, `max = 304.67 ms` | `tests/campaign/campaign_summary.json` |
| **Independent Blind Audit (Agent 75)** | **`107 / 107` Passed (`0` Failures)** in `452.3 ms` (`2026-12-02T10:45:05.327Z`) | `tests/campaign/independent_audit.json` |

---

## 2. Campaign Design & Stratified Coverage (`tests/campaign/runCampaign.mjs`)

Every campaign iteration executes **24 seeded scenarios across 6 strata** plus a rotating subset of **120 fixed golden regression cases** (with the complete 120-case suite executed on Iterations `1`, `25`, and `50`):

1. **Strata 0–1 (Rail & Split-Recovery Graph + Geometry Invariants):** Random junction-to-junction (`activeHubCodes`) and major city-pair searches across dates `2026-12-02` through `2027-03-10` and classes `SL/3A/2A/1A/CC`, asserting `assertRouteEngineInvariants` (monotonic direct durations, `legDuration > 0`, `MCT >= 35 min`, `slack <= 720 min`, distinct split train numbers, ellipse detour ratio $\le 1.21$ for $\le 600$ km / $\le 1.16$ for $> 600$ km, cross-track distance $\le \max(125, 0.25 \cdot d_{OD})$, forward along-track projection $\in [0.05, 0.95]$, and $\ge 3$ distinct tier hubs when available).
2. **Stratum 2 (Multimodal Combination Safety):** Randomized city-pair calls to `generateMultimodalRoutes`, asserting `assertMultimodalInvariants` (positive totals, `ESTIMATE` legs strictly keep `depart: null` and `arrive: null` with explicit schedule disclaimers, zero Pune detours on Delhi $\to$ Chennai).
3. **Stratum 3 (Canonical Resolver, Aliases & Airport Mapping):** Misspellings (`Bengluru`, `Hydrabad`, `Chenai`), historical names (`Mughalsarai`, `Allahabad`, `Habibganj`, `Calcutta`, `Madras`, `Bombay`), parenthetical strings (`Visakhapatnam (VSKP)`), and random IATA airport checks against the 147-airport master.
4. **Stratum 4 (Dated Live API Replay Consistency):** Validates Saturday `2026-12-05` trains from the key-stripped `2026-12-02T09:42:11.043Z` `irctc-indian-railway-pnr-status` recording against `runsOnDateBitmask`.
5. **Stratum 5 (PNR Heuristics & ML Fail-Closed Guard):** Random `GNWL/PQWL/RLWL/TQWL/RAC` statuses verifying calibrated `0–100` bounds and `mlActive === false` without real consented outcomes.

---

## 3. Fixed Golden Suite (`120` Cases — `tests/campaign/golden120.mjs`)

- **`G001`–`G030` (Core & Bake-Off Corridors):** `NDLS->MAS` (no Pune), `GHY->DBRG`, `SBC->SC`, `NDLS->PNBE`, `NDLS->CSMT`, `LTT->VSKP`, `PRYJ->HWH`, etc.
- **`G031`–`G050` (Metro Clusters, Short-Circuits & Renamed Hubs):** Prevents intra-city hub loops (`DLI->MAS` never via `NDLS/NZM/ANVT`; `NDLS->NZM` and `CSMT->LTT` return `0` routes), validates zero-direct `BPL->DBRG`, SQL injection/empty inputs, modern codes (`RKMP`, `AYC`, `SMVB`, `DDU`), and sanitized parens (`Visakhapatnam (VSKP)`).
- **`G051`–`G075` (Resolver & Master Quality):** Canonical station resolution, legacy aliases, phonetic typos, non-passenger exclusion (`XX-BECE` $\to 0$), and India geographic coordinate bounds.
- **`G076`–`G090` (Airports & Multimodal):** `147`-airport IATA mappings (`Prayagraj->IXD`, `Dibrugarh->DIB`, `MMCT->BOM`, invalid $\to$ `""`) and Delhi $\to$ Chennai hub exclusions.
- **`G091`–`G120` (Chronology, ML Gate, Cache, Conflict Rules & Reference Oracle):** Rejects backward ISO sequences (`2026-12-07T08:00` $\to$ `2026-12-06T10:00`), preserves valid overnight `HH:mm` wraps (`23:30` $\to$ `01:30`), enforces June 2025 `8h`/`9:00 PM` PNR rules, blocks synthetic training samples in `calibrationGate.js`, tests parameter-complete cache keys (`classCode`, `quota`, `passengers`), `C1`/`C3` provider conflict rules, anti-hardcoded-`986`-fare checks, determinism, and independent reference solver (`referenceSolver.mjs`) parity across trunk routes.

---

## 4. Live API Corpus Replay & Endpoint Smoke Verification

- **Replay Corpus (`2026-12-02T09:42:11.043Z`):** Replayed `51` recorded provider route responses (`30` rail routes yielding `451` Saturday trains via `irctc-indian-railway-pnr-status` at `p50 = 359 ms`, vs `29.0%` recall / `35.3%` precision on ~2016 static DataMeet; plus `21` unique Indian airport pairs yielding `308` INR flight offers via `skyscanner-flights4` at `p50 = 6,568 ms`).
- **Live Handler Spot Verification (`smoke_live_handlers.mjs`):**
  - `NDLS -> MAS` Train Search: `HTTP 200`, `count: 5` (including `'GRAND TRUNK EXP'`); immediate cache hit verified (`HTTP 200`, `fromCache: true`).
  - `GHY -> DBRG` Train Search: `HTTP 200`, `count: 8` (including `'DBRT RAJDHANI'`).
  - `Prayagraj (PRYJ) -> Kolkata (HWH)` Flight Search: `HTTP 200`, `count: 15` (including `'IndiGo 6E6841'`, `'₹17,534'`).
  - `Delhi -> Jaipur` Bus Search (no `BUS_API_*` configured): Honest `HTTP 503` (`error: 'provider-unconfigured'`, `count: 0`, zero fabricated buses).

---

## 5. Independent Blind Auditor Summary (`tests/campaign/independentAudit.mjs`)

Executed independently of campaign seeds by Agent `75`:
- **`70 / 70`** randomized blind junction-to-junction graph searches (`BLIND_HUBS`, `2026-12-08` to `2027-02-15`) passed all routing & geometry invariants.
- **`15 / 15`** blind multimodal pairs passed corridor & provenance invariants.
- **`15 / 15`** blind fuzzy/renamed/airport lookups (`Visakhapatnam (VSKP)`, `Sir M. Visvesvaraya Terminal`, `Narmadapuram`, random airports) resolved accurately.
- **`7 / 7`** system contracts verified (`/api/health` zero leaked keys, `/api/recovery?action=stream&once=1` SSE `event: meta`, honest Bus `503`, `LiveResultsPanel.jsx` free of `★ 4.6` with Direct Results ordered strictly before Multi-Modal Combinations, June 2025 `8h` PNR disclosure with `mlActive: false`, `XX-BSPY` cabin excluded, `NDLS->MAS` excludes Pune).

---

## 6. Known Scope Gaps & Production Readiness Disclosure (`Rule 3`, `R7g`)

To keep accuracy claims strictly truthful, the following real-world gaps remain open pending commercial onboarding / operational approvals:
1. **Static Fallback Timetable Vintage:** The local CSR/RAPTOR timetable (`shared/data/raptor_csr.bin`, `T = 5,208` trains, `S = 417,080` stops) is derived from the `~2016` DataMeet snapshot and lacks per-train running-day bitmasks. It is strictly fallback/corridor skeleton infrastructure while live `irctc-indian-railway-pnr-status` provides accurate running-day rail schedules whenever quota is available.
2. **Unconfigured Live Bus Provider (`HTTP 503`):** Without B2B KYC credentials (`redBus SeatSeller` / `AbhiBus` / `TBO`), bus endpoints honestly return `503 provider-unconfigured` rather than synthetic schedules; `shared/data/terminals.json` covers `36` major ISBTs, while Tier-3 bus stops require partner/SRTC feeds.
3. **Developer Quota Ceilings & Distributed Caching:** Current RapidAPI subscriptions (~`58` rail searches and ~`76` flight searches remaining after final verification) are suitable only for low-volume dev/QA (`<= 3` live searches/day), and `UPSTASH_REDIS_REST_*` is unset in `.env.local` (serverless cold starts fall back to per-instance memory cache until Redis credentials are added).
4. **Historical ML Model Dormant (`mlActive: false`):** Synthetic training data is blocked by `calibrationGate.js`; `pnrPredictor.js` uses the transparent rule baseline (`June 2025` `8h`/`9:00 PM` charting rules) until `>= 500` real consented outcomes pass calibration gates.
5. **Open Dev/Prod Dependency Advisory (`c13_dependency_vulnerabilities`):** `react-router` / `react-router-dom` reports an open high-severity advisory requiring a semver-major upgrade (`7.18.7`), intentionally deferred for explicit breaking-change approval rather than modifying dependency constraints unapproved.
