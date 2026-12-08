# Environment & Key Inventory (`/docs/pipeline/KEY_INVENTORY.md`)

**Date:** 2 December 2026 | **Branch:** `fix/keys-gtfs-pipeline` | **Agents:** `80`, `04`, `09`, `82`  
**Security Rule:** Zero raw secret values are printed or committed. All sensitive values show length and at most the last 4 characters (`***XXXX`). Non-secret host/flag strings are checked against `.env.example`, `.env.local.example`, and runtime files.

---

## 1. Environment Files Scanned (`K1`)

| File | Present | Byte Size | Lines / Entries | Line Endings |
| :--- | :---: | :---: | :---: | :--- |
| `.env.local` | Yes | `6,091` | `78` entries (`8` duplicate keys inside file) | LF (`0` CRLF) |
| `.env` | No | — | — | — |
| `.env.development` | No | — | — | — |
| `.env.production` | No | — | — | — |
| `.env.example` | Yes | `2,811` | `55` template entries (`13` defaults, `42` blank) | LF |
| `.env.local.example` | Yes | `1,046` | `35` legacy template entries (**contains `VITE_GEMINI_API_KEY` hazard**) | CRLF |

---

## 2. Complete `.env.local` Variable Inventory & 1-Call Probe Verdict (`K1`, `Phase 1`)

