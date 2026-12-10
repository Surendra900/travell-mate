# TravelMate AI — Design v3 Architecture, Experimental Diagnosis & Change Proposal

> **Start Here.** Everything under `/docs/design-v3/` was produced strictly read-only (`ZERO` edits to product code `src/`, `server/`, `api/`, `shared/`, `tests/`).  
> **Approval Gate:** Implementation on branch `feat/error-firewall-engine` begins **only after you reply `"approved"`** (or specify which Change IDs `CHG-*` to apply).

---

## Recommended Reading Order

1. **[`00_SUMMARY_FOR_ME.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/00_SUMMARY_FOR_ME.md)** — **1-Page Executive Summary**: real root causes (`52%` implementation bugs, `33%` data/plan gaps, `15%` algorithms), design summary, Error Firewall guarantees, costs, and YES/NO approval checklist.
2. **[`QUESTIONS_FOR_ME.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/QUESTIONS_FOR_ME.md)** — `7` numbered decisions needed from you (`Q1`–`Q7`), each with recommended answer first.
3. **[`OBSERVATION_REQUESTS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/OBSERVATION_REQUESTS.md)** — `4` safe manual confirmation checks you can inspect directly in ConfirmTkt/RailCore (`OR-01`–`OR-04`, zero scraping).
4. **[`12_BEFORE_AFTER.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/12_BEFORE_AFTER.md)** — `18` real BEFORE -> AFTER Phase 1 cases + **Phase 3c Measured Prediction** (`1,328` HARD drops, `3,012` SOFT labels across `4,364` itineraries; **`0%` false-positive drops** on `92` clean reference paths).
5. **[`11_CHANGE_PROPOSAL.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/11_CHANGE_PROPOSAL.md)** — Exact registry of all **`14` proposed changes (`CHG-01`..`CHG-14`)**, short `"PROPOSED, NOT APPLIED"` code sketches, rollback flags, and 4-wave rollout order.

---

## Full Phase 1 & Phase 2 Reference Library

| Document | Scope |
| :--- | :--- |
| **[`01_DIAGNOSIS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/01_DIAGNOSIS.md)** | Experimental logs (`111` multimodal + `60` single-mode runs + `3` prod checks + `12.87M`-row GTFS scan) and failure counts by error code & mode pair. |
| **[`02_ROOT_CAUSES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/02_ROOT_CAUSES.md)** | Ranked root causes classified into `(A) Data`, `(B) Implementation Bug`, `(C) Algorithm/Rules` with file/line evidence. |
| **[`03_CORRECTNESS_SPECIFICATION.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/03_CORRECTNESS_SPECIFICATION.md)** | `20` formal `D1` correctness predicates (`HARD`/`SOFT`), plain-English-first. |
| **[`04_ERROR_FIREWALL.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/04_ERROR_FIREWALL.md)** | Master Mermaid Error Firewall, 8 stage checkpoints, mode-pair matrices for all **10 mode combinations**, and full **`21`-rule `EF-*` Error Catalog**. |
| **[`05_ADVANCED_ALGORITHMS_AND_MODELS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/05_ADVANCED_ALGORITHMS_AND_MODELS.md)** | Trade-off matrix of 11 algorithms (`McRAPTOR`, `Hub-Indexed ML-CSP` for `3+ legs`, `Role-Stratified Hubs`, `Risk-Adjusted TOPSIS`, gated ML delay/WL rules). |
| **[`06_DATA_CONTRACTS_AND_QUALITY.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/06_DATA_CONTRACTS_AND_QUALITY.md)** | Strict schemas (`CanonicalPlace`, `NormalizedLeg`), `DQ-*` outlier/expiry gates, and `.vercelignore` prod parity rule. |
| **[`07_FUNCTION_SPEC.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/07_FUNCTION_SPEC.md)** | Full specification & pseudocode for all `12` modular functions (`resolveTravelInput` .. `recordFirewallTelemetry`). |
| **[`08_VERIFICATION_STRATEGY.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/08_VERIFICATION_STRATEGY.md)** | Differential, property-based, metamorphic, fault injection, golden replay, mutation testing (`>=95%`), and 50-iteration Shadow Mode gates. |
| **[`09_WORKED_EXAMPLES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/09_WORKED_EXAMPLES.md)** | Paper simulations across `MAS->JAT 2026-12-31`, all 10 mode pairs, provider failure, missing halt flags, missing fare, and midnight rollover. |
| **[`10_DATA_AND_PLAN_REQUIREMENTS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/10_DATA_AND_PLAN_REQUIREMENTS.md)** | Provider field matrix, official plan URLs & limits (`checked 2026-12-10`), exact cost math at `100`, `1,000`, `10,000` searches/day. |
| **[`GLOSSARY.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/GLOSSARY.md)** | Plain-English definitions & evidence-tag legend. |
| **[`REVIEW_LOG.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/design-v3/REVIEW_LOG.md)** | Complete record of Passes 1–7, Red Team counterexamples & fixes. |

---

## Standalone Diagnostic Prototypes (`/tools/diagnostics/`, Zero Product Imports)
- [`tools/diagnostics/data_quality_scan.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/data_quality_scan.mjs)
- [`tools/diagnostics/reference_solver.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/reference_solver.mjs)
- [`tools/diagnostics/error_firewall_prototype.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/error_firewall_prototype.mjs)
- [`tools/diagnostics/run_phase1_diagnosis.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/run_phase1_diagnosis.mjs)
- [`tools/diagnostics/test_firewall_mutations.mjs`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/tools/diagnostics/test_firewall_mutations.mjs) (`11/11` passing)

## Reused Baseline Documentation (`/docs/` & `.agent/agents/`)
- Prior investigations linked without duplication: [`docs/trains/ROOT_CAUSES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/trains/ROOT_CAUSES.md), [`docs/pipeline/ROOT_CAUSES.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/pipeline/ROOT_CAUSES.md), [`docs/accuracy/PROVIDER_DECISION.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/accuracy/PROVIDER_DECISION.md), [`docs/research/IRCTC_CONFIRMTKT_ALGORITHMS.md`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/research/IRCTC_CONFIRMTKT_ALGORITHMS.md).
- Specialist team profiles under `.agent/agents/` (existing `11`–`22`, `70`–`98` plus newly added `110`–`116`).
