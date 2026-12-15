# TravelMate AI — V1 Coverage Map (Denominator)

- **Generated:** 2026-12-13T18:15:12.339Z
- **Base URL:** `http://127.0.0.1:5173`
- **Available Browsers:** Chromium=true, WebKit=true, Firefox=true
- **Counts:** `13` routes | `425` unique interactive controls (`322` visible on initial route load) | `10` forms | `16` API endpoints | `10` states | `13` modes/pairs

## 1. Routes (`RT-01`..`RT-13`)
| ID | Path | Name | Auth Scope | Reachable in UI Nav |
| :--- | :--- | :--- | :--- | :--- |
| RT-01 | `/` | Home | public | Yes |
| RT-02 | `/planner` | Journey Planner | public | Yes |
| RT-03 | `/safety` | Passes & Safety Hub | public | Yes |
| RT-04 | `/safety/139-railways` | Emergency Detail (Dynamic) | public | Yes |
| RT-05 | `/saved` | Saved Trips | public (optional Clerk sync) | Yes |
| RT-06 | `/plans` | Saved Trips Alias | public | **No (Direct URL / Alias / Hidden)** |
| RT-07 | `/analyze` | Analyze Journey (IRCTC Advisor) | public | Yes |
| RT-08 | `/privacy` | Privacy Policy | public | Yes |
| RT-09 | `/terms` | Terms of Service | public | Yes |
| RT-10 | `/disclaimer` | Legal Disclaimer | public | Yes |
| RT-11 | `/cookies` | Cookie Policy | public | Yes |
| RT-12 | `/admin/providers` | Admin Providers Diagnostics | admin/dev | **No (Direct URL / Alias / Hidden)** |
| RT-13 | `/nonexistent-qa-404` | 404 Not Found | public | **No (Direct URL / Alias / Hidden)** |

## 2. API Endpoints (`API-01`..`API-16`)
| ID | Endpoint | Methods | Backing File | Notes |
| :--- | :--- | :--- | :--- | :--- |
| API-01 | `/api/health` | GET | `api/health.js (missing? verify)` | Actually api/_health.js via vite rewrite |
| API-02 | `/api/health?action=providers` | GET | `api/_health.js -> api/_providers.js` | Provider & GTFS health summary |
| API-03 | `/api/providers` | GET | `api/_providers.js` | Broken direct route under Vite dev (500) |
| API-04 | `/api/trains/search` | GET | `api/trains/search.js` | Direct train search (RailCore + GTFS + RAPTOR) |
| API-05 | `/api/trains/station-search` | GET | `api/trains/station-search.js` | Station autocomplete |
| API-06 | `/api/trains/live-station` | GET | `api/trains/live-station.js` | Live station board (no obvious UI trigger in Planner? check) |
| API-07 | `/api/trains/status` | GET | `api/trains/status.js` | Live train running status |
| API-08 | `/api/trains/pnr` | GET, POST | `api/trains/pnr.js` | Live PNR lookup |
| API-09 | `/api/trains/seat-availability` | GET | `api/trains/seat-availability.js` | Live Tatkal / class seat availability |
| API-10 | `/api/buses/search` | GET | `api/buses/search.js` | GTFS / fallback bus search |
| API-11 | `/api/flights/search` | GET | `api/flights/search.js` | Skyscanner/Travelpayouts/AeroDataBox flight search |
| API-12 | `/api/recovery` | GET | `api/recovery.js` | Multimodal + split recovery + Error Firewall |
| API-13 | `/api/assistant` | POST, GET | `api/assistant.js` | TravelMate AI chat + NLU + health/contact/feedback sub-actions |
| API-14 | `/api/translate` | POST | `api/translate.js` | 14-language UI translation layer |
| API-15 | `/api/voice/transcribe` | POST | `api/voice/transcribe.js` | Voice intent helper |
| API-16 | `/api/_contact` | POST | `api/_contact.js` | Contact form handler |

## 3. Forms (`FM-01`..`FM-10`)
| ID | Page | Form | Rules |
| :--- | :--- | :--- | :--- |
| FM-01 | `/` | Home Smart NL Assistant Search Box | Non-empty natural language or station parse; maxLength sanitized |
| FM-02 | `/` | Home Quick Route Search Form | min=today, max 6 pax, distinct origin/dest |
| FM-03 | `/planner` | NormalPlanner Route Form | Station autocomplete, min=today, 1..9 pax |
| FM-04 | `/planner` | EmergencyTatkalPlanner Master Form | Tatkal dual window IST, SS max 2 pax |
| FM-05 | `/planner` | PNR Predictor Modal Form | 10-digit PNR or WL/RAC/CNF/REGRET status |
| FM-06 | `/analyze` | AnalyzeJourney Advisor Form | min=today, IRCTC cutoff & TDR logic |
| FM-07 | `global` | TravelMate AI Chat Widget Input | Prompt-injection safe, maxLength, no secret leakage |
| FM-08 | `global` | Contact Support Modal Form | Valid email, msg <= 2000 chars, XSS escaped, honeypot drop |
| FM-09 | `global` | Feedback Modal Form | Rating required, XSS sanitized |
| FM-10 | `global` | Clerk Auth Sign-In / Sign-Up Form | Clerk DEV test mode +clerk_test / OTP 424242 |

