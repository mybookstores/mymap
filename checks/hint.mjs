import { BASE as B, launch, reporter } from './_harness.mjs';

// 巡览辉光：闲置自转时，离视野中心最近的那个高攻略国家边界亮一圈弱辉光。
// 它替掉的是 M4 删掉的「攻略密度图例」——不用色卡解释深浅，地图自己点出内容在哪。
//
// 三件事要守住：
//  1. 闲置够久后有且仅有一个国家带 hint，且它确实是高攻略候选、确实在视野附近；
//  2. 一有人动（点一下）就退场，人一停下（1s）又回来——环境提示不该跟操作抢注意力，
//     但也不该因为误触就消失一整段；
//  3. reduced-motion 下不呼吸（取固定 0.30），提示还在，只是不动。
//
// hint 的取值藏在 countries-glow 的 line-opacity 表达式里：
// ['case', 选中, selVal, 悬停, 0.5, hint, hintVal, 0] → 第 6 项就是 hintVal。
const HINT_MIN = 3;

const browser = await launch();
const { ok, fails, done } = reporter();

const openPage = async (reduce) => {
  const p = await (
    await browser.newContext({
      viewport: { width: 1440, height: 900 },
      ...(reduce ? { reducedMotion: 'reduce' } : {}),
    })
  ).newPage();
  await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(12000); // 远超 IDLE_RESUME_MS(1s)，够自转走一段、hint 挑好几轮
  return p;
};

// 没有「列出所有 feature-state」的 API，只能把要素逐个问一遍。
//
// 用 querySourceFeatures 而不是 queryRenderedFeatures：后者查整个视口时会随瓦片
// 层级切换漏要素——自转过 lng≈114 时返回数从 68 跳到 104，菲律宾就从结果里消失了，
// 而它在自己的投影点上查得到、hint 也一直是 true。跟「globe 下查 symbol 层恒为空」
// 是同一类：全视口的 rendered 查询在这张图上不是可靠探针。
// 源查询按瓦片返回重复要素（620 条 / 237 国），所以要按 id 去重。
const hinted = (p) =>
  p.evaluate(() => {
    const m = window.__map;
    const seen = new Map();
    for (const f of m.querySourceFeatures('countries')) {
      if (f.id === undefined || seen.has(f.id)) continue;
      const st = m.getFeatureState({ source: 'countries', id: f.id });
      if (st?.hint) {
        seen.set(f.id, {
          id: f.id,
          name: f.properties.nameZh,
          iso: f.properties.overrideIso || f.properties.iso2,
          n: f.properties.guideCount || 0,
        });
      }
    }
    const c = m.getCenter();
    return { list: [...seen.values()], center: [+c.lng.toFixed(2), +c.lat.toFixed(2)] };
  });
const hintVal = (p) =>
  p.evaluate(() => {
    const e = window.__map.getPaintProperty('countries-glow', 'line-opacity');
    return Array.isArray(e) ? e[6] : null;
  });

// ── 正常动效 ────────────────────────────────────────────────────
const p1 = await openPage(false);
const h1 = await hinted(p1);
console.log(`\n闲置 12s，中心 ${JSON.stringify(h1.center)}，点亮 ${JSON.stringify(h1.list)}`);
ok(h1.list.length === 1, `有且仅有一个国家带 hint（实到 ${h1.list.length}）`);
ok(h1.list[0]?.n >= HINT_MIN, `点的是高攻略国家（${h1.list[0]?.name} ${h1.list[0]?.n} 篇）`);
ok(h1.list[0]?.iso !== 'CN', '不是中国（它被 china-fill 盖着，那版轮廓无九段线，亮出来是合规问题）');

const v1 = await hintVal(p1);
await p1.waitForTimeout(1200);
const v2 = await hintVal(p1);
console.log(`hintVal 两次采样 ${v1} → ${v2}`);
ok(v1 !== null && v1 >= 0.19 && v1 <= 0.41, `辉光在 0.20~0.40 之间（实到 ${v1}）`);
ok(v1 !== v2, '在呼吸（两次采样不同）');
await p1.screenshot({ path: 'shots/hint.png' });

