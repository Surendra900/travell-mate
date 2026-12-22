# Ticket View Restructure Specification (Phase 3)

**Owner:** Agent 25 (Ticket UX Specialist)  
**Reviewed by:** Agent 23 (UI Design Director)  
**Date:** 2026-12-23  
**Design System Reference:** `/docs/ui-redesign/DESIGN_SYSTEM.md`

---

## Plain-English Purpose

First-time Indian rail/bus/flight travelers need to compare options in seconds without parsing cluttered developer badges or nested tables:
- **Direct Tickets** follow the familiar **IRCTC / Confirmtkt train-list card**: operator/number at top-left, price & availability at top-right, clear Departure → Duration → Arrival timeline across the center, visible sort/filter bar above the list (`Price`, `Duration`, `Departure Time`), and **one primary booking button** per option.
- **Multimodal Recovery Journeys** clearly advertise up front that they are **multi-leg combinations** (`Train + Bus`, `Flight + Train`, `Train + Train`, or `3-Leg Route`) using a **connected vertical/horizontal stepped timeline** (`Leg 1` → `Transfer Hub & Layover Wait Time` → `Leg 2` ...), **one total price** (honestly showing `Unavailable` / partial when a leg lacks fare), **one total duration**, and **one primary action** for the whole journey.

---

## 1. Direct Ticket View Restructure (`LiveResultsPanel.jsx` Direct Cards)

### Top Control Strip (Visible, Simple Sort & Filter)
- **Sort Pills / Select:** `Departure Time`, `Shortest Duration`, `Lowest Fare` (matches IRCTC/Confirmtkt sorting clarity).
- **Mode / Quick Filters:** Mode tabs (`All`, `Train`, `Bus`, `Flight`), `Confirmed / Available Only` toggle, and class selector pills where applicable.

### Single Direct Option Card Anatomy
1. **Top Row:**
   - Left: Mode icon (`lucide-react`), Service Name (`font-headline text-title-md`), Service/Train Number (`tabular-nums`), and **single** `ProvenanceBadge` (`LIVE`, `TIMETABLE`, or `ESTIMATE` — remove duplicate `SourceBadge`).
   - Right: Single Fare (`₹X,XXX` in `tabular-nums` bold, or `Check fare on portal` if `null`) + Availability Status Badge (`AVAILABLE` in `#E8F4E5`/`#14371D`, `WL`/`RAC` in `#FEF3C7`/`#78350F`, `UNAVAILABLE`/`REGRET` in `#EAEFE6`/`#3F493F`).
2. **Middle Timeline Row (3-column clean grid):**
   - Left: **Departure Time** (`text-headline-md font-bold tabular-nums`) + Origin Station Name/Code (`text-label-md text-light-on-surface-variant`).
   - Center: Hairline track with **Total Duration** pill (`tabular-nums`) + Stops / Direct label.
   - Right: **Arrival Time** (`text-headline-md font-bold tabular-nums`) + Destination Station Name/Code + Day Offset (`+1d` if overnight).
3. **Optional Cabin Chips Row (if train has class options):** Clean horizontal chips (`SL`, `3A`, `2A`, `CC`) selecting fare & availability live.
4. **Bottom Action Row:**
   - Nearby-station warning banner (`NearbyNodeLabel`, amber when > 50 km) if applicable.
   - Secondary links (`Save Plan`, `Stops` toggle) on left; **One Primary CTA Button** (`rounded-md`, `bg-[#00652C]`, `Book on Official Portal` + external icon) on right.

---

## 2. Multimodal Ticket View Restructure (`MultimodalTimelineCard.jsx` & `CombinationRouteCard.jsx`)

### Top Journey Summary Banner (Always Scannable at a Glance)
- **Combination Badge & Order:** Explicit header pill e.g. `2-Leg Recovery: Train + Bus` or `3-Leg Recovery: Train + Flight + Bus` so a beginner never mistakes it for a single vehicle.
- **Summary Strip:**
  - **Total Journey Duration** (`Xh Ym`)
  - **Total Price** (`₹X,XXX` summed strictly when ALL legs have verified numeric fares; otherwise `"Partial fare (verify missing leg)"` or `"Unavailable"` — never fake totals)
  - **Transfer Count & Risk Pill** (`1 Transfer at CNB · Safe 90m buffer` or `Tight transfer`)
- **Primary Journey Action:** One clear `rounded-md` `#00652C` button (`Open Official Booking Steps` / `Save & Prepare Journey`) plus expandable leg booking links.

### Connected Stepped Timeline (Chronological Order)
Rendered as an unmistakable vertical stepped track on Mobile/Tablet and clean connected steps on Desktop/TV:
1. **Leg N Card (`bg-[#F0F5EC] border-[#CBD5C9] rounded-md`):**
   - Step dot + Mode icon + `Leg 1: Train` / `Leg 2: AC Bus` + Operator/Train Number + single `ProvenanceBadge`.
   - `Origin (Code) [Depart Time]` → `Duration` → `Destination (Code) [Arrive Time]`.
   - Leg Fare (or `Fare unavailable`) + optional Leg Booking Link.
2. **Transfer / Layover Connector Node (Between Legs):**
   - Distinct connector pill on the timeline spine: `Transfer at <Hub Name (Code)> · Layover: <Wait Time> (MCT <Min>m)` with Transfer Risk Badge (`Safe Buffer`, `Moderate`, or `Tight / Cross-Station`).
   - Unbundled ticketing disclaimer strip when separate PNRs apply (Train -> Flight, etc.).

---

## 3. Preserved Logic & Verification Contracts
- Zero changes to `api/*`, `server/*`, `src/utils/multimodalRouter.js`, `src/utils/itineraryNormalizer.js`, or `shared/utils/itineraryFirewall.js`.
- All existing `data-testid` attributes (`combination-pair-badge`, `live-results-section`, etc.) preserved cleanly so regression tests stay green.
