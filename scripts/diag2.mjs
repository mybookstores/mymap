import { chromium } from 'playwright-core';
import os from 'node:os';
import path from 'node:path';

const executablePath = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e}`));

await page.goto('http://localhost:3111/', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(7000);

const diag = await page.evaluate(() => {
  const map = window.__map;
  if (!map) return { noMap: true };
  const canvas = map.getCanvas();
  return {
    canvasSize: [canvas.width, canvas.height],
    loaded: map.loaded(),
    styleLoaded: map.isStyleLoaded(),
    sources: ['countries', 'china'].map((s) => {
      try { return [s, map.isSourceLoaded(s)]; } catch (e) { return [s, String(e)]; }
    }),
    renderedCountries: map.queryRenderedFeatures({ layers: ['countries-fill'] }).length,
    renderedChina: map.queryRenderedFeatures({ layers: ['china-fill'] }).length,
    center: map.getCenter(),
    zoom: map.getZoom(),
    projection: map.getProjection?.(),
  };
});
console.log(JSON.stringify(diag, null, 1));
console.log(logs.filter((l) => !l.includes('DevTools')).slice(0, 20).join('\n'));
await page.screenshot({ path: 'shots/06-diag.png' });
await browser.close();
