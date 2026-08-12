import { BASE as B, launch, reporter } from './_harness.mjs';

// 守住两件事：
//  1. 标注真的画出来了，且一个外部字体请求都不发；
//  2. 世界视角下「有攻略的国家显名、没攻略的不显」这条浮现策略成立。
//
// 背景：全站 271 个标注只有一个非汉字字符（圣赫勒拿…特里斯坦-达库尼亚 里的
// ASCII 连字符），却足以让 maplibre 去 fonts.openmaptiles.org 拉 0-255 那段。
// 那台服务器在本机 DNS 下解析到 Facebook 的 IP，证书对不上，请求失败，
// 一次失败把整个 symbol 排版卡死——237 个国名一个都不显示。
// 修法是样式里不写 glyphs，让所有字形走本地 TinySDF。
//
// 三个探针上的坑，都踩过：
//  - globe 投影下 queryRenderedFeatures 查 symbol 恒返回空，得先切 mercator；
//  - queryRenderedFeatures 不看 text-opacity，透明度 0 的标注照样在结果里
//    （它只是没上色，位置是占了的）。所以「显没显」只能量屏幕上的墨；
//  - 直接量一个裁块里的「墨量」也不行：海岸线和国界本身就是高对比边缘，
//    巴哈马那种碎岛能量到 0.12，利比里亚 0.49，跟有字没字毫无关系。
//    所以量的是「同一裁块在标注层开/关两帧之间的差异」——差出来的只可能是字。
const CROP = { w: 72, h: 22 }; // 覆盖一个 10px 中文标签（默认 text-anchor 居中）

const browser = await launch();
// reducedMotion 是为了让自转停下（rotate() 里 stillMotion.matches 直接短路）。
// 不停的话「开/关标注层两帧相减」整个方法就废了：两帧之间地球又转了几百毫秒，
// 差出来的全是位移过的海岸线，有字没字都能量到 0.1~0.3。
const p = await (
  await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
).newPage();

const fontReqs = [];
p.on('request', (r) => {
  const u = r.url();
  if (/openmaptiles\.org|\.pbf(\?|$)|fonts\.google|gstatic/.test(u)) fontReqs.push(u);
});

await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.evaluate(() => {
  window.__loadFired = false;
  const t = setInterval(() => {
    if (!window.__map) return;
    clearInterval(t);
    window.__map.on('load', () => (window.__loadFired = true));
    if (window.__map.loaded()) window.__loadFired = true;
  }, 50);
});
await p.waitForTimeout(14000);
const loadFired = await p.evaluate(() => window.__loadFired);
await p.screenshot({ path: 'shots/lbl-globe.png' });

// 切 mercator 才能查到 symbol
const goto = (zoom) =>
  p.evaluate(async (z) => {
    const m = window.__map;
    m.setProjection({ type: 'mercator' });
    m.setLayoutProperty('country-labels', 'visibility', 'visible');
    m.jumpTo({ center: [10, 25], zoom: z });
    // 死等 3.5 秒不够：符号排版要等瓦片到位，早查一步就少一截。
    // 实测同一份构建两次跑分别排下 60 和 92 个标注位，采样国家整批换人，
    // 后面按名字对齐 zoom 1.6 / 3.2 两轮的那步就落空了。
    // 所以等到 areTilesLoaded 连续两次为真再多给 1.2s 给排版。
    const t0 = Date.now();
    let settled = 0;
    while (Date.now() - t0 < 12000 && settled < 2) {
      await new Promise((r) => setTimeout(r, 300));
      settled = m.areTilesLoaded() ? settled + 1 : 0;
    }
    await new Promise((r) => setTimeout(r, 1200));
    return m.queryRenderedFeatures({ layers: ['country-labels'] }).map((f) => {
      const pt = m.project(f.geometry.coordinates);
      return {
        name: f.properties.nameZh,
        n: f.properties.guideCount || 0,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
      };
    });
  }, zoom);

// 拍两帧：标注层开、关。差集就是字。
const twoFrames = async (path) => {
  const on = (await p.screenshot({ path })).toString('base64');
  await p.evaluate(async () => {
    window.__map.setLayoutProperty('country-labels', 'visibility', 'none');
    await new Promise((r) => setTimeout(r, 900));
  });
  const off = (await p.screenshot()).toString('base64');
  await p.evaluate(() => window.__map.setLayoutProperty('country-labels', 'visibility', 'visible'));
  return { on, off };
};

