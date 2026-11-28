# TravelMate AI System Architecture & Engineering Runbook

**Document:** `docs/ARCHITECTURE.md`  
**Standard:** Checklist Point 20 ("Can't Debug Own Code") & System Design Master Reference  
**Audience:** Core Engineers, On-Call Debuggers, Security Auditors  

---

## 1. System Overview & Core Philosophy

TravelMate AI is an emergency-aware, multimodal transit routing engine and travel assistant built for the Indian transport ecosystem (rail, air, and interstate bus). 

### Architectural Tenets
1. **Local-First & DPDP Act 2023 Compliant:** All private traveler data (plans, booking passes, emergency contacts) resides in client-side encrypted storage (`localStorage`). No user database is required for core functionality.
2. **Stateless Serverless Gateways:** All endpoints in `api/*` are stateless functions deployed to Vercel Edge/Serverless infrastructure, wrapped with rate limiting, strict CORS, and global error boundaries.
3. **Resilience & Graceful Degradation:** When live transport APIs fail, time out, or exhaust quotas, the system automatically falls back to in-memory timetable graphs (`CC0 Datameet Railway Timetable`) and in-memory TTL caching.
4. **Zero-Hallucination Honesty:** TravelMate never fabricates live seat availability or confirmed berths. Data provenance is clearly stamped (`LIVE_PROVIDER_DATA`, `TIMETABLE`, `ESTIMATE`).

---

## 2. High-Level Architecture Diagram

```mermaid
graph TD
    subgraph ClientLayer["Client Layer (Browser & PWA)"]
        UI["React 18 SPA (Vite + Tailwind CSS)"]
        PWA["Service Worker (Workbox / Offline Cache)"]
        Vault["Encrypted Local-First Storage (DPDP Purge)"]
    end

    subgraph GatewayLayer["Serverless Gateway Layer (api/*)"]
        SecHeaders["Security Headers & CORS (api/_security.js)"]
        RateLimiter["Distributed Rate Limiter (Upstash Redis + Mem Fallback)"]
        AuthShield["Clerk RS256 Auth & Role Gate"]
        Sanitizer["Schema & XSS Input Sanitizer"]
        ErrBoundary["Serverless Global JSON Error Boundary"]
    end

    subgraph EngineLayer["Core Routing & AI Engines"]
        RouteEngine["Inverted Timetable Graph Engine (O(1) Intersections)"]
        MultimodalRouter["Intermodal Transfer & MCT Buffer Engine"]
        CacheLayer["Response Cache (api/_cache.js)"]
        AIEngine["SambaNova Llama-3.3-70B / Whisper / Gemini"]
    end

    subgraph ExternalProviders["External Transport & Cloud APIs"]
        RapidRail["RapidAPI IRCTC Railway API"]
        Skyscanner["Skyscanner Flight Search API"]
        Aviationstack["Aviationstack Real-Time Flight Schedules"]
        BusGov["Interstate Road Transport Gateway"]
        SupabaseCloud[("Optional Supabase PostgreSQL with RLS")]
    end

    UI <--> PWA
    UI <--> Vault
    UI -->|HTTPS / API Requests| SecHeaders
    SecHeaders --> RateLimiter
    RateLimiter --> AuthShield
    AuthShield --> Sanitizer
    Sanitizer --> ErrBoundary

    ErrBoundary <--> CacheLayer
    ErrBoundary <--> RouteEngine
    ErrBoundary <--> MultimodalRouter
    ErrBoundary <--> AIEngine

    CacheLayer <--> RapidRail
    CacheLayer <--> Skyscanner
    CacheLayer <--> Aviationstack
    CacheLayer <--> BusGov
    UI -.->|Optional Cloud Sync| SupabaseCloud
```

---

## 3. End-to-End Request Lifecycle & Data Flow