### A. Rail Provider Keys & Config
| Variable Name | Key Label | Line | Len / Tail | Provider (Confidence) | Capability & Proposed Role | Live 1-Call Probe Verdict (2 Dec 2026) | Clashes & Problems Found |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `RAILCORE_API_KEY` | `trains_railcore/key_1` | 91 | `40` / `***mmIq` | **RailCore** (`High`) | Train search, station live board, schedules, fares — **Proposed Primary/Tier-1** (`500/mo` free, `10/min`, `100/day`) | **VALID (`HTTP 200`, `557.6 ms`)** (`/stations/NDLS`) | Unwired in `searchTrainsViaAdapter`; only read in `getRailConfig()` |
| `RAILCORE_BASE_URL` | `trains_railcore/url` | 92 | `27` / `***h/v1` | RailCore | REST base URL (`https://ir.railcore.tech/v1`) | Valid (`200`) | None (`v1` already included in base URL) |
| `RAPIDAPI_PNR_KEY` | `trains_rapid_pnr/key_1` | 16 | `50` / `***602a` | **RapidAPI (`irctc-indian-railway-pnr-status`)** (`High`) | Direct search, PNR, fare, schedule, live status — **Proposed Co-Primary Rail** (`100/mo` search, `500k` autocomplete) | **VALID (`HTTP 200`, `703.4 ms` on `/between/NDLS/MAS`; `HTTP 404` on `/autocomplete/station?query=` vs path format)** | Shares identical key `***602a` with `RAPIDAPI_KEY` and `RAPIDAPI_FLIGHT_KEY`; quoted line 16 |
| `RAPIDAPI_PNR_HOST` | `trains_rapid_pnr/host` | 15, **71** | `46` / `***.com` | RapidAPI PNR/Rail host | Host header (`irctc-indian-railway-pnr-status.p.rapidapi.com`) | Valid | **DUPLICATE in `.env.local`** (Line 15 quoted + Line 71 unquoted) |
| `RAPIDAPI_PNR_ENDPOINT` | `trains_rapid_pnr/ep` | 14, **72** | `19` / `/getPNRStatus/{pnr}` | RapidAPI PNR path | PNR endpoint template | Valid | **DUPLICATE in `.env.local`** (Line 14 quoted + Line 72 unquoted) |
| `RAILRADAR_API_KEY` | `trains_railradar/key_1` | 95 | `35` / `***60ba` | **RailRadar** (`High`) | Live status, delays, fares, PNR prediction — **Proposed Backup / Delay Enrichment** (`100/mo` free non-commercial) | **VALID (`HTTP 200`, `725.6 ms`)** (`/v1/lookup/search/stations`) | **Completely UNUSED** (0 code references in repo) |
| `RAILRADAR_BASE_URL` | `trains_railradar/url` | 96 | `24` / `api.railradar.in` | RailRadar | REST base URL | Valid (`200`) | **Completely UNUSED** |
| `RAILKIT_API_KEY` | `trains_railkit/key_1` | 99 | `56` / `***cd03` | **RailKit** (`High`) | PNR, WIMT tracking, seat availability — **Proposed Last-Resort Backup** (`50/mo` free) | **`WRONG_BASE_URL / SDK_REQUIRED` (`HTTP 200` `text/html`)** | `railkit` npm SDK not installed; `.env.local` sets website HTML URL instead of SDK |
| `RAILKIT_BASE_URL` | `trains_railkit/url` | 100 | `18` / `railkit.in` | RailKit | Points to HTML homepage (`https://railkit.in`) | Returns `text/html` | Misconfigured as REST base URL |
| `RAPIDAPI_KEY` | `trains_rapid_legacy/key_1` | 13 | `50` / `***602a` | RapidAPI default (`quantumbits1011` / `irctc1`) (`High`) | Legacy `irctc-train-api` (`10/mo`) & unsubscribed `irctc1` | **`OUT_OF_QUOTA` (`HTTP 429` `0/10` on `irctc-train-api`) / `403 UNSUBSCRIBED` on `irctc1`** | Same key as `RAPIDAPI_PNR_KEY`; `server/config/env.js:13` defaults to broken `irctc1` |
| `RAPIDAPI_TRAIN_HOST` | `trains_rapid_legacy/host` | 17 | `30` / `***.com` | `irctc-train-api.p.rapidapi.com` | Exhausted BASIC `10/mo` plan | `429` exhausted (`0/10`) | Clashes conceptually with `IRCTC_API_BASE_URL` & `TRAIN_API_PROVIDER` |
| `RAPIDAPI_HOST` | `trains_rapid_legacy/host_dup` | 12 | `30` / `***.com` | `irctc-train-api.p.rapidapi.com` | **Dead/Unused alias** (`server/config/env.js:13` only) | Inactive (`429`) | Clashes with `server/config/env.js` fallback default (`irctc1`) |
| `IRCTC_API_BASE_URL` | `trains_rapid_irctc1/url` | 9 | `29` / `***.com` | `https://irctc1.p.rapidapi.com` | Unsubscribed host | **`403 UNSUBSCRIBED`** | Misleading active host URL paired with `TRAIN_API_PROVIDER="rapidapi-irctc1"` |
| `TRAIN_API_PROVIDER` | `trains_flag/legacy` | 26 | `15` / `rapidapi-irctc1` | Legacy selector | Conflicts with `RAIL_PROVIDER=auto` (line 60) | Obsolete flag | **CLASH:** Line 26 selects unsubscribed `rapidapi-irctc1` while line 60 sets `auto` |
| `RAIL_PROVIDER` | `trains_flag/active` | 60 | `4` / `auto` | Rail adapter flag | Adapter selector | Active | Needs ordered key-pool chain awareness |
| `RAIL_DAILY_BUDGET` | `trains_quota/budget` | 66 | `2` / `80` | Quota limiter | Daily soft limit (`80`) | Active in memory | Not persisted across serverless restarts without Redis |

