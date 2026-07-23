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
await page.waitForTimeout(4000);
// 方案：切投影后 setData 强制重建瓦片
await page.evaluate(() => {
  const map = window.__map;
  map.getSource('countries').setData('/geo/countries.geojson');
  map.getSource('china').setData('/geo/china-provinces.geojson');
});
await page.waitForTimeout(3000);
await page.screenshot({ path: 'shots/diag-setdata.png' });
await browser.close();
console.log('done');
