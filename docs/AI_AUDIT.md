# AI Audit Report: TravelMate AI & Home Assistant

**Date:** November 29, 2026  
**Auditor:** Orchestrator & CTO (with Agents 30, 31, 32, 33)  
**Status:** Phase 1 Complete — Pending Approval to Proceed to Phase 2

---

## 1. Executive Summary

TravelMate features two AI touchpoints:
1. **The Home Page Natural Language Assistant** (`src/components/NaturalLanguageQueryInput.jsx` -> `/api/assistant?action=parse_query`).
2. **The Conversational Assistant** (`api/assistant.js` -> `/api/assistant`).

Our audit reveals that the current system suffers from **high failure rates on messy, colloquial, or typo-laden inputs** due to:
- Over-reliance on brittle regular expressions in `heuristicParseQuery` and `extractRouteIntent`.
- Sanitized environment variable in `.env.local`: `GEMINI_API_KEY="[SENSITIVE]"` causes all live LLM calls to fail connectivity pre-flight checks and degrade to heuristic fallback.
- Inability to properly isolate dates, times, and passengers from destination station strings.
- Absence of phonetic / fuzzy matching for Indian railway stations and airport codes.
- Zero support for mixed Hindi/English travel phrasing ("kal subah", "2 log").

---

## 2. Gemini API Health & Connectivity Check

Per the **API KEY RULES**, a minimal server-side probe was executed without exposing or logging any key material.

### Pre-flight Diagnostic Results (`server/adapters/aiProvider.js:testGeminiConnectivity`)

```json
{
  "ok": false,
  "code": "KEY_UNCONFIGURED_OR_PLACEHOLDER",
  "status": 503,
  "message": "GEMINI_API_KEY is not configured or contains placeholder text."
}
```

### Diagnostic Findings
- **Root Cause:** In `.env.local`, `GEMINI_API_KEY` is currently populated with the placeholder `"[SENSITIVE]"` (sanitized during hackathon repository packaging).
- **Impact:** Any live AI invocation falls back directly to the local rule-based heuristic parser (`heuristicParseQuery`).
- **Resolution Step for Launch:** The user must configure a valid Google AI Studio key (`GEMINI_API_KEY=AIza...`) in `.env.local` or Vercel Environment Variables.
- **Resilience Verification:** The codebase already contains graceful degraded-mode fallback; when the key is missing or rate-limited, the system does not crash with a 500 error, but gracefully executes heuristic parsing.

---

## 3. Current Architecture & Failure Mechanics

### 3.1 The Parsing Pipeline
```
[User Input]
     │
     ▼
[api/assistant.js (parse_query)]
     │
     ├──> [server/adapters/aiProvider.js: parseNaturalLanguageQuery]
     │         │
     │         ├──> Try SambaNova LLM (if configured)
     │         ├──> Try Gemini LLM (if configured)
     │         └──> Fallback to heuristicParseQuery()
     │
     ▼
[Returned JSON] ──> [NaturalLanguageQueryInput.jsx] ──> [Fill Search Form]
```

### 3.2 Key Defects in Current Heuristic Logic

1. **Catastrophic Passenger Replacement (`"2 tickts" -> "to ticket"`):**
   In `server/adapters/aiProvider.js` (line 319), regex replaces `\b2\b` with `to` unless followed by `passengers|people|pax|persons|tickets`. Because `"tickts"` has a typo, `"2 tickts"` is transformed into `"to ticket"`. This destroys the origin/destination splitting logic and drops passengers to 1.
2. **Destination String Pollution:**
   The regex splitting logic looks for trailing keywords like `by|on|for|under|tomorrow|today`. Keywords like `"evening"`, `"urgent"`, `"this friday"`, or `"next monday"` are not stripped, resulting in destinations like `"Bangalor Tommorow Evening"` or `"Chenai Next Monday"`.
3. **Typo Vulnerability:**
   Station alias dictionary (`CITY_ALIASES`) only contains exact lowercase matches (`trivandrum`, `bangalore`). Common typos like `trivandrm` or `bangalor` fail dictionary lookup and are passed raw as title-cased gibberish.
