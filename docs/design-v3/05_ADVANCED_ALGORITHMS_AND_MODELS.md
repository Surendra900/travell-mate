# 05 — Advanced Algorithms, Mode Composition & Uncertainty-Aware Ranking (Design D3)

> **Rule 5 & 6 Compliance:** No paper titles/authors are cited unless verified. Synthetic worked examples are tagged `"ILLUSTRATIVE, NOT REAL DATA"`. Every algorithm begins with its 5-part plain-English explanation before mathematics or trade-off comparisons.

---

## 1. Plain-English Overview & Comparative Method Evaluation

Before writing any code, we evaluated ten standard transit-routing algorithms against TravelMate AI's exact constraints: `~8,550–8,999` rail stations, `~10,389` GTFS rail trips (`~5,208` DataMeet trips), `~84,389` multimodal bus/metro stops (`12.87M` stop_times rows `[OBSERVED]`), live-rate-limited external rail/flight APIs (`120 req/min` ceiling), and strict multi-mode composition (`Train`, `Flight`, `Bus` up to `3+ legs`).

| Algorithm | Plain-English Fit | Correctness Guarantees | Query Latency & RAM (Est. `[INFERRED]`) | Multi-Criteria (Time + Cost + Risk) | Arbitrary Multimodal Transfers (`T+F+B`) | Ease of Explaining to User | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **RAPTOR** (Round-Based Public Transit Router) | Scans timetables round-by-round (0 transfers, 1 transfer, 2 transfers...) without building huge edge graphs. | Exact earliest-arrival per round if stop/transfer graphs valid. | `< 15 ms`, ~40–80 MB RAM (CSR already in app `[OBSERVED]`) | Good (1 criterion per scan) | Needs explicit transfer edges (rail station -> airport/bus stand). | **Very Easy** ("1 round = 1 transfer") | **KEEP FOR SCHEDULED BACKBONE (Phase 1)** |
| **McRAPTOR** (Multi-Criteria RAPTOR) | Same round-based scan, keeping a bag of non-dominated options (`faster` vs `cheaper`) at each stop. | Exact Pareto frontier across `(arrivalTime, transfers, fare/risk)` inside bounded rounds. | `20–80 ms`, ~80–150 MB RAM | **Native (Best for Rail+Bus)** | Needs inter-modal footpath/shuttle edges pre-indexed. | **Easy** ("Best non-dominated trade-offs") | **RECOMMENDED CORE RAIL/BUS ENGINE** |
| **CSA (Connection Scan Algorithm)** | Sorts every vehicle departure hop chronologically once into a flat array and sweeps left-to-right. | Exact earliest arrival / profile; zero graph pointer chasing. | `< 10 ms` (rail), `40–120 ms` (all buses), compact array | Harder when fares depend on OD pair rather than segment sum! | Very easy to interleave scheduled Bus + Rail segments chronologically! | Moderate ("Scans time slots") | **STRONG FOR COMBINED SCHEDULED RAIL+BUS; FAIL-OVER FOR MISSING FARE LEGS** |
| **Trip-Based Routing** | Precomputes valid transfers *between trips* rather than stops, skipping hub scans at query time. | Exact if transfer table is up to date. | `< 5 ms`, high precomputation (slow rebuild on dynamic delays/cancellations) | Good | Poor when Flight prices arrive dynamically at query time (`Travelpayouts`/`Duffel`). | Hard | **REJECT** (too rigid for dynamic live rail/flight updates) |
| **Transfer Patterns** | Precomputes the sequence of hub stations likely used between zones offline. | Exact only for static scheduled days; stale when live train schedules change! | `< 2 ms`, huge precompute storage (`O(N^2)` zones) | Moderate | Poor for sporadic flights/private buses | Hard | **REJECT** (overkill + fragile to cancellations) |
| **Time-Expanded Dijkstra** | Turns every departure & arrival event at a station into its own tiny timeline node with waiting edges. | Exact shortest path under any edge cost! | Slower (`100–400 ms` on 12.8M rows), high RAM (~1–2 GB graph) | Only single linear cost (`weight`), misses Pareto trade-offs | Very flexible | Moderate | **USE ONLY INSIDE `reference_solver` / AUDIT** |
| **A\* with Admissible Heuristics & ALT (Landmarks)** | Dijkstra guided by a straight-line travel-time lower bound (`dist / maxModeSpeed`), or Landmark triangle bounds. | Exact ONLY if heuristic NEVER overestimates travel time (`v_max >= 900 km/h` air / `180 km/h` rail). | `2–5x` speedup over Dijkstra on spatial rail/road | Single scalar weight (`time`), breaks on non-additive IRCTC distance-slab fares! | Complex when air speeds (`850 km/h`) dominate heuristic lower bound (forces near-zero guidance for trains!) | Moderate | **ADMISSIBLE HEURISTIC GOOD FOR CORRIDOR PRUNING ONLY** |
| **Bidirectional Search** | Searches forward from origin AND backward from destination simultaneously until meeting in the middle. | Requires knowing target arrival time in advance (rare when searching "depart on date"). | 2x faster for point-to-point fixed arrival | Breaks easily with Indian Railways overnight `dayOffset` & dynamic pricing | Hard with multi-day unknown arrival | Hard | **REJECT FOR FORWARD DEPARTURE SEARCH** |
| **Yen's $k$-Shortest Paths** | Finds the #1 route, temporarily deletes edges, and re-runs shortest path $k$ times to diversify. | Exact shortest $k$ loopless paths on positive edge weights. | `O(k * Dijkstra)` (`50–250 ms`), loops easily unless hub-collapsed | Single scalar weight | Good ONLY after candidate leg graph is built | Easy ("Top K alternatives") | **USE AT META-GRAPH LEVEL (3+ LEGS & CORRIDOR DIVERSITY)** |
| **Pareto Pruning / Dominance Filtering** | Discards any itinerary `B` if itinerary `A` arrives earlier, costs less/same, and has `<=` transfers/risk. | Mathematically preserves EVERY optimal trade-off! | `< 2 ms` on candidate pools (`< 10s` per hub) | **Exact Multi-Criteria** | Works identically across ALL mode pairs! | **Very Easy** | **MANDATORY POST-ASSEMBLY STAGE** |
| **Multi-Label Constrained Shortest Path (ML-CSP)** | Carries constraint labels (`railStopsUsed`, `maxWait`, `maxTransfers`, `totalWalkKm`, `modeMask`) along paths cleanly. | Exact satisfaction of `<= 2` transfers, no repeated stations, no 3-flight loops! | `< 30 ms` on bounded corridor hub graph (`~20–40` hubs) | **Exact Constraints + Pareto** | **Ideal for `3+ legs` (`T+B+F`, `T+T+B`, `B+F+B`)** | Moderate | **RECOMMENDED FOR 3+ LEG MODE COMPOSITION** |

