# TravelMate Unified Design System (Phase 2 — Google Stitch Extraction)

**Owner:** Agent 23 (UI Design Director) & Agent 24 (Design System Engineer)  
**Date:** 2026-12-23  
**Branch:** `feat/ui-redesign-stitch`  
**Reference Sources:** Attached Google Stitch HTML mockups (`TravelMate — Home`, `Journey Planner`, `Tatkal Desk`, `Passes & Transit Safety`, `Saved Trips`).  
**Supersedes:** Legacy `/docs/DESIGN_SPEC.md` (2026-11-25 Slate/Sky theme).

---

## Plain-English Summary

TravelMate's visual language is a calm, high-contrast, light-first transit interface built around **Indian Railways forest green (`#00652C`)** on soft **mint-tinted off-white surfaces (`#F7FAF7` and `#F0F5EC`)** with pure **white cards (`#FFFFFF`)** and crisp **sage-gray borders (`#CBD5C9`)**.

- **Why this works for Indian travelers:** Dark charcoal text (`#181D17`) on pale green-white surfaces stays readable under bright outdoor phone glare, while green means "primary action / confirmed", amber (`#B45309` on `#FEF3C7`) means "waitlist / Tatkal urgency / buffer caution", blue (`#1D4ED8` on `#DBEAFE`) means "rail+flight / info", and red (`#BA1A1A` on `#FFDAD6`) means "error / 112 emergency".
- **Consistency across unreferenced screens:** Screens without direct Stitch mockups (Direct ticket cards, Multimodal timeline cards, SOS detail, Clerk Auth/Profile, Legal pages, Modals, and 404) use the exact same white card containers (`border-[#CBD5C9] rounded-lg`), recessed `#F0F5EC` fields/rows, `Wix Madefor Display` headings, `Instrument Sans` body text, and `12px`-rounded (`rounded-md`) `#00652C` primary action buttons.

---

## 1. Exact Color Tokens (Light Mode — Active Product Theme)

All tokens verified directly from the attached Google Stitch `<script id="tailwind-config">` definitions across all 5 HTML references (100% consistent across every reference file).

| Role | Token Name | Hex Value | Usage |
|---|---|---|---|
| **Primary** | `light-primary` | `#00652C` | Primary CTA buttons (`Search`, `Search Schedules`, `Plan a New Trip`, `View Digital Pass`), active tab text/border, active mobile nav item, `TM` brand badge, `TravelMate AI` FAB |
| **On Primary** | `light-on-primary` | `#FFFFFF` | Text & icons inside `#00652C` buttons/badges |
| **Primary Hover / Container** | `light-primary-container` | `#15803D` | Hover state for primary buttons & FAB |
| **Secondary** | `light-secondary` | `#436648` | Supporting muted-green accents |
| **Secondary Container** | `light-secondary-container` | `#E8F4E5` | Active desktop nav pill, status/info callout banners, `Train + Train` badge, secondary `Fill Form` button |
| **On Secondary Container** | `light-on-secondary-container` | `#14371D` | High-contrast text on `#E8F4E5` |
| **Page Background / Surface** | `light-surface` / `light-background` | `#F7FAF7` | Page `<main>` / `<body>` background |
| **Card Surface (Elevated)** | `light-surface-container-lowest` | `#FFFFFF` | Primary cards, sticky header (`#FFFFFF/95`), footer, search container, modals |
| **Recessed Field / Sub-card** | `light-surface-container-low` | `#F0F5EC` | Input boxes, `From`/`To` pair container, nested stat/leg cards, profile header pill |
| **Segmented Tab Track** | `light-surface-container` | `#EAEFE6` | Mode selector pill track (`All Combinations`, `Trains Only`, etc.), inactive stepper circles |
| **Hover / High Container** | `light-surface-container-high` | `#E4EAE1` | Subtle hover state for recessed rows |
| **Text Primary** | `light-on-surface` | `#181D17` | Headlines, body titles, fares, strong labels |
| **Text Secondary** | `light-on-surface-variant` | `#3F493F` | Subtitles, form labels, nav inactive links, helper copy |
| **Muted / Icon Outline** | `light-outline` | `#6F7A6E` | Subtle icons/dividers (do not use for small `12px` body text to preserve WCAG AA `>= 4.5:1`; use `#3F493F` for readable text) |
| **Border / Divider** | `light-outline-variant` | `#CBD5C9` | Card borders, input borders, header/footer hairlines, horizontal rules |
| **Warning / Tatkal / Caution** | `warning` / `warning-container` / `on-warning-container` | `#B45309` / `#FEF3C7` / `#78350F` | Tatkal countdown banner, `Train + AC Bus` chip, waitlist/RAC badges, delay/illustrative notice |
| **Info / Air Mode** | `info` / `info-container` / `on-info-container` | `#1D4ED8` / `#DBEAFE` / `#1E3A8A` | `Train + Flight` badge, sample route tags, informational timetable badges |
| **Error / SOS 112** | `light-error` / `light-error-container` / `light-on-error-container` | `#BA1A1A` / `#FFDAD6` / `#690005` | Emergency 112 notice pill, destination pin icon, form validation errors, destructive alerts |

