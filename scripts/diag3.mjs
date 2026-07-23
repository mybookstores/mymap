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
const reqs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e}`));
page.on('response', (r) => {
  if (r.url().includes('geojson')) reqs.push(`${r.status()} ${r.url()}`);
});
page.on('requestfailed', (r) => reqs.push(`FAILED ${r.url()} ${r.failure()?.errorText}`));

await page.goto('http://localhost:3111/', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(3000);

const events = await page.evaluate(async () => {
  const map = window.__map;
  if (!map) return { noMap: true };
  const seen = [];
  for (const ev of ['styledata', 'sourcedata', 'data', 'idle', 'error', 'style.load', 'load']) {
    map.on(ev, (e) => seen.push(ev + (e?.sourceId ? ':' + e.sourceId : '') + (e?.error ? ':' + e.error.message : '')));
  }
  await new Promise((r) => setTimeout(r, 5000));
  return {
    seen: seen.slice(0, 30),
    styleLoaded: map.isStyleLoaded(),
    layers: map.getStyle()?.layers?.map((l) => l.id),
  };
});
console.log(JSON.stringify(events, null, 1));
console.log('geojson requests:', JSON.stringify(reqs));
console.log(logs.filter((l) => !l.includes('DevTools')).slice(0, 20).join('\n'));
await browser.close();