---

## 2. Mode Composition & Hub Selection Architecture

### A. Chosen Strategy: **Hub-Indexed Multi-Layer Mode-Graph (ML-CSP + McRAPTOR)**
*(Replacing current 2-leg-only nested loops `[OBSERVED]` in `multimodalEngine.js:924-965`)*

- **1-Sentence Purpose:** Treat trains, flights, and buses as edges on a compact **Corridor Hub Graph** of `15–25` high-value geographic transfer hubs (junctions + local airports + bus termini) so 1-leg, 2-leg, and 3-leg (`maxTransfers = 2`) cross-modal chains assemble cleanly with `O(K * H)` time.
- **Everyday Analogy:** Instead of testing every possible bus stop in India, you pick the 15 main railway stations, airports, and bus stands shaped like an oval along your flight path, load schedules into those hubs, and let a label-checking planner string 1, 2, or 3 hops together cleanly.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** Going `Kanyakumari (CAPE) -> Shimla (SML)` (`2,800 km`): Origin has no airport, destination is narrow-gauge/hill bus (`Chandigarh IXC -> Shimla`). The Hub Selector picks:
  - End-cap gateway `Trivandrum (TVC/TRV)` (`Bus/Train -> Airport`)
  - Trunk mid-corridor hub `New Delhi (NDLS/DEL)` or `Chandigarh (CDG/IXC)`
  - 3-leg chain discovered via ML-CSP: **`Train/Bus (CAPE -> TVC) -> Flight (TRV -> IXC) -> Bus/Toy-Train (CDG/IXC -> SML)`**, obeying all MCT & non-cycle constraints!
- **What goes wrong without it:** `multimodalEngine.js` only loops 2 legs (`[l1, l2]`), completely failing to solve coastal-to-hill (`CAPE -> SML`) or off-airport-to-off-airport (`3+ legs`) routes (`maxLegsSeen <= 2` `[OBSERVED]`).
- **Pipeline Position:** Stage 5 (Graph Construction & ML-CSP Assembly).

