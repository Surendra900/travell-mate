# Train Data & Licensed API Gaps Brief (`/docs/trains/DATA_GAPS.md`)

**Date:** 8 December 2026 | **Branch:** `fix/train-accuracy` | **Scope (Requirement T7):** Empirical capability, coverage, quota, and licensing gaps in currently configured sources. TravelMate AI strictly reports `Not available from our sources` rather than guessing missing values.

---

## 1. Configured Live Rail API Providers & Plan Limits

| Provider | Configured Tier / Endpoint | What Works Cleanly Today | Verified Limitations / Gaps | Impact & User Action Needed to Close |
| :--- | :--- | :--- | :--- | :--- |
| **RailCore** (`ir.railcore.tech/v1`) | Active key (`1` key, `500/mo` default cap) | `/routes/trains?from=&to=&date=` returns real trains, origin-matched dates, `train_type`, `classes`, `running_days`, `distance_km`, `availability_summary` with per-class `fare` & `text` | 1. No intermediate `stops` list inside `/routes/trains` response.<br>2. Does not accept multi-station city meta-codes (`DELHI`, `MUMBAI`); requires querying per station code.<br>3. `availability_summary` rows carry cached timestamps (`last_updated_at`, some `confidence: "low"` hours/days old); true real-time quota (`GN` vs `TQ`) requires `/availability/seats` per train/class/quota.<br>4. `500/mo` budget ceiling limits exhaustive live station sweeps. | Upgrade RailCore plan if higher monthly quota (`> 500/mo`) or dedicated `/trains/{number}/stops` inclusion inside route search is desired. |
| **RapidAPI IRCTC PNR Status** | Active key (`1` key, `100/mo` cap) | Secondary failover for `/between/:from/:to?date=DD-MM-YYYY` & `/fare` | 1. Returns `{ status: false, data: [] }` when rate-limited/rejected (fixed in Wave 2 so it no longer masquerades as `0 trains`).<br>2. `/fare` returns indicative fare structure without real-time `GNWL`/`RLWL`/`PQWL`/`RAC` berth counts.<br>3. Strict `100/mo` quota. | Keep strictly as secondary failover; rely on RailCore for live WL/RAC berth status. |
| **RailRadar** (`api.railradar.in/v1`) | Active key (`1` key, `100/mo` cap) | Schedule & `runDays` bitmap lookup via `/trains/between/:from/:to` | 1. `/between` URL omits `date` parameter and returns all trains regardless of weekday (fixed in Wave 2 via client-side running-day filter).<br>2. **`/seats` endpoint returns `HTTP 403 WRONG_PLAN` on the current free tier**, supplying zero live fares or seat counts. | Upgrade RailRadar plan if live `/seats` availability redundancy via RailRadar is desired; otherwise use strictly for `SCHEDULED` fallback. |
| **RailKit** | Configured key | Present in environment | Marked `requiresSdk: true`; no HTTP REST adapter wired yet. | Optional SDK evaluation if official commercial IRCTC B2B API / RailKit SDK is adopted. |

---

## 2. Local Timetable & Static Master Datasets (`India_GTFS` & `datameet/railways`)

| Dataset | Coverage Summary | Verified Data Gaps | How TravelMate Handles Them Honestly (No Guessing) |
| :--- | :--- | :--- | :--- |
| **`data/gtfs/gtfs.db` (`indian-railways` feed)** | `8,550` stops, `10,389` trips, `204,155` stop_times with `calendar` weekday bits, `dep_day_offset`, origin/final destination, & ordered intermediate stops | 1. **`915` of `10,389` `indian-railways` trips already expired between `202608` and `202610` (`calendar.end_date < 20261208`)**, reducing timetable recall for seasonal/some express trips (e.g. `22641`, `12659`, `15607` on `KYJ -> RJY`).<br>2. Missing some regular expresses (e.g. `15905` Vivek Express) present in `trains.json`.<br>3. GTFS contains **zero fare values** and **zero live availability**. | Strictly respect `calendar.end_date` (no hallucinating expired seasonal trains), reconcile live results with active GTFS stops/origin/destination, display `"Not available from our sources"` for GTFS fares (`Rule 4`), and schedule an updated GTFS feed refresh (`npm run gtfs:fetch`) when a fresher upstream snapshot is published. |
| **`data/processed/trains.json` + `raptor_csr.bin` (`datameet/railways`)** | `5,208` Indian Railways trains with complete stop sequences (`KYJ -> RJY`: `4` expresses incl. `15905`), `fromCode`, `toCode`, `distanceKm`, `classFlags` | Contains **0 `running_days` bitmaps** and **0 live fares/quotas**. | Used for multimodal split-hub discovery (`raptorEngine.js`) labelled `TIMETABLE` (`"Verify running days on IRCTC"`), **never mixed unlabelled** into date-specific direct search claims where weekday certainty is required (`T2` / `Rule 4`). |
| **`shared/data/stations.json` (`8,999` stations)** | `8,988` active passenger stations cleaned with city, state, lat/lon (`KYJ` fixed to `Kayankulam, Kerala`) | `4,528` stations still have `zone: null` in station metadata; `11` entries (`BVAC`, etc.) are `OPERATIONAL_NON_PASSENGER` yards marked `active: false`. | Enrich missing railway `zone` codes from official Indian Railways zone dataset when needed (`S1` zone reporting already handles `null` zone cleanly as `'Unmapped'`). |

---

## 3. Summary of Actionable Upgrades for Production Scale
1. **Refresh `India_GTFS` `indian-railways` snapshot** (`915` expired Aug–Oct 2026 trips + missing `15905` etc.) from a newer open GTFS publication or RailCore bulk timetable export.
2. **Higher RailCore Quota / Multi-Terminal Bundle (or RailRadar Paid Plan):** Needed only if full multi-station city live queries (`Delhi <-> Mumbai`, `Hyderabad <-> Bengaluru`) and automatic per-class `TQ`/`PT` live fare hydration should run unconstrained on high traffic without hitting the `500/mo` cap.
