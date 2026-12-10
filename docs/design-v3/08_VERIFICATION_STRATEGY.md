# 08 — Verification & Rollout Strategy (Design D6)

> Every verification pillar below follows **Plain English First** (purpose, analogy, tiny illustrative example, failure mode if omitted, pipeline role) and states honestly what verification proves vs cannot prove.

---

## 1. Seven Verification Pillars

### Pillar 1: Differential Testing (`New Engine` vs `Reference Solver`)
- **Purpose:** Catch subtle search bugs, missing trains, wrong running days, and wrong wait math by comparing our fast production router against the slow brute-force Reference Solver on identical snapshots.
- **Everyday Analogy:** Solving 200 math problems with a fast shortcut formula AND with slow finger-counting—if the two ever disagree, investigate immediately!
- **Tiny Worked Example (`ILLUSTRATIVE, NOT REAL DATA`):** On random seed `seed=4209`, query `Mas -> Jat (2026-12-31)`. Reference Solver finds `1` direct (`16031`), production finds `0` (`false` expiry bug) -> immediate differential mismatch alert!
- **What goes wrong without it:** Fast optimizations (`CSR`, pruning caps) quietly drop valid direct or split trains while unit tests still pass.
- **Pipeline Position:** Pre-merge CI gate (`>= 250` random & stratified seeds logged) + Shadow Mode comparison.

### Pillar 2: Property-Based Testing (Fuzzing D1 Predicates)
- **Purpose:** Auto-generate thousands of randomized itineraries (crossing midnight, `dayOffset = 0..4`, zero fares, same-station vs cross-terminal transfers, missing provenance) to verify **every single `D1` predicate (`P-PRV-01` .. `P-MOD-01`) triggers its exact Firewall code without crashing or leaking**.
- **Everyday Analogy:** Trying every possible fake passport trick (wrong birth year, smeared ink, future stamp, missing photo) at the security scanner to prove none slip through.
- **What goes wrong without it:** Example-based unit tests only test the 3 dates the developer thought of, missing 23:55 -> 00:05 Dec 31 rollover edge cases.
- **Pipeline Position:** Unit/property test suite (`npm test` Phase 4).

### Pillar 3: Metamorphic Relations (Oracle-Free Consistency Tests)
- **Purpose:** Verify engine invariants that MUST hold even when we do not know every live fare in advance:
  1. **Date-Shift Invariance (Daily Trains):** Shifting query date `+1` day on a daily train shifts all leg `departureDate`/`arrivalDate` by `+1` day while keeping `durationMin` & `waitMin` identical.
  2. **Monotonic Addition:** Adding an extra hypothetical service must NEVER remove a previously top Pareto itinerary.
  3. **Provider-Permutation Invariance:** Shuffling input order of providers/rows returned from API must NOT alter the resulting valid set or chosen best itineraries.
  4. **Strict Mode Filter Monotonicity:** Filtering to `preferredMode = X` MUST return a strict subset of `preferredMode = All` containing ONLY legs of mode `X` (`P-MOD-01`).
- **Everyday Analogy:** Whether you weigh apples before bananas or bananas before apples on a grocery scale, the total weight and apple-only price must stay identical.
- **What goes wrong without it:** Order-dependent caps like `.slice(0, 6)` (`[OBSERVED]` in `multimodalEngine.js:783`) silently discard valid routes depending purely on JSON arrival order.
- **Pipeline Position:** Automated CI verification (`npm test`).

### Pillar 4: Fault Injection (Chaos Provider Simulation)
- **Purpose:** Simulate every real failure class (`429 Quota Exhausted`, `502 Bad Gateway`, `HTML page instead of JSON` like RailKit `[OBSERVED]`, `15s Timeout`, `stale cache 48h`, `null` fares, `non-commercial pickup_type=1`, contradictory `confirmed` on `WL`) and verify Error Firewall produces honest **`DROP` / `LABEL` / empty+alternatives**, NEVER a silent fallback disguised as real seats.
- **Everyday Analogy:** Pulling the power plug and feeding blank paper into a smoke alarm during fire drill testing to make sure it beeps loudly instead of blinking "All Good".

### Pillar 5: Golden Regression Suite & Recorded Real-Payload Replay
- **Purpose:** Lock in exact expectations for **25+ real-world Indian cases** (including the user's `Chennai -> Jammu Tawi 2026-12-31`, `Kayankulam -> Visakhapatnam`, `Rajahmundry -> Kayankulam`, `Kanyakumari -> Shimla`, `Delhi -> Pune -> Chennai` blocked detour, `ERS -> ERN` vs `COK` name leak, `12641` origin-date rollover, `16031` MCT, `Travelpayouts EMPTY_VALID`, `RailCore` partial missing fares) using saved frozen provider JSON snapshots so CI runs 100% deterministically offline.

### Pillar 6: Mutation Testing of Error Firewall Rules
- **Purpose:** Deliberately break each Firewall rule (`>` vs `>=`, flip `||` to `&&`, drop `sameTerminal` check, delete `fareSource === 'ESTIMATE'` check) and assert our test suite catches **>= 95%** of injected mutants (`mutation score`).
- **Everyday Analogy:** Hiding one deliberately bad widget inside a factory batch to prove the quality inspectors actually notice it.

### Pillar 7: Shadow Mode & Phased One-Mode-Pair-at-a-Time Rollout
- **Rollout Sequence:**
  1. **Firewall Front Gate FIRST** (`all modes`) — blocks bad itineraries even before routing upgrades land.
  2. `train+only` (direct + quota hopper) -> gate check -> flip flag.
  3. `train+train` (McRAPTOR + 2-PNR split) -> gate check -> flip flag.
  4. `train+bus` & `bus+train` & `bus+bus` -> gate check -> flip flag.
  5. `flight+only`, `flight+flight`, `train+flight`, `flight+train`, `bus+flight`, `flight+bus` -> gate check -> flip flag.
  6. `3+ legs` (`ML-CSP` with `maxTransfers = 2`) -> gate check -> flip flag.
- **Mandatory Promotion Gate per Mode Pair:**
  - **`50` consecutive clean differential iterations** with fresh random seeds (`0` HARD firewall leaks, `0` crashes)
  - **`100%` pass** on Golden Cases & Fault Injection
  - **Independent Audit (`Release Gatekeeper: GO`)** reviewing shadow-mode diff logs (`false positive rate < 1%`)
  - Instant **`feature flag` env rollback** ready per mode pair (`ROUTING_V3_ENABLED_MODES=...`).

---

## 2. Honest Limitations: What Testing CAN and CANNOT Guarantee

- **Testing CAN guarantee:** Zero software bugs in date rollover arithmetic, MCT enforcement, synthetic fare bans, corridor geometry filtering, mode filtering, UI card labelling, deterministic crash recovery, and zero discrepancy against our configured data snapshot (`reference_solver`).
- **Testing CANNOT guarantee:** Live Indian Railways / airline accuracy if upstream data itself is blind or wrong — specifically:
  1. When GTFS `indian-railways` omits commercial halt flags (all `204,155` rows `0/0` `[OBSERVED]`) AND live API quota is exhausted, NO automated test on offline files can detect a newly introduced operational-only halt without live API / operator data.
  2. When B2B Bus partner credentials or live Flight keys (`Skyscanner` / live `Duffel`) are absent, tests cannot invent commercial fares or seat inventories.
  3. Live seat availability changes every second on IRCTC; a cached result (`<= 5 min`) can become waitlisted before user checkout. Honest **`LABEL`** warnings remain permanently mandatory.
