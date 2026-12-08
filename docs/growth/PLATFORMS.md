# TravelMate AI — Online Platforms & LinkedIn Playbook (Phase P4)

**Prepared by:** Growth Strategist (`90`), Market Researcher (`91`) & Copywriter (`92`) · **Audited by:** Fact-Checker (`94`)  
**Date:** `2026-12-03`  
**Goals Served:** `G1`–`G6`

This guide ranks where to put your energy first as an Amrita B.Tech Robotics & AI student building a multimodal Indian route-recovery prototype—with realistic weekly hours, costs, and expected outcomes.

---

## 1. Platform Priority Ranking (Ordered by Return on Student Time)

| Rank | Platform | Goals Served | What to Post / Do | Cost | Weekly Hours | Honest Expected Outcome |
| :---: | :--- | :--- | :--- | :---: | :---: | :--- |
| **1** | **LinkedIn** (`linkedin.com`) | `G1, G2, G4, G5, G6` | Update headline & Featured demo; publish 2–3 concise technical/problem posts/week; connect manually (`<300` char note) with Amrita alumni & travel-tech PMs/founders | ₹0 | `3 hrs` | Warm replies from Amrita alumni, engineering interviews (`G5`), and 1–3 product feedback calls over 30 days |
| **2** | **GitHub** (`github.com`) | `G2, G5, G6` | Clean up README links (`travelmate-app-blue.vercel.app`, `550+` passing tests), pin repository, open a helpful PR/issue on `reclaimchennai/India_GTFS` | ₹0 | `1.5 hrs` | Instant technical verification for recruiters (`G5`), Amrita TBI reviewers (`G3`), and API providers (`G2`) |
| **3** | **Peerlist** (`peerlist.io`) | `G5, G6` | Create builder profile; verify GitHub proof-of-work; launch TravelMate AI in weekly Project Spotlight (after [READINESS.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/growth/READINESS.md) fixes) | ₹0 | `1 hr` | High-signal Indian dev/founder feedback and direct Bengaluru/remote startup internship leads |
| **4** | **Wellfound** (`wellfound.com`) | `G5` | Build profile highlighting Robotics & AI + Node/React multimodal graph routing; apply to 5–8 Indian mobility/travel/AI startups with live demo link | ₹0 | `1.5 hrs` | Direct founder replies on SWE/AI intern applications when paired with live app URL |
| **5** | **Devfolio / Unstop / Hack2Skill** | `G3, G5, G6` | Enter active travel/AI/open-data tracks (building new compliant modules rather than violating "built during event" rules) | ₹0 | `1 hr` | Prizes, cloud credits, corporate innovation shortlists, and hiring recruiter badges |
| **6** | **Startup India / NSWS** (`startupindia.gov.in`) | `G3` | Prepare DPIIT recognition docs now; apply immediately once entity structure (Pvt Ltd / LLP / Partnership) is finalized with Amrita TBI | ₹0 portal fee | `0.5 hr` | Unlocks DPIIT tax/IP fee rebate (50% trademark discount) and SISFS incubator grants |
| **7** | **Product Hunt** (`producthunt.com`) | `G1, G4, G6` | Schedule launch ONLY after: (a) fixing CSP Supabase console error, (b) hosting GTFS DB cleanly, (c) adding 60–90s demo video & custom domain | ₹0 | `0.5 hr` prep | Early adopter feedback & a clean launch URL you can cite to angels (`G4`) and API partners (`G2`) |
| **8** | **YC Startup School** (`startupschool.org`) | `G3, G4, G6` | Register for weekly founder updates and optional co-founder matching if expanding team beyond solo/student phase | ₹0 | `0.5 hr` | Accountability habits and global early-founder community |
| **9** | **Instahyre / Civic Transit Forums** (`instahyre.com`, `data.opencity.in`) | `G2, G5` | Maintain updated Instahyre profile; share clean GTFS benchmark notes with Indian open-transit contributors | ₹0 | `0.5 hr` | Passive recruiter inbound (`G5`) and cleaner Indian GTFS license/data sources (`G2`) |

---

## 2. LinkedIn Optimization Playbook

