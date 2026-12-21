# Questions for You (`QUESTIONS_FOR_ME.md`)

> Please answer these **6 numbered questions** before I implement any changes (`Rule 4` & `Rule 4A`).

1. **Approval of Phase 3 Batches (`PR-001`–`PR-016`):**
   - **Question:** Which batches or change IDs do you approve me to implement on a new branch?
   - **Recommended Answer:** **`Approved Batch 1 (PR-001 to PR-006) and Batch 2 (PR-007 to PR-011)`** first (no paid services needed), and hold Batch 3 (`PR-012`–`PR-016`) until infra/budget decisions below are confirmed.
   - **Reason:** Batch 1 & 2 fix DPDP compliance, security/test hangs, and Mobile Lighthouse `50 -> 85+` immediately with zero external spend.

2. **Major Dependency Upgrade (`PR-003` — `react-router-dom` `6.30.6 -> 7.18.8`):**
   - **Question:** Do you approve upgrading `react-router-dom` from v6 to v7 (semver major) to clear the High ReDoS vulnerability (`GHSA-x8j4-g9rr-8j87`) failing `c13_dependency_vulnerabilities.test.mjs`?
   - **Recommended Answer:** **Yes, approve upgrading to `react-router-dom@7.18.8`** (with full 11-route Playwright verification).
   - **Reason:** No v6 patch exists in `npm audit`; staying on v6 leaves a High production vulnerability.

3. **Persistent GTFS/CSR Routing Host (`PR-013`):**
   - **Question:** Vercel serverless excludes `gtfs.db` (`2.43 GB`). Where should we deploy the persistent Node GTFS/CSR routing host (Railway / Fly.io / Render)?
   - **Recommended Answer:** **Fly.io or Railway persistent volume (`1–2 GB RAM`, ~$5–$10/mo)** running `transit_v2.csr` + `gtfs.db`.
   - **Reason:** Cuts cold `/api/recovery` latency from `20–74s` to `< 3s` and avoids Vercel's `30s` serverless timeout.

4. **Commercial API Plans (`PR-015` — `RailRadar` & `Open-Meteo`):**
   - **Question:** Both `RailRadar` free (`500 req/mo`) and `Open-Meteo` free forbid commercial use `[DOCUMENTED]`. Will you upgrade to paid commercial tiers (`RailRadar` ~₹699–999/mo + `Open-Meteo` commercial/self-host) before any public/monetised launch?
   - **Recommended Answer:** **Keep prototype non-commercial until Batch 1–2 are complete, then upgrade `RailRadar` to Starter Commercial and self-host/upgrade `Open-Meteo` before public launch.**
   - **Reason:** Prevents Terms-of-Service suspension or legal exposure upon launch.

5. **Paid B2B Bus Inventory (`PR-016`):**
   - **Question:** Should we pursue a redBus SeatSeller / AbhiBus affiliate/B2B API application now so bus legs show live fares instead of `null`?
   - **Recommended Answer:** **Yes, start SeatSeller/AbhiBus onboarding after Batch 2**, keeping `fare: null` ("Verify on RTC portal") honestly until approved.
   - **Reason:** Competitors (`redBus`, `ixigo`) show live bus fares natively; honest `null` is safe for prototype, not for commercial scale.

6. **Historical Delay & PNR Outcome Storage (`PR-014`):**
   - **Question:** Do you approve running `data/db/migrations/001_initial_railway_tables.sql` on your Supabase project so `.github/workflows/poll-delays.yml` can begin collecting real delay/PNR training data?
   - **Recommended Answer:** **Yes, run the migration on Supabase** after fixing `vercel.json` CSP (`PR-002`).
   - **Reason:** ML calibration (`N >= 50,000`) cannot begin until real outcome logging starts.
