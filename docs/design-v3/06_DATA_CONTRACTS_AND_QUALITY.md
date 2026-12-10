# 06 — Data Contracts & Data Quality Gates (Design D4)

> Every data contract and gate rule below is stated in **Plain English First** (purpose, analogy, tiny illustrative example, what goes wrong without it, pipeline stage) before schemas, bounds, and rejection rules.

---

## 1. Core Contracts & Schema Definitions

### Contract 1: `CanonicalPlace` & `StationMasterEntry`
- **Purpose:** Guarantee every city, railway station, airport, and bus stand maps to an unambiguous unique ID with valid Indian coordinates (`[5..38]°N, [67..98]°E`) and explicit terminal cluster membership.
- **Everyday Analogy:** A standardized postal PIN directory where every branch office knows its exact GPS pin and which parent city hub it belongs to, instead of writing `"India"` as the city name.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Input `"Ernakulam Junction"` maps to `{ code: "ERS", kind: "rail_station", city: "Kochi", cluster: "COK_RAIL", lat: 9.9685, lng: 76.2906 }`. It NEVER collides with `{ code: "ERN", cluster: "COK_RAIL", lat: 9.9912, lng: 76.2874 }` or airport `{ iataCode: "COK", kind: "airport", lat: 10.1518, lng: 76.3930 }` (22 km away).
- **What goes wrong without it:** Cross-station transfers (`ERS -> ERN`) are falsely marked `sameTerminal: true`, hubs carry `"Cochin International Airport"` on two-train trips `[OBSERVED]`, and `129` corrupted rows in `shared/data/stations.json` (`sharedBadCoords: 129`, `sharedMissingZone: 4,528` `[OBSERVED]`) miscompute ground transfer distances.
- **Pipeline Position:** Stage 1 (Input Resolution) & Offline ETL Ingestion Gate.

| Field | Mandatory / Optional | Type & Constraint | Failure Behaviour |
| :--- | :--- | :--- | :--- |
| `code` / `iataCode` | **Mandatory** | Uppercase `2..6` char code (`^[A-Z0-9]{2,6}$`) or GTFS `FEED:ID` | Exclude record; reject stop mapping |
| `kind` | **Mandatory** | `'rail_station' \| 'airport' \| 'bus_terminal' \| 'metro'` | Block transfer label generation (`EF-GE-002`) |
| `city` | **Mandatory** | Non-empty string, `!== 'India'` | Flag `DQ-GEO-001`; fallback city group lookup or quarantine |
| `cluster` | **Mandatory** | Canonical metropolitan group ID (separate from airport IATA) | Disable implicit terminal interchange assumptions |
| `lat`, `lng` | **Mandatory** | `lat in [5, 38]`, `lng in [67, 98]`, not `(0, 0)` | Exclude from corridor geometry & MCT road calculations (`129` currently bad `[OBSERVED]`) |
| `zone` | **Optional** (Rail mandatory target) | Indian Railways 2–3 letter zone (`SR`, `NR`, `SCR`, etc.) | Currently missing on `4,528 / 8,999` stations (`50.3%`) `[OBSERVED]` |

---

### Contract 2: `NormalizedLeg`
- **Purpose:** Enforce strict structural completeness, exact IST date-time provenance, commercial halt proof, and separated live vs missing fares on every travel segment before assembly.
- **Everyday Analogy:** A customs declaration slip: you cannot check a bag onto a plane if departure time, carrier number, or origin country are blank.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** A `Train` leg with `fare: null, fareSource: "UNAVAILABLE"` and full `departureDate = "2026-12-31"`, `arrivalDate = "2027-01-01"` PASSES ingestion as an unpriced schedule leg; a `Train` leg with `pickupType = 1` or `fare: 450, fareSource: "ESTIMATE"` is immediately excluded before assembly.
- **What goes wrong without it:** Missing `vehicleNumber` cards, un-rolled overnight timestamps, non-commercial halts, and distance-estimated fares pollute routing (`[OBSERVED]`, `[REPORTED]`).
- **Pipeline Position:** Stage 2 (Provider Normalization), Stage 4 (Leg Generation), Stage 7 (Error Firewall).

