# Area I — Monetisation and Growth

**Rating:** `4 / 10` | **Status:** `VERIFIED` (code & official partner terms inspected; `0` live users & `0` revenue confirmed).

---

## 1. Plain-English Summary
TravelMate AI currently generates **₹0 revenue** (`0` users) and has **no active affiliate/payment/subscription integration** beyond Travelpayouts deep links and unconfigured partner placeholders. Programmatic SEO / AISEO is partially undercut because **Travelpayouts' API terms strictly forbid search engines from indexing API-powered search result pages (`robots.txt`)** `[DOCUMENTED]`. Acquisition & retention lack event funnels (only client-side `analytics.js`, gated behind consent, with no server-side funnel or cohort tracking).

---

## 2. Monetisation & Growth Assessment

| Channel / Model | Current State | Evidence & Constraints |
| :--- | :--- | :--- |
| **Flight Affiliate (`Travelpayouts`)** | Deep links wired | Permitted commercially, **but** `robots.txt` must exclude API search output pages from crawlers `[DOCUMENTED]`; requires traffic verification for full Search API `[DOCUMENTED]` |
| **Bus Booking / Affiliate** | Deep links to redBus/state RTC only | `0%` live bus fares (`fare: null`); no redBus SeatSeller / AbhiBus affiliate/B2B agreement yet `[OBSERVED]` |
| **Rail Booking / Pro Tier** | Non-commercial free APIs (`RailRadar` free = 500 req/mo) | **Illegal/TOS violation** to monetise or charge subscriptions while using free non-commercial tiers of `RailRadar` or `Open-Meteo` `[DOCUMENTED]` |
| **Conversion & Retention Funnels** | Basic local `analytics.js` | No live conversion tracking (`Search -> Deep Link Click -> Saved Plan`), no email/SMS price or charting alerts |
