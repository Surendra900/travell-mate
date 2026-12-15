# TravelMate AI — Virtual-User QA Checklist (Phase 0..V10)

| Section | Description | Lead Agent(s) | Status |
| :--- | :--- | :--- | :--- |
| **P0** | Phase 0: Environment, Key Mode Check, API Serving Verification, `/qa/` Isolated Tooling | `00`, `18`, `20` | ✅ DONE |
| **V1** | Coverage Map: Crawl code + running app into `/qa/COVERAGE_MAP.md` & `/qa/coverage.json` (routes, elements, forms, APIs, states, modes, dead/hidden items) | `121` | ✅ DONE |
| **V2** | Virtual User Personas P1–P8 across `360x800`, `390x844`, `768x1024`, `1440x900` (Chromium & WebKit) | `120`, `27`, `44` | ✅ DONE |
| **V3** | Account & Authentication Journey (`qa_...+clerk_test@example.com` Clerk Dev flow, error paths, protected routes, `@clerk/testing` + Q2 role checks) | `120`, `26`, `09` | ✅ DONE (via `@clerk/testing`) |
| **V4** | Feature-by-Feature Matrix (`/qa/TEST_MATRIX.md`): Search modes/pairs, >=40 Home Assistant inputs, >=40 Chatbot queries, Contact/Links, Error handling | `120`, `10`, `33` | ✅ DONE |
| **V5** | Exploratory Safe-Fuzz Sweep (seeded PRNG, recorded API replay, invariants, `>=95%` elements / `100%` routes / `>=90%` APIs, `c8` code coverage) | `122`, `29` | ✅ DONE |
| **V6** | Non-Functional Checks (`axe-core` WCAG, Lighthouse mobile/desktop, cross-browser, security smoke, SEO, 8 beginner tasks) | `09`, `28`, `44` | ✅ DONE |
| **V7** | Data Correctness Spot-Checks (`>=30` Train, Bus, Flight & Combination UI cards vs raw provider responses) | `18`, `95`, `96` | ✅ DONE |
| **V8** | Error Forensics: Fingerprint deduplication, suspected code locations, redacted evidence & BEFORE/AFTER fixes in `/qa/BUG_REPORT.md` + Good List | `123`, `21` | ✅ DONE |
| **V9** | Honest Scoring (1–10), Weighted Readiness Formula, Strict Caps, and GO / NO-GO Decision | `124`, `22` | ✅ DONE |
| **V10** | Deliverables (`/qa/READINESS_REPORT.md`, `/qa/report/index.html`, `/qa/scripts/`, `/qa/CLEANUP.md`, `/qa/QUESTIONS_FOR_ME.md`) | `124`, `00` | ✅ DONE |
