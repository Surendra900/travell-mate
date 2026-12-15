# TravelMate AI — V8 Deduplicated Bug & Error Forensics Report

- **Generated:** 2026-12-13 (Baseline Date: 2026-12-10)
- **Updated:** 2026-12-14 (Post-Batch 1 Verification on branch `fix/qa-batch-1`)
- **Scope:** Local Dev (`http://127.0.0.1:5173/`) — Batch 1 fixes (`BUG-001`..`BUG-006`) applied and re-tested; `BUG-007`..`BUG-013` remain **OPEN** (`BUG-008` re-rated to **Critical**).
- **Deduplication:** Consolidated all failures observed across V1–V7 (`V3` auth, `V4` 120-case matrix, `V5` seeded fuzz + c8 coverage, `V6` axe/Lighthouse/security/SEO/UX, `V7` 48 spot-checks) into `13` unique root-cause bug fingerprints.

## Batch 1 Remediation Status (`fix/qa-batch-1`)

| Bug ID | Severity | Status After Re-Test | Commit(s) | Verification Evidence |
| :--- | :---: | :---: | :--- | :--- |
| `BUG-001` | Blocker | **FIXED** | `dd3940e` | `bug001_assistant_parse_contract.test.mjs` (`3/3` PASS), `retest_batch1.mjs` (`RETEST-BUG-001-OK`, `RETEST-BUG-001-ERR` PASS), `v2_v4_feature_matrix.mjs` (`haLive400Count: 0`) |
| `BUG-003` | Critical | **FIXED (401 / 403 / 200 Verified Live)** | `4c395f4` | `bug003_admin_providers_auth.test.mjs` (`2/2` PASS), `verify_q2_rbac_live.mjs` (`401` logged-out, `403` normal `qa_` user + header spoof, `200` `qa_admin_20261214114709+clerk_test@example.com` with `publicMetadata.role === "admin"`, public `/api/health` uptime-only). |
| `BUG-004` | Critical | **FIXED** | `2081eca`, `95ad319`, `05a6e7c`, `4131d74` | `bug004_nlu_parser.test.mjs` (`5/5` PASS), `ai-assistant-100.test.mjs` (`101/101`), `retest_batch1.mjs` (`RETEST-BUG-004` `9/9` probes PASS), `HA-20` verified clean (`routeDetected: false`, `to: null`). |
| `BUG-002` | Critical | **FIXED** | `a09dc82` | `bug002_airport_gateway.test.mjs` (`3/3` PASS), `v3_error_firewall_and_properties.test.mjs` (`Mode Pair #4/#5` PASS), `retest_batch1.mjs` (`RETEST-BUG-002-006-AIR` PASS). |
| `BUG-005` | High | **FIXED** | `dc1d457` | `bug005_chat_xss.test.mjs` (`2/2` PASS), `retest_batch1.mjs` (`RETEST-BUG-005` PASS: `xssTriggered=false, rawImgNodes=0`). |
| `BUG-006` | High | **FIXED** | `436f13a` | `bug006_fare_provenance.test.mjs` (`3/3` PASS), `retest_batch1.mjs` (`RETEST-BUG-002-006-AIR` & `RETEST-BUG-006-GTFS` PASS). |
| `BUG-008` | **Critical** *(re-rated from High)* | **FIXED** | `c29b79c` | `bug008_commercial_halt_verifier.test.mjs` (`6/6` PASS: `12269` at `ET` hard-dropped, `41` fixture+known cases, 30d versioned cache, 4 fault-injection cases, strict/non-strict & call-cap gates); `v3_error_firewall_and_properties.test.mjs` (`Mode Pair #1–#5` PASS). |
| `BUG-012` | Medium | **FIXED** | `7b0a573` | `bug012_pnr_and_launcher.test.mjs` (`3/3` PASS incl. live Chromium modal empty + `DEMO` badge + `1440x900` AI pill clearance). |
| `BUG-011` | Medium | **FIXED** | `2b14481` | `bug011_bus_and_routemap.test.mjs` (`2/2` PASS: `/api/buses/search` returns `200 { ok: false, configured: false }`, `RouteMap` cleans failing tiles). |
| `BUG-010` | Medium | **FIXED** | `6640ef5` | `bug010_a11y_and_dom.test.mjs` (`2/2` PASS: 0 nested `<main>`, `GlossaryTooltip` `<span>`, `/analyze` contrast, `/safety` `<h2>`), `c09_accessibility_contrast.test.mjs` (`7/7` routes PASS). |
| `BUG-007` | High | **FIXED (Measured on `vite preview`)** | `6184b08` | `bug007_perf_and_offline.test.mjs` (`3/3` PASS), `verify_bug007_preview.mjs` (`vite build` + `vite preview`: Offline Reload **`ok: true` (`textLen: 739`, `0` errors)**, Mobile CLS `0.738 -> 0.0746`, Desktop CLS `0.382 -> 0.0298`, Desktop A11y `100`, SEO `100`). |
| `BUG-013` | Low | **FIXED** | `93cff13` | `bug013_ux_polish.test.mjs` (`2/2` PASS: Home date `min-w-[155px]`, `/safety/139-railways` alias). |

