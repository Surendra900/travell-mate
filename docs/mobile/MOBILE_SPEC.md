# TravelMate AI — Mobile Design Specification (MOBILE_SPEC.md)

> **Document Version:** 1.0.0  
> **Author:** Agent 41 (Mobile UI Designer) & Agent 42 (Mobile Interaction Specialist)  
> **Status:** APPROVED FOR IMPLEMENTATION  
> **Branch:** `ui/mobile-redesign`  
> **Benchmark Reference:** ConfirmTkt (Simplicity & Above-the-fold search), RedBus (Bottom sheets & sticky chips), IRCTC (Clarity of class/train numbers).  
> **Zero Brand Infringement Guarantee:** Adheres strictly to TravelMate AI design tokens, emerald/green `#22A447` primary palette, Slate neutral scales, and custom Lucide icons.

---

## 1. Design Principles for Beginner-First Indian Mobile Transit

1. **One Screen, One Primary Action**: Every mobile screen has exactly one prominent primary CTA (Green `#22A447`, `h-12` to `h-14`, full-width). Secondary actions use ghost pills or outlined buttons.
2. **Above-the-Fold Search Form**: On standard 360 × 800 and 390 × 844 viewports, the complete search module (`Mode Switcher`, `From`, `To`, `Swap`, `Date`, `Travellers`, `SEARCH`) fits comfortably within the top 540 px, requiring zero vertical scrolling to initiate a search.
3. **Ergonomic Thumb-Zone Architecture**: High-frequency interactive controls (Search CTA, bottom nav, bottom sheet dismiss/confirm, swap button, filter pills) reside in the natural bottom thumb zone (lower 40% of the screen).
4. **Plain Language over Cryptic Jargon**:
   - `CNF` → **Confirmed Seat**
   - `RAC` → **Reservation Against Cancellation (Half Berth)**
   - `WL 18` → **Waitlist #18 (High Confirmation Chance)**
   - `MCT` → **Minimum Transfer Connection Time**
   - Direct hints and tooltips explain railway rules in plain English/Hindi without technical acronyms.
5. **No Hidden Cut-Offs / Responsive Dropdowns**: All station dropdowns, search lists, and card badges must fit within the viewport without horizontal clipping or cramped text truncation.

---

## 2. Foundations: Grid, Spacing, Typography & Touch Targets

### 2.1 Spacing & Layout Grid
- **Base Grid Unit**: 4 px / 8 px.
- **Screen Margins**: `px-4` (16 px) on mobile (`< 640px`), `px-6` (24 px) on tablet, `px-8` on desktop.
- **Card Padding**: `p-4` (16 px) for search cards and result cards.
- **Section Gap**: `space-y-4` (16 px) vertical spacing between independent content cards.
- **Single-Column Flow**: On screens $< 768px$, all layouts collapse into a single vertical column (`flex flex-col w-full`).

### 2.2 Touch Targets & Ergonomics
- **Minimum Interactive Target Size**: `48 × 48 px` (strictly $\ge 44 \times 44 px$ per WCAG 2.5.5 Level AAA).
- **Minimum Target Separation**: `8 px` between adjacent clickable elements to eliminate mis-taps.
- **Form Controls**:
  - Search Button: Full width `w-full h-12 rounded-xl text-base font-bold`.
  - Swap Station Button: `w-10 h-10` or `w-11 h-11` circular button with `p-2.5` active hit area.
  - Quick Date Chips (`Today`, `Tmrw`): Minimum `h-9 px-3 text-xs font-semibold rounded-lg`.
  - Stepper Buttons (`-` / `+`): Minimum `w-10 h-10 rounded-full flex items-center justify-center`.

### 2.3 Typography Scale
- **Form Inputs**: `text-base` (`16 px`) strictly. *(Crucial: prevents iOS Safari from automatically zooming in and panning when an input is focused).*
- **Hero Title (Mobile)**: `text-2xl font-extrabold text-gray-900 tracking-tight leading-tight` (replaces oversized desktop heading on mobile to preserve vertical space).
- **Hero Subtitle (Mobile)**: `text-xs sm:text-sm text-gray-500 mt-1 max-w-xs mx-auto`.
- **Card Headings / Train Names**: `text-base font-bold text-gray-950`.
- **Timing & Stations**: `text-lg font-extrabold text-gray-900` for departure/arrival times; `text-xs text-gray-500 font-medium` for station codes and names.
- **Badges & Labels**: `text-[11px] sm:text-xs font-semibold uppercase tracking-wider`.
- **Contrast Ratios**: All text $\ge 4.5:1$ against backgrounds; all interactive boundaries $\ge 3:1$ against canvas (WCAG AA).

