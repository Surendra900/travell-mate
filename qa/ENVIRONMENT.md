# TravelMate AI — QA Environment & Provider Call Budget (Phase 0)

- **Generated:** 2026-12-13 (Campaign Date Baseline: 2026-12-10 / Live Local Dev Server)
- **Target URL:** `http://127.0.0.1:5173/` (Localhost Vite `8.4.0` + `localServerlessApiPlugin`)
- **Runtime:** Windows, Node.js `v24.16.0`, React `18.3.1`, Vite `8.4.0`, React Router `6.30.6`, Tailwind CSS

## 1. Environment & Safety Gates (Conditions 1 & 2)

| Gate | Status | Observed Evidence |
| :--- | :--- | :--- |
| **Clerk Auth Mode** | **DEV (`pk_test_` / `sk_test_`)** | `.env.local` has `CLERK_DEV_PK_TEST` and `CLERK_DEV_SK_TEST`. Zero live Clerk keys. |
| **Payments Mode** | **NO PAYMENT KEYS / EXTERNAL DEEP LINKS** | Zero Stripe/Razorpay keys configured (`Decision 002`); payment pages do not exist (`NOT TESTED / N/A`). |
| **Remote Stores (`Supabase`, `Upstash`)** | **REMOTE CONFIGURED** | V3/V4/V5 tests tag all created inputs `qa_`; bulk fuzzing mocks `/api/assistant` & `/api/recovery` contact/write actions. |
| **Local `api/*.js` Execution** | **CONFIRMED LIVE VIA VITE** | `vite.config.js` mounts `localServerlessApiPlugin`: `GET /api/health` -> `200`, `GET /api/health?action=providers` -> `200`, `GET /api/trains/station-search?q=Delhi` -> `200`. *(Note: Direct `GET /api/providers` returns `500` on Vite dev — logged for V8 `BUG-001`.)* |
| **Static Timetable Snapshot** | **AVAILABLE** | `hasGtfsDb: true`, `hasCsrBin: true`, `gtfsSnapshotMode: "full_sqlite"`. |
| **Feature Flags** | **V3 ACTIVE** | `errorFirewallMode: "enforce"`, `strictModeFilter: true`, `enable3LegMlCsp: "cascade_only"`. *(Note `railEngineV3: false`, `rankingV3Topsis: false` flags in envConfig vs direct TOPSIS in `multimodalEngine`.)* |

## 2. QA Tooling Installed (Zero Root Product Package Changes)
- Root `node_modules` (read-only reuse): `playwright` (`1.63.0` — Chromium & WebKit; check Firefox availability), `axe-core` (`4.13.0`), `@axe-core/playwright` (`4.13.0`).
- `/qa/package.json` isolated installs: `lighthouse`, `c8`.

## 3. Provider Status & Estimated Call Budget (Condition 3)

- **Configured Provider Daily Budgets (`.env.local`):** `RAIL_DAILY_BUDGET = 80`, `FLIGHT_DAILY_BUDGET = 80`, `BUS_DAILY_BUDGET = 100`.
- **Provider Health (`/api/health?action=providers`):**
  - Rail (`auto`): RailCore, RailRadar, PNR provider configured (`GTFS_STATIC` local SQLite active).
  - Flight (`auto`): Skyscanner, Travelpayouts, AeroDataBox configured; Aviationstack unconfigured (`false`).
  - Bus (`fallback`): `BUS_API_PROVIDER = fallback`, `bus.configured = false`, `delhiOtdConfigured = true` (schedules from local `gtfs.db`).

| Phase | Purpose | Estimated Upstream Live Calls | Strategy to Protect Quotas |
| :--- | :--- | :--- | :--- |
| **V1** | Route & UI DOM discovery crawl | `0` upstream calls | Crawl Vite React pages + `api/` filesystem; no live searches triggered. |
| **V3** | Clerk Dev auth (`qa_...+clerk_test@example.com`) | `0` transit API calls | Clerk Dev (`pk_test_`) + test OTP `424242` only. |
| **V4** | Search matrix + `40` Home Assistant + `40` Chatbot + Error Handling | `<= 10` rail/flight queries + `<= 12` AI calls | Bulk 40+40 NLU & KB cases tested via `/api/assistant` with local/cached route mocks & Playwright route stubs; error injection runs cleanly via Playwright `page.route` aborts/mocks (`0` upstream load). |
| **V5** | Seeded Exploratory Safe-Fuzz Sweep | **`0` upstream calls** | **100% recorded real API replay** via Playwright `page.route` using real V7 captured responses. |
| **V7** | Data Correctness Spot-Checks (`>= 30` UI items) | `<= 10` real corridor calls | Capture `~8` multi-result corridors (2 Train, 2 Flight, 2 Bus, 2 Multimodal/3-leg) yielding `30+` cards from `< 12` real calls total (`< 15%` of `80/day` budget). |
| **Total Campaign** | **Full V1–V10 Execution** | **`<= 25` total upstream API calls** | Well within `80/day` rail/flight budgets; zero paid tier risk. |
