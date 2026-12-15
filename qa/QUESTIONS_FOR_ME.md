# TravelMate AI — QA Questions & Clarifications

> Populated dynamically whenever a blocker, CAPTCHA/bot gate, or product ambiguity requires founder input.

## Q1. Clerk Development Bot Protection / Cloudflare Turnstile [ANSWERED & RESOLVED FOR QA]
- **Founder Decision:** Configure `@clerk/testing` in `/qa/` only, keep bot protection enabled, use Dev keys server-side cleanly.
- **Outcome:** Confirmed Clerk docs and installed `@clerk/testing` (`v2.3.19`) in `/qa/` only. Full V3 Sign-Up (`qa_20261213190201_3654+clerk_test@example.com`), OTP `424242`, Sign-Out, Wrong Password, Forgot Password, Valid Sign-In, Duplicate Sign-Up, and Session Clear all **PASSED**. 5 created `qa_` Dev users are listed in `/qa/CLEANUP.md`.

## Q2. `/admin/providers`, `/api/health?action=providers` & `/api/health` Access Control [ANSWERED & TESTED — AWAITING CODE-FIX APPROVAL]
- **Founder Expected Policy:** Logged out = `401`; signed in without `admin`/`operator` role = `403`; `admin`/`operator` = `200`; public `/api/health` reveals **no provider details**.
- **Tested Current Behaviour (No Product Code Changed):**
  - Logged out `GET /api/health?action=providers` -> returned **`200`** (FAIL vs `401`, `V3-02A`)
  - Signed-in non-admin `qa_` user with Bearer token `GET /api/health?action=providers` -> returned **`200`** (FAIL vs `403`, `V3-05B`)
  - Public `GET /api/health` -> returned **`200`** with `providers.details` & key flags exposed (`FAIL`, `V3-02B`)
- **Action Needed:** Recorded in `/qa/BUG_REPORT.md` (`BUG-003`) with BEFORE/AFTER fix proposal; waiting for your written `"approved"` for `BUG-003` (and any other bug IDs) before modifying product code.
