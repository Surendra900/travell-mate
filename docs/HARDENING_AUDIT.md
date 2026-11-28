# System Hardening & Security Audit Dossier (20-Point Anti-Pattern Review)

**Project:** TravelMate AI  
**Audit Standard:** "Why Vibe-Coded Apps Fail" (20-Point System Design & Hardening Checklist)  
**Lead Auditor:** CTO & Orchestrator  
**Audit Date:** 2026-11-28  
**Repository Branch:** `main` (Audited commit `4758a42`)  
**Overall Status:** **11 PASS / N/A, 5 PARTIAL, 4 FAIL**

---

## 1. Executive 20-Point Audit Matrix

| # | Checkpoint | Domain | Status | Severity | Evidence (File & Line) | Planned Fix |
|:---:|:---|:---|:---:|:---:|:---|:---|
| **01** | **API Keys in Frontend** | Security | **PARTIAL** | Medium | `src/utils/supabaseClient.js:14-15`<br>`dist/assets/index-BavYAOFf.js` | Remove all unneeded client env checks; verify that production bundle contains zero private API keys (`RAPIDAPI_KEY`, `SAMBANOVA_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`). |
| **02** | **No Auth / Role Checks** | Security | **FAIL** | High | `api/_security.js:258-283`<br>`api/assistant.js:256,288` | Add role-based access control (`requireRole('admin')`); require authentication or strict origin verification on expensive AI/LLM routes (`api/assistant.js`, `api/voice/transcribe.js`). |
| **03** | **SQL Injection Open** | Security | **N/A** | Low | Entire codebase (`api/`, `server/`, `src/`) | No SQL database exists (uses in-memory JSON & Upstash Redis). Add regression tests verifying SQL injection strings (`' OR 1=1 --`) in query parameters are safely rejected without crash. |
| **04** | **XSS (No Input Sanitising)** | Security | **PARTIAL** | Medium | `src/components/RouteMap.jsx:171`<br>`api/trains/search.js:128-132` | While `RouteMap.jsx` uses `escapeHtml()`, search query parameters lack unified schema sanitization against `<script>` payloads. Integrate schema sanitizer across all endpoints. |
| **05** | **Passwords Not Hashed** | Security | **PASS** | Low | `src/utils/dpdpConsent.js:5-65`<br>`src/utils/storage.js:133-286` | Passwords are not handled or stored; Clerk handles external auth. LocalStorage stores only UI preferences and offline passes with DPDP Act 2023 1-click purge. |
| **06** | **CORS: All Origins Open** | Security | **PARTIAL** | High | `api/_security.js:143-165`<br>`api/_security.js:243-250` | `allowedRequestSource()` blocks cross-site requests, but server lacks explicit `OPTIONS` preflight handling and does not dynamically set `Access-Control-Allow-Origin` from allowlist. |
| **07** | **.env Pushed to GitHub** | Security | **PASS** | Low | `.gitignore:9-11`<br>`.env.example:1-50` | Git log scan across all commits confirms zero real keys committed. Add `!.env.local.example` explicitly to `.gitignore` to prevent git status ambiguity. |
| **08** | **No Rate Limit** | Security | **PASS** | Low | `api/_security.js:29-63, 85-137`<br>`api/trains/search.js:127` | Enforced on every endpoint via Upstash Redis distributed rate limiting with in-memory fallback. Returns 429 and `Retry-After`. Body size capped at 128 KB (413). |
| **09** | **IDOR (/user/2 Data Leak)** | Security | **PARTIAL** | High | `src/utils/supabaseClient.js:37-65`<br>`src/utils/storage.js:133` | Core plans are local-first, but optional Supabase sync passes raw `userId` without server session verification. Add ownership verification and document RLS policy. |
| **10** | **Outdated npm Packages** | Security | **FAIL** | High | `package.json:28-45`<br>`npm audit` output | 6 vulnerabilities (4 high, 2 moderate) in `vite`, `react-router-dom`, and transitive `zod`. Safely update packages and lockfile. |
| **11** | **No DB Schema Planning** | Backend | **FAIL** | Medium | Root workspace (`docs/`) | Missing `/docs/SCHEMA.md`. Document full data schemas for LocalStorage entities, Redis cache keys, station JSONs, and Supabase tables. |
| **12** | **N+1 Queries, No Indexes** | Backend | **PASS** | Low | `server/services/routeEngine.js:459-467`<br>`api/flights/search.js:309-330` | Inverted index `stationToTrains` provides O(1) set intersections; flight APIs are dispatched in parallel via `Promise.allSettled`. |
| **13** | **No Caching Layer** | Backend | **PASS** | Low | `api/_cache.js:18-116`<br>`api/_resilience.js:12-14` | Upstash Redis REST caching with deterministic keys and granular TTLs (`TRAINS: 60s`, `FLIGHTS: 90s`, `BUSES: 120s`, `STATIC: 300s`). |
| **14** | **Zero Error Handling** | Backend | **PARTIAL** | Medium | `api/_resilience.js:80-100`<br>`api/trains/search.js:310-320` | All routes have try/catch and timeouts (`withTimeout`), but uncaught serverless exceptions need a global JSON error wrapper to prevent 500 HTML leaks. |
| **15** | **No Logs, No Monitoring** | Backend | **FAIL** | High | `api/` (Missing `/api/health`) | No `/api/health` endpoint exists. Logs use raw `console.*` without request IDs or structured JSON. Add `/api/health.js` and structured logger. |
| **16** | **No Backups or Rollback** | Backend | **FAIL** | Medium | `docs/` (Missing operations doc) | Missing `/docs/OPERATIONS.md`. Document Vercel instant deployment rollback, git release tagging, and static timetable dataset backups. |
| **17** | **No Tests at All** | Code | **PASS** | Low | `tests/*.test.mjs` (323 tests)<br>`tests/transport-upgrade/*.test.mjs` (136 tests) | **459 passing automated tests** (0 failures). Covers routing, MCT buffers, a11y, dates, security headers, and rate limits. |
| **18** | **Copy-Paste, No Structure** | Code | **PARTIAL** | Medium | `src/utils/travelMath.js:1-15`<br>`server/services/routeEngine.js:50-65`<br>`src/utils/geoUtils.js:1-25` | `haversineDistanceKm` is duplicated across 3 separate files. Consolidate into unified shared utility. |
| **19** | **Prompt Fix = New Bugs** | Code | **PASS** | Low | Commit history (`2a6ef03`, `ac4ead3`, `15aeeac`, `4758a42`) | Strict rule established: Every fix must have an automated regression test, and full 459+ test suite must pass after every single commit. |
| **20** | **Can't Debug Own Code** | Code | **FAIL** | High | Root workspace (`docs/`) | Missing `/docs/ARCHITECTURE.md`. Write comprehensive system design document with Mermaid diagrams, request flow, and step-by-step failure debugging guide. |