### 3.1 Multimodal Search Request Flow
```mermaid
sequenceDiagram
    autonumber
    actor User as Traveler
    participant UI as React UI (Planner.jsx)
    participant Sec as api/_security.js
    participant Cache as api/_cache.js
    participant LiveAPI as External Provider API
    participant Engine as RouteEngine (server/services)

    User->>UI: Enter "Kochi to Delhi" + Date
    UI->>Sec: GET /api/trains/search?from=ERS&to=NDLS&date=2026-11-28
    Sec->>Sec: Check CORS Origin & Method (Block non-whitelisted)
    Sec->>Sec: Enforce Rate Limit (rl:ip:trains < 18 req/min)
    Sec->>Sec: Sanitize Inputs (Strip <script>, SQL meta-chars)
    
    Sec->>Cache: withCache('trains', params)
    alt Cache Hit
        Cache-->>UI: Return Cached JSON (X-Cache: HIT)
    else Cache Miss
        Sec->>LiveAPI: withTimeout(callRapidRail(), 12000ms)
        alt Live Provider Resolves
            LiveAPI-->>Cache: Store Raw Response (TTL=60s)
            LiveAPI-->>UI: Return Normalized Trains (LIVE_PROVIDER_DATA)
        else Live Provider Fails / Times Out
            Sec->>Engine: Fallback: findDirectTrainRoutes('ERS', 'NDLS', date)
            Engine->>Engine: Inverted Index Set Intersection (O(1))
            Engine-->>UI: Return Offline Timetable Routes (Provenance: TIMETABLE)
        end
    end
```

---

## 4. Where the 20 Protections Live (Master Verification Map)

| # | Protection | Enforcing File(s) | Key Implementation Details |
|:---:|:---|:---|:---|
| **01** | **No API Keys in Frontend** | `src/utils/supabaseClient.js`<br>`tests/security_hardening.test.mjs` | Frontend imports only `VITE_` public variables. Automated test scans `src/` and `dist/` asserting zero private server keys. |
| **02** | **Auth & Role Checks** | `api/_security.js:249-335`<br>`api/assistant.js:288` | `prepareApiRequest` validates RS256 Clerk JWT signatures. `hasRole(auth, 'admin')` verifies role authorizations. |
| **03** | **SQL Injection Neutralized** | `api/trains/_rapidapiRail.js:42`<br>`server/services/routeEngine.js` | Zero SQL engine in core app. `normalizeAliasKey` replaces `[^A-Z0-9]+` with space. Automated test with `' OR 1=1 --`. |
| **04** | **XSS & Input Sanitization** | `api/_security.js:17-23`<br>`src/components/RouteMap.jsx:173` | `sanitizeInput()` strips script tags and angle brackets across all search APIs. `escapeHtml()` used in DOM popups. |
| **05** | **Passwords Not Hashed (N/A)** | `src/utils/dpdpConsent.js`<br>`src/utils/storage.js` | Zero passwords handled or stored; Clerk handles authentication. LocalStorage data is user-owned with 1-click purge. |
| **06** | **CORS Origin Whitelist** | `api/_security.js:151-205, 300-316` | Dynamic origin allowlist matching `ALLOWED_ORIGINS` and Vercel hosts. `OPTIONS` preflight returns 204. Zero wildcard `*` reflection. |
| **07** | **No .env in GitHub** | `.gitignore:8-12`<br>`.env.example` | `.gitignore` strictly ignores `.env` and `.env.*` while whitelisting `.env.example` and `.env.local.example` with zero keys. |
| **08** | **Rate Limiting** | `api/_security.js:93-145, 380-407` | Upstash Redis distributed sliding window with in-memory fallback. Sets `X-RateLimit-*` and `Retry-After`. Body limit 128KB. |
| **09** | **IDOR Prevention** | `src/utils/supabaseClient.js:30-45` | `validateSessionOwner(userId)` enforces that requested userId matches active authenticated Clerk session. |
| **10** | **Dependencies Updated** | `package.json`<br>`package-lock.json` | Updated `vite` to `8.4.0` and resolved transitive Zod memory exhaustion CVEs. 0 high/critical vulnerabilities. |
| **11** | **DB Schema Planning** | `docs/SCHEMA.md` | Complete specification of LocalStorage entities, Redis cache keys, inverted indices, and Supabase RLS. |
| **12** | **No N+1 Queries** | `server/services/routeEngine.js:48`<br>`api/flights/search.js:309` | Inverted index `stationToTrains` provides $O(1)$ set intersections; external APIs dispatched in parallel via `Promise.allSettled`. |
| **13** | **Caching Layer** | `api/_cache.js:18-115`<br>`api/_resilience.js:123` | Deterministic cache keys with Upstash Redis REST and in-memory fallback store (`TRAINS: 60s`, `FLIGHTS: 90s`, `STATIC: 300s`). |
| **14** | **Global Error Handling** | `api/_security.js:437-458`<br>`src/components/PageErrorBoundary.jsx` | `withApiErrorBoundary()` catches uncaught serverless exceptions, returning sanitized JSON 500 without stack traces. |
| **15** | **Logs & Health Monitoring** | `api/_logger.js:1-70`<br>`api/health.js:1-35` | Structured JSON logger with automated credential redaction. Dedicated `/api/health` endpoint reporting provider health. |
| **16** | **Backups & Rollback** | `docs/OPERATIONS.md` | Codified instant Vercel rollback procedure, Git release tags (`v2.5.1`), and ETL timetable rebuild commands. |
| **17** | **Comprehensive Tests** | `tests/*.test.mjs`<br>`tests/security_hardening.test.mjs` | **480 passing automated tests** covering routing, security, auth, rate limits, date maths, and accessibility. |
| **18** | **Code Deduplication** | `src/utils/travelMath.js:9`<br>`server/services/routeEngine.js:15` | Deduplicated `haversineDistanceKm` into unified shared module supporting both `{ lat, lng }` and `{ latitude, longitude }`. |
| **19** | **Regression Proofing** | Git history on `hardening/security-pass` | Strict rule: Every commit tested and verified green against full test battery before progressing. |
| **20** | **System Architecture & Runbook** | `docs/ARCHITECTURE.md` | Comprehensive system design, Mermaid request lifecycle, and step-by-step debugging runbook. |

