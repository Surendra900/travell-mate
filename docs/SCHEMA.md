# TravelMate AI Data Architecture & Storage Schema Specification

**Document:** `docs/SCHEMA.md`  
**Standard:** Checklist Point 11 ("No DB Schema Planning")  
**Architecture Paradigm:** Local-First Reactive Client with In-Memory Timetable Inverted Indices & Ephemeral Redis Gateway

---

## 1. Storage Architecture Overview

TravelMate AI follows a privacy-by-design, local-first data architecture compliant with India's Digital Personal Data Protection (DPDP) Act 2023. User itineraries, offline passes, and emergency preferences reside securely on the user's client device, while backend serverless functions operate purely as stateless transport aggregators backed by distributed Redis caching and in-memory timetable graph indices.

```mermaid
flowchart TD
    ClientBrowser["Client Browser (React 18 + PWA)"] -->|Encrypted Storage| LocalStorage["LocalStorage (Local-First Vault)"]
    ClientBrowser -->|Optional Sync with RLS| SupabaseDB[("Supabase PostgreSQL (Cloud Sync)")]
    ClientBrowser -->|Stateless Gateway Requests| ServerlessAPI["Vercel Serverless Gateway (/api/*)"]
    ServerlessAPI -->|Distributed Cache & RL| UpstashRedis[("Upstash Redis REST")]
    ServerlessAPI -->|O(1) Route Intersections| InvertedIndex[("In-Memory Timetable Index (Map<Station, Set<Train>>)")]
    ServerlessAPI -->|External Transport APIs| TransportAPIs["RapidAPI IRCTC / Skyscanner / Aviationstack"]
```

---

## 2. Local-First Client Storage Entities (`localStorage`)

### 2.1 `travelmate_saved_plans`
Stores offline travel plans generated or bookmarked by the user.

| Field | Type | Required | Description | Constraints / Format |
|:---|:---|:---:|:---|:---|
| `id` | `String` | Yes | Unique plan identifier | UUID v4 or `<timestamp>-<random>` |
| `from` | `String` | Yes | Origin city or station code | Max 80 chars |
| `to` | `String` | Yes | Destination city or station code | Max 80 chars |
| `date` | `String` | Yes | Travel date | Format `YYYY-MM-DD` |
| `transportMode`| `String` | Yes | Selected mode | `'Train'` \| `'Flight'` \| `'Bus'` \| `'Combination'` |
| `passengers` | `Number` | Yes | Passenger count | Integer between 1 and 9 |
| `plan_data` | `Object` | No | Route metadata & legs | Full route details (duration, fares) |
| `savedAt` | `String` | Yes | Timestamp of plan creation | ISO 8601 UTC timestamp |

### 2.2 `travelmate_offline_passes`
Stores digital boarding passes and QR tickets for zero-connectivity inspection at railway stations and bus terminals.

| Field | Type | Required | Description | Constraints / Format |
|:---|:---|:---:|:---|:---|
| `passId` | `String` | Yes | Pass identifier | UUID v4 |
| `pnr` | `String` | No | IRCTC 10-digit PNR | 10 numeric digits, masked in UI |
| `serviceName` | `String` | Yes | Train/Flight/Bus title | e.g., "Rajdhani Express (12431)" |
| `coachBerth` | `String` | No | Berth or seat allocation | e.g., "B4-42 (Side Lower)" |
| `qrPayload` | `String` | Yes | Offline verification token | Base64-encoded encrypted token |
| `emergencyContact` | `String` | Yes | Phone number | 10-digit Indian mobile number |
| `cachedAt` | `String` | Yes | Time stored | ISO 8601 UTC timestamp |

### 2.3 `travelmate_dpdp_consent`
Enforces DPDP Act 2023 1-click data purging and tracking consent.

| Field | Type | Required | Description | Default |
|:---|:---|:---:|:---|:---|
| `consentGranted` | `Boolean` | Yes | User consent status | `false` |
| `grantedAt` | `String` | Yes | Timestamp of consent | ISO 8601 UTC timestamp |
| `version` | `String` | Yes | Policy agreement version | e.g., `'1.0.0'` |
| `dataPurgedAt` | `String` | No | Timestamp of last purge | ISO 8601 UTC timestamp |

---

## 3. Ephemeral Redis Cache Schema (Upstash Redis)

