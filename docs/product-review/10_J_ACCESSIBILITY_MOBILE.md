# Area J — Accessibility and Mobile

**Rating:** `4 / 10` | **Status:** `VERIFIED` (`axe-core` on 11 routes × 2 viewports + `npm run test:mobile` across 12 devices).

---

## 1. Plain-English Summary
Desktop accessibility (`1440x900`) passes `axe-core` across all 11 routes (`0` violations) `[OBSERVED]`. **Mobile (`320px–430px`) fails badly**: `npm run test:mobile` logged **232 High issues** (`197` touch targets `< 44x44px`, `17` inputs `< 16px` triggering iOS auto-zoom, `14` obscured controls behind overlays, `4` accessibility issues), and `axe-core` on `390x844` flagged **5 violations** including a **critical missing `<label>` on `/` (`label(critical:1)`)** and **5 serious color-contrast failures** across `/`, `/planner`, and `/safety`.

---

## 2. Empirical Evidence (`[OBSERVED]`)

| Test / Tool | Result | Exact Failures |
| :--- | :--- | :--- |
| **`axe-core` Mobile (`390x844`, 11 routes)** | **3/11 routes FAIL** | `/` (`color-contrast` serious:3, `label` critical:1), `/planner` (`color-contrast` serious:1), `/safety` (`color-contrast` serious:1) |
| **`npm run test:mobile` (12 viewports)** | **232 High issues** | `Touch Target Size` (`197`, e.g. `22x22px` buttons), `Input Font Size` (`17`), `Obscured Control` (`14`), `Accessibility` (`4`) in `docs/mobile/issues.csv` |
| **`tests/c09_accessibility_contrast.test.mjs`** | **FAIL** | `Route /safety has zero color-contrast violations` failed against live `127.0.0.1:5173` |
| **Keyboard / Screen-reader (`NOT ANALYSED` manually)** | Partial | Automated `axe-core` ran; full NVDA/VoiceOver screen-reader walkthrough `NOT ANALYSED` |
