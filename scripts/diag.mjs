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
await page.waitForTimeout(6000);

const diag = await page.evaluate(() => {
  const canvas = document.querySelector('.maplibregl-canvas');
  const test = document.createElement('canvas');
  const gl = test.getContext('webgl2') || test.getContext('webgl');
  let pixel = null;
  if (canvas) {
    // 读取 canvas 中心像素（通过 2d 拷贝）
    const c2 = document.createElement('canvas');
    c2.width = 10; c2.height = 10;
    const ctx = c2.getContext('2d');
    ctx.drawImage(canvas, canvas.width / 2, canvas.height / 2, 10, 10, 0, 0, 10, 10);
    pixel = Array.from(ctx.getImageData(5, 5, 1, 1).data);
  }
  return {
    hasCanvas: Boolean(canvas),
    canvasSize: canvas ? [canvas.width, canvas.height] : null,
    webglSupported: Boolean(gl),
    glRenderer: gl ? gl.getParameter(gl.RENDERER) : null,
    centerPixel: pixel,
  };
});
console.log(JSON.stringify(diag, null, 1));
console.log(logs.slice(0, 20).join('\n'));
await browser.close();
