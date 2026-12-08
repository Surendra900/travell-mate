# Provider Architecture, Quota Math & Decision Matrix (`/docs/accuracy/PROVIDER_DECISION.md`)

**Date:** 2 December 2026 | **Requirements:** `R10d`, `R10e`, `R10f`, `R10g`, `R10h`  
**Decision Status:** Pending Final User Approval on Commercial Upgrades ("Point 2" at handover)

---

## 1. Executive Decision Summary (`R10h`)

1. **Immediate Runtime Re-Wiring (Zero Extra Spend, Same Account Keys):**
   - Switch active Rail live provider flag from broken/exhausted **`irctc1` (`403`) + `irctc-train-api` (`429 0/10`)** to our already-active, subscribed **`irctc-indian-railway-pnr-status.p.rapidapi.com`** (`100%` HTTP 200 across `30/30` bake-off routes, `p50 = 359 ms`, `62` searches + `499,994` autocomplete remaining). *(Implemented cleanly behind feature-flag adapter `RAIL_PROVIDER=auto|irctc-pnr-status|irctc-train-api|timetable` so switching back or upgrading is 1 env var.)*
   - Fix `api/flights/search.js` to wrap **Skyscanner (`skyscanner-flights4`)** inside parameter-complete Upstash/Memory caching + `26s` cold timeout + 1 warm retry (eliminating the `15s` cold-timeout failure), while removing unauthenticated `Aviationstack` from critical path unless `AVIATIONSTACK_COMMERCIAL=true`.
   - Remove all fabricated `ESTIMATE` Bus entries when `BUS_API_URL`/`BUS_API_KEY` are absent; surface honest `"No live bus partner configured"` state (`503` / structured empty state + official operator deep links) + pluggable GTFS open-timetable slot.
2. **Recommended Production Upgrades (When Scaling Beyond `~3` Live Searches/Day):**
   - **Rail:** Subscribe to **RailCore Starter (₹699/mo for `40,000` calls)** (or **RailKit Hobby ₹59/mo for `5,000` calls** for early beta) with official **CRIS/IRCTC PSP** deferred to funded commercial booking scale (~₹50L bank guarantees + CERT-In).
   - **Flights:** Keep **Duffel** (free unlimited sandbox -> pay-as-you-go `$3/order + 1% + 1,500` free searches/order, `$0.005/search`) for production commercial booking & ToS safety, optionally pairing **AeroDataBox** for flight delay status. *(Avoid Amadeus Self-Service — shut down 17 Jul 2026; avoid free Aviationstack — non-commercial HTTP only).*
   - **Buses:** Complete **redBus SeatSeller / AbhiBus / TBO B2B** KYC/GST onboarding (`0` free public bus inventory APIs exist without scraping).

---

## 2. Quota & Traffic Math (`100` / `1,000` / `10,000` Searches/Day — `R10d`)

### A. Per-Search Provider Call Multiplier
| Mode | Naive Legacy App (Uncached + 4 Terminal Pairs + Combo Fan-Out) | New Architecture (Master Cluster Consolidation + RAPTOR Local Graph + Cache/Coalescing) |
| :--- | :--- | :--- |
| **Direct Train** | `2.5–4.0` rail calls/search (`candidatePairs` hits multiple hubs separately without cache) | `1` rail call/miss (prioritized metro pair + cross-terminal alias deduplication), `0` on `120s` TTL cache hit or single-flight coalesce |
| **Direct Flight** | `2` calls/search (Skyscanner uncached + failing Aviationstack) | `1` call/miss (Skyscanner only), `0` on `180s` cache hit or coalesced in-flight promise |
| **Direct Bus** | `1` failing `503` + fake frontend estimate | `0` if unconfigured (short-circuited in registry), `1` cached when B2B partner enabled |
| **Multimodal Combo** | `4–8` blind calls across hubs | **`0–2` calls:** Static RAPTOR + corridor filter computes candidate transfer hubs in `< 5 ms`; live API refreshes only the selected/top corridor legs (`<= 2` calls/miss) |

### B. Daily & Monthly Burn Under Realistic Caching & Single-Flight Coalescing
Assumed conservative realistic corridor zipfian reuse rates within strict freshness TTLs (`Static = 24h`, `Train Search = 120s`, `Flight Search = 180s`, `Live Running/Delay = 60s`):
- **100 searches/day (~3k/mo):** Conservative hit rate `55%` (top corridors repeat frequently within 2-min peak buckets + coalescing).
- **1,000 searches/day (~30k/mo):** Conservative hit rate `72%`.
- **10,000 searches/day (~300k/mo):** Conservative hit rate `82%` + hard daily quota budget guard at `85%` tier capacity (degrading non-critical secondary legs to `TIMETABLE` provenance before returning `429`).

