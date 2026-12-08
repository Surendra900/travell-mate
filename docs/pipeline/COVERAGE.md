# TravelMate AI — GTFS, Live RT & Provider Coverage Matrix (G6)

Generated: 2026-12-02T12:36:40.722Z | Dataset Version: `v-2026-12-02T12-29-09-885Z`

## 1. Local `India_GTFS` SQLite Backbone Summary

- **Active Ingested Feeds:** 18 (3 expired feeds quarantined: `delhi-metro`, `goa`, `davangere`)
- **Total Stops:** 84,389 | **Total Routes:** 42,550 | **Total Trips:** 5,07,365 | **Total Stop Times:** 1,28,75,712
- **Station Master Reconciliation:** {"alias_code":2,"exact_code":7934,"name_and_geo":438,"native_gtfs":76015}

| Feed ID | Modes | Licence Status | Service Window | Stops | Routes | Trips | Stop Times |
|---|---|---|---|---:|---:|---:|---:|
| `apsrtc` | bus | NONE_STATED | 20261101..20271031 | 11,156 | 5,095 | 54,812 | 6,15,001 |
| `bengaluru` | bus | ATTRIBUTED | 20261109..20271109 | 10,165 | 5,359 | 76,675 | 22,73,542 |
| `chennai-metro` | metro | ATTRIBUTED | 20260101..20271231 | 294 | 3 | 749 | 14,828 |
| `chennai-suburban` | rail | ATTRIBUTED | 20260101..20271231 | 388 | 753 | 756 | 15,300 |
| `delhi` | bus | ATTRIBUTED | 20250101..20400101 | 6,812 | 2,554 | 65,322 | 23,85,381 |
| `delhi-rrts` | rail | ATTRIBUTED | 20240101..20290101 | 16 | 2 | 130 | 910 |
| `delhi-suburban` | rail | NONE_STATED | 20261116..20271116 | 140 | 14 | 400 | 2,908 |
| `hyderabad` | bus | NONE_STATED | 20260201..20310201 | 5,028 | 1,031 | 44,892 | 11,32,796 |
| `indian-railways` | rail | NONE_STATED | 20250101..20991231 | 8,550 | 10,389 | 10,389 | 2,04,155 |
| `kochi` | bus | NONE_STATED | 20261103..20271103 | 548 | 1,005 | 3,528 | 58,930 |
| `kolkata` | bus, ferry, metro, rail | NONE_STATED | 20261101..20271031 | 9,208 | 2,449 | 6,646 | 1,29,324 |
| `kolkata-metro` | metro | NONE_STATED | 20261101..20271031 | 55 | 5 | 1,704 | 26,305 |
| `kolkata-suburban` | rail | NONE_STATED | 20261101..20271031 | 406 | 25 | 2,460 | 30,571 |
| `mtc` | bus | NONE_STATED | 20260101..20271231 | 3,831 | 1,120 | 52,605 | 15,01,662 |
| `mumbai` | bus | ATTRIBUTED | 20260819..20270215 | 10,279 | 1,609 | 99,080 | 26,55,026 |
| `mumbai-suburban` | rail | ATTRIBUTED | 20261116..20271116 | 123 | 9 | 3,721 | 53,554 |
| `tgsrtc` | bus | NONE_STATED | 20260901..20310901 | 14,811 | 7,881 | 56,977 | 13,73,631 |
| `thiruvananthapuram` | bus | NONE_STATED | 20261103..20271103 | 2,579 | 3,247 | 26,519 | 4,01,888 |

## 2. Live GTFS-Realtime Feed Status (Observed)

| Network | Status | Frozen | Vehicles Reporting | Matched On-Trip | Data Age | Match Coverage Note |
|---|---|---|---:|---:|---:|---|
| `apsrtc` | LIVE | false | 0 | 0 | 12s | 0 vehicles reporting currently |
| `tgsrtc` | LIVE | false | 9153 | 1052 | 14s | 11% matched to static trip_id |
| `delhi` | LIVE | false | 5313 | 4311 | 6s | 81% matched to static trip_id |
| `bengaluru` | LIVE | false | 5059 | 3153 | 7s | 62% matched to static trip_id |
| `mumbai` | LIVE | false | 1430 | 1149 | 9s | 80% matched to static trip_id |
| `mtc` | LIVE | false | 2531 | 1958 | 8s | 77% matched to static trip_id |
| `delhi-otd (.pb)` | LIVE | false | 5313 | - | 0s | Authenticated Govt OTD protobuf (554869 bytes) |

## 3. Known Coverage Gaps & Paid-Tier Dependencies

- **Commercial Intercity Private Buses:** redBus/AbhiBus inventory is NOT in `India_GTFS`; intercity corridors outside covered STUs (e.g. Delhi->Jaipur private Volvos) return honest 503 with direct official portal links.
- **Waitlisted Berth Counts & Fares on GTFS-Only Trains:** `GTFS_STATIC` covers timetables & running schedules (`10,389` trains) ONLY; live berth counts (`WL/RAC/CNF`) require RailCore (`/availability/seats`) or IRCTC confirmation.
- **RailRadar Free Plan Seats:** RailRadar `/v1/trains/:no/seats` returns 403 `PLAN_UPGRADE_REQUIRED` (`WRONG_PLAN`) and is excluded from the seat chain.
