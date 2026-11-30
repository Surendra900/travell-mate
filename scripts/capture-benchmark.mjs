import { chromium } from 'playwright';
import fs from 'node:fs';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Mobile/15E148 Safari/604.1',
    hasTouch: true,
    isMobile: true
  });
  const page = await context.newPage();

  // 1. ConfirmTkt Home (390 & 360)
  try {
    console.log('Loading ConfirmTkt 390...');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('https://www.confirmtkt.com', { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'docs/mobile/benchmark/confirmtkt-home-390.png' });
    console.log('Saved confirmtkt-home-390.png');

    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'docs/mobile/benchmark/confirmtkt-home-360.png' });
    console.log('Saved confirmtkt-home-360.png');
  } catch (err) {
    console.warn('ConfirmTkt home error:', err.message);
  }

  // 2. ConfirmTkt Public Train Search Results
  try {
    console.log('Loading ConfirmTkt Results...');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('https://www.confirmtkt.com/trains/new-delhi-ndls-to-kanpur-central-cnb', { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'docs/mobile/benchmark/confirmtkt-results-390.png' });
    console.log('Saved confirmtkt-results-390.png');

    // Filter controls
    const filterBtn = await page.$('button:has-text("Filter"), [class*="filter"]');
    if (filterBtn) {
      await filterBtn.click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: 'docs/mobile/benchmark/confirmtkt-filters-390.png' });
      console.log('Saved confirmtkt-filters-390.png');
    }
  } catch (err) {
    console.warn('ConfirmTkt results error:', err.message);
  }

  await browser.close();
  console.log('Benchmark capture finished.');
}

main().catch(console.error);
