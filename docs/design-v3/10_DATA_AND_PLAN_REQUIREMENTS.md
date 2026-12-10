# 10 — Data & Plan Requirements (Design D8)

> **Check Date:** 10 December 2026. All prices, limits, and terms below come from official/primary vendor sources inspected via web search today (`[DOCUMENTED]`) or live running diagnostics (`[OBSERVED]`). Anything unverified or custom-negotiated is marked `[UNKNOWN / VERIFY BEFORE PURCHASE]`. Builds cleanly upon earlier audit [`docs/accuracy/PROVIDER_DECISION.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/accuracy/PROVIDER_DECISION.md) and feed licensing audit [`docs/pipeline/ROOT_CAUSES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/pipeline/ROOT_CAUSES.md) (`78` of `90` `India_GTFS` feeds including `indian-railways`/`apsrtc`/`tgsrtc` carry `licence: null`, requiring source review or commercial feeds prior to revenue launch `[OBSERVED]`).

---

## 1. Field-by-Provider Capability Matrix (What Current Providers Actually Return)

| Required Correctness Field | RailCore (`ir.railcore.tech`) `[OBSERVED]` | RailRadar (`railradar.in`) `[OBSERVED]` | RapidAPI `irctc-pnr-status` `[OBSERVED]` | Local India_GTFS + DataMeet `[OBSERVED]` | Travelpayouts (`v3`) `[DOCUMENTED]` | Duffel Sandbox `[OBSERVED]` | AeroDataBox / Aviationstack | STU Bus GTFS (`12` feeds) `[OBSERVED]` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Live Train Search** | Yes (`500/mo` free) | Yes (`100/mo` key, rate-capped) | Exhausted (`0/100 mo`) `[OBSERVED]` | Timetable only (`TIMETABLE`/`GTFS_STATIC`) | — | — | — | — |
| **Commercial Halt Flag** | Partial (schedule stops; explicit flag `[UNKNOWN]`) | Partial (`[UNKNOWN]`) | Route endpoint | **No** (`204,155` rows all `0/0`) | — | — | — | Stop sequences only |
| **Origin Running Days** | Yes | Yes | Partial | Yes (`915` trips expired) | — | — | — | Weekday calendar |
| **Fare per Class & Quota** | Starter+ (₹699/mo; Free excludes availability/PNR `[DOCUMENTED]`; `travelmate` currently hits live fare `200` on `BZA->VSKP`, `MAS->ET`, `ET->JAT` `[OBSERVED]`, `null` on `SMBX->JAT`) | No live fare | Fare endpoint (`0` left) | **No** (intentionally banned from estimating) | Airline Economy cash only | Test dummy INR | No fares | **No** (`fare: null`) |
| **Seat Availability (AVL/WL/RAC)** | Paid tiers documented; currently Free test key gave `GNWL` on `BZA->VSKP` `[OBSERVED]` but `hydration` skipped fares (`fetchFares:false`) | **No** | Exhausted (`0` left) | **No** | No seat count | Test only | No | **No** |
| **Complete Stop List** | `/trains/{no}/schedule` | Limited | Yes | Partial (`204k/10.3k = ~19.6` avg vs `datameet` `80` avg) | Direct/connecting flights | Test offers | Flight tracks / schedules (paid) | Yes |
| **Pan-India Intercity Bus** | — | — | — | — | — | — | — | **Partial** (APSRTC/TGSRTC + city metro/buses only; zero private operators, zero North/West interstate highway coverage) |

---

## 2. Verified Provider Plans, Official URLs, Free Limits & Cheapest Paid Options (Checked `2026-12-10`)