---

## 1. Deduplicated Bug List (Sorted by Severity)

### BUG-001 — Home Natural-Language Assistant Always Fails Live with `HTTP 400`
- **Severity:** **Blocker** *(Reason: Primary search feature on Home hero fails 100% of live submissions with a silent client/server schema mismatch.)*
- **Page / Element / Persona:** `/` (`Home` Hero NL box, `FM-01`), Personas `P1`, `P2`, `P6`
- **Occurrences:** `5/5` live UI tests (`V4-HA-01-LIVE`..`V4-HA-05-LIVE`)
- **Steps to Reproduce (Fresh Browser):**
  1. Open `http://127.0.0.1:5173/`.
  2. Click the natural-language search box (`Type in plain words...`).
  3. Type `Train from Delhi to Patna tomorrow` and click **Parse**.
- **Expected:** Origin/destination/date fields auto-populate (`Delhi` -> `Patna`, tomorrow's date).
- **Actual:** `POST /api/assistant` returns **`HTTP 400`** (`{"ok":false,"mode":"invalid","errorClass":"INVALID_INPUT","message":"Message is required."}`). UI swallows the HTTP 400 and shows `"I couldn't quite extract a complete route..."`.
- **Evidence:** `qa/evidence/v4_home_assistant_live_bug.png`, `qa/evidence/v2_v4_results.json` (`V4-HA-01-LIVE`..`V4-HA-05-LIVE`).
- **Layer:** Interface + Server API Contract
- **Suspected Location:** `src/components/NaturalLanguageQueryInput.jsx:17-39` (sends `{ action: 'parse_query', query: text }` and reads `data.data.origin`/`destination`) vs `api/assistant.js:357-366` (requires `body?.message` and returns `reply` / `planPatch`).
- **Recommended Fix (Not Applied):**
  - **BEFORE:** `NaturalLanguageQueryInput` sends `{ action: 'parse_query', query }` and expects `data.data`; `api/assistant.js` only reads `body?.message` and rejects with `400`.
  - **AFTER:** Handle `body?.action === 'parse_query'` in `api/assistant.js` using `body?.query || body?.message` (returning `{ ok: true, data: parsed, planPatch }`) without triggering paid upstream searches, and update `NaturalLanguageQueryInput` to read `data.data || data.planPatch` and surface real non-ok error states.
- **How to Re-Test:** Run `node qa/scripts/v2_v4_feature_matrix.mjs` and check `V4-HA-01-LIVE`..`V4-HA-05-LIVE` return HTTP `200` and populate From/To inputs.

---

### BUG-002 — Destination Truncation on 3-Leg Corridor (`CAPE -> SML` Terminates at `IXC`, 115 km Road Gap)
- **Severity:** **Critical** *(Reason: Actively misleads traveler by showing Chandigarh Airport `IXC` as a completed arrival for Shimla `SML` with zero ground transfer leg.)*
- **Page / Element / Persona:** `/planner?from=CAPE&to=SML&transportMode=Multimodal`, Personas `P1`, `P2`
- **Occurrences:** `5/5` audited `CAPE -> SML` multimodal itineraries (`V7-COMBO-37`..`V7-COMBO-41`)
- **Steps to Reproduce:**
  1. Open `/planner?from=CAPE&to=SML&date=2027-01-05&transportMode=Multimodal&passengers=1`.
  2. Wait for `Multi-Modal & Split-Route Combinations` cards to render.
- **Expected:** Either a complete 3-leg itinerary (`Train CAPE->TVC` + `Flight TRV->IXC` + `Bus/Toy-Train IXC/CDG->SML`), OR an explicit uncompleted/rejected itinerary if no verified `IXC -> SML` leg exists.
- **Actual:** Renders `train+flight` itineraries ending at **`IXC (2027-01-06 10:20)`** with **no 3rd leg** to Shimla (`SML`).
- **Evidence:** `qa/evidence/v7_C7_multimodal.png`, `qa/evidence/v7_deep_audit.json` (`V7-COMBO-37`..`41`), `qa/scripts/recorded_api_fixtures.json`.
- **Layer:** Server Routing Engine + Error Firewall Geometry
- **Suspected Location:** `server/services/errorFirewall.js:182-184,392` (`sameCityOrCluster` uses `maxRadius = 65 km` crow-flies for flights; `IXC` to `SML` is ~59 km straight-line across Himalayan terrain vs ~115 km / 3.5+ hr road, so `EF-GE-003` accepts `IXC` as destination match!) & `server/services/multimodalEngine.js:1184-1217`.
- **Recommended Fix (Not Applied):**
  - **BEFORE:** `sameCityOrCluster` treats any airport within `65 km` haversine distance as an equivalent destination cluster and emits only a `SOFT LABEL`.
  - **AFTER:** Require explicit same-city cluster membership in `city_groups.json` (never map `IXC` as `SML` direct cluster!) or drop/block 2-leg routes whose terminal `toCode` is >`30 km` road/terrain or in a distinct hill/non-urban node without an attached last-mile leg; surface `"Last-mile IXC -> SML connection required"` honestly if partial.
- **How to Re-Test:** Re-run `node qa/scripts/v7_data_spot_checks.mjs` and `node qa/scripts/v7_deep_audit.mjs` on `CAPE -> SML`.

---

### BUG-003 — Security Access-Control Mismatch: `/admin/providers`, `/api/health?action=providers` & Public `/api/health` Provider Exposure (`401`/`403` Missing + `/api/providers` `500`)
- **Severity:** **Critical** *(Reason: Violates required Q2 access control — logged-out visitors and non-admin signed-in users both receive `HTTP 200` operator key-pool/env/budget telemetry, public `/api/health` leaks `providers.details`, and direct `/api/providers` crashes `HTTP 500` on Vite dev.)*
- **Page / Element / Persona:** `/admin/providers`, `/api/health`, `/api/health?action=providers`, `/api/providers`, Personas `P7` (Logged-out & Signed-in Non-Admin)
- **Occurrences:** `P0`, `V3-02A`, `V3-02B`, `V3-05B`, `V6`
- **Steps to Reproduce:**
  1. Logged out: `GET /api/health?action=providers` and open `/admin/providers`.
  2. Signed in as regular non-admin user (`qa_20261213190201_3654+clerk_test@example.com`): send Bearer JWT to `GET /api/health?action=providers` and open `/admin/providers`.
  3. Logged out: `GET /api/health` (public uptime endpoint).
  4. Logged out: `GET /api/providers`.
- **Expected (Per Q2 Security Policy):**
  - Logged out -> `/admin/providers` / `/api/health?action=providers`: **`HTTP 401`** (`AUTH_REQUIRED`)
  - Signed in without `admin` or `operator` role -> **`HTTP 403`** (`INSUFFICIENT_ROLE`)
  - Signed in with `admin` / `operator` role -> **`HTTP 200`**
  - Plain `/api/health` uptime endpoint -> stays public **`HTTP 200`**, revealing **no provider details** (`ok`, `status`, `version`, `timestamp` only).
- **Actual:**
  - Logged out `/api/health?action=providers`: **`HTTP 200`** (`V3-02A`, renders `envVar`, masked key tails, daily/monthly remaining quota, config clashes).
  - Signed-in non-admin `/api/health?action=providers`: **`HTTP 200`** (`V3-05B` — sent real Clerk session JWT without admin/operator role and still received `200`).
  - Public `/api/health`: **`HTTP 200`** with `exposesProviderDetails = true` (`providers.details`, `rail`, `flights`, `buses`, `cache` exposed at `api/_health.js:24-30`).
  - Direct `/api/providers`: **`HTTP 500`** (`vite.config.js:66-77` expects default export).
- **Evidence:** `qa/evidence/v3_admin_logged_out.png`, `qa/evidence/v3_admin_nonadmin_signedin.png`, `qa/evidence/v3_auth_results.json` (`V3-02A`, `V3-02B`, `V3-05B`), `qa/evidence/v6_nonfunctional_report.json`.
- **Layer:** Server Authorization + Vite Dev Middleware + Frontend Route Guard
- **Suspected Location:** `api/_providers.js:8` (`prepareApiRequest` missing `requireAuth: true` and `requiredRole: ['admin', 'operator']` + missing `export default`), `api/_health.js:9-31` (delegates `?action=providers` and leaks `providers.details` in public `/api/health`), `src/pages/AdminProviders.jsx:10-33`, `vite.config.js:66-77`.
- **Recommended Fix (Not Applied — Wait for Approval):**
  - **BEFORE:** `api/_providers.js` runs `prepareApiRequest(req, res, { methods: ['GET'], rateLimit: 20 })` with zero auth/role checks; `api/_health.js` returns `{ providers: { rail, flights, buses, cache, details: summary.providers } }` publicly; `AdminProviders.jsx` fetches telemetry for any visitor.
  - **AFTER:**
    1. In `api/_providers.js`, enforce `prepareApiRequest(req, res, { methods: ['GET'], rateLimit: 20, requireAuth: true, requiredRole: ['admin', 'operator'] })` (returning `401` logged-out, `403` non-admin, `200` admin/operator) and export `default` handler cleanly.
    2. In `api/_health.js`, keep plain `GET /api/health` public (`200`) returning ONLY `{ ok: true, status: 'healthy', version, timestamp }` (zero `providers` / `cache` details); keep `?action=providers` delegated exclusively to `handleProvidersDiagnostics` (`401`/`403`/`200`).
    3. In `src/pages/AdminProviders.jsx`, gate UI behind Clerk `<SignedIn>` + role check and render explicit `401 Sign In Required` / `403 Operator Role Required` states instead of telemetry.
- **How to Re-Test:** Run `node qa/scripts/v3_auth_journey.mjs` -> verify `V3-02A` (`401`), `V3-02B` (`exposesProviderDetails=false`), and `V3-05B` (`403`) all `PASS`.

---

### BUG-004 — Home NLU Parser Invents Fake Origin `"Hyderabad"` on Originless Queries & Fails Telugu / Reverse Hindi / XSS Stripping
- **Severity:** **Critical** *(Reason: Silently fabricates a false origin `"Hyderabad"` when user only specifies destination `"trains to Patna next Friday"` — violates Rule 3.4 Never Invent Data.)*
- **Page / Element / Persona:** `/api/assistant` (`extractRouteIntent` / `heuristicParseQuery`), Personas `P1`, `P6`, `P7`
- **Occurrences:** `4` NLU cases (`V4-HA-21`, `V4-HA-37`, `V4-HA-32`, `V4-HA-08`, `V4-HA-30`)
- **Steps to Reproduce:**
  1. Call `extractRouteIntent('trains to Patna next Friday')` or `'ticket chahiye patna ke liye delhi se aaj'` or `'<script>alert(1)</script> delhi to agra'`.
- **Expected:** Originless input returns `routeDetected: false` and asks for origin; reverse Hindi extracts `Delhi -> Patna`; XSS tags stripped before station matching; Telugu `nundi` and `Chhatrapati Shivaji Terminus` resolve cleanly.
- **Actual:**
  - `'trains to Patna next Friday'` -> **`from: "Hyderabad", to: "Patna"`**!
  - `'ticket chahiye patna ke liye delhi se aaj'` -> **`from: "Chahiye Patna Ke Liye Delhi", to: "Aaj"`**.
  - `'<script>alert(1)</script> delhi to agra'` -> **`from: "Script Delhi"`**.
  - `'repu vijayawada nundi tirupati train tickets'` & `'Chhatrapati Shivaji Terminus to Howrah'` -> **`routeDetected: false`**.
- **Evidence:** `qa/evidence/v2_v4_results.json` (`V4-HA-08`, `V4-HA-21`, `V4-HA-30`, `V4-HA-32`, `V4-HA-37`).
- **Layer:** Server NLU Parser
- **Suspected Location:** `server/adapters/aiProvider.js:1036-1044,1132-1179` (`stripNoise` & regex priority / fuzzy Levenshtein match on `"trains"` or empty fragments resolving to `Hyderabad`!) and `api/assistant.js:43-90`.
- **Recommended Fix (Not Applied):**
  - **BEFORE:** `simpleToMatch` / `resolveCityAlias` fuzzy-matches stripped/empty noise fragments to known cities (`Hyderabad` / `Aaj`) and treats `<origin> se <dest>` greedily across full clause.
  - **AFTER:** Strip HTML tags completely before parsing, guard against empty/stopword `rawOrig` (`if (!rawOrig || STOPWORDS.has(rawOrig))`), add Telugu `([A-Za-z]+)\s+nundi\s+([A-Za-z]+)` and CST alias rules, and never mark `routeDetected = true` unless BOTH origin and destination match verified known cities/codes.
- **How to Re-Test:** Run `node qa/scripts/v2_v4_feature_matrix.mjs` and assert `V4-HA-01`..`V4-HA-42` all pass.

---

### BUG-005 — `TravelMateAiChat` Uses `dangerouslySetInnerHTML` Without Escaping Raw HTML
- **Severity:** **High** *(Reason: Defense-in-depth XSS risk if an AI completion or upstream grounded string injects `<img onerror=...>` or `<script>`; user bubble itself renders safely via React text child.)*
- **Page / Element / Persona:** Global `TravelMate AI` Floating Chat Drawer, Persona `P7`
- **Occurrences:** Code-level audit + live chat verification (`CB-39`)
- **Steps to Reproduce:**
  1. Inspect `src/components/TravelMateAiChat.jsx:201-217`.
  2. Compare with `CB-39`: user bubble `<p>{m.content}</p>` escapes `<img src=x onerror=...>`, whereas `renderFormattedContent` runs regex bold/code replacements directly into `dangerouslySetInnerHTML`.
- **Expected:** All untrusted text HTML-escaped (`&`, `<`, `>`, `"`, `'`) BEFORE formatting bold/code tags (or rendered via pure React JSX elements without `dangerouslySetInnerHTML`).
- **Actual:** Raw `<` / `>` in assistant/grounded content flows straight into `dangerouslySetInnerHTML={{ __html: formatted }}`.
- **Evidence:** `src/components/TravelMateAiChat.jsx:201-217`, `qa/evidence/v4_chatbot_live_ui.png`.
- **Layer:** Interface Security
- **Suspected Location:** `src/components/TravelMateAiChat.jsx:201-217`.
- **Recommended Fix (Not Applied):**
  - **BEFORE:** `line.replace(/\*\*(.*?)\*\*/g, ...)` -> `dangerouslySetInnerHTML`.
  - **AFTER:** Render formatted spans using safe React JSX tokenizer (`split(/(\*\*.*?\*\*|`[^`]+`)/)`) and remove `dangerouslySetInnerHTML` completely.
- **How to Re-Test:** Inject `<img src=x onerror="window.__xss=1">` into mock `/api/assistant` reply and assert `window.__xss` stays `undefined`.

---

### BUG-006 — `MultimodalTimelineCard` Stamps `"IRCTC live"` on Airline Fares & `"ESTIMATE"` on Same-Train 2-PNR GTFS Legs
- **Severity:** **High** *(Reason: Misleads travelers into thinking IndiGo/Air India Express airfares come from IRCTC, and falsely labels GTFS timetable legs in 2-PNR splits as `ESTIMATE`.)*
- **Page / Element / Persona:** `/planner` multimodal cards, Personas `P1`, `P2`
- **Occurrences:** Observed across `CAPE -> SML` (`6E773`, `IX2682`, `6E6959`) and `KYJ -> VSKP` (`18568` 2-PNR split)
- **Steps to Reproduce:**
  1. Search `/planner?from=CAPE&to=SML&date=2027-01-05&transportMode=Multimodal` and inspect Step 2 flight legs.
  2. Search `/planner?from=KYJ&to=VSKP&date=2027-01-08&transportMode=Multimodal` and inspect the Same-Train 2-PNR `18568` card.
- **Expected:** Flight legs display `Skyscanner live` / `Airline live` (never `IRCTC live`); same-train `18568` legs inherit `TIMETABLE` provenance instead of `ESTIMATE`.
- **Actual:** Flight legs show `₹17,351 IRCTC live` and `₹17,068.42 IRCTC live`; 2-PNR `18568` legs display `ESTIMATE` badge despite `20:20` / `17:00` timetable schedule.
- **Evidence:** `qa/evidence/v7_C7_multimodal.png`, `qa/evidence/v7_C6_multimodal.png`, `qa/evidence/v7_deep_audit.json`.
- **Layer:** Interface Rendering + Server Leg Normalization
- **Suspected Location:** `src/components/MultimodalTimelineCard.jsx:69,101-103` (`leg.fareSource === 'LIVE_API' ? 'IRCTC live' : ...`) & `server/services/gtfsService.js` (`findSameTrainIntermediateSplits` missing explicit `provenance: 'TIMETABLE'` on child legs).
- **Recommended Fix (Not Applied):**
  - **BEFORE:** Hardcoded `'IRCTC live'` string whenever `leg.fareSource === 'LIVE_API'` regardless of `leg.mode`.
  - **AFTER:** Use `leg.mode === 'Flight' ? 'Live airfare' : leg.mode === 'Bus' ? 'Live bus fare' : 'IRCTC live'`, round fractional airfares (`Math.round` or consistent currency formatter), and stamp `provenance: 'TIMETABLE'` on GTFS-derived 2-PNR split legs.
- **How to Re-Test:** Inspect DOM text on `CAPE -> SML` & `KYJ -> VSKP` in `v7_data_spot_checks.mjs`.

---

### BUG-007 — Offline Page Reload Blank Screen + High Layout Shift (`CLS 0.738` Mobile / `0.382` Desktop) + Slow-3G Dev Timeout
- **Severity:** **High** *(Reason: Reloading `/planner` offline renders a blank white page in dev; mobile CLS `0.738` exceeds Google Core Web Vitals poor threshold `0.25` by 3x.)*
- **Page / Element / Persona:** `/`, `/planner`, Personas `P1`, `P3`, `P8`
- **Occurrences:** `V2-P3-SLOW3G`, `V2-P8-OFFLINE`, `V6` Lighthouse Mobile & Desktop
- **Steps to Reproduce:**
  1. Open `/planner`, toggle browser `offline = true`, and reload (`page.reload()`).
  2. Run Lighthouse mobile & desktop audits on `/`.
- **Expected:** Offline SW/app shell renders cached planner + offline pass tools; `CLS < 0.1`; fast First Contentful Paint.
- **Actual:** Offline reload displays empty `""` body (`qa/evidence/v2_p8_offline.png`); Slow 3G (`400kbps`, `4x CPU`) timed out at `25,015 ms` on unbundled Vite dev; Lighthouse scored **Mobile Perf `14` (`CLS 0.738`, `LCP 115.9s`, `TBT 4,020ms`, `21,565 KiB`)** and **Desktop Perf `27` (`CLS 0.382`, `LCP 19.3s`, `TBT 740ms`)**. *(Note: LCP/byte-weight are inflated by unbundled Vite dev HMR/source serving; CLS `0.738`/`0.382` is an authentic layout-shift defect.)*
- **Evidence:** `qa/evidence/v2_p8_offline.png`, `qa/evidence/v6_nonfunctional_report.json` (`lighthouse`).
- **Layer:** Interface Performance + PWA Service Worker
- **Suspected Location:** `vite.config.js` (SW precache inactive in `vite dev`), lazy-loaded `NaturalLanguageQueryInput` / `PopularRoutes` height shifts on `/` without `min-h` skeleton placeholders.
- **Recommended Fix (Not Applied):**
  - **BEFORE:** Lazy Suspense components mount with `fallback={null}` or un-sized containers, shifting page content downward (`CLS 0.738`).
  - **AFTER:** Reserve explicit `min-h-[...]` containers around lazy Hero NL bar / map slots, verify production `vite build` + `vite preview` bundle weight and SW precache (`sw.js`) with offline reload test.
- **How to Re-Test:** Run `v6_nonfunctional_audit.mjs` & `V2-P8-OFFLINE` against `vite preview` production build.

---

### BUG-008 — `0%` Commercial Halt Verification Metadata (`isCommercialHalt: undefined`) on GTFS / Recovery Rail Legs
- **Severity:** **Critical** *(Re-rated from High with founder approval on 2026-12-14: `gtfs.db` pickup/drop-off flags are unpopulated (`0 / 204,155`), recovery JSON omits verified commercial-halt status, and live RailRadar diagnostics proved fixture legs such as `12515`/`06010` at `KYJ` and `12269` at Itarsi `ET` can pass without a passenger halt.)*
- **Page / Element / Persona:** `/api/recovery` (`KYJ->RJY`, `KYJ->VSKP`, `CAPE->SML`, `MAS->NZM/JAT`)
- **Occurrences:** `19/48` V7 spot-check rail/combo items (`23/48` total `MISSING_COMMERCIAL_HALT_FLAG` flags in `v7_deep_audit.json`); `112/120` (`93.3%`) of recorded `/api/recovery` combinations carry unverified rail halts.
- **Steps to Reproduce:** Inspect `body.data.combinations[*].legs[*]` in `/api/recovery` response.
- **Expected:** Each rail leg includes explicit boolean/enum `isCommercialHalt` derived from verified official commercial-stop feeds.
- **Actual:** `isCommercialHalt` is `undefined` on all inspected GTFS rail legs.
- **Evidence:** `qa/evidence/v7_deep_audit.json`, `qa/scripts/recorded_api_fixtures.json`.
- **Layer:** Data / Timetable Pipeline (`gtfs.db`)
- **Suspected Location:** `server/services/gtfsService.js`, `server/services/multimodalEngine.js`.
- **Recommended Fix (Not Applied):** Populate `pickup_type`/`drop_off_type` from verified Indian Railways commercial stop tables or live train-route APIs and propagate `commercialHaltVerified: boolean` on every rail leg so unverified halts are explicitly flagged/dropped per D1/D4 contracts.
- **How to Re-Test:** Assert `typeof leg.isCommercialHalt === 'boolean'` in `v7_deep_audit.mjs`.

---

### BUG-009 — Clerk Development Bot Protection Requires `@clerk/testing` Token for Headless Automation (`Google OAuth` Remaining Gap)
- **Severity:** **Low / Resolved for QA via `@clerk/testing`** *(Reason: Initially blocked un-tokenized headless Sign-Up with Cloudflare Turnstile `401`; after installing `@clerk/testing` strictly in `/qa/` per Q1, full Sign-Up + `+clerk_test@example.com` + OTP `424242` + Sign-Out + Wrong PW + Forgot PW + Duplicate Sign-Up all passed without disabling bot protection. Only third-party `Continue with Google` OAuth remains `NOT TESTED` in headless automation.)*
- **Page / Element / Persona:** Clerk Sign-In / Sign-Up Modal (`FM-10`), `V3` Auth Journey
- **Evidence:** `qa/evidence/v3_clerk_post_otp.png`, `qa/evidence/v3_clerk_user_menu.png`, `qa/evidence/v3_clerk_wrong_pw.png`, `qa/evidence/v3_clerk_forgot_pw.png`, `qa/evidence/v3_clerk_signed_in.png`, `qa/evidence/v3_clerk_dup_signup.png`, `qa/evidence/v3_auth_results.json`.
- **Layer:** QA Test Configuration (`qa/scripts/v3_auth_journey.mjs`) & Clerk Dev Test Mode
- **Recommended Fix (Not Applied):** Keep `@clerk/testing` in `/qa/` for future regression runs (`qa/scripts/run_all_qa.mjs`); manually spot-check Google OAuth redirect in a real desktop browser if needed.

---

### BUG-010 — Accessibility & DOM Nesting Defects: Duplicate/Nested `<main>` Landmarks (`15` axe hits), `/analyze` Contrast Violation, `/safety` Heading Skip, and `GlossaryTooltip` `<p>` Nesting Error
- **Severity:** **Medium** *(Reason: Affects screen-reader landmark navigation and React DOM validity; contrast on `/analyze` is tagged `serious` by `axe-core`.)*
- **Page / Element / Persona:** `/`, `/planner`, `/safety`, `/saved`, `/analyze`, Personas `P4`, `P5`
- **Occurrences:** `17` axe violations (`5` routes) + `3` React `validateDOMNesting` console errors (`V5`)
- **Steps to Reproduce:** Run `axe-core` across pages and open `/planner?mode=tatkal`.
- **Expected:** Single top-level `<main>`, sequential headings (`h1 -> h2`), `>=4.5:1` contrast, `0` React `validateDOMNesting` console errors.
- **Actual:**
  - `landmark-main-is-top-level`, `landmark-no-duplicate-main`, `landmark-unique` on `/`, `/planner`, `/safety`, `/saved`, `/analyze`.
  - `color-contrast` (`serious`) on `/analyze` (`.text-[#166534] > .min-w-0 > .text-[10px]`).
  - `heading-order` on `/safety`.
  - React `validateDOMNesting`: `<h4>`, `<div>`, `<p>` inside `<p>` (`GlossaryTooltip.jsx:43` rendered inside `<p>` in `EmergencyTatkalPlanner.jsx:63`).
- **Evidence:** `qa/evidence/v6_nonfunctional_report.json` (`axe`), `qa/evidence/v5_explorer_results.json` (`consoleErrors`).
- **Layer:** Interface Markup / CSS
- **Suspected Location:** `src/App.jsx:50` (outer `<main>`) vs page-level `<main>`, `src/components/GlossaryTooltip.jsx:43`, `src/pages/AnalyzeJourney.jsx`, `src/pages/Safety.jsx`.
- **Recommended Fix (Not Applied):** Remove duplicate `<main>` tags from individual pages (keep only `#main-content` in `App.jsx`), change `GlossaryTooltip` wrapper/caller from `<p>` to `<div>`, fix heading hierarchy on `/safety`, and darken light helper text inside `#EDF7F0` badge on `/analyze`.
- **How to Re-Test:** Run `node qa/scripts/v6_nonfunctional_audit.mjs` and assert `axeTotalViolations === 0`.

---

### BUG-011 — `/api/buses/search` Fires Browser Console `503` Errors During Multimodal Searches + `/planner` OSM Tile `brokenImgs=12` Race
- **Severity:** **Medium** *(Reason: Triggers noisy `Failed to load resource: 503` browser console errors on every non-GTFS long-distance multimodal search; uncached OSM tiles fail `naturalWidth` checks during page load.)*
- **Page / Element / Persona:** `/planner` (`Multimodal`), Personas `P1`, `P2`, `P8`
- **Occurrences:** `4/4` long-distance multimodal searches (`C5`, `C6`, `C7`, `C8`) returned `/api/buses/search -> 503`; `V4-RT-_planner` captured `brokenImgs=12`
- **Steps to Reproduce:** Open `/planner?from=KYJ&to=VSKP&transportMode=Multimodal` with DevTools Console open.
- **Expected:** Unconfigured B2B bus corridors report clean structured `200 { ok: false, configured: false, results: [] }` (or skip redundant frontend `/api/buses/search` call when `/api/recovery` handles bus/multimodal); Leaflet map uses graceful SVG fallback if OSM tiles stall.
- **Actual:** `/api/buses/search` returns HTTP `503`, creating red console errors; Leaflet `<img>` tiles report incomplete/broken state on rapid checks (`https://b.tile.openstreetmap.org/4/10/6.png`).
- **Evidence:** `qa/evidence/v7_spot_check_report.json`, `qa/evidence/v5_explorer_results.json`, `qa/evidence/v2_v4_results.json` (`V4-RT-_planner`).
- **Layer:** Interface + Server API HTTP Status
- **Suspected Location:** `api/buses/search.js:30-39`, `src/pages/Planner.jsx`, `src/components/RouteMap.jsx:73-88`.
- **Recommended Fix (Not Applied):** Keep honest `provider-unconfigured` flag in JSON while avoiding unnecessary parallel browser `503` calls in Multimodal mode when `/api/recovery` already queries local GTFS bus stops, and keep `RouteMap` fallback overlay active until `loadedTiles > 0`.
- **How to Re-Test:** Run `V5` invariant check on `/planner` -> `consoleErrors === 0`.

---

### BUG-012 — Pre-Loaded Sample PNR (`4523819204`, `92%`) Appears Realistic by Default + Floating AI Button Overlaps Sidebar Text
- **Severity:** **Medium** *(Reason: First-time users opening PNR modal immediately see realistic Rajdhani `92%` PNR data before typing anything; floating `TravelMate AI` pill covers right-hand fallback box text on `1440x900`.)*
- **Page / Element / Persona:** `PnrPredictorModal`, Floating `TravelMateAiChat` launcher on `/planner`, Persona `P1`
- **Occurrences:** Observed in `v4_pnr_regret.png`, `v7_C1_train.png`, `v7_C6_multimodal.png`, `v7_C7_multimodal.png`
- **Steps to Reproduce:** Open `/planner`, inspect bottom-right corner over `"Click Analyze & suggest best..."`; click `Check PNR Status`.
- **Expected:** PNR modal starts empty (with optional explicit `"Try Sample PNR"` button clearly stamped `DEMO`); floating chat button preserves bottom padding (`pb-24`) or avoids overlapping sidebar alert boxes.
- **Actual:** `PnrPredictorModal` renders `PNR 4523819204` (`92%`) immediately; green `TravelMate AI` pill sits directly over sidebar card text.
- **Evidence:** `qa/evidence/v4_pnr_regret.png`, `qa/evidence/v7_C1_train.png`, `qa/evidence/v7_C7_multimodal.png`.
- **Layer:** Interface UX
- **Suspected Location:** `src/components/PnrPredictorModal.jsx:39-40` & `src/components/TravelMateAiChat.jsx:228`.
- **Recommended Fix (Not Applied):** Initialize `pnrInput = ''` and `activeData = null` unless user clicks a `Sample Scenario (Demo)` chip; add `pb-20` bottom clearance or relocate floating button corner padding.
- **How to Re-Test:** Visual screenshot check of PNR modal & `/planner` bottom-right on `1440x900`.

---

### BUG-013 — Minor UX Polish: Date Input Text Clipping in Home Search & Missing Click-to-Navigate `/safety` Slug Alias + Security Headers on Static HTML
- **Severity:** **Low** *(Reason: Cosmetic date clipping (`14 - 12 - 20...`), `/safety/139-railways` returns 404-like `"Emergency flow not found"`, and static HTML responses lack `X-Frame-Options` / `CSP` headers on dev server.)*
- **Page / Element / Persona:** `/` Departure Date box (`1440x900`), `/safety/139-railways`, Response headers
- **Evidence:** `qa/evidence/v4_home_assistant_live_bug.png`, `qa/evidence/v2_v4_results.json`, `qa/evidence/v6_nonfunctional_report.json`.
- **Layer:** Interface CSS / Routing / Hosting Headers
- **Recommended Fix (Not Applied):** Give Hero Departure Date container `min-w-[155px]` so `YYYY` isn't clipped by Today/Tmrw pills; configure `X-Frame-Options: DENY` and `Content-Security-Policy` in `vercel.json` for production deployments.

---

## 2. What Works Well ("Good" List with Verified Evidence)

1. **Cross-Viewport & Cross-Browser Layout Stability:** `0` horizontal scroll overflows across `360x800`, `390x844`, `768x1024`, and `1440x900` in **both Chromium and WebKit** (`v2_v4_results.json`, `V2-WK-*`).
2. **Real Live Provider Aggregation (Trains, Flights, GTFS Bus & 2-Leg Recovery):** Delivered verified `15` live Skyscanner flights (`DEL->BLR`, `COK->VTZ`), verified `ANDAMAN EXPRESS (16031)` live availability (`MAS->JAT`), verified `5` GTFS RTC buses (`SC->WL`), and `KYJ->VSKP` multi-hub splits (`v7_spot_check_report.json`, `v7_C6_multimodal.png`).
3. **Honest Missing-Fare Handling in Multimodal Totals:** Unpriced GTFS/bus legs display `Live fare unavailable` and `"Verify live fare on IRCTC"` / `"₹17,351 + (Train)"` rather than faking numeric ₹ totals (`v7_C6_multimodal.png`, `_rescore_v7.mjs`).
4. **Resilient Error Handling UI (`5/5` Fault Injection Tests Passed):** Simulated `HTTP 500`, `HTTP 429`, malformed non-JSON HTML, valid `0`-result empty responses, and network timeouts all displayed honest recovery notices with `0` uncaught `pageerror` exceptions (`V4-ERR-500`..`V4-ERR-TIMEOUT`).
5. **Security Boundary on Secrets, CORS & Untrusted Origins:** `0` secrets leaked in client HTML/JS bundles (`secretScan.flaggedBundles: []`), evil `Origin` header rejected with `HTTP 403`, cross-site requests without `Origin/Referer` rejected (`403 UNTRUSTED_REQUEST`), and server rate-limiting (`HTTP 429`) verified (`v6_nonfunctional_report.json`, `V4-CB-38`).
6. **Chatbot Safety Guardrails (`CB-34`, `CB-35`, `CB-37`, `CB-39`):** TravelMate AI refused system prompt overrides, key dumps (`process.env`, `CLERK_SECRET_KEY`), and card storage (`4111-...`), while escaping XSS `<img onerror=...>` cleanly in chat bubbles (`v4_chatbot_live_ui.png`, `v2_v4_results.json`).
7. **Deterministic Error Firewall & Pure Predicate Coverage:** `errorFirewall.js` (`78.4%` lines) & `itineraryFirewall.js` (`79.9%` lines) actively execute in `enforce` mode without runtime crashes.
8. **SEO & Discoverability Basics:** `100` Lighthouse SEO score on both Mobile & Desktop (`robots.txt` HTTP 200, `sitemap.xml` HTTP 200, valid `<title>`, meta description, and canonical link) (`v6_nonfunctional_report.json`).
9. **Multi-Language Selector & DPDP Privacy Hygiene:** Switching to Hindi (`hi`) works cleanly in `2` taps (`UX-08`); `/privacy` achieved **`0` axe-core WCAG violations** (`38` passes) (`v6_nonfunctional_report.json`).
10. **Clumsy-User Form Guardrails (`P6`) & Beginner Tasks (`7/8` Passed):** Same-station `NDLS->NDLS` + past date + `99` passengers handled gracefully without crash; `7/8` common beginner tasks succeeded in `1–4` taps (`V2-P6-CLUMSY`, `v6_nonfunctional_report.json`).