// 把 PNG 丢回浏览器解码——它自带解码器，比在 node 里手写 PNG 反滤波省事得多
const inkDiff = (frames, boxes) =>
  p.evaluate(
    async ({ on, off, boxes, crop }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        cv.getContext('2d').drawImage(img, 0, 0);
        return cv.getContext('2d');
      };
      const a = await load(on);
      const b = await load(off);
      const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return boxes.map((box) => {
        const at = [box.x - crop.w / 2, box.y - crop.h / 2, crop.w, crop.h];
        const da = a.getImageData(...at).data;
        const db = b.getImageData(...at).data;
        let hit = 0;
        for (let i = 0; i < da.length; i += 4) if (Math.abs(lum(da, i) - lum(db, i)) > 18) hit++;
        return +(hit / (da.length / 4)).toFixed(3);
      });
    },
    { ...frames, boxes, crop: CROP },
  );

// ── zoom 1.6（默认世界视角）─────────────────────────────────────
const placed = await goto(1.6);
const inView = (l) => l.x > 90 && l.x < 1350 && l.y > 60 && l.y < 780;
const spread = (list) => {
  const out = [];
  for (const l of list) {
    if (out.every((o) => Math.abs(o.x - l.x) > 100 || Math.abs(o.y - l.y) > 40)) out.push(l);
    if (out.length === 5) break;
  }
  return out;
};
// 采「无攻略」样本时要躲开隔壁有攻略国家的标注：裁块 72×22 是以标注点为心的，
// 而一个 5 字国名在 10px 下就有 50px 宽，半宽 25px + 半裁块 36px = 61px 内都会
// 探进来。中非量到 0.006 就是这么来的——差出来的墨是邻居的字，不是它自己的。
// 反过来「有攻略」样本不用躲：邻居的字只会让墨更多，不会让断言假通过。
const CLEAR = { x: 90, y: 26 };
const clearOfVisible = (l) =>
  placed.every(
    (o) =>
      o.n === 0 || o === l || Math.abs(o.x - l.x) > CLEAR.x || Math.abs(o.y - l.y) > CLEAR.y,
  );
const withG = spread(placed.filter((l) => inView(l) && l.n > 0));
const noG = spread(placed.filter((l) => inView(l) && l.n === 0 && clearOfVisible(l)));

const ink = await inkDiff(await twoFrames('shots/lbl-z16.png'), [...withG, ...noG]);
const inkG = ink.slice(0, withG.length);
const inkN = ink.slice(withG.length);

// ── zoom 3.2：这时没攻略的也该浮现 ──────────────────────────────
// 优先量 1.6 那批里同名的（同一批国家两轮对照最干净），但放大后视野只剩一小块，
// 常常一个都对不上——那就在 3.2 的视野里现采一批无攻略的。
// 以前这里对不上就交出空数组，Math.min(...[]) === Infinity，报成一条假失败。
const placed3 = await goto(3.2);
const same = noG.map((l) => placed3.find((x) => x.name === l.name)).filter((x) => x && inView(x));
const zoomPick = same.length ? same : spread(placed3.filter((l) => inView(l) && l.n === 0));
const zoomedInk = zoomPick.length ? await inkDiff(await twoFrames('shots/lbl-z32.png'), zoomPick) : [];

const { ok, fails, done } = reporter();

console.log(`\nmap.load 事件：${loadFired ? '已触发' : '仍未触发'}`);
console.log(`mercator zoom 1.6 排下 ${placed.length} 个标注位`);
console.log(`有攻略 ${withG.map((l, i) => `${l.name}(${l.n})=${inkG[i]}`).join(' ')}`);
console.log(`无攻略 ${noG.map((l, i) => `${l.name}=${inkN[i]}`).join(' ')}`);
console.log(
  `放大到 3.2（${same.length ? '同一批' : '现采'}）${zoomPick.map((l, i) => `${l.name}=${zoomedInk[i]}`).join(' ')}\n`,
);

const lo = (a) => (a.length ? Math.min(...a) : NaN);
const hi = (a) => (a.length ? Math.max(...a) : NaN);

ok(fontReqs.length === 0, `零外部字体请求（实到 ${fontReqs.length}${fontReqs[0] ? '：' + fontReqs[0] : ''}）`);
ok(placed.length >= 20, `标注排上了（${placed.length} 个位）`);
ok(inkG.length >= 3 && inkG.every((v) => v > 0.04), `有攻略的国家世界视角看得见（最低 ${lo(inkG)}）`);
ok(inkN.length >= 3 && inkN.every((v) => v < 0.02), `无攻略的国家世界视角不显（最高 ${hi(inkN)}）`);
// 绝对阈值宽到 0.02 之后单靠它说明不了问题，再加一条相对的：
// 有字的墨量必须是没字的 3 倍以上。两条一起才卡住「浮现策略」这件事。
ok(lo(inkG) > 3 * hi(inkN), `两档拉得开（有 ${lo(inkG)} vs 无 ${hi(inkN)}）`);
ok(zoomedInk.length > 0 && zoomedInk.every((v) => v > 0.02), `放大到 3.2 后无攻略的也浮现（最低 ${lo(zoomedInk)}）`);

await browser.close();
done();
