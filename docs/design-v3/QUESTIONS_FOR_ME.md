# Decisions Required From You Before Implementation

> Per **Rule 2 (Ask, Do Not Assume)**: Before I implement anything beyond your explicit `"approved"` approval, please answer these numbered questions (each has my recommended option first).

---

1. **Production GTFS Hosting vs Serverless Exclusion (`DQ-DEP-01`):**
   - Right now `.vercelignore:13` excludes `data/gtfs/gtfs.db` (`2,318.9 MB`) `[OBSERVED]`, which turns off all STU buses (`12.8M` rows), 2026 GTFS rail calendars, 1-PNR quota extensions, and 2-PNR same-train splits on live Vercel (`travelmate-app-blue.vercel.app`).
   - **Q1: Which hosting architecture do you approve for Phase 4?**
     - **(A — Recommended)** Keep Vercel for the frontend/API proxy, and host `gtfs.db` + the McRAPTOR/ML-CSP routing service on a small persistent Node container (`Fly.io` / `Railway` / `Render`, ~\$5–\$10/mo `~₹450–₹850/mo`).
     - **(B)** Build compact shard files (`<= 80 MB`) ONLY for rail + major hub stops inside Git (loses statewide STU district bus coverage in prod).
     - **(C)** Stay local-only during development and deploy static metadata only (keeps prod inferior to local).

2. **Paid API Upgrade Budget (`10_DATA_AND_PLAN_REQUIREMENTS.md`):**
   - Right now `irctc-pnr-status` (`0/100`), `Skyscanner` (`-5/mo`), `RailCore Free` (`35/day` left, `500/mo`, non-commercial `[DOCUMENTED]`), `RailRadar Free` (`0/day` left today), `AeroDataBox Free` (`400 units`, non-commercial `[DOCUMENTED]`) prevent live commercial fares and seat counts `[OBSERVED]`.
   - **Q2: Which minimum plan upgrade(s) are you ready to fund now?**
     - **(A — Recommended Minimum)** **RailCore Starter (`₹699/mo`, `40,000 req/mo`, commercial OK `[DOCUMENTED]`)** + free **Travelpayouts v3** affiliate discovery + start **redBus SeatSeller (`₹0` API fee, wallet deposit later)** onboarding.
     - **(B)** **RailCore Starter (`₹699/mo`) + RailRadar Developer (`₹999 + GST/mo`)** for automated live rail failover.
     - **(C)** Keep **₹0/mo strictly free/sandbox** for now (`Travelpayouts` cached flights + local GTFS + remaining `RailCore` free dev quota -> **cannot show guaranteed live rail seats/fares reliably after 100 calls/day**).

3. **Treatment of Unpriced Legs (`Bus` GTFS / Unfetched Rail):**
   - GTFS state buses (`APSRTC`, `TGSRTC`, `DTC`, `BMTC`, `Kochi`, `Thiruvananthapuram`) contain reliable timetables but **`0` fare data** (`fare: null`) `[OBSERVED]`. Similarly, when rail quota runs out or live availability fails, `fare = null`.
   - **Q3: When a multimodal journey (`Train+Bus`, `Bus+Flight`, `3+ legs`) has verified times & buffers but is missing fare on 1 leg, what should the Error Firewall do?**
     - **(A — Recommended)** **ALLOW WITH SOFT LABEL (`LABEL EF-FR-002`)**: show the route cleanly with `"Total Fare Incomplete — Check <Mode> Fare on Operator Portal"` and `totalFare = null` (never invent a number).
     - **(B)** **HARD DROP (`DROP`)** any itinerary that does not have a live numeric fare for EVERY single leg (would hide almost all `Train+Bus` and `Bus+Train` routes until SeatSeller API is live).

4. **Treatment of Legacy 2016 `TIMETABLE` (`datameet/railways`) Fallback:**
   - Currently `raptorEngine` falls back to 2016 CC0 static JSON (`TIMETABLE`) whenever GTFS has a gap or `hub` is un-hydrated `[OBSERVED]` (seen in `MAS->JAT BZA/NGP`).
   - **Q4: How should legacy 2016 `TIMETABLE` legs be handled?**
     - **(A — Recommended)** Only allow 2016 `TIMETABLE` in **`train+only` / `train+train` when neither Live API nor 2026 GTFS covers the train**, ALWAYS attach a visible **`SOFT LABEL EF-PR-001`** (`"Static reference timetable — verify live running day & halts"`), and demote below live/2026 GTFS routes.
     - **(B)** **HARD DROP** all 2016 `TIMETABLE` legs completely (reduces recall on older trains missing from 2026 GTFS).

5. **Priority Order of Phase 4 Rollout:**
   - **Q5: Which implementation batch do you approve executing first once `feat/error-firewall-engine` is created?**
     - **(A — Recommended)** **Wave 1 (Zero Paid Cost First):** Fix `.env.local` key clashes & inner Redis caching (stops 13x/search quota burn) -> install Error Firewall front gate (`EF-*` blocks Airport-name/sameTerminal lies, `preferredMode` leakage, synthetic partial sums, missing rollovers) -> fix `ERS != ERN` / terminal naming + `preferredMode` filter -> rollout `train+only` & `train+train` under Shadow Mode first.
     - **(B)** Full rewrite across all 10 mode pairs + `3+ legs` ML-CSP simultaneously (higher risk; slower to reach `50` clean shadow campaigns per mode).

6. **Low-Network Banner Sensitivity (`Screenshot 3`):**
   - **Q6:** After routing + Error Firewall Wave 1 passes gate, should we also inspect and tune the `navigator.connection` threshold in frontend offline detection so stable WiFi/4G PCs never auto-trip Low-Network Mode unnecessarily?
     - **(A — Recommended)** Yes, as an isolated follow-up commit after core routing passes verification.
     - **(B)** Leave current low-network threshold untouched for now.

7. **3+ Legs (`maxTransfers = 2`) Visibility Default:**
   - **Q7:** Once `ML-CSP` builds verified `3+ leg` routes (`Train+Flight+Bus` for corridors like `Kanyakumari -> Shimla`), should `3+ legs` show by default ONLY when 0–1 transfer options are waitlisted/unavailable, or in a dedicated toggle (`maxTransfers = 2`)?
     - **(A — Recommended)** Include in default cascade ONLY when direct & 1-transfer routes are unavailable/unconfirmed/slow (`> 36h`), and always when user selects `2+ Transfers` / `Emergency`.
     - **(B)** Always show top `3+ leg` results alongside 1-transfer results.