### B. Hub Selection Method -> Recommended: **Hybrid Corridor Ellipse + Role-Stratified Scorer**
- **1-Sentence Purpose:** Pick a balanced set of railway junctions, pure aviation airports, and end-cap feeder gateways inside a straight-line oval so no single mode (like dense train stops) can lock another mode (`Flight+Flight`) out.
- **Everyday Analogy:** Setting separate checkout lanes at a supermarket (4 lanes for Trains/Buses, 4 Express lanes for Airports, 4 Feeder shuttles) so busy commuter shoppers never block air travelers from finding a flight connection.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** On `MAS -> JAT`: rail hubs (`BZA`, `NGP`, `ET`, `BPL`) fill the 4 rail lanes while Tier-B pure aviation hubs (`DEL`, `BOM`, `BLR`, `HYD`) keep dedicated flight lanes (`MAA->DEL->IXJ`), restoring `Flight+Flight` immediately!
- **What goes wrong without it:** `[OBSERVED]` `multimodalEngine.js:750-780` lets high train-count stations occupy the `flightQueries.slice(0, 6)` cap, dropping `Flight+Flight` to `0` on `MAS -> JAT`.
- **Where in flow:** Stage 5 Hub Catalog Construction (`composeModeGraphMlCsp`).

- **Comparison of Alternatives:**
  - *Detour Ellipse Only:* Clean geometry (`d(O,H) + d(H,D) <= alpha * d(O,D)` where `alpha = 1.24` for rail/bus, `1.28` when endpoint lacks airport within `240 km`), BUT admits sleepy rural stops with 1 daily train.
  - *Degree / Betweenness Centrality Only:* Always picks Delhi/Mumbai/Nagpur even when directly backtracking!
  - *Learned Hub Scores Only:* Cannot generalize to newly disrupted seasonal trains without history.
- **Recommended Formula (`[INFERRED]`):** Keep hubs ONLY if inside the Detour Ellipse (`geo.valid`) AND strictly stratify hub budgets:
  - **Tier A (`up to 4` Rail/Bus Junction Hubs):** High intersection degree + stops in both `O->H` and `H->D`.
  - **Tier B (`up to 4` Pure Airport Hubs):** Scored purely by `Flight` seat density & Tier-1/Tier-2 airport connectivity (independent of rail degree, unblocking **`Flight+Flight`**!).
  - **Tier C (`up to 2+2` End-Cap Access Gateways):** Nearest major airport/railhead within `240 km` of an airport-less origin or destination (enables **`Bus+Flight`**, **`Train+Flight`**, and **`3+ legs`**!).

---

## 3. Ranking & Risk-Adjusted Uncertainty Model

### Ranking Method: **Strict Safety Tier + Risk-Adjusted TOPSIS / Pareto Skyline**
- **1-Sentence Purpose:** Place safely confirmed non-waitlisted routes ahead of unverified/waitlisted options first, then rank the safe group by balanced speed, real fare, and missed-connection risk.
- **Everyday Analogy:** First separating flight tickets that actually have a confirmed seat from "Standby" passes, and ONLY then sorting the confirmed seats by quickest arrival and best price.
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** `Itin A` costs `₹2,200`, takes `28h`, confirmed, `210m` rail buffer (`P_miss = 0.08`). `Itin B` costs `₹1,580` (`WL 54`). Bucket rule always puts `Itin A` ahead of `Itin B`; TOPSIS compares `Itin A` cleanly against a `4h` `₹6,500` flight.
- **What goes wrong without it:** Waitlisted `WL 54` cheap trains beat real confirmed alternatives, or 62-minute tight connections before an expensive flight rank equally with safe 4-hour buffers.
- **Where in flow:** Stage 8 Ranking (`rankSafeMultiCriteria`).

- **Comparison:**
  - *Pure Weighted Sum:* Lets a super-cheap Waitlisted or 20-minute-risky train beat a slightly costlier Confirmed route.
  - *Pareto Front Alone:* Shows 18 ties without telling the traveler which 1–3 cards to click first.
  - *TOPSIS (Technique for Order of Preference by Similarity to Ideal Solution):* Measures normalized Euclidean distance of each valid itinerary from the virtual Ideal (`fastest, cheapest, lowest miss-risk`) and Anti-Ideal points AFTER hard confirmation gating!
