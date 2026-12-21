# Area F — Security, Privacy and Legal

**Rating:** `4 / 10` | **Status:** `VERIFIED` (code & headers read; `npm audit` run; official provider terms checked `[DOCUMENTED]` `2026-12-20`; live Clerk admin/OAuth flow `NOT ANALYSED` in browser).

---

## 1. Plain-English Summary
Server-side authentication and RBAC on `/api/providers` (`401` logged-out `[OBSERVED]`, `publicMetadata.role === 'admin'` via Clerk JWKS/REST) and XSS-safe chat formatting (`chatFormatter.js` without `dangerouslySetInnerHTML`) are well-implemented. **However, commercial launch is currently BLOCKED by four concrete legal/security issues**: (1) **DPDP Act 2023 non-compliance** in `dpdpConsent.js` (analytics/telemetry/AI toggles default to `true` opt-out instead of opt-in), (2) **Commercial licence violations** if deployed publicly using free tiers (`RailRadar` free tier = 500 req/mo **non-commercial only**; `Open-Meteo` free API = **strictly non-commercial**), (3) **CSP `connect-src` mismatch** in `vercel.json:62` omitting `https://*.supabase.co`, and (4) **1 High dependency vulnerability** (`react-router` ReDoS).

---

## 2. Commercial Launch Blockers & Legal Audit (`[OBSERVED]` & `[DOCUMENTED]` 2026-12-20)

| Item | Status | Evidence & Official Rule |
| :--- | :--- | :--- |
| **DPDP Act 2023 Consent (`src/utils/dpdpConsent.js:14-20`)** | **FAIL (Blocker)** | `DEFAULT_CONSENT` sets `emergency_telemetry: true`, `ai_translation: true`, `voice_processing: true` by default — violates opt-in consent requirement `[OBSERVED]` |
| **RailRadar API Commercial Terms** | **BLOCKED for Commercial** | Free tier (`₹0/mo`, `500 req/mo`) is strictly **evaluation/non-commercial**; commercial use requires paid plan (`₹699–₹999+/mo + GST`), no bulk redistribution `[DOCUMENTED]` |
| **Open-Meteo Weather API** | **BLOCKED for Commercial** | Free `api.open-meteo.com` is **strictly non-commercial** (ads, subscriptions, or commercial apps require paid commercial plan or AGPLv3 self-host + CC BY 4.0 attribution) `[DOCUMENTED]` |
| **Travelpayouts Flight API** | **CONDITIONAL** | Commercial affiliate use allowed, **must** block search output pages from crawlers via `robots.txt`, respect `expires_at`, max `200 req/hr/IP` `[DOCUMENTED]` |
| **DataMeet Railways (`gtfs.db` attribution)** | **CONFLICT** | CC0 public domain (~2016 snapshot) `[DOCUMENTED]`. `LegalDisclaimer.jsx:70` cites 2016 DataMeet CC0, while `Home.jsx:473` claims `"Official IR timetable data as of October 2026"` `[OBSERVED]` |
| **CSP `connect-src` (`vercel.json:62`)** | **FAIL** | Omits `https://*.supabase.co`, breaking browser-side `supabaseClient.js` sync in production `[OBSERVED]` |
| **Prod Dependency Vulnerability** | **FAIL (High)** | `react-router` ReDoS (`GHSA-x8j4-g9rr-8j87`) in `npm audit --omit=dev` (`c13` test fails) `[OBSERVED]` |
| **Zero-PII & RBAC** | **PASS (Partial)** | `/api/providers` returns `401` logged-out `[OBSERVED]`; server-side `publicMetadata` check only (`api/_security.js`); no secrets leaked in `chat_local` tests |