// 点一下就退场，人停下又回来。这里要的是「纯粹有人在动」，所以必须点在空处——
// 写死坐标不行：地球一直在转，(200,200) 在 lng 120 附近命中的是埃及，
// 那就变成「抽屉开着」那条路了，测的东西完全不是这个。
//
// 判据也不能用 queryRenderedFeatures==0：太空里的像素照样 unproject 出真经纬度，
// 那里查得到国家（左上角在中心 116°E 时落在利比亚境内），于是这个搜索会挑中
// 一个「看着是太空、点下去开抽屉」的幻影点——线上就是这么挂的。
// 改用往返投影：project(unproject(pt)) 偏离越大越确定在球外（球面 0px，四角 500+px）。
// 幻影点本身现在由 hitTest 拦掉，见 hit.mjs。
const emptyPt = await p1.evaluate(() => {
  const m = window.__map;
  for (const [x, y] of [[60, 60], [1380, 60], [60, 840], [1380, 840], [720, 40]]) {
    const b = m.project(m.unproject([x, y]));
    if (Math.hypot(b.x - x, b.y - y) > 8) return { x, y };
  }
  return null;
});
ok(Boolean(emptyPt), `找到一个空处可点（${JSON.stringify(emptyPt)}）`);
await p1.mouse.click(emptyPt.x, emptyPt.y);
// 采样赶在 1s 之内：恢复延迟已经收到 1s，晚了就看见它又回来了（那是下一条断言）。
// 但也不能死等一个固定数：退场发生在下一个 RAF，线上瓦片解析把 RAF 挤稀，
// 原先固定等 400ms 量到「还亮着」——这条只在线上红过。改成在窗口内轮询到灭为止。
const t0 = Date.now();
let cleared = await hinted(p1);
while (cleared.list.length && Date.now() - t0 < 700) {
  await p1.waitForTimeout(50);
  cleared = await hinted(p1);
}
console.log(`点空处后 ${Date.now() - t0}ms 内退场：${cleared.list.length === 0}`);
const openedByClick = await p1.evaluate(
  () => document.querySelector('aside')?.getAttribute('aria-hidden') !== 'true',
);
ok(!openedByClick, '点的确实是空处（抽屉没开）');
ok(cleared.list.length === 0, `点一下后 hint 清空（实到 ${cleared.list.length}）`);
// 手停下来就该回来，不能因为误触就黑掉一整段
await p1.waitForTimeout(1600);
const back = await hinted(p1);
ok(back.list.length === 1, `手停 1.6s 后 hint 回来（实到 ${back.list.length}）`);

// 选中一个国家后也不该有 hint（抽屉开着，环境提示退场）
const selHint = await (async () => {
  const jp = await p1.evaluate(() => {
    const { x, y } = window.__map.project([138.3, 36.2]);
    return { x, y };
  });
  await p1.mouse.click(jp.x, jp.y);
  await p1.waitForTimeout(1500);
  return hinted(p1);
})();
ok(selHint.list.length === 0, `选中国家时不出 hint（实到 ${selHint.list.length}）`);

