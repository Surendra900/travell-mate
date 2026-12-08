# Configured API Key & Endpoint Audit (`/docs/accuracy/API_AUDIT.md`)

**Audit Date:** 2 December 2026 | **Requirement:** `R10a` (Minimal Calls to Save Quota; Zero Keys Printed)  
**Agents:** Security (`09`), API Keys (`04`), API Fusion (`16`), Live Data Verifier (`18`)  
**Note:** No secret values or query `access_key` strings are printed or committed. All live checks used 1–2 minimal requests per endpoint.

---

## 1. Summary Table of Configured Providers & Health

| Env Var(s) | Provider / Host | Mode | Endpoint(s) Probed | Documented Plan / Limits (Observed Headers / Docs) | Real Probe Result (2 Dec 2026) | Latency | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RAPIDAPI_TRAIN_HOST`, `RAPIDAPI_KEY` | **irctc-train-api** (`irctc-train-api.p.rapidapi.com`, `quantumbits1011`) | Rail | `/api/v1/search-station`, `/api/v1/trains-between-stations` | `BASIC` tier: **`10` requests / month** (`x-ratelimit-requests-limit: 10`), `500,000` hard cap | `/search-station` -> **HTTP 200**; `/trains-between-stations` timed out `>15s` on probe 1, then returned **HTTP 429 Monthly Quota Exceeded (`0 / 10` remaining, reset `~801,923s` ≈ 9.3 days)** | `1,176 ms` (station) / `>15,000 ms` -> `429` (search) | **EXHAUSTED (429) & TOO LOW QUOTA (`10/mo`)** |
| `IRCTC_API_BASE_URL` | **irctc1** (`irctc1.p.rapidapi.com`) | Rail | `/api/v3/trainBetweenStations` *(plus `status.js`, `live-station.js`, `seat-availability.js`, `station-search.js`)* | Unsubscribed on current `RAPIDAPI_KEY` | **HTTP 403 `"You are not subscribed to this API."`** — AND app's `_rapidapiRail.js` sends `irctc-train-api` headers + paths TO `irctc1` base URL! | `1,627 ms` | **BROKEN / UNSUBSCRIBED (403) + HOST MISMATCH BUG** |
| `RAPIDAPI_PNR_HOST`, `RAPIDAPI_PNR_KEY` | **irctc-indian-railway-pnr-status** (`irctc-indian-railway-pnr-status.p.rapidapi.com`) | Rail / PNR | `/between/NDLS/MAS?date=05-12-2026` *(schema also includes `/getPNRStatus/{pnr}`, live status, coach, fare, schedule, station autocomplete)* | **`100` req/reset period** (`99` remaining, `~802,540s` ≈ 9.3 days); **`500,000` autocomplete req limit** (`499,999` remaining) | **HTTP 200 OK** (`success: true`, `5` real NDLS→MAS trains w/ `running_days`, `runs_on`, `travel_time`, `generatedTimeStamp`) | `3,163 ms` | **ACTIVE & HEALTHY** (Currently wired *only* to `pnr.js`, unused by train search!) |
| `RAPIDAPI_FLIGHT_HOST`, `RAPIDAPI_FLIGHT_KEY` | **Skyscanner Flights** (`skyscanner-flights4.p.rapidapi.com`) | Flight | `/api/v1/search?origin=DEL&destination=MAA&date=2026-12-05...` | **`100` req/reset period** (`98` remaining, `~977,829s` ≈ 11.3 days); Skyscanner terms prohibit aggressive/unauthorized caching & redistribution without partner rights | Probe 1 (cold) **timed out at `15,014 ms`** (`api/flights/search.js` timeout = `15,000 ms`!); Probe 2 (warm, `30s` limit) -> **HTTP 200 OK (`15` real INR flights)**; `/api/v1/getSupportedMarkets` returned `404` | `>15,000 ms` cold / `1,358 ms` warm | **WORKING WHEN WARM, BUT COLD LATENCY `>15s` + `100/mo` LIMIT + NO APP CACHING** |
| `AVIATIONSTACK_API_KEY`, `AVIATIONSTACK_BASE_URL` | **Aviationstack** (`api.aviationstack.com/v1`) | Flight | `/v1/flights?dep_iata=DEL&arr_iata=MAA&limit=1` | Free tier: **`100` req/mo**, **non-commercial only**, **HTTP only (no HTTPS)**, future flight dates gated behind paid plan | **HTTP 401 `invalid_access_key`** (`"You have not supplied a valid API Access Key."`) | `1,040 ms` | **INVALID / EXPIRED KEY (401) + FREE TIER NON-COMMERCIAL** |
| `BUS_API_URL`, `BUS_API_KEY`, `BUS_API_ALLOWED_HOSTS` | *(None)* (`BUS_API_PROVIDER="fallback"`) | Bus | `/api/buses/search` | None configured | Always returns **HTTP 503 `provider-unconfigured`** while UI synthesizes fake `ESTIMATE` bus entries | N/A | **UNCONFIGURED** |
| `DATA_GOV_API_KEY`, `DATA_GOV_RAIL_TIMETABLE_URL` | **OGD India** (`api.data.gov.in`, resource `13051d52-05c2-4130-9e7b-891bdde84076`) | Static Rail | `?format=json&limit=1` | `GODL-India` Open Data Licence (commercial use + local caching permitted with attribution) | **HTTP 403 `"Key not authorised"`** | `492 ms` | **UNAUTHORIZED KEY (403)** |
| `OPENROUTESERVICE_KEY` | **OpenRouteService** (`api.openrouteservice.org/v2`) | Geo / Driving | `/v2/directions/driving-car` | Self-service tier (not currently imported by runtime handlers) | **HTTP 410 `"Deprecated HeiGIT API URL"`** | `1,043 ms` | **DEPRECATED / DEAD (410)** (Unused in app runtime) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | **Upstash Redis** | Cache & Rate Limit | REST `/pipeline`, `/get`, `/set` | Unconfigured in `.env.local` | Falls back to single-instance `MEMORY_CACHE`; also `api/_cache.js:105` uses invalid Upstash `/set` JSON format (`{value, ex}`) | N/A | **UNCONFIGURED + CACHE WRITE FORMAT BUG** |

---

## 2. Detailed Provider Findings & Contractual/Technical Notes

### A. Railway Providers (Critical Wiring + Quota Split)
1. **Why Live Train Endpoints Fail Together:**
   - `.env.local` sets BOTH `RAPIDAPI_TRAIN_HOST="irctc-train-api.p.rapidapi.com"` AND `IRCTC_API_BASE_URL="https://irctc1.p.rapidapi.com"`.
   - In `api/trains/_rapidapiRail.js:103-105`, `getRapidConfig()` reads `host` from `RAPIDAPI_TRAIN_HOST` (`irctc-train-api.p.rapidapi.com`) and `base` from `IRCTC_API_BASE_URL` (`https://irctc1.p.rapidapi.com`).
   - Thus every `search.js` call sends **host header `irctc-train-api` and path `/api/v1/trains-between-stations` to URL host `irctc1.p.rapidapi.com`!** Meanwhile `status.js`, `live-station.js`, `seat-availability.js`, and `station-search.js` call `irctc1`-only paths (`/api/v1/liveTrainStatus`, `/api/v3/getLiveStation`, `/api/v2/checkSeatAvailability`, `/api/v1/searchStation`) against `irctc1`, where the key is **HTTP 403 unsubscribed**.
   - Even after fixing the host mismatch to `irctc-train-api`, its current `BASIC` subscription allows only **10 requests per month** (now `0` remaining for ~9.3 days) and cold queries can exceed `15s`.
   - Conversely, **`RAPIDAPI_PNR_HOST` (`irctc-indian-railway-pnr-status.p.rapidapi.com`)** works cleanly (`HTTP 200`, `3.16s`), returns `generatedTimeStamp`, running days bitmasks (`1000000`), and covers train search, status, schedule, live station board, and `500,000` autocomplete calls — **but has only `99/100` search calls left** this period unless upgraded or strictly cached/coalesced.

