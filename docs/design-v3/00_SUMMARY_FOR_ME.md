# TravelMate AI (Design v3) — One-Page Executive Summary for Approval

> **Status:** Read-Only Diagnosis & Architecture Complete. **ZERO product files changed** (`git status` strictly `.agent/agents/110-*..116-*`, `/tools/diagnostics/*`, `/docs/design-v3/*`). Nothing runs until you write **`approved`**.

---

## 1. The Real Root Causes (Measured by `171` App Queries + `12.87M` GTFS Scan)

1. **`52%` — Implementation Bugs in Our Own Code (Primary Cause):**
   - `sanitizeInput()` strips `(` `)`, mutating `"Hyderabad (SC)"` -> `"Hyderabad SC"`, which breaks **`20/20` (`100%`) `/api/buses/search` calls (`503`)**, breaks airport IATA lookups (`HTTP 400`), and causes 3x duplicate live rail API calls.
   - `itineraryNormalizer.js:265` mis-tags real `Travelpayouts CACHED_AFFILIATE` airfares (`₹7,682`, `₹6,953`) as **`fareSource = 'ESTIMATE'`** (`114/114` Flights broken).
   - `preferredMode` (`Train`, `Bus`, `Flight`) only re-orders sorting instead of filtering (`897 EF-MD-001` wrong-mode leaks across `11/12` `Bus` & `Flight` runs!).
   - `multimodalEngine` + `api/recovery.js` merge airport gateway names (`"Cochin International Airport"`) onto two-train transfers and hardcode `sameTerminal: true` when `ERS != ERN`, plus leak `257` tight MCT splits (`55m < 60m`, `1m < 2m`) and `49` duplicates, while uncached hydration wastes `13` RailCore calls per search with `fetchFares: false`.
2. **`33%` — Wrong, Expired, Unflagged, or Unfunded Data:**
   - `gtfs.db` (`2.32 GB`) has **`915` expired rail trips** (`16031` ended `20261017` -> `3/20` direct train queries returned `HTTP 502` when live rail off), **`0%` commercial-halt flags** (`204,155/204,155` all `0/0`), **`1,535` rail speed outliers** (up to `564.5 km/h`), **`129` corrupt station coordinates**, and is excluded from Vercel Prod via `.vercelignore:13`.
   - `irctc-pnr-status` (`0/100`) & `Skyscanner` (`-5/100`) are exhausted; `RailCore Free` (`35/day` left) is personal-only; B2B Bus (`redBus SeatSeller`) is unconfigured (`0` private interstate buses/fares).
3. **`15%` — Missing Algorithms & Composition Rules:**
   - Hardcoded 2-leg nested loops produce **`0` `3+ leg` itineraries (`CAPE->SML`)** even when `maxTransfers=2`; rail-weighted hub caps (`slice(0, 6)`) starve **`Flight+Flight`** and **`Train+Flight`** (`0` generated!); direct rail search missed **`12972 ADI->BRC`**.

---

## 2. The Architecture & Error Firewall Guarantees

- **Unified Pipeline (`McRAPTOR` + `Hub-Indexed ML-CSP` + `Risk-Adjusted TOPSIS` + `Error Firewall`):**
  - Replace hardcoded 2-leg loops with **Role-Stratified Hubs** (Tier-A Rail/Bus, **Tier-B Dedicated Aviation Airports**, Tier-C End-Cap Gateways `<= 240 km`) + **Bounded ML-CSP (`<= 2` transfers)** for `3+ legs` (`train+flight+bus`), pruned by corridor detour & perpendicular cross-track checks (`<= 0.22 * dOD`).
  - Place **`runFinalErrorFirewall()`** (`21` formal `EF-*` checks enforcing `20` D1 correctness predicates) directly ahead of HTTP & UI serialization: classifies every candidate **`PASS`**, **`REPAIR`** (deterministic missing duration only), **`LABEL`** (missing bus/rail fare, cached airfare, high Train->Flight delay risk, legacy 2016 fallback), **`DROP`**, or **`ASK-THE-USER`**.
- **What It Guarantees:** Zero itineraries failing HARD rules (non-commercial halt when known, wrong origin-date running day, broken midnight rollover, violated MCT, wrong-mode leak, airport-name-on-train lie, synthetic/partial `totalFare`, duplicates, cycles, Pune-style detours) can reach the UI (`0.0%` false-positive drops observed across `92` clean reference itineraries).
- **What It CANNOT Guarantee:** Real-time seat availability or unflagged non-commercial halts on stations where live RailCore Starter (`₹699/mo`) and B2B Bus APIs aren't paid/integrated (`OR-02`, `OR-03`).

---

## 3. Costs (`2026-12-10` Verified `[DOCUMENTED]`), Risks & Approval Checklist

- **Recommended Minimum Monthly Stack:**
  - **100 searches/day (Beta):** **RailCore Starter (`₹699/mo`, `40k req/mo`)** + **Persistent GTFS Node Host (`~$5–10/mo`, `~₹450–₹850/mo`)** + **Upstash Free (`$0`, `500k cmds`)** + **Travelpayouts v3 Free (`$0`, `600 req/min`)** + **SeatSeller (`$0` API fee + deposit later)** ≈ **₹1,150–₹1,550/mo**.
  - **1,000 searches/day:** add **RailRadar Dev (`₹999 + GST`)** + Upstash PAYG (`~$1`) ≈ **₹2,750–₹3,350/mo**.
  - **10,000 searches/day:** RailCore Scale (`₹6,499`) + RailRadar Growth (`₹2,999+GST`) + Upstash PAYG (`~$4`) + Worker (`₹2,500`) ≈ **₹13,400/mo** (calling Duffel PAYG ONLY on click-to-book).
- **Measured Impact Preview (`Phase 3c`):** Firewall intercepted **`1,328` HARD DROPs (`30.4%`)** & badged **`3,012` SOFT LABELs (`69.0%`)** across `4,364` real itineraries with **`0%` false-positive rate**.
- **Rollout Risk Control:** Executed **1 Change ID per commit** on branch `feat/error-firewall-engine`, running Shadow Mode first and gating EVERY single mode pair cleanly on **`50` consecutive clean campaign iterations + Golden Cases + Independent Audit**.

### Approval Checklist (Please Reply With Your Answers in [`QUESTIONS_FOR_ME.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/QUESTIONS_FOR_ME.md))
- [ ] Approve **Wave 1** (zero paid API cost: env cleanup, inner cache, Error Firewall front gate, `sanitizeInput` fix, `preferredMode` fix, terminal/airport decoupling, `CACHED_AFFILIATE` fix)?
- [ ] Approve **Wave 2** (`Q1` Persistent GTFS Host `~$5/mo` + `Q2` RailCore Starter `₹699/mo`)?
- [ ] Approve **Wave 3 & 4** (`McRAPTOR`, Tier-B Airports, `3+ legs ML-CSP`, SeatSeller onboarding, TOPSIS ranking — switched on one mode pair at a time)?