### 3.1 Transport Cache Keys
Keys are generated deterministically in lowercase with sorted query arguments to maximize cache hit rates across identical user requests.

```
Format: travelmate:<namespace>:<sorted_params_string>
```

| Key Pattern | Namespace | TTL (Seconds) | Value Schema |
|:---|:---|:---:|:---|
| `travelmate:trains:date=...&from=...&to=...` | `trains` | `60` | JSON `{ ok: true, routes: [...], sourceBadge: '...' }` |
| `travelmate:flights:airline=...&date=...&from=...&to=...` | `flights` | `90` | JSON `{ ok: true, flights: [...], sourceBadge: '...' }` |
| `travelmate:buses:date=...&from=...&to=...` | `buses` | `120` | JSON `{ ok: true, buses: [...], sourceBadge: '...' }` |
| `travelmate:static:type=station&query=...` | `static` | `300` | JSON `{ ok: true, matches: [...] }` |

### 3.2 Distributed Rate Limiting Keys
Counters are atomically incremented with non-extending TTL windows (`INCR` + `EXPIRE NX` pipeline).

```
Format: rl:<client_ip>:<pathname>
Window: 60,000 ms (60 seconds)
Limits: Search=18-25 req/min, Auth/PNR=8-10 req/min, General=30 req/min
```

---

## 4. Static Timetable Graph & Inverted Index Data Structures

Static rail timetable datasets (`datameet-railways` snapshot) are indexed into RAM upon serverless cold start:

### 4.1 Inverted Index: `stationToTrains`
- **Data Structure:** `Map<StationCode, Set<TrainNumber>>`
- **Lookup Complexity:** $O(1)$ set lookup.
- **Route Intersections:** Intersecting origin trains with destination trains requires $O(\min(|S_{\text{from}}|, |S_{\text{to}}|))$ time, eliminating database roundtrips and N+1 query patterns.

### 4.2 Timetable Stop Schema
```json
{
  "trainNumber": "12431",
  "trainName": "RAJDHANI EXP",
  "runsOn": ["WED", "FRI", "SAT"],
  "stops": [
    {
      "stationCode": "TVC",
      "stationName": "TRIVANDRUM CNTL",
      "arr": "19:15",
      "dep": "19:15",
      "day": 1,
      "distanceKm": 0
    },
    {
      "stationCode": "NZM",
      "stationName": "H NIZAMUDDIN",
      "arr": "12:40",
      "dep": "12:40",
      "day": 3,
      "distanceKm": 2848
    }
  ]
}
```

---

## 5. Cloud Supabase Schema (Optional Sync with Row Level Security)

When a user links their account via Clerk, cloud sync utilizes PostgreSQL on Supabase with strict Row Level Security (RLS) preventing Insecure Direct Object References (IDOR).

### 5.1 Table Definition: `saved_plans`
```sql
CREATE TABLE IF NOT EXISTS public.saved_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    origin VARCHAR(100) NOT NULL,
    destination VARCHAR(100) NOT NULL,
    travel_date DATE NOT NULL,
    transport_mode VARCHAR(30) DEFAULT 'Train',
    passengers INT DEFAULT 1 CHECK (passengers > 0 AND passengers <= 9),
    plan_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Indexing for fast per-user lookups
CREATE INDEX IF NOT EXISTS idx_saved_plans_user_id ON public.saved_plans(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_plans_travel_date ON public.saved_plans(travel_date);
```

### 5.2 Row Level Security (RLS) Policies
```sql
ALTER TABLE public.saved_plans ENABLE ROW LEVEL SECURITY;

-- 1. Restrict SELECT to authenticated owner
CREATE POLICY "Users can only read their own plans"
ON public.saved_plans FOR SELECT
USING (auth.uid()::text = user_id);

-- 2. Restrict INSERT to authenticated owner
CREATE POLICY "Users can only insert their own plans"
ON public.saved_plans FOR INSERT
WITH CHECK (auth.uid()::text = user_id);

-- 3. Restrict UPDATE to authenticated owner
CREATE POLICY "Users can only update their own plans"
ON public.saved_plans FOR UPDATE
USING (auth.uid()::text = user_id);

-- 4. Restrict DELETE to authenticated owner
CREATE POLICY "Users can only delete their own plans"
ON public.saved_plans FOR DELETE
USING (auth.uid()::text = user_id);
```
