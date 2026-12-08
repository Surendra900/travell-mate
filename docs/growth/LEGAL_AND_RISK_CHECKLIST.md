# TravelMate AI — Legal, Licensing, IP & Compliance Brief (Phase P7)

**Prepared by:** Fact-Checker & Compliance Reviewer (`94`) & Partnerships Specialist (`93`)  
**Verification Date:** `2026-12-03`  
**Disclaimer:** *Educational engineering & startup compliance checklist, not formal legal counsel. Review incorporation, IP agreements, and commercial contracts with an advocate/CS or Amrita TBI mentor before signing or monetizing.*

---

## 1. University IP & Branding Rules (`Amrita Vishwa Vidyapeetham`)

Before registering an entity, raising money, or listing university names on public pitch decks:
- [ ] **Check Student IP Assignment Policy:** Review Amrita's Student Handbook and consult **Amrita TBI** (`https://www.amritatbi.com` / `info@amritatbi.com`) + your Campus IIC SPOC on whether personal code written on personal laptops outside sponsored lab grants belongs 100% to you/your team. Document cleanly if no university lab GPUs, paid campus datasets, or funded grant hardware were used.
- [ ] **Do NOT Imply Official University Endorsement:** Always describe yourself accurately as *"built by a B.Tech Robotics & AI student at Amrita Vishwa Vidyapeetham"*—never claim *"Amrita official product"* or use the university crest/logo in pitch decks or the footer without written permission.
- [ ] **Solo IP & Contributor Clarity:** Confirm sole-builder authorship cleanly before applying to Campus Fund, gradCapital, or incorporating a company, and maintain clean Git commit attribution if any collaborators join later.

---

## 2. API, Dataset & Rail Terms-of-Service Risks Found in Repository

Cross-checked against [DATA_SOURCES.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/DATA_SOURCES.md) and [ENV_PROPOSED_CHANGES.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/pipeline/ENV_PROPOSED_CHANGES.md):