## 4. States (`ST-01`..`ST-10`) & Modes (`MD-01`..`MD-13`)
- **States:** ST-01 `empty`, ST-02 `loading`, ST-03 `success`, ST-04 `error`, ST-05 `timeout`, ST-06 `offline`, ST-07 `slow_network`, ST-08 `logged_out`, ST-09 `logged_in`, ST-10 `expired_session`
- **Modes & Combos:** MD-01 Train Direct (train+only), MD-02 Bus Direct (bus+only), MD-03 Flight Direct (flight+only), MD-04 Train + Train (2-PNR split & transfer), MD-05 Train + Bus, MD-06 Bus + Train, MD-07 Bus + Bus, MD-08 Train + Flight, MD-09 Flight + Train, MD-10 Bus + Flight, MD-11 Flight + Bus, MD-12 Flight + Flight, MD-13 3+ Legs (e.g. CAPE -> SML ML-CSP)

## 5. Dead, Hidden, or Unwired Features Found in Codebase
- **/admin/providers (RT-12):** Route registered in App.jsx:177 (`AdminProviders`), NOT linked in Navbar/Footer; calls `/api/providers` which returns HTTP 500 under Vite dev.
- **/plans (RT-06):** Route alias to SavedPlans in App.jsx:171 with no visible navigation link.
- **/api/trains/live-station (API-06):** Called in UI component
- **/api/_providers.js / /api/providers (API-03):** Missing default export breaks direct /api/providers under vite.config.js localServerlessApiPlugin (500).

