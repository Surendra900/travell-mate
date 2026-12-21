# Area C — Data and Accuracy

**Rating:** `6 / 10` | **Status:** `VERIFIED` (SQLite `gtfs.db` queried directly; local APIs & Error Firewall tested; live paid rail/flight APIs `NOT ANALYSED` to preserve quota).

---

## 1. Plain-English Summary
TravelMate's **Error Firewall** (`errorFirewall.js` + `itineraryFirewall.js`) and **Commercial Halt Verifier** (`commercialHaltVerifier.js`) are strong engineering guardrails that prevent fabricated fares and known technical-halt traps (like `12269` at Itarsi). However, the underlying timetable & fare data has major real-world gaps: `gtfs.db` (`2.43 GB`) has **0% commercial halt flags (`0 / 204,155`)**, its `mumbai` suburban feed expires in **< 2 months (`2027-02-15`)**, Vercel serverless deployments exclude `gtfs.db` via `.vercelignore`, and bus legs have **no ticket fares (`null`)** because no paid B2B bus inventory API is integrated.

---

## 2. Verified Data Inventory & Gaps (`[OBSERVED]`)

| Source / Dataset | Current Coverage & Health | Critical Gaps |
| :--- | :--- | :--- |
| **`data/gtfs/gtfs.db` (SQLite)** | `2,434,318,336` bytes (`2.43 GB`); `84,389` stops; `12,875,712` `stop_times`; `indian-railways` calendar `20250101..20270830` (`1,996` rows) | **0 / 204,155 (0%)** rail `pickup_type` flags; `mumbai` feed expires `2027-02-15`; excluded from Vercel bundle via `.vercelignore` (`npm run gtfs:validate` script missing in `package.json`) |
| **`commercial_halt_cache` (in `gtfs.db`)** | `11,268` `VERIFIED_NO_PASSENGER_STOP` + `1,250` `VERIFIED_PASSENGER_STOP` rows cached | Relies on RailRadar (free tier = **500 req/mo non-commercial** `[DOCUMENTED]`); uncached stops fall back to `UNVERIFIED_HALT` |
| **Live Rail (`RailCore` / `RapidAPI`)** | Queried on `/api/trains/*` & `/api/recovery` | Rate-limited (`35–120 req/min`); cold multi-hub fan-out causes 20–74s latency; live quota not burned during this read-only audit (`NOT ANALYSED` live) |
| **Flights (`Travelpayouts`)** | Cached affiliate fares & schedules via `flightAdapter.js` | Cached up to 48h; `expires_at` must be enforced; `robots.txt` must block crawled search output pages `[DOCUMENTED]` |
| **Buses (`India_GTFS` / State RTC)** | `api/buses/search.js` returns `GTFS_STATIC` schedules (`HYD -> BZA` `200 OK`) | **0% fare coverage** (`fare: null`); no redBus SeatSeller / AbhiBus B2B inventory |
| **Delay & PNR Outcomes (ML Data)** | `data/db/migrations/001_initial_railway_tables.sql` defines schema | **0** historical arrival-delay tuples and **0** historical PNR charting (`WL -> CNF`) outcomes collected |

---

## 3. Error Firewall & Golden Verification (`[OBSERVED]`)
- `tests/v3_error_firewall_and_properties.test.mjs` passed `D6-1` (all 21+ HARD/SOFT predicates), `D6-2` (metamorphic relations), `Mode Pair #1 train+only` (`50` seeds, `142/142` recall = `100.00%`, `0` hard leaks), and `Mode Pair #2 train+train` (`50` seeds, `97.1%` tight corridor coverage `34/35`, `0` hard leaks) before **timing out >120s** on subsequent property suites!
- `tests/f01_no_fabricated_times.test.mjs`, `tests/bug006_fare_provenance.test.mjs`, `tests/bug008_commercial_halt_verifier.test.mjs`, and `tests/train_golden_verification.test.mjs` all **PASS** in the sequential run.
- **Data Trust Contradiction:** `Home.jsx:473` states `"Official IR timetable data as of October 2026"` while `LegalDisclaimer.jsx:70` states `"Datameet Indian Railways community snapshot (circa 2016, CC0)"`.
