import { chromium } from 'playwright-core';
import os from 'node:os';
import path from 'node:path';

const executablePath = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:3111/', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(5000);
await page.getByTitle('切换 3D 地球 / 2D 平面').click();
await page.waitForTimeout(5000);

const layers = ['countries-fill', 'countries-line', 'china-fill', 'china-line', 'bg'];
for (const off of layers) {
  await page.evaluate((id) => {
    const map = window.__map;
    for (const l of ['countries-fill', 'countries-line', 'china-fill', 'china-line', 'bg'])
      map.setLayoutProperty(l, 'visibility', l === id ? 'none' : 'visible');
  }, off);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `shots/diag-no-${off}.png` });
}
await browser.close();
console.log('done');
