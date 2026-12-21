# Area D — Routing Engine and Algorithms

**Rating:** `5 / 10` | **Status:** `VERIFIED` (code fully read across `raptorEngine.js`, `multimodalEngine.js`, `corridorGeometry.js`, `routeEngine.js`, `contingencyEngine.js`, `pnrPredictor.js`, `itineraryNormalizer.js`; `reference_solver.mjs` executed).

---

## 1. Plain-English Summary
TravelMate's routing design documents (`docs/design-v3/05_ADVANCED_ALGORITHMS_AND_MODELS.md`) describe a modern, mathematically sound transit router (`Uint32` CSR timetable, true `McRAPTOR`, calibrated survival delay model, and TOPSIS ranking). **However, the actual production code has NOT implemented most of those upgrades yet** (and two `tests/transport-upgrade/*.test.mjs` suites currently fail). Furthermore, there is a **critical contradiction between `featureFlags.js` and `multimodalEngine.js`**, plus silent truncation bugs in `raptorEngine.js` and `Uint16Array` overflow risk.

---

## 2. Code vs Design-v3 Reality Check (`[OBSERVED]`)

| Algorithm / Component | What `docs/design-v3` & `featureFlags.js` Claim | What Code Actually Runs (`[OBSERVED]`) | Severity |
| :--- | :--- | :--- | :--- |
| **CSR Binary Index (`raptorEngine.js:155`)** | Upgrade to `Uint32` for `84,389` bus/metro stops | Still uses `new Uint16Array(binBuf.buffer, ...)` (max `65,535` -> **silent integer overflow** if >65k stops indexed!) | **Critical** |
| **RAPTOR Hub Search (`raptorEngine.js:681,709,1014`)** | True round-based RAPTOR + global Pareto pruning | Hardcoded 1-transfer loop; `arrList.length < 32` raw scan cap evicts fast expresses; `rankedHubIndices.slice(0, 6)` wastes slots on dead hubs; `paretoFilterItineraries` skips cross-hub dominance (`if (b.hubCode !== a.hubCode) continue`) | **High** |
| **Feature Flag Split (`featureFlags.js:58-60` vs `multimodalEngine.js:653`)** | `railEngineV3: false`, `rankingV3Topsis: false` | `multimodalEngine.js:653` already runs `rankCascadeItineraries` using TOPSIS-like scoring regardless of `rankingV3Topsis: false`, while `raptorEngine.js` remains legacy | **Medium** |
| **Reliability & PNR Models (`reliabilityModel.js`, `pnrPredictor.js`)** | Calibration gate (`calibrationGate.js`) disables ML probabilities when `N < 50,000` | `pnrPredictor.js` still outputs uncalibrated rule-based `%` odds (`RAC: 0.94`, `GNWL: 0.78`, `TQWL: 0.15`) | **High** |
| **Upgrade Test Suite (`tests/transport-upgrade/`)** | Not even included in `npm test` | **2/6 files FAIL**: `combination.test.mjs` (`LOW !== MEDIUM` on `buildTransferInfo`) and `purity.test.mjs` (`actual: 60, expected: 90`) | **High** |
| **Timeout in `v3_error_firewall_and_properties.test.mjs`** | Phase 4 verification gate | Timed out >45s in sequential suite and **>120s** standalone (`task-25460`) after `Mode Pair #2` | **High** |

---

## 3. Reference Solver Verification (`[OBSERVED]`)
Executed `tools/diagnostics/reference_solver.mjs` on 5 corridors (`2026-12-22` / `2026-12-31`):
- `NDLS -> PNBE`: `6` direct trains, `2` splits (`96 ms`)
- `MAS -> JAT`: `0` direct trains, `2` splits (`66 ms`)
- `KYJ -> RJY`: `0` direct trains, `29` splits (`500 ms`)
- `CAPE -> SML`: `0` direct trains, `0` direct buses, `0` splits (`70 ms`)
- `ERS -> ERN`: `6` direct trains (`12 ms`)

All 5 executed cleanly in `12–500 ms` locally against `gtfs.db`. Note that on Vercel serverless (`.vercelignore` excludes `gtfs.db`), `raptorEngine.js` / `gtfsService.js` have **no local SQLite DB** unless a persistent routing host is deployed.
