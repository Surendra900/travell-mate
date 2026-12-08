# System-Wide Station Coverage & Recall Report (/docs/trains/STATION_COVERAGE.md)

**Generated:** 8 December 2026 | **Branch:** `fix/train-accuracy` | **Requirement:** **S1**
**Automated Test Suite:** [station_coverage_sweep.test.mjs](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tests/coverage/station_coverage_sweep.test.mjs)  
**Recorded Live Snapshot:** [live_spot_fixtures.json](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tests/coverage/live_spot_fixtures.json) (Captured at `2026-12-08T11:43:45.582Z` using 30 approved RailCore calls)

---

## 1. Plain-Numbers Summary (Oracle 1 Self-Consistency Sweep)

| Metric | Value |
| :--- | :---: |
| **Unique Trains Tested (Active `indian-railways` GTFS)** | **250** |
| **Unique Stations Covered Across Stop Pairs** | **852** |
| **Origin–Destination Stop Pairs Tested** *(first->last, adjacent, intermediate, across midnight)* | **817** |
| **Pairs Returned Accurately** | **817** |
| **Overall Recall** | **100%** |
| **Remaining Oracle 1 Misses** | **0** |

### Pattern Fixes Discovered & Resolved During S1 Iterations
1. **1-Letter Station Codes Dropped (First Iteration Recall `95.49%` -> Resolved):** Regex `/^[A-Z0-9]{2,6}$/` rejected valid 1-letter IRCTC junctions including **`R` (Raipur Jn)**, **`G` (Gondia Jn)**, and **`J` (Jalna)** (causing `58218`, `68704`, `68745`, `68861`, `78806`, and midnight train `17020 HYB HSR EXP` to miss!). Updating `expandTerminalCodes`, `extractParenCode`, `_rapidapiRail`, `routeMapResolver`, and `api/trains/search.js` to `{1,6}` resolved all 1-letter stations system-wide (including live/GTFS fixture `S14: R -> NGP`).
2. **Suburban/Corridor SQL Pre-Filter & Limit Truncation (Resolved):** On high-frequency commuter corridors (`SDAH-KLYM`, `MSB-TBM`), SQL `LIMIT limit * 3` truncated rows *before* calendar weekday filtering. Raising the SQL candidate window cleanly to `Math.max(limit * 8, 1200)` recovered afternoon/night trains without harming indexed SQLite latency.

---

## 2. Oracle 1 Recall by Railway Zone

| Zone | Pairs Expected | Pairs Found | Recall % |
| :--- | :---: | :---: | :---: |
| Unmapped | 526 | 526 | 100% |
| ER | 62 | 62 | 100% |
| WR | 40 | 40 | 100% |
| SR | 31 | 31 | 100% |
| SCR | 30 | 30 | 100% |
| NR | 28 | 28 | 100% |
| NER | 19 | 19 | 100% |
| ECR | 15 | 15 | 100% |
| SWR | 14 | 14 | 100% |
| WCR | 13 | 13 | 100% |
| NWR | 10 | 10 | 100% |
| NCR | 7 | 7 | 100% |
| CR | 7 | 7 | 100% |
| NFR | 5 | 5 | 100% |
| SER | 5 | 5 | 100% |
| ? | 5 | 5 | 100% |

*(Note: `Unmapped` reflects stations whose `zone` metadata in `shared/data/stations.json` is currently `null` — documented in `DATA_GAPS.md`.)*

---

## 3. Oracle 1 Recall by Train Type

| Train Type | Pairs Expected | Pairs Found | Recall % |
| :--- | :---: | :---: | :---: |
| Passenger/MEMU | 414 | 414 | 100% |
| Mail/Express | 241 | 241 | 100% |
| Superfast | 141 | 141 | 100% |
| Rajdhani | 12 | 12 | 100% |
| Special | 6 | 6 | 100% |
| Premium Chair | 3 | 3 | 100% |

---

## 4. Oracle 2 Cross-Source Comparison (Live RailCore vs Active GTFS vs Static RAPTOR `trains.json`)

- **Recorded Stratified Live Spot Pairs:** `30` (`29` HTTP 200 live OK, `1` `MALFORMED_RESPONSE` on `CHPD -> ERS` handled honestly with GTFS fallback)
- **Total Live Trains Returned Across Spot Pairs:** `473`
- **Total Active GTFS Trains Returned Across Same Pairs:** `350`
- **Exact Train-Number Overlap (`Both`):** `323` | **Live Only:** `150` | **GTFS Only:** `27`

