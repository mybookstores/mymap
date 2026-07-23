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
await page.waitForTimeout(2000);

const res = await page.evaluate(async () => {
  const out = {};
  // 1. RAF 是否触发
  out.raf = await new Promise((r) => {
    let fired = false;
    requestAnimationFrame(() => { fired = true; r('fires'); });
    setTimeout(() => !fired && r('DEAD'), 1500);
  });
  // 2. blob worker 是否能跑
  out.worker = await new Promise((r) => {
    try {
      const w = new Worker(URL.createObjectURL(new Blob(['postMessage("ok")'], { type: 'text/javascript' })));
      w.onmessage = (e) => r('works: ' + e.data);
      w.onerror = (e) => r('ERROR: ' + e.message);
      setTimeout(() => r('TIMEOUT'), 2000);
    } catch (e) { r('THROW: ' + e.message); }
  });
  // 3. 主线程手动 fetch geojson
  try {
    const g = await fetch('/geo/countries.geojson').then((x) => x.json());
    out.fetch = 'ok features=' + g.features.length;
  } catch (e) { out.fetch = 'FAIL ' + e.message; }
  return out;
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
