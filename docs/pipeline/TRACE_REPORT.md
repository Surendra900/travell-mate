# TravelMate AI — Before vs After 10-Search Pipeline Trace Report (U1)

Executed: 2026-12-02T12:51:59.112Z

| ID | Scenario | Before (Phase 1 Root Cause) | HTTP | Latency (ms) | Source | Provider | Key Label | Count | Verification Note |
|---|---|---|---:|---:|---|---|---|---:|---|
| T01 | Direct Trains: NDLS -> MAS | Failed/limited on wrong RailCore endpoint (/trains/between 404) & unmerged GTFS | **200** | 2581 | `API` | RailCore | `trains_railcore/legacy` | 6 | 6 trains loaded from RailCore for NDLS -> MAS. Does not confirm Tatkal quota seats unless  |
| T02 | Live Station Board: BZA | 502 (irctc-pnr-status /station/BZA/trains returned empty failure) | **200** | 1173.3 | `API` | RailCore | `trains_railcore/legacy` | 56 | 56 trains expected at BZA in next 4h. |
| T03 | Autocomplete: Secunderabad (Station Master + GTFS) | Wrong RapidAPI query param (?query= vs /:query) missing metro/STU stops | **200** | 105.6 | `LOCAL` | Station Master + GTFS | `local_master+gtfs` | 12 | Top match: SC |
| T04 | India_GTFS Local Schedule Fallback (NDLS -> MAS) | No GTFS SQLite backbone; stale datameet snapshot only | **200** | 482.8 | `GTFS_STATIC` | India_GTFS Local Timetable | `local_gtfs_sqlite` | 6 | Badge: SCHEDULED (first train: 12642) |
| T05 | Bus Search: Hyderabad -> Warangal (TGSRTC GTFS + RT) | 503 on ALL bus searches regardless of India_GTFS STU coverage | **200** | 2868.4 | `GTFS_STATIC+RT` | India_GTFS Bus Backbone | `local_gtfs_sqlite` | 17 | RT tracked: 9158 vehicles |
| T06 | Bus Uncovered Gap: Delhi -> Jaipur (Honest 503) | 503 | **503** | 286.9 | `UNAVAILABLE` | Bus Provider Adapter | `none` | 0 | No licensed commercial intercity bus API (redBus/AbhiBus B2B) or regional GTFS bus schedul |
| T07 | Flights: DEL -> BOM (Travelpayouts CACHED_AFFILIATE failover) | Unused working TRAVELPAYOUTS_API_TOKEN + 15s client timeout killed Skyscanner | **200** | 1347.6 | `CACHED_AFFILIATE` | Travelpayouts (Aviasales) | `flights_travelpayouts/legacy` | 1 | Badge: CACHED_AFFILIATE |
| T08 | Multimodal Recovery: NDLS -> MAS | Missing unified top-level provenance/fetched_at envelope & GTFS direct supplement | **200** | 253.9 | `TIMETABLE` | TravelMate RAPTOR + India_GTFS | `local_raptor_csr+gtfs` | 11 | Split options: 18 |
| T09 | TravelMate AI: Grounded Route Query (Gemini + Live/GTFS) | 38s freeze on dead gemini-1.5 models + zero backend route lookup + fake smart-copilot 200 | **200** | 5075.4 | `GTFS_STATIC` | Gemini | `ai_gemini+rail` | 3 | Mode: ai | grounded: true |
| T10 | Live GTFS-RT Streams: Delhi OTD (.pb) & Bengaluru | DELHI_OTD_API_KEY & maps.reclaim.city RT completely unused | **200** | 0 | `GTFS_RT` | Delhi Open Transit Data (OTD) + Bengaluru RT | `bus_delhi_otd/legacy` | 10340 | Delhi OTD=5374 vehicles, BMTC=4966 (frozen=false) |
