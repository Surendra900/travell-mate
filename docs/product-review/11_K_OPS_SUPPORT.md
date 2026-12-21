# Area K — Operations, Support and Observability

**Rating:** `4 / 10` | **Status:** `VERIFIED` (`api/`, `scripts/`, `.github/workflows/`, `src/pages/AdminProviders.jsx` inspected).

---

## 1. Plain-English Summary
TravelMate has an `/admin/providers` diagnostic page (`AdminProviders.jsx`) protected by Clerk admin RBAC (`401` when logged out `[OBSERVED]`), structured JSON logging (`api/_logger.js`), and a daily `.github/workflows/poll-delays.yml` job. **However, operational readiness is weak**: there is **no CI pipeline** (`ci.yml` missing) to run `npm test` / `npm run build` on PRs, `npm test` itself hangs >180s, there is **no external error monitoring/alerting** (Sentry/Datadog/Uptime), no automated DB backup/GTFS expiry alert (so `mumbai` expiring `2027-02-15` would fail silently), and no user feedback/ticketing loop beyond `/api/contact`.

---

## 2. Operational Gaps (`[OBSERVED]`)
1. **No CI Gate:** `.github/workflows/` has only `poll-delays.yml`. Broken tests (`c13`, `v3` timeout, `transport-upgrade`, `16/35` live browser tests) can be merged unnoticed.
2. **GTFS Expiry Blindspot:** `mumbai` suburban feed expires `2027-02-15` (`< 2 months`); `npm run gtfs:validate` referenced in code comments does not exist in `package.json` (`Missing script: "gtfs:validate"` `[OBSERVED]`).
3. **No Live Quota / Error Alerting:** When `RailRadar` (`500 req/mo` free) or `RailCore` hits rate limits, errors are logged to stdout (`api/_logger.js`) with no founder alert.
4. **Incident Runbook:** No rollback or key-rotation runbook verified in ops scripts.
