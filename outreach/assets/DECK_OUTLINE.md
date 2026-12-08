# TravelMate AI — Investor & Partner Pitch Deck Outline (`/outreach/assets/DECK_OUTLINE.md`)

**Date:** 3 December 2026 | **Format Spec:** 9 Slides · Clean light background (`#FFFFFF` / `#F8FAFC`), deep slate text (`#111827`), verified transit green (`#15803D`), **zero gradients**, real screenshots only, **`.pptx` build withheld unless requested**.

---

## Slide 1: Title & Positioning
- **Headline:** TravelMate AI — Multi-Modal Route Recovery for Indian Transit Corridors
- **Subtitle:** Combining Train, Flight, and Bus segments with deterministic transfer buffers when direct trains are waitlisted
- **Meta:** Live Working Prototype (`https://travelmate-app-blue.vercel.app`) · Built at Amrita Vishwa Vidyapeetham (B.Tech Robotics & AI) · 3 December 2026
- **Visual:** Clean product hero header / light badge + live home screenshot (`outputs/screenshots/home.png`).

## Slide 2: The Problem (Siloed Waitlist Dead-Ends)
- **Key Points:**
  - `88%–89%` of Indian Railways reserved tickets (`~57.9 crore` in FY 2025–26 per PIB / Ministry of Railways) are booked online.
  - Over `12.8 crore` waitlisted tickets were cancelled between 2021 and January 2024 (`5.26 crore` in 2023 alone, RTI data reported by *Business Standard* and *The Hindu*).
  - Single-mode booking portals show a dead end on waitlisted routes (`e.g. WL 80+` on trunk corridors) instead of discovering feasible feeder Train/Bus -> Airport/Junction transfers.
- **Visual:** Clean 3-column problem card comparing Train-only silo vs Multi-modal gateway corridor.

## Slide 3: The Solution (Multi-Modal Recovery Engine)
- **Key Points:**
  - Automatically searches `Train + Flight`, `Flight + Train`, `Train + Bus`, `Bus + Train`, `Flight + Bus`, `Bus + Flight`, `Train + Train`, `Flight + Flight`, `Bus + Bus`, and direct single-mode services.
  - Supports corridors lacking local airports by pairing nearest gateway airports (`<= 240 km`) with rail or bus connections (e.g., `New Delhi -> Thiruvananthapuram Flight + TVC -> Kanyakumari Train`).
  - Interactive coach/cabin selectors (`SL, 3E, 3A, 2A, 1A, CC, EC, 2S`) restrict unavailable classes accurately and recalculate multi-passenger totals.
- **Visual:** Annotated card screenshot (`verify-ndls-cape-card.png` / `outputs/screenshots/planner_results.png`).

## Slide 4: Product Screenshots (Live Prototype Today)
- **4-Panel Clean Grid (Real Captures Only):**
  1. **Home & Natural Language Query:** `outputs/screenshots/home.png` (14-language voice/text search)
  2. **Multi-Modal Discovery & Filters:** `outputs/screenshots/planner_results.png` + `verify-ndls-cape-card.png` (Coach tiles & `Safe Buffer` badge)
  3. **Tatkal Countdown Desk:** `outputs/screenshots/tatkal_desk.png` (10:00 AM AC / 11:00 AM Non-AC IST timers)
  4. **Offline Pass & Safety Hub:** `outputs/screenshots/safety_hub.png` (Client-side QR boarding pass & `112`/`139` SOS tools)