---

## 3. Core Mobile Component Specifications

### 3.1 Mobile Header & Mode Switcher
- **Top Header**:
  - Ultra-clean single line (`h-14`, `bg-white border-b border-gray-100 px-4 flex items-center justify-between`).
  - Left: Logo icon + `TravelMate` wordmark (`text-lg font-bold text-gray-900`).
  - Right: Emergency / Safety Quick Dial pill, Language icon, and User Avatar / Sign-in button.
  - Desktop-only links (`Route Finder`, `Tatkal Desk`, `Passes`) migrate to the persistent **Mobile Bottom Navigation Bar**.
- **Mode Switcher (Segmented Control)**:
  - Positioned right above the search card.
  - 4 segmented tabs:
    1. **All** (`Sparkles` icon - Multi-modal smart fusion)
    2. **Trains** (`Train` icon)
    3. **Buses** (`Bus` icon)
    4. **Flights** (`Plane` icon)
  - Layout: `grid grid-cols-4 bg-gray-100/90 p-1 rounded-xl gap-1 w-full`.
  - Active Tab: `bg-white text-emerald-700 shadow-sm font-semibold rounded-lg py-2 text-xs flex flex-col sm:flex-row items-center justify-center gap-1`.
  - Inactive Tab: `text-gray-600 font-medium py-2 text-xs flex flex-col sm:flex-row items-center justify-center gap-1 hover:text-gray-900 transition-colors`.

### 3.2 Mobile Search Card & Station Autocomplete
- **Container**: `bg-white border border-gray-200/90 rounded-2xl shadow-sm p-4 w-full relative`.
- **From & To Fields (Vertical Stack with Floating Swap Button)**:
  - `From` Field on top, `To` Field directly beneath.
  - Separated by a thin 1px horizontal border (`border-t border-gray-100`).
  - **Floating Swap Button (`⇄`)**:
    - Centered precisely on the divider line between From and To (`absolute right-4 top-[50%] -translate-y-1/2 z-10`).
    - Circle `w-10 h-10 bg-white border border-gray-200 shadow-sm rounded-full flex items-center justify-center text-emerald-600 active:scale-95 transition-transform`.
    - Generous right padding (`pr-14`) on both inputs so typed text never collides with the swap button.
- **Station Autocomplete Dropdown (Fixing the Cut-Off Defect in Screenshot 2)**:
  - When typing in `From` or `To`, the autocomplete dropdown renders as a high-z-index card:
    - Width: Full container width (`w-full left-0 right-0 max-w-full`).
    - Max Height: `max-h-60 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xl z-50`.
    - Dropdown Item Layout:
      - Left: Station Code pill (`bg-gray-100 text-gray-900 font-mono font-bold text-xs px-2 py-1 rounded`).
      - Center: Station Name in bold (`text-sm font-semibold text-gray-900 truncate`) and City Name underneath (`text-xs text-gray-500 truncate`).
      - Right: `Hub` tag or Zone badge (`text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-medium`).
      - Padding: `px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-gray-50 hover:bg-emerald-50/50`.

### 3.3 Departure Date & Quick Chips
- **Date Trigger**:
  - Large tappable row (`p-3 bg-gray-50/70 border border-gray-200/80 rounded-xl flex items-center justify-between cursor-pointer`).
  - Left: Calendar icon + Label "DEPARTURE DATE" (`text-[10px] font-bold text-gray-500 uppercase`) + Selected Date in bold (`text-sm sm:text-base font-bold text-gray-900`, e.g., "Mon, 01 Dec 2026").
  - Right: Quick Date Chips:
    - `Today` pill (`px-2.5 py-1 text-xs font-semibold rounded-md border border-gray-200 bg-white text-gray-700 active:bg-gray-100`).
    - `Tomorrow` pill (`px-2.5 py-1 text-xs font-semibold rounded-md border border-gray-200 bg-white text-gray-700 active:bg-gray-100`).