| ID | Tier | Zone | User Query | Resolved Codes | Date | Live Trains | GTFS Active | RAPTOR Snapshot | Exact Match | Live Only | GTFS Only |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| S01 | major | SR->SCR | KYJ -> RJY | KYJ -> RJY | 2027-01-08 | 1 | 1 | 4 | 1 | 0 | 0 |
| S02 | major | SCR->SER | BZA -> HWH | BZA -> HWH | 2026-12-12 | 15 | 2 | 23 | 2 | 13 | 0 |
| S03 | major | WCR->NR | BPL -> NDLS | BPL -> NDLS | 2026-12-10 | 33 | 28 | 54 | 28 | 5 | 0 |
| S04 | major | NR->NCR | NDLS -> CNB | NDLS -> CNB | 2026-12-10 | 54 | 48 | 64 | 48 | 6 | 0 |
| S05 | major | WR->NR | ADI -> NDLS | ADI -> NDLS | 2026-12-12 | 5 | 2 | 9 | 2 | 3 | 0 |
| S06 | major | WR->SWR | ADI -> SBC | ADI -> SBC | 2026-12-12 | 1 | 1 | 10 | 1 | 0 | 0 |
| S07 | major | NFR->ER | GHY -> HWH | GHY -> HWH | 2026-12-10 | 8 | 5 | 11 | 5 | 3 | 0 |
| S08 | major | CR->SCR | PUNE -> SC | PUNE -> SC | 2026-12-11 | 6 | 3 | 11 | 3 | 3 | 0 |
| S09 | major | NR->ER | LKO -> HWH | LKO -> HWH | 2026-12-11 | 7 | 5 | 12 | 5 | 2 | 0 |
| S10 | major | NWR->WR | JP -> MMCT | JP -> MMCT | 2026-12-11 | 4 | 2 | 5 | 2 | 2 | 0 |
| S11 | midsize | SCR | GNT -> SC | GNT -> SC | 2026-12-11 | 21 | 15 | 16 | 15 | 6 | 0 |
| S12 | midsize | SR | KTYM -> MAS | KTYM -> MAS | 2026-12-14 | 4 | 3 | 11 | 3 | 1 | 0 |
| S13 | midsize | SCR->ECoR | SC -> VSKP | SC -> VSKP | 2026-12-12 | 20 | 6 | 14 | 6 | 14 | 0 |
| S14 | midsize | SECR->CR | R -> NGP | R -> NGP | 2026-12-11 | 18 | 12 | 35 | 12 | 6 | 0 |
| S15 | midsize | NER->NR | GKP -> NDLS | GKP -> NDLS | 2026-12-11 | 14 | 13 | 14 | 13 | 1 | 0 |
| S16 | midsize | NCR->CR | AGC -> CSMT | AGC -> CSMT | 2026-12-12 | 10 | 5 | 5 | 5 | 5 | 0 |
| S17 | midsize | ECR->NR | PNBE -> NDLS | PNBE -> NDLS | 2026-12-11 | 18 | 17 | 21 | 17 | 1 | 0 |
| S18 | midsize | KR->SR | MAO -> ERS | MAO -> ERS | 2026-12-12 | 8 | 7 | 17 | 7 | 1 | 0 |
| S19 | halt | SCR | NDD -> RJY | NDD -> RJY | 2026-12-10 | 20 | 18 | 73 | 14 | 6 | 4 |
| S20 | halt | SCR | CLX -> BZA | CLX -> BZA | 2026-12-10 | 21 | 23 | 85 | 17 | 4 | 6 |
| S21 | halt | SR | CHPD -> ERS | CHPD -> ERS | 2026-12-12 | ERR (MALFORMED_RESPONSE) | 1 | 20 | 0 | 0 | 1 |
| S22 | halt | ECoR | VZM -> BBS | VZM -> BBS | 2026-12-12 | 22 | 3 | 46 | 3 | 19 | 0 |
| S23 | halt | WR | ANND -> BRC | ANND -> BRC | 2026-12-12 | 38 | 35 | 88 | 27 | 11 | 8 |
| S24 | halt | NR | PNP -> UMB | PNP -> UMB | 2026-12-12 | 27 | 20 | 43 | 17 | 10 | 3 |
| S25 | renamed | ECR->NR | MGS -> NDLS | DDU -> NDLS | 2026-12-10 | 29 | 32 | 55 | 27 | 2 | 5 |
| S26 | renamed | NCR->CR | ALD -> LTT | PRYJ -> LTT | 2026-12-10 | 15 | 5 | 26 | 5 | 10 | 0 |
| S27 | renamed | WCR->NR | HBJ -> NDLS | RKMP -> NDLS | 2026-12-12 | 30 | 26 | 54 | 26 | 4 | 0 |
| S28 | multi-city | NR->WR | Delhi -> Mumbai | NDLS -> CSMT | 2026-12-10 | 14 | 6 | 14 | 6 | 8 | 0 |
| S29 | multi-city | SCR->SWR | Hyderabad -> Bengaluru | SC -> SBC | 2026-12-10 | 6 | 3 | 12 | 3 | 3 | 0 |
| S30 | multi-city | SER->SR | Kolkata -> Chennai | HWH -> MAS | 2026-12-10 | 4 | 3 | 9 | 3 | 1 | 0 |