*(Dark-mode tokens exist in the Stitch config object, e.g. `dark-surface: #0F1510`, `dark-primary: #79DB8D`, but all 5 Stitch reference pages use the Light surface system. Product remains Light mode in this redesign.)*

---

## 2. Typography Scale

**Fonts in Stitch References:**
- **Display / Headlines:** `"Wix Madefor Display"` (`600`, `700`) — geometric, clean editorial display face
- **Title / Body / Labels:** `"Instrument Sans"` (`400`, `500`, `600`) — crisp humanist UI sans
- **Telemetry / Timers / Codes:** `"Red Hat Mono"` (`500`, `600`) — *flagged in `QUESTIONS_FOR_ME.md` #1 regarding the "Max two font families" Hard Rule*

| Scale Token | Font Family | Size / Line-Height | Tracking | Weight | Usage |
|---|---|---|---|---|---|
| `display-lg` | `Wix Madefor Display` | `44px` / `52px` | `-0.5px` | `700` | Desktop Hero H1 & Tatkal countdown |
| `display-lg-mobile` | `Wix Madefor Display` | `30px` / `36px` | `-0.25px` | `700` | Mobile Hero H1 & mobile countdown |
| `headline-lg` | `Wix Madefor Display` | `28px` / `34px` | `-0.25px` | `700` | Page H1 (`Journey Planner`, `Tatkal Desk`, `Saved Trips`, `Passes & Safety`) |
| `headline-md` | `Wix Madefor Display` | `20px` / `28px` | `-0.15px` | `600` | Section headings, brand wordmark, sub-page H2, empty-state titles |
| `title-md` | `Instrument Sans` | `16px` / `24px` | `0px` | `600` | Card titles, step titles, modal titles |
| `body-lg` | `Instrument Sans` | `16px` / `24px` | `0px` | `400` | Hero subtitle, prominent lead copy |
| `body-md` | `Instrument Sans` | `14px` / `20px` | `0px` | `400` | Default body copy, input values, card descriptions |
| `label-lg` | `Instrument Sans` | `14px` / `20px` | `0px` | `600` | Primary nav links, primary button text |
| `label-md` | `Instrument Sans` | `12px` / `16px` | `+0.25px` | `600` | Form field labels, secondary chips, card metadata |
| `label-sm` | `Instrument Sans` | `12px` / `16px` | `+0.5px` | `600` | Uppercase micro-labels (`FROM`, `TO`, `ACTIVE SELECTION`), mobile nav labels |
| `mono-md` | `Red Hat Mono` (or `Instrument Sans` `tabular-nums`) | `14px` / `20px` | `0px` | `500` | Dates, durations, train numbers, transfer buffer minutes, prices |