| Field | Mandatory? | Contract Rule | Action if Missing / Invalid |
| :--- | :--- | :--- | :--- |
| `mode` | **Mandatory** | `'Train' \| 'Flight' \| 'Bus'` | Exclude leg (`EF-TR-001`) |
| `vehicleId` (`trainNumber` / `flightCode` / `routeId`) | **Mandatory** | Non-empty canonical identifier | Exclude leg (`EF-TR-001`) |
| `vehicleName` | **Mandatory** | Human-readable service/carrier name | Lookup from route catalog; if still empty -> exclude leg |
| `fromCode`, `toCode` | **Mandatory** | Resolved station/airport/bus-terminal ID, `fromCode !== toCode` | Exclude leg (`EF-TR-001`) |
| `departureEpochMs`, `arrivalEpochMs` | **Mandatory** | Finite epoch ms in IST (`+05:30`), `arrivalEpochMs > departureEpochMs` | Exclude leg (`EF-TM-001`) — zero `--:--` strings |
| `boardingDayOffset` | **Mandatory (Rail/Bus)** | Integer `>= 0` at `fromCode` from service origin | Cannot map origin running-day -> exclude leg (`EF-TR-003`) |
| `commercialHaltVerified` | **Mandatory (Rail)** | `Boolean` derived from authoritative `pickup_type !== 1 && drop_off_type !== 1` + source halt list | If known non-commercial -> `DROP` (`EF-TR-002`); if GTFS unflagged (`0/0` blindspot) -> verify live or `LABEL` |
| `originRunningDayVerified` | **Mandatory (Rail/Bus)** | Checked against `originDate = depDate - boardingDayOffset` | Non-running day -> `DROP` (`EF-TR-003`) |
| `provenance`, `providerId`, `fetchedAt` | **Mandatory** | Allowed source tag (`LIVE_API`, `CACHED_AFFILIATE`, `GTFS_STATIC`, `GTFS_RT`, `TIMETABLE_2016`), ISO timestamp | Missing or `ESTIMATE` -> `DROP` (`EF-PR-001`) |
| `fare`, `fareSource` | **Mandatory** (null allowed explicitly) | Real numeric INR `> 0` with `LIVE_API`/`CACHED_AFFILIATE`, OR explicitly `null` + `'UNAVAILABLE'`; **never `'ESTIMATE'`** | Synthetic/estimated fare -> `DROP` (`EF-FR-001`) |
| `availabilityStatus`, `classCode`, `quota` | **Optional (`null` allowed as `'UNAVAILABLE'`)** | Never map `UNAVAILABLE`/`WAITLIST` to `CONFIRMED` | Missing -> labelled `UNVERIFIED` (`EF-AV-002`) |

---

## 2. Offline ETL & Online Ingestion Quality Gates (Observed Phase 1 Metrics)

Our standalone streaming scan (`tools/diagnostics/data_quality_scan.mjs` against `data/gtfs/gtfs.db`, `12,875,712` stop-time rows across `18` feeds `[OBSERVED]`) uncovered concrete data defects that **offline ETL gates** and **runtime quarantine rules** must enforce:

### Gate `DQ-CAL-01`: Timetable Version & Calendar Expiry Gate
- **Purpose:** Catch feeds whose validity dates have already expired before wrong schedules appear as active journeys.
- **Everyday Analogy:** Checking that today's bus pocket timetable is for the current winter season, not last August.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Check date is `2026-12-10`. Feed `indian-railways` contains `915` trips (including Andaman Express `16031` ending `20261017`, Malwa `12919` ending `20260830`, `19223` ending `20261017`) `[OBSERVED]` whose `calendar.end_date < 20261210`.Strict gate drops expired trips OR, ONLY under explicit `"PATTERN_FALLBACK"` mode, marks them `SOFT LABEL EF-PR-002` and triggers live API verification.
- **What goes wrong without it:** Strict solvers hide valid trains like `16031` & `12919` (`[OBSERVED]`) while unchecked legacy solvers run expired special/seasonal trains cleanly past their cancellation date!
- **Pipeline Position:** Offline GTFS Ingestion + Runtime Stage 3.

### Gate `DQ-SPD-01`: Segment Speed Bounds & Robust Modified Z-Score Outliers
- **Purpose:** Quarantine corrupt GTFS stop-times where teleportation speeds or frozen arrival clocks violate physical limits for rail, bus, or flight.
- **Everyday Analogy:** If a timetable claims a passenger train teleported `92 km` in `13 minutes` (`425 km/h` — actually observed in `indian-railways` trip `01053` `DDU -> BXR` `[OBSERVED]`), reject that corrupt edge instead of building impossible connections around it.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):**
  - Rail physical cap: `speedKmh <= 180` (Vande Bharat/Gatimaan ceiling `160 km/h` + 20 km/h buffer); Bus cap: `<= 120 km/h`; Flight cap: `<= 1,050 km/h` and `>= 180 km/h` for fixed-wing >250km.
  - Phase 1 scan `[OBSERVED]` found **1,535 robust MAD rail speed outliers** ($|z| > 3.5$, median `53.8 km/h`, MAD `14.7 km/h`) including `03443` (`GODA -> KTHN`, `47 km` in `5 min` = **`564.5 km/h`**) and **13,518 bus MAD outliers** (median `21.6 km/h`, MAD `3.6 km/h`) plus **21,721 zero-duration segments** (`dtSec === 0`) and **1,947 duplicate trip origin-departure signatures**.