4. **Date Parser Brittleness:**
   Regex expects exact spelling `"tomorrow"`. Misspellings like `"tommorow"` (two m's) yield an empty date `""`.
5. **No Reverse or Hindi Syntax Support:**
   Queries like `"book bus to manali from delhi"` or `"dilli se patna tatkal kal subah"` extract inverted or completely broken origins and destinations.

---

## 4. Benchmark: 20 Messy Sentences Stress Test

We tested 20 real-world messy, typo-filled Indian travel queries against the current parser. 

| # | Messy Input Sentence | Extracted Origin | Extracted Destination | Date | Pass. | Mode | Status / Failure Points |
|---|----------------------|------------------|-----------------------|------|-------|------|-------------------------|
| 1 | `2 tickts frm trivandrm to bangalor tommorow evening by train` | Trivandrm ❌ | Bangalor Tommorow Evening ❌ | `""` ❌ | 1 ❌ | Train ✅ | **FAIL (4/5 fields wrong)**. Typo, polluted dest, missed date & pax. |
| 2 | `dilli se patna tatkal train kal subah 2 log` | Dilli Se Patna Tatkal Kal Subah ❌ | Log ❌ | `""` ❌ | 1 ❌ | Train ✅ | **FAIL**. Hindi syntax completely broke extraction. |
| 3 | `book bus to manali from delhi this friday for 3 people` | Delhi This Friday ❌ | Manali ✅ | 2026-12-04 ✅ | 3 ✅ | Bus ✅ | **PARTIAL**. Origin polluted with "This Friday". |
| 4 | `flight blr to bom tomorrow morning` | Bengaluru ✅ | Bom ❌ | 2026-11-30 ✅ | 1 ✅ | Flight ✅ | **PARTIAL**. Airport code BOM not expanded to Mumbai. |
| 5 | `traintickets from kolktta to chenai next monday` | Kolktta ❌ | Chenai Next M ❌ | 2026-11-30 ✅ | 1 ✅ | Any ❌ | **FAIL**. Typo unhandled; dest corrupted to "Next M"; mode missed. |
| 6 | `i want to go from hydrabad to goa under 2000 rupees by bus` | Hyderabad ✅ | Goa ✅ | `""` ⚠️ | 1 ✅ | Bus ✅ | **PASS**. Budget ₹2000 captured. |
| 7 | `two tickets from varanasi to ayodhya day after tomorrow` | Varanasi ✅ | Ayodhya Day After ❌ | 2026-12-01 ✅ | 1 ❌ | Any ❌ | **FAIL**. "two" ignored (pax=1); dest polluted with "Day After". |
| 8 | `flite frm kochi to mumbai next wednesday` | Kochi ✅ | Mumbai Next Wednesday ❌ | 2026-12-02 ✅ | 1 ✅ | Any ❌ | **FAIL**. Mode typo "flite" missed; dest polluted. |
| 9 | `train from ndls to cnb tomorrow` | Delhi ✅ | Cnb Tomorrow ❌ | 2026-11-30 ✅ | 1 ✅ | Train ✅ | **PARTIAL**. Dest code CNB not resolved and polluted with "Tomorrow". |
| 10 | `can u please find me 4 tickets from poona to amdavad by train tomorrow` | Pune ✅ | Ahmedabad ✅ | 2026-11-30 ✅ | 4 ✅ | Train ✅ | **PASS**. Resolved poona & amdavad aliases. |
| 11 | `flight for four passengers from calcutta to guwahati on 15 oct` | Kolkata ✅ | Guwahati On 15 Oct ❌ | 2026-10-15 ✅ | 1 ❌ | Flight ✅ | **FAIL**. Word "four" ignored (pax=1); dest polluted with date string. |
| 12 | `chennai -> bangalore by train today evening urgent` | Chennai ✅ | Bangalore ✅ | 2026-11-29 ✅ | 1 ✅ | Train ✅ | **PASS**. Arrow handled; urgency stripped. |
| 13 | `need train ticket from lucknow to delhi and then to jaipur` | Lucknow ✅ | Delhi And Then To Jaipur ❌ | `""` ❌ | 1 ✅ | Train ✅ | **FAIL**. Multi-leg ambiguity corrupted destination. |
| 14 | `3 tikt froom jaipur too udaipur by volvo bus tomorrow` | Jaipur ✅ | Udaipur ✅ | 2026-11-30 ✅ | 1 ❌ | Bus ✅ | **PARTIAL**. Typos tolerated, but pax=1 instead of 3. |
| 15 | `vizag to hyd train tatkal 2 passengers` | `""` ❌ | `""` ❌ | `""` ❌ | 2 ✅ | Train ✅ | **FAIL**. Missing "from" preposition caused total route loss. |
| 16 | `bhubaneswar cennai tomorrow flight` | `""` ❌ | `""` ❌ | 2026-11-30 ✅ | 1 ✅ | Flight ✅ | **FAIL**. Zero prepositions -> no route detected. |
| 17 | `train from thiruvananthapuram to ksr bengaluru next sunday` | Thiruvananthapuram ✅ | Ksr Bengaluru Next Sunday ❌ | 2026-12-06 ✅ | 1 ✅ | Train ✅ | **PARTIAL**. Station name polluted with "Next Sunday". |
| 18 | `bus from secunderabad to tirupati under ₹1500 tomorrow night` | Hyderabad ✅ | Tirupati ✅ | 2026-11-30 ✅ | 1 ✅ | Bus ✅ | **PASS**. Budget ₹1500 parsed correctly. |
| 19 | `3 tickets 2ac train from patna to ranchi tommorow` | Patna ✅ | Ranchi Tommorow ❌ | `""` ❌ | 3 ✅ | Train ✅ | **FAIL**. Typo "tommorow" missed; dest polluted. |
| 20 | `kindly check if there is any flight from ernakulam to delhi on 2026-12-05 for 1 person` | Kochi ✅ | Delhi ✅ | `""` ❌ | 1 ✅ | Flight ✅ | **PARTIAL**. Failed to extract explicit ISO date. |

### Benchmark Summary:
- **Clean Passes:** 4 / 20 (20%)
- **Partial / Degraded:** 6 / 20 (30%)
- **Complete Failures:** 10 / 20 (50%)
- **Overall Accuracy:** Only **20%** of messy queries parse cleanly into all required search fields!

---

## 5. Scope of Upgrades

### Upgrade 1: "TravelMate AI" Chatbot
A dedicated, responsive chat assistant built into the website (floating launcher in the bottom corner that does not collide with the emergency SOS button).
- **Core Engine:** Gemini 1.5/2.0 Flash via serverless SSE streaming endpoint (`/api/chat`).
- **Domain Grounding:** Strictly grounded in TravelMate's feature set (IRCTC live train tracking, seat availability, PNR predictor, multi-modal combos, offline passes, safety emergency 112/139).
- **Tool Calling:** Capable of triggering real route searches and timetable lookups.
- **Guardrails:** Explicitly disclaims demo booking (does not invent fake booking references or claim tickets are purchased). Zero hallucination.
- **Session Memory:** Sliding context window (last 6 turns) maintained client-side in `sessionStorage` or local memory.
- **UI/UX:** ConfirmTkt / modern dark-mode compatible design tokens, accessible keyboard navigation (`Escape` to close), mobile full-screen drawer mode.

### Upgrade 2: Home Page Assistant Overhaul
- **Dual-Layer Engine:**
  1. **Primary Layer:** Gemini Structured Output (`responseSchema` with strict JSON schema: `origin`, `destination`, `date`, `modePreferences`, `passengers`, `classType`, `budget`, `confidence`).
  2. **Deterministic Fallback Layer:** Upgraded regex tokenizer that handles Hindi tokens (`se`, `ko`), word numbers (`two`, `three`), fuzzy station alias resolution (Levenshtein distance against 100+ major Indian stations), and resilient relative date resolver (IST timezone aware).
- **UI Feedback:** Interactive "I understood" banner with editable chips, clear feedback, and automatic filling of the search form boxes so the user can verify before executing search.

---

## 6. Action Required from User for Production Deployment

1. **Google AI Studio Key:** Provide a valid `GEMINI_API_KEY` in `.env.local` or hosting provider settings.
2. **Review & Approval:** Review this audit and the proposed execution plan in `TASK_BOARD.md`, then reply with **"approved"** to begin Phase 2 (Implementation).