---

## 3. Spacing, Layout Grid, Radii, Shadows & Motion

| Category | Token | Value | Usage |
|---|---|---|---|
| **Spacing** | `gutter-xs` | `4px` | Tight badge/icon gaps |
| **Spacing** | `gutter-sm` | `8px` | Form field pairs, chip spacing |
| **Spacing** | `gutter-md` | `16px` | Inner card padding (mobile), grid gaps, button horizontal padding |
| **Spacing** | `gutter-lg` | `24px` | Inner card padding (desktop), section vertical gaps |
| **Spacing** | `gutter-xl` | `32px` | Hero padding, multi-section vertical rhythm |
| **Spacing** | `section` | `48px` | Bottom padding of hero section |
| **Spacing** | `page-margin` | `24px` | Horizontal page container padding (`md+`) |
| **Radii** | `sm` | `6px` | Small preset pills (`Today`, `Tmrw`), compact inputs/steppers (`1, 2, 3, 4`) |
| **Radii** | `DEFAULT` | `10px` | Brand `TM` mark, top nav link highlight, `Fill Form` button |
| **Radii** | `md` | `12px` | Primary CTA buttons, standard inputs, recessed sub-cards, stepper bar, nested feature cards |
| **Radii** | `lg` | `16px` | Main page cards (Search container, Timeline cards, Safety cards, Planner panels) |
| **Radii** | `full` | `9999px` | Segmented tablist track & tabs, status chips, swap button, Profile pill, `TravelMate AI` FAB |
| **Shadows** | `shadow-sm` | `0 1px 2px rgba(24,29,23,0.05)` | Active segmented tab, main Home search card |
| **Shadows** | `shadow-md` | `0 4px 6px -1px rgba(24,29,23,0.08)` | Floating `TravelMate AI` FAB, elevated modals/dropdowns |
| **Motion** | `duration-state-change` | `120ms ease-out` | Button/tab hover, border/focus color changes |
| **Motion** | `duration-surface-enter` | `220ms cubic-bezier(0.2, 0, 0, 1)` | Modal/drawer entry |

---

## 4. Component & Screen Anatomy Rules