### B. Flight Provider Keys & Config
| Variable Name | Key Label | Line | Len / Tail | Provider (Confidence) | Capability & Proposed Role | Live 1-Call Probe Verdict (2 Dec 2026) | Clashes & Problems Found |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `RAPIDAPI_FLIGHT_KEY` | `flights_skyscanner/key_1` | 19 | `50` / `***602a` | **RapidAPI (`skyscanner-flights4`)** (`High`) | Live priced INR flight offers — **Proposed Primary Live Flight** (`100/period`) | **VALID (`HTTP 200`, `6,150.7 ms`; `75 / 100` remaining)** | Same RapidAPI account key (`***602a`) as `RAPIDAPI_PNR_KEY`; cold requests can exceed browser `15s` `apiClient` timeout |
| `RAPIDAPI_FLIGHT_HOST` | `flights_skyscanner/host` | 18, **75** | `34` / `***.com` | `skyscanner-flights4.p.rapidapi.com` | Skyscanner host | Valid | **DUPLICATE in `.env.local`** (Line 18 + Line 75) |
| `TRAVELPAYOUTS_API_TOKEN` | `flights_travelpayouts/key_1` | 108 | `32` / `***3039` | **Travelpayouts / Aviasales Data API** (`High`) | Cached flight fares/trends & deep links — **Proposed Secondary Flight Price Cache** (`30–600 req/min` free) | **VALID (`HTTP 200`, `1,296.8 ms`)** (`/v2/prices/latest` returned IndiGo DEL->BOM) | **Completely UNUSED** (0 code references) |
| `TRAVELPAYOUTS_BASE_URL` | `flights_travelpayouts/url` | 109 | `29` / `***.com` | Travelpayouts | `https://api.travelpayouts.com` | Valid | **Completely UNUSED** |
| `DUFFEL_API_KEY` | `flights_duffel/key_1` | 112 | `55` / `***zYvk` | **Duffel (Test Mode `duffel_test_`)** (`High`) | NDC flight offers sandbox — **Proposed Dev/Fallback** (unlimited sandbox; paid prod past `1,500:1`) | **VALID SANDBOX (`HTTP 200`, `863 ms`)** (`/air/airports`) | Test key (`duffel_test_`) MUST NEVER be mixed into live customer bookings; unwired in `flightAdapter.js` |
| `AERODATABOX_API_KEY` | `flights_aerodatabox/key_1` | 104 | `50` / `***e15f` | **AeroDataBox (RapidAPI)** (`High`) | Live flight status / airport boards (no fares) | **TIMEOUT (`>12,015 ms` on `/airports/iata/DEL`)** | **KEY CLASH / ToS FLAG:** Uses a **SECOND RapidAPI key (`***e15f`)** distinct from `***602a`! Also unwired in code |
| `AERODATABOX_HOST` | `flights_aerodatabox/host` | 105 | `26` / `***.com` | `aerodatabox.p.rapidapi.com` | Host header | Timeout | Unwired |
| `AVIATIONSTACK_API_KEY` | `flights_aviationstack/placeholder` | 2 | `11` / `***IVE]` | Aviationstack | Decommissioned placeholder (`[INACTIVE]`) | **PLACEHOLDER (`len 11`)** | Ignored cleanly by `readSecretEnv`, though `AVIATIONSTACK_COMMERCIAL=false` on Line 63 |
| `AVIATIONSTACK_BASE_URL` | `flights_aviationstack/url` | 3 | `32` / `***m/v1` | Aviationstack | Base URL | Unused | Leave inactive |
| `AVIATIONSTACK_COMMERCIAL` | `flights_flag/av_comm` | 63 | `5` / `false` | Gate flag | Disables non-commercial HTTP Aviationstack | Valid guard | Keep `false` |
| `FLIGHT_PROVIDER` | `flights_flag/active` | 61 | `4` / `auto` | Flight flag | Adapter selector | Active | Single provider (`skyscanner-flights4`) currently wired |
| `FLIGHT_DAILY_BUDGET` | `flights_quota/budget` | 67 | `2` / `80` | Quota budget | Daily limit (`80`) | Active | In-memory only without Redis |

### C. Bus, GTFS & Open Data Keys
| Variable Name | Key Label | Line | Len / Tail | Provider (Confidence) | Capability & Proposed Role | Live 1-Call Probe Verdict (2 Dec 2026) | Clashes & Problems Found |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `DELHI_OTD_API_KEY` | `bus_delhi_otd/key_1` | 115 | `32` / `***GIMz` | **Delhi Open Transit Data (`otd.delhi.gov.in`)** (`High`) | Official Delhi DTC/Cluster live `VehiclePositions.pb` (`530 KB`) — **Primary Delhi RT Bus** | **VALID (`HTTP 200`, `847.2 ms`, `530,714` bytes)** | **Completely UNUSED** in codebase |
| `DELHI_OTD_BASE_URL` | `bus_delhi_otd/url` | 116 | `24` / `https://otd.delhi.gov.in` | Delhi OTD | Official RT protobuf endpoint | Valid | **Completely UNUSED** |
| `BUS_API_PROVIDER` | `bus_flag/active` | 4, **62** | `8` / `fallback` | Bus adapter flag | Unconfigured B2B mode (`503`) | Returns `503` | **DUPLICATE in `.env.local`** (Line 4 quoted + Line 62 unquoted) |
| `BUS_DAILY_BUDGET` | `bus_quota/budget` | 68 | `3` / `100` | Quota budget | Daily limit (`100`) | Active | Unused while bus unconfigured |
| `DATA_GOV_API_KEY` | `etl_ogd/placeholder` | 5 | `11` / `***IVE]` | data.gov.in | `[INACTIVE]` placeholder | **PLACEHOLDER (`len 11`)** | Replaced cleanly by `India_GTFS` |
| `DATA_GOV_PROVIDER` | `etl_ogd/provider` | 6 | `25` / `***able` | OGD identifier | Legacy ETL tag | Unused | Keep optional |
| `DATA_GOV_RAIL_TIMETABLE_URL` | `etl_ogd/url` | 7 | `69` / `***4076` | OGD resource URL | Legacy ETL resource | Unused | Keep optional |
| `OPENROUTESERVICE_KEY` | `geo_ors/placeholder` | 11 | `11` / `***IVE]` | OpenRouteService (`HTTP 410` retired) | `[INACTIVE]` placeholder | **PLACEHOLDER (`len 11`)** | Referenced only in unused `server/config/env.js:14` |