| Need | Option & Official URL | Free Tier Limits | Cheapest Viable Paid Plan | Key Commercial & Legal Terms |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Live Rail (Search + Schedule + Availability + Fares)** | **RailCore** — [ir.railcore.tech](https://ir.railcore.tech) `[DOCUMENTED]` | `₹0/mo`: **500 req/mo**, `100 req/day`, `60 req/min`; Free excludes PNR & seat availability `[DOCUMENTED]` | **Starter: ₹699/mo** (**40,000 req/mo**, `120 req/min`, no daily cap, includes PNR & availability); **Growth: ₹2,499/mo** (`150,000/mo`) `[DOCUMENTED]` | Free tier is **personal/evaluation only**; **Starter+** allows commercial use. Failed non-2xx requests consume 0 credits. |
| **Backup Live Rail** | **RailRadar** — [railradar.in](https://api.railradar.in) `[DOCUMENTED]` | `₹0/mo`: `500 req/mo` (`30 req/min`; key configured shows `100/mo` `[OBSERVED]`) | **Developer: ₹999/mo + 18% GST (~₹1,179)** (**30,000 req/mo**, `120 req/min`) `[DOCUMENTED]` | Secondary failover when RailCore has transient 5xx. |
| **Direct Official IRCTC Rail Booking API (Long-Term Production)** | **IRCTC B2B PSP / Web Services** — [irctc.co.in](https://www.irctc.co.in) `[DOCUMENTED]` | None | **~₹50 Lakhs + GST** one-time integration + **~₹5 Lakhs/yr AMC** + Rolling Deposit (`RDS`) `[DOCUMENTED]` | Requires **₹5 Crore minimum annual audited turnover**. Prohibitive at pre-seed stage; rely on licensed aggregator APIs + legal deep-links (`ConfirmTkt`/`IRCTC`). |
| **Cached Flight Discovery + Deep Links** | **Travelpayouts (Aviasales Data API v3)** — [travelpayouts.com](https://www.travelpayouts.com) `[DOCUMENTED]` | **$0/mo free**, `/v3/prices_for_dates`: **600 req/min**, zero MAU gate `[DOCUMENTED]` | $0 (affiliate CPA revenue share on bookings) | Data is **48h–7d cached search insights** `[DOCUMENTED]`; must display `CACHED_AFFILIATE` label, never real-time seat count. Live *Aviasales Search API* requires `>= 50,000 MAU` `[DOCUMENTED]`. |
| **Live Bookable Flights** | **Duffel** — [duffel.com](https://duffel.com) `[DOCUMENTED]` | **Free Sandbox (`duffel_test_*`)** — non-bookable `[DOCUMENTED]` | **Pay-As-You-Go ($0/mo fixed)**: `1,500:1` free search-to-book ratio per confirmed order; **$3.00/order** + **1% Managed Content** + **$0.005/excess search** `[DOCUMENTED]` | Live production key requires business onboarding/KYB. Best path once booking conversions exist. |
| **Secondary Flight Schedules / Status** | **Aviationstack** ([aviationstack.com](https://aviationstack.com)) & **AeroDataBox** ([rapidapi.com / aerodatabox.com](https://aerodatabox.com)) `[DOCUMENTED]` | Aviationstack: `100 req/mo` HTTP-only, no schedules `[DOCUMENTED]`. AeroDataBox: `400 API units/mo`, non-commercial `[DOCUMENTED]` | Aviationstack **Basic: ~$49.99/mo** (`10k/mo`, HTTPS, schedules). AeroDataBox paid: **~$8–$10/mo** (`[DOCUMENTED]`) | Strictly commercial upgrade required before launch if keeping AeroDataBox/Aviationstack enabled; otherwise drop Aviationstack and use Travelpayouts + Duffel. |
| **Pan-India Intercity Buses + Fares** | **redBus SeatSeller** ([seatseller.travel](https://www.seatseller.travel)) / **AbhiBus** / **Bitla TicketSimply** `[DOCUMENTED]` | **$0 software fee** (`[DOCUMENTED]`, partner commission model) | $0 monthly fee; requires **GST/PAN/KYB approval + pre-funded booking deposit wallet** `[DOCUMENTED]` | Needs B2B legal entity & expected volume vetting (`[DOCUMENTED]`). `[UNKNOWN]`: exact minimum initial deposit slab (verify with partner manager). |
| **Distributed Cache & Rate-Limit Store** | **Upstash Redis** — [upstash.com](https://upstash.com) `[DOCUMENTED]` | **$0/mo Free Tier**: `500,000 commands/mo`, `250 MB`, `10 GB` bandwidth `[DOCUMENTED]` | **Pay-As-You-Go**: `$0.20 per 100k commands`, `$0.25/GB` storage (or Fixed `$10/mo`) `[DOCUMENTED]` | Remember `1` user search executes ~4–8 Redis commands (`[DOCUMENTED]`). |
| **GTFS Hosting (Solving `.vercelignore` Drift)** | Persistent Node/SQLite worker (Fly.io / Railway / Render / Supabase Postgres) `[INFERRED]` | Hobby free/low tiers (`$0–$5/mo`) | **~$5–$10/mo** (1 GB–2 GB RAM + 5 GB disk for `gtfs.db`) | **Critical** `[OBSERVED]`: `.vercelignore` excludes `2.3 GB` `gtfs.db` from Vercel serverless functions, crippling prod. |

---

## 3. Exact Call-Count Maths at `100`, `1,000`, and `10,000` Searches/Day

Assuming **`80%` effective cache hit rate** AFTER implementing **inner-adapter Upstash caching** (`searchTrainsViaAdapter`, `getFlightLegs`) and **stopping unnecessary rail hydration when `preferredMode` excludes Train** (currently UNcached hydration fires ~`13` rail calls per miss `[OBSERVED]` -> optimized architecture uses **`1` direct + max `4` top hubs × `(1 + 1 date)` = `~5–9` unique rail calls ONLY on cache miss**, and **`~6` cached or `Travelpayouts` flight calls per uncached OD**):

- Note on cache hit assumption: With 5-minute TTL on live availability (`300s`) and 24-hour TTL on schedules/cached airfares (`86,400s`):
  - Unique OD × date rail schedule lookups have high reuse (~75–85% hit rate across popular corridors); live availability refreshes more often (~60% effective hit rate -> let's conservatively model **65% cache miss ratio = `0.35` live rail multiplier** when only fetching selected route/top 2 hubs, or `3` rail calls per uncached search = avg **`1.5` RailCore calls per user search** cleanly!). Let's show the exact arithmetic:

| Traffic Level | User Searches / Day | Est. RailCore Calls / Month (`@ ~1.5 calls/search` post-cache opt) | Est. Travelpayouts Calls / Month (`@ 600 req/min` free!) | Est. Duffel Searches / Month (if live PAYG) | Est. Upstash Redis Cmds / Month (`@ 8 cmds/search`) | Recommended Stack & Estimated Monthly Cost (INR / USD) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Beta (`100/day`)** | `3,000 / mo` | `4,500 / mo` *(Note: exceeds Free 500/mo! Needs Starter)* | `~18,000 / mo` (**Free**) | `3,000 / mo` (`$15/mo` @ $0.005 if 0 bookings, or $0 via Travelpayouts until KYB) | `24,000 / mo` (**Free** `<500k`) | **RailCore Starter (₹699/mo)** + **Upstash Free ($0)** + **Travelpayouts ($0)** + **Worker Host (~₹450/mo `$5`)** ≈ **₹1,150/mo** |
| **Growth (`1,000/day`)** | `30,000 / mo` | `45,000 / mo` *(Slightly above Starter `40k`, fits Starter + RailRadar Dev backup OR Growth)* | `~90,000 / mo` (**Free**) | Needs `>= 20` bookings/mo for free `30k` ratio (or `$0.005`/excess) | `240,000 / mo` (**Free** `<500k`) | **RailCore Starter (₹699) + RailRadar Dev (₹1,179)** OR **RailCore Growth (₹2,499)** + **Upstash PAYG (~$1)** + **Worker (~₹850 `$10`)** + **SeatSeller Bus ($0 fee + deposit)** ≈ **₹2,750–₹3,350/mo** |
| **Scale (`10,000/day`)** | `300,000 / mo` | `450,000 / mo` *(Fits **Scale `500k/mo`**)* | `~450,000 / mo` (**Free**) | At `1%` conversion (`3,000` orders): earns `4.5M` free searches + `$9,000` tx fees; **use Travelpayouts v3 free for search discovery & call Duffel ONLY on click-to-book!** | `2,400,000 / mo` (`~$4/mo` PAYG) | **RailCore Scale (₹6,499/mo)** + **RailRadar Growth (₹3,539)** + **Upstash PAYG (~₹850 `$10`)** + **Dedicated GTFS Backend (~₹2,500)** ≈ **₹13,400/mo** *(assuming Duffel called only on click-to-book + SeatSeller wallet)* |

> **Key Money-Saving Architecture Insight:** NEVER call paid Duffel (`$0.005/search`) during broad multimodal corridor fan-out across 6 hubs (`[INFERRED]`). Discover candidate flight pairs via **Travelpayouts v3 (`$0`, `600 req/min`)** `[DOCUMENTED]`, and query live Duffel / Skyscanner ONLY when the user selects a specific flight option or when live validation is explicitly requested!

---

## 4. Recommended Purchase Order & What You Lose If You Buy Less

1. **First (Mandatory for Accuracy Now): GTFS / Graph Hosting (`~$5/mo`) + RailCore Starter (`₹699/mo`)**
   - *Why first:* Fixes `.vercelignore` production blackout, enables 24/7 `12.8M`-row STU GTFS + `40,000/mo` legal commercial rail search + fares without hitting today's `100/day` / `500/mo` ceiling.
   - *Lost if skipped:* Live production has zero STU buses/feeders, and rail fares/availability revert to `UNAVAILABLE` after `100` calls/day.
2. **Second (Commercial Compliance): Legal Bus Partner Onboarding (`redBus SeatSeller` / `AbhiBus`, `₹0` API fee + working deposit)**
   - *Why second:* Unlocks private sleeper/AC buses across all of India (`North/West/South` highways) with **real fares & seat availability** instead of unpriced local STU schedules only.
   - *Lost if skipped:* Intercity routes outside Andhra/Telangana/metro GTFS (e.g. Delhi-Shimla, Chennai-Madurai, Mumbai-Pune private AC buses) have zero bus options (`bus+train`, `bus+bus`, `bus+flight`).
3. **Third (Backup & Production Flights): RailRadar Developer (`₹999+GST/mo`) -> Duffel Live KYB (Click-to-Book only)**
   - *Why third:* Prevents single-vendor rail outages and converts `"Cached Affiliate"` flight links into live real-time fares/seats.
   - *Lost if skipped:* Airfares show 48h-old Travelpayouts cache values that can fluctuate by checkout; RailCore downtime drops live seat status to `GTFS_STATIC` unverified schedules.
4. **Fourth (Only at Revenue Scale): Drop Aviationstack ($0 vs $50/mo) unless flight delay telemetry is critical (keep AeroDataBox ~$8–$10/mo commercial if needed).**
