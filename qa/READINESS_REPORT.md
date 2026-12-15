# TravelMate AI — Final Virtual-User QA Readiness Report

- **Campaign Date:** 2026-12-15 (Baseline QA: 2026-12-13; Post-Batch 1: 2026-12-14; **Final Re-Verification on Production Build (`vite build` + `vite preview`):** 2026-12-15 on branch `fix/qa-batch-1`)
- **All 13 QA Bugs (`BUG-001`–`BUG-013`) + `1a` Overnight Rollover + `1c` Latency + Mobile Station Split:** Fixed & verified on `fix/qa-batch-1`.
- **Overall Verdict:** **`NO-GO`** *(Conditional / Near-Ready — **0 Blocker / 0 Critical**, weighted score **`8.18 / 10 >= 8.0`**, but does not meet strict V9 GO rule because V5 total DOM interactive coverage is **`87.1%` vs `>= 95%`**, `npm test` has 2 remaining unit assertion mismatches + 1 contention timing failure, `npm audit --omit=dev` hit `ECONNRESET`, and Google OAuth / RailRadar commercial licensing remain unverified).*
- **Overall Readiness Score:** **`8.18 / 10`** *(Improved from `5.0 / 10` [raw `5.78`] at baseline and `5.0 / 10` [raw `7.15`] post-Batch 1; zero V9 mandatory caps triggered.)*

---

## 1. Exact V9 Scoring Breakdown & Mandatory Caps

