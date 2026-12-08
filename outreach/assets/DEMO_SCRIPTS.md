# TravelMate AI — Demo Video Scripts (`/outreach/assets/DEMO_SCRIPTS.md`)

**Date:** 3 December 2026 | **Rule:** Every spoken sentence reflects verified features currently operational on `https://travelmate-app-blue.vercel.app` and localhost (`India_GTFS` bus demo noted accurately if shown locally).

---

## Script A: Executive Teaser Walkthrough (60–90 Seconds)
*Use for: Cold investor intros, Accelerator forms (3-min cap), LinkedIn pinned video, Recruiter outreach.*

- **[0:00–0:15] Problem & Hook (Screen: `Home` & Waitlist Stats Slide)**  
  "When long-distance Indian trains hit high waitlists during peak travel, portals tell passengers 'No seats available' because rail, air, and bus systems are searched in isolation. I'm Surendra, a Robotics and AI student at Amrita Vishwa Vidyapeetham, and this is TravelMate AI—our working multi-modal route-recovery prototype."

- **[0:15–0:45] Live Multi-Modal Recovery (Screen: `/planner` searching `New Delhi (NDLS)` → `Kanyakumari (CAPE)` on 10 Dec 2026)**  
  "Instead of locking into slow train-only splits, watch what happens when we search Delhi to Kanyakumari—a coastal city without its own airport. TravelMate scans great-circle corridor hubs and pairs an IndiGo flight (`6E 719`) from Delhi to Thiruvananthapuram with an onward rail connection (`Vivek Express 15906`) directly to Kanyakumari. It computes a 3.5 km ground transfer, enforces a 90-minute Flight-to-Rail Minimum Connection Time against a 275-minute safe buffer, and lets you switch coach classes like `SL` to `2A` with live total recalculation (`₹14,051` to `₹14,411`) while tagging exact data provenance."

- **[0:45–1:15] True Mode Diversity + Safety/Offline Proof (Screen: `Hyderabad` → `Visakhapatnam` Filter Bar + `/safety` QR Pass)**  
  "Where bus and flight data exist together—like Hyderabad to Visakhapatnam—it surfaces `Flight + Train`, `Train + Bus`, `Flight + Bus`, and direct options side-by-side with clear unbundled-ticket notices and official portal deep links. Once saved, boarding passes stay strictly offline inside the browser with zero server PII storage and 1-tap `112`/`139` emergency tools. It's a pre-launch prototype with 550+ passing code checks, and we're now looking for live transit API partnerships, student incubation, and builder teams. Link is below—thank you."

---

## Script B: Full Technical & Engineering Walkthrough (3–5 Minutes)
*Use for: CTO technical diligence, Travel-Tech Engineering interviews (`G5`), Deep B2B API evaluations (`G2`).*

- **[0:00–0:35] Context & Scope Honesty**  
  Show `https://travelmate-app-blue.vercel.app` & architecture diagram (`README.md`). Explain problem cleanly (`88%+` digital rail ticketing, crores of auto-cancelled waitlists, siloed apps). Clarify status upfront: working prototype, zero commercial revenue, reliant on open datasets + free-tier developer APIs.
- **[0:35–1:30] Corridor Geometry & Multi-Modal Engine (`multimodalEngine.js` & `raptorEngine.js`)**  
  Run `NDLS -> CAPE` in `/planner`. Explain:  
  1) CSR binary RAPTOR graph (`5,208` rail routes, `417,080` stops) computes split rail paths in `< 15 ms` warm.  
  2) `corridorGeometry.js` blocks bad geographic detours (e.g., rejects Pune on `Delhi -> Chennai`) via detour ratio & cross-track deviation while allowing end-cap airport gateways (`TRV` for `CAPE`).  
  3) Show `FLIGHT + TRAIN` card -> click `View Full Fare & Leg Breakdown` -> toggle `2A` coach (`₹14,051` -> `₹14,411`), noting unsupported train classes (like Sleeper on Vande Bharat/Shatabdi) are explicitly omitted rather than faked.
- **[1:30–2:30] Delay Tolerance & Data Provenance Transparency**  
  Click `Test +Delay` (`DelayContingencySimulator`) to show `+25m` vs `+55m` buffer impact and read the `Statutory Notice: Unbundled Multi-Ticket Connection (Separate PNRs)`. Explain why provenance badges distinguish `LIVE_API`, `CACHED_AFFILIATE`, `TIMETABLE`, `GTFS_STATIC`, and `ESTIMATE`.
- **[2:30–3:20] Provider Failover & Local `India_GTFS` Integration (`api/_providers.js`)**  
  Show `Hyderabad -> Visakhapatnam` locally (`http://localhost:5173/planner`) demonstrating APSRTC/TGSRTC bus legs (`Train + Bus`, `Flight + Bus`) cleanly flagging unpriced GTFS bus fares (`+ Bus fare on RTC portal`) rather than inventing ₹0 or fake prices, and explain failover (`RailCore -> RapidAPI IRCTC -> RailRadar` and `Skyscanner -> Travelpayouts -> AeroDataBox`) cached via Upstash Redis. Explain honestly why hosted `/api/buses/search` returns HTTP `503` without B2B partner credentials.
- **[3:20–4:15] Resilience, Accessibility & Engineering Verification**  
  Briefly open `/safety`, `/saved` (Offline QR pass), and 14-language AI query bar (`NaturalLanguageQueryInput`). Wrap with empirical verification: `2,970` campaign scenarios (`0` failures), `107` blind audit checks, WCAG 2.1 AA contrast compliance, and immediate roadmap (live B2B bus & commercial rail availability upgrades).