### D. Cache, AI, Auth, Database & Vercel Build Variables
| Variable Name | Key Label | Line | Len / Tail | Provider (Confidence) | Capability & Proposed Role | Live 1-Call Probe Verdict (2 Dec 2026) | Clashes & Problems Found |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | `cache_upstash/url_1` & `url_2` | **80, 82** | `41` vs `35` / `***h.io` | **Upstash Redis** (`High`) | Distributed cache, rate-limit, quota store | **CLASH: Line 80 `FETCH_ERROR` (`network_error`)**; **Line 82 `HTTP 200 PONG` (`579.1 ms`)** | **CRITICAL DUPLICATE URL** inside `.env.local` (line 80 stale dead URL overwritten by line 82 working URL) |
| `UPSTASH_REDIS_REST_TOKEN` | `cache_upstash/token_1` | 81 | `62` / `***Y5Yw` | Upstash Redis | Bearer token matching Line 82 URL | **VALID (`200 PONG` w/ line 82)** | — |
| `GEMINI_API_KEY` | `ai_gemini/key_1` | **8, 86** | `11` vs `53` / `***tN7A` | **Google Gemini (`generativelanguage`)** (`High`) | TravelMate AI chat, NL query parse, rationales — **Primary AI** | **Line 8 `[INACTIVE]` overwritten by Line 86 (`HTTP 200`, `50` models); RUNTIME FAILS `404`x5 + TTS `400/429` + `12s` timeouts in `aiProvider.js`!** | **DUPLICATE in `.env.local`** (`len 53` prefix `AQ....` is valid; `aiProvider.js` hardcodes deprecated `gemini-1.5-*` / `gemini-2.0-flash` models causing `17s–38s` waterfall failures!) |
| `SAMBANOVA_API_KEY` | `ai_samba/placeholder` | 20 | `11` / `***IVE]` | SambaNova | Fallback LLM (`[INACTIVE]`) | **PLACEHOLDER** | Skipped by `[` check; falls back to silent offline `smart-copilot` |
| `SAMBANOVA_FALLBACK_MODEL` | `ai_samba/fallback_model` | 23 | `11` / `[SENSITIVE]` | SambaNova config | Fallback model string | **BROKEN PLACEHOLDER** (`[...` not filtered in `api/assistant.js:481`) | **BUG:** `api/assistant.js:481` reads directly without placeholder guard! |
| `SAMBANOVA_*` (`BASE_URL`, `MODEL`, `ASSISTANT_MODEL`, `TRANSLATION_MODEL`) | `ai_samba/models` | 21,22,24,25 | `27` | SambaNova | Model configuration | Valid strings | Inactive while `SAMBANOVA_API_KEY` is placeholder |
| `VITE_CLERK_PUBLISHABLE_KEY` | `auth_clerk/pub` | 48 | `59` / `***ldiQ` | Clerk | Public publishable key (`pk_test_...`) | Client public key (expected `VITE_`) | Unquoted |
| `CLERK_SECRET_KEY` | `auth_clerk/secret` | 51 | `50` / `***flYj` | Clerk | Server admin/auth validation (`sk_test_...`) | **VALID (`HTTP 200` on `/v1/users?limit=1`, `913.5 ms`)** | Unquoted; missing from `.env.example`! |
| `CLERK_ISSUER_URL` | `auth_clerk/issuer` | 54 | `45` / `***.dev` | Clerk | JWT issuer URL | Valid | Unquoted |
| `VITE_SUPABASE_URL` | `db_supabase/url` | 55 | `40` / `***e.co` | Supabase | Public project URL | **`FETCH_ERROR` (`network_error`, `89.3 ms`)** | Project DNS unreachable/paused; mixed double-quotes vs unquoted |
| `VITE_SUPABASE_ANON_KEY` | `db_supabase/anon` | 56 | `46` / `***49Qy` | Supabase | Client anon key (`VITE_` intentional) | Unreachable project | Supabase paused/deleted |
| `SUPABASE_SERVICE_ROLE_KEY` | `db_supabase/service` | 57 | `41` / `***Dlej` | Supabase | Server admin key | **`FETCH_ERROR` (`network_error`)** | Supabase paused/deleted |
| `NX_DAEMON`, `TURBO_*` (4), `VERCEL_*` (15) | `build_ci_vercel/*` | 10, 27–46 | Various | Vercel / CI | Pulled via `vercel env pull`; mostly empty | **POLLUTES `.env.local`:** `VERCEL="1"`, `VERCEL_ENV="production"` tricks server security/logging checks into thinking local dev is production Vercel! | **`api/_security.js:94,176`** checks `process.env.VERCEL`! Running local dev with `VERCEL="1"` alters CORS & rate-limit behavior! |
| `VITE_GEMINI_API_KEY` *(Template hazard)* | `ai_gemini/leak_risk` | **Not in `.env.local`** (is in `.env.example:37` & `.env.local.example:49`) | `0` | Google Gemini | Client-bundle exposure hazard | Empty in `.env.local` | **`VITE_` prefix exposes server keys to browser bundles (`vite.config.js:111`) — MUST BE REMOVED from templates!** |

