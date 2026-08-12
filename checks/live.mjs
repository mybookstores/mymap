import { BASE as B, launch, reporter } from './_harness.mjs';

// 运行时切换：不刷新，直接点切换器，看地图的 paint 属性有没有跟着走。
// look.mjs 走的是「先写 localStorage 再刷新」——那条路是 makeStyle() 现建的样式，
// 和 repaint() 完全两套代码。少了这个脚本，「切了主题地图不动」这种事验不出来。
const CASES = [
  ['纸白', { bg: '#faf8f4', glow: '#9c3b28', label: '#3a342c' }],
  ['深松', { bg: '#0b0f0e', glow: '#c9a227', label: '#dbe4dc' }],
  ['霜白', { bg: '#f7f8fa', glow: '#14365e', label: '#26303c' }],
  ['赤陶', { bg: '#fbf7f4', glow: '#2f4858', label: '#3a2f27' }],
  ['靛蓝', { bg: '#0f1218', glow: '#dde5ef', label: '#d7e2ee' }],
  ['石墨', { bg: '#0e0e10', glow: '#e8a33d', label: '#e4e4e8' }],
];

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const { ok, fails, done } = reporter();

await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(12000);

const probe = () =>
  p.evaluate(() => {
    const m = window.__map;
    // 热力表达式是 ['case', …, ['interpolate', …]]，最后一档就是 ramp[4]
    const fill = m.getPaintProperty('countries-fill', 'fill-color');
    return {
      bg: String(m.getPaintProperty('bg', 'background-color')).toLowerCase(),
      glow: String(m.getPaintProperty('countries-glow', 'line-color')).toLowerCase(),
      label: String(m.getPaintProperty('country-labels', 'text-color')).toLowerCase(),
      rampTop: String(fill[fill.length - 1].at(-1)).toLowerCase(),
      nineDash: String(m.getPaintProperty('nine-dash-line', 'line-color')).toLowerCase(),
      theme: document.documentElement.dataset.theme,
    };
  });

// 选中一个国家，这样呼吸辉光那条 RAF 分支也在跑——它每 60ms 会重写
// countries-glow 的 line-opacity，别让它把刚换的颜色又覆盖回去
const jp = await p.evaluate(() => {
  const { x, y } = window.__map.project([138.3, 36.2]);
  return { x, y };
});
await p.mouse.click(jp.x, jp.y);
await p.waitForTimeout(1500);

// 选一项不会自动收起列表（临时件，没做这个）。所以每轮先看 aria-expanded，
// 已经开着就别再点按钮了——那一下是「收起」，接着找 option 必然超时
const openList = async () => {
  const btn = p.locator('button[aria-label^="切换配色"]');
  if ((await btn.getAttribute('aria-expanded')) !== 'true') {
    await btn.click();
    await p.waitForTimeout(250);
  }
};

for (const [name, want] of CASES) {
  await openList();
  await p.locator('button[role="option"]', { hasText: name }).click();
  // 常量属性（海洋 / 九段线 / 标注）是立即的，但热力填充是 data-driven 表达式，
  // maplibre 要把它推回 worker 重灌顶点属性，单独量过：常量属性（海洋、九段线、
  // 标注色）是立即的，热力填充要等一趟 worker，实测 ~1s 才上屏。
  // 早于这个时间截图，拍到的是「海变了陆地没变」的中间态。
  await p.waitForTimeout(2500);
  const got = await probe();
  console.log(`\n── ${name} ──`);
  ok(got.bg === want.bg, `海洋 ${got.bg}（应 ${want.bg}）`);
  ok(got.glow === want.glow, `辉光 ${got.glow}（应 ${want.glow}）`);
  ok(got.label === want.label, `标注 ${got.label}（应 ${want.label}）`);
  ok(got.rampTop !== '#9a9aa6' || name === '石墨', `热力顶档 ${got.rampTop} 已换`);
  ok(got.nineDash !== '#a8a8b4' || name === '石墨', `九段线 ${got.nineDash} 已换`);
  await p.screenshot({ path: `shots/live-${name}.png` });
}

await browser.close();
done();
