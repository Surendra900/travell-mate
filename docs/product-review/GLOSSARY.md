# TravelMate AI — Plain-English Glossary (`GLOSSARY.md`)

| Term | Plain-English Meaning |
| :--- | :--- |
| **RAPTOR / McRAPTOR** | *Round-Based Public Transit Router*: a fast timetable algorithm that scans transit trips round by round (0 transfers, 1 transfer, 2 transfers) instead of checking every road/rail edge one by one. |
| **CSR (`Uint16Array` vs `Uint32Array`)** | *Compressed Sparse Row*: a compact flat-array format for storing station-to-trip connections in memory. `Uint16` maxes out at `65,535` IDs (too small for `84,389` GTFS stops); `Uint32` handles up to 4 billion. |
| **Error Firewall** | A final deterministic safety check that runs before any route is shown to the user, dropping broken transfers, past dates, or fake prices. |
| **Commercial Halt vs Technical Halt** | A *commercial halt* lets passengers buy tickets and board/alight. A *technical halt* (crew change, loco reversal) stops the train without allowing boarding/alighting. |
| **LCP (Largest Contentful Paint)** | How many seconds it takes for the main visible content on a page to finish rendering (`<= 2.5s` is good; Mobile is currently `5.0s`). |
| **TBT (Total Blocking Time)** | How long the browser's main thread is frozen by heavy JavaScript during page load (`<= 200ms` is good; Mobile is currently `1,250ms`). |
| **CLS (Cumulative Layout Shift)** | How much visible page elements jump around unexpectedly while loading (`<= 0.10` is good; Mobile is currently `0.16`). |
| **DPDP Act 2023** | India's Digital Personal Data Protection Act, which requires **explicit opt-in consent** before collecting/processing optional telemetry, voice, or AI translation data. |
| **ReDoS** | *Regular Expression Denial of Service*: a vulnerability where a crafted URL/string causes a regex (`react-router`) to freeze CPU/server threads. |
| **CSP (`connect-src`)** | *Content Security Policy*: browser security header listing which external domains (`supabase.co`, `clerk`, etc.) the frontend is allowed to contact. |