### A. Navigation Header (Consistent Across All Screens)
- **Container:** Sticky `top-0 z-30`, height `64px` (`h-16`), `bg-[#FFFFFF]/95`, bottom hairline `border-b border-[#CBD5C9]`.
- **Inner width:** `max-w-[1200px]` (scales at `1920px+` TV — see Section 5), horizontal padding `16px` mobile / `24px` `md+`.
- **Left:** `TM` rounded-`10px` `#00652C` square (`36×36px`) + `TravelMate` wordmark (`Wix Madefor Display` `20px`).
- **Center (Desktop `md+`):** 4 primary links (`Route Finder`, `Tatkal Desk`, `Passes & Safety`, `Saved Trips`), active route highlighted with `bg-[#E8F4E5] text-[#14371D] rounded-[10px]`. Secondary links (`Analyze`, `More`, `Language`, `Demo Tour`, `Voice Mode`) tucked cleanly into `More` dropdown or mobile menu so the header never wraps.
- **Right:** Clerk Auth / Profile control (conflict/resolution tracked in `QUESTIONS_FOR_ME.md` #2).

### B. Buttons (No Pill Default Rule)
- **Primary Button:** `rounded-md` (`12px`), `bg-[#00652C] hover:bg-[#15803D] text-white font-semibold min-h-[44px]`.
- **Secondary / Outline Button:** `rounded-md` (`12px`), `bg-white border border-[#CBD5C9] hover:border-[#00652C] text-[#181D17] min-h-[44px]`.
- **Soft Accent Button:** `rounded-[10px]`, `bg-[#E8F4E5] text-[#14371D] border border-[#CBD5C9]`.
- **Danger / SOS 112 Button:** `rounded-md` (`12px`), `bg-[#BA1A1A] hover:bg-[#991B1B] text-white min-h-[44px]`.
- **Interactive States Required on All:** `hover`, `:focus-visible` (`outline: 2px solid #00652C; outline-offset: 2px`), `active`, `disabled` (`opacity-50 cursor-not-allowed`), and `loading` (inline spinner + `aria-busy`).

### C. Direct vs. Multimodal Ticket Cards (Phase 3 Structural Alignment)
- **Direct View (IRCTC / Confirmtkt Pattern):**
  - Top visible sort/filter bar (`Price`, `Duration`, `Departure time`) + mode/class chips in `bg-[#FFFFFF] border-[#CBD5C9] rounded-md`.
  - One clean `rounded-lg` white card per option: Operator/Train Number + Provenance badge on left, single Price + Availability pill on right; crisp Departure Time/Station → Duration line → Arrival Time/Station in `tabular-nums`; single `rounded-md` `#00652C` CTA (`Book on Official Portal` / `Select`).
- **Multimodal View (Connected Journey Pattern):**
  - Explicit header chip (`Train + Bus`, `Flight + Train`, `Train + Train`, `3-Leg Route`) so beginners recognize immediately it is a combination journey.
  - Stepped vertical/horizontal timeline showing each leg in chronological order (`Leg 1` → `Transfer Hub & Layover Wait Time Badge` → `Leg 2` [→ `Transfer 2` → `Leg 3`]).
  - Single total fare (`Unavailable` if any leg fare is `null` — never fabricated), single total journey duration, and **one primary action** for the whole journey (`Select & Prepare Journey` / `View Booking Steps`).

### D. Reference Screens vs. Unreferenced Screens
- **Direct Stitch References:**
  1. `Home` (`/`): Unified hero, segmented pill mode tabs (`All Combinations`, `Trains Only`, `Buses`, `Flights`), white search card with `#F0F5EC` `From`/`To` pair + swap button + `Departure` date + `Today`/`Tmrw` + `#00652C` Search CTA + integrated inline AI fill bar + popular corridor chips + 3-step cards + 3 backup combination cards + trust bar.
  2. `Journey Planner` (`/planner`): 4-step numbered progress bar (`Search Route` → `Select Option` → `Passenger Details` → `Verified Pass`), `Network: online` pill + `Check PNR Status` button (removed redundant Route Finder/Tatkal toggle), 8:4 column grid with search form on left and `Active selection` + `Backup options` + `Delay simulator` on right.
  3. `Tatkal Desk` (`/planner?mode=tatkal`): `IST Sync (UTC+5:30)` pill + `Open IRCTC Portal` button, Dual-Window IST Countdown hero card (`display-lg` mono clock + `Reminder lead` + AC/Non-AC side cards), 7:5 workspace (`Assistive Preparation Tool` green callout + route prep + Tatkal-eligible quota pills + corridor train cards + Golden Hour Checklist on left; Passenger Master List + Zero-ID privacy box + Tatkal Rules on right).
  4. `Passes & Safety` (`/safety`): Emergency `112` red pill notice (`bg-[#FFDAD6] text-[#690005]`) + unified 3-tab pill switcher inside hero (`Offline Boarding Passes`, `Transit Helplines (112 / 139)`, `Station Guides`) + `Local-First PWA Offline Trip Pack` card + `Active Digital Boarding Passes` list.
  5. `Saved Trips` (`/saved`): `Itinerary & Pass Manager` badge + `Plan a New Trip` right CTA + `Upcoming Journeys` empty/list state + `Offline Pack` card with 3-column metrics (`Saved Routes`, `Offline Cached`, `Offline Pack`).
- **Unreferenced Screens Mapped to Same System:**
  - `Direct & Multimodal Results`, `SOS / Emergency Detail (/safety/:id)`, `OfflineOnlyMode`, `AnalyzeJourney (/analyze)`, `Clerk Auth & Local Profile (AccountMenu / OnboardingModal / AdminProviders)`, `Legal Pages (/privacy, /terms, /disclaimer, /cookies)`, `404 NotFound`, and all Global Modals (`PnrPredictorModal`, `OfflineTravelerPassModal`, `DpdpPrivacyModal`, `FeedbackModal`, `ContactModal`, `DemoTourModal`, `TravelMateAiChat`) use the exact same tokens, radii, typography, and `src/components/ui/*` primitives.

---

## 5. Four-Breakpoint Responsive System

| Breakpoint | Width Range | Layout & Grid Rules | Typography & Targets | Navigation Chrome |
|---|---|---|---|---|
| **Mobile** | `360px – 480px` | Single-column (`grid-cols-1`), full-width cards, stacked `From`/`To`/Date, `pb-28` clearance | `display-lg-mobile` (`30px`), body `>= 14px`, inputs `16px` (prevents iOS zoom), all tap targets `>= 44×44px` | Sticky compact header + Hamburger drawer + Fixed 4-tab Bottom Nav (`Search`, `Tatkal`, `Passes`, `Safety`), FAB raised `bottom-20` |
| **Tablet** | `600px – 1024px` (`sm`/`md`) | 2-column grids (`grid-cols-2`), horizontal `From ⇄ To` row, side-by-side summary metrics | `headline-lg` (`28px`), body `14px–16px`, `>= 44×44px` tap targets | Top nav links visible from `md` (`768px+`) or hamburger on narrow tablet (`600–767px`) |
| **Desktop** | `1024px – 1919px` (`lg`/`xl`) | `max-w-[1200px]` (`max-w-[1360px]` at `xl`), 12-column workspaces (`8:4` Planner, `7:5` Tatkal), 3-column Home feature/footer grids | `display-lg` (`44px`), `body-md` (`14px`) / `body-lg` (`16px`) | Sticky desktop top bar with 4 tabs + Profile/Auth menu; footer `pb-24` clearance for FAB |
| **TV / Large Display** | `1920px+` (`tv:` custom screen `1920px`) | Expanded `max-w-[1600px]`, generous `32px–48px` gutters, crisp card density (no tiny cramped columns) | Scaled readability (`+20–25%`: `52px` display, `18px–20px` body/labels), enlarged `min-h-[52px]` focusable buttons, `outline-[3px]` high-visibility `:focus-visible` rings for 10-foot / D-pad navigation | Simplified uncluttered top nav bar with larger click/focus pills (`px-5 py-3 text-base`) |

---

## 6. Approved Design Resolutions (Founder Decision 2026-12-23)

1. **Two Font Families + SVG Icons (Q1):** Strictly **2 font families** (`Wix Madefor Display` for display/headlines + `Instrument Sans` with `font-variant-numeric: tabular-nums` for body, labels, timers, and fares). Icons use **`lucide-react`** SVG icons styled to Stitch sizing and stroke weight for zero extra icon-font network overhead.
2. **Header Auth & Profile Pill (Q2):** Top-right header displays the Stitch light-mint pill (`#F0F5EC` with `#00652C` badge) on initial load: `Sign In` / `Sign Up` via Clerk when signed out, and Clerk `UserButton` + `Local Profile & Emergency Contacts` access when signed in.
3. **Footer + Mobile Bottom Nav (Q3):** Include the Stitch 3-column Footer across all pages (ensuring Privacy & Terms stay reachable everywhere) AND keep the 4-tab Mobile Bottom Nav (`Search`, `Tatkal`, `Passes`, `Safety`) on mobile (`< 768px`) with `pb-28` clearance.
4. **Favicon Brand Alignment (Q4):** Update `public/favicon.svg` to the `#00652C` green `TM` badge matching the header brand mark.
