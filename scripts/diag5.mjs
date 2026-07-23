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
await page.waitForTimeout(4000);
const res = await page.evaluate(() => {
  const main = document.querySelector('main');
  const mapEl = document.querySelector('.maplibregl-map');
  const chain = [];
  let el = mapEl;
  while (el && el !== document.body) {
    const cs = getComputedStyle(el);
    chain.push({
      tag: el.tagName + '.' + String(el.className).split(' ').slice(0, 3).join('.'),
      h: el.getBoundingClientRect().height,
      pos: cs.position,
      cssH: cs.height,
    });
    el = el.parentElement;
  }
  return {
    innerHeight: window.innerHeight,
    mainCssHeight: main ? getComputedStyle(main).height : null,
    chain,
  };
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
