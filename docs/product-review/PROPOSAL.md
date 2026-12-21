# Phase 3 — Prioritized Improvement Proposal (`PROPOSAL.md`)

> **Approval Gate (Rule 4A):** Zero product code has been modified. Implementation begins **only** after the founder replies `"approved"` naming change IDs (`PR-001`..`PR-016`) or batches (`Batch 1`, `Batch 2`, `Batch 3`).

---

## Batch Overview

### Batch 1 — Legal, Security, Build/CI & AI Honesty (Immediate Launch-Blocker Fixes)
- **`PR-001`**: Switch `src/utils/dpdpConsent.js` defaults from opt-out (`true`) to strict DPDP opt-in (`false`).
- **`PR-002`**: Fix `vercel.json` CSP `connect-src` to include `https://*.supabase.co` + add `robots.txt` disallow for Travelpayouts search pages.
- **`PR-003`**: Upgrade `react-router-dom` (`6.30.6` -> `7.18.8`) to eliminate High ReDoS (`GHSA-x8j4-g9rr-8j87`) and pass `c13`. *(Requires founder semver-major approval)*
- **`PR-004`**: Surface visible `errorClass` & offline label in `TravelMateAiChat.jsx` instead of silent fallback + fix 3 `heuristicParseQuery` bugs (`rajdhani`, `weekend`, SQL prefix).
- **`PR-005`**: Align `Home.jsx` (`"October 2026"`, `"Top 25 hubs"`) and `LegalDisclaimer.jsx` (`"circa 2016"`) with actual `gtfs.db` provenance + clearly watermark `SafetyMode.jsx` `SAMPLE_OFFLINE_ROUTE` as illustrative.
- **`PR-006`**: Fix `v3_error_firewall_and_properties.test.mjs` hang, fix `2/6` `tests/transport-upgrade/` failures, make `npm run test:mobile` exit non-zero on High issues, add missing `gtfs:validate` script, and create `.github/workflows/ci.yml`.

### Batch 2 — Mobile Performance, Accessibility & UI Polish (Score `50 -> 85+`)
- **`PR-007`**: Lazy-load `4.48 MB` `stationsData` on focus / `/api/trains/station-search` + split `index` bundle (`872 kB`) to fix Mobile Lighthouse (`50 -> >=85`, LCP `5.0s -> <=2.5s`, TBT `1,250ms -> <=200ms`).
- **`PR-008`**: Fix critical mobile `axe-core` `label` violation on `/` and `5` serious `color-contrast` violations across `/`, `/planner`, `/safety`.
- **`PR-009`**: Fix `232` High mobile issues (`>=44x44px` touch targets, `>=16px` inputs to stop iOS zoom, un-obscure mobile drawer controls).
- **`PR-010`**: Fix `[data-testid="planner-from-input"]` drift causing `16/35` live Playwright failures (`train_e2e_browser`, `c08`, `c14`).
- **`PR-011`**: Resolve `280` `launch-check` violations (purple gradients, emojis, em-dashes, slop copy, fake-proof flags).

### Batch 3 — Routing Engine V3, Persistent GTFS Host & Commercial Data (Post-Approval Infra)
- **`PR-012`**: Upgrade `raptorEngine.js` CSR from `Uint16Array` to `Uint32Array` (`buildTransitCsrV2.mjs`), remove `<32` & `slice(0,6)` truncation caps, fix cross-hub Pareto dominance, and align `featureFlags.js`.
- **`PR-013`**: Deploy persistent Node GTFS/CSR routing host (`2.43 GB` `gtfs.db` + `transit_v2.csr`) so Vercel `/api/recovery` drops from `20–74s` to `<3s`, and refresh `mumbai` GTFS before `2027-02-15`.
- **`PR-014`**: Enforce `calibrationGate` (`N >= 50,000`) visibly in `pnrPredictor.js` UI (band/disclaimer instead of fake point `%` until real data accumulates) + wire Supabase outcome logging (`001_initial_railway_tables.sql`).
- **`PR-015`**: Upgrade `RailRadar` & `Open-Meteo` to paid commercial plans (or AGPLv3 self-host Open-Meteo) prior to public monetisation.
- **`PR-016`**: Integrate paid B2B bus fare/inventory API (e.g., redBus SeatSeller) so bus legs display real ticket fares instead of `null`.
