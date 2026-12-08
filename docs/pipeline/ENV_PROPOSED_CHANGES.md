# Proposed `.env.local` Cleanup & Renames (`Rule 1`, `K2`, `K3`)

**Important:** Per `Rule 1`, `.env.local` was **not** modified automatically. The new unified configuration loader ([`server/config/envConfig.js`](file:///c:/Users/SURENDRA.G/.gemini/antigravity/scratch/travelmate-app/server/config/envConfig.js)) reads all your existing variable names cleanly while filtering placeholders and duplicates at runtime.

Whenever you want to tidy `.env.local` yourself, apply these safe cleanups (keep your real values untouched; masked tails below identify which line is stale):

1. **Remove stale broken duplicate URL on Line 80:**
   - **Delete Line 80:** `UPSTASH_REDIS_REST_URL=...h.io` (`len=41`, failed `FETCH_ERROR`)
   - **Keep Line 81–82:** `UPSTASH_REDIS_REST_TOKEN=***Y5Yw` + `UPSTASH_REDIS_REST_URL=***h.io` (`len=35`, confirmed `200 PONG`).
2. **Remove overwritten/bracket placeholder lines:**
   - **Delete Line 8:** `GEMINI_API_KEY="[INACTIVE]"` (keep **Line 86** `GEMINI_API_KEY=***tN7A`).
   - **Delete or clear Line 23:** `SAMBANOVA_FALLBACK_MODEL="[INACTIVE]"` (if unset, fallback defaults safely to `Meta-Llama-3.3-70B-Instruct`).
   - **Delete or comment Lines 2, 5, 11, 20:** `AVIATIONSTACK_API_KEY`, `DATA_GOV_API_KEY`, `OPENROUTESERVICE_KEY`, `SAMBANOVA_API_KEY` bracket placeholders.
3. **Remove conflicting legacy rail flags & duplicate non-secret lines:**
   - **Delete Line 26:** `TRAIN_API_PROVIDER="rapidapi-irctc1"` (clashes with `RAIL_PROVIDER=auto`).
   - **Delete Lines 4, 14, 15, 18 duplicates** (already defined cleanly unquoted at Lines 62, 71, 72, 75).
   - **Delete or leave blank Line 9 & Line 12:** `IRCTC_API_BASE_URL` (`irctc1`, HTTP 403 unsubscribed) and `RAPIDAPI_HOST` (`irctc-train-api`, HTTP 429 `0/10` exhausted).
   - **Correct Line 100 (`RAILKIT_BASE_URL`):** RailKit uses the `railkit` SDK package rather than `https://railkit.in` HTML page; clear or mark comment.
4. **Remove local Vercel CLI pull pollution (Lines 27–46):**
   - Running locally with `VERCEL="1"` and `VERCEL_ENV="production"` inside `.env.local` causes `process.env.VERCEL` checks to treat local dev as deployed Vercel production. Remove `VERCEL*` and `TURBO*` lines from `.env.local` (keep them only inside Vercel Dashboard).
5. **Confirm RapidAPI Account Ownership on `***e15f` vs `***602a` (`K6`, `Rule 4`):**
   - Keep `RAPIDAPI_PNR_KEY=***602a`, `RAPIDAPI_FLIGHT_KEY=***602a`, and `AERODATABOX_API_KEY=***e15f` isolated to their respective subscribed APIs (our failover engine will **never** cross-rotate keys across multiple free RapidAPI accounts).
6. **Optional Clean Alias Standardization (`K3`):**
   - `envConfig.js` accepts both your existing names and `PROVIDER_<NAME>_KEY_1` / `_KEY_2` aliases (e.g., `PROVIDER_RAILCORE_KEY_1`, `PROVIDER_RAPIDAPI_PNR_KEY_1`, `PROVIDER_RAILRADAR_KEY_1`, `PROVIDER_SKYSCANNER_KEY_1`, `PROVIDER_TRAVELPAYOUTS_KEY_1`, `PROVIDER_DUFFEL_KEY_1`, `PROVIDER_DELHI_OTD_KEY_1`, `PROVIDER_GEMINI_KEY_1`).
