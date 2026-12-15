# TravelMate AI — QA Test Accounts & Records Cleanup List

> Per Approval Condition 5: Every test account and record created during QA is tagged `qa_` and listed here for manual review/deletion. **Nothing has been deleted automatically.**

## Clerk Development Accounts (`pk_test_...`)
- **5 `qa_` Clerk Development Users Created during V3 Automated Verification (`@clerk/testing` + `+clerk_test@example.com`, NOT deleted per Approval Condition 5):**
  1. `user_3NQoES5QikuqbvC3Lz5QjAYKfTR` — `qa_20261213190201_3654+clerk_test@example.com` *(primary passing V3 lifecycle account)*
  2. `user_3NQo1g1zR1hs5GM1COt2Dx5NOUR` — `qa_20261213190019_4399+clerk_test@example.com`
  3. `user_3NQnpjcJFQSoCAzjoTnYGu1Zn8r` — `qa_20261213185831_6343+clerk_test@example.com`
  4. `user_3NQnZdtAysOxijn1PmDLVR54m4m` — `qa_20261213185618_4669+clerk_test@example.com`
  5. `user_3NQnE8GY8XhAbLHkivKl6JXJ7gn` — `qa_20261213185327_1352+clerk_test@example.com`
- **Dedicated Q2 Admin Role Test Identity (created `2026-12-14` during Batch 1 re-test, NO `publicMetadata` written by agent; awaiting founder setting `{"role": "admin"}` in Clerk Dashboard):**
  6. `user_3NSmUL6lEjUlYqTG3rrzM0etE6m` — `qa_admin_20261214114709+clerk_test@example.com`
- To remove them after reviewing this report, delete only these 6 `qa_` user IDs in Clerk Dashboard (Development instance) or approve a cleanup script.

## Server / Contact / Local Browser Records
- **Contact Support (`POST /api/contact` in `V4-FM08-CONTACT`):** Submitted with name `qa_Tester`, email `qa_contact@example.com`, subject `QA Contact Smoke Test`, message `qa_test automated check <script>alert(1)</script>`. Inspect Supabase / server contact logs for any `qa_contact@example.com` row if persisted.
- **Browser `localStorage` (ephemeral Playwright headless contexts, auto-discarded on browser close):**
  - `travelmate-user-profile`: `qa_Traveler User` (`V3-03`)
  - `travelmate-feedback-history`: `qa_feedback automated verification` (`V4-FM09-FEEDBACK`)
  - `travelmate-tatkal-master-list`: `Qa_ramesh`, `Qa_sita` (`V4-CB-10`, `V4-CB-11`)
