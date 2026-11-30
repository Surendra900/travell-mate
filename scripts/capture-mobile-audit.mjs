import { chromium } from 'playwright';

const BASE_URL = 'http://localhost:5173';
const WIDTHS = [360, 390, 430];

async function runAuditCapture() {
  const browser = await chromium.launch({ headless: true });

  for (const width of WIDTHS) {
    const height = width === 360 ? 800 : width === 390 ? 844 : 932;
    console.log(`\n================ Capturing Viewport ${width}x${height} ================`);

    const context = await browser.newContext({
      viewport: { width, height },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
      hasTouch: true,
      isMobile: true
    });
    const page = await context.newPage();

    // 1. Home Page & Search Bar
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/home-${width}.png` });
      console.log(`Saved home-${width}.png`);
    } catch (e) {
      console.warn(`Home capture error ${width}:`, e.message);
    }

    // 2. Smart Parse / Assistant on Home
    try {
      const parseInput = await page.$('input[placeholder*="plain words"]');
      if (parseInput) {
        await parseInput.fill('train from Kochi to Chennai tomorrow for 2 passengers');
        const parseBtn = await page.$('button:has-text("Parse")');
        if (parseBtn) await parseBtn.click();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `docs/mobile/audit_screenshots/home-assistant-${width}.png` });
        console.log(`Saved home-assistant-${width}.png`);
      }
    } catch (e) {
      console.warn(`Assistant capture error ${width}:`, e.message);
    }

    // 3. TravelMate AI Chat Window
    try {
      const chatLauncher = await page.$('[data-testid="travelmate-ai-chat-launcher"]');
      if (chatLauncher) {
        await chatLauncher.click();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `docs/mobile/audit_screenshots/chat-drawer-${width}.png` });
        console.log(`Saved chat-drawer-${width}.png`);

        // Close chat
        const closeBtn = await page.$('button[aria-label*="Close TravelMate AI"]');
        if (closeBtn) await closeBtn.click();
        await page.waitForTimeout(500);
      }
    } catch (e) {
      console.warn(`Chat capture error ${width}:`, e.message);
    }

    // 4. PNR Predictor Modal
    try {
      const pnrTrigger = await page.$('button:has-text("Check PNR Confirmation")');
      if (pnrTrigger) {
        await pnrTrigger.click();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `docs/mobile/audit_screenshots/pnr-modal-${width}.png` });
        console.log(`Saved pnr-modal-${width}.png`);

        // Close modal
        const closePnr = await page.$('button[aria-label="Close modal"]');
        if (closePnr) await closePnr.click();
        await page.waitForTimeout(400);
      }
    } catch (e) {
      console.warn(`PNR modal error ${width}:`, e.message);
    }

    // 5. Planner - Train Results
    try {
      await page.goto(`${BASE_URL}/planner`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/planner-train-${width}.png` });
      console.log(`Saved planner-train-${width}.png`);

      // 6. Planner - Bus Mode
      const busBtn = await page.$('button:has-text("Bus"), [data-testid="mode-tab-bus"]');
      if (busBtn) {
        await busBtn.click();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `docs/mobile/audit_screenshots/planner-bus-${width}.png` });
        console.log(`Saved planner-bus-${width}.png`);
      }

      // 7. Planner - Flight Mode
      const flightBtn = await page.$('button:has-text("Flight"), [data-testid="mode-tab-flight"]');
      if (flightBtn) {
        await flightBtn.click();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `docs/mobile/audit_screenshots/planner-flight-${width}.png` });
        console.log(`Saved planner-flight-${width}.png`);
      }

      // 8. Planner - Multimodal Combination Mode
      const comboBtn = await page.$('button:has-text("Combinations"), [data-testid="mode-tab-multimodal"]');
      if (comboBtn) {
        await comboBtn.click();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `docs/mobile/audit_screenshots/planner-combo-${width}.png` });
        console.log(`Saved planner-combo-${width}.png`);
      }
    } catch (e) {
      console.warn(`Planner results error ${width}:`, e.message);
    }

    // 9. Emergency Tatkal Desk
    try {
      await page.goto(`${BASE_URL}/planner?mode=tatkal`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/tatkal-desk-${width}.png` });
      console.log(`Saved tatkal-desk-${width}.png`);
    } catch (e) {
      console.warn(`Tatkal desk error ${width}:`, e.message);
    }

    // 10. Saved Plans & Offline Passes
    try {
      await page.goto(`${BASE_URL}/saved`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/saved-plans-${width}.png` });
      console.log(`Saved saved-plans-${width}.png`);
    } catch (e) {
      console.warn(`Saved plans error ${width}:`, e.message);
    }

    // 11. Safety Mode
    try {
      await page.goto(`${BASE_URL}/safety`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/safety-mode-${width}.png` });
      console.log(`Saved safety-mode-${width}.png`);
    } catch (e) {
      console.warn(`Safety mode error ${width}:`, e.message);
    }

    // 12. 404 Page
    try {
      await page.goto(`${BASE_URL}/nonexistent-route-404`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/not-found-${width}.png` });
      console.log(`Saved not-found-${width}.png`);
    } catch (e) {
      console.warn(`404 page error ${width}:`, e.message);
    }

    // 13. Mobile Footer view
    try {
      await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(600);
      await page.screenshot({ path: `docs/mobile/audit_screenshots/footer-${width}.png` });
      console.log(`Saved footer-${width}.png`);
    } catch (e) {
      console.warn(`Footer error ${width}:`, e.message);
    }

    await context.close();
  }

  await browser.close();
  console.log('\nAll audit captures completed successfully!');
}

runAuditCapture().catch(console.error);
