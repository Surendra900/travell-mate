# Canonical Master Data Sources, Quality Audit & Licences (`/docs/accuracy/DATA_SOURCES.md`)

**Date:** 2 December 2026 | **Requirements:** `R2a`, `R2b`, `R2c`, `R2d`, `R2e`  
**Agents:** Station Master Data Steward (`71`), Geo & Station Data (`17`), ETL Data (`07`)  
**Dataset Version:** `2.6.0-master` ([`shared/data/dataset_version.json`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/shared/data/dataset_version.json))

---

## 1. Source Priority & Reconciliation Policy (`R2b`)

When unifying nodes across India's rail, aviation, and road transport networks, conflicts are resolved strictly in this precedence order:

1. **Licensed Active Provider / Official NTES & AAI Masters** (`irctc-indian-railway-pnr-status` `/station/{code}`, `/autocomplete`, Indian Railways official station renaming notifications `PRYJ`, `DDU`, `VGLJ`, `RKMP`, `AYC`, `NDPM`, commissioning of `SMVB` & `CHZ`) — *Highest Authority*.
2. **DataMeet Open Indian Railways Database** (`datameet/railways`, `CC0 1.0 Universal` public domain) — base rail station coordinates & timetable stop topology.
3. **mwgg/Airports & OurAirports Open Aviation Master** (`CC0 1.0 Universal / MIT`) — all commercial & regional Indian airport IATA codes and surveyed runway coordinates.
4. **OpenStreetMap & State Road Transport Corporations (SRTC)** (`ODbL 1.0`) — intercity ISBT / highway bus terminals (`36` major hubs).
5. **Bounded Spatial Derivation (Non-Fabricated):**
   - `coordSource: 'timetable-interpolated'`: Applied to `164` minor halts that sit strictly between two verified neighboring stops `<= 120 km` apart along an active train path inside `station_stops.json` (never guessed outside India bounds).
   - `stateSource: 'spatial-knn'`: Applied to `4,751` geo-located stations whose legacy DataMeet row carried blank/`"India"`/`"Unknown"` state, resolved via inverse-distance weighted k-NN voting over verified Indian State-labelled stations + `147` verified airports within `<= 140 km`, plus post-2014 **Telangana (`270` stations)** separation from legacy Andhra Pradesh.

**Strictly Excluded (`Rule 2`):** Zero scraped data from IRCTC web, ConfirmTkt, redBus, MakeMyTrip, or unverified crowd wikis.

---

## 2. Canonical Schema & Quality Invariants (`R2a`, `R2d`)

Every master file under `shared/data/` enforces:
- Unique canonical ID (`IN-RAIL-<code>`, `IN-AIR-<IATA>`, `IN-BUS-<terminalId>`), non-empty name, aliases array, canonical `city`, verified `state`, `latitude` & `longitude` inside India bounding box (`6.0..37.5 N, 68.0..97.6 E` where located), `source`, `license`, and `verifiedAt` (`2026-12-02`).
- **Zero Duplicate Station Codes:** `8,999` stations -> `8,999` distinct upper-case codes (`0` duplicates).
- **Operational vs Passenger Separation:** `442` DataMeet internal block cabins, yards, sidings, and `XX-*/YY-*` dummy timing points are marked `stationType: 'OPERATIONAL_NON_PASSENGER'`, `passengerStation: false`, `active: false` so autocomplete and transfer hubs never display them to travelers.
- **Non-Cyclic Historical Aliases (`shared/data/station_aliases.json`, `33` entries):** Maps colonial/old station names & codes (`ALD -> PRYJ`, `MGS -> DDU`, `HBJ -> RKMP` fixing legacy `'CR'` bug, `FD -> AYC`, `JHS -> VGLJ`, `HBD -> NDPM`, `BCT -> MMCT`, `CSTM -> CSMT`) cleanly without reversing modern codes back to legacy codes.
- **Data-Driven City Clusters (`shared/data/city_groups.json`, `34` metro & regional clusters):** Consolidates multi-terminal metros (`Delhi: NDLS, DLI, NZM, ANVT, DEE, DSJ`, `Mumbai: CSMT, MMCT, BCT, LTT, BDTS`, `Chennai: MAS, MS, TBM`, `Kolkata: HWH, SDAH, KOAA, SHM, SRC`, `Bengaluru: SBC, YPR, SMVB, KJM, BNC`, `Hyderabad: SC, HYB, KCG, LPI, CHZ`, `Dibrugarh: DBRG, DBRT -> DIB`, etc.) so neither backend routers nor frontend search need brittle hardcoded arrays.

---

## 3. Master Inventory vs Authoritative Indian Totals (`R2c`)