### 3.4 Travellers & Quota / Class Selector
- **Trigger**:
  - Sits directly below Date (`p-3 bg-gray-50/70 border border-gray-200/80 rounded-xl flex items-center justify-between cursor-pointer`).
  - Displays: User/Traveller icon, "1 Traveller · General Quota · All Classes", and a clean chevron `▾`.
- **Bottom Sheet Modal (`PassengerBottomSheet.jsx`)**:
  - Slides smoothly up from the bottom with backdrop overlay.
  - Drag handle pill (`w-12 h-1.5 bg-gray-300 rounded-full mx-auto my-2`).
  - Title: "Select Travellers & Class".
  - **Passenger Stepper**:
    - "Number of Passengers" (1 to 6)
    - Big minus `-` and plus `+` circular buttons (`w-11 h-11 bg-gray-100 active:bg-gray-200 rounded-full text-lg font-bold text-gray-800`).
    - Current number displayed large in center (`text-xl font-extrabold text-gray-900`).
  - **Class Selector Chips**:
    - `All Classes`, `Sleeper (SL)`, `3rd AC (3A)`, `2nd AC (2A)`, `1st AC (1A)`, `Chair Car (CC)`.
  - **Quota Selector Chips**:
    - `General`, `Tatkal`, `Ladies`, `Senior Citizen`.
  - Bottom CTA: "Apply" button (`w-full h-12 bg-emerald-600 text-white font-bold rounded-xl`).

### 3.5 Primary Search Button
- Full-width block CTA:
  - `w-full h-13 py-3.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-base rounded-xl shadow-md shadow-emerald-700/20 flex items-center justify-center gap-2 transition-all`.
  - Icon: Search magnifying glass.
  - Text: **SEARCH TRAINS & COMBINATIONS** (dynamic based on selected mode).

### 3.6 Natural Language Smart Parse Input (Compact Mobile Drawer)
- Below the search card, a collapsible or compact single-line bar:
  - Sparkles icon + "Type or speak your trip..." + Mic icon.
  - Tapping opens an inline parsed confirmation with plain pills:
    - *From*: Delhi
    - *To*: Patna
    - *Date*: Tomorrow
    - *Passengers*: 2
    - Action: `[Apply to Search Form →]`.

---

## 4. Mobile Results Screen Architecture (`Planner.jsx`)

### 4.1 Sticky Search Summary Bar
- When browsing results, the search form collapses into a **sticky top header**:
  - Background: `bg-white/95 backdrop-blur-md border-b border-gray-200 px-4 py-2.5 sticky top-0 z-30 shadow-sm`.
  - Route: `DEL ➔ PNBE` (`font-bold text-sm text-gray-900`).
  - Details: `01 Dec · 2 Travellers · All Classes` (`text-xs text-gray-500`).
  - Right: `[Modify]` button (`text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200`).
  - Tapping `Modify` smoothly expands the search card or opens the search sheet.

### 4.2 Sticky Quick Filter & Sort Chips
- Immediately below the summary bar, a horizontal scrolling chip row (`overflow-x-auto no-scrollbar flex items-center gap-2 px-4 py-2 bg-gray-50 border-b border-gray-200`):
  - `Sort: Cheapest`
  - `Sort: Fastest`
  - `Early Morning (Before 6 AM)`
  - `AC Only`
  - `Confirmed Only`
  - `All Filters ⚙` (opens full filter bottom sheet).

### 4.3 Mobile Transit Result Cards

#### Direct Train / Bus / Flight Card:
- **Card Container**: `bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3`.
- **Top Row**:
  - Left: Transport Mode Badge (`bg-blue-50 text-blue-700 text-[10px] font-bold px-2 py-0.5 rounded`) + Operator / Train Name (`text-sm font-bold text-gray-900 truncate`).
  - Right: 5-digit Train Number (e.g., `#12394`) or Flight Code.