| Scale (Searches / Day) | Naive Uncached Calls / Month (Rail + Flight) | Cached + Coalesced Calls / Month (`Rail` / `Flight`) | Fits Free Tiers (`100/mo`)? | Cheapest Suitable Paid Plan Mix (Monthly) |
| :---: | :---: | :---: | :---: | :--- |
| **Dev / Internal QA (`<= 3` live/day)** | `~180` | **`<= 60` / `<= 40`** | **Yes (Barely, w/ replay fixtures)** | **₹0** (`irctc-indian-railway-pnr-status` `100` + `Skyscanner` `100` + local replay) |
| **`100` searches/day (`3k/mo`)** | `~9,000` rail + `~3,000` flight | **`~2,025` rail + `~1,350` flight** | **No** (exceeds `100/mo` in `< 2` days) | **RailKit Hobby (`₹59` / 5k) OR RailCore Free (`500`) + Starter (`₹699` / 40k)** + **Duffel** (`$6.75` un-offset or offset by 1 booking/mo) |
| **`1,000` searches/day (`30k/mo`)** | `~90,000` rail + `~30,000` flight | **`~12,600` rail + `~8,400` flight** | **No** | **RailCore Starter (`₹699/mo` for 40k)** + **Duffel** (`~$42/mo` gross searches, `$0` if `>= 6` ticket orders/mo) |
| **`10,000` searches/day (`300k/mo`)** | `~900,000` rail + `~300,000` flight | **`~81,000` rail + `~54,000` flight** | **No** | **RailCore Growth (`₹2,499/mo` for 150k)** + **Duffel (`~$270/mo` net minus 1,500 searches/order)** or Airline GDS/Skyscanner commercial |

---

## 3. Cross-Provider Disagreement & Conflict Rules (`R10f`, `R6`)

1. **Master Identity Normalization:** Every provider station/airport code maps to our canonical master ID (`stationMaster`) before merging. Same service key = `(normalizedServiceNumber, originCode, destCode, departureDateIST)`.
2. **When Two Providers Disagree on Status / Times / Cancellation (`ConflictDetector`):**
   - **Rule C1 (Cancellation Overrides Operating):** If `Provider A` marks a train/flight `CANCELLED` or `DIVERTED` while `Provider B` lists scheduled departure, **strictly adopt `CANCELLED`/`DIVERTED`** (safer passenger outcome), log structured disagreement `status_conflict`, and attach warning banner to UI (`disagreements: [...]`).
   - **Rule C2 (Non-Running Weekday vs Scheduled List):** If live running-days bitmask indicates non-operation on queried IST weekday while static timetable includes it, **exclude/downgrade to `"Does not run on selected day"`** rather than advertising an un-boardable train.
   - **Rule C3 (Time Skew `> 15 min`):** Preserve newer live `generatedTimeStamp` as primary time, record alternate time + provider tag in `conflictFlags`, and never silently average timestamps.
   - **Rule C4 (Missing Fare / Undated Status vs Priced Live Offer):** Keep `Aviationstack` / `TIMETABLE` status distinct from priced live offers (`provenance: 'TIMETABLE'`); never overwrite a live dated Skyscanner fare with an undated flight status, nor leak undated flights into a future travel date query without explicit disclosure (`dateScope: 'today-status-only'`).

---

## 4. Key Signup Guide & Verification (`R10g`)

1. Copy `.env.example` to `.env.local` (never quote secrets if unnecessary; adapters strip surrounding `"` safely, and **never commit `.env.local`**).
2. Set **`UPSTASH_REDIS_REST_URL`** and **`UPSTASH_REDIS_REST_TOKEN`** from [Upstash Console](https://console.upstash.com/) — mandatory for distributed quota preservation (`R3`) across Vercel serverless instances.
3. Verify rail keys cleanly without printing secrets via `GET /api/health` (or `node scripts/verify-providers.mjs --health` checking HTTP 200 vs 401/403/429 boolean status).
4. Keep `PROVIDER_SWITCH_COMMERCIAL=false` until commercial provider plans (RailCore / Duffel / redBus SeatSeller) are subscribed and approved.
