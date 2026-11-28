# TravelMate AI — Launch-Day Step-by-Step Checklist

**Document:** `/docs/launch/LAUNCH_DAY_CHECKLIST.md`  
**Launch Window:** T-60 min (Pre-Switch), T-0 (DNS Cutover), T+60 min (Post-Switch)  
**Lead Engineer / Orchestrator:** Antigravity CTO  

---

## 1. Phase 1: Pre-DNS Switch (T-60 Minutes to T-0)

- [ ] **1.1 Test Suite Verification:**
  - Execute `npm test && node --test tests/transport-upgrade/*.test.mjs`
  - Confirm: **488 passing tests, 0 failures, 0 regressions**.
- [ ] **1.2 Clean Production Build:**
  - Execute `npm run build`
  - Confirm: Clean bundle generated in `dist/` in under 5 seconds.
- [ ] **1.3 Secret Scan:**
  - Verify zero private API keys exist in `dist/` bundle or public repositories.
- [ ] **1.4 DNS TTL Lowering (Registrar):**
  - In GoDaddy / Cloudflare / Namecheap, lower DNS TTL to `300 seconds` (5 minutes) for apex and `www` records.
  - This guarantees fast rollback flexibility if needed during cutover.
- [ ] **1.5 Vercel Environment Variables Audit:**
  - Verify the following production secrets are set in Vercel Project Settings:
    - `UPSTASH_REDIS_REST_URL`
    - `UPSTASH_REDIS_REST_TOKEN`
    - `RAPIDAPI_KEY` (if live train queries active)
    - `SAMBANOVA_API_KEY` (if copilot assistant active)
    - `CONTACT_RECEIVER_EMAIL` (e.g. `founder@travelmate.in`)
    - `VITE_GA_MEASUREMENT_ID` (e.g. `G-XXXXXXXXXX`)

---

## 2. Phase 2: DNS Cutover Window (T-0)

- [ ] **2.1 Add Domain to Hosting Dashboard:**
  - In Vercel Dashboard -> **Settings** -> **Domains**:
  - Add both apex domain (e.g. `travelmate.in`) and `www` subdomain (`www.travelmate.in`).
  - Configure automatic 301 redirect: `www.travelmate.in` -> `travelmate.in` (enforce canonical apex).
- [ ] **2.2 Configure DNS Records at Domain Registrar:**
  - **Apex (`@`):** `A` record pointing to `76.76.21.21`.
  - **Subdomain (`www`):** `CNAME` record pointing to `cname.vercel-dns.com`.
- [ ] **2.3 Automated SSL Certificate Generation:**
  - Watch Vercel Domains panel: Status changes from "Validating DNS" to "Valid Configuration" -> "Generating SSL Certificate" -> "Valid Certificate (Let's Encrypt)".

---

## 3. Phase 3: Post-DNS Switch (T+0 to T+60 Minutes)

- [ ] **3.1 HTTPS Padlock & Mixed Content Check:**
  - Open `https://travelmate.in` in Chrome and Safari.
  - Verify padlock icon is locked.
  - Open DevTools Console: Verify **0 mixed content warnings** and **0 CSP violations**.
- [ ] **3.2 Mobile Responsiveness on Real 4G/5G Network:**
  - Open site on a physical iPhone (Safari) and Android phone (Chrome).
  - Test scrolling: Zero horizontal wobble.
  - Tap targets: Test navigation bar, station inputs, and Tatkal desk buttons. Verify minimum 44px tap targets.
  - Input focus: Verify no jarring auto-zoom on iOS.
- [ ] **3.3 End-to-End Route Search:**
  - Execute live search: `Delhi (NDLS)` to `Patna (PNBE)` for tomorrow's date.
  - Verify: Results display in under 1 second; junction alternate cards render with slack badges.
  - Deep links: Click "Book on IRCTC ↗" and "Book on redBus ↗" to confirm valid external redirects.
- [ ] **3.4 Contact Form Real Submission Test:**
  - Click "Contact Us" in the footer.
  - Fill: Name, Email, Subject, Message.
  - Click "Send Inquiry".
  - Verify: Loading spinner appears, button disables (preventing double-click), and green success checkmark renders.
  - Verify email notification received at destination inbox.
- [ ] **3.5 WhatsApp Button Real Device Test:**
  - In Safety Mode, tap "Open WhatsApp to contact".
  - Confirm: Mobile prompts WhatsApp native app with pre-filled emergency location text.
- [ ] **3.6 Social Link Preview Test:**
  - Paste `https://travelmate.in` into a WhatsApp chat or Twitter/X composer.
  - Verify rich 1200x630 preview card appears with title "TravelMate: Multimodal Disruption & Route Recovery Engine".
- [ ] **3.7 Analytics & Search Console Check:**
  - Accept cookie consent in banner.
  - Check Google Analytics 4 Realtime report: 1 active user detected.
  - In Google Search Console, submit `https://travelmate.in/sitemap.xml`.

---

## 4. Phase 4: Sign-off & Stability Handover (T+60 Min)

- [ ] Confirm error tracking (Sentry / Vercel Logs) is 100% clean of 500 errors.
- [ ] Increase DNS TTL at registrar back to standard `3600` or `86400` seconds.
- [ ] Release Gatekeeper declares official **GO (LIVE PRODUCTION)**.
