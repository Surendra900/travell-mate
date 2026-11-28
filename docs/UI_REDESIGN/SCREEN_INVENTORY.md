# TRAVELMATE AI: COMPREHENSIVE SCREEN INVENTORY & REDESIGN PLAN

**Author:** Senior Frontend / UI Engineer & UX Designer  
**Target:** Safe, Incremental UI/UX Redesign (ConfirmTkt / redBus / IRCTC Clarity)  
**Branch:** \`safe-ui-redesign\`  
**Status:** Step 0 Proposal (Pending User Approval)

---

## 1. INVENTORY OVERVIEW

This inventory catalogs all **14 primary screens/routes**, **9 interactive dialogs/modals**, and **6 dedicated application states** (loading, empty, error, offline). For every entry, the current implementation, UX friction points, proposed redesign changes, and safety classifications are specified.

**Strict Safety Rule:** Zero modifications will be made to application logic, hooks, state variables, event handlers, route paths, API endpoints, or database queries. Only presentation-layer markup (Tailwind classes, CSS, icons, layout containers, and semantic HTML) will be updated.

---

## 2. DETAILED SCREEN & ROUTE INVENTORY

### Screen 1: App Shell, Global Layout, Navbar & Mobile Navigation
- **Route / File Path:** \`/\* \` | \`src/App.jsx\`, \`src/components/Navbar.jsx\`, \`src/components/Footer.jsx\`, \`src/index.css\`
- **Main Purpose:** Top-level application shell, sticky navigation bar, mobile drawer, global toast notifications, and footer links.
- **Existing UI Elements:**
  - Sticky top header (\`h-14\`) with green TM avatar badge and "TravelMate" brand text.
  - 4 desktop navigation tabs: Route Finder (\`/planner\`), Tatkal Desk (\`/planner?mode=tatkal\`), Passes & Safety (\`/safety\`), Saved Trips (\`/saved\`).
  - Language selector dropdown (14 Indic languages).
  - AccountMenu (Clerk Auth status or Local Profile trigger).
  - Mobile hamburger button triggering slide-in drawer.
  - Global footer with 4 columns (Brand summary, Legal links, Support modals, Copyright).
- **Current UX Issues:**
  - Navbar tabs can feel crowded on smaller laptops (1024px–1180px).
  - The mobile drawer lacks clear active state indicators for the currently open route.
  - Footer contains slightly divergent font sizes and inconsistent link padding.
- **Proposed Redesign Changes:**
  - Redesign navbar with ConfirmTkt/redBus-style clean white bar (\`bg-white border-b border-gray-200\`).
  - Active tab indicator: solid bottom border (\`border-b-2 border-[#168A47] text-[#168A47] font-semibold\`) with clean monochrome Lucide icons.
  - Redesign mobile navigation drawer with crisp white card items, 44px tap targets, and clear active state backgrounds.
  - Standardize container across all screens to \`max-w-5xl mx-auto px-4 sm:px-6\`.
- **Components to Reuse / Create:** \`Navbar.jsx\`, \`Footer.jsx\`, \`LanguageSelector.jsx\`, \`AccountMenu.jsx\`.
- **Risk Level:** **Low** (Pure layout & Tailwind utility enhancements).
- **Logic Changes Required?** **NO.**

---

### Screen 2: Home / Starting Search Screen
- **Route / File Path:** \`/\` | \`src/pages/Home.jsx\`
- **Main Purpose:** High-conversion starting search screen for train, bus, flight, and multi-modal journeys.
- **Existing UI Elements:**
  - Route Recovery engine header with tagline.
  - Mode selector tabs: All Combinations, Trains Only, Buses, Flights.
  - Clean horizontal search form (From StationAutocomplete, Swap button, To StationAutocomplete, Travel Datepicker, Today/Tmrw quick offset buttons, Search button).
  - Secondary utility strip: "Need to travel tonight? (12h)" checkbox, "Check PNR Confirmation" button, "Open Tatkal Live Countdown Desk" link.
  - NaturalLanguageQueryInput (AI query input with parameter chips).
  - High-traffic corridor quick buttons (Delhi ⇄ Patna, Delhi ⇄ Mumbai, Hyderabad ⇄ Bengaluru, Kolkata ⇄ Chennai).
  - "How Route Recovery Works in 3 Steps" informational card.
  - "Direct route unavailable? Here is what TravelMate builds for you" (3 columns: Train+Train, Train+Bus, Train+Flight).
  - Official data honesty guarantee banner.
- **Current UX Issues:**
  - The mode tabs, search form, and utility controls are visually stacked without distinct visual card separation.
  - The date picker input and "Today/Tmrw" buttons can feel cramped on small mobile viewports.
  - The secondary strip contains mixed link styles and text sizes.
- **Proposed Redesign Changes:**
  - Redesign search box into a unified, high-contrast white card (\`bg-white border border-[#E5E7EB] rounded-lg p-5 shadow-xs\`) similar to redBus / ConfirmTkt hero search card.
  - Modernize mode tabs into clean segmented button pills with active green indicator.
  - Restyle station input boxes with clear floating labels ("FROM", "TO"), station code tags (\`NDLS\`), and circular interchange swap icon.
  - Restyle "Need to travel tonight? (12h)" into an accessible toggle pill badge (\`⚡ Tonight's Urgent Departures\`).
  - Calm, focused 3-step explainer card with numbered circle indicators (\`1 → 2 → 3\`).
- **Components to Reuse / Create:** \`StationAutocomplete.jsx\`, \`NaturalLanguageQueryInput.jsx\`, \`PnrPredictorModal.jsx\`.
- **Risk Level:** **Low** (Presentation-layer only; all form inputs and handlers preserved).
- **Logic Changes Required?** **NO.**

---

### Screen 3: Journey Planner — Route Finder Tab
- **Route / File Path:** \`/planner\` | \`src/pages/Planner.jsx\`, \`src/planner/NormalPlanner.jsx\`
- **Main Purpose:** In-depth multi-modal journey configuration, station autocomplete, filter preferences, and results orchestration.
- **Existing UI Elements:**
  - Header: Network status badge, Page title, "Check PNR Status" button, Tab switcher (Route Finder vs. Tatkal Desk).
  - Urgent Tonight banner (when active).
  - Demo mode banner (when active).
  - Low-network active banner (when offline).
  - Search form inside \`NormalPlanner.jsx\`:
    - Mode tabs (Train, Bus, Flight, Multimodal).
    - Station From and To autocompletes with swap button.
    - Travel Date picker with Today/Tmrw buttons.
    - Class / Quota selector dropdowns.
    - Passenger count selector (1–6) and Budget slider/input.
    - Natural language query assistant.
    - "Search Journeys" primary button.
  - MasterTrustPanel (unbundled ticketing and official partner disclaimers).
- **Current UX Issues:**
  - Multiple nested containers create visual clutter.
  - Dropdown select controls vary in styling across Class, Quota, and Passengers.
  - Urgent departure and demo banners use varying shades of amber and yellow.
- **Proposed Redesign Changes:**
  - Introduce structured multi-step flow indicator at top:  
    \`1. Search Route → 2. Select Option → 3. Passenger Details → 4. Verified Pass\`.
  - Harmonize form inputs into clean redBus-style grid (\`grid-cols-1 md:grid-cols-4 gap-3\`) with unified border and focus states.
  - Standardize warning banners into a consistent light amber surface (\`bg-[#FEF7E6] border border-[#F6DFB1] text-[#A15C07] rounded-lg p-4\`).
- **Components to Reuse / Create:** \`NormalPlanner.jsx\`, \`StationAutocomplete.jsx\`, \`MasterTrustPanel.jsx\`.
- **Risk Level:** **Medium** (Core operational form; must rigorously preserve all props and `update()` bindings).
- **Logic Changes Required?** **NO.**

---

### Screen 4: Journey Planner — Tatkal Desk Tab
- **Route / File Path:** \`/planner?mode=tatkal\` | \`src/pages/Planner.jsx\`, \`src/planner/EmergencyTatkalPlanner.jsx\`
- **Main Purpose:** Live dual-window countdown timers (10:00 AM AC Tatkal & 11:00 AM Non-AC Tatkal), passenger credential prep, and IRCTC quota guidance.
- **Existing UI Elements:**
  - Dual countdown clock cards (AC Tatkal countdown, Non-AC Tatkal countdown) with live second ticks.
  - Server time synchronization status indicator.
  - Tatkal Quota booking window rules accordion.
  - Quick Passenger Details form (Passenger name, Age, Berth preference, ID type) for one-click clipboard copying.
  - Direct IRCTC Tatkal booking gateway action button.
- **Current UX Issues:**
  - Countdown clocks have uneven padding on mobile screens.
  - Action buttons for clipboard copying and IRCTC navigation have inconsistent visual weights.
- **Proposed Redesign Changes:**
  - Redesign countdown widgets into clean ConfirmTkt Tatkal-style cards with bold monospaced/tabular digital timers (\`tabular-nums text-2xl font-bold\`).
  - Clear amber-accented header badge: "⚡ IRCTC Tatkal Window Opens at 10:00 AM (AC) & 11:00 AM (Non-AC)".
  - Compact passenger prep card with 1-click "Copy Credentials" button for rapid autofill on IRCTC.
- **Components to Reuse / Create:** \`EmergencyTatkalPlanner.jsx\`, \`TatkalEmergencyTimer.jsx\`.
- **Risk Level:** **Medium** (Precision timers and form fields preserved).
- **Logic Changes Required?** **NO.**

---

### Screen 5: Search Results & Filter Experience
- **Route / File Path:** Inline in \`/planner\` | \`src/components/LiveResultsPanel.jsx\`, \`MultimodalTimelineCard.jsx\`, \`StationHopperCard.jsx\`
- **Main Purpose:** Presentation of ranked travel options (Direct trains, buses, flights, plus 1-transfer split routes via Top 25 junction hubs).
- **Existing UI Elements:**
  - Results header with route summary (e.g. "Delhi (NDLS) → Patna (PNBE) • 24 Oct 2026").
  - Filter and sort toolbar: All, Fastest, Cheapest, Fewest Transfers; Speed vs. Budget sorting.
  - Direct Results Cards (\`ResultCard\`) showing departure, arrival, duration, train name/number, availability status, fare, and "Book on IRCTC" deep link.
  - Multimodal Split-Routing Cards (\`MultimodalTimelineCard\`) displaying Leg 1 + Hub Layover (with Minimum Connecting Time buffer) + Leg 2.
  - Station Hopper Quota Hack Cards (\`StationHopperCard\`).
  - Backup Contingency Plans (\`BackupPlan\`).
  - Delay Contingency Simulator (\`DelayContingencySimulator\`).
  - Visual Route Map modal toggle (\`RouteMap\`).
- **Current UX Issues:**
  - Complex split-route cards use multiple nested colored boxes and borders, leading to visual fatigue.
  - Layover transfer buffers (e.g. "90 min layover at Kanpur Central") need clearer visual distinction from leg journey times.
  - Filter chips lack unified spacing and active pill indicators.
- **Proposed Redesign Changes:**
  - Redesign result cards into clean, modern ConfirmTkt-style horizontal cards:
    - Large departure and arrival times in \`tabular-nums text-lg font-bold\`.
    - Horizontal transit timeline with junction dot and MCT layover badge.
    - Green availability badge (\`AVL 42\` / \`RAC 12\` / \`RLWL 5\`) and crisp price in bold (\`₹1,450\`).
    - Standardized green action buttons: "Book on Official Portal" with external link icon.
  - Clean filter strip with segmented pills: \`All Options (12)\`, \`Fastest\`, \`Cheapest\`, \`Trains Only\`, \`Buses\`.
- **Components to Reuse / Create:** \`LiveResultsPanel.jsx\`, \`ResultCard\`, \`MultimodalTimelineCard.jsx\`, \`StationHopperCard.jsx\`, \`ProvenanceBadge.jsx\`.
- **Risk Level:** **Medium** (High visual density; must preserve all deep links, booking handlers, and pricing logic).
- **Logic Changes Required?** **NO.**

---

### Screen 6: Live Transit Tracking & Station Boards
- **Route / File Path:** Inline in \`/planner\` | \`src/planner/TrainRunningStatus.jsx\`, \`LiveStationDashboard.jsx\`, \`SeatAvailabilityChecker.jsx\`
- **Main Purpose:** Real-time railway status inquiry: live train running status, station live arrival/departure boards, and quota availability.
- **Existing UI Elements:**
  - Train number search input with quick suggestions (12301 Rajdhani, 12004 Shatabdi).
  - Vertical station timeline showing passed stations, current live position, and upcoming stations with delay markers (+15m, On Time).
  - Station board: Station code input, 2h/4h/8h window filter, arrivals/departures table.
  - Seat availability checker: Class and Quota dropdowns with live availability grid.
- **Current UX Issues:**
  - The live tracking timeline uses legacy circle markers with inconsistent line alignment.
  - Tables lack fixed column widths and clean row borders.
- **Proposed Redesign Changes:**
  - Modernize vertical train status tracker to match redBus / RailYatri live tracking:
    - Green train icon marking active train position.
    - Clean station list with scheduled time vs. estimated time in \`tabular-nums\`.
    - Clear delay badges (green \`On Time\`, amber \`Late 15m\`, red \`Late 45m+\`).
- **Components to Reuse / Create:** \`TrainRunningStatus.jsx\`, \`LiveStationDashboard.jsx\`.
- **Risk Level:** **Low** (Display components with pure tabular presentation).
- **Logic Changes Required?** **NO.**

---

### Screen 7: Passes & Safety Hub — Passes Tab
- **Route / File Path:** \`/safety\` (activeTab = 'passes') | \`src/pages/SafetyMode.jsx\`
- **Main Purpose:** Overview of saved offline digital traveler passes, emergency recovery packs, and offline cache synchronization.
- **Existing UI Elements:**
  - Navigation tabs: Offline Passes, Safety SOS & Dialers, Guidelines & Protocols.
  - Sync Offline Pack button with status badge ("Offline Pack Ready • Cached 10m ago").
  - Digital travel pass preview card (Origin, Destination, Leg 1, Leg 2, Hub buffer, Fare, QR Code toggle).
  - Print / Download / Copy Summary buttons.
- **Current UX Issues:**
  - Action buttons (Print, Download, Copy) are rendered in a wrap list without distinct primary/secondary visual hierarchy.
  - Digital pass preview has multiple border lines and mixed font weights.
- **Proposed Redesign Changes:**
  - Redesign digital pass preview into a boarding pass format with perforated edge styling, clear QR code container, and high-contrast station nodes.
  - Unified action bar: Primary green "View QR Pass", secondary "Print / Download", tertiary "Copy".
- **Components to Reuse / Create:** \`SafetyMode.jsx\`, \`OfflineTravelerPassModal.jsx\`.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

### Screen 8: Passes & Safety Hub — Safety SOS Tab
- **Route / File Path:** \`/safety\` (activeTab = 'sos') | \`src/pages/SafetyMode.jsx\`, \`src/components/EmergencyToolkit.jsx\`
- **Main Purpose:** Emergency SOS hub with 1-tap national telephony dialers, WhatsApp emergency coordinate broadcast, and trusted contacts.
- **Existing UI Elements:**
  - National Emergency 112 button (red 1-tap dialer).
  - Railway Helpline 139 button.
  - Medical Ambulance 108 button.
  - Police 100 button.
  - WhatsApp emergency alert builder with GPS coordinate attachment.
  - Emergency contacts manager (Add contact: Name, Phone, Relationship).
  - Incident protocol cards (Medical emergency, Train breakdown, Harassment, Lost baggage).
- **Current UX Issues:**
  - Some emergency panels use dark backgrounds (\`bg-slate-950\`, \`bg-red-950\`) that clash with the clean light design system.
  - Emergency dial buttons need maximum touch targets (at least 56px height) for high-stress usability.
- **Proposed Redesign Changes:**
  - Redesign dark panels into high-visibility white cards with bold red borders (\`border-red-300 bg-white\`) and dark text.
  - Enlarge 1-tap dialer buttons to 56px height with large numeric badges (\`112\`, \`139\`, \`108\`, \`100\`) and accessible telephone icons.
  - Clean, high-trust contact card layout with 1-tap call/SMS action pills.
- **Components to Reuse / Create:** \`EmergencyToolkit.jsx\`, \`EmergencyCard.jsx\`.
- **Risk Level:** **Low** (Telemetry protocols and \`tel:\` links strictly preserved).
- **Logic Changes Required?** **NO.**

---

### Screen 9: Passes & Safety Hub — Guidelines Tab
- **Route / File Path:** \`/safety\` (activeTab = 'guidelines') | \`src/pages/SafetyMode.jsx\`
- **Main Purpose:** Transit passenger safety guidelines, women safety helplines (1091, 181), and emergency travel protocols.
- **Existing UI Elements:**
  - Protocol cards accordion.
  - Official railway security numbers.
  - Passenger rights during rail cancellations and delays.
- **Current UX Issues:**
  - Dense text blocks without scannable bullet points or high-contrast headers.
- **Proposed Redesign Changes:**
  - Clean card layout with clear typography, bold helpline numbers, and checklist items for emergency preparation.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

### Screen 10: Emergency Category Detail View
- **Route / File Path:** \`/safety/:id\` | \`src/pages/EmergencyDetail.jsx\`
- **Main Purpose:** Specialized deep-dive emergency guide for specific categories (medical, police, fire, railway).
- **Existing UI Elements:**
  - Back navigation button.
  - Category header with icon and description.
  - Primary dialer button.
  - Checklist of immediate recommended actions.
  - Hospital / Police station locator helper.
- **Current UX Issues:**
  - Back button lacks prominent touch area.
  - Content hierarchy can be streamlined into a single focused card.
- **Proposed Redesign Changes:**
  - Standardized \`← Back to Safety Hub\` link at top.
  - Centered high-priority dialer card with 56px button height.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

### Screen 11: Saved Plans & Vault Manager
- **Route / File Path:** \`/saved\` (and alias \`/plans\`) | \`src/pages/SavedPlans.jsx\`
- **Main Purpose:** Traveler passbook for saved itineraries, AES-GCM encrypted health/pass records, and PNR status tracking.
- **Existing UI Elements:**
  - Header: Saved trips count, Download Offline Passbook button, Check PNR button.
  - Saved journey cards: Route From/To, Service name, Timings, PNR status badge, Quality score gauge (0–100%), Delete button, Open in Planner button.
  - Empty state when zero journeys are saved.
- **Current UX Issues:**
  - Cards contain heavy nested borders.
  - PNR status refresh button needs clear loading spinner feedback.
- **Proposed Redesign Changes:**
  - Redesign into a clean "My Trips" card list modeled on redBus / ConfirmTkt:
    - Origin and Destination with prominent city codes.
    - Status pill (\`CONFIRMED\`, \`RAC\`, \`PLANNED\`).
    - Clean action row: "Open Pass", "View in Planner", "Delete".
  - Polished empty state with friendly travel bag icon and "Plan Your First Journey" primary green button.
- **Components to Reuse / Create:** \`SavedPlans.jsx\`, \`OfflinePassModal.jsx\`, \`PnrPredictorModal.jsx\`.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

### Screen 12: Journey Carbon & Speed Analyzer
- **Route / File Path:** \`/analyze\` | \`src/pages/AnalyzeJourney.jsx\`
- **Main Purpose:** Carbon footprint comparison, route telemetry analysis, and green transit scoring across train, bus, and flight.
- **Existing UI Elements:**
  - Suggested query chips (e.g. "Delhi to Mumbai overnight train", "Bangalore to Goa bus").
  - Travel query input with Send button.
  - Journey analysis collapsible section.
  - Comparison grid (Duration, CO2 emissions, Transit Score, Estimated fare).
- **Current UX Issues:**
  - Grid layout wraps inconsistently on tablet viewports.
  - Visual comparison bars could be more intuitive and scannable.
- **Proposed Redesign Changes:**
  - Reorganize comparison into clean horizontal comparison bars (Train: green, Bus: amber, Flight: blue) with exact CO2 kg numbers in \`tabular-nums\`.
  - Polished query input bar with 44px height and primary green send button.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

### Screen 13: Legal & Compliance Suite
- **Route / File Path:** \`/privacy\`, \`/terms\`, \`/disclaimer\`, \`/cookies\` | \`src/pages/PrivacyPolicy.jsx\`, \`TermsOfService.jsx\`, \`LegalDisclaimer.jsx\`, \`CookiePolicy.jsx\`
- **Main Purpose:** India DPDP Act 2023 compliance, unbundled ticketing disclaimers, and terms of service.
- **Existing UI Elements:**
  - Verified legal prose, statutory disclaimers, and DPDP rights explanations.
- **Current UX Issues:**
  - Text-heavy layout lacks comfortable reading margins and structured table of contents.
- **Proposed Redesign Changes:**
  - Clean document container (\`max-w-4xl mx-auto p-6 sm:p-8 bg-white border border-gray-200 rounded-lg shadow-xs\`).
  - Clear typography with numbered section headings and callout alert boxes for statutory disclaimers.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

### Screen 14: Not Found Recovery Page (404)
- **Route / File Path:** \`/*\` | \`src/pages/NotFound.jsx\`
- **Main Purpose:** Graceful 404 error catch-all directing stranded users back to safety or search.
- **Existing UI Elements:**
  - 404 header, brief message, "Back to Home" button, "Open Emergency Hub" link.
- **Current UX Issues:**
  - Minimalistic layout that could provide clearer route suggestions.
- **Proposed Redesign Changes:**
  - Centered clean card with compass icon, friendly recovery message, primary green "Back to Search" button, and secondary "Emergency Safety Hub" button.
- **Risk Level:** **Low.**
- **Logic Changes Required?** **NO.**

---

## 3. MODALS, DRAWERS & DIALOG INVENTORY

| Modal / Dialog | File Path | Trigger Locations | Main Purpose | Proposed Redesign | Risk Level |
|---|---|---|---|---|---|
| **M-01: PNR Status Predictor** | \`src/components/PnrPredictorModal.jsx\` | Home hero, Navbar, Planner header, SavedPlans | Input 10-digit PNR; displays deterministic confirmation percentage and seat allocation. | Clean white modal, prominent 10-digit input with \`tabular-nums\`, color-coded confirmation gauge (Green >75%, Amber 50-75%, Red <50%). | Low |
| **M-02: Offline Traveler Pass** | \`src/components/OfflineTravelerPassModal.jsx\` | SafetyMode, SavedPlans | Generates scannable digital boarding pass with embedded emergency QR code. | Boarding pass visual motif with perforated divider line, centered QR canvas, and high-contrast text. | Low |
| **M-03: Local Profile / Onboarding** | \`src/components/OnboardingModal.jsx\` | AccountMenu ("Local Profile"), cold load | Stores name, phone, emergency contact, and IRCTC username in LocalStorage. | Clean 2-column form, visible field labels, 44px inputs, green "Save Profile" action. | Low |
| **M-04: Contact & Support Modal** | \`src/components/ContactModal.jsx\` | Footer ("Contact Support") | In-app support form with honeypot spam protection and rate limiting. | Clean white modal, clear input focus rings, 44px tap targets, instant confirmation toast. | Low |
| **M-05: Traveler Feedback Modal** | \`src/components/FeedbackModal.jsx\` | Footer ("Give Feedback") | 5-star route accuracy and app satisfaction feedback. | 5-star interactive rating row, category select dropdown, clean feedback textarea. | Low |
| **M-06: DPDP Privacy & Consent** | \`src/components/DpdpPrivacyModal.jsx\` | Footer ("Manage DPDP Consent") | Toggle explicit consent for Google Analytics 4 and local storage caching. | Toggle switches with clear DPDP Act 2023 legal explanations and "Save Preferences" button. | Low |
| **M-07: Voice Search Assistant** | \`src/components/VoiceSearchButton.jsx\` | Floating Mic, Navbar | Voice transcription and natural language route parser dialog. | Clean speech dialog with animated soundwave indicator, transcribed text preview, and "Search" button. | Low |
| **M-08: Interactive Demo Tour** | \`src/components/DemoTourModal.jsx\` | Navbar / Help link | 5-step interactive feature tour explaining split routing and Tatkal desk. | Carousel card with step progress dots (\`• • • • •\`), next/back buttons, and clear dismiss \`X\`. | Low |
| **M-09: Leaflet Route Visualizer** | \`src/components/RouteMap.jsx\` | LiveResultsPanel, NormalPlanner | Interactive map visualizing origin, transfer hub, and destination. | Full-bleed map container inside white modal with custom railway/flight line polyline styling. | Low |

---

## 4. APPLICATION STATES INVENTORY

| State Name | Component / File | Trigger Condition | Current UI Presentation | Proposed Redesign |
|---|---|---|---|---|
| **ST-01: Skeleton & Loading** | \`src/components/ui/Skeleton.jsx\`, \`Spinner.jsx\` | Live search active, route fetching | Generic gray pulsing rectangles. | Realistic transit card skeletons with timetable lines and button placeholders. |
| **ST-02: Search Empty State** | \`src/components/ProviderEmptyState.jsx\` | Search returns 0 direct routes | Text banner "No direct routes found". | Friendly train icon, "No direct trains found on this date", followed by nearby alternative junction recommendations. |
| **ST-03: Saved Trips Empty** | \`src/pages/SavedPlans.jsx\` | LocalStorage has 0 saved journeys | Text message with link to planner. | Clean illustration/icon with "No journeys saved yet" and green "Search Journeys" button. |
| **ST-04: Error Boundary State** | \`src/components/PageErrorBoundary.jsx\` | Uncaught JavaScript runtime exception | Red error container with reload button. | Clean white recovery card with "Something went wrong", error ID, and "Reload Application" button. |
| **ST-05: Offline Mode State** | \`src/components/OfflineModeBanner.jsx\`, \`OfflineOnlyMode.jsx\` | Browser \`navigator.onLine === false\` | Amber bar at top of page. | Sticky offline alert pill with "Offline Mode Active • Saved Emergency Data Ready". |
| **ST-06: Permission Gate** | \`src/components/LocationPermissionGate.jsx\` | User requests nearby station finding | Prompt dialog for GPS location. | Transparent permission prompt explaining zero PII tracking and local GPS radius lookup. |

---

## 5. PRIORITIZED REDESIGN IMPLEMENTATION ORDER

Following your strict incremental workflow, screens will be redesigned **one at a time** in this exact order:

1. **Step 1: Global Design System & Presentation Foundation**
   - Update `tailwind.config.js` and `src/index.css` design tokens (colors, radii, typography, borders, shadows, focus rings).
   - Redesign `Navbar.jsx` (sticky white header, active tab underline, language selector, account menu).
   - Redesign `Footer.jsx` (consistent typography and responsive layout).
   - *Verification: Build, test, contrast audit.*
2. **Step 2: Home / Starting Search Screen (`/`)**
   - Redesign hero search card in `Home.jsx` (From, To, Swap button, Date, Quick offset pills, Search button).
   - Redesign Mode selector tabs and Corridor quick buttons.
   - Clean 3-step "How Route Recovery Works" section.
   - *Verification: Build, test, mobile viewport checks.*
3. **Step 3: Journey Planner Form (`/planner` & NormalPlanner)**
   - Add 4-step progress header indicator.
   - Redesign input fields, Class/Quota dropdowns, and Passenger counters in `NormalPlanner.jsx`.
   - Harmonize warning banners (Tonight, Demo, Offline).
   - *Verification: Build, test, mobile viewport checks.*
4. **Step 4: Search Results & Multimodal Cards (`LiveResultsPanel.jsx`)**
   - Redesign direct result cards (`ResultCard`) with tabular schedules and green booking buttons.
   - Redesign split-route cards (`MultimodalTimelineCard.jsx`) with clean junction layover timelines.
   - Polish filter chips and sorting controls.
   - *Verification: Build, test, mobile viewport checks.*
5. **Step 5: Tatkal Desk & Live Tracking (`EmergencyTatkalPlanner.jsx` & Status)**
   - Redesign AC/Non-AC Tatkal countdown clocks with digital monospaced timers.
   - Redesign live train running tracker and station dashboard tables.
   - *Verification: Build, test, mobile viewport checks.*
6. **Step 6: Passes & Safety Hub (`SafetyMode.jsx` & `EmergencyToolkit.jsx`)**
   - Transform dark-mode emergency panels into high-contrast white cards.
   - Enforce 56px touch targets on 1-tap emergency dialers (112, 139, 108, 100).
   - Polish digital boarding pass preview.
   - *Verification: Build, test, mobile viewport checks.*
7. **Step 7: Saved Trips, Analyzer & Modals (`SavedPlans.jsx`, `AnalyzeJourney.jsx`, Modals)**
   - Redesign "My Trips" card list and empty states in `SavedPlans.jsx`.
   - Polish `PnrPredictorModal`, `ContactModal`, `FeedbackModal`, `OnboardingModal`.
   - *Verification: Final unified build, test, audit, and verification report.*

---

## 6. COMPLETION STATUS & NEXT ACTION

Step 0 discovery, screen inventory, and design system authoring are complete.
**All files remain untouched.**

**Awaiting your explicit `Proceed` command to begin Step 1 (Global Design System).**