### A. Profile Structure (Copy & Adapt Truthfully)
- **Headline (under 220 chars):**
  `B.Tech Robotics & AI Student @ Amrita | Building TravelMate AI (Multimodal Indian Route Recovery across Rail, Bus & Air) | Node.js, React, GTFS`
- **About Section (3 short blocks, zero hype):**
  1. **What I build:** I am building TravelMate AI, an early-stage multimodal route-recovery prototype that helps Indian travellers find practical combinations across trains, buses, and flights when direct trains are waitlisted.
  2. **Technical proof today:** Built multi-provider failover adapters (Upstash Redis caching, RapidAPI/RailRadar/AeroDataBox/OTD Delhi), integrated `18` active `India_GTFS` feeds locally, `2,970/2,970` multi-corridor routing validation (`0.76ms` median), and `550+` automated checks.
  3. **What I am looking for:** Conversations with Indian travel-tech engineers, transit data/API teams, and student startup mentors—plus SWE/AI internships where routing systems matter.
- **Featured Section (3 items):**
  1. Live Prototype URL: `https://travelmate-app-blue.vercel.app` (after finishing [READINESS.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/docs/growth/READINESS.md) top fixes)
  2. GitHub Repository (with updated tests/live URL README)
  3. 60–90s recorded demo video (`NDLS -> CAPE` multimodal card + 14-language voice readout)

### B. 3-Sentence Structure for DMing Founders & Hiring Managers
Wait for them to accept a connection first (keep your connection note `< 300` chars; see [01_partnership_pilot.md](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/outreach/templates/01_partnership_pilot.md)). Once accepted, send a concise 3-sentence DM:
1. **Specific observation:** Cite one real, verified detail about their product or engineering work (never generic flattery).
2. **Honest prototype proof:** State what TravelMate AI does today in one sentence plus one concrete metric (e.g., `2,970` corridor checks, live prototype link).
3. **Zero-pressure question:** Ask one narrow 10-minute question or permission to share the 1-pager.

---

## 3. 4-Week "Build in Public" Posting Schedule (LinkedIn + Peerlist)

> [!NOTE]
> Every post below sticks strictly to real implemented facts. Never share API keys, never claim partner endorsements you do not have, and clearly label the app as a student prototype.

| Week | Post 1 (Technical Problem / Architecture) | Post 2 (Demo / Validation Insight) |
| :---: | :--- | :--- |
| **Week 1** | **The Waitlist Recovery Problem:** Why `5.26 crore+` annual waitlisted rail ticket cancellations leave Indian travellers stitching buses, split trains, and flights across 3–4 tabs—and how a deterministic hub-graph engine approaches it. Include crisp route card screenshot (`NDLS -> BPL -> CAPE`). | **Clean Engineering Behind Unreliable Quotas:** How we built key-pool failover and Upstash Redis caching (`0.76ms` median corridor calc) while keeping zero PII in the database under DPDP Act principles. |
| **Week 2** | **Lessons from `India_GTFS`:** Auditing `18` public Indian transit feeds (`OTD Delhi`, `APSRTC`, `TGSRTC`, `MTC`), why `11` lack explicit commercial licenses, and why clear source attribution matters (`TIMETABLE` vs `LIVE` pills). | **60-Second Multimodal Demo:** Post your newly recorded 60–90s video walking through one `Train + Bus` or `Flight + Train` recovery path plus weather buffer reasoning. Ask engineers: *"What transfer buffer feels safe at Delhi/Secunderabad stations?"* |
| **Week 3** | **Why We Didn't Fake Live Data:** Why showing a `40%`–`503` honest state beats silently inventing fares, and what happens when your `100/month` free API tier runs out in testing. | **14 Indic Languages & Accessibility in Transit Tools:** Why voice readouts (`Sarvam` / `Web Speech`) and zero-horizontal-overflow mobile cards matter for travellers on `390px` screens in Tier-2/3 cities. |
| **Week 4** | **30-Day Build Retrospective (Numbers Only):** Share exact honest updates—readiness bugs fixed (CSP error, hosted GTFS status), API partners contacted, incubator feedback learned, and next 3 technical milestones. | **Open Call for Collaborators / Summer Feedback:** Invite transport students, travel-tech PMs, or transit operators to test two corridors and flag bad junction times. |
