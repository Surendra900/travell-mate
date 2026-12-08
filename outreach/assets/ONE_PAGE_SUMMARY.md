# TravelMate AI — Executive One-Page Summary (`/outreach/assets/ONE_PAGE_SUMMARY.md`)

**Prepared:** 3 December 2026 | **Live Demo:** `https://travelmate-app-blue.vercel.app` | **Repo:** `https://github.com/Surendra900/travell-mate`

---

## 1. The Problem
- **Waitlist Bottlenecks at Scale:** Roughly `88%–89%` of Indian Railways reserved tickets (~`57.9` crore online tickets in FY 2025–26 per Ministry of Railways/PIB disclosures) are booked digitally. RTI data cited by *Business Standard* and *The Hindu* recorded `12.8+ crore` cancelled waitlisted tickets between 2021 and January 2024 (`5.26 crore` in 2023 alone).
- **Siloed Search Experiences:** Rail apps only show trains, flight aggregators only show airports, and bus portals only show road routes. Travellers facing high waitlists on trunk routes like `Delhi -> Kanyakumari` or `Patna -> Bengaluru` are not automatically shown feasible 2-leg routes combining rail/bus feeder legs with regional airport hubs.
- **Unprotected Connection Guesswork:** Travellers stitching together two tickets manually often underestimate city road transfer times, airport check-in cutoffs, or delay buffers.

## 2. The Solution: TravelMate AI
TravelMate AI is a multi-modal route discovery and disruption-recovery web app built to find viable paths forward across **Train + Flight**, **Flight + Train**, **Train + Bus**, **Bus + Train**, **Flight + Bus**, **Bus + Flight**, **Train + Train**, **Flight + Flight**, **Bus + Bus**, and direct legs when direct seats are waitlisted or unavailable.

## 3. How It Works (Verified Technical Stack)
- **Multi-Modal Routing & Corridor Geometry:** A custom CSR binary RAPTOR graph (`5,208` rail routes / `417,080` stops) paired with `147` canonical Indian airports (`shared/data/airports.json`) and local `India_GTFS` SQLite schedules (`18` active feeds locally covering APSRTC, TGSRTC, BMTC, DTC, Mumbai BEST, Chennai MTC, Kochi, and suburban networks) identifies intermediate hubs within strict great-circle detour bounds.
- **Deterministic Buffer & Risk Engine:** Enforces mode-pair Minimum Connection Times (`180m` Train->Flight, `150m` Bus->Flight, `90m` Train->Bus & Flight->Ground, `60m` Train->Train), accounts for cross-terminal city distances (`<= 45 km`), simulates arrival-delay shock (`+25m/+55m`), and outputs explicit unbundled separate-PNR disclaimers.
- **Coach Class & Provenance Transparency:** Supports all 8 Indian Railways classes (`SL, 3E, 3A, 2A, 1A, CC, EC, 2S`) gated by train category and marks every leg cleanly as `LIVE_PROVIDER_DATA`, `CACHED_AFFILIATE`, `TIMETABLE`, `GTFS_STATIC`, or `ESTIMATE`—never fabricating live availability.
- **Client-Side Privacy & Low-Bandwidth Design:** React 18 + Vite PWA storing itineraries and QR digital passes strictly locally (DPDP Act 2023 design) with 14-language voice/chat parsing.

## 4. Current Status & Honest Metrics (3 December 2026)
- **Stage:** Working deployed prototype (pre-launch; **0 external paying customers, 0 revenue, 0 live commercial ticketing integrations**).
- **Verification:** `2,970 / 2,970` randomized + golden routing scenarios passing (`p50: 0.76 ms`), `107 / 107` blind audit scenarios passing, `550 / 552` unit/UI/security/a11y tests passing (pre-existing 1 dependency advisory in `react-router-dom`), `0` leaked secrets across `855` files.
- **Data Sources Today:** `RailCore`, `RapidAPI IRCTC PNR`, `RailRadar`, `Skyscanner`, `Travelpayouts`, `AeroDataBox`, `Delhi OTD`, `Open-Meteo`, DataMeet railway snapshots, MWGG airports, and `reclaimchennai/India_GTFS` (`11` feeds flagged `NONE_STATED` awaiting operator licence clarity before commercial redistribution).

## 5. What We Are Looking For
1. **Transit Data & API Partnerships (`G2`):** Expanded sandbox/startup API quotas for live Indian rail availability and commercial B2B intercity bus APIs (since hosted demo currently lacks paid bus inventory).
2. **OTAs & Mobility Pilots / Internships (`G1`, `G5`):** Product pilots with travel aggregators or engineering/robotics/AI mobility teams evaluating practical graph routing & failover design.
3. **Student Incubation & Grants (`G3`):** College TBI support, DPIIT/Startup India guidance, non-dilutive student grants, and cloud credits.

## 6. Contact & Founder
- **Founder:** Surendra G (B.Tech Robotics & AI, Amrita Vishwa Vidyapeetham — Architecture, Routing, Backend Failover, UI/UX & PWA)
- **GitHub:** `https://github.com/Surendra900/travell-mate` | **Live Prototype:** `https://travelmate-app-blue.vercel.app`
- **Contact Route:** Direct contact form inside footer on live demo (custom domain email & LinkedIn links added post-setup).
