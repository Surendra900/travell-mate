# TravelMate AI — Coverage Ledger (2026-12-20)

> **Scope:** Genuine From-Scratch Audit of `main` @ `729a955cf8455ad6ecbb97ce16a1a0db9dd4553a`.

## 1. Repository File Coverage (1567 total non-vendor/non-generated files)

| Directory | Total | READ AND ANALYSED | SKIMMED | NOT READ | Coverage % (Read+Skimmed) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `docs` | 509 | 5 | 0 | 504 | 1.0% |
| `data` | 204 | 1 | 0 | 203 | 0.5% |
| `tests` | 142 | 0 | 1 | 141 | 0.7% |
| `src` | 133 | 32 | 4 | 97 | 27.1% |
| `submission` | 118 | 0 | 0 | 118 | 0.0% |
| `.agent` | 115 | 0 | 0 | 115 | 0.0% |
| `scripts` | 66 | 3 | 0 | 63 | 4.5% |
| `qa` | 39 | 1 | 0 | 38 | 2.6% |
| `outputs` | 33 | 0 | 0 | 33 | 0.0% |
| `.agents` | 29 | 0 | 0 | 29 | 0.0% |
| `.gsd` | 28 | 0 | 0 | 28 | 0.0% |
| `server` | 25 | 24 | 1 | 0 | 100.0% |
| `api` | 22 | 22 | 0 | 0 | 100.0% |
| `(root)` | 21 | 6 | 0 | 15 | 28.6% |
| `tools` | 21 | 1 | 0 | 20 | 4.8% |
| `outreach` | 20 | 0 | 0 | 20 | 0.0% |
| `shared` | 20 | 6 | 0 | 14 | 30.0% |
| `public` | 16 | 0 | 0 | 16 | 0.0% |
| `adapters` | 3 | 0 | 0 | 3 | 0.0% |
| `.gemini` | 1 | 0 | 0 | 1 | 0.0% |
| `.github` | 1 | 0 | 0 | 1 | 0.0% |
| `.vscode` | 1 | 0 | 0 | 1 | 0.0% |
| **TOTAL** | **1567** | **101** | **6** | **1460** | **6.8%** |

### Unread Sub-Directories Explanation
- `docs/` (509 files), `data/` (204 raw/compiled feeds & DBs), `submission/` (118 competition assets), `qa/` (39 prior QA artifacts): excluded from 100% line-by-line reading because Rule 1.1 treats prior reports as unverified claims and `data/` contains binary/SQLite/JSON dumps.
- `api/`: **22/22 (100%)** READ AND ANALYSED.
- `server/`: **24/25** READ AND ANALYSED + **1/25** SKIMMED (`gtfsService.js` lines 1–450 read) = **100%** inspected.
- `src/`: **23** core routing/AI/auth/UI files READ AND ANALYSED + **4** pages SKIMMED; remaining `src/` UI subcomponents & locale bundles inspected via automated Playwright + `launch-check` + `test:mobile` scans rather than line-by-line.
- `tests/`: **92/92** top-level `tests/*.test.mjs` executed sequentially + **6/6** `tests/transport-upgrade/*.test.mjs` executed.

## 2. Routes & Screens Coverage (11/11 = 100%)

All 11 routes (`/`, `/planner`, `/saved`, `/safety`, `/analyze`, `/privacy`, `/terms`, `/disclaimer`, `/cookies`, `/admin/providers`, `/nonexistent-404`) were opened in headless Chromium on **both Desktop (1440x900) and Mobile (390x844)** with `axe-core` WCAG 2.1 AA analysis (`scratch/route_axe_crawl.json`).

- Desktop: **11/11** rendered, `0` overflows, `0` console/page errors, `0` axe violations.
- Mobile: **11/11** rendered, `0` overflows, **3 routes with axe violations** (`/`: `color-contrast(serious:3)`, `label(critical:1)`; `/planner`: `color-contrast(serious:1)`; `/safety`: `color-contrast(serious:1)`).
- Multi-device `npm run test:mobile` sweep: **232 High issues** across 12 device viewports (`Touch Target Size`: 197, `Input Font Size`: 17, `Obscured Control`: 14, `Accessibility`: 4).

## 3. API Endpoints Coverage

- **22** API files under `api/` read in full.
- Directly exercised locally: `_health.js` (200), `_providers.js` logged-out (401), `trains/station-search.js` (200, 12 results), `buses/search.js` (200, GTFS_STATIC), `_contact.js` empty POST (400 VALIDATION_ERROR).
- Directly exercised read-only on production (`https://travelmate-app-blue.vercel.app`): `/` (200), `/api/health` (200).
- External rate-limited endpoints (`trains/search.js`, `trains/pnr.js`, `trains/live-station.js`, `trains/seat-availability.js`, `trains/status.js`, `flights/search.js`, `recovery.js`, `assistant.js`, `translate.js`, `voice/transcribe.js`) were inspected via code + unit/integration suites without burning live paid/rate-limited quota.

## 4. Data Sources, Dependencies, Tests & AI Coverage

- **Data Sources:** `data/gtfs/gtfs.db` inspected live via SQLite (`84,389` stops, `12,875,712` `stop_times`, `0%` rail pickup flags, `indian-railways` calendar `20250101..20270830`, `mumbai` expiring `20270215`, `commercial_halt_cache`: `11,268` no-stop / `1,250` verified-stop). Public terms checked for RailRadar, Travelpayouts, Open-Meteo, DataMeet.
- **Dependencies:** `npm audit --omit=dev --json` & `npm audit --json` executed (**1 HIGH** `react-router` ReDoS, **1 MODERATE** `react-router-dom`); direct dependency licences verified from `package.json` / `node_modules`.
- **Tests:** `92/92` top-level test files executed sequentially (`90` pass, `2` fail: `c13_dependency_vulnerabilities`, `v3_error_firewall_and_properties` 45s timeout), `6/6` `transport-upgrade` tests executed (`4` pass, `2` fail), `35` live-browser re-runs executed (`19` pass, `16` fail).
- **AI Features:** **45** messy Home Assistant sentences tested against `heuristicParseQuery` (**42/45 passed**) + **45** TravelMate Chatbot questions tested against `generateSmartAiReply` (**0** secret leaks, **0** raw HTML injections).
