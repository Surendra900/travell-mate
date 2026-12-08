# TravelMate AI — First-5-Minute Readiness Audit (`/docs/growth/READINESS.md`)

**Audit Date:** 3 December 2026 | **Auditor:** Growth Lead (`00`, `90`, `93`, `94`)  
**Rule Check:** Observed directly against repository files, test outputs, `/docs/launch/*`, and live browser inspection of `https://travelmate-app-blue.vercel.app` (`390x844` mobile & desktop).

---

## 1. Snapshot of What Works Today (Truthful Baseline)
- **Live Hosted App:** Deployed on Vercel Production at `https://travelmate-app-blue.vercel.app` (`/`, `/planner`, `/safety`, `/saved`, `/privacy`, `/terms`, `/disclaimer`, `/cookies`). All 7 checked routes loaded with zero horizontal overflow on a `390x844` mobile viewport.
- **Core Capabilities Live in Code:**
  - Multi-modal route discovery engine (`server/services/multimodalEngine.js`) synthesizing `Train + Train`, `Train + Flight`, `Flight + Train`, `Train + Bus`, `Bus + Train`, `Flight + Bus`, `Bus + Flight`, `Flight + Flight`, `Bus + Bus`, and direct single-mode options when backing API or timetable data exists.
  - Local CSR timetable graph (`shared/data/raptor_csr.bin`: 5,208 trains, 417,080 stops across DataMeet snapshot) paired with real corridor geometry (`validateCorridorHub`) and deterministic Minimum Connection Time (`MCT`) transfer validation (`Train->Train >= 60m`, `Train->Bus >= 90m`, `Train->Flight >= 180m`, `Flight->Ground >= 90m`).
  - Live/cached provider failover across `RailCore`, `RapidAPI IRCTC PNR Status`, `RailRadar`, `Skyscanner`, `Travelpayouts (Aviasales)`, `AeroDataBox`, and `Open-Meteo` weather, backed by Upstash Redis caching.
  - Interactive 8-class Indian Railways coach selector (`SL`, `3E`, `3A`, `2A`, `1A`, `CC`, `EC`, `2S`) restricting unavailable classes per train category (`e.g., CC/EC` on Vande Bharat/Shatabdi, `3A/2A/1A` on Rajdhani) and tagging slab calculations as `ESTIMATE` unless live API fare is supplied.
  - Offline PWA support, QR digital boarding passes (client-side only; zero server PII under DPDP Act 2023), Tatkal dual-window IST countdowns, 1-tap `112`/`139`/`108` SOS links, and 14-language UI support.
- **Verified Empirical Engineering Numbers (Check Date: 2 Dec 2026):**
  - **2,970 / 2,970** route-engine campaign scenarios passed (`50` consecutive clean iterations, `0` failures, `p50: 0.76 ms` via `tests/campaign/runCampaign.mjs`).
  - **107 / 107** blind audit scenarios passed (`0` failures via `tests/campaign/independentAudit.mjs`).
  - **550 / 552** automated Node tests passed across `33` suites (`0` WCAG 2.1 AA color-contrast violations on `/home` & `/planner`, `0` leaked secrets across `855` scanned files). *The 2 failed checks are in `tests/c13_dependency_vulnerabilities.test.mjs` due to 1 pre-existing high-severity npm dependency advisory (`react-router-dom` semver upgrade).*

---

## 2. What Is Missing or Broken in the First 5 Minutes (Ordered Priority Checklist)

Fix these items **strictly in order** before sending high-priority investor, accelerator, or B2B partnership emails.

