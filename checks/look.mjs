import { BASE as B, launch, reporter } from './_harness.mjs';

const THEMES = [
  ['graphite', '#0e0e10'],
  ['indigo', '#0f1218'],
  ['pine', '#0b0f0e'],
  ['paper', '#faf8f4'],
  ['frost', '#f7f8fa'],
  ['terracotta', '#fbf7f4'],
];
const DARK = new Set(['graphite', 'indigo', 'pine']);

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const { ok, fails, done } = reporter();

for (const [id, ocean] of THEMES) {
  await ctx.addInitScript(`localStorage.setItem('mymap-theme', ${JSON.stringify(id)})`);
  await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(12000);

  console.log(`\n── ${id} ──`);
  // 3. 地图真的跟着换了
  const bg = await p.evaluate(() => window.__map?.getPaintProperty('bg', 'background-color'));
  ok(String(bg).toLowerCase() === ocean, `bg = ${bg}（应 ${ocean}）`);
  ok((await p.evaluate(() => document.documentElement.dataset.theme)) === id, 'html[data-theme]');

  // 4. 明色主题下星野 canvas 不存在（maplibre 自己的 canvas 不算）
  const stars = await p.evaluate(() =>
    document.querySelectorAll('canvas:not(.maplibregl-canvas)').length);
  ok(DARK.has(id) ? stars === 1 : stars === 0, `星野 canvas ${stars}（暗=1 明=0）`);

  // 8. 首页除 sr-only 的 h1 外没有中文说明文字
  const words = await p.evaluate(() => {
    const bar = document.body.innerText.trim();
    return bar;
  });
  ok(!/已覆盖|攻略密度|图寻测绘台\n/.test(words), `无残留文案：${JSON.stringify(words.replace(/\n/g, '|'))}`);

  // 4b. 底部控件条文字对比度
  const contrast = await p.evaluate(() => {
    const lum = (c) => {
      const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => {
        v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const a = document.querySelector('a[href="/guides/"]');
    const l1 = lum(getComputedStyle(a).color);
    const l2 = lum(getComputedStyle(a.closest('div')).backgroundColor);
    return ((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
  });
  ok(Number(contrast) >= 4.5, `「全部攻略」对比度 ${contrast}:1`);

  await p.screenshot({ path: `shots/theme-${id}.png` });

  // 抽屉。硬编码像素会被自转带偏（闲置 8s 后每秒 0.72°），拿 project() 现算
  const jp = await p.evaluate(() => {
    const { x, y } = window.__map.project([138.3, 36.2]);
    return { x, y };
  });
  await p.mouse.click(jp.x, jp.y);
  await p.waitForTimeout(2200);
  const drawer = await p.evaluate(() => document.querySelector('aside h2')?.textContent);
  ok(Boolean(drawer), `抽屉：${drawer}`);
  await p.screenshot({ path: `shots/theme-${id}-drawer.png` });

  // 5. 辉光呼吸还在（选中后两次 line-opacity 不同）
  const rd = () => p.evaluate(() =>
    JSON.stringify(window.__map.getPaintProperty('countries-glow', 'line-opacity')));
  const g1 = await rd();
  await p.waitForTimeout(420);
  const g2 = await rd();
  ok(g1 !== g2, '选中辉光在呼吸');
}

// /guides 在明暗两端各看一眼
for (const id of ['graphite', 'frost']) {
  await ctx.addInitScript(`localStorage.setItem('mymap-theme', ${JSON.stringify(id)})`);
  await p.goto(B + '/guides/', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `shots/guides-${id}.png` });
  await p.goto(B + '/guide/japan/', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2000);
  await p.screenshot({ path: `shots/article-${id}.png` });
}

await browser.close();
done();
