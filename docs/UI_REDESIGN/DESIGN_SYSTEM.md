# TRAVELMATE AI: GLOBAL DESIGN SYSTEM SPECIFICATION

**Author:** Senior Frontend / UI Engineer & UX Designer  
**Target:** Safe, Incremental UI/UX Redesign (ConfirmTkt / redBus / IRCTC Clarity)  
**Branch:** \`safe-ui-redesign\`  
**Status:** Step 0 Proposal (Pending User Approval)

---

## 1. DESIGN PHILOSOPHY & BENCHMARKING

TravelMate is redesigned with inspiration from India's premier transit applications: **ConfirmTkt**, **redBus**, and **IRCTC Rail Connect**. The interface emphasizes:
- **Immediate Clarity:** Clean white cards, prominent travel timings, unambiguous confirmation statuses, and transparent data provenance.
- **Calm, High-Trust Aesthetics:** Solid neutral surfaces, deliberate hierarchy, zero distracting bubble containers, zero emojis, and zero colored glow shadows.
- **Fast Transit Legibility:** Monospaced/tabular numerals for schedules, fares, train numbers, and PNRs.
- **Low-Bandwidth Mobile Excellence:** Optimized for 360px Android devices, thumb-reachable 44px tap targets, zero horizontal scrolling, and zero iOS Safari viewport zoom.

---

## 2. COLOR PALETTE & DESIGN TOKENS

| Token Name | Hex Code | Semantic Role & Usage |
|---|---|---|
| **Page Background** | \`#F4F5F7\` | Global application canvas background; soft neutral light gray. |
| **Card Surface** | \`#FFFFFF\` | Primary card container, modal, and drawer background. |
| **Surface Subtle** | \`#F9FAFB\` | Table headers, secondary input backgrounds, and disabled controls. |
| **Surface Hover** | \`#F3F4F6\` | Interactive row, dropdown option, and button hover state. |
| **Border Light** | \`#E5E7EB\` | Standard 1px card borders, section separators, and dividers. |
| **Border Strong** | \`#D1D5DB\` | Unfocused input borders, active tabs, and secondary buttons. |
| **Primary Green** | \`#168A47\` | Primary action buttons (Search, Book, Save), active tabs, success badges. |
| **Primary Green Hover** | \`#12733B\` | Hover and active state for primary action buttons. |
| **Primary Soft** | \`#EDF7F0\` | Accent chip background, confirmed status background, active menu pills. |
| **Primary Text (Ink)** | \`#1F2937\` | Headings, primary labels, departure/arrival times, station codes. |
| **Secondary Text** | \`#6B7280\` | Timetable metadata, layover durations, helper labels, disclaimers. |
| **Status Amber (Tatkal/Warning)** | \`#A15C07\` (Text) / \`#FEF7E6\` (BG) / \`#F6DFB1\` (Border) | Tatkal Desk highlight, urgent departure notice, tight layover buffer (<30m). |
| **Status Red (Disruption/Critical)** | \`#DC2626\` (Text) / \`#FEF2F2\` (BG) / \`#FECACA\` (Border) | Waitlisted alerts, cancelled trains, SOS emergency dialers, form errors. |
| **Status Blue (Flight/Info)** | \`#1D4ED8\` (Text) / \`#EFF6FF\` (BG) / \`#BFDBFE\` (Border) | Flight leg indicators, airport transfer guidance, informational tooltips. |

---

## 3. TYPOGRAPHY & NUMERIC ALIGNMENT

- **Font Family:** \`'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Nirmala UI", sans-serif\`
- **Regional Indic Fallbacks:** Explicit language-specific fonts configured for all 14 official Indic scripts (Hindi, Telugu, Tamil, Bengali, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu).
- **Scale:**
  - Page Title: \`text-2xl sm:text-3xl font-bold tracking-tight text-[#1F2937]\`
  - Section Header: \`text-base sm:text-lg font-bold text-[#1F2937]\`
  - Card Title / Service Name: \`text-[15px] font-bold text-[#1F2937]\`
  - Body Text / Route Explainer: \`text-sm text-[#4B5563] leading-relaxed\`
  - Microcopy / Metadata / Badges: \`text-xs text-[#6B7280]\`
- **Numeric Alignment Rule:** All departure times (\`16:55\`), arrival times (\`21:35\`), durations (\`4h 40m\`), train numbers (\`12302\`), PNRs (\`2458963214\`), and fares (\`₹1,450\`) MUST use \`tabular-nums\` (or \`font-mono\`) for instantaneous scanning and vertical column alignment.

---

## 4. LAYOUT, SPACING & CONTAINER GEOMETRY

- **Global Container:** Centered, responsive \`max-w-5xl mx-auto px-4 sm:px-6\`
- **Vertical Section Rhythm:** \`space-y-6 sm:space-y-8\`
- **Card Geometry:**
  - Background: \`#FFFFFF\`
  - Border: \`1px solid #E5E7EB\`
  - Border Radius: \`rounded-lg\` (8px) uniformly across cards, inputs, and buttons.
  - Padding: \`p-4 sm:p-5\`
  - Shadow: Subtle natural shadow \`shadow-xs\` (\`0 1px 2px 0 rgba(0, 0, 0, 0.05)\`).
- **Clear Navigation:** Back buttons standardized with accessible left arrow: \`← Back to Search\`.
- **Step Indicators:** Standardized multi-step flow indicator across journey booking:
  \`1. Search → 2. Select Option → 3. Passenger Details → 4. Verified Pass\`

---

## 5. INTERACTIVE CONTROLS & ACCESSIBILITY SPECIFICATIONS

- **Touch Targets:** Minimum \`44px x 44px\` touch target on all clickable mobile buttons, tabs, input controls, select dropdowns, and close targets.
- **Form Inputs:**
  - Sizing: Minimum height \`44px\`, font size \`16px\` on mobile viewports to completely eliminate iOS Safari automatic viewport zooming.
  - States: Neutral border \`#D1D5DB\`, focus border \`#168A47\`, focus ring \`ring-1 ring-[#168A47]\`.
- **Keyboard Focus:** High-contrast visible focus outline (\`focus-visible:ring-2 focus-visible:ring-[#168A47] focus-visible:outline-none\`).
- **Icons:** Monochrome Lucide SVG icons only. No colorful emojis (\`🚂\`, \`✈️\`, \`🚨\`) in interface markup.
- **Prohibited Patterns:**
  - ❌ No gradients (\`bg-gradient-to-r\`, \`bg-gradient-to-br\`)
  - ❌ No dark-mode panels (\`bg-slate-950\`, \`bg-slate-900\`)
  - ❌ No bubble containers (\`rounded-3xl\`, \`rounded-2xl\`)
  - ❌ No colored glow shadows (\`shadow-indigo-500/50\`, \`shadow-cyan-400\`)
  - ❌ No absolute positioned text overlays obstructing inputs or labels.