### B. Flight Providers
1. **Skyscanner (`skyscanner-flights4.p.rapidapi.com`):** Real live INR flights work (`HTTP 200`, 15 itineraries on `DEL->MAA`), **except**:
   - Cold cache-miss latency exceeded the hardcoded `15_000 ms` timeout in `api/flights/search.js:166`, causing spurious total timeouts on the first user search (`15,014 ms`).
   - `api/flights/search.js` imports `withCache` and `CACHE_TTL` (`line 2–3`) **but never calls `withCache`**, burning two external API calls on every single search out of a **`100`/month** quota.
2. **Aviationstack (`AVIATIONSTACK_API_KEY`):** Currently returns **HTTP 401 `invalid_access_key`**. Even with a fresh free key (`100/mo`), apilayer/Aviationstack terms restrict the free tier to **non-commercial HTTP-only** status queries without future dates (`S0` / official docs verified 2 Dec 2026).

### C. Environment Quoting Audit
- Multiple `.env.local` values (`RAPIDAPI_TRAIN_HOST`, `IRCTC_API_BASE_URL`, `RAPIDAPI_KEY`) wrap strings in literal double quotes (`"`). Vite `loadEnv` handles quoted `.env` values during dev, whereas plain Node scripts or custom env loaders reading raw strings without unquoting can fail header parsing.

---

## 3. Keys Requiring Action from User (`R10a` Gate)

1. **`RAPIDAPI_KEY` / `RAPIDAPI_TRAIN_HOST` (`irctc-train-api`):** Monthly quota **0 / 10 exhausted (`429`)**; **`irctc1.p.rapidapi.com` (`IRCTC_API_BASE_URL`)** **not subscribed (`403`)**. Please confirm whether to upgrade `irctc-indian-railway-pnr-status` (currently `99 / 100` active & working cleanly) / subscribe to a higher rail tier, or replace with another R10b bake-off candidate.
2. **`AVIATIONSTACK_API_KEY`:** **Invalid (`401 invalid_access_key`)** + free plan forbids commercial HTTPS use. Replace with a valid key (commercial tier if kept) or rely on Skyscanner + an R10b flight candidate (e.g., AeroDataBox / Amadeus / Duffel production).
3. **`DATA_GOV_API_KEY`:** **Unauthorized (`403 Key not authorised`)** for OGD timetable resource `13051d52-05c2-4130-9e7b-891bdde84076`. Re-issue/activate key if we want live `data.gov.in` timetable refreshes.
4. **`BUS_API_URL` / `BUS_API_KEY`:** **Unconfigured**. Supply an official B2B bus partner (redBus/AbhiBus/Travelyaari/TBO) or approve SRTC/GTFS open feed integration + honest `"Live bus provider not configured"` UI handling without fake estimates.
5. **`OPENROUTESERVICE_KEY`:** Returns **HTTP 410 Deprecated HeiGIT API URL** (unused in active routes — can remove or update URL if needed).