- **Decision (`[INFERRED]`):**
  1. **Hard Confirmation Bucket (Never Mixed):** `CONFIRMED / BOOKABLE` strictly outranks `MIXED / RAC`, which outranks `UNVERIFIED (Schedule-Only)`, which strictly outranks `WAITLIST` (waitlisted itineraries MUST be suppressed or demoted behind all non-WL options).
  2. **Uncertainty-Adjusted Penalty (`riskAdjustedScore`):**
     Let `P_miss(slack, leg1DistKm, leg1Mode)` be the missed-connection probability `[0, 1]`, and `C_rebook` be the rebooking financial exposure (e.g., `100%` of downstream flight fare for Train->Flight, vs `~15%` for short-hop bus):
     $$U_{\text{cost}}(I) = \text{Fare}_{\text{known}}(I) + \lambda_{\text{time}} \cdot \big(T_{\text{total}}(I) + E[\text{recoveryWait}] \cdot P_{\text{miss}}\big) + P_{\text{miss}} \cdot C_{\text{rebook}}$$
  3. **Mode Diversity Guard (Pareto Stratified):** Within the top 6 UI "Featured Cards", guarantee distinct representation of `fastest`, `cheapest` (budget/surface), and `emergency` (if requested) across verified non-WL `combinationPair`s, followed by full Pareto-sorted explorer list.

---

## 4. Machine Learning Scope: Where ML Helps vs Where Rules Must Hold

| Task | Should ML Be Used? | Exact Model & Features | Offline Data Required | Evaluation Metrics & Activation Gate | Deterministic Fallback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Leg Delay & Missed-Connection Probability $P_{\text{miss}}$** | **YES** (calibrated quantile / survival model) | Gradient Boosted Quantile Regressor or Logistic Survival (`Q50, Q80, Q95` delay min given `trainType`, `routeCorridor`, `season/fog month`, `distanceKm`, `timeOfDay`). | `>= 50,000` real historical train/flight arrival delay tuples (from AeroDataBox/NTES/RailRadar status snapshots — currently **NOT collected**, `0` stored `[OBSERVED]`). | **Enable ONLY when:** Interval Coverage (`P90` hits `88–92%`), Calibration ECE `< 0.03`, Brier Score `< 0.12`. | Current deterministic log-logistic delay exceedance tail (`calculateTransferMissRisk` in `corridorGeometry.js`). |
| **Waitlist Confirmation Prediction (`WL -> CNF`)** | **YES** (calibrated binary classifier) | Calibrated XGBoost / Logistic Regression (`WL position`, `PQWL/RLWL/GNWL quota`, `daysToDeparture`, `classCode`, `trainNo`, `holidayFlag`). | `>= 100,000` historical PNR chart outcomes across quotas (currently **0** collected `[OBSERVED]`). | **Enable ONLY when:** ROC-AUC `>= 0.82`, Log Loss `< 0.45`, Brier Score `< 0.16`, isotonic calibration verified on holdout months. | Honest binary rule: treat `WL` strictly as `WAITLIST` (`Confirmation Unlikely / Uncertain — try Split-Route`), never invent a fake `% CNF`. |
| **Timetable Generation, Commercial Halts, Running Days, Fares** | **NEVER** | **ZERO ML PERMITTED.** Fares, halts, times, and booking eligibility are legal/contractual facts. | Official GTFS / licensed APIs only. | N/A — Any ML estimation violating factual data must be `DROP`ped by `EF-FR-001`/`EF-TR-*`. | Excluded cleanly or `UNAVAILABLE` label (`P-FAR-01`). |

---

## 5. Benchmark Plan Against Reference Solver

Before switching production traffic (`Phase 4`):
1. Run `reference_solver` (truth oracle on common snapshot) vs **New McRAPTOR + ML-CSP + Error Firewall** across **500 stratified OD pairs** (Metro trunk, Tier-2/3 rail junctions, Coastal/Hill off-airport routes, Renamed station aliases `MGS/ALD`, City groups `Delhi/Mumbai`, Short `<150km` STU bus corridors).
2. Measure:
   - **Direct Train Recall:** `>= 99%` of reference direct trains found (`P-DAY-01` & expiry handling).
   - **1-Transfer & 2-Transfer Coverage:** `100%` of fastest & cheapest Pareto-optimal itineraries recovered within bounded detour ellipse.
   - **Firewall Leak Rate:** **`0%`** `HARD` violations passing to UI on any candidate.
   - **P95 Latency:** `< 250 ms` warm-graph compute time (`< 1.8 s` total uncached API hydration).