| Data Source / Provider | Current State Observed | Risk | Required Mitigation Before Launch / Scale |
| :--- | :--- | :--- | :--- |
| **RapidAPI Multi-Account Keys** | Repo inventory notes second RapidAPI account key (`***e15f` AeroDataBox vs `***602a` primary) | Account suspension under RapidAPI single-user multi-account anti-abuse rules | Consolidate onto one workspace account or move AeroDataBox directly via [aerodatabox.com/contact](https://aerodatabox.com/contact) (`T31`, `T33`). |
| **RailRadar** | Free non-commercial key `***60ba` capped at `100 calls/month` | Exceeding free non-commercial terms or hitting instant exhaustion during public traffic | Contact `contact@railradar.in` (`T30`) for student sandbox or paid commercial tier before opening to external users. |
| **Open-Meteo** | Free tier active in hub weather buffer | Free API is non-commercial; commercial app launch violates license | Upgrade to `customer-api` commercial plan via `info@open-meteo.com` (`T36`) before revenue/commercial pilot. |
| **`India_GTFS` (`11` `NONE_STATED` feeds)** | `7` feeds have explicit ODbL/MIT/MIT-0/OTD terms; `11` (`apsrtc`, `tgsrtc`, `mtc`, `hyderabad`, `indian-railways`, etc.) carry `NONE_STATED` | Commercial redistribution of unattributed public-sector operator tables without permission | Keep unattributed feeds out of paid commercial bundles unless cleared upstream via `reclaimchennai/India_GTFS` (`T37`) or official STU permission; keep the `3` expired quarantined feeds disabled. |
| **IRCTC & No-Scraping Rule** | No IRCTC PSP license today; app links out to booking portals | Unauthorized automated access/scraping of IRCTC, ConfirmTkt, or redBus carries severe legal/CFAA/IT Act liability | Maintain strict zero-scraping policy. Obtain official **IRCTC PSP / Agent Interface** onboarding (`T24`) only after Indian company incorporation, security audit, and deposit. |
| **Unbundled Connecting PNRs** | Split `Train+Bus` / `Flight+Train` recommendations do not guarantee misconnection protection | Consumer liability confusion if a passenger misses a connection | Keep prominent `Estimate: verify on portal` labels and clear disclaimer banner (`TermsOfService.jsx` / `Disclaimer.jsx`) explaining independent booking portals. |

---

## 3. Entity Registration, DPIIT Startup India & Trademark Clearance

1. **Fix Premature Entity Name (`P1` Finding #6):** [PrivacyPolicy.jsx](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/src/pages/PrivacyPolicy.jsx) currently names `"TravelMate Technologies (Hyderabad, Telangana, India)"`. Until you legally incorporate, change this to *"TravelMate AI (Early-Stage Student Prototype, maintained by Surendra G)"* so you do not misrepresent an unregistered project as an active corporate entity.
2. **Choosing Entity Structure & DPIIT Startup India (`https://www.startupindia.gov.in`):**
   - Verified eligibility rules: **DPIIT Startup India** (applied via **National Single Window System — NSWS**) is ONLY available to a registered **Private Limited Company**, **Limited Liability Partnership (LLP)**, **Registered Partnership Firm**, or Cooperative Society (`< 10` years standard / `< 20` years DeepTech; annual turnover `< ₹200 Cr` standard / `< ₹300 Cr` DeepTech). **Unregistered student projects and Sole Proprietorships are NOT eligible.**
   - **Action timing:** Stay pre-incorporation during Week 1–2 validation (`Amrita TBI` review + API outreach); incorporate as `Private Limited` (preferred by Campus Fund, 100X.VC, Antler, Accel) or `LLP` only once committed to commercial launch or investor/SISFS intake.
   - **DPIIT Perks Worth Having:** Official recognition grants fast-track patent/trademark examination and a **50% rebate on official trademark filing fees**, plus eligibility for **SISFS** (`seedfund.startupindia.gov.in`).
3. **Trademark Conflict Check (`https://ipindia.gov.in` / `tmrsearch.ipindia.gov.in`) — Do THIS Early:**
   - `"TravelMate"` is widely used globally (including hardware/consumer brands like Acer TravelMate laptops and travel accessories/agencies).
   - **Before buying a final brand domain or spending ₹15k+ on incorporation:** Run a free wordmark & phonetic search on `tmrsearch.ipindia.gov.in` across **Class 9** (software/apps), **Class 39** (travel arrangement/transport), and **Class 42** (SaaS/software engineering). Discuss adding a distinctive modifier or brand variation (e.g., *YatraRoute*, *RailBridge*, *TravelMate AI* check) with Amrita TBI's IP desk if Class 39/42 marks block `"TravelMate"`.

---

## 4. India DPDP Act 2023 & Telemetry Hygiene

Verified against **MeitY (`meity.gov.in`)** Digital Personal Data Protection Act, 2023 principles:
- [ ] **Maintain Zero-PII Architecture Wherever Possible:** Currently `api/recovery.js` runs stateless search without storing passenger names, Aadhaar/PAN, phone numbers, or PNR credentials server-side (`saved_plans` stays local or anonymous). Keeping zero PII keeps DPDP Data Fiduciary overhead tiny during your prototype phase.
- [ ] **Fix Live Browser Console CSP Error (`P1` Finding #1):** Today visiting `https://travelmate-app-blue.vercel.app` fires CSP console errors trying to reach `supabase.co/rest/v1/saved_plans` while `vercel.json` blocks `supabase.co`. Resolve this cleanly so security headers (`CSP`) match actual runtime code.
- [ ] **Before Launching User Accounts (`Clerk` / `Supabase`) or Collecting Pilot Emails:**
  1. Display an itemized, un-bundled consent notice explaining *what* data is collected (e.g., email for pilot updates or saved itineraries) and *why*.
  2. Provide a working **"Delete My Data / Withdraw Consent"** flow and contact email for your Grievance Officer inside `/privacy`.
  3. Update [PrivacyPolicy.jsx](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/src/pages/PrivacyPolicy.jsx) `Last Updated` date whenever data flows change.
