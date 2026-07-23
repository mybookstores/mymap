// 视觉验证：首页 globe → 点击开抽屉 → 关抽屉 → 切 2D → 文章页 → 列表页
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = 'http://localhost:3111';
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

// 1. 首页 globe
await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(6000);
await page.screenshot({ path: `${OUT}/01-globe.png` });

// 2. 点击地球中部（亚洲一带）→ 抽屉
await page.mouse.click(720, 450);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/02-drawer.png` });

// 3. 关抽屉，切 2D
await page.getByLabel('关闭').click();
await page.waitForTimeout(600);
await page.getByTitle('切换 3D 地球 / 2D 平面').click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/03-flat.png` });

// 4. 文章页
await page.goto(BASE + '/guide/japan', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(2000);
await page.screenshot({ path: `${OUT}/04-article.png` });

// 5. 列表页
await page.goto(BASE + '/guides', { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: `${OUT}/05-guides.png` });

console.log('console errors:', JSON.stringify(errors.slice(0, 10), null, 1));
await browser.close();