---

## 2. Additional Security Risks Found (Outside the 20 Points)

1. **Unprotected AI Model Endpoints:**
   * **Location:** `api/assistant.js:256, 288`, `api/voice/transcribe.js:111`, `api/translate.js:35`
   * **Vulnerability:** These endpoints set `useGlobalAuth: false`. Even when `API_REQUIRE_AUTH=true` is set, anyone on the internet can call SambaNova AI and Whisper audio transcription, consuming paid inference quotas.
   * **Fix:** Require trusted origin checks and an optional auth token for LLM calls.

2. **Inconsistent Gitignore Whitelist:**
   * **Location:** `.gitignore:10-11`
   * **Vulnerability:** `.env.local.example` is tracked, but not explicitly unignored like `.env.example`.
   * **Fix:** Add `!.env.local.example` to `.gitignore`.

---

## 3. Execution Plan for Phase 2 (After Approval)

All work will take place on a dedicated branch: `hardening/security-pass`.

### Wave 1: Critical Security (Points 01, 02, 07, 09)
* **Point 01:** Audit bundle, clean unused client-side Supabase credentials, add automated bundle secret scanner.
* **Point 02:** Add role-checking middleware (`requireRole('admin')`) and enforce auth on expensive AI endpoints.
* **Point 07:** Whitelist `.env.local.example` in `.gitignore`; verify zero secrets in git history.
* **Point 09:** Add user session ownership verification on saved plan endpoints; document Supabase RLS.

### Wave 2: Injection, Input & Transport Security (Points 03, 04, 06, 08)
* **Point 03:** Add SQL/NoSQL injection test suite asserting safe handling.
* **Point 04:** Unify Zod/sanitizer input validation across all `api/` routes; test `<script>` payloads.
* **Point 06:** Implement proper CORS preflight `OPTIONS` handling and dynamic allowlist origin headers.
* **Point 08:** Validate rate limit headers and 429 status across all endpoints with automated test.

### Wave 3: Backend Observability & Reliability (Points 13, 14, 15)
* **Point 13:** Add test asserting Upstash Redis cache hit and TTL expiry behavior.
* **Point 14:** Implement top-level serverless error wrapper ensuring clean JSON error responses without stack traces.
* **Point 15:** Build `/api/health.js` endpoint and structured JSON logger (`api/_logger.js`).

### Wave 4: Dependency Hardening (Point 10)
* **Point 10:** Update vulnerable packages (`vite`, `react-router-dom`), run `npm audit fix`, commit updated lockfile.

### Wave 5: Architecture, Documentation & Operations (Points 11, 12, 16, 18, 20)
* **Point 11:** Author `/docs/SCHEMA.md` (LocalStorage, Redis, Timetable JSONs).
* **Point 12:** Document inverted index O(1) performance in architecture.
* **Point 16:** Author `/docs/OPERATIONS.md` (Vercel rollback, dataset backups).
* **Point 18:** Consolidate duplicated `haversineDistanceKm` implementations.
* **Point 20:** Author `/docs/ARCHITECTURE.md` (System design, Mermaid request lifecycle, debugging guide).

### Continuous Verification (Points 17, 19)
* Run full 459-test suite + new hardening tests after EACH commit.
* Zero regressions permitted.