## 6. Discovered Interactive Elements (`EL-001`..`EL-425`)
| ID | Route | Tag / Role | Label / Text / testId | Visible |
| :--- | :--- | :--- | :--- | :--- |
| EL-001 | `/` | `a` | Skip to main content | Yes |
| EL-002 | `/` | `a` | TM TravelMate | Yes |
| EL-003 | `/` | `a` | Route Finder | Yes |
| EL-004 | `/` | `a` | Tatkal Desk | Yes |
| EL-005 | `/` | `a` | Passes & Safety | Yes |
| EL-006 | `/` | `a` | Saved Trips | Yes |
| EL-007 | `/` | `button` | More | Yes |
| EL-008 | `/` | `button` | Sign in | Yes |
| EL-009 | `/` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-010 | `/` | `button/tab` | All | Hidden |
| EL-011 | `/` | `button/tab` | Trains | Hidden |
| EL-012 | `/` | `button/tab` | Buses | Hidden |
| EL-013 | `/` | `button/tab` | Flights | Hidden |
| EL-014 | `/` | `input/combobox` | Station code or city (e.g. NDLS) | Hidden |
| EL-015 | `/` | `button` | Swap departure and destination stations | Hidden |
| EL-016 | `/` | `input/combobox` | Station code or city (e.g. PNBE) | Hidden |
| EL-017 | `/` | `input` | 2026-12-13 | Hidden |
| EL-018 | `/` | `button` | Today | Hidden |
| EL-019 | `/` | `button` | Tomorrow | Hidden |
| EL-020 | `/` | `button` | Travellers & Class1 Traveller | Hidden |
| EL-021 | `/` | `input` | on | Hidden |
| EL-022 | `/` | `button` | SEARCH ROUTES | Hidden |
| EL-023 | `/` | `button/tab` | All Combinations | Yes |
| EL-024 | `/` | `button/tab` | Trains Only | Yes |
| EL-025 | `/` | `input/combobox` | Station code or city (e.g. SBC, NDLS) | Yes |
| EL-026 | `/` | `input/combobox` | Station code or city (e.g. SC, PNBE) | Yes |
| EL-027 | `/` | `button` | Tmrw | Yes |
| EL-028 | `/` | `button` | home-search-btn | Yes |
| EL-029 | `/` | `button` | Check PNR Confirmation | Yes |
| EL-030 | `/` | `a` | Open Tatkal Live Countdown Desk | Yes |
| EL-031 | `/` | `input` | ai-query-input | Yes |
| EL-032 | `/` | `button` | Voice input query | Yes |
| EL-033 | `/` | `button` | ai-parse-btn | Yes |
| EL-034 | `/` | `button` | Delhi ⇄ Patna | Yes |
| EL-035 | `/` | `button` | Delhi ⇄ Mumbai | Yes |
| EL-036 | `/` | `button` | Hyderabad ⇄ Bengaluru | Yes |
| EL-037 | `/` | `button` | Kolkata ⇄ Chennai | Yes |
| EL-038 | `/` | `button` | Search | Hidden |
| EL-039 | `/` | `button` | Tatkal Desk | Hidden |
| EL-040 | `/` | `button` | Passes | Hidden |
| EL-041 | `/` | `button` | Safety | Hidden |
| EL-042 | `/` | `button` | voice-search-launcher | Yes |
| EL-043 | `/` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-044 | `/` | `a` | footer-privacy-link | Yes |
| EL-045 | `/` | `a` | footer-terms-link | Yes |
| EL-046 | `/` | `a` | footer-disclaimer-link | Yes |
| EL-047 | `/` | `a` | footer-cookies-link | Yes |
| EL-048 | `/` | `button` | footer-dpdp-modal-btn | Yes |
| EL-049 | `/` | `a` | Passes & Safety Hub | Yes |
| EL-050 | `/` | `button` | footer-feedback-btn | Yes |
| EL-051 | `/` | `button` | footer-contact-btn | Yes |
| EL-052 | `/planner` | `a` | Skip to main content | Yes |
| EL-053 | `/planner` | `a` | TM TravelMate | Yes |
| EL-054 | `/planner` | `a` | Route Finder | Yes |
| EL-055 | `/planner` | `a` | Tatkal Desk | Yes |
| EL-056 | `/planner` | `a` | Passes & Safety | Yes |
| EL-057 | `/planner` | `a` | Saved Trips | Yes |
| EL-058 | `/planner` | `button` | More | Yes |
| EL-059 | `/planner` | `button` | Sign in | Yes |
| EL-060 | `/planner` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-061 | `/planner` | `button` | planner-pnr-status-btn | Yes |
| EL-062 | `/planner` | `button` | planner-tab-normal | Yes |
| EL-063 | `/planner` | `button` | planner-tab-tatkal | Yes |
| EL-064 | `/planner` | `button/tab` | Train | Yes |
| EL-065 | `/planner` | `button/tab` | Flight | Yes |
| EL-066 | `/planner` | `button/tab` | Bus | Yes |
| EL-067 | `/planner` | `button/tab` | All Modes (Multi-Modal) | Yes |
| EL-068 | `/planner` | `input` | ai-query-input | Yes |
| EL-069 | `/planner` | `button` | Voice input query | Yes |
| EL-070 | `/planner` | `button` | ai-parse-btn | Yes |
| EL-071 | `/planner` | `input/combobox` | planner-from-input | Yes |
| EL-072 | `/planner` | `button` | Swap route | Yes |
| EL-073 | `/planner` | `input/combobox` | planner-to-input | Yes |
| EL-074 | `/planner` | `input` | planner-date-input | Yes |
| EL-075 | `/planner` | `select` | 1 traveller 2 travellers 3 travellers 4 travellers 5 travellers 6 trav | Yes |
| EL-076 | `/planner` | `select` | Sleeper (SL) AC 3 Tier (3A) AC 3 Economy (3E) AC 2 Tier (2A) First Cla | Yes |
| EL-077 | `/planner` | `select` | planner-quota-select | Yes |
| EL-078 | `/planner` | `input` | planner-urgent-tonight-checkbox | Yes |
| EL-079 | `/planner` | `input` | planner-urgent-emergency-checkbox | Yes |
| EL-080 | `/planner` | `button` | planner-search-btn | Yes |
| EL-081 | `/planner` | `button` | analyze-suggest-backup-btn | Yes |
| EL-082 | `/planner` | `button` | simulate-delay-0m | Yes |
| EL-083 | `/planner` | `button` | simulate-delay-25m | Yes |
| EL-084 | `/planner` | `button` | simulate-delay-55m | Yes |
| EL-085 | `/planner` | `button/tab` | Route Map | Yes |
| EL-086 | `/planner` | `button/tab` | Bypass Contrast | Yes |
| EL-087 | `/planner` | `button/tab` | Delay Simulator | Yes |
| EL-088 | `/planner` | `button/tab` | Live Train Tracker | Yes |
| EL-089 | `/planner` | `button/tab` | Disruption Monitor | Yes |
| EL-090 | `/planner` | `button` | map-zoom-fit | Yes |
| EL-091 | `/planner` | `div` | leaflet-map-canvas | Yes |
| EL-092 | `/planner` | `a/button` | Zoom in | Yes |
| EL-093 | `/planner` | `a/button` | Zoom out | Yes |
| EL-094 | `/planner` | `a` | Leaflet | Yes |
| EL-095 | `/planner` | `a` | OpenStreetMap | Yes |
| EL-096 | `/planner` | `button` | Train Tracker | Hidden |
| EL-097 | `/planner` | `button` | Station Board | Hidden |
| EL-098 | `/planner` | `button` | 12952 (Mumbai) | Hidden |
| EL-099 | `/planner` | `button` | 22436 (Vande) | Hidden |
| EL-100 | `/planner` | `button` | 12004 (Lucknow) | Hidden |
| EL-101 | `/planner` | `button` | 12302 (Kolkata) | Hidden |
| EL-102 | `/planner` | `input` | 5-digit train number | Hidden |
| EL-103 | `/planner` | `select` | Journey started today (Day 0)Journey started yesterday (Day 1)Journey  | Hidden |
| EL-104 | `/planner` | `button` | Track Train | Hidden |
| EL-105 | `/planner` | `button` | Refresh Live Junction Weather | Hidden |
| EL-106 | `/planner` | `button` | sim-fog-btn | Hidden |
| EL-107 | `/planner` | `button` | sim-monsoon-btn | Hidden |
| EL-108 | `/planner` | `button` | sim-cyclone-btn | Hidden |
| EL-109 | `/planner` | `button` | sim-live-btn | Hidden |
| EL-110 | `/planner` | `button` | Search | Hidden |
| EL-111 | `/planner` | `button` | Tatkal Desk | Hidden |
| EL-112 | `/planner` | `button` | Passes | Hidden |
| EL-113 | `/planner` | `button` | Safety | Hidden |
| EL-114 | `/planner` | `button` | voice-search-launcher | Yes |
| EL-115 | `/planner` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-116 | `/planner` | `a` | footer-privacy-link | Yes |
| EL-117 | `/planner` | `a` | footer-terms-link | Yes |
| EL-118 | `/planner` | `a` | footer-disclaimer-link | Yes |
| EL-119 | `/planner` | `a` | footer-cookies-link | Yes |
| EL-120 | `/planner` | `button` | footer-dpdp-modal-btn | Yes |
| EL-121 | `/planner` | `a` | Passes & Safety Hub | Yes |
| EL-122 | `/planner` | `button` | footer-feedback-btn | Yes |
| EL-123 | `/planner` | `button` | footer-contact-btn | Yes |
| EL-124 | `/safety` | `a` | Skip to main content | Yes |
| EL-125 | `/safety` | `a` | TM TravelMate | Yes |
| EL-126 | `/safety` | `a` | Route Finder | Yes |
| EL-127 | `/safety` | `a` | Tatkal Desk | Yes |
| EL-128 | `/safety` | `a` | Passes & Safety | Yes |
| EL-129 | `/safety` | `a` | Saved Trips | Yes |
| EL-130 | `/safety` | `button` | More | Yes |
| EL-131 | `/safety` | `button` | navbar-signin-btn | Yes |
| EL-132 | `/safety` | `button` | Open local travel profile | Yes |
| EL-133 | `/safety` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-134 | `/safety` | `button` | Offline Boarding Passes | Yes |
| EL-135 | `/safety` | `button` | Transit Helplines (112 / 139) | Yes |
| EL-136 | `/safety` | `button/tab` | tab-offline-passes | Yes |
| EL-137 | `/safety` | `button/tab` | tab-safety-helplines | Yes |
| EL-138 | `/safety` | `button/tab` | tab-station-guides | Yes |
| EL-139 | `/safety` | `button` | sync-offline-pack-btn | Yes |
| EL-140 | `/safety` | `button` | view-offline-pass-btn | Yes |
| EL-141 | `/safety` | `button` | print-pass-btn | Yes |
| EL-142 | `/safety` | `button` | copy-pass-summary-btn | Yes |
| EL-143 | `/safety` | `button` | helpline-112 | Hidden |
| EL-144 | `/safety` | `button` | hotline-call-police-112 | Hidden |
| EL-145 | `/safety` | `button` | helpline-139 | Hidden |
| EL-146 | `/safety` | `button` | hotline-call-ambulance-108 | Hidden |
| EL-147 | `/safety` | `button` | hotline-call-women-1090 | Hidden |
| EL-148 | `/safety` | `button` | Refresh GPS Location | Hidden |
| EL-149 | `/safety` | `button` | share-gps-pin-btn | Hidden |
| EL-150 | `/safety` | `select` | General emergencyLost passportMedical emergencyRobbery or theftUnsafe  | Hidden |
| EL-151 | `/safety` | `button` | Copy alert | Hidden |
| EL-152 | `/safety` | `button` | WhatsApp | Hidden |
| EL-153 | `/safety` | `button` | WhatsApp saved | Hidden |
| EL-154 | `/safety` | `button` | SMS saved | Hidden |
| EL-155 | `/safety` | `button` | Prepare offline | Hidden |
| EL-156 | `/safety` | `input` | Contact name | Hidden |
| EL-157 | `/safety` | `input` | Phone number | Hidden |
| EL-158 | `/safety` | `select` | Relationship | Hidden |
| EL-159 | `/safety` | `button` | Save contact | Hidden |
| EL-160 | `/safety` | `button` | speak-protocol-header-coach-medical | Hidden |
| EL-161 | `/safety` | `button` | Collapse Medical Emergency Inside Train Coach | Hidden |
| EL-162 | `/safety` | `button` | speak-protocol-coach-medical | Hidden |
| EL-163 | `/safety` | `a` | Call RailMadad (139) | Hidden |
| EL-164 | `/safety` | `button` | speak-protocol-header-zero-fir | Hidden |
| EL-165 | `/safety` | `button` | Expand Theft / Robbery & Zero-FIR Filing | Hidden |
| EL-166 | `/safety` | `button` | speak-protocol-header-stranded-junction | Hidden |
| EL-167 | `/safety` | `button` | Expand Stranded at Junction / Late Night Layover | Hidden |
| EL-168 | `/safety` | `button` | speak-protocol-header-lost-traveler | Hidden |
| EL-169 | `/safety` | `button` | Expand Lost Travel Group or Solo Traveler Distress | Hidden |
| EL-170 | `/safety` | `a` | Lost PassportPolice report, passport support, emergency certificate an | Hidden |
| EL-171 | `/safety` | `a` | Medical EmergencyAmbulance call, location sharing, hospital steps, ins | Hidden |
| EL-172 | `/safety` | `a` | Robbery / TheftFast safety guidance for theft: move safe, call police, | Hidden |
| EL-173 | `/safety` | `button` | Search | Hidden |
| EL-174 | `/safety` | `button` | Tatkal Desk | Hidden |
| EL-175 | `/safety` | `button` | Passes | Hidden |
| EL-176 | `/safety` | `button` | Safety | Hidden |
| EL-177 | `/safety` | `button` | voice-search-launcher | Yes |
| EL-178 | `/safety` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-179 | `/safety` | `a` | footer-privacy-link | Yes |
| EL-180 | `/safety` | `a` | footer-terms-link | Yes |
| EL-181 | `/safety` | `a` | footer-disclaimer-link | Yes |
| EL-182 | `/safety` | `a` | footer-cookies-link | Yes |
| EL-183 | `/safety` | `button` | footer-dpdp-modal-btn | Yes |
| EL-184 | `/safety` | `a` | Passes & Safety Hub | Yes |
| EL-185 | `/safety` | `button` | footer-feedback-btn | Yes |
| EL-186 | `/safety` | `button` | footer-contact-btn | Yes |
| EL-187 | `/safety/139-railways` | `a` | Skip to main content | Yes |
| EL-188 | `/safety/139-railways` | `a` | TM TravelMate | Yes |
| EL-189 | `/safety/139-railways` | `a` | Route Finder | Yes |
| EL-190 | `/safety/139-railways` | `a` | Tatkal Desk | Yes |
| EL-191 | `/safety/139-railways` | `a` | Passes & Safety | Yes |
| EL-192 | `/safety/139-railways` | `a` | Saved Trips | Yes |
| EL-193 | `/safety/139-railways` | `button` | More | Yes |
| EL-194 | `/safety/139-railways` | `button` | navbar-signin-btn | Yes |
| EL-195 | `/safety/139-railways` | `button` | Open local travel profile | Yes |
| EL-196 | `/safety/139-railways` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-197 | `/safety/139-railways` | `a` | Back to Safety Mode | Yes |
| EL-198 | `/safety/139-railways` | `button` | voice-search-launcher | Yes |
| EL-199 | `/safety/139-railways` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-200 | `/safety/139-railways` | `a` | footer-privacy-link | Yes |
| EL-201 | `/safety/139-railways` | `a` | footer-terms-link | Yes |
| EL-202 | `/safety/139-railways` | `a` | footer-disclaimer-link | Yes |
| EL-203 | `/safety/139-railways` | `a` | footer-cookies-link | Yes |
| EL-204 | `/safety/139-railways` | `button` | footer-dpdp-modal-btn | Yes |
| EL-205 | `/safety/139-railways` | `a` | Passes & Safety Hub | Yes |
| EL-206 | `/safety/139-railways` | `button` | footer-feedback-btn | Yes |
| EL-207 | `/safety/139-railways` | `button` | footer-contact-btn | Yes |
| EL-208 | `/saved` | `a` | Skip to main content | Yes |
| EL-209 | `/saved` | `a` | TM TravelMate | Yes |
| EL-210 | `/saved` | `a` | Route Finder | Yes |
| EL-211 | `/saved` | `a` | Tatkal Desk | Yes |
| EL-212 | `/saved` | `a` | Passes & Safety | Yes |
| EL-213 | `/saved` | `a` | Saved Trips | Yes |
| EL-214 | `/saved` | `button` | More | Yes |
| EL-215 | `/saved` | `button` | navbar-signin-btn | Yes |
| EL-216 | `/saved` | `button` | Open local travel profile | Yes |
| EL-217 | `/saved` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-218 | `/saved` | `button` | Plan a New Trip | Yes |
| EL-219 | `/saved` | `a` | Explore Route Recovery | Yes |
| EL-220 | `/saved` | `button` | Generate Offline Pack | Yes |
| EL-221 | `/saved` | `button` | Refresh | Yes |
| EL-222 | `/saved` | `button` | Search | Hidden |
| EL-223 | `/saved` | `button` | Tatkal Desk | Hidden |
| EL-224 | `/saved` | `button` | Passes | Hidden |
| EL-225 | `/saved` | `button` | Safety | Hidden |
| EL-226 | `/saved` | `button` | voice-search-launcher | Yes |
| EL-227 | `/saved` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-228 | `/saved` | `a` | footer-privacy-link | Yes |
| EL-229 | `/saved` | `a` | footer-terms-link | Yes |
| EL-230 | `/saved` | `a` | footer-disclaimer-link | Yes |
| EL-231 | `/saved` | `a` | footer-cookies-link | Yes |
| EL-232 | `/saved` | `button` | footer-dpdp-modal-btn | Yes |
| EL-233 | `/saved` | `a` | Passes & Safety Hub | Yes |
| EL-234 | `/saved` | `button` | footer-feedback-btn | Yes |
| EL-235 | `/saved` | `button` | footer-contact-btn | Yes |
| EL-236 | `/plans` | `a` | Skip to main content | Yes |
| EL-237 | `/plans` | `a` | TM TravelMate | Yes |
| EL-238 | `/plans` | `a` | Route Finder | Yes |
| EL-239 | `/plans` | `a` | Tatkal Desk | Yes |
| EL-240 | `/plans` | `a` | Passes & Safety | Yes |
| EL-241 | `/plans` | `a` | Saved Trips | Yes |
| EL-242 | `/plans` | `button` | More | Yes |
| EL-243 | `/plans` | `button` | navbar-signin-btn | Yes |
| EL-244 | `/plans` | `button` | Open local travel profile | Yes |
| EL-245 | `/plans` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-246 | `/plans` | `button` | Plan a New Trip | Yes |
| EL-247 | `/plans` | `a` | Explore Route Recovery | Yes |
| EL-248 | `/plans` | `button` | Generate Offline Pack | Yes |
| EL-249 | `/plans` | `button` | Refresh | Yes |
| EL-250 | `/plans` | `button` | Search | Hidden |
| EL-251 | `/plans` | `button` | Tatkal Desk | Hidden |
| EL-252 | `/plans` | `button` | Passes | Hidden |
| EL-253 | `/plans` | `button` | Safety | Hidden |
| EL-254 | `/plans` | `button` | voice-search-launcher | Yes |
| EL-255 | `/plans` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-256 | `/plans` | `a` | footer-privacy-link | Yes |
| EL-257 | `/plans` | `a` | footer-terms-link | Yes |
| EL-258 | `/plans` | `a` | footer-disclaimer-link | Yes |
| EL-259 | `/plans` | `a` | footer-cookies-link | Yes |
| EL-260 | `/plans` | `button` | footer-dpdp-modal-btn | Yes |
| EL-261 | `/plans` | `a` | Passes & Safety Hub | Yes |
| EL-262 | `/plans` | `button` | footer-feedback-btn | Yes |
| EL-263 | `/plans` | `button` | footer-contact-btn | Yes |
| EL-264 | `/analyze` | `a` | Skip to main content | Yes |
| EL-265 | `/analyze` | `a` | TM TravelMate | Yes |
| EL-266 | `/analyze` | `a` | Route Finder | Yes |
| EL-267 | `/analyze` | `a` | Tatkal Desk | Yes |
| EL-268 | `/analyze` | `a` | Passes & Safety | Yes |
| EL-269 | `/analyze` | `a` | Saved Trips | Yes |
| EL-270 | `/analyze` | `button` | More | Yes |
| EL-271 | `/analyze` | `button` | navbar-signin-btn | Yes |
| EL-272 | `/analyze` | `button` | Open local travel profile | Yes |
| EL-273 | `/analyze` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-274 | `/analyze` | `button` | Delhi to Patna via Kanpur transfer slack High traffic | Yes |
| EL-275 | `/analyze` | `button` | Howrah to Chennai bypass routes Junction hub | Yes |
| EL-276 | `/analyze` | `button` | Bengaluru to Hyderabad Tatkal timing Tatkal window | Yes |
| EL-277 | `/analyze` | `button` | New Conversation | Yes |
| EL-278 | `/analyze` | `button` | Find a cafe in my destination Quiet places, food and local recommendat | Yes |
| EL-279 | `/analyze` | `button` | Translate something for me Get a phrase translated for your trip | Yes |
| EL-280 | `/analyze` | `button` | Check my itinerary Review your current route and travel plan | Yes |
| EL-281 | `/analyze` | `button` | Help me choose a route Compare practical options without clutter | Yes |
| EL-282 | `/analyze` | `input` | Ask TravelMate | Yes |
| EL-283 | `/analyze` | `button` | Send travel query | Yes |
| EL-284 | `/analyze` | `button` | Open journey analysis | Yes |
| EL-285 | `/analyze` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-286 | `/analyze` | `a` | footer-privacy-link | Yes |
| EL-287 | `/analyze` | `a` | footer-terms-link | Yes |
| EL-288 | `/analyze` | `a` | footer-disclaimer-link | Yes |
| EL-289 | `/analyze` | `a` | footer-cookies-link | Yes |
| EL-290 | `/analyze` | `button` | footer-dpdp-modal-btn | Yes |
| EL-291 | `/analyze` | `a` | Passes & Safety Hub | Yes |
| EL-292 | `/analyze` | `button` | footer-feedback-btn | Yes |
| EL-293 | `/analyze` | `button` | footer-contact-btn | Yes |
| EL-294 | `/privacy` | `a` | Skip to main content | Yes |
| EL-295 | `/privacy` | `a` | TM TravelMate | Yes |
| EL-296 | `/privacy` | `a` | Route Finder | Yes |
| EL-297 | `/privacy` | `a` | Tatkal Desk | Yes |
| EL-298 | `/privacy` | `a` | Passes & Safety | Yes |
| EL-299 | `/privacy` | `a` | Saved Trips | Yes |
| EL-300 | `/privacy` | `button` | More | Yes |
| EL-301 | `/privacy` | `button` | navbar-signin-btn | Yes |
| EL-302 | `/privacy` | `button` | Open local travel profile | Yes |
| EL-303 | `/privacy` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-304 | `/privacy` | `a` | Back to TravelMate Home | Yes |
| EL-305 | `/privacy` | `button` | dpdp-erase-all-btn | Yes |
| EL-306 | `/privacy` | `button` | voice-search-launcher | Yes |
| EL-307 | `/privacy` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-308 | `/privacy` | `a` | footer-privacy-link | Yes |
| EL-309 | `/privacy` | `a` | footer-terms-link | Yes |
| EL-310 | `/privacy` | `a` | footer-disclaimer-link | Yes |
| EL-311 | `/privacy` | `a` | footer-cookies-link | Yes |
| EL-312 | `/privacy` | `button` | footer-dpdp-modal-btn | Yes |
| EL-313 | `/privacy` | `a` | Passes & Safety Hub | Yes |
| EL-314 | `/privacy` | `button` | footer-feedback-btn | Yes |
| EL-315 | `/privacy` | `button` | footer-contact-btn | Yes |
| EL-316 | `/terms` | `a` | Skip to main content | Yes |
| EL-317 | `/terms` | `a` | TM TravelMate | Yes |
| EL-318 | `/terms` | `a` | Route Finder | Yes |
| EL-319 | `/terms` | `a` | Tatkal Desk | Yes |
| EL-320 | `/terms` | `a` | Passes & Safety | Yes |
| EL-321 | `/terms` | `a` | Saved Trips | Yes |
| EL-322 | `/terms` | `button` | More | Yes |
| EL-323 | `/terms` | `button` | navbar-signin-btn | Yes |
| EL-324 | `/terms` | `button` | Open local travel profile | Yes |
| EL-325 | `/terms` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-326 | `/terms` | `a` | Back to TravelMate Home | Yes |
| EL-327 | `/terms` | `button` | voice-search-launcher | Yes |
| EL-328 | `/terms` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-329 | `/terms` | `a` | footer-privacy-link | Yes |
| EL-330 | `/terms` | `a` | footer-terms-link | Yes |
| EL-331 | `/terms` | `a` | footer-disclaimer-link | Yes |
| EL-332 | `/terms` | `a` | footer-cookies-link | Yes |
| EL-333 | `/terms` | `button` | footer-dpdp-modal-btn | Yes |
| EL-334 | `/terms` | `a` | Passes & Safety Hub | Yes |
| EL-335 | `/terms` | `button` | footer-feedback-btn | Yes |
| EL-336 | `/terms` | `button` | footer-contact-btn | Yes |
| EL-337 | `/disclaimer` | `a` | Skip to main content | Yes |
| EL-338 | `/disclaimer` | `a` | TM TravelMate | Yes |
| EL-339 | `/disclaimer` | `a` | Route Finder | Yes |
| EL-340 | `/disclaimer` | `a` | Tatkal Desk | Yes |
| EL-341 | `/disclaimer` | `a` | Passes & Safety | Yes |
| EL-342 | `/disclaimer` | `a` | Saved Trips | Yes |
| EL-343 | `/disclaimer` | `button` | More | Yes |
| EL-344 | `/disclaimer` | `button` | navbar-signin-btn | Yes |
| EL-345 | `/disclaimer` | `button` | Open local travel profile | Yes |
| EL-346 | `/disclaimer` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-347 | `/disclaimer` | `a` | Back to TravelMate Home | Yes |
| EL-348 | `/disclaimer` | `a` | OpenStreetMap | Yes |
| EL-349 | `/disclaimer` | `a` | Open-Meteo | Yes |
| EL-350 | `/disclaimer` | `button` | voice-search-launcher | Yes |
| EL-351 | `/disclaimer` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-352 | `/disclaimer` | `a` | footer-privacy-link | Yes |
| EL-353 | `/disclaimer` | `a` | footer-terms-link | Yes |
| EL-354 | `/disclaimer` | `a` | footer-disclaimer-link | Yes |
| EL-355 | `/disclaimer` | `a` | footer-cookies-link | Yes |
| EL-356 | `/disclaimer` | `button` | footer-dpdp-modal-btn | Yes |
| EL-357 | `/disclaimer` | `a` | Passes & Safety Hub | Yes |
| EL-358 | `/disclaimer` | `button` | footer-feedback-btn | Yes |
| EL-359 | `/disclaimer` | `button` | footer-contact-btn | Yes |
| EL-360 | `/cookies` | `a` | Skip to main content | Yes |
| EL-361 | `/cookies` | `a` | TM TravelMate | Yes |
| EL-362 | `/cookies` | `a` | Route Finder | Yes |
| EL-363 | `/cookies` | `a` | Tatkal Desk | Yes |
| EL-364 | `/cookies` | `a` | Passes & Safety | Yes |
| EL-365 | `/cookies` | `a` | Saved Trips | Yes |
| EL-366 | `/cookies` | `button` | More | Yes |
| EL-367 | `/cookies` | `button` | navbar-signin-btn | Yes |
| EL-368 | `/cookies` | `button` | Open local travel profile | Yes |
| EL-369 | `/cookies` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-370 | `/cookies` | `a` | Back to TravelMate Home | Yes |
| EL-371 | `/cookies` | `div/region` | Storage keys and retention details | Yes |
| EL-372 | `/cookies` | `button` | Erase All Local Device Data | Yes |
| EL-373 | `/cookies` | `button` | voice-search-launcher | Yes |
| EL-374 | `/cookies` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-375 | `/cookies` | `a` | footer-privacy-link | Yes |
| EL-376 | `/cookies` | `a` | footer-terms-link | Yes |
| EL-377 | `/cookies` | `a` | footer-disclaimer-link | Yes |
| EL-378 | `/cookies` | `a` | footer-cookies-link | Yes |
| EL-379 | `/cookies` | `button` | footer-dpdp-modal-btn | Yes |
| EL-380 | `/cookies` | `a` | Passes & Safety Hub | Yes |
| EL-381 | `/cookies` | `button` | footer-feedback-btn | Yes |
| EL-382 | `/cookies` | `button` | footer-contact-btn | Yes |
| EL-383 | `/admin/providers` | `a` | Skip to main content | Yes |
| EL-384 | `/admin/providers` | `a` | TM TravelMate | Yes |
| EL-385 | `/admin/providers` | `a` | Route Finder | Yes |
| EL-386 | `/admin/providers` | `a` | Tatkal Desk | Yes |
| EL-387 | `/admin/providers` | `a` | Passes & Safety | Yes |
| EL-388 | `/admin/providers` | `a` | Saved Trips | Yes |
| EL-389 | `/admin/providers` | `button` | More | Yes |
| EL-390 | `/admin/providers` | `button` | navbar-signin-btn | Yes |
| EL-391 | `/admin/providers` | `button` | Open local travel profile | Yes |
| EL-392 | `/admin/providers` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-393 | `/admin/providers` | `button` | Re-run Diagnostics | Yes |
| EL-394 | `/admin/providers` | `button` | voice-search-launcher | Yes |
| EL-395 | `/admin/providers` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-396 | `/admin/providers` | `a` | footer-privacy-link | Yes |
| EL-397 | `/admin/providers` | `a` | footer-terms-link | Yes |
| EL-398 | `/admin/providers` | `a` | footer-disclaimer-link | Yes |
| EL-399 | `/admin/providers` | `a` | footer-cookies-link | Yes |
| EL-400 | `/admin/providers` | `button` | footer-dpdp-modal-btn | Yes |
| EL-401 | `/admin/providers` | `a` | Passes & Safety Hub | Yes |
| EL-402 | `/admin/providers` | `button` | footer-feedback-btn | Yes |
| EL-403 | `/admin/providers` | `button` | footer-contact-btn | Yes |
| EL-404 | `/nonexistent-qa-404` | `a` | Skip to main content | Yes |
| EL-405 | `/nonexistent-qa-404` | `a` | TM TravelMate | Yes |
| EL-406 | `/nonexistent-qa-404` | `a` | Route Finder | Yes |
| EL-407 | `/nonexistent-qa-404` | `a` | Tatkal Desk | Yes |
| EL-408 | `/nonexistent-qa-404` | `a` | Passes & Safety | Yes |
| EL-409 | `/nonexistent-qa-404` | `a` | Saved Trips | Yes |
| EL-410 | `/nonexistent-qa-404` | `button` | More | Yes |
| EL-411 | `/nonexistent-qa-404` | `button` | navbar-signin-btn | Yes |
| EL-412 | `/nonexistent-qa-404` | `button` | Open local travel profile | Yes |
| EL-413 | `/nonexistent-qa-404` | `button` | navbar-mobile-toggle-btn | Hidden |
| EL-414 | `/nonexistent-qa-404` | `a` | Back to TravelMate Home | Yes |
| EL-415 | `/nonexistent-qa-404` | `a` | Open Route Finder | Yes |
| EL-416 | `/nonexistent-qa-404` | `a` | Passes & Safety Hub | Yes |
| EL-417 | `/nonexistent-qa-404` | `button` | voice-search-launcher | Yes |
| EL-418 | `/nonexistent-qa-404` | `button` | travelmate-ai-chat-launcher | Hidden |
| EL-419 | `/nonexistent-qa-404` | `a` | footer-privacy-link | Yes |
| EL-420 | `/nonexistent-qa-404` | `a` | footer-terms-link | Yes |
| EL-421 | `/nonexistent-qa-404` | `a` | footer-disclaimer-link | Yes |
| EL-422 | `/nonexistent-qa-404` | `a` | footer-cookies-link | Yes |
| EL-423 | `/nonexistent-qa-404` | `button` | footer-dpdp-modal-btn | Yes |
| EL-424 | `/nonexistent-qa-404` | `button` | footer-feedback-btn | Yes |
| EL-425 | `/nonexistent-qa-404` | `button` | footer-contact-btn | Yes |