# TravelMate AI — Baseline Measurement (2026-12-20)

> **Status:** `VERIFIED` (all metrics measured fresh on `2026-12-20` on `main` @ `729a955cf8455ad6ecbb97ce16a1a0db9dd4553a`).
> **Method:** Read-only measurement against local repo, production `vite build` + `vite preview`, `gtfs.db`, and read-only HTTP GET on deployed Vercel URL.

---

## 1. Repository & Git Baseline

| Item | Value | Evidence |
| :--- | :--- | :--- |
| Branch / Commit | `main` @ `729a955cf8455ad6ecbb97ce16a1a0db9dd4553a` | `[OBSERVED]` `git rev-parse` |
| Tracked vs Untracked | Untracked artifacts present (`qa/TravelMate_AI_Security_and_Flow_Audit_Report.pdf`, `qa/video_26060_frames/`, `strix_runs/`, `submission/`, `docs/product-review/`, `.agent/agents/150..156`) | `[OBSERVED]` `git status` |
| Total Repo Files (excl. `.git`, `.vercel`, `dist`, `node_modules`, `qa/node_modules`, `strix_runs`) | **1,567** (`api: 22`, `server: 25`, `shared: 20`, `adapters: 3`, `src: 133`, `tests: 142`, `scripts: 66`, `tools: 21`, `docs: 509`, `data: 204`, `qa: 39`, `submission: 118`, root: `21`, other: `264`) | `[OBSERVED]` `scratch/repo_files.json` |

---

## 2. Production Build (`npm run build`)

| Metric | Value | Evidence |
| :--- | :--- | :--- |
| Build Command | `npm.cmd run build` (`vite build`) -> **EXIT 0** in **7.61 s** (`1,779` modules) | `[OBSERVED]` |
| Largest Asset (`stationsData`) | `4,478.02 kB` (`406.16 kB` gzip) | `[OBSERVED]` |
| Main App Bundle (`index-*.js`) | `872.18 kB` (`246.27 kB` gzip) — **exceeds Vite 500 kB chunk warning** | `[OBSERVED]` |
| Vendor Bundle (`vendor-*.js`) | `453.64 kB` (`128.25 kB` gzip) | `[OBSERVED]` |
| Planner Chunk (`Planner-*.js`) | `296.35 kB` | `[OBSERVED]` |
| Maps Chunk (`vendor-maps-*.js`) | `148.47 kB` | `[OBSERVED]` |
| React Chunk (`vendor-react-*.js`) | `0.80 kB` | `[OBSERVED]` |

---

## 3. Lighthouse on Production Build (`vite preview` @ `http://127.0.0.1:4173/`)

| Form Factor | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS | Speed Index |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Mobile** (default) | **50** | **91** | **77** | **100** | `0.8 s` | **`5.0 s`** | **`1,250 ms`** | **`0.16`** | `2.7 s` |
| **Desktop** (`--preset=desktop`) | **94** | **96** | **77** | **100** | `0.3 s` | `1.6 s` | `80 ms` | `0.029` | `0.8 s` |

Top Mobile Performance Bottlenecks (`scratch/lh_mobile_home.json`):
- `render-blocking-insight` (est. savings `1,240 ms`)
- `mainthread-work-breakdown` (`4.4 s`)
- `bootup-time` (`1.8 s`)
- `unused-javascript` (est. savings `231 KiB`)
- `unused-css-rules` (est. savings `11 KiB`)

---

## 4. Test Suites & Quality Scanners

| Suite / Command | Result | Details |
| :--- | :--- | :--- |
| `npm test` (`node --test tests/*.test.mjs`) | **HUNG >180s** (aborted) | Parallel runner hung; sequential run reveals `tests/v3_error_firewall_and_properties.test.mjs` timed out at `45,018 ms` |
| Sequential `tests/*.test.mjs` (92 files, 45s timeout/file) | **90/92 files pass**, **2 files fail**, **469 pass / 3 fail / 17 skip** | Fails: `c13_dependency_vulnerabilities.test.mjs` (`pass=2 fail=2`), `v3_error_firewall_and_properties.test.mjs` (`TIMEOUT_45s`). Skips (17): `bug012` (1), `c08` (1), `c09` (7), `c12` (1), `c14` (2), `c15` (1), `train_e2e_browser` (4) — require running local server |
| `tests/transport-upgrade/*.test.mjs` (not in `npm test`) | **4/6 files pass, 2 FAIL** | `combination.test.mjs` fails 1/18 (`LOW !== MEDIUM`); `purity.test.mjs` fails (`actual: 60, expected: 90`); `geo` (21/21), `resilience` (14/14), `schema` (28/28), `contingency` (16/16) pass |
| `npm run audit` (`scripts/audit.mjs`) | **EXIT 0** | `1,590` project files scanned |
| `npm run launch-check` (`scripts/launch-checks/run-all.mjs`) | **EXIT 1** (**280 violations**) | **FAIL:** `A1. gradients-purple` (7), `A3. emoji` (90), `B1. em-dash` (145), `B2. slop-copy` (5), `C1. fake-proof` (13), `Gates 1-5` (20). **PASS:** `A2. pill-buttons`, `A4/A5`, `Gate 3`, `C3`, `C2` |
| `npm run test:mobile` (without running dev server) | **EXIT 0 (FALSE GREEN)** | `ERR_CONNECTION_REFUSED` on `127.0.0.1:5173`, `Total Issues Logged: 0` |
| `npm audit --omit=dev --json` | **EXIT 1** (**2 vulns**) | **1 HIGH** (`react-router` ReDoS `GHSA-x8j4-g9rr-8j87`), **1 MODERATE** (`react-router-dom` `6.30.6` / `react-router`); fix requires semver major `react-router-dom@7.18.8` |

---

## 5. Static Dataset (`data/gtfs/gtfs.db`) & Live Deployment Baseline

- **`data/gtfs/gtfs.db`:** `2,434,318,336` bytes (`2.43 GB`), `84,389` stops, `12,875,712` `stop_times`, `0 / 204,155` (`0%`) rail `pickup_type` non-zero flags, `indian-railways` calendar `20250101..20270830` (`1,996` rows), `mumbai` feed `20260819..20270215` (expiring `< 2 months` from `2026-12-20`), `commercial_halt_cache`: `11,268` `VERIFIED_NO_PASSENGER_STOP` + `1,250` `VERIFIED_PASSENGER_STOP`. Excluded from Vercel serverless bundle via `.vercelignore`.
- **Deployed App (`https://travelmate-app-blue.vercel.app/`):** Public **HTTP 200** (`LEN=3974`); `/api/health` returns **HTTP 200** `{"ok":true,"status":"healthy","version":"2.5.1","timestamp":"2026-12-20T09:13:19.272Z"}`.
- **Earlier `/qa/READINESS_REPORT.md` Baseline (for Drift comparison only):** Claimed overall readiness `8.1 / 10` (`CONDITIONAL GO`), `0` Blocker / `0` Critical, `468 pass / 0 fail / 0 skip` in `npm test`, and Lighthouse Mobile `71` / Desktop `94` (`qa/READINESS_REPORT.md`). All superseded by fresh measurements above and logged in `DRIFT.md`.