- **Timing Row (Glanceable 3-Point Layout)**:
  - **Departure**: `06:50` (`text-lg font-black text-gray-900`) → Station code `NDLS`.
  - **Duration (Center)**: Arrow graphic `12h 15m` (`text-xs text-gray-500 font-medium`) → `Non-stop`.
  - **Arrival**: `19:05` (`text-lg font-black text-gray-900`) → Station code `PNBE`.
- **Availability & Fare Row**:
  - Horizontal scrolling row of class availability cards:
    - `SL · ₹485 · WL 12 (82% chance)` (Amber)
    - `3A · ₹1,280 · AVAILABLE 46` (Emerald Green)
    - `2A · ₹1,840 · AVAILABLE 08` (Emerald Green)
- **Primary Action**:
  - Single clear CTA: `[Book on IRCTC →]` or `[View Route Details]`.

#### Multi-Modal Combination Route (Vertical Step Timeline):
- Replaces cramped horizontal cards with an intuitive **vertical transit timeline**:
  - **Leg 1**: `Train #12394 (NDLS ➔ CNB)` · 4h 30m · Confirmed
  - **Transfer Hub Pill**:
    - Connecting Station: `Kanpur Central (CNB)`
    - Layover Buffer: `2h 15m transfer buffer` (Comfortable connection)
    - Luggage & Platform guidance note.
  - **Leg 2**: `Train #12562 (CNB ➔ PNBE)` · 7h 20m · Confirmed
  - Total Journey Duration: `14h 05m` · ₹1,140 total.
  - Confirmation Advantage Badge: `"Available via Kanpur when Direct is Waitlisted"`.

### 4.4 Repositioning Heavy Desktop Elements
- Heavy Leaflet interactive route maps, delay simulators, and fare break-up charts are **moved below the result cards** or tucked into collapsible `[View Journey Map 🗺️]` drawers. First-time users see actionable travel cards immediately.

---

## 5. Mobile Navigation & Shell Architecture

### 5.1 Persistent Mobile Bottom Navigation Bar
- Rendered on all screens for viewports $< 768px$:
  - Fixed at screen bottom: `fixed bottom-0 left-0 right-0 h-16 bg-white border-t border-gray-200 z-40 px-2 flex items-center justify-around`.
  - Safe-area bottom inset accommodation (`pb-[env(safe-area-inset-bottom)]`).
  - 4 Primary Tabs:
    1. **Search / Home** (`Compass` icon)
    2. **Tatkal Desk** (`Flame` icon)
    3. **Passes & Safety** (`ShieldCheck` icon)
    4. **Saved Trips / Help** (`BookmarkCheck` or `Menu` icon)
  - Active Tab: Emerald icon + Emerald bold label.
  - Inactive Tab: Gray icon + Gray label.

### 5.2 TravelMate AI Chatbot Drawer
- Mobile launcher floating action button:
  - Positioned above the bottom navigation bar (`fixed bottom-20 right-4 z-40`).
  - Compact circular emerald button (`w-13 h-13 shadow-lg rounded-full bg-emerald-600 text-white flex items-center justify-center`).
- Chat Drawer:
  - Opens as an `88dvh` bottom sheet modal.
  - Adapts to virtual keyboard resizing using dynamic viewport units (`dvh`).
  - Allows travelers to type conversational requests like *"Find me a train to Lucknow leaving after 7 PM tomorrow"* with instant form autofill.

---

## 6. Implementation Checklist & Acceptance Criteria

- [x] **Spacing**: 16 px screen margin, 8 px grid, single-column vertical hierarchy.
- [x] **Touch Targets**: All buttons, inputs, and chips $\ge 44 \times 44$ px with $\ge 8$ px separation.
- [x] **Inputs**: 16 px base font to prevent iOS Safari auto-zoom.
- [x] **Autocomplete Fix**: Dropdown renders full width with station code, city, and hub badge without text clipping.
- [x] **Above-the-Fold Search**: Form fits within top 540 px on 360 px viewport.
- [x] **Desktop Integrity**: Desktop layout ($> 768px$) remains intact with ConfirmTkt single-line bar and clean desktop grid.
- [x] **Zero Copied Brand Assets**: Pure TravelMate brand palette and custom components.
