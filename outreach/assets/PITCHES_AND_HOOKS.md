# TravelMate AI — Pitches & Tailored Outreach Hooks (`/outreach/assets/PITCHES_AND_HOOKS.md`)

**Date:** 3 December 2026 | **Tone Check:** Plain English, factually verified against codebase, zero hype adjectives.

---

## 1. Core Positioning Statements

### One-Sentence Description
TravelMate AI is a multi-modal transit route-recovery web application for India that combines trains, flights, and buses across verified interchange hubs—enforcing strict Minimum Connection Times and local offline passes—when direct train tickets are waitlisted or unavailable.

### 30-Second Pitch
When direct Indian Railways trains are waitlisted during peak demand, travellers usually abandon trips or overpay for last-minute flights because rail, flight, and bus platforms work in isolated silos. TravelMate AI synthesizes multi-modal two-leg routes (`Train + Flight`, `Flight + Train`, `Train + Bus`, `Bus + Train`, and split rail) across corridor-validated hubs, enforces realistic terminal transfer buffers (`60m` to `180m` depending on mode pair), exposes transparent per-class pricing, and saves a zero-network offline boarding pass directly in the user's browser.

### 2-Minute Pitch (Full Overview)
Every year, tens of millions of Indian Railways waitlisted tickets get auto-cancelled before charting because capacity on long trunk corridors is saturated. Online travel platforms search rail, air, and road independently—if direct trains show WL 80, passengers are left with a dead end instead of seeing a morning train or bus to an intermediate junction paired with a domestic flight or onward train.

We built TravelMate AI, an engineering prototype built on a React + Vercel serverless stack backed by a pre-indexed CSR RAPTOR timetable graph (`5,208` rail routes, `417,080` stops), `18` ingested `India_GTFS` regional bus and metro/suburban feeds locally, and multi-provider API failover (`RailCore`, `RapidAPI IRCTC PNR`, `RailRadar`, `Skyscanner`, `Travelpayouts`, `AeroDataBox`, and `Open-Meteo`).

Three technical guardrails differentiate our prototype:
1. **Geometric & Chronological Feasibility:** Every hub transfer passes spherical great-circle corridor checks (detour ratio and cross-track bounds) plus mode-pair Minimum Connection Times (`180` min rail-to-flight, `90` min rail-to-bus or flight-to-ground, `60` min rail-to-rail) so users are never shown impossible transfers.
2. **Honest Provenance & Unbundled Ticketing Clarity:** Every leg labels whether schedule and fare data comes from a live feed, cached affiliate quote, static timetable, or distance-slab estimate—never fabricating availability or ticket confirmation, and clearly disclosing independent PNRs with direct deep links to official booking portals.
3. **Low-Bandwidth & DPDP Act 2023 Resilience:** Passenger profiles and offline passes stay in browser storage with zero backend PII database, paired with a 14-language query assistant and verified emergency helpline tools.

Right now the prototype is live at `https://travelmate-app-blue.vercel.app` and passes `2,970` automated campaign scenarios and `550` automated code tests. We are now seeking commercial transit API partnerships (to remove free-tier quota bottlenecks and add live intercity bus pricing), college/national startup incubation support, and early engineering feedback before a public pilot launch.

---

## 2. Three Tailored One-Line Hooks

### A. For Travel & Transport Companies (Partnerships / Pilots / Hiring)
> We built a working multi-modal route-recovery engine for waitlisted Indian rail corridors (`Train/Flight/Bus` combinations with enforced airport/station transfer buffers) and would like to explore plugging your live inventory or routing team into a small pilot.

### B. For Data, Cloud & Transit API Providers (API Credits / Partner Access)
> Our open multi-modal India transit prototype currently throttles on free developer tiers across rail and flight endpoints; we are applying for startup/developer sandbox credits so we can benchmark live availability across Indian transfer hubs cleanly without fallback degradation.

### C. For Investors, Incubators & Grant Programs (Funding / Incubation)
> Tens of millions of Indian Railways waitlisted bookings fail to confirm each year while travel portals treat rail, air, and bus separately; we have built a verified working multi-modal recovery prototype with deterministic buffer math and zero-PII offline resilience, and are seeking pre-seed mentorship and DPIIT/student grant support.
