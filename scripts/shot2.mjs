// 交互深测：2D 稳定后截图 + 中国分省下钻 + 省份点击
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'shots');
fs.mkdirSync(OUT, { recursive: true });
const executablePath = path.join(
  os.homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);
const browser = await chromium.launch({ executablePath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://localhost:3111/', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(5000);

// 1. 切 2D，等 6 ��完全稳定再截
await page.getByTitle('切换 3D 地球 / 2D 平面').click();
await page.waitForTimeout(6000);
await page.screenshot({ path: `${OUT}/06-flat-settled.png` });

// 切回 3D
await page.getByTitle('切换 3D 地球 / 2D 平面').click();
await page.waitForTimeout(3000);

// 2. 点中国 → 进入分省模式
await page.mouse.click(720, 450);
await page.waitForTimeout(1000);
await page.getByText('进入中国分省模式').click();
await page.waitForTimeout(2500); // flyTo 1.6s
await page.screenshot({ path: `${OUT}/07-cn-mode.png` });

// 3. 点一个省（画面中心附近）
await page.mouse.click(650, 400);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/08-province.png` });

// 4. 返回世界
await page.getByText('← 返回世界').click();
await page.waitForTimeout(2000);
await page.screenshot({ path: `${OUT}/09-back-world.png` });

console.log('console errors:', JSON.stringify(errors.slice(0, 10)));
await browser.close();
