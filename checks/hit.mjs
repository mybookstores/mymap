import { BASE as B, launch, reporter } from './_harness.mjs';

// 命中检测：点太空不能开出一个国家的抽屉。
//
// globe 投影下，地球之外的像素照样 unproject 出一个真经纬度——1440×900、中心
// 116°E 时左上角 (60,60) 给的是 21.9°E/31.7°N，落在利比亚境内。
// queryRenderedFeatures 在源坐标里判定，于是「点一下太空」会开出 90° 开外那个
// 国家的抽屉，光标在太空里划过也会把它点亮。线上跑 hint.mjs 时先冒出来的是
// 「点的确实是空处（抽屉没开）」失败，追下去才是这个。
//
// hitTest 开头那道 project(unproject(pt)) 就是修这个：球面上往返 0px、
// 刚出边缘 10~30px、画面四角 160~537px，放过 HIT_SLOP(8) 以内的。
// 这里守四件事：幻影点不响应（点击 + 悬停各一条）、球面上照旧响应、
// 守卫不误伤任何球面像素。
//
// 全程 reduced-motion：地球静止，坐标才可复算。
const HIT_SLOP = 8;

const browser = await launch();
const { ok, fails, done } = reporter();

const p = await (
  await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
).newPage();
await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(9000);

const drawer = () =>
  p.evaluate(() => {
    const a = document.querySelector('aside');
    return { open: a?.getAttribute('aria-hidden') === 'false', title: a?.querySelector('h2')?.textContent ?? '' };
  });
const tip = () =>
  p.evaluate(
    () => document.querySelector('div.pointer-events-none.absolute.z-20.rounded-lg')?.textContent ?? null,
  );
// 「有没有国家被点亮」只能逐要素问 feature-state；queryRenderedFeatures 查全视口
// 会随瓦片层级漏要素（见 hint.mjs 里那段），所以照样走源查询 + 按 id 去重。
const hovered = () =>
  p.evaluate(() => {
    const m = window.__map;
    const seen = new Set();
    const out = [];
    for (const f of m.querySourceFeatures('countries')) {
      if (f.id === undefined || seen.has(f.id)) continue;
      seen.add(f.id);
      if (m.getFeatureState({ source: 'countries', id: f.id })?.hover) out.push(f.properties.nameZh);
    }
    return out;
  });

// ── 扫一遍视口：哪些像素在球面上，哪些是「幻影」 ─────────────────
const scan = await p.evaluate((slop) => {
  const m = window.__map;
  const L = { layers: ['china-fill', 'countries-fill'] };
  const phantom = [];
  let onGlobe = 0;
  let maxRt = 0;
  for (let x = 20; x < 1440; x += 20)
    for (let y = 20; y < 900; y += 20) {
      const b = m.project(m.unproject([x, y]));
      const rt = Math.hypot(b.x - x, b.y - y);
      if (rt <= slop) {
        onGlobe++;
        if (rt > maxRt) maxRt = rt;
        continue;
      }
      const f = m.queryRenderedFeatures([x, y], L)[0];
      if (f) phantom.push({ x, y, name: f.properties.nameZh || f.properties.name, rt: Math.round(rt) });
    }
  const c = m.getCenter();
  return { center: [+c.lng.toFixed(1), +c.lat.toFixed(1)], onGlobe, maxRt: +maxRt.toFixed(1), phantom };
}, HIT_SLOP);

console.log(
  `中心 ${JSON.stringify(scan.center)}：3149 个采样点里 ${scan.onGlobe} 个在球面上（往返最大 ${scan.maxRt}px），` +
    `${scan.phantom.length} 个是太空但仍查得到国家`,
);
console.log('  幻影点举例：', JSON.stringify(scan.phantom.slice(0, 6)));
ok(scan.phantom.length > 0, `视口里确实存在幻影点（${scan.phantom.length} 个，否则这条测试是空转）`);
ok(
  scan.maxRt <= HIT_SLOP,
  `守卫不误伤球面像素（${scan.onGlobe} 个点往返最大 ${scan.maxRt}px ≤ ${HIT_SLOP}）`,
);

// ── 幻影点：悬停不点亮、点击不开抽屉 ────────────────────────────
const ph = scan.phantom[0];
await p.mouse.move(ph.x, ph.y);
await p.waitForTimeout(300);
const phTip = await tip();
const phHover = await hovered();
console.log(`移到幻影点 (${ph.x},${ph.y})（那里的幻影坐标在${ph.name}境内）：tooltip ${JSON.stringify(phTip)}，点亮 ${JSON.stringify(phHover)}`);
ok(phTip === null, `太空里不冒 tooltip（实到 ${JSON.stringify(phTip)}）`);
ok(phHover.length === 0, `太空里不点亮任何国家（实到 ${phHover.length} 个）`);

await p.mouse.click(ph.x, ph.y);
await p.waitForTimeout(500);
const phDrawer = await drawer();
ok(!phDrawer.open, `点太空不开抽屉（实到 ${JSON.stringify(phDrawer)}）`);

// ── 正控：球面上照旧能点、能悬停 ────────────────────────────────
const cn = await p.evaluate(() => {
  const { x, y } = window.__map.project([103, 35]);
  return { x: Math.round(x), y: Math.round(y) };
});
await p.mouse.move(cn.x, cn.y);
await p.waitForTimeout(300);
const cnTip = await tip();
ok(cnTip === '中国', `球面上悬停照旧出 tooltip（实到 ${JSON.stringify(cnTip)}）`);
await p.mouse.click(cn.x, cn.y);
await p.waitForTimeout(700);
const cnDrawer = await drawer();
ok(cnDrawer.open && cnDrawer.title === '中国', `球面上点击照旧开抽屉（实到 ${JSON.stringify(cnDrawer)}）`);

// 关掉抽屉，再验一个「靠着地球边缘但确实在球面上」的点——守卫的阈值就是按
// 这类点定的（边缘外一两像素仍算点中），别把地球的边圈变成死区。
await p.keyboard.press('Escape');
await p.waitForTimeout(600);
const limb = await p.evaluate((slop) => {
  const m = window.__map;
  const L = { layers: ['china-fill', 'countries-fill'] };
  const c = { x: 720, y: 450 };
  let best = null;
  for (let a = 0; a < 360; a += 3)
    for (let r = 200; r < 260; r += 1) {
      const x = Math.round(c.x + r * Math.cos((a * Math.PI) / 180));
      const y = Math.round(c.y + r * Math.sin((a * Math.PI) / 180));
      const b = m.project(m.unproject([x, y]));
      const rt = Math.hypot(b.x - x, b.y - y);
      if (rt > slop) continue;
      const f = m.queryRenderedFeatures([x, y], L)[0];
      if (f && (!best || r > best.r))
        best = { x, y, r, rt: +rt.toFixed(1), name: f.properties.nameZh || f.properties.name };
    }
  return best;
}, HIT_SLOP);
console.log(`最靠边缘还能命中的点：${JSON.stringify(limb)}`);
if (limb) {
  await p.mouse.click(limb.x, limb.y);
  await p.waitForTimeout(700);
  const d = await drawer();
  ok(d.open, `地球边圈没变成死区（点 ${limb.name}，离球心 ${limb.r}px，抽屉 ${JSON.stringify(d)}）`);
} else {
  ok(false, '没找到贴边缘的可命中点（探针本身失效）');
}

await p.close();
await browser.close();
done();
