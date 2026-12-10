# Observation Requests for You (Manual UI & External Checks)

> Per **Rule 4**, we **never** scrape, automate, or log into IRCTC, ConfirmTkt, redBus, or airline portals. Below are specific real-world verification checks you can glance at on your own phone/browser (or answer from your screenshots) to close remaining `[UNKNOWN]` gaps.

1. **`OR-01` — ConfirmTkt Direct Trains vs App Direct Trains (`[UNKNOWN]` Commercial & Extra Trains):**
   - **Corridors to check on ConfirmTkt / RailYatri:**
     - `Kayankulam (KYJ)` -> `Visakhapatnam (VSKP)` on `2027-01-08`
     - `Rajahmundry (RJY)` -> `Kayankulam (KYJ)` on `2027-01-08`
     - `Chennai (MAS / MS / PER)` -> `Jammu Tawi (JAT)` on `2026-12-31`
   - **What to tell me:** Which train numbers appear on ConfirmTkt's direct list that are missing from TravelMate's Direct list (and which train numbers in TravelMate's split cards show a non-commercial halt or non-running day on ConfirmTkt/NTES).

2. **`OR-02` — Technical / Non-Commercial Halt Example Check:**
   - **What to tell me:** From the split-route error reports you saw earlier (e.g. transfers suggested at stations where a train stops without passenger booking), which specific **Train Number + Station Code** refused booking on IRCTC? This lets us add an explicit regression unit test + halt override file immediately.

3. **`OR-03` — RailCore Commercial Schedule Endpoint Capabilities:**
   - **What to check in your RailCore dashboard (`ir.railcore.tech`):** Does the Starter (`₹699/mo`) response for `/trains/{number}/schedule` include an explicit commercial-halt / booking-allowed flag (`passengerHalt`, `isCommercialHalt`, or similar) for technical vs passenger halts? (Currently `[UNKNOWN]` because free key `/routes/trains` response didn't show operational halts).

4. **`OR-04` — TravelMate Browser Low-Network Banner Observation (`Screenshot 3`):**
   - Notice in your 3rd uploaded screenshot (`127.0.0.1:5173/planner?from=Kayankulam...`), `Network: automatic low-network` triggered ("Low Cellular Bandwidth (4G)"). Check in Chrome DevTools (`navigator.connection.effectiveType` / `downlink`) what values Chrome reports on your WiFi/PC when that banner triggers unexpectedly so we check if a UI threshold change should be part of a separate follow-up after routing fixes.