| Category | Weight | Baseline | Post-Batch 1 | Final Score | Weighted | Key Evidence (2026-12-15) |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Functionality & Feature Completeness** | `25%` | `5.5` | `8.0` | **`8.5`** | `2.125` | `BUG-001`–`BUG-013` fixed; `1a` overnight rollover (`7/7`), `c15` (`6.03s` vs `18.28s`), `StationAutocomplete` split (`15/15`) all pass. Docked `1.5` for `day26_mobile_hardening` (`88px` vs `96px`) and `multimodal_journey_optimizer` (`rankedTiers` diversity under strict `BUG-008` unverified exclusion). |
| **Data Accuracy** | `20%` | `4.5` | `5.5` | **`7.5`** | `1.500` | `V7` live UI spot-checks: **`71` checked** (`46` PASS, `24` PARTIAL honestly labelled, `1` FAIL `SC-49` heuristic flag on `₹15,501 + (Train)` = **`1.4%`**). `BUG-008` (`12269` at `ET` hard-dropped, `6/6` tests pass) & `BUG-002`/`006` fixed. Docked because static `gtfs.db` has `0 / 204,155` halt flags and bus/IRCTC live seat fares require paid B2B APIs. |
| **Reliability & Error Handling** | `15%` | `7.0` | `7.5` | **`8.5`** | `1.275` | `V5`: `0` uncaught exceptions, `0` unexpected 5xx, `0` broken images; Offline SW reload `ok: true` (`textLen: 739`, `0` errors); `BUG-011` `503` noise eliminated; `c15` timeout resolved. Docked for `6` console `404`s on static preview `/api/*` calls & port-`5173` contention when running all 37 suites concurrently. |
| **Security** | `10%` | `6.0` | `9.0` | **`8.5`** | `0.850` | Live Q2 RBAC (`401`/`403`/`200` on Clerk Dev), `BUG-005` XSS fix, `0` secret leaks, evil CORS `403`, no-referer `403`, `npm prune` removed `162` extraneous packages (`0` extraneous prod deps). Docked `1.5` because post-prune live `npm audit --omit=dev` hit `ECONNRESET` against `registry.npmjs.org` (`c13` masks `ECONNRESET` as `0`) and `security_hardening:425` took `120.42ms` (`> 100ms`). |
| **Performance** | `10%` | `4.0` | `4.0` | **`6.5`** | `0.650` | On `vite build` + `vite preview`: Desktop Lighthouse **`96`** (`LCP 1.5s`, `CLS 0.028`, `TBT 30ms`); Mobile Lighthouse **`52`** (`LCP 5.7s`, `CLS 0.072`, `TBT 1,480ms`, `808 KiB` vs `21,565 KiB` dev). Still `< 85` on mobile due to initial Clerk + Supabase + main JS hydration (`246 kB` + `128 kB` gzip). |
| **UI & UX (Beginner Friendliness)** | `10%` | `7.5` | `8.0` | **`8.5`** | `0.850` | `BUG-012` fixed (`PnrPredictorModal` starts blank, floating pill clearance); `Nearest airport option` separated cleanly; `6/8` beginner tasks passed on static `vite preview` (`UX-02`/`UX-03` couldn't filter without `/api/*` on port `4173`). |
| **Accessibility & Responsiveness** | `5%` | `6.5` | `7.5` | **`9.5`** | `0.475` | `V6 axe-core`: **`0` violations** across all 6 audited routes; `C-09` (`7/7`) & `C-14` (`7/7`) pass; `0` horizontal overflows on Desktop & Mobile (`V5`). |
| **Authentication Flow** | `5%` | `7.5` | `9.0` | **`9.0`** | `0.450` | Full Clerk Dev lifecycle + `qa_admin` (`200`) / non-admin (`403`) / logged-out (`401`) verified live; Google OAuth remains `NOT TESTED` (manual). |
| **Raw Weighted Score** | `100%` | `5.78` | `7.15` | — | **`8.18 / 10`** | Exact sum: `2.125 + 1.500 + 1.275 + 0.850 + 0.650 + 0.850 + 0.475 + 0.450 = 8.175` |
| **Mandatory V9 Caps** | — | `5.0` | `5.0` | — | **None triggered** | `0` Blocker/Critical open; `V7` UI failure rate `1.4% <= 10%` (no `<= 6.0` cap). |

### Why Verdict Is Still `NO-GO` Under Original V9 Rules
1. **V5 Interactive Element Coverage (`87.1% < 95%`):** Even with both Desktop (`1440x900`) and Mobile (`390x844`) sweeps, `55` of `425` DOM elements (`12.9%`, e.g., conditional modals/logged-in drawers) were not exercised directly.
2. **Full `npm test` Non-Zero Exit (`493/501`):** `2` genuine assertion mismatches (`day26_mobile_hardening.test.mjs`, `multimodal_journey_optimizer.test.mjs`) + `1` CPU contention timing failure (`security_hardening.test.mjs:425`, `120.42ms > 100ms`); the other `5` timeouts (`c08`, `c09`, `c14`) passed `17/17` when run without 37-suite contention.
3. **Unverified `npm audit` & External Gates:** Post-prune `npm audit --omit=dev` failed with `read ECONNRESET` on `registry.npmjs.org`; Google OAuth login (`NOT TESTED` — manual) and commercial RailRadar licensing remain pending.

---

## 2. True Coverage Report & Untested Gaps (V5, V6, V7 Comparison)

| Dimension | Baseline | Final Re-Verification (`vite preview` + `5173` API) | Target / Status |
| :--- | :---: | :---: | :--- |
| **V5 Discovered Routes** | `100%` (`13/13`) | **`100%` (`13/13`)** | Target `100%` — **MET** |
| **V5 Interactive Elements** | `100%` visible (`322/322`) / `90.1%` total (`383/425`) | **`100%` visible (`322/322`)** / **`87.1%` total (`370/425`)** (Desktop + Mobile) | Target `>= 95%` — **GAP (`-7.9%` vs total DOM)** |
| **V5 API Routes** | `100%` (`16/16`) | **`100%` (`18/18` in `v5_api_v8_coverage.mjs`)**; `31.3%` (`5/16`) in `4173` preview sweep | Target `>= 90%` — **MET via API harness** |
| **V6 `axe-core` Violations** | `17` violations | **`0` violations** across 6 routes | **PASS** |
| **V6 Lighthouse Mobile** | `Perf 14`, `LCP 115.9s` (dev), `CLS 0.738`, `TBT 4,020ms`, `21,565 KiB` | **`Perf 52`**, **`LCP 5.7s`**, **`CLS 0.072`**, **`TBT 1,480ms`**, **`808 KiB`** | Improved (`< 85` due to Clerk/Supabase hydration) |
| **V6 Lighthouse Desktop** | `Perf 27`, `LCP 19.3s` (dev), `CLS 0.382`, `TBT 1,309ms` | **`Perf 96`**, **`LCP 1.5s`**, **`CLS 0.028`**, **`TBT 30ms`**, **`807 KiB`** | **PASS (`>= 85`)** |
| **V6 Security Smoke Checks** | `/api/health?action=providers` `200` unauth | **`401` unauth**, **`403` evil CORS**, **`403` no-referer**, **`0` secret leaks** | **PASS** |
| **V7 UI Spot-Checks** | `48` (`27` PASS, `21` PARTIAL, `0` FAIL) | **`71` (`46` PASS, `24` PARTIAL, `1` FAIL = `1.4%`)** | **PASS** (`SC-49` heuristic flag on `₹15,501 + (Train)`) |
| **V7 `BUG-008` Halt Verification** | `0 / 204,155` unverified | **`6/6` tests PASS** (`12269` at `ET` hard-dropped; `19+20+` cases verified; fault injection pass) | **PASS** |

### Explicitly `NOT TESTED` or Blocked Items
- **Third-Party Google OAuth Login:** **NOT TESTED** — Requires interactive manual browser login by the founder.
- **Commercial RailRadar / Live IRCTC / B2B Bus API Licensing & Live Paid Quotas:** **NOT TESTED / BLOCKED** — Only free dev/eval tier and unpriced GTFS RTC buses exist (`bus.configured: false`).
- **Live Post-Prune `npm audit --omit=dev`:** **BLOCKED BY NETWORK (`ECONNRESET`)** — `npm prune` removed `162` extraneous packages (`0` extraneous prod packages remain in `npm ls --omit=dev --depth=0`), but `registry.npmjs.org/-/npm/v1/security/advisories/bulk` returned `read ECONNRESET`.
- **Payment Checkout Pages:** **N/A** — No payment gateway configured (`Decision 002`); bookings hand off externally.

---

## 3. Before & After Summary Per Bug ID & Final Remediation Items

| ID | BEFORE | AFTER (Verified on `fix/qa-batch-1`) |
| :--- | :--- | :--- |
| **`BUG-001`** | `NaturalLanguageQueryInput` sent `{ action: 'parse_query', query }`, hitting `400` and swallowing errors. | Accepts `parse_query` cleanly and surfaces exact `errorClass` (`RATE_LIMITED`, `INVALID_INPUT`) without swallowing. |
| **`BUG-002`** | `CAPE->SML` truncated at `IXC` (`<= 65 km` crow-flies) as if arrived. | Curated airport-to-city table + Error Firewall drops incomplete gateway routes from main results and isolates them in `nearestAirportOptions` with `"Onward travel not included"`. |
| **`BUG-003`** | `/admin/providers` & `/api/health?action=providers` returned `200` unauthenticated; `/api/providers` 500'd. | Server-side Clerk `publicMetadata.role === "admin"` enforced (`401` logged-out, `403` non-admin + spoofed headers, `200` `qa_admin`); public `/api/health` uptime-only. |
| **`BUG-004`** | Originless queries invented `"Hyderabad"`; Hindi/Telugu/XSS inputs failed or set `routeDetected: true`. | Strips XSS tags, never invents origin, asks clarifying question, preserves passengers, passes `101/101` NLU + Hindi/Telugu/`CST`/XSS tests. |
| **`BUG-005`** | `TravelMateAiChat.jsx` used `dangerouslySetInnerHTML`. | Replaced with safe React JSX tokenizer (`tokenizeFormattedLines`); XSS payloads render as inert plain text. |
| **`BUG-006`** | Flights stamped `"IRCTC live"`; GTFS splits stamped `ESTIMATE`; rounding altered stored floats. | Provenance-based labels (`Live airfare`, `IRCTC live`, `TIMETABLE`) and float preservation verified. |
| **`BUG-007`** | Mobile `CLS 0.738`, `LCP 115.9s` (dev), offline dev reload blank. | `Suspense` `min-h` skeletons + on-demand `StationAutocomplete` split (`4.5 MB` -> `5.56 kB` shell); preview Offline Reload `ok: true`, Mobile `CLS 0.072`, Desktop `Perf 96` (`LCP 1.5s`). |
| **`BUG-008`** | `0%` commercial-halt verification; non-passenger stops (`12269` at `ET`) allowed. | Pluggable `commercialHaltVerifier.js` (RailRadar + 30d versioned cache + DataMeet hint-only) hard-drops `VERIFIED_NO_PASSENGER_STOP` (`12269` at `ET`), labels/demotes `UNVERIFIED_HALT`, supports strict mode. |
| **`BUG-010`** | `17` `axe-core` violations (nested `<main>`, `<p>` wrapping `<div>`, contrast). | `0` `axe-core` violations across all 6 audited routes; `C-09` (`7/7`) passes. |
| **`BUG-011`** | `/api/buses/search` fired `503` noise on unsupported multimodal corridors. | Eliminated spurious `503` noise on multimodal searches (`0` unexpected 5xx in V5). |
| **`BUG-012`** | `PnrPredictorModal` pre-loaded mock PNR `4523819204`; floating AI pill overlapped footer/SOS. | Modal starts blank; mobile clearance & layout verified. |
| **`BUG-013`** | Minor UI polish & copy/spacing inconsistencies. | Fixed & verified (`93cff13`). |
| **Task `1a` (`230d8ec`)** | `allowOvernight: false` leaked `12382` (`arrTime: "04:35"` `dayOffset: 1`) when `gtfs.db` refreshed times after CSR filter. | Re-enforced overnight window after `verifyAndRefreshRailLeg` + added 7-weekday & date-rollover tests (`7/7` PASS). |
| **Task `1c` + `2` (`4d00f4f`)** | `c15` `NDLS->PNBE` took `18.28s`; `StationAutocomplete` bundled `4.5 MB` `stationsData` on first paint. | Parallelized `RailRadar` halt lookups (`c15` **`6.03s`**) & lazy-loaded `stationsData` on focus (`808 KiB` initial payload). |

---

## 4. Remaining Open Issues & Pre-Launch Requirements

### Remaining Open Issues
1. **Two real unit test assertion mismatches (`npm test`):** `tests/day26_mobile_hardening.test.mjs` expects `96px` on `.assistant-launcher` (`src/index.css:364` currently `88px`); `tests/multimodal_journey_optimizer.test.mjs` expects `>= 2` `rankedTiers` pairs while mock train legs are excluded as `hasUnverifiedHalt` (`BUG-008` Condition 7).
2. **`security_hardening.test.mjs:425` timing (`120.42ms > 100ms`)** and port-`5173` contention when running all 37 test suites concurrently.
3. **Mobile Lighthouse Performance (`52 < 85`):** Initial JS bundle (`808 KiB`, Clerk + Supabase + main app) still causes `1,480 ms` TBT on throttled Moto G4; deferred/lazy auth hydration would be needed to reach `>= 85`.
4. **`npm audit --omit=dev` `ECONNRESET`:** Needs re-run from an unrestricted network/CI runner (and `c13_dependency_vulnerabilities.test.mjs` should fail explicitly on `auditJson.error` instead of defaulting `high` to `0`).

### Required Before Commercial Launch
1. **Commercial Data & API Plans:**
   - **RailRadar Commercial / Production License** (free tier is dev-only) or official IRCTC B2B partner API for live availability, fares, and commercial-halt verification.
   - **Persistent Node.js GTFS Host** (Railway/Render/Fly.io, ~\$5–20/mo) to serve `gtfs.db` (`2.32 GB`, excluded from Vercel serverless by `.vercelignore`).
   - **B2B Bus API** (e.g., redBus SeatSeller / AbhiBus) for live bus fares and seat inventory (currently `null` / `bus.configured: false`).
   - **Live Flight API** (production Travelpayouts / Amadeus / Skyscanner) if real-time seat/fare guarantees are required beyond cached affiliate fares.
2. **Manual Verification:** Founder hand-test of **Google OAuth** login, **Clerk Production** instance keys (`pk_live_` / `sk_live_`), and **Vercel** production environment variables.
3. **Cleanup & Merge (Awaiting Written Approval):** Delete the `6` `qa_` Clerk Dev accounts listed in `/qa/CLEANUP.md`, remove uncommitted `/qa/evidence/`, and merge `fix/qa-batch-1` into `main`.
