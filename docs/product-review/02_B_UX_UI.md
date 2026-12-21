# Area B — UX, UI and Layout

**Rating:** `5 / 10` | **Status:** `VERIFIED` (measured via Playwright desktop+mobile crawl, `axe-core`, `npm run test:mobile`, and `npm run launch-check`).

---

## 1. Plain-English Summary
Desktop layout (`1440x900`) is visually structured, renders all 11 routes with zero horizontal overflow and zero `axe-core` WCAG 2.1 AA violations `[OBSERVED]`. However, **mobile UX and design-system hygiene fail empirical checks**: `npm run test:mobile` logged **232 High issues** (197 undersized touch targets down to `22x22px`, 17 iOS auto-zoom inputs `<16px`, 14 obscured controls, 4 accessibility defects), `axe-core` on mobile (`390x844`) flagged **5 violations** including a **critical missing form label on `/`** (`label(critical:1)`), and `npm run launch-check` failed with **280 design/copy violations** (purple gradients, 90 emojis, 145 em-dashes, slop copy, fake-proof flags).

---

## 2. Empirical Measurements (`[OBSERVED]`)

| Check | Scope | Result | Key Findings |
| :--- | :--- | :--- | :--- |
| Desktop Playwright + `axe-core` (`1440x900`) | 11 routes | **PASS** (`0` issues) | `0` horizontal overflow, `0` console/page errors, `0` axe violations (`scratch/route_axe_crawl.json`) |
| Mobile Playwright + `axe-core` (`390x844`) | 11 routes | **FAIL** (3 routes) | `/`: `label(critical:1)`, `color-contrast(serious:3)`; `/planner`: `color-contrast(serious:1)`; `/safety`: `color-contrast(serious:1)` |
| `npm run test:mobile` (12 mobile/tablet/desktop viewports) | All key routes/states | **FAIL** (**232 High**) | `Touch Target Size`: 197 (`22x22px` buttons), `Input Font Size`: 17, `Obscured Control`: 14, `Accessibility`: 4 (`docs/mobile/issues.csv`). **Bug:** script exits `0` even with 232 High issues! |
| `npm run launch-check` | Repo UI/copy scan | **FAIL** (**280 violations**) | `A1. gradients-purple` (7), `A3. emoji` (90), `B1. em-dash` (145), `B2. slop-copy` (5), `C1. fake-proof` (13), `Gates 1-5` (20) |
| Live Browser Suite (`tests/c08,c09,c12,c14,c15,train_e2e`) | 35 tests against `127.0.0.1:5173` | **FAIL** (`16` fail, `19` pass) | `[data-testid="planner-from-input"]` timeout across all 4 Chromium/WebKit `train_e2e_browser` tests; `/safety` contrast fail (`c09`); date picker `min` attribute check fails (`c14`); `c08` auto-trigger fails |

---

## 3. Public Pattern Comparison (Not Copying Code/Assets) `[DOCUMENTED]`

| Competitor | Verified Public Pattern (`2026-12-20`) | What TravelMate Should Adopt |
| :--- | :--- | :--- |
| **ConfirmTkt / ixigo** | Same-train break-journey ("Train Jugaad"), boarding-station shift, "Alternate Travel Plan" financial framing, clear WL odds badge `[DOCUMENTED]` | TravelMate already computes 2-PNR same-train splits, but needs plain-English explanation cards ("Stay in the same coach/train, switch seat at Hub X") instead of dense technical badges |
| **redBus** | Parallel bus/train switching, explicit boarding/dropping point selectors, clear seat-type filter pills `[DOCUMENTED]` | Surface boarding-point / bus-terminal names prominently when `GTFS_STATIC` bus fares are `null` so users can immediately verify on the state RTC portal |
| **IRCTC** | Clear separation of Tatkal 10:00/11:00 windows, `CURR_AVBL` post-charting check, Vikalp rules `[DOCUMENTED]` | Keep `LiveResultsPanel.jsx:943-993` IRCTC Pre-Checkout Guide, but collapse secondary details behind progressive disclosure to reduce mobile cognitive load |

---

## 4. Key Root Causes
1. `test:mobile` exits `0` regardless of issue count, masking **232** High mobile regressions (`Touch Target Size` `< 44x44px` and `<16px` mobile inputs).
2. `LiveResultsPanel.jsx` (1,326 lines) packs filters, triage buckets, IRCTC advisor, contrast view, simulator, and cards into one monolithic component.
3. E2E `data-testid` drift (`planner-from-input` vs `StationAutocomplete`) broke `train_e2e_browser.test.mjs`, `c08`, and `c14`.
