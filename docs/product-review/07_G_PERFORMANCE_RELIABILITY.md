# Area G — Performance and Reliability

**Rating:** `5 / 10` | **Status:** `VERIFIED` (measured fresh on `vite build` + `vite preview` Lighthouse; cold `/api/recovery` external rail latency `NOT ANALYSED` live to preserve API quota).

---

## 1. Plain-English Summary
Desktop production performance is strong (**94 / 100**, `1.6s` LCP, `80 ms` TBT), **but Mobile performance is critically slow at 50 / 100** (`5.0s` LCP, `1,250 ms` TBT, `0.16` CLS). On low-bandwidth Indian 3G/4G phones, shipping an `872.18 kB` main bundle plus a `4.48 MB` `stationsData` asset causes `4.4s` of main-thread work and `1.8s` JS bootup time. On the backend, `/api/recovery` cold multi-hub fan-out calls remain `20–74s` without a persistent GTFS routing host, exceeding Vercel's `30s` serverless timeout (`vercel.json` sets `maxDuration: 30` on `api/recovery.js`).

---

## 2. Production Lighthouse Metrics (`vite preview` @ `127.0.0.1:4173`) `[OBSERVED]`

| Metric | Mobile | Desktop | Target | Gap |
| :--- | :---: | :---: | :---: | :--- |
| **Performance Score** | **50** | **94** | `>= 85` | **-35 pts** on Mobile |
| **FCP** | `0.8 s` | `0.3 s` | `<= 1.8 s` | Pass |
| **LCP** | **`5.0 s`** | `1.6 s` | `<= 2.5 s` | **+2.5 s** over target |
| **TBT** | **`1,250 ms`** | `80 ms` | `<= 200 ms` | **+1,050 ms** over target |
| **CLS** | **`0.16`** | `0.029` | `<= 0.10` | **+0.06** over target |
| **Accessibility** | `91` | `96` | `>= 95` | Mobile contrast/label |
| **Best Practices / SEO** | `77` / `100` | `77` / `100` | `>= 90` | Best Practices `77` |

---

## 3. Reliability & Timeout Risks (`[OBSERVED]`)
1. **Vercel 30s Timeout vs 20–74s Cold Recovery:** `vercel.json` configures `maxDuration: 30` for `api/recovery.js`, which will hard-timeout (`504`) whenever live multi-hub fan-out exceeds 30s.
2. **Silent Fallback in `TravelMateAiChat.jsx:154-194`:** Catches `/api/assistant` failures and silently runs local `generateSmartAiReply` without displaying `errorClass` or `requestId` (violates Rule 3.2).
3. **Missing Monitoring & Alerting:** `src/utils/errorMonitoring.js` & `api/_logger.js` log locally/console; no external APM/Sentry or uptime alert is wired.
