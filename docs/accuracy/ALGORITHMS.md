# Transit Graph Algorithms, Spatial Indexing & Ranking Mathematics (`/docs/accuracy/ALGORITHMS.md`)

**Date:** 2 December 2026 | **Requirements:** `R1a`, `R1b`, `R1c`, `R1d`, `R1e`, `R1f`, `R1g`, `R1h`  
**Agents:** Routing Algorithm Scientist (`70`), Route Engine Architect (`11`), Combination Engine (`15`), Resilience (`19`)

---

## 1. Public Transit Data Model (`R1a`)

TravelMate represents Indian intercity transit as a time-expanded public transit timetable graph:
- **Nodes ($V$):** Canonical entities from `shared/data/stations.json`, `airports.json`, and `terminals.json` carrying unique ID (`IN-RAIL-*`, `IN-AIR-*`, `IN-BUS-*`), WGS84 coordinates, city-terminal cluster (`city_groups.json`), junction tier flag, and operational status (`442` goods/cabin nodes excluded).
- **Trips & Stop Events:** Every rail trip consists of monotonically ordered stops $s_0, s_1, \dots, s_k$ with cumulative trip-relative arrival and departure timestamps ($\text{absMin} = (\text{day} - 1) \times 1440 + \text{minInDay}$), resolving cross-midnight & multi-day train transitions deterministically while displaying IST (`Asia/Kolkata`) clock & date offsets cleanly.
- **Compressed Sparse Row (CSR) Memory Layout (`R1h`):** Precomputed by [`data/etl/buildRoutingIndex.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/data/etl/buildRoutingIndex.mjs) into `shared/data/raptor_meta.json` (`1,032 KB`) + flat `Uint16Array` binary `shared/data/raptor_csr.bin` (`4.17 MB`, zero object allocation over `417,080` stops). Cold load dropped from `696.8 ms` to `~32 ms`, and indexed queries execute in **`< 18 ms` cold / `< 5 ms` warm** (`Guard P-04 < 50 ms`).

---

## 2. Algorithm Selection: RAPTOR vs. Dijkstra & CSA (`R1b`)

| Algorithm | Complexity / Property | Verdict for TravelMate India Network |
| :--- | :--- | :--- |
| **RAPTOR (Selected)** *(Round-Based Public Transit Routing)* | Scans routes per transfer round $k = 1, 2$; naturally computes exact Pareto-optimal frontiers across $(\text{arrival time}, \text{transfers}, \text{fare})$; $O(k \cdot \sum \|r\|)$ linear TypedArray scan with no priority-queue overhead | **PRIMARY ENGINE:** Guarantees direct-first ($k=1$) precedence, clean 1-stop recovery ($k=2$), zero heap churn on 5,208 trains, and sub-15ms execution. |
| **CSA (Connection Scan)** | Sorts elementary connections by departure time; ultra-fast for single-day earliest arrival | Rejected as primary because 5,208 Indian multi-day trains (1–3 days per run) with unknown static operating weekdays require periodic stop-sequence scans rather than a single fixed-day connection table; best suited once full daily CRIS trips exist. |
| **Naive Edge-Weighted Dijkstra** | Expands edges greedily using static link weights; explodes on transfer MCT conditions & time-dependent waiting | Used only as an independent reference shortest-path comparator inside `/tests/campaign/referenceSolver.mjs` (`R7c`) to cross-verify corridor shortest paths. |

---

## 3. Geometric Corridor Pruning (`R1c`)

Given origin coordinates $O$, candidate transfer hub $H$, destination coordinates $D$, and great-circle Haversine distance $d_{OD} = d(O, D)$, $d_1 = d(O, H)$, $d_2 = d(H, D)$:
1. **Cluster & Micro-Leg Exclusion:** Reject $H$ if $\text{cluster}(H) \in \{\text{cluster}(O), \text{cluster}(D)\}$ (blocks Delhi–Nizamuddin–Chennai `DLI->NZM->MAS` fake splits) or if $\min(d_1, d_2) < \min(60, \max(25, 0.14 \cdot d_{OD}))$.
2. **Mode-Specific Ellipse Ratio:** Require total ellipse detour
   $$\frac{d_1 + d_2}{d_{OD}} \le \begin{cases} 1.15 & \text{rail+rail } (d_{OD} > 600\text{ km}) \\ 1.20 & \text{rail+rail } (d_{OD} \le 600\text{ km}) \\ 1.22 & \text{multimodal flight mix } (d_{OD} > 600\text{ km}) \end{cases}$$
   and strictly $d_1 < 0.92 \cdot d_{OD}, \; d_2 < 0.92 \cdot d_{OD}$ (rejects overshoot / zero-progress loops).
3. **Spherical Cross-Track Deviation ($d_\perp$):** Compute perpendicular off-axis distance from great circle $O \to D$:
   $$d_\perp = \left|\arcsin\left(\sin\frac{d_1}{R} \sin(\theta_{OH} - \theta_{OD})\right)\right| \cdot R$$
   Reject whenever $d_\perp > \max(120\text{ km}, 0.24 \cdot d_{OD})$ (or $0.30 \cdot d_{OD}$ for flights).
4. **Along-Track Forward Projection ($p$):**
   $$p = \frac{d_{OD}^2 + d_1^2 - d_2^2}{2 d_{OD}^2} \in [0.06, 0.94]$$
   **Empirical Verification (`Delhi -> Chennai`, $d_{OD} \approx 1,755\text{ km}$):** Pune yields $d_1 + d_2 \approx 2,084\text{ km}$ (ratio `1.188 > 1.15`, $d_\perp \approx 485\text{ km} > 421\text{ km}$), so **Pune is rejected by both bounds**, while Grand Trunk junctions **Gwalior (`1.002`), Bhopal (`1.006`), Nagpur (`1.001`), Wardha (`1.000`), and Warangal (`1.000`)** pass cleanly.

---

## 4. Connection Feasibility, Delay Risk & Pareto Tiers (`R1d`–`R1g`, `R5a`)

- **Minimum Connection Time (MCT):** Same-station rail–rail trunk junction `45m`, minor junction `35m`, cross-terminal metro `90–105m`, rail–bus `60–105m`, rail/bus–flight departure `180–210m`, flight arrival–surface `120m`; upper wait bounded at `720m (12h)`.
- **Transfer Miss-Risk Probability:** Given slack $s$ and observed or baseline haul delay expectation $\mu(d_1, \text{trainType})$, buffer $B = s - \text{MCT} - \Delta_{\text{obs}}$, exceedance probability approximates $P(\text{delay} > B) = \min(0.88, \max(0.02, 0.72 e^{-0.95 \max(0, B-5)/\sigma}))$.
- **Segment Fares & Non-Dominated Pareto Frontier:** Leg distances are derived from coordinate Haversine $\times 1.16$ winding factor clamped to total train distance, priced by class-specific slab rates (eliminating flat `₹986` / `150 km` estimates). Non-dominated split options across $(\text{duration}, \text{fare}, \text{missRisk})$ are assigned to **`paisa-vasool`**, **`emergency-express`**, and **`smart-balanced`** tiers while enforcing **distinct intermediate `hubCode` across cards** and **strictly sorting Direct options before Split recovery** (`directFirstApplied: true`).
