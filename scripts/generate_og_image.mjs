import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

async function generateOgImage() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1
  })

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      width: 1200px;
      height: 630px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif;
      background: linear-gradient(135deg, #064E3B 0%, #0F172A 55%, #022C22 100%);
      color: #FFFFFF;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 64px 72px;
      position: relative;
      overflow: hidden;
    }
    .grid-pattern {
      display: none;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(52, 211, 153, 0.35);
      padding: 8px 18px;
      border-radius: 9999px;
      font-size: 14px;
      font-weight: 700;
      color: #6EE7B7;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      width: fit-content;
    }
    .badge-dot {
      width: 8px;
      height: 8px;
      background-color: #10B981;
      border-radius: 50%;
    }
    .brand-row {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .logo-box {
      width: 52px;
      height: 52px;
      background-color: #15803D;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 26px;
      color: #FFFFFF;
      box-shadow: 0 4px 14px rgba(21, 128, 61, 0.4);
    }
    .brand-name {
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #F8FAFC;
    }
    .hero-title {
      font-size: 50px;
      font-weight: 900;
      line-height: 1.15;
      letter-spacing: -0.03em;
      color: #FFFFFF;
      max-width: 980px;
      margin-top: 20px;
    }
    .hero-title span {
      color: #34D399;
    }
    .hero-subtitle {
      font-size: 22px;
      font-weight: 400;
      line-height: 1.45;
      color: #CBD5E1;
      max-width: 900px;
      margin-top: 14px;
    }
    .feature-strip {
      display: flex;
      align-items: center;
      gap: 32px;
      padding-top: 24px;
      border-top: 1px solid rgba(148, 163, 184, 0.2);
    }
    .feature-item {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 16px;
      font-weight: 600;
      color: #E2E8F0;
    }
    .feature-icon {
      color: #34D399;
      font-weight: 800;
      font-size: 18px;
    }
  </style>
</head>
<body>
  <div class="grid-pattern"></div>
  
  <div>
    <div class="brand-row">
      <div class="logo-box">TM</div>
      <div class="brand-name">TravelMate</div>
      <div class="badge" style="margin-left: 12px;">
        <div class="badge-dot"></div>
        India Multimodal Transit Engine
      </div>
    </div>

    <h1 class="hero-title">
      Multimodal Disruption & <span>Route Recovery Engine</span>
    </h1>

    <p class="hero-subtitle">
      Algorithmically recovers broken Indian transit routes through regional junction hubs when direct train waitlists are blocked.
    </p>
  </div>

  <div class="feature-strip">
    <div class="feature-item">
      <span class="feature-icon">✓</span> Junction Waitlist Bypass
    </div>
    <div class="feature-item">
      <span class="feature-icon">✓</span> Real-Time Tatkal Desk
    </div>
    <div class="feature-item">
      <span class="feature-icon">✓</span> Offline Digital Passes
    </div>
    <div class="feature-item">
      <span class="feature-icon">✓</span> Zero-ID Privacy Architecture
    </div>
  </div>
</body>
</html>`

  await page.setContent(html)
  const outputPath = path.resolve('public/og-image.png')
  const jpegPath = path.resolve('public/og-image.jpg')
  await page.screenshot({ path: outputPath, type: 'png' })
  await page.screenshot({ path: jpegPath, type: 'jpeg', quality: 90 })
  await browser.close()

  const stats = fs.statSync(outputPath)
  const statsJpg = fs.statSync(jpegPath)
  console.log(`Generated public/og-image.png (${stats.size} bytes / ${(stats.size / 1024).toFixed(1)} KB)`)
  console.log(`Generated public/og-image.jpg (${statsJpg.size} bytes / ${(statsJpg.size / 1024).toFixed(1)} KB)`)
}

generateOgImage().catch(console.error)
