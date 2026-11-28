# TravelMate AI — Emergency Rollback Plan (< 5 Minutes)

**Document:** `/docs/launch/ROLLBACK.md`  
**Classification:** Operational Runbook  
**Audience:** On-Call Engineers & Founder  
**Guaranteed Execution Time:** Under 3 minutes  

---

## 1. When to Trigger an Immediate Rollback

Trigger a rollback immediately if any of the following occur within 60 minutes of production launch:
1. **Critical Route Calculation Failure:** Search results return HTTP 500 or blank timeline cards across major trunk routes (e.g. Delhi to Patna).
2. **Security Vulnerability:** Uncaught exceptions leaking server environment variables or API keys in browser network tab.
3. **Severe Cross-Browser Crash:** iOS Safari or Android Chrome blank screen due to unhandled JavaScript exceptions.
4. **SSL / DNS Mixed-Content Warning:** Broken HTTPS padlock preventing browser access.

---

## 2. Option A: Instant Vercel Edge Rollback (< 10 Seconds — Recommended)

Because Vercel deploys immutable, atomic builds, you can restore 100% of global production traffic to the previous deployment without recompiling or pushing new commits:

### Method 1: Via Vercel Web Dashboard (1-Click)
1. Open the [Vercel Dashboard](https://vercel.com/dashboard).
2. Select the **TravelMate** project and go to the **Deployments** tab.
3. Locate the last known good deployment (marked by tag `v2.5.1` or previous commit hash).
4. Click the three dots menu (`...`) on the right of that deployment.
5. Select **Instant Rollback**.
6. Confirm the prompt. Global Edge DNS reroutes traffic in **under 3 seconds**.

### Method 2: Via Vercel CLI
```bash
# Rollback instantly to the prior production deployment
vercel rollback

# Or target an explicit deployment hash
vercel rollback dpl_xxxxxxxxxxxxxxxxxxxx
```

---

## 3. Option B: Git Tag Release Rollback (< 3 Minutes)

If a redeployment is needed from a clean Git snapshot:

```bash
# Step 1: Fetch all official tags
git fetch --tags

# Step 2: Checkout the last verified release tag into a hotfix branch
git checkout tags/v2.5.1 -b hotfix/launch-rollback-v2.5.1

# Step 3: Run fast test verification
npm test

# Step 4: Force push to main or trigger Vercel deployment
git push origin hotfix/launch-rollback-v2.5.1:main --force
```

---

## 4. Post-Rollback Verification Checklist
- [ ] Visit production domain in an incognito window.
- [ ] Verify green padlock icon in address bar.
- [ ] Execute a test search: `Delhi (NDLS)` to `Patna (PNBE)`.
- [ ] Open Browser DevTools Console: Ensure 0 uncaught errors.
- [ ] Post status update to team / status page.
