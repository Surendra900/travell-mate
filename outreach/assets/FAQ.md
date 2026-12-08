# TravelMate AI — Candid Product, Data & Compliance FAQ (`/outreach/assets/FAQ.md`)

**Date:** 3 December 2026 | **Audience:** Travel Companies, API Providers, Incubators, Angels, Hiring Teams

---

### 1. Does TravelMate AI have direct access to IRCTC's internal PRS or authorized B2B PSP booking?
**No.** TravelMate AI is a pre-launch discovery and itinerary planning prototype—not an IRCTC Principal Service Provider (PSP) and not a transactional ticket seller. We do **not** scrape IRCTC, ConfirmTkt, or redBus. Live train metadata relies on authorized free/developer-tier API keys (`RailCore`, `RapidAPI IRCTC PNR`, `RailRadar`), fallback rail corridor skeletons rely on static open DataMeet timetables (`raptor_csr.bin`), and booking redirects users cleanly via pre-filled deep links to official portals.

### 2. How accurate is TravelMate's timetable and availability data today?
Transparency depends on the leg source, which is badged directly on every card:
- **Flights (`LIVE_PROVIDER_DATA` / `CACHED_AFFILIATE`):** Queries real airline codes, flight numbers, and INR prices via Skyscanner and Travelpayouts (note: Travelpayouts affiliate quotes compute arrival time from reported flight duration when timestamp fields omit explicit arrival).
- **Trains (`LIVE_PROVIDER_DATA` vs `TIMETABLE`):** Live API endpoints return real route availability within tight free monthly quotas (~56–100 calls/month). Static fallback splits use a pre-indexed DataMeet snapshot (`~2016` era, lacking live weekday run masks), paired with distance-slab class estimates tagged strictly as `ESTIMATE`.
- **Buses (`GTFS_STATIC` vs `HTTP 503`):** On local dev (`http://localhost:5173`), `18` active `India_GTFS` feeds cover major metro and state RTC networks (e.g., APSRTC, TGSRTC, BMTC, DTC, Mumbai BEST, Chennai MTC, Kochi) without bus ticket prices. Without commercial B2B partner keys (`redBus`/`AbhiBus`), uncovered intercity corridors return an honest `HTTP 503` ("unconfigured") rather than inventing fake buses or prices.

### 3. Why don't you predict exact PNR confirmation using a neural network or XGBoost yet?
We implemented an explicit ML calibration gate (`server/ml/calibrationGate.js`) that keeps `mlActive = false` until at least `500` real user-consented PNR outcomes are collected cleanly. Right now `src/utils/pnrPredictor.js` runs a transparent heuristic rule baseline (reflecting June 2025 `8h`/`9:00 PM` charting directives, quota pool type, and historical cancellation curves) badged explicitly as an estimate. No fake training sets are injected.

### 4. What happens if a Leg 1 train or bus is delayed and a traveller misses Leg 2?
Because multi-modal connections stitch together separate operators (`e.g. Indian Railways + IndiGo` or `Train + APSRTC`), each ticket carries an **independent PNR / contract of carriage**. TravelMate enforces strict Minimum Connection Times (`180m` Train->Flight, `90m` Train->Bus / Flight->Ground, `60m` Train->Train), scores delay exceedance risk dynamically, lets users stress-test delays (`+25m/+55m`), and places a statutory warning (`data-testid="unbundled-ticketing-disclaimer"`) clarifying refund and rebooking responsibility.

### 5. What is the status of your GTFS and API terms for commercial use?
All sources are tracked in `docs/DATA_SOURCES.md` and `docs/pipeline/KEY_INVENTORY.md`:
- `India_GTFS` contains `18` active feeds: `7` carry explicit permissive/open licences (`ODbL`, `MIT`, `MIT-0`, `OTD Delhi`), whereas **`11` feeds** (including `apsrtc`, `tgsrtc`, `mtc`, `hyderabad`, `indian-railways`) currently have `licence: null` (`NONE_STATED`). We treat those as internal R&D / prototype demonstration data and **will not redistribute them commercially** without explicit operator permission or switching to commercial B2B feeds.
- Several rail/status free APIs (`RailRadar` non-commercial tier, RapidAPI single-account quotas) carry non-commercial or free-tier limits requiring paid commercial licensing prior to public revenue launch.

### 6. How do you handle passenger privacy under India's DPDP Act 2023?
TravelMate uses a zero-PII client-first storage model for travel passes and passenger master profiles (`localStorage`), exposes a 1-click data purge button on `/privacy`, gates analytics strictly behind explicit user consent (`hasAnalyticsConsent`), and avoids retaining traveler PII inside backend servers.

### 7. Do you have users, revenue, or paying customers?
**No.** TravelMate AI is an unlaunched student engineering prototype built at Amrita Vishwa Vidyapeetham. We report engineering verification (`2,970` automated routing campaign checks, `550` automated tests, live prototype walkthroughs) rather than fabricated traction metrics.
