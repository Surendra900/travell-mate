# TRAVELMATE AI: UX DECISIONS & CONTROL AUDIT

**Author:** Senior Frontend / UI Engineer & UX Designer  
**Target:** Safe, Incremental UI/UX Redesign  
**Branch:** \`safe-ui-redesign\`  
**Status:** Step 0 Proposal (Pending User Decision & Approval)

---

## 1. CONTROL AUDIT (PLACEHOLDER, BROKEN, DUPLICATE & CANDIDATE REMOVALS)

In accordance with the Feature Preservation rule, **no controls have been removed, hidden, or altered**. The following items have been cataloged with their current functional status, purpose, and proposed visual disposition for your review:

| Control ID | Location | Element / Label | Classification | Current Behavior / Purpose | Recommended Action & Decision Needed |
|---|---|---|---|---|---|
| **CTRL-001** | `src/pages/Home.jsx` & `src/planner/NormalPlanner.jsx` | "Check PNR Confirmation" / "Check PNR Status" button | `DUPLICATE` | Opens `PnrPredictorModal` allowing travelers to enter a 10-digit PNR and view confirmation scoring. | **Recommend Retain:** Retain on both screens because users frequently land on Home or Planner with the primary goal of PNR inquiry. Restyle into a clean secondary button matching ConfirmTkt style. |
| **CTRL-002** | `src/components/Navbar.jsx` | "Demo Tour" (Sparkles icon) button | `NEEDS DECISION` | Opens `DemoTourModal` which walks users through a 5-step interactive tour of TravelMate features. | **Decision Needed:** Should this remain visible in the top navbar header on desktop, or should it be accessible via the Help/Account menu or Footer to keep the header minimal like redBus? |
| **CTRL-003** | `src/components/VoiceSearchButton.jsx` | Floating Mic Button (Bottom Right) | `NEEDS DECISION` | Persistent floating action button triggering voice search modal with speech synthesis. | **Recommend Retain:** Keep docked at bottom-right with standard 48px target, clean white circle with green microphone icon, respecting `z-index` so it never overlaps form inputs. |
| **CTRL-004** | `src/components/EmergencyToolkit.jsx` | Dark-Themed Emergency Panels (`bg-slate-950`, `bg-red-950`) | `DESIGN CONFLICT` | Displays incident protocols and emergency alert broadcasts in dark-mode style, which violates the light-mode design system. | **Decision Needed:** Confirm redesign of these dark panels into crisp white cards (`#FFFFFF`) with bold red/green 1px accent borders and dark text (`#1F2937`) for high legibility. |
| **CTRL-005** | `src/components/GlossaryTooltip.jsx` | Transit Term Tooltip Popovers | `UX FRICTION` | Hover/tap tooltips explaining IRCTC abbreviations (GNWL, RLWL, PQWL, MCT). Popovers currently use `rounded-2xl` and can trigger horizontal scroll on 320px screens. | **Recommend Retain & Polish:** Restyle popover to `rounded-lg` with viewport boundary clamping so it never causes horizontal scroll. |
| **CTRL-006** | `src/planner/LowNetworkPlanner.jsx` | Low-Network / 2G Offline Planner View | `NEEDS DECISION` | Triggered when `forcedOffline || forcedLowSignal` is detected; renders a stripped-down form. | **Recommend Align:** Keep 100% of offline logic, but replace unstyled legacy elements with modern `rounded-lg` inputs and `#168A47` primary buttons so offline users enjoy the same polished UX. |
| **CTRL-007** | `src/components/PwaInstallBanner.jsx` | Floating PWA Install Banner | `NEEDS DECISION` | Fixed banner docked at bottom offering offline PWA installation; sets 14-day snooze cookie when dismissed. | **Recommend Retain:** Restyle into clean, non-intrusive white card with green accent button matching redBus app install banners. |
| **CTRL-008** | `src/pages/Home.jsx` | "Need to travel tonight? (12h)" Checkbox | `FUNCTIONAL` | Toggles 12-hour urgent departure filter; passes `urgency: 'Tonight'` to Planner. | **Recommend Polish:** Modernize from basic checkbox into an accessible toggle pill badge ("⚡ Tonight's Urgent Departures") for higher clickability. |

---

## 2. KEY ARCHITECTURAL & DESIGN DECISIONS NEEDED FROM YOU

Before proceeding to Step 1 (Global Design System) and Step 2 (Screen-by-Screen Implementation), please confirm:

1. **Header Minimalism:**  
   Do you approve keeping the primary navbar focused on the 4 core navigation tabs (**Route Finder**, **Tatkal Desk**, **Passes & Safety**, **Saved Trips**), the Language selector, and Account menu—moving the "Demo Tour" trigger into a subtle text link or icon in the secondary utility tier?

2. **Emergency Hub Surface Transformation:**  
   Do you approve transforming the dark-mode panels (`bg-slate-950`, `bg-red-950`) in the Passes & Safety Hub / Emergency Toolkit into clean `#FFFFFF` cards with high-contrast `#DC2626` / `#168A47` status borders and `#1F2937` typography to conform with the Light Theme Design System?

3. **Step Indicator Integration:**  
   Do you approve adding a subtle 4-step progress header on the Planner page:  
   `1. Search Route → 2. Select Option → 3. Passenger Details → 4. Verified Pass`  
   to guide first-time travelers through multi-leg transit combinations?

4. **Approval to Proceed:**  
   Once you review this inventory and the accompanying [SCREEN_INVENTORY.md](./SCREEN_INVENTORY.md) and [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md), give your explicit **`Proceed`** command to begin Step 1.
