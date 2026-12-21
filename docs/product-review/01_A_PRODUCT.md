# Area A — Product and Users

**Rating:** `6 / 10` | **Status:** `VERIFIED` (code, UI, and live behaviour inspected; real-user metrics `NOT ANALYSED` — 0 production users).

---

## 1. Plain-English Summary
TravelMate AI solves a genuine, high-frequency Indian travel pain point: when direct trains are waitlisted (`WL`) or unavailable, travelers must manually stitch together trains, buses, and flights across multiple apps. The product's core mission—honest multimodal recovery with a pre-UI Error Firewall and zero synthetic fares—is clear and well-differentiated. However, product trust is undercut by stale/contradictory claims on the homepage (`"Top 25 junction hubs"` vs actual 40+ hub graph; `"Official IR timetable data as of October 2026"` vs 2016 DataMeet attribution on `/disclaimer`), zero real user validation (`0` users, `0` revenue), and broken end-to-end Playwright journeys when `vite dev` runs (`16/35` live browser tests failed).

---

## 2. Target Users & Jobs-to-be-Done (`[INFERRED]` — no user analytics collected yet)

| User Persona | Primary Job | Where Current Product Helps | Where User Gets Lost / Distrusted |
| :--- | :--- | :--- | :--- |
| **Waitlisted Rail Traveler** | Find a confirmed backup (`Train+Train`, `Train+Bus`, `Train+Flight`) before chart prep | `Planner.jsx` triage buckets, same-train 2-PNR quota extensions, Tatkal Desk | `Planner.jsx` `/api/recovery` cold calls can take 20–74s; `pnrPredictor.js` shows heuristic odds without real historical calibration `[OBSERVED]` |
| **No-Direct-Link Traveler** | Reach hill/tier-3 destinations (`CAPE -> SML`) via regional airport/rail gateways | `nearestAirportOptions` separate banner in `LiveResultsPanel.jsx:1259-1302` (`BUG-002` fix) | `CAPE -> SML` returns `0` direct/split rail options in `reference_solver.mjs` `[OBSERVED]`; last-mile onward travel is not included |
| **Urgent / Emergency Traveler** | Depart within hours regardless of higher airfare | `Urgency = Emergency` banner & `Tonight` 12h filter in `Planner.jsx:673-702` | Hardcoded priority cascade in `rankCascadeItineraries` + 232 mobile touch-target/obscured-control issues hurt urgent mobile tapping `[OBSERVED]` |
| **Low-Tech / Senior / Vernacular User** | Understand options without transit jargon | 14 Indic languages (`multilingual_switch.test.mjs`), voice audio readout, Safety Hub | `Home.jsx` hero & `LiveResultsPanel.jsx` pack dense badges (`TIMETABLE`, `CURR_AVBL`, `UNVERIFIED_HALT`), and 90 emoji / 145 em-dash violations fail `launch-check` `[OBSERVED]` |

---

## 3. First 30 Seconds & Onboarding Assessment (`[OBSERVED]`)
- **Homepage (`src/pages/Home.jsx`):** Clean 3-field search bar + Natural Language Assistant box + quick Tatkal/PNR links.
- **Trust & Honesty Gaps:**
  - `src/pages/Home.jsx:408` claims `"Top 25 junction hubs with verified layovers"` and `Home.jsx:473` claims `"Official IR timetable data as of October 2026"`, while `src/pages/LegalDisclaimer.jsx:70` cites `"Datameet Indian Railways community snapshot (circa 2016, CC0)"` and `gtfs.db` `indian-railways` calendar spans `20250101..20270830` `[OBSERVED]`.
  - `src/pages/SafetyMode.jsx:31-62` contains `SAMPLE_OFFLINE_ROUTE` with hardcoded fares (`₹2,300`, `₹1,450`, `₹850`), which risks looking like live data if not clearly watermarked `[OBSERVED]`.
  - Zero user onboarding analytics or real user feedback loop exists (`0` real users `[OBSERVED]`).

---

## 4. Evidence Ledger
- `src/pages/Home.jsx:408,473`, `src/pages/Planner.jsx:614-798`, `src/pages/SafetyMode.jsx:31-62`, `src/pages/LegalDisclaimer.jsx:70`.
- Live browser re-run `scratch/playwright_skipped_rerun.txt`: `16/35` failures (`C-08`, `C-12`, `C-14`, `C-15`, `train_e2e_browser`).
