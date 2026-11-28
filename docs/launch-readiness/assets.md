# Image and Media Asset Inventory

## Inventory

### 1. `public/icons/icon-192.png`
- Description: Web app manifest and fallback icon (192x192 PNG)
- Source: Generated programmatically in repository during PWA asset creation
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active PWA manifest reference; pending replacement upon user-provided official logo

### 2. `public/icons/icon-192.webp`
- Description: Modern compressed WebP icon for high-performance mobile devices (192x192 WebP)
- Source: Generated programmatically via scripts/convert_to_webp.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Optimized WebP asset

### 3. `public/icons/icon-512.png`
- Description: High-resolution web app manifest icon (512x512 PNG)
- Source: Generated programmatically in repository during PWA asset creation
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active PWA manifest icon; pending replacement upon user-provided official logo

### 4. `public/icons/icon-512.webp`
- Description: Modern compressed WebP high-resolution icon (512x512 WebP)
- Source: Generated programmatically via scripts/convert_to_webp.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Optimized WebP asset

### 5. `public/icons/icon-maskable-512.png`
- Description: Adaptive maskable icon for Android homescreen PWA install (512x512 PNG)
- Source: Generated programmatically in repository during PWA asset creation
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active PWA manifest reference

### 6. `public/favicon.ico`
- Description: Multi-resolution browser tab icon (16x16, 32x32, 48x48 ICO)
- Source: Generated via scripts/generate-favicons.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active browser tab icon

### 7. `public/favicon.svg`
- Description: Vector browser favicon (SVG format)
- Source: Generated via scripts/generate-favicons.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active browser tab vector icon

### 8. `public/icons/apple-touch-icon.png`
- Description: Apple touch icon for iOS home screen bookmarks (180x180 PNG)
- Source: Generated via scripts/generate-favicons.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active web manifest and Apple bookmark icon

### 9. `public/travelmate-qr.png`
- Description: PWA quick-share QR code for mobile offline pass installation (PNG format)
- Source: Generated programmatically via qrcode library
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active in-app QR code display

### 10. `public/travelmate-qr.svg`
- Description: Scalable vector QR code for crisp rendering across retina viewports (SVG format)
- Source: Generated programmatically via qrcode library
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active in-app vector QR code display

### 11. `public/og-image.jpg`
- Description: Open Graph rich preview card optimized for WhatsApp, Twitter, and social sharing (1200x630 JPEG, 68 KB)
- Source: Generated programmatically via scripts/generate_og_image.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: Active social preview card in index.html

### 12. `public/og-image.png`
- Description: High-resolution lossless Open Graph preview card (1200x630 PNG)
- Source: Generated programmatically via scripts/generate_og_image.mjs
- Owner: TravelMate project
- License: MIT (Project Open Source License)
- Verified Origin: In-repo asset
- Status: High-res fallback social card

## Unverified or External Images
- None found in repository source tree.
- Map tiles are loaded via OpenStreetMap (`https://*.tile.openstreetmap.org`) with proper attribution in `RouteMap.jsx` and `LegalDisclaimer.jsx` under OpenStreetMap Contributors and ODbL terms.
