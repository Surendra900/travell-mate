# TravelMate AI — One-Page Research Brief (For Teammates & Judges)

**Date:** 1 December 2026 | **Purpose:** Plain-English truth about IRCTC, ConfirmTkt, and what TravelMate can legally build.

---

## 1. How Ticket Booking & Waitlists Actually Work

Every reserved Indian train ticket runs on **CONCERT**, a nationwide reservation system built by **CRIS** (Indian Railways' IT arm). Think of each train not as one giant bucket of seats, but as **separate smaller buckets** (`GN` for the main trunk route, `RL` for big mid-route stations, `PQ` for shared intermediate legs, and `TQ` for last-minute Tatkal).  
- If your bucket runs out, you enter that bucket's **specific waitlist** (`GNWL`, `RLWL`, `PQWL`, `TQWL`).
- When someone cancels, the freed berth usually returns **only to the bucket that originally sold it**—which is why `GNWL 25` often confirms faster than `PQWL 4`, and why `TQWL` rarely clears (it has no `RAC` half-berth buffer).
- **Important 2024–2026 Rule Changes:** Bookings now open **60 days** ahead instead of 120 (since Nov 2024), online Tatkal requires **Aadhaar OTP** (since July 2025), first charting has shifted from 4 hours to **8 hours** before departure (`9 PM` previous night for morning trains, phased from June 2025), and trains are migrating onto a **Next-Gen Cloud PRS** built for **1.5 lakh+ tickets per minute** (up from ~32,000).

---

## 2. What Is 100% Certain vs. What Is Unknown

| Status | The Plain Truth |
| :--- | :--- |
| **CERTAIN** `[DOCUMENTED]` / `[REPORTED]` | • Berths are assigned **first-come, first-served** plus family grouping and senior/female lower-berth quotas (`6–7` in SL, `4–5` in 3A/3E, `3–4` in 2A per coach). **Viral "center-of-gravity" middle-coach math is officially debunked by PIB.**<br>• Fully waitlisted e-tickets **auto-cancel** after final charting with zero boarding rights; **Flexi Fare** (Rajdhani/Shatabdi/Duronto) rises +10% per 10% seats sold up to a **1.4x** cap (`1A`/`EC` exempt).<br>• **ConfirmTkt** was bought by **ixigo (Le Travenues)** in 2021 and merged in Jan 2024. Its 2024 IPO RHP confirms its prediction & alternate-route software are **unpatented trade secrets** (`ixigo` holds trademarks, not utility patents). |
| **UNKNOWN** *(Do Not Guess!)* | • **CRIS Secret Locking & Tie-Breakers:** How Next-Gen PRS handles millisecond Tatkal locks, exact auto-upgrade sorting, or leftover VIP/quota release priority across waitlists.<br>• **ConfirmTkt's Internal ML Model:** No official document or engineering talk confirms whether ConfirmTkt currently uses XGBoost, LightGBM, or neural nets, and **no independent third party has ever audited its claimed `>90%` accuracy** or calibration scores. |

---

## 3. What ConfirmTkt's Real Moat Is (And How TravelMate Wins Legally)

ConfirmTkt does **not** hold special railway insider access. Its strength comes from two legal ingredients: (1) years of **user PNR & availability snapshots** turning historical cancellation rates into probabilities, and (2) **route math**—especially **Same Train Alternate** (finding vacant seats on an overlapping trunk stretch of the *same* waitlisted train because segment availability equals the tightest bottleneck leg).

**How TravelMate Builds Legitimately (Zero Scraping, Zero PII):**
1. **Day-1 Cold-Start Honesty:** Instead of faking 84.3% point precision without data, combine documented quota priority (`GNWL > RLWL > PQWL > TQWL`), class pool size, updated **8-hour charting horizons**, and festival calendars into honest probability bands (*Likely*, *Uncertain — Plan Alternate*, *Low*), while **immediately solving the problem** with `MCT`-checked multimodal recovery (`Train + Bus + Flight`) and segment splits.
2. **Compliant Data Flywheel:** Use authorized partner APIs + open public schedules + an opt-in zero-PII button (*"Did your ticket confirm?"*) logging only hashed train/date, quota, class, waitlist number, and final `0/1` outcome—never PNR numbers, phone numbers, or Aadhaar.
3. **Graduated Calibrated ML:** At `10k+` outcomes, train a time-aware logistic/survival baseline with **Platt/Isotonic calibration** (measured via **Brier Score** and **ECE**, never leaky random splits); scale to Gradient-Boosted Trees at `100k+`.

---

## 4. Three Quick Answers for Judges

- *"Are you scraping IRCTC or guessing ConfirmTkt's secret algorithm?"* — **No.** Scraping violates IRCTC B2B/user ToS. TravelMate uses authorized partner APIs, open timetables, peer-reviewed queueing/calibration math, and transparent heuristic fallbacks clearly badged in the UI.
- *"Why can't you just predict `92%` like big apps on Day 1?"* — Because nobody without historical PNR outcome labels has calibrated point probabilities at launch. Showing calibrated ranges alongside guaranteed **multimodal recovery routes** is both more honest and more useful to a stranded passenger.
- *"What happens if IRCTC changes rules again?"* — Because TravelMate cleanly separates rule parameters (like the **2024 60-day ARP** and **2025 8-hour charting** shift) and protects transfers with empirical **Minimum Connection Times**, policy updates are configuration/re-calibration updates—not broken black boxes.