---

## 5. How to Run & Test

```bash
# Install dependencies
npm install

# Start local Vite development server
npm run dev

# Run full automated test battery (480 tests)
npm test && node --test tests/transport-upgrade/*.test.mjs

# Build production bundle
npm run build

# Verify dependency vulnerabilities
cmd /c "npm audit"
```

---

## 6. How to Debug Common Failure Modes

### Failure Mode 1: Provider Rate Limited (HTTP 429) or Timed Out (HTTP 504)
- **Symptom:** API returns `RATE_LIMITED` or `PROVIDER_TIMEOUT`.
- **Diagnosis:** Check `res.headers['Retry-After']`. Check if external RapidAPI quotas were exceeded.
- **Verification:** Ensure that `withCache` returns cached data on second invocation, and that `RouteEngine` correctly falls back to offline timetable routes with badge `TIMETABLE (circa 2016)`.

### Failure Mode 2: Station Code Resolution Mismatch
- **Symptom:** User types a city (e.g. "Kochi") and search fails with `Input required`.
- **Diagnosis:** Check `api/trains/_rapidapiRail.js:manualStationGroups`. Verify that the city alias exists and maps to valid IRCTC station codes (e.g. `KOCHI: ['ERS', 'ERN']`).
- **Fix:** Add missing station codes or city aliases to `manualStationGroups`.

### Failure Mode 3: Authentication Token Rejected (HTTP 401)
- **Symptom:** API returns `AUTH_REQUIRED` or `INVALID_AUTH_TOKEN`.
- **Diagnosis:** Ensure request header includes `Authorization: Bearer <clerk_jwt>`. Check `CLERK_ISSUER_URL` in environment variables. Verify that the token algorithm is `RS256` and that `.well-known/jwks.json` is reachable.

### Failure Mode 4: Redis Cache Connection Down
- **Symptom:** Logs show `[RateLimit] Upstash Redis request error, falling back to memory store`.
- **Diagnosis:** Upstash REST endpoint is unreachable or token expired.
- **Behavior:** The application will **NOT** crash. `api/_cache.js` and `api/_security.js` will seamlessly fall back to local `MEMORY_CACHE` and `RATE_LIMIT_STORE`, preserving app functionality.