### Cross-Source Classification of Differences
1. **`Live Only` (`150` trains):** Caused primarily by (a) `915` expired `indian-railways` GTFS calendars ending Aug–Oct 2026 (e.g., `22641`, `12659`, `15607`), (b) express trains present in live IRCTC/RailCore + `trains.json` that were omitted from the local GTFS snapshot (e.g., `15905`, some Mail/Superfast routes on `BZA -> HWH`, `SC -> VSKP`, `R -> NGP`), and (c) multi-terminal expansion queries (`Delhi -> Mumbai`, `Hyderabad -> Bengaluru`).
2. **`GTFS Only` (`27` trains):** Caused primarily by local EMU/MEMU/Passenger services or city-cluster terminals (`DDU/PRRB`, `NDLS/DLI/NZM`) where GTFS expanded all city rail terminals in one SQL query whereas RailCore queried the primary code pair `primaryFrom -> primaryTo`.
3. **Provider Fault Case (`S21 CHPD -> ERS`):** Small halt `CHPD` returned `MALFORMED_RESPONSE` from upstream RailCore, triggering circuit failover cleanly and recovering `1` scheduled train from `India_GTFS`.

---

## 5. Per-Station Scorecard (Worst 100 Stations Exercised in Sweep)

| Rank | Code | Station Name | City | Zone | Expected | Found | Recall % |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| 1 | SDAH | KOLKATA SEALDAH | Kolkata | Unmapped | 21 | 21 | 100% |
| 2 | HWH | HOWRAH JN | Kolkata | Unmapped | 18 | 18 | 100% |
| 3 | MSB | CHENNAI BEACH | Chennai | Unmapped | 14 | 14 | 100% |
| 4 | DDU | Pt. Deen Dayal Upadhyaya Junction | Varanasi | ECR | 11 | 11 | 100% |
| 5 | KYN | KALYAN JN | Mumbai | Unmapped | 11 | 11 | 100% |
| 6 | ADI | AHMEDABAD JN | Ahmedabad | Unmapped | 10 | 10 | 100% |
| 7 | BZA | VIJAYAWADA JN | Vijayawada | Unmapped | 10 | 10 | 100% |
| 8 | MN | MINAMBAKKAM | Minambakkam | Unmapped | 10 | 10 | 100% |
| 9 | TBM | TAMBARAM | Chennai | Unmapped | 9 | 9 | 100% |
| 10 | KWAE | KATWA | Katwa | ER | 8 | 8 | 100% |
| 11 | NBK | NUNGAMBAKKAM | Nungambakkam | Unmapped | 8 | 8 | 100% |
| 12 | PNBE | PATNA JN | Patna | Unmapped | 8 | 8 | 100% |
| 13 | PUNE | PUNE JN | Pune | Unmapped | 8 | 8 | 100% |
| 14 | ABH | AMBARNATH | Ambarnath | Unmapped | 7 | 7 | 100% |
| 15 | ASN | ASANSOL JN | Asansol | Unmapped | 7 | 7 | 100% |
| 16 | LTT | LOKMANYA TILAK TERM | Mumbai | Unmapped | 7 | 7 | 100% |
| 17 | NZM | DELHI H NIZAMUDDIN | Delhi | Unmapped | 7 | 7 | 100% |
| 18 | PURI | PURI | Odisha | Unmapped | 7 | 7 | 100% |
| 19 | TLA | TITVALA | Titvala | Unmapped | 7 | 7 | 100% |
| 20 | AK | AKOLA JN | Akola | Unmapped | 6 | 6 | 100% |
| 21 | BHR | BHADRESHWAR | Bhadreshwar | Unmapped | 6 | 6 | 100% |
| 22 | BPR | BHOJIPURA JN | SH 37 | NER | 6 | 6 | 100% |
| 23 | BWN | BARDDHAMAN JN | Barddhaman | Unmapped | 6 | 6 | 100% |
| 24 | ET | ITARSI JN | Itarsi | Unmapped | 6 | 6 | 100% |
| 25 | KIR | KATIHAR JN | Katihar | Unmapped | 6 | 6 | 100% |
| 26 | LKO | LUCKNOW | Lucknow | Unmapped | 6 | 6 | 100% |
| 27 | MASS | MASS | - | Unmapped | 6 | 6 | 100% |
| 28 | MDU | MADURAI JN | Madurai | Unmapped | 6 | 6 | 100% |
| 29 | NDLS | NEW DELHI | Delhi | Unmapped | 6 | 6 | 100% |
| 30 | PRYJ | Prayagraj Junction | Prayagraj | NCR | 6 | 6 | 100% |
| 31 | SBC | BANGALORE CITY JN | Bengaluru | SWR | 6 | 6 | 100% |
| 32 | TPTY | TIRUPATI MAIN | Tirupati Main | Unmapped | 6 | 6 | 100% |
| 33 | BDC | BANDEL JN | Bandel | Unmapped | 5 | 5 | 100% |
| 34 | BE | BAREILLY | Bareilly | Unmapped | 5 | 5 | 100% |
| 35 | BL | VALSAD | Valsad | WR | 5 | 5 | 100% |
| 36 | BNJ | BNJ | - | Unmapped | 5 | 5 | 100% |
| 37 | CGL | CHENGALPATTU | Chennai | Unmapped | 5 | 5 | 100% |
| 38 | CNB | KANPUR CENTRAL | Kanpur | Unmapped | 5 | 5 | 100% |
| 39 | CSMT | Chhatrapati Shivaji Maharaj Terminus | Mumbai | CR | 5 | 5 | 100% |
| 40 | GIA | Garia | Kolkata | ER | 5 | 5 | 100% |
| 41 | INDB | INDORE JN BG | Indore | WR | 5 | 5 | 100% |
| 42 | KGP | KHARAGPUR JN | Kharagpur | Unmapped | 5 | 5 | 100% |
| 43 | NED | HUZUR SAHIB NANDED | Nanded | SCR | 5 | 5 | 100% |
| 44 | PZA | PALAVANTHANGAL | Palavanthangal | Unmapped | 5 | 5 | 100% |
| 45 | TATA | TATANAGAR JN | Tatanagar | Unmapped | 5 | 5 | 100% |
| 46 | TRL | TIRUVALLUR | Tiruvallur | Unmapped | 5 | 5 | 100% |
| 47 | VDR | VANDALUR | Vandalur | Unmapped | 5 | 5 | 100% |
| 48 | AB | AMBUR | Ambur | Unmapped | 4 | 4 | 100% |
| 49 | ABY | AMBIVLI | Ambivli | Unmapped | 4 | 4 | 100% |
| 50 | BBAE | BAIDYABATI | Baidyabati | Unmapped | 4 | 4 | 100% |
| 51 | BFZ | BHANDARTIKURI | State Highway 6 | ER | 4 | 4 | 100% |
| 52 | BINA | BINA JN | Bina | Unmapped | 4 | 4 | 100% |
| 53 | BP | BARRACKPORE | Barrackpore | Unmapped | 4 | 4 | 100% |
| 54 | BPAE | BEGUMPUR | Begumpur | Unmapped | 4 | 4 | 100% |
| 55 | BSL | BHUSAVAL JN | Bhusaval | Unmapped | 4 | 4 | 100% |
| 56 | DD | DAUND JN | Daund | Unmapped | 4 | 4 | 100% |
| 57 | GAYA | GAYA JN | Gaya | Unmapped | 4 | 4 | 100% |
| 58 | GCT | GHAZIPUR CITY | Ghazipur | NER | 4 | 4 | 100% |
| 59 | GZB | GHAZIABAD | Ghaziabad | Unmapped | 4 | 4 | 100% |
| 60 | HMZ | HIND MOTOR | Hind Motor | Unmapped | 4 | 4 | 100% |
| 61 | HTE | HATIA | Ranchi | Unmapped | 4 | 4 | 100% |
| 62 | INDR | Indira Nagar | Chennai | SR | 4 | 4 | 100% |
| 63 | JL | JALGAON JN | Jalgaon | Unmapped | 4 | 4 | 100% |
| 64 | JU | JODHPUR JN | Jodhpur | Unmapped | 4 | 4 | 100% |
| 65 | JUC | JALANDHAR CITY | Jalandhar | Unmapped | 4 | 4 | 100% |
| 66 | KCG | KACHEGUDA | Hyderabad | Unmapped | 4 | 4 | 100% |
| 67 | NH | NAIHATI JN | Naihati | Unmapped | 4 | 4 | 100% |
| 68 | NK | NASIK ROAD | Nasik Road | Unmapped | 4 | 4 | 100% |
| 69 | PLF | Piali | Champahati To Peyali Rd | ER | 4 | 4 | 100% |
| 70 | RNC | RANCHI | Ranchi | Unmapped | 4 | 4 | 100% |
| 71 | RTM | RATLAM JN | Ratlam | Unmapped | 4 | 4 | 100% |
| 72 | RXL | RAXAUL JN | Raxaul | ECR | 4 | 4 | 100% |
| 73 | SNSI | SAINAGAR SHIRDI | Near New Bus Stand Shirdi Sainagar | CR | 4 | 4 | 100% |
| 74 | SP | SAIDAPET | Saidapet | Unmapped | 4 | 4 | 100% |
| 75 | UBL | HUBLI JN | Hubli | SWR | 4 | 4 | 100% |
| 76 | VAPI | VAPI | Valsad | WR | 4 | 4 | 100% |
| 77 | VLDI | VITHALWADI | Vithalwadi | Unmapped | 4 | 4 | 100% |
| 78 | VSKP | VISHAKAPATNAM | Visakhapatnam | Unmapped | 4 | 4 | 100% |
| 79 | WCN | WIMCO NAGAR | Wimco Nagar | Unmapped | 4 | 4 | 100% |
| 80 | YPR | YESVANTPUR JN | Bengaluru | Unmapped | 4 | 4 | 100% |
| 81 | AGC | AGRA CANTT | Agra | Unmapped | 3 | 3 | 100% |
| 82 | AII | AJMER JN | Ajmer | NWR | 3 | 3 | 100% |
| 83 | ANVT | ANAND VIHAR TRM | Delhi | Unmapped | 3 | 3 | 100% |
| 84 | ASKR | ASKR | - | Unmapped | 3 | 3 | 100% |
| 85 | ASR | AMRITSAR JN | Amritsar | Unmapped | 3 | 3 | 100% |
| 86 | AZ | AZIMGANJ JN | Police Station Rd | ER | 3 | 3 | 100% |
| 87 | BC | BAREILLY CITY | Bareilly | Unmapped | 3 | 3 | 100% |
| 88 | BDTS | MUMBAI BANDRA TERMINUS | Mumbai | WR | 3 | 3 | 100% |
| 89 | BEML | BEML Nagar | KGF | SWR | 3 | 3 | 100% |
| 90 | BID | BIDADI | Bengaluru District | SWR | 3 | 3 | 100% |
| 91 | BJP | BIJAPUR | Bijapur | SWR | 3 | 3 | 100% |
| 92 | BLS | BALASORE | Balasore | Unmapped | 3 | 3 | 100% |
| 93 | BRC | VADODARA JN | Vadodara | Unmapped | 3 | 3 | 100% |
| 94 | BRPK | Bisharpara Kodaliya | Kolkata | ER | 3 | 3 | 100% |
| 95 | BSP | BILASPUR JN | Bilaspur | Unmapped | 3 | 3 | 100% |
| 96 | BUD | BADLAPUR | Badlapur | Unmapped | 3 | 3 | 100% |
| 97 | BXR | BUXAR | Buxar | Unmapped | 3 | 3 | 100% |
| 98 | CAPE | KANYAKUMARI | Kanyakumari | SR | 3 | 3 | 100% |
| 99 | CG | Canning | Canning | ER | 3 | 3 | 100% |
| 100 | CPA | KANPUR ANWARGANJ | Kanpur | Unmapped | 3 | 3 | 100% |
