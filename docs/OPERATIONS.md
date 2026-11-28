# TravelMate AI Operations, Backups & Rollback Runbook

**Document:** `docs/OPERATIONS.md`  
**Standard:** Checklist Point 16 ("No Backups or Rollback")  
**Target Environment:** Vercel Serverless Edge + GitHub CI/CD

---

## 1. Executive Summary

TravelMate AI is architected as an immutable, stateless serverless web application with client-side local-first data resilience. Deployment rollbacks, release tagging, dataset backups, and user data exports are codified into deterministic operations outlined below.

---

## 2. Instant Deployment Rollback (Vercel)

All production deployments on Vercel are atomic, immutable snapshots. Every build receives a unique, unalterable deployment URL (e.g. `travelmate-xyz123.vercel.app`).

### 2.1 Instant Dashboard Rollback
1. Open the [Vercel Project Dashboard](https://vercel.com/dashboard).
2. Navigate to **Deployments**.
3. Locate the last known good deployment (marked by tag or commit hash).
4. Click the three dots (`...`) and select **Instant Rollback**.
5. Within < 3 seconds, 100% of production traffic is rerouted to the previous deployment without recompilation or cache delays.

### 2.2 CLI Rollback
```bash
# Rollback to the previous deployment immediately
vercel rollback

# Or target an explicit deployment hash
vercel rollback dpl_xxxxxxxxxxxxxxxxxxxx
```

---

## 3. Git Release Tagging & Recovery

Releases follow Semantic Versioning (`vMAJOR.MINOR.PATCH`).

### 3.1 Tagging a Production Release
```bash
# Create an annotated release tag
git tag -a v2.5.1 -m "Release v2.5.1: 20-point system hardening security pass"

# Push tag to remote repository
git push origin v2.5.1
```

### 3.2 Restoring from Git Tag
```bash
# Fetch all tags
git fetch --tags

# Checkout specific release snapshot
git checkout tags/v2.5.0 -b hotfix/rollback-v2.5.0

# Verify tests and rebuild
npm test
npm run build
```

---

## 4. Static Timetable Dataset Backups & Recovery

The core rail routing engine relies on static Datameet snapshots (`data/stations.json`, `data/trains.json`, `data/routes.json`).

### 4.1 Dataset Preservation
- All static datasets are checked into Git version control.
- Because Git tracks file content hashes immutably, historical dataset states are never deleted.

### 4.2 Rebuilding Datasets (ETL Recovery)
If local JSON datasets become corrupted, re-run the deterministic ETL pipelines:
```bash
# 1. Re-import Datameet Indian Railways timetable
npm run etl:datameet

# 2. Re-import live rail pull station dictionary
npm run etl:railpull

# 3. Re-import airport IATA and bus terminal mappings
npm run etl:airports

# 4. Verify test suite
npm test
```

---

## 5. User Data Portability & Disaster Recovery (DPDP Act 2023)

In accordance with India's Digital Personal Data Protection Act 2023:
1. **User Data Export:** Users can export their saved journeys, booking passes, and emergency preferences as a structured JSON file at any time from the UI (`Saved Plans > Export Data`).
2. **User Data Restoration:** Exported JSON files can be re-imported into any browser running TravelMate AI, restoring all offline functionality instantly.
3. **1-Click Erase:** The "Clear all personal data" button purges `travelmate_*` keys from `localStorage`, removing all traces of personal itineraries from the device.