// 中国总览抽屉是特例：它刻意不设选中态（那版轮廓无九段线），所以 MapView 内部的
// selRef 是空的。恢复延迟从 8s 收到 1s 之后，这个洞就变成「抽屉开着地球照转、
// 辉光照亮」。等 2.5s（远超 1s）再看，两样都必须还是停的。
const cnDrawer = await (async () => {
  await p1.keyboard.press('Escape');
  await p1.waitForTimeout(1500);
  const cp = await p1.evaluate(() => {
    const { x, y } = window.__map.project([103, 35]);
    return { x, y };
  });
  await p1.mouse.click(cp.x, cp.y);
  await p1.waitForTimeout(1200);
  const title = await p1.evaluate(() => document.querySelector('aside h2')?.textContent ?? '');
  const lng0 = await p1.evaluate(() => window.__map.getCenter().lng);
  await p1.waitForTimeout(2500);
  const lng1 = await p1.evaluate(() => window.__map.getCenter().lng);
  return { title, drift: +Math.abs(lng1 - lng0).toFixed(3), hint: (await hinted(p1)).list.length };
})();
console.log(`中国总览抽屉：标题「${cnDrawer.title}」，2.5s 内经度漂移 ${cnDrawer.drift}°`);
ok(cnDrawer.title === '中国', `点到的是中国（实到「${cnDrawer.title}」）`);
ok(cnDrawer.drift === 0, `中国抽屉开着地球不转（漂移 ${cnDrawer.drift}°）`);
ok(cnDrawer.hint === 0, `中国抽屉开着不出 hint（实到 ${cnDrawer.hint}）`);
await p1.close();

// ── reduced-motion ──────────────────────────────────────────────
const p2 = await openPage(true);
const h2 = await hinted(p2);
const r1 = await hintVal(p2);
await p2.waitForTimeout(1200);
const r2 = await hintVal(p2);
console.log(`\n[reduce] 点亮 ${JSON.stringify(h2.list)}，hintVal ${r1} → ${r2}`);
ok(h2.list.length === 1, `不转也照样点一个（实到 ${h2.list.length}）`);
ok(r1 === 0.3 && r2 === 0.3, `reduced-motion 下固定 0.30 不呼吸（实到 ${r1} / ${r2}）`);

// feature-state 和 paint 值都对，不等于屏幕上真看得见——这一档只有 0.3 透明度、
// 画在 zoom 1.6 的小岛边上。所以照 lbl.mjs 那套：拍「亮着」和「灭掉」两帧相减，
// 差出来的只可能是这圈辉光。地球在 reduced-motion 下是静止的，两帧才可比。
const glowInk = await (async () => {
  const box = await p2.evaluate(({ id }) => {
    const m = window.__map;
    const f = m.queryRenderedFeatures({ layers: ['countries-fill'] }).find((x) => x.id === id);
    if (!f) return null;
    const pts = [];
    const walk = (g) => (typeof g[0] === 'number' ? pts.push(g) : g.forEach(walk));
    walk(f.geometry.coordinates);
    const xs = pts.map((c) => m.project(c).x);
    const ys = pts.map((c) => m.project(c).y);
    const pad = 12;
    return {
      x: Math.round(Math.min(...xs)) - pad,
      y: Math.round(Math.min(...ys)) - pad,
      w: Math.round(Math.max(...xs) - Math.min(...xs)) + pad * 2,
      h: Math.round(Math.max(...ys) - Math.min(...ys)) + pad * 2,
    };
  }, { id: h2.list[0].id });
  if (!box) return null;
  const on = (await p2.screenshot({ path: 'shots/hint-on.png' })).toString('base64');
  await p2.evaluate(({ id }) => {
    window.__map.setFeatureState({ source: 'countries', id }, { hint: false });
  }, { id: h2.list[0].id });
  await p2.waitForTimeout(600);
  const off = (await p2.screenshot()).toString('base64');
  return p2.evaluate(
    async ({ on, off, box }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(box.x, box.y, box.w, box.h).data;
      };
      const a = await load(on);
      const b = await load(off);
      const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let hit = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(lum(a, i) - lum(b, i)) > 4) hit++;
      return { px: hit, frac: +(hit / (a.length / 4)).toFixed(3), box };
    },
    { on, off, box },
  );
})();
console.log(`[reduce] 辉光墨量 ${JSON.stringify(glowInk)}`);
ok((glowInk?.px ?? 0) > 200, `辉光真的画到屏幕上了（差异像素 ${glowInk?.px ?? 0}）`);
await p2.close();

await browser.close();
done();
