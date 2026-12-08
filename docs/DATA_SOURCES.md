# TravelMate AI — Official GTFS & Open Data Attribution Registry (G1)

Generated: 2026-12-02T12:26:57.747Z (IST Reference Date: 20261202)
Upstream Manifest: https://github.com/reclaimchennai/India_GTFS (`feeds.json`)

> [!IMPORTANT]
> **Commercial Licence Policy (Override Rule 4):** Feeds where `source.licence` is `null` in `India_GTFS` (`"none stated"`) MUST NOT be treated as unrestricted commercial redistribution without operator confirmation. TravelMate uses these feeds strictly for internal schedule verification/display with clear attribution and flags them in diagnostics until operator clearance is recorded.

## Active Local GTFS Backbone Feeds

| Feed ID | Name | Modes | Licence Status | Service Window | Stops | Routes | Trips | SHA-256 (prefix) | Status |
|---|---|---|---|---|---:|---:|---:|---|---|
| `apsrtc` | APSRTC (Andhra Pradesh, statewide) | bus | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261101 - 20271031 | 11156 | 5095 | 54812 | `c72742e4dcb4` | ACTIVE |
| `delhi` | Delhi (DTC and cluster buses) | bus | OTD Delhi terms | 20250101 - 20400101 | 6812 | 2554 | 65322 | `32ce0d8465b4` | ACTIVE |
| `delhi-rrts` | Namo Bharat RRTS (NCRTC, Delhi-Meerut) | rail | OTD Delhi terms | 20240101 - 20290101 | 16 | 2 | 130 | `3ebe3435a7fb` | ACTIVE |
| `delhi-suburban` | Delhi NCR suburban rail (Northern Railway EMU/MEMU) | rail | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261116 - 20271116 | 140 | 14 | 400 | `151a306a977a` | ACTIVE |
| `indian-railways` | Indian Railways (all-India trains, incl. EMU/MEMU) | rail | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20250101 - 20991231 | 8550 | 10389 | 10389 | `69dea85654b3` | ACTIVE |
| `bengaluru` | Bengaluru (BMTC) | bus | ODbL | 20261109 - 20271109 | 10165 | 5359 | 76675 | `dbd654f2307d` | ACTIVE |
| `kochi` | Kochi | bus | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261103 - 20271103 | 548 | 1005 | 3528 | `46a134b4384b` | ACTIVE |
| `thiruvananthapuram` | Thiruvananthapuram | bus | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261103 - 20271103 | 2579 | 3247 | 26519 | `297425638c67` | ACTIVE |
| `mumbai` | Mumbai region bus (BEST, TMT, KDMT, VVMT) | bus | MIT-0 | 20260819 - 20270215 | 10279 | 1609 | 99080 | `d5b4a7df54a7` | ACTIVE |
| `mumbai-suburban` | Mumbai suburban rail (Western, Central, Harbour, Trans-Harbour, Uran) | rail | MIT | 20261116 - 20271116 | 123 | 9 | 3721 | `e311e42deefe` | ACTIVE |
| `chennai-metro` | Chennai Metro (CMRL) | metro | ODbL | 20260101 - 20271231 | 294 | 3 | 749 | `66670912e1e4` | ACTIVE |
| `mtc` | Chennai MTC | bus | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20260101 - 20271231 | 3831 | 1120 | 52605 | `0a32158fcb6c` | ACTIVE |
| `chennai-suburban` | Chennai suburban rail and MRTS (Southern Railway) | rail | ODbL | 20260101 - 20271231 | 388 | 753 | 756 | `9cbc5e6687a4` | ACTIVE |
| `hyderabad` | Hyderabad (TGSRTC city, official open data) | bus | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20260201 - 20310201 | 5028 | 1031 | 44892 | `136ce91d0e11` | ACTIVE |
| `tgsrtc` | TGSRTC (Telangana, statewide) | bus | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20260901 - 20310901 | 14811 | 7881 | 56977 | `11b1164914ad` | ACTIVE |
| `kolkata` | Kolkata (bus, metro, suburban rail, ferry) | bus, ferry, metro, rail | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261101 - 20271031 | 9208 | 2449 | 6646 | `c4f14ab0a6da` | ACTIVE |
| `kolkata-metro` | Kolkata Metro | metro | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261101 - 20271031 | 55 | 5 | 1704 | `d0abac6bbe08` | ACTIVE |
| `kolkata-suburban` | Kolkata suburban rail (Eastern and South Eastern Railway) | rail | **NONE STATED (`null`) — operator confirmation needed before commercial redistribution** | 20261101 - 20271031 | 406 | 25 | 2460 | `a66c0b1958e4` | ACTIVE |

## Quarantined / Expired Feeds (Excluded from Active Routing)

| Feed ID | Name | Service End | Reason | Licence Status |
|---|---|---|---|---|
| `delhi-metro` | Delhi Metro (DMRC, incl. Airport Express and Rapid Metro Gurugram) | 20251231 | Expired service window (20251231 < 20261202) | OTD Delhi terms |
| `goa` | Goa (Kadamba Transport Corporation) | 20250801 | Expired service window (20250801 < 20261202) | NONE STATED (`null`) |
| `davangere` | Davangere (KSRTC city) | 20261129 | Expired service window (20261129 < 20261202) | MIT-0 |

## Live GTFS-Realtime & Open Feeds

- **reclaim.city RT Feeds:** `https://maps.reclaim.city/<network>/rt/{vehicle_positions.json,trip_updates.json,status.json}` (polled every 20-30s with frozen-feed detection against `status.json`).
- **Delhi Open Transit Data (OTD):** `https://otd.delhi.gov.in/api/realtime/VehiclePositions.pb` (Government of NCT Delhi OTD licence with attributed `DELHI_OTD_API_KEY`).