| Order | Item | Current Observed Status | Impact on External Reviewer | Concrete Fix Required |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Console CSP Error on Live Vercel App** | **BROKEN (`2` console errors)** — Deployed `https://travelmate-app-blue.vercel.app` logs CSP blocks for `https://*.supabase.co/rest/v1/saved_plans...` because `vercel.json` `connect-src` omits Supabase and the Supabase instance in `.env.local` is unreachable. | Technical diligence / CTOs opening DevTools see red console errors immediately. | Disable unused client Supabase fetch when not configured (use Zero-ID LocalStorage cleanly) OR reactivate Supabase and add `https://*.supabase.co` to `vercel.json` CSP. |
| **2** | **Outdated URLs & Stale Test Badges in `README.md` & `index.html`** | **STALE** — `README.md` & `index.html` point `canonical`, `og:url`, and badges to `https://travelmate-ai-flowzint.vercel.app` instead of `https://travelmate-app-blue.vercel.app`; `index.html` line 10 still has `GSC_VERIFICATION_TOKEN`; `fix/keys-gtfs-pipeline` updates are not yet merged to GitHub `main`. | Investors/hiring managers clicking the README URL hit an old build or outdated numbers (`459` vs `550+` / new multi-modal cards). | Merge/push latest tested branch to GitHub `main`, update `README.md` & `index.html` canonical URLs + badges to `travelmate-app-blue.vercel.app` (or your custom domain), and verify clean repository screenshots. |
| **3** | **Short 60–90s Demo Video Missing** | **MISSING** — `README.md` has a 4–5 min BuildX Google Drive link and an unfilled `[Optional placeholder]` secondary pitch link, but zero fast `60–90s` teaser. | Angels, accelerators, and recruiters rarely watch a 5-minute Google Drive file cold; they give ~60 seconds. | Record a tight `75-second` Loom / unlisted YouTube walkthrough showing `NDLS -> CAPE` finding `Flight + Train`, live class switch (`SL -> 2A`), and `Hyderabad -> Visakhapatnam` multi-modal filters (script provided in `/outreach/assets/DEMO_SCRIPTS.md`). |
| **4** | **Custom Domain, Domain Email & Landing "Request a Pilot" Entry** | **MISSING** — Uses `.vercel.app` subdomain and no business domain email (`founder@<domain>`); only footer Contact modal exists rather than a clear landing-page partner pilot CTA. | Cold emails from personal `@gmail.com` trigger lower reply rates and look hobby-grade to travel companies and B2B API desks. | Purchase an affordable `.in` or `.co.in` domain, set up Google Workspace / Zoho Mail (`MX`, `SPF`, `DKIM`, `DMARC`), point domain to Vercel, and add a crisp B2B Pilot section/form. |
| **5** | **Hosted `India_GTFS` Bus Gap (`HTTP 503` on Vercel)** | **PARTIAL (Local Only)** — `2.3 GB` `gtfs.db` (18 feeds, 315k+ trips) runs locally at `http://localhost:5173`, but `.vercelignore` excludes `data/gtfs` from serverless deployment, so hosted `/api/buses/search` returns `503`. | A remote reviewer searching a Hyderabad–Vijayawada bus on the live URL sees `"Bus provider unconfigured"` unless informed or connected to remote DB/API. | Either extract a compact (`< 25 MB`) intercity STU GTFS subset (APSRTC/TGSRTC) into an external database (Turso/Neon) OR state clearly in demos that bus integration awaits commercial B2B API keys (`redBus` / `AbhiBus`). |
| **6** | **Legal Entity Naming Mismatch & Terms Review** | **FLAGGED** — `src/pages/PrivacyPolicy.jsx:43` calls the operator `"TravelMate Technologies (Hyderabad, Telangana, India)"`, even though company registration/DPIIT status is unconfirmed and active `India_GTFS` contains 11 `NONE_STATED` licence feeds. | Incubator compliance & corporate legal teams flag mismatched entity claims and unverified third-party data licences. | Update `PrivacyPolicy.jsx` & `TermsOfService.jsx` to accurately state student/sole-proprietor status until registered, and complete `/docs/growth/LEGAL_AND_RISK_CHECKLIST.md` steps. |
| **7** | **In-App Team & Origin Bio Page Missing** | **MISSING IN UI** — No `/team` or `/about` route inside the deployed web app; builder attribution lives only at the bottom of `README.md`. | Hiring managers and grant reviewers visiting the live app want quick founder backgrounds, college proof, and direct LinkedIn/GitHub links. | Add a clean `/about` or builder bio strip linking `Surendra G`, Amrita Vishwa Vidyapeetham affiliation (once college naming rules checked per Risk Flag #1), and GitHub/LinkedIn. |
| **8** | **Open Production Dependency Vulnerability (`c13`)** | **OPEN** — `tests/c13_dependency_vulnerabilities.test.mjs` reports 1 high vulnerability (`react-router-dom` advisory requiring `v7` migration). | Enterprise security scanners (`npm audit`) flag 1 high vulnerability during partner vendor review. | Plan controlled upgrade from `react-router-dom v6 -> v7` during post-hackathon hardening sprint. |

---

## 3. Existing `/docs/launch/` Pre-Launch Status Cross-Check
Verified against `docs/launch/LAUNCH_AUDIT.md` & `LAUNCH_DAY_CHECKLIST.md`:
- **Already Completed:** HTTPS/HSTS headers (`vercel.json`), mobile `390px` horizontal overflow fixes, `/api/contact` backend route, Privacy/Terms/Disclaimer/Cookies pages, `1200x630` `public/og-image.jpg` created, Upstash Redis synced to Vercel.
- **Still Pending Operator Action (`NEEDS FOUNDER`):** Custom domain DNS (`A`/`CNAME`), authenticated email (`SPF`/`DKIM`/`DMARC`), Google Search Console verification token replacement in `index.html`, GA4 Measurement ID setup, and merging latest work to `main`.