---

## 3. Proposed `.env.local` Standardized Naming & Cleanup (`K3` — Awaiting User Approval)

Under Rule 1 (`Do not rewrite or copy .env.local; propose edits and wait for my approval`), we will support **backward-compatible aliases** in the unified config module while recommending you clean `.env.local` to the `PROVIDER_<NAME>_KEY_1` convention after approval:
* **Remove stale duplicates & placeholders:** Delete duplicate line 80 (`UPSTASH_REDIS_REST_URL` dead host), line 8 (`GEMINI_API_KEY="[INACTIVE]"`), lines 14–15/18/4 duplicates (`RAPIDAPI_PNR_*`, `RAPIDAPI_FLIGHT_HOST`, `BUS_API_PROVIDER`), `SAMBANOVA_FALLBACK_MODEL="[SENSITIVE]"`, `TRAIN_API_PROVIDER="rapidapi-irctc1"`, `VERCEL="1"` / `VERCEL_ENV="production"` local overrides, and broken `IRCTC_API_BASE_URL` / `RAPIDAPI_HOST`.
* **Canonical Config Mapping (`K3`):**
  * `PROVIDER_RAILCORE_KEY_1` / `RAILCORE_API_KEY`
  * `PROVIDER_RAPIDAPI_RAIL_KEY_1` / `RAPIDAPI_PNR_KEY`
  * `PROVIDER_RAILRADAR_KEY_1` / `RAILRADAR_API_KEY`
  * `PROVIDER_RAILKIT_KEY_1` / `RAILKIT_API_KEY`
  * `PROVIDER_SKYSCANNER_KEY_1` / `RAPIDAPI_FLIGHT_KEY`
  * `PROVIDER_TRAVELPAYOUTS_KEY_1` / `TRAVELPAYOUTS_API_TOKEN`
  * `PROVIDER_DUFFEL_KEY_1` / `DUFFEL_API_KEY`
  * `PROVIDER_AERODATABOX_KEY_1` / `AERODATABOX_API_KEY` *(pending multi-account ToS confirmation)*
  * `PROVIDER_DELHI_OTD_KEY_1` / `DELHI_OTD_API_KEY`
  * `PROVIDER_GEMINI_KEY_1` / `GEMINI_API_KEY`
  * `PROVIDER_UPSTASH_URL_1`, `PROVIDER_UPSTASH_TOKEN_1` / `UPSTASH_REDIS_REST_*`