### A. Counts by Transit Mode Type
| Mode / Asset File | Authoritative National Benchmark | TravelMate Master Count (Verified `2026-12-02`) | Coverage / Quality | Honest Gap Statement |
| :--- | :---: | :---: | :---: | :--- |
| **Railway Passenger Stations** (`stations.json`) | ~`7,325` commercial IR stations + ~`1,200+` halts (Indian Railways Statistical Year Book) | **`8,557` passenger stations** (`+ 442` inactive cabins/yards = `8,999` total; excl. `2` BD border stops `DSNB`/`DHCA`) | **`> 99%` of scheduled IR passenger halts**; `99.88%` assigned verified state; `116` passenger halts lack coords (`coordSource: 'missing'`) | Static ~2016 timetable (`trains.json`, `5,208` trains) lags current 2026 IR weekly frequencies & post-2020 Vande Bharat / Amrit Bharat routes (`29%` overlap in `R10c` bake-off), so live `irctc-indian-railway-pnr-status` must lead live queries. |
| **Commercial & Regional Airports** (`airports.json`) | `~148` AAI operational civil airports/heliports (MoCA 2025/26) | **`147` IATA airports** | **`100%` have valid India coordinates, state & city cluster** | Newly commissioned domestic greenfield airstrips without IATA assignment yet (`NMI` Navi Mumbai / `DXN` Noida Jewar commercial openings) depend on manual additions or live airline autocomplete as IATA schedules publish. |
| **Major Bus Terminals / ISBTs** (`terminals.json`) | `220+` major Tier-1/Tier-2 ISBTs; thousands of private pickup points across India | **`36` verified major ISBTs / metro stands** (`+14` added in v2.6.0 across Hyderabad, Bengaluru, Chennai, Pune, Ahmedabad, Patna, Guwahati, Vijayawada) | High confidence for Top-25 intercity corridors | **HONEST GAP:** Rural/Tier-3 private & taluka bus pickup stops are not exhaustively mapped yet. Requires licensed B2B bus aggregator onboarding (redBus/AbhiBus/TBO) + full SRTC GTFS imports for stop-level parity. |
| **Junction Transfer Guides & Facilities** (`junctions.json`, `transfer_guides.json`) | Top Indian trunk rail junctions | **`25` Top Junctions**, **`24` Intermodal Transfer Guides** | Complete (`junctions.length === 25` preserved) | Transfer guides currently cover metro/tier-1 ISBT-rail-airport pairs; Tier-3 station-to-highway auto/taxi transfers rely on distance-calibrated MCT rules (`R1e`). |

### B. Railway Stations Breakdown Across Indian States / Territories (`8,999` Master Rows)
*(Counts measured directly from harmonized `shared/data/stations.json` on 2 Dec 2026)*

| State / UT | Count | State / UT | Count | State / UT | Count |
| :--- | :---: | :--- | :---: | :--- | :---: |
| Uttar Pradesh | 1,230 | Punjab | 303 | Tripura | 17 |
| Maharashtra | 754 | Odisha | 291 | Nagaland | 4 |
| West Bengal | 732 | Jharkhand | 282 | Chandigarh | 3 |
| Bihar | 701 | Assam | 276 | Puducherry | 3 |
| Rajasthan | 680 | Telangana *(new split)* | 270 | Mizoram | 1 |
| Gujarat | 645 | Kerala | 186 | Bangladesh *(border cross-country)* | 2 |
| Tamil Nadu | 565 | Haryana | 172 | Unverified State *(no coords)* | 11 |
| Madhya Pradesh | 597 | Chhattisgarh | 171 | | |
| Andhra Pradesh | 466 | Delhi | 64 | **TOTAL STATIONS** | **8,999** |
| Karnataka | 433 | Himachal Pradesh | 55 | **Active Passenger Stations** | **8,557** |
| Assam | 276 | Uttarakhand | 46 | **Coordinates Missing (`coordSource: missing`)** | **129** |
| | | Jammu & Kashmir / Ladakh | 20 | **Geo Bounds Out-of-India Errors** | **0** |
| | | Goa | 19 | **Duplicate Codes** | **0** |

---

## 4. Reproducible Refresh & Deletion-Approval Workflow (`R2e`)

Run [`data/etl/refreshMaster.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/data/etl/refreshMaster.mjs):
1. Preview diff cleanly without mutating files:
   ```bash
   node data/etl/refreshMaster.mjs --dry-run
   ```
2. Apply verified updates & regenerate SHA-256 checksums (`shared/data/dataset_diff.json`, `shared/data/dataset_version.json`):
   ```bash
   node data/etl/refreshMaster.mjs --apply
   ```
3. **Deletion Safety Gate:** If any candidate snapshot removes an existing station code (`removed.length > 0`), the script exits with status `2` and refuses to overwrite master data unless `--approve-deletions` is explicitly supplied after human review.
