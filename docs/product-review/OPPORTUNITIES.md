# Phase 2 — Prioritized Opportunities (`OPPORTUNITIES.md`)

> **Scoring Formula (Explicit):**
> `Priority Score = (0.35 * Mission_Impact) + (0.25 * Trust_Legal_Safety) + (0.20 * User_Reach_UX) + (0.20 * Feasibility_Speed) - (0.15 * Effort_Cost)`
> Each factor scored `1–10`. Items requiring paid external APIs/data are flagged `[BLOCKED_BY_DATA]`.

---

## 1. Ranked Opportunity Matrix

| Rank | ID | Category | Opportunity (Plain English First) | Score | Data Flag | Dependencies |
| :---: | :---: | :--- | :--- | :---: | :--- | :--- |
| **1** | `OPP-01` | **Fix (Legal)** | Switch `dpdpConsent.js` defaults to strict opt-in (`false`) and align `Home.jsx` vs `LegalDisclaimer.jsx` timetable dates | **7.95** | Clear | None |
| **2** | `OPP-02` | **Fix (Security/CI)** | Upgrade `react-router-dom` (fix High ReDoS), fix `vercel.json` CSP (`*.supabase.co`), fix `v3_error_firewall` timeout, add `.github/workflows/ci.yml`, make `test:mobile` fail on High issues | **7.85** | Clear | Founder approval for `react-router-dom@7` |
| **3** | `OPP-03` | **Fix (Mobile Perf)** | Lazy-load `4.48 MB` `stationsData` on input focus / `/api/trains/station-search` to raise Mobile Lighthouse from `50` to `>=85` | **7.70** | Clear | `StationAutocomplete.jsx` |
| **4** | `OPP-04` | **Fix (Mobile UX/A11y)** | Fix critical missing mobile `<label>` on `/`, 5 contrast failures, and top `232` High mobile touch-target (`>=44px`) & `>=16px` input issues | **7.55** | Clear | `Home.jsx`, `Planner.jsx`, `SafetyMode.jsx` |
| **5** | `OPP-05` | **Fix (AI Honesty)** | Surface visible `errorClass` / offline badge in `TravelMateAiChat.jsx` (remove silent fallback) + fix 3 `heuristicParseQuery` trailing-token/SQL bugs | **7.30** | Clear | None |
| **6** | `OPP-06` | **Fix (E2E/Test Health)** | Repair `[data-testid="planner-from-input"]` drift (`16/35` live browser fails), `2/6` `transport-upgrade` fails, and `280` `launch-check` violations | **7.10** | Clear | None |
| **7** | `OPP-07` | **Foundation (Routing)** | Upgrade `raptorEngine.js` CSR from `Uint16Array` -> `Uint32Array`, remove `<32` & `slice(0,6)` caps, fix cross-hub Pareto, align `featureFlags.js` | **7.00** | Clear | `buildTransitCsrV2.mjs` |
| **8** | `OPP-08` | **New (Infra)** | Deploy persistent Node GTFS/CSR routing host (`2.43 GB` `gtfs.db` + `transit_v2.csr`) + refresh `mumbai` GTFS before `2027-02-15` | **6.85** | `[BLOCKED_BY_DATA]` (Hosting decision) | Persistent host (Railway/Fly/Render) |
| **9** | `OPP-09` | **Stop/Remove** | Remove hardcoded `SAMPLE_OFFLINE_ROUTE` fares in `SafetyMode.jsx:31-62` (or watermark clearly `ILLUSTRATIVE SAMPLE`), and strip dead `VITE_GEMINI_API_KEY` docs | **6.75** | Clear | None |
| **10** | `OPP-10` | **Improvement (Commercial)** | Upgrade `RailRadar` & `Open-Meteo` to commercial plans before public launch + add `robots.txt` disallow for Travelpayouts search pages | **6.60** | `[BLOCKED_BY_DATA]` (Paid plans) | Founder budget approval |
| **11** | `OPP-11` | **New (Data/ML)** | Start structured delay & PNR outcome logging (`001_initial_railway_tables.sql`) while keeping `calibrationGate` (`N >= 50,000`) enforced | **5.90** | `[BLOCKED_BY_DATA]` (Live traffic/outcomes) | Supabase / DB |

---

## 2. Rejected Weak Ideas (Explicitly Excluded)
- **Fake "95% PNR Prediction" marketing badges:** Rejected — violates honesty rules while `N = 0`.
- **Scraping IRCTC / ConfirmTkt / redBus for bus/train fares:** Rejected — illegal / TOS violation (Master Rule 8.5).
- **Caching Travelpayouts pages into public Google-indexed SEO pages:** Rejected — violates Travelpayouts API terms `[DOCUMENTED]`.