- **Formula (Robust Modified Z-Score):**
  $$M_i = \frac{0.6745 \cdot (v_i - \text{median}(v))}{\text{MAD}(v)}, \quad \text{quarantine if } |M_i| > 3.5 \text{ OR } v_i > V_{\max}(\text{mode})$$
- **What goes wrong without it:** Corrupt `dtSec === 0` or `564 km/h` rail hops create phantom "super-fast connections" with impossible transfer arrivals `[OBSERVED]`.
- **Pipeline Position:** Offline ETL Build Gate (`raptor_csr.bin` + `gtfs.db` quarantine table).

### Gate `DQ-HLT-01`: Missing Mandatory Commercial Halt Field Rule
- **Purpose:** Never guess or fill `"commercial = true"` silently when the source feed omits commercial pickup/drop-off distinction.
- **Everyday Analogy:** If a warehouse shipment arrives without inspection stamps, quarantine or label "Inspection Unverified" rather than stamping "Approved" automatically.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** All `204,155` rows of GTFS `indian-railways` currently carry `pickup_type = 0, drop_off_type = 0` `[OBSERVED]`. Therefore, GTFS alone CANNOT prove a stop is commercial -> Gate sets `commercialHaltVerified = false` unless live API (`RailCore` `/routes/trains` + `/trains/{no}/schedule`) confirms `passengerHalt = true` (`EF-TR-002` becomes `DROP` if live says non-commercial, `LABEL` if unverified!).
- **What goes wrong without it:** Technical halts get served as transfer junctions (`[REPORTED]`), while unverified schedules pretend to have full booking support.
- **Pipeline Position:** Offline ETL + Stage 3 & Stage 4.

### Gate `DQ-DEP-01`: Production Deployment Parity Gate (`.vercelignore`)
- **Purpose:** Block production deployment drift where local dev runs on a `2.32 GB` GTFS database while production silently runs with zero GTFS feeds.
- **Everyday Analogy:** Testing a car with all-wheel drive in the garage, then unscrewing the rear axle before shipping to customers.
- **Observed Defect:** `.vercelignore:13` excludes `data/gtfs` `[OBSERVED]`, turning off all `18` GTFS feeds (`12.87M` stop times, STU buses, 1-PNR quota hopper, Same-Train 2-PNR split) on `https://travelmate-app-blue.vercel.app`!
- **Contract Rule:** Either move SQLite/duckdb GTFS query service to a persistent backend host (`Fly.io` / `Railway` / Turso/libSQL / R2+Sidecar) OR ship pre-built compact binary graph shards (`<= 80 MB`) matching prod, and enforce a `/api/recovery?action=providers` readiness assertion failing `503` if required static graphs are absent.

---

## 3. Data Quality Summary Metrics (From `tools/diagnostics/out/data_quality_report.json` `[OBSERVED]`)

| Dataset | Scope Audited | Defects Observed | Severity | Gate Fix |
| :--- | :--- | :--- | :--- | :--- |
| `gtfs.db` (18 feeds) | `12,875,712` stop_times | Excluded from Vercel prod (`.vercelignore:13`) | **CRITICAL** | `DQ-DEP-01` |
| `indian-railways` GTFS | `10,389` trips, `204,155` stop_times | `915` expired trips; `0` halt-flag granularity (all `0/0`); no `shape_dist_traveled`; `1,535` MAD speed outliers (up to `564.5 km/h`) | **HIGH** | `DQ-CAL-01`, `DQ-HLT-01`, `DQ-SPD-01` |
| Bus GTFS feeds (sampled) | `211,256` segments | `13,518` MAD speed outliers; high `dtSec = 0` rate (`21,721` sampled zero-dur) | **MEDIUM** | `DQ-SPD-01` |
| `shared/data/stations.json` | `8,999` stations | `4,528` missing railway zone (`50.3%`); `129` corrupt/zero/out-of-India coords | **HIGH** | `Contract 1` |
| `datameet/railways` JSON (`TIMETABLE`) | `5,208` trains (`2026-10-12` import) | Legacy static schedule used as silent fallback on un-hydrated hubs (`MAS->JAT BZA/NGP`) | **MEDIUM** | `EF-PR-001` / `EF-PR-002` |
