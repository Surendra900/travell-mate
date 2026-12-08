# Data Freshness SLAs, Quota Protection & Honest ML Policy (`/docs/accuracy/FRESHNESS_AND_ML.md`)

**Date:** 2 December 2026 | **Requirements:** `R3a`, `R3b`, `R3c`, `R3d`, `R5a`, `R5b`, `R5c`  
**Agents:** Realtime Data Engineer (`72`), Prediction ML Engineer (`74`), Resilience (`19`)

---

## 1. Freshness Targets & Cache Partitioning (`R3a`, `R3d`)

| Data Type | Freshness / TTL Target | Cache Key Dimensions | Outage / Stale Fallback | UI Indicator |
| :--- | :---: | :--- | :--- | :--- |
| **Station Master & Airports** | Daily (`86,400s`) | Version hash (`v2.6.0-master`) + query | Local bundled master JSON + optional live autocomplete | `TIMETABLE` / Master badge |
| **Train Schedules Between Stations** | **`120s` (2 min)** | `from`, `to`, `rawFrom`, `rawTo`, `date`, `classCode`, `quota`, `passengers` | 1) Stale L1 cache (`360s`) tagged `stale: true`<br>2) DataMeet local timetable tagged `TIMETABLE` | Exact IST `"Last updated"` + `"Data may be outdated"` banner when `stale` or `> 5m` old |
| **Seat Availability & Fares** | **`90s`** | `trainNo`, `from`, `to`, `classCode`, `quota`, `dateIso`, `adults` | Honest timetable slab fare estimate (`estimated: true`) | Non-confirmed fare disclaimer |
| **Flight Live Fares (Skyscanner)** | **`180s` (3 min)** | `dep`, `arr`, `date`, `airline`, `passengers`, `providerDigest` | Stale L1 snapshot or error (never fakes flights) | Exact `"Last updated"` + provider attribution |
| **Live Train Running & Station Board** | **`60s` (1 min)** | `trainNo`/`code`, `from`, `dateStr`, `startDay` | Honest `Live delay unavailable` notice | SSE incremental updates via `/api/recovery?action=stream` |
| **PNR Status** | **`60s`** | `pnr` (in-memory only, zero PII persistence) | Error feedback, never fake confirmed status | DPDP 2023 compliant transient badge |

---

## 2. Single-Flight Coalescing, Redis Pipeline & Circuit Breakers (`R3b`)

- **Fixed Upstash REST Write Bug:** Replaced broken JSON `{ value, ex }` writes in `api/_cache.js` with proper Upstash REST `/pipeline` (`['SET', key, payload, 'EX', ttlSeconds]`).
- **Single-Flight Request Coalescing (`IN_FLIGHT` Map):** Concurrent misses on identical query tuples await a single upstream HTTP promise (`coalesced: true`), eliminating duplicate quota burn spikes.
- **Circuit Breakers & Soft Quota Ceilings (`server/adapters/types.js`):** Hard errors (`401`, `403`, `429`) or `3` consecutive failures open the circuit breaker (`120s–600s` cooldown) and `85%` of configured daily quota triggers graceful degradation (`TIMETABLE` provenance).

---

## 3. Honest ML & Confirmation Probability Policy (`R5a`, `R5b`, `R5c`)

1. **P(Transfer Miss) Distribution (`R5a`):** Combines observed live delay (when fresh) or Indian Railways trunk vs express historical haul latency dispersion against net slack buffer $B = s - \text{MCT} - \Delta_{\text{obs}}$, falling back transparently to timetable MCT rules.
2. **Waitlist Heuristic Updated to June 2025 8-Hour / 9:00 PM Charting Window (`R5b`):** Incorporates `GNWL > PQWL > RLWL > TQWL`, class cancellation capacity, days-to-departure velocity, and Indian Railways' current 8-hour pre-departure charting timeline (9:00 PM prior evening for early departures).
3. **Strict Anti-Fake-ML Gate (`server/ml/calibrationGate.js`):**
   - Today (`2 Dec 2026`), zero consented historical PNR outcome labels have been collected (`sampleCount = 0`).
   - Therefore **`mlActive = false`**. TravelMate executes its deterministic rule model (`modelVersion: 'pnr-rule-v2.1-8h-chart'`, `dataVersion: 'rule-prior-no-consented-outcomes-2026-12'`, `inferenceEngine: 'deterministic-rule-heuristic'`) and refuses to train on synthetic data.
   - Any future ML model must pass **ALL** holdout gates on `>= 500` consented real outcomes (`AUC >= 0.72`, `LogLoss <= 0.58`, `Brier <= 0.19`, `ECE <= 0.08`) before activation, with automatic rule fallback on gate failure.
