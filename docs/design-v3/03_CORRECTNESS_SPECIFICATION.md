# 03 — Correctness Specification (Design D1)

> **Rule Reminder:** Every predicate below is written in **Plain English First** (purpose, analogy, tiny illustrative example, what happens without it, and pipeline stage), followed by its exact formal logic, severity (`HARD` = `DROP`, `SOFT` = `LABEL`), and enforcement mapping in [`04_ERROR_FIREWALL.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/04_ERROR_FIREWALL.md).

---

## 1. Predicate Index & Firewall Coverage

Every predicate `P-*` maps 1-to-1 to at least one Error Firewall rule (`EF-*`) so no rule is orphaned and no requirement goes unchecked.

| Predicate ID | Name | Severity | Default Action | Firewall Rule ID(s) |
| :--- | :--- | :--- | :--- | :--- |
| **`P-PRV-01`** | Verifiable Source Provenance | **HARD** | `DROP` | `EF-PR-001` |
| **`P-PRV-02`** | Freshness & Cache TTL Integrity | **HARD / SOFT** | `DROP` (>hard expiry) / `LABEL` (stale/cached affiliate) | `EF-PR-002` |
| **`P-STP-01`** | Complete Leg Identifiers & Stop Order | **HARD** | `DROP` | `EF-TR-001` |
| **`P-HLT-01`** | Commercial Halt Verification | **HARD** | `DROP` | `EF-TR-002` |
| **`P-DAY-01`** | Origin-Date Running-Day Validity | **HARD** | `DROP` | `EF-TR-003` |
| **`P-TMP-01`** | Strictly Increasing IST Epoch Timestamps & Rollover | **HARD** | `DROP` | `EF-TM-001` |
| **`P-MCT-01`** | Mode-Pair Minimum Connection Time & Ground Transit | **HARD** | `DROP` | `EF-TM-002` |
| **`P-RSK-01`** | Unprotected Long-Train to Flight Delay Risk Disclosure | **SOFT** | `LABEL` | `EF-TM-003` |
| **`P-BKG-01`** | Past-Date Rejection & Booking Window (ARP) | **HARD / SOFT** | `DROP` (past date) / `LABEL` (>60d ARP) | `EF-BK-001` |
| **`P-AVL-01`** | Valid Class, Quota & Honest Confirmation Status | **HARD / SOFT** | `DROP` (contradictory/invalid class) / `LABEL` (WL/UNVERIFIED) | `EF-AV-001`, `EF-AV-002` |
| **`P-FAR-01`** | Zero Synthetic Fares & Strict Total Fare Consistency | **HARD** | `DROP` | `EF-FR-001` |
| **`P-FAR-02`** | Partial / Missing Fare Disclosure | **SOFT** | `LABEL` | `EF-FR-002` |
| **`P-GEO-01`** | Corridor Detour Limit & Ground Distance Bound | **HARD** | `DROP` | `EF-GE-001` |
| **`P-GEO-02`** | Terminal / Airport Identity Integrity & Endpoint Match | **HARD** | `DROP` | `EF-GE-002`, `EF-GE-003` |
| **`P-CYC-01`** | Acyclic Path & Single-Occurrence Station Rule | **HARD** | `DROP` | `EF-GE-001` |
| **`P-DUP-01`** | Unique Itinerary Signature Deduplication | **HARD** | `DROP` | `EF-DUP-001` |
| **`P-MOD-01`** | Exact Mode-Filter Compliance | **HARD** | `DROP` | `EF-MD-001` |
| **`P-INP-01`** *(Stage 1)* | Valid Non-Ambiguous Input Endpoints | **GATE** | `ASK-THE-USER` / `DROP` | `EF-IN-001` |
| **`P-PRV-00`** *(Stage 2)* | Valid Provider HTTP/JSON Schema & Quota | **HARD / LABEL** | `DROP` (malformed/disguised) / `LABEL` (degraded) | `EF-PV-001`, `EF-PV-002` |
| **`P-DQT-01`** *(Stage 3)* | Physical Speed Bounds & Positive Segment Duration | **HARD** | `DROP` (corrupt GTFS edge) | `EF-DQ-001` |

---

## 2. Formal Predicate Definitions (Plain English First)

### `P-PRV-01`: Verifiable Source Provenance (`HARD`)
- **Purpose:** Guarantee every leg shown to a traveler originates from a named real dataset or licensed provider API response, never fabricated template text.
- **Everyday Analogy:** A pharmacy label showing which licensed manufacturer produced the medicine; unlabelled pills are thrown out immediately.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Leg 1 carries `provenance = "LIVE_PROVIDER_DATA"` (`RailCore`, request `req_91a`) -> PASS. Leg 2 carries `provenance = "ESTIMATE"` or `""` -> `DROP` (`EF-PR-001`).
- **What goes wrong without it:** Synthetic placeholder schedules from old fallback templates leak into live results (`[OBSERVED]` in historical screenshots prior to decoupling).
- **Pipeline Position:** Stage 2 (Provider Verification Gate) and Stage 7 (Final Pre-UI Firewall).
- **Formal Predicate:**
  $$\forall l \in I.\text{legs}: \; l.\text{provenance} \in \{\text{LIVE\_API}, \text{CACHED\_AFFILIATE}, \text{GTFS\_STATIC}, \text{GTFS\_RT}, \text{TIMETABLE\_2016}\} \land \text{nonEmpty}(l.\text{sourceProvider})$$
  *(Note: `TIMETABLE_2016` is tolerated ONLY as `SOFT LABEL` when 2026 GTFS and live API lack the train, or `DROP`ped whenever stricter live/2026 verification disagrees.)*

---

### `P-PRV-02`: Freshness & Cache TTL Integrity (`HARD` / `SOFT`)
- **Purpose:** Prevent expired cached prices/seats from being displayed as current live availability, and warn users honestly whenever cached datasets (like Travelpayouts 48h cache or static GTFS) are used.
- **Everyday Analogy:** Checking the "Best By" timestamp on milk; yesterday's milk gets a label or gets tossed if spoiled.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Travelpayouts response `dataAgeMs = 1800000` (30 min) -> `PASS` with `SOFT LABEL` (`"Cached affiliate fare — confirm before checkout"`). Cached rail seat status older than 4 hours -> `DROP EF-PR-002` or demote to `UNVERIFIED`.
- **What goes wrong without it:** A user sees `Available (42 Seats)` from three days ago and clicks through to IRCTC only to see `REGRET / WL`.
- **Pipeline Position:** Stage 2 (Provider Response Gate) & Stage 7 (Final Firewall).
- **Formal Predicate:**
  $$\forall l \in I.\text{legs}: \; (l.\text{isLiveStatus} \implies \text{ageMs}(l) \le \text{TTL}_{\text{mode}}) \land (l.\text{feedEndYmd} < \text{travelYmd} \implies \text{labelRequired})$$

---

### `P-STP-01`: Complete Leg Identifiers & Stop Order (`HARD`)
- **Purpose:** Require every travel leg to identify an exact mode, vehicle/train/flight/route number or operator, valid origin code, valid destination code, and strictly positive stop sequence order.
- **Everyday Analogy:** A train ticket with no train number, no boarding station, or destination listed before origin cannot be used at the gate.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Leg 1: mode="Train", vehicleNumber="", fromCode="MAS"` -> `DROP EF-TR-001`.
- **What goes wrong without it:** UI displays blank `"Train service"` cards (`[REPORTED]`: *"train names and numbers missing"*) and broken deep booking links.
- **Pipeline Position:** Stage 4 (Leg Generation Gate) & Stage 7.
- **Formal Predicate:**
  $$\forall l \in I.\text{legs}: \; \text{nonEmpty}(l.\text{mode}) \land \text{nonEmpty}(l.\text{vehicleId}) \land \text{nonEmpty}(l.\text{fromCode}) \land \text{nonEmpty}(l.\text{toCode}) \land (l.\text{stopSeqFrom} < l.\text{stopSeqTo})$$

---

### `P-HLT-01`: Commercial Halt Verification (`HARD`)
- **Purpose:** Ensure passengers are only told to board or alight at stations where passenger ticketing is commercially allowed (`pickup_type != 1` and `drop_off_type != 1`).
- **Everyday Analogy:** You cannot buy a bus ticket to hop off while the bus waits at a toll booth or fuel pump—only at real bus stops.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** A train pauses at `DDU` or a technical siding with `drop_off_type = 1`. Even if arrival/departure times appear in an internal operational chart, `DROP EF-TR-002`.
- **What goes wrong without it:** Transfers are generated at stations where IRCTC refuses to sell a ticket (`[REPORTED]`), making the second PNR impossible to book.
- **Pipeline Position:** Stage 3 (Ingestion Data Contract Gate), Stage 4 (Leg Generation), Stage 7.
- **Formal Predicate:**
  $$\forall l \in I.\text{legs}: \; (l.\text{mode} = \text{Train} \implies l.\text{pickupType}(l.\text{from}) \neq 1 \land l.\text{dropOffType}(l.\text{to}) \neq 1 \land \text{stopPairVerifiedInSource}(l))$$
  *(Important Caveat: Phase 1 audit `[OBSERVED]` showed local GTFS `indian-railways` has `pickup_type=0, drop_off_type=0` on all 204,155 rows, so authoritative commercial halt verification ALSO requires cross-checking live `stopsBetween`/station-schedule API whenever live rail verification is active, or labelling when unconfirmed — see [`02_ROOT_CAUSES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/02_ROOT_CAUSES.md).)*

---

### `P-DAY-01`: Origin-Date Running-Day Validity (`HARD`)
- **Purpose:** Verify that a train or bus actually operates on the journey date by mapping the passenger's boarding date back to the service's origin departure date using `boardingDayOffset`.
- **Everyday Analogy:** If the New Delhi-to-Goa train leaves Delhi only on Mondays (`day 0`) and arrives in Pune on Tuesday (`day +1`), then to board it in Pune on Tuesday, you must check Monday's calendar, not Tuesday's!
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Train `12641` departs Cape Comorin (`CAPE`) on Wednesday (`day 0`) and arrives Chennai Egmore (`MS`) on Thursday (`day +1`). User searches `MS -> BPL` on Thursday `2026-12-31`. Subtracting `dayOffset = 1` gives `originYmd = 2026-12-30` (Wednesday) -> Monday=0..Wed=1 -> **VALID RUN DAY**. Checking Thursday `2026-12-31` directly (`wed=1, thu=0`) would falsely drop it! Conversely, showing `12641` departing `CAPE` on Thursday -> `DROP EF-TR-003`.
- **What goes wrong without it:** Direct and split trains either vanish on valid days or appear on non-running days `[OBSERVED]`.
- **Pipeline Position:** Stage 4 (Leg Generation) & Stage 7.
- **Formal Predicate:**
  $$\forall l \in I.\text{legs}: \; \text{originYmd}(l) = l.\text{departureDate} - l.\text{originBoardDayOffset} \land \text{isActiveCalendarOrLiveDay}(l.\text{serviceId}, \text{originYmd}(l))$$

---

### `P-TMP-01`: Strictly Increasing IST Epoch Timestamps & Midnight Rollover (`HARD`)
- **Purpose:** Force every departure and arrival time (and every cross-leg connection) to convert into exact Asia/Kolkata (`+05:30`) Unix timestamps that move strictly forward in time.
- **Everyday Analogy:** You cannot land in Mumbai before you took off from Delhi, and if your overnight train reaches at 01:15 AM, the calendar date has moved to tomorrow.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Train leaves `23:30` on `2026-12-31` and runs `3h 00m`. Arrival date MUST be `2027-01-01` (`02:30`), giving `arrEpochMs > depEpochMs`. Setting `arrivalDate = 2026-12-31` yields `-21h` -> `DROP EF-TM-001`.
- **What goes wrong without it:** Midnight rollovers stay stuck on day 0, producing negative wait times or impossible 2-minute vs 24-hour transfers `[REPORTED]`.
- **Pipeline Position:** Stage 4 (Leg Generation), Stage 5 (Transfer Assembly), Stage 7.
- **Formal Predicate:**
  $$\forall i \in \{1..n\}: \; \text{epoch}(l_i.\text{dep}) < \text{epoch}(l_i.\text{arr}) \quad \land \quad \forall i \in \{1..n-1\}: \; \text{epoch}(l_i.\text{arr}) < \text{epoch}(l_{i+1}.\text{dep})$$

---

### `P-MCT-01`: Mode-Pair Minimum Connection Time & Ground Transit (`HARD`)
- **Purpose:** Ensure the gap between arriving on Leg `i` and departing on Leg `i+1` covers platform/terminal transit, baggage reclaim, security/check-in buffers, and minimum operational slack.
- **Everyday Analogy:** Leaving only 20 minutes between a train arriving across town and an international/domestic flight departure guarantees a missed flight.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Leg 1 (`Train`) reaches `MAS` at `10:00`. Leg 2 (`Flight`) departs `MAA` (20 km road transit) at `11:30` (`wait = 90m`). Because `MCT(Train -> Flight) = 180m`, `90m < 180m` -> `DROP EF-TM-002`.
- **Minimum Thresholds (`[OBSERVED]` in `src/config/routingConfig.js` & hardened spec):**
  - `Train -> Train` (Same station code & verified same station): **>= 60 min** (Same-train 2-PNR split with zero disembarkation: **>= 2 min** halt)
  - `Train -> Train` (Different stations in same city, e.g. `ERS -> ERN`, `NDLS -> NZM`): **>= 120 min** (plus estimated road transit + 30 min buffer)
  - `Train -> Flight`: **>= 180 min** (airport check-in closing 60m + security + road transfer)
  - `Flight -> Train`: **>= 120 min** (same city) / **>= 150 min** (`>15km` transit)
  - `Flight -> Flight`: **>= 90 min** (same airport domestic) / **>= 180 min** (self-transfer separate PNR or cross-airport)
  - `Bus <-> Train` / `Bus <-> Bus`: **>= 60 min** same stand/adjacent, **>= 90 min** cross-city
  - `Bus -> Flight`: **>= 180 min**
  - Maximum allowed wait cap: **<= 720 min (12h)** unless Emergency/Overnight mode explicitly allows up to **1440 min (24h)** labelled.
- **Pipeline Position:** Stage 5 (Transfer Assembly) & Stage 7.
- **Formal Predicate:**
  $$\forall i \in \{1..n-1\}: \; \text{waitMin}(l_i, l_{i+1}) \ge \max\big(\text{MCT}(m_i, m_{i+1}, \text{sameTerm}), \text{groundTransitMin}(l_i.\text{to}, l_{i+1}.\text{from}) + 25\big)$$

---

### `P-RSK-01`: Unprotected Long-Train to Flight Delay Risk Disclosure (`SOFT`)
- **Purpose:** Warn the user loudly when an unbundled itinerary connects a long-distance Indian train (`> 300 km`) to a non-refundable flight ticket on separate PNRs.
- **Everyday Analogy:** Putting a "No Airline Protection if Train is Late" sticker on an unprotected self-transfer itinerary.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Train (750 km)` -> `3h 15m wait` -> `Flight`. Passes `MCT = 180m`, receives **`SOFT LABEL EF-TM-003`** (`delayFinancialRisk = "HIGH"`).
- **What goes wrong without it:** Travelers book cheap flights immediately after 18-hour trains, suffer a standard 3-hour train delay, and lose 100% of the flight ticket value.
- **Pipeline Position:** Stage 5 (Transfer Assembly) & Stage 7.

---

### `P-BKG-01`: Past-Date Rejection & Booking Window (`HARD` / `SOFT`)
- **Purpose:** Reject searches in the past (`HARD`) and display an honest Advance Reservation Period (`ARP`) notice when searching beyond Indian Railways' 60-day booking window (`SOFT`).
- **Everyday Analogy:** Stopping you from trying to buy a ticket for yesterday's train, and reminding you that booking gates only open 60 days ahead.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Query on `2026-12-10` for departure `2026-12-09` -> `DROP EF-BK-001`. Query for `2027-04-01` (112 days ahead) -> schedule shown with `SOFT LABEL`: `"Outside IRCTC 60-day ARP; live berth booking not open yet"`.
- **Pipeline Position:** Stage 1 (Input Gate) & Stage 7.

---

### `P-AVL-01`: Valid Class, Quota & Honest Confirmation Status (`HARD` / `SOFT`)
- **Purpose:** Ensure rail class codes match classes that actually exist on that train (e.g. Shatabdi does not have Sleeper `SL`), never show waitlisted/unverified legs disguised as confirmed seats, and drop contradictory availability flags.
- **Everyday Analogy:** Not letting a menu advertise "King Suite" on an economy commuter bus, and clearly marking "Standby" vs "Confirmed".
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Vande Bharat Express (`22436`) showing `SL` (`Sleeper Class`) -> `DROP EF-AV-001`. Train returning `availabilityStatus: "UNAVAILABLE"` or `WL 54` labeled with `SOFT LABEL EF-AV-002` (`UNVERIFIED` / `WAITLIST`), never `CNF`.
- **Pipeline Position:** Stage 4, Stage 6, Stage 7.

---

### `P-FAR-01`: Zero Synthetic Fares & Strict Total Fare Consistency (`HARD`)
- **Purpose:** Ban distance-based guesswork (`₹1.2/km`) from appearing as real prices, and forbid displaying a numeric `totalFare` whenever any leg lacks a verified real fare.
- **Everyday Analogy:** Never printing "$50 Total Dinner Bill" if the main course still says "Market Price" — either sum real prices of every dish or show "Price Incomplete".
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Leg 1 (Flight) = `₹4,200` (`CACHED_AFFILIATE`), Leg 2 (Train) = `null` (`UNAVAILABLE`). Setting `totalFare = 4200` -> `DROP EF-FR-001`. Must have `totalFare = null` and `hasMissingLegFare = true`. Also `fareSource = "ESTIMATE"` with `fare > 0` -> `DROP EF-FR-001`.
- **What goes wrong without it:** Users see misleadingly cheap totals like `₹1,240` for cross-country Rajdhani/Vande Bharat combinations (`[REPORTED]` in screenshot 1!).
- **Pipeline Position:** Stage 6 (Fare Assembly) & Stage 7.
- **Formal Predicate:**
  $$\big(\forall l \in I.\text{legs}: l.\text{fareSource} \neq \text{ESTIMATE}\big) \land \big((\exists l: l.\text{fare} = \text{null} \lor l.\text{fare} \le 0) \implies I.\text{totalFare} = \text{null}\big)$$

---

### `P-FAR-02`: Partial / Missing Fare Disclosure (`SOFT`)
- **Purpose:** Whenever an itinerary is valid operationally (`PASS` on all schedule/transfer HARD rules) but one or more legs (such as GTFS STU buses or RailCore-unfetched routes) lack live pricing, attach an explicit `SOFT LABEL`.
- **Everyday Analogy:** Printing "Bus schedule confirmed; pay exact fare on state bus portal" right beside the bus leg.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Leg 1 (Train ₹1,765) + Leg 2 (Bus null)` -> `PASS` with `SOFT LABEL EF-FR-002`: `"Total excludes unpriced Bus leg — verify on APSRTC/TGSRTC"`.
- **Pipeline Position:** Stage 6 & Stage 7.

---

### `P-GEO-01`: Corridor Detour Limit & Ground Distance Bound (`HARD`)
- **Purpose:** Block absurd detours where a hub sends the traveler far backward or perpendicular to the destination, and block cross-city ground transfers > 45 km (except explicit feeder gateways clearly served by road/rail).
- **Everyday Analogy:** Refusing to route someone flying Bangalore to Chennai via Mumbai when a direct highway exists.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Delhi (NDLS)` -> `Pune (PUNE)` -> `Chennai (MAS)`: haversine detour ratio `= 2,208 / 1,757 = 1.257` with `crossTrackKm = 485 km` (`> 22%` perpendicular off-axis) -> `DROP EF-GE-001`. Unbundled ground transfer of `65 km` inside hub transfer -> `DROP EF-GE-001`.
- **Pipeline Position:** Stage 5 (Transfer Assembly) & Stage 7.
- **Formal Predicate:**
  $$\text{detourRatio}(O, H, D) \le \alpha_{\text{modePair}} \land \big(d_{OD} > 250 \implies \text{crossTrackKm}(O,H,D) \le \max(120, 0.22\, d_{OD})\big) \land \text{groundTransferKm}(l_i.\text{to}, l_{i+1}.\text{from}) \le 45 \text{ km}$$

---

### `P-GEO-02`: Terminal / Airport Identity Integrity & Endpoint Match (`HARD`)
- **Purpose:** Guarantee the hub name shown on a transfer banner belongs strictly to the actual stations/airports in the legs (never "Cochin International Airport" for an `ERS -> ERN` train swap!), `sameTerminal = true` ONLY holds when arrival code equals departure code AND distance < 1.5 km, and itinerary endpoints satisfy the requested origin/destination (unless explicitly typed `quota-extension` with boarding/alighting stop documented).
- **Everyday Analogy:** A transfer sign at Dadar Railway Station must say "Dadar Railway", not "Mumbai Airport", and "Same Platform" cannot be printed if you must take an auto-rickshaw to another station.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Leg 1 (`Train 16316`) arrives `ERS`, Leg 2 (`Train 18568`) departs `ERN` (`3.5 km` apart), yet `transfer.hubName = "Cochin International Airport"` and `sameTerminal = true` -> **`DROP EF-GE-002`** (observed live in user screenshot 2!).
- **What goes wrong without it:** Travelers stand at the wrong terminal or go to the airport looking for a train `[OBSERVED]`.
- **Pipeline Position:** Stage 5 & Stage 7.

---

### `P-CYC-01`: Acyclic Path & Single-Occurrence Station Rule (`HARD`)
- **Purpose:** Forbid itineraries that revisit an already-visited city/station (e.g. `A -> B -> A -> C` or overshooting destination `JAT` to `SMBX` and backtracking `[OBSERVED]`? Wait: `SMBX -> JAT` is upstream! Even more importantly, `A -> C -> B` where `C` lies past `B` or revisiting any station in `visitedNodes`).
- **Everyday Analogy:** Never driving past your own house to a town 40km away just to catch a slower local bus driving back to your street.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `MAS -> JAT` boarding `16031` which passes `JAT` (`08:32`) vs alighting early? Wait: if a train stops at `B` AND already passed `Dest`, backtracking (`alongTrackFraction > 1.02` unless explicit `feeder-split` within 45km downstream station) or any repeated node `v_i == v_j` (`i != j`) -> `DROP EF-GE-001`.
- **Pipeline Position:** Stage 5 & Stage 7.

---

### `P-DUP-01`: Unique Itinerary Signature Deduplication (`HARD`)
- **Purpose:** Strip duplicate routes generated by multiple fallback layers (e.g., identical train numbers, hub, and departure date returned by both RAPTOR and GTFS/Live hydration).
- **Everyday Analogy:** Removing photocopy duplicates from a stack of travel quotes before handing them to a client.
- **Pipeline Position:** Stage 7 (Final Firewall).

---

### `P-MOD-01`: Exact Mode-Filter Compliance (`HARD`)
- **Purpose:** When a user filters to `Flight`, `Train`, or `Bus` only, strictly reject itineraries containing any disallowed mode.
- **Everyday Analogy:** If a customer asks strictly for "Flights only", never mix bus+train cards into their flight results.
- **What goes wrong without it:** `[OBSERVED]` in `multimodalEngine.js:629` + `1053`: `preferredMode` only re-sorted results instead of filtering, returning `train+train` cards even when `preferredMode = 'Flight'`!
- **Pipeline Position:** Stage 5 / Ranking Filter & Stage 7.
