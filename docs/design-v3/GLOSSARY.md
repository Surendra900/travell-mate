# TravelMate AI — Design v3 Glossary

A plain-English reference for every term, tag, severity level, and routing concept used across `/docs/design-v3/`.

---

## 1. Evidence Tags (Required on All Claims)
- **`[DOCUMENTED]`**: Verified directly from an official or primary external source (exact URL and check date recorded in [`10_DATA_AND_PLAN_REQUIREMENTS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/10_DATA_AND_PLAN_REQUIREMENTS.md)).
- **`[REPORTED]`**: Reported by the user, third-party check, or secondary source and not yet independently verified in primary docs.
- **`[OBSERVED]`**: Seen directly in our own repository files, SQLite database (`data/gtfs/gtfs.db`), JSON outputs (`tools/diagnostics/out/*`), or live app HTTP responses.
- **`[INFERRED]`**: Logical conclusion drawn cleanly from observed or documented evidence (explicit reasoning stated).
- **`[UNKNOWN]`**: Missing, expired, or unverified field where no authoritative source was available on 10 December 2026.

---

## 2. Error Firewall Outcome Classifications
| Term | Plain-English Meaning | Analogy |
| :--- | :--- | :--- |
| **`PASS`** | Every HARD and SOFT check succeeded; safe to display normally. | A sealed boarding pass matching your ID, gate, and departure time. |
| **`REPAIR`** | Safe, deterministic normalization only (e.g. computing missing total duration from verified ISO arrival minus verified ISO departure, or fixing display label ambiguity from verified station master). Never guesses missing stops, running days, or fares. | Converting "13:05" + "2h 10m" into "15:15" using verified arithmetic, without inventing a flight number. |
| **`LABEL`** | HARD rules passed, but a **SOFT** check found a limitation (missing live fare on STU bus, long train->flight delay risk, legacy 2016 CC0 fallback not confirmed in 2026 GTFS, cached affiliate airfare). Shown ONLY with a high-contrast honest warning badge. | A weather advisory printed on an otherwise valid flight ticket. |
| **`DROP`** | Failed at least one **HARD** predicate (non-commercial halt, wrong running day, broken midnight date rollover, violated MCT, fabricated/partial total fare, duplicate/cycle, wrong mode filter, unlabelled missing provenance). Deleted before reaching the UI. | Shredding a counterfeit or expired boarding pass at the security gate. |
| **`ASK-THE-USER`** | Input station/airport or date is genuinely ambiguous (e.g. "Aurangabad" station vs city disambiguation, or unresolved small halt) and requires explicit user confirmation instead of guessing. | Gate agent asking "Did you mean Newark (EWR) or JFK?" before issuing a ticket. |

---

## 3. Indian Railways & Multimodal Routing Terms
- **Commercial Halt**: A scheduled stop where passengers are permitted to board and/or alight (`pickup_type != 1` and `drop_off_type != 1` in GTFS). **Operational/Technical halts** (loco change, crew change, crossing/water halt) cannot be boarded or alighted by regular ticketed passengers `[OBSERVED]`.
- **Origin-Date Mapping (Running-Day Arithmetic)**: On a multi-day train, if a train starts from its origin on Monday and reaches an intermediate junction on Wednesday morning (`day_offset = 2`), searching for boarding at that intermediate junction on **Wednesday** requires checking the train's running-day bitmask on **Monday** (`passengerDate - leg1OriginBoardDayOffset`), NOT Wednesday `[OBSERVED]`.
- **Midnight Rollover**: When arrival time on a clock wraps past `23:59` (`00:00`+) or a connecting leg departs after `00:00` relative to leg 1's arrival date, the calendar date MUST increment by `+1` day cleanly `[OBSERVED]`.
- **MCT (Minimum Connection Time)**: Minimum safe buffer required at an interchange hub to deboard Leg 1, walk or transit between terminals, clear security/check-in if flying, and board Leg 2 `[OBSERVED]`.
- **Same-Station vs Cross-Terminal Transfer**: Transferring inside `Ernakulam Junction (ERS -> ERS)` requires only platform walking; transferring between `Ernakulam Junction (ERS)` and `Ernakulam Town (ERN)` or `CSMT -> LTT` requires external road/suburban transit and a larger MCT `[OBSERVED]`.
- **1-PNR Quota Extension (Quota Hopper)**: Booking a direct 0-transfer train slightly upstream or downstream (e.g. `MAS -> MCTM` instead of `MAS -> JAT`) while travelling on the exact same train without changing trains, to access a larger General (`GN`) or Pooled Quota. **Legal rule:** Boarding-point change on IRCTC must be applied >=24h prior to departure if boarding downstream `[OBSERVED]`.
- **2-PNR Same-Train Split**: Booking two tickets (`Origin -> Hub` + `Hub -> Dest`) on the **exact same train** without leaving the carriage, bypassing zero-availability `RLWL`/`PQWL` traps `[OBSERVED]`.
- **Corridor Detour Ellipse (`d1 + d2 <= alpha * dOD`)**: Geometric guard preventing absurd detours (like routing Delhi -> Chennai via Pune) by restricting hub H's total haversine leg sum `d(O,H) + d(H,D)` relative to direct `d(O,D)` `[OBSERVED]`.
- **Pareto Front / Skyline**: The set of itineraries where no single option is strictly worse in every dimension (time, cost, miss-risk, transfers) than another option.
- **Shadow Mode**: Running the new routing engine and Error Firewall quietly alongside the current engine on live/recorded queries, logging discrepancies for evaluation before switching user traffic.
- **False Positive (Firewall)**: A provably valid itinerary wrongly `DROP`ped by a strict Error Firewall rule.
- **ARP (Advance Reservation Period)**: The maximum window ahead of journey date during which Indian Railways opens bookings (currently 60 days excluding date of journey) `[REPORTED]`.
