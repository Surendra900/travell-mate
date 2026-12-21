# Area E — Architecture and Code Health

**Rating:** `5 / 10` | **Status:** `VERIFIED` (`api/`, `server/`, `shared/`, `src/`, `package.json`, `vercel.json`, `vite.config.js` read; build, `npm audit`, and test suites executed).

---

## 1. Plain-English Summary
The codebase has clear separation between `api/` (Vercel serverless handlers), `server/` (routing engines, adapters, config), `shared/` (firewall, station resolver), and `src/` (React 19 UI). However, **architectural debt and broken test tooling** create real risk: `npm test` hangs indefinitely (`v3_error_firewall_and_properties.test.mjs`), `test:mobile` silently exits `0` on `232` High issues or when the dev server is absent, `npm audit --omit=dev` fails due to a **High ReDoS vulnerability in `react-router`**, `stationsData` bloats to **4.48 MB**, and **zero CI workflow** exists for PR build/test verification (`.github/workflows/` only has `poll-delays.yml`).

---

## 2. Empirical Findings (`[OBSERVED]`)

| Finding | Evidence | Impact |
| :--- | :--- | :--- |
| **`npm test` hangs >180s** | `tests/v3_error_firewall_and_properties.test.mjs` timed out at `45s` in sequential run and `>120s` standalone | Blocks automated pre-merge verification |
| **`c13_dependency_vulnerabilities` FAIL** | `npm audit --omit=dev --json` reports **1 HIGH** (`react-router` ReDoS `GHSA-x8j4-g9rr-8j87`) + **1 MODERATE** (`react-router-dom@6.30.6`); requires semver major `react-router-dom@7.18.8` | Security & test suite failure (`pass=2, fail=2`) |
| **Untracked `transport-upgrade` failures** | `tests/transport-upgrade/` is excluded from `npm test`; `combination.test.mjs` (`1` fail) & `purity.test.mjs` (`1` fail) currently fail | Broken engine upgrade code sits unmonitored |
| **False-green `test:mobile` script** | Exits `0` both when `127.0.0.1:5173` is down (`0` issues logged) and when **232 High** issues are logged | Gives false confidence on mobile QA |
| **Oversized monolithic files** | `multimodalEngine.js` (1,659 lines), `aiProvider.js` (1,480 lines), `raptorEngine.js` (1,475 lines), `LiveResultsPanel.jsx` (1,326 lines), `gtfsService.js` (1,270 lines) | High coupling, hard to maintain/unit-test |
| **Bundle bloat** | `stationsData` (`4,478.02 kB`), main `index-*.js` (`872.18 kB` > Vite 500 kB warning) | Hurts mobile bootup time (`1.8 s`) and TBT (`1,250 ms`) |
| **Missing CI workflow** | `.github/workflows/` contains only `poll-delays.yml`; no `ci.yml` | No automated build/test gate on commits or PRs |
| **Vercel Serverless GTFS gap** | `.vercelignore` excludes `gtfs.db` (`2.43 GB`) | Production serverless `/api/recovery` cannot query local SQLite timetable without an external persistent routing host |