## Slide 5: How It Works (Architecture & Guardrails)
- **4 Technical Layers:**
  1. **Routing Graph:** CSR binary RAPTOR (`5,208` trains, `417,080` stops) + `147` canonical Indian airports + local `India_GTFS` SQLite (`18` active feeds, `315k+` trips).
  2. **Corridor & MCT Geometry:** Spherical detour ratio & cross-track bounds block geographic backtracking (`e.g. Pune excluded on Delhi -> Chennai`); enforces mode-pair MCT (`180m` Train->Flight, `90m` Flight->Ground/Train->Bus, `60m` Train->Train).
  3. **Provider Failover:** Ordered adapter pools (`RailCore -> RapidAPI IRCTC -> RailRadar`; `Skyscanner -> Travelpayouts -> AeroDataBox`) with Upstash Redis caching.
  4. **Honest Provenance:** Badges `LIVE_PROVIDER_DATA`, `CACHED_AFFILIATE`, `TIMETABLE`, `GTFS_STATIC`, or `ESTIMATE` alongside separate-PNR disclaimers.

## Slide 6: Indian Transit Market Context (Sourced Facts)
*All figures cited strictly from public official disclosures & industry reports checked 3 December 2026:*
- **Rail Digital Scale:** ~`57.90 crore` online reserved rail tickets booked between June 2025 and June 2026 (`~88–89%` online share, PIB / Ministry of Railways). Single-day IRCTC bookings surpass `20 lakh` tickets in peak windows.
- **Domestic Air Scale:** `167.4 million` domestic air passengers in FY 2026 across `163–166` operational airports (Ministry of Civil Aviation / DGCA / ICRA 2026 updates).
- **Intercity Bus Scale:** Private intercity buses carried `147.19 million` passengers (`+24%` YoY) in H2 FY26 (`Oct 2025 – Mar 2026`) generating `₹142.16 billion` GTV across `6,800+` organized private operators, with `64%` of routes spanning `>250 km` (redBus *India BusTrack* report).
- **The Gap:** High growth across rail, regional air (UDAN), and AC intercity buses happens on isolated platforms without an open cross-mode fallback layer.

## Slide 7: Current Status & Verification (No Unverified Traction)
- **Prototype Stage:** Deployed web prototype (`https://travelmate-app-blue.vercel.app`); **0 paying users, 0 commercial contracts, pre-revenue**.
- **Verified Engineering Benchmarks (2–3 Dec 2026):**
  - `2,970 / 2,970` route-engine campaign tests passed (`0` failures, `p50: 0.76 ms` latency).
  - `107 / 107` blind verification scenarios passed (`0` failures).
  - `550 / 552` automated suite tests passed (all functional, WCAG 2.1 AA contrast, security secret-scan, and regression gates passing; `1` open pre-existing dependency advisory in `react-router-dom`).
  - Zero-PII client-side storage aligned with DPDP Act 2023.

## Slide 8: Near-Term Roadmap & Licensing Plan
- **Phase 1 (Weeks 1–2):** Fix CSP console warning, publish 75s product video, custom domain + email, apply for startup API & cloud credits.
- **Phase 2 (Months 1–3):** Replace free-tier rail/flight quota caps & `NONE_STATED` GTFS gaps via official commercial partner APIs (`redBus` SeatSeller/AbhiBus, Travelpayouts/NDC flights, authorized rail PSP/partner APIs).
- **Phase 3 (Months 3–6):** Opt-in PNR outcome dataset (`>= 500` consented outcomes needed before activating calibrated confirmation prediction in `calibrationGate.js`), B2B white-label widget pilots, DPIIT Startup India registration.

## Slide 9: Founder & What We Need Now
- **Founder:**
  - **Surendra G** — B.Tech Robotics & AI, Amrita Vishwa Vidyapeetham (Routing algorithms, API failover architecture, UI/UX accessibility & offline PWA, automated verification)
- **The Ask (Select per Audience):**
  - **Data & Cloud Partners (`G2`):** Sandbox/startup API credits (rail availability, intercity bus B2B, cloud hosting/cache).
  - **OTAs & Mobility Companies (`G1`/`G5`):** Sandbox pilot integration or engineering/AI internship evaluation.
  - **Incubators, Grants & Angels (`G3`/`G4`):** Mentorship, DPIIT/TBI onboarding, non-dilutive student prototyping grants, or small pre-seed support post-company registration.
