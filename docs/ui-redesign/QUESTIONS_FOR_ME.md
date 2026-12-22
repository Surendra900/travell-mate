# Questions for Founder — Phase 2 Design Token Conflicts & Decisions

Please confirm these 4 items before Phase 3/4 implementation begins (no production code will be changed until you reply `"approved"`):

1. **Typography & Icon Set vs. Hard Rule ("Max two font families"):**
   The Google Stitch references use **3 text fonts** (`Wix Madefor Display`, `Instrument Sans`, and `Red Hat Mono` for countdowns/PNRs/timings) plus **Material Symbols Outlined** (`~300 KB` external icon font), while the codebase currently uses `lucide-react` SVG icons (already bundled, zero external icon-font latency).
   - **Recommended answer:** Keep strictly **2 font families** (`Wix Madefor Display` for headings + `Instrument Sans` with `tabular-nums` for body & numbers — or allow `Red Hat Mono` only if you want monospace timers like Stitch Tatkal), and keep **Lucide React SVG icons** (`lucide-react`) styled at Stitch's exact sizes/colors so Mobile Lighthouse stays `95+` with zero extra icon-font CLS. *(Or say "use Red Hat Mono + Material Symbols too" if you want 1:1 Stitch fonts.)*

2. **Top-Right Header Control (`Local Profile` vs. Clerk `Login / Sign Up`):**
   All 5 Stitch mockups show a light-mint pill `Local Profile` (`S` green badge + chevron) in the top-right header, whereas earlier you asked to remove the black `Local Profile` button and our app also has Clerk Auth (`Sign In` / `UserButton`).
   - **Recommended answer:** Use **Clerk Auth + Profile** in that exact Stitch light-mint pill style: when signed out, show a Stitch-styled `Sign In` pill button immediately on first load (fixing the current `src/main.jsx` blank corner before interaction); when signed in, show Clerk's avatar + name with a dropdown option for `Local Profile & Emergency Contacts`.

3. **Footer + Mobile Bottom Nav Across Screens:**
   Stitch `Home` shows a 3-column Footer and omits the Mobile Bottom Nav, while `Planner`, `Tatkal Desk`, `Saved Trips`, and `Passes & Safety` show the 4-tab Mobile Bottom Nav and omit the Footer. Also, the Hard Design Rule requires `Privacy Policy` and `Terms & Conditions` links to be accessible.
   - **Recommended answer:** Include the **Stitch 3-column Footer** on every page (with bottom clearance so Legal links remain reachable everywhere) AND include the **4-tab Mobile Bottom Nav** on mobile (`< 768px`) across all primary screens (`Home`, `Planner`, `Tatkal`, `Saved Trips`, `Passes & Safety`).

4. **Favicon Color Refresh (`public/favicon.svg`):**
   Currently `public/favicon.svg` is the old dark-navy/sky compass (`#0f172a` / `#0284c7`).
   - **Recommended answer:** Update `public/favicon.svg` (and keep `favicon.ico` / PNG icons) to match the Stitch `#00652C` green `TM` badge so the browser tab matches the redesigned app.
