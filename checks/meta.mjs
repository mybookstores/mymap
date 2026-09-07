import { BASE as B, isBeaconNoise, launch, reporter } from './_harness.mjs';

/**
 * /meta 特征反查 + 首页的特征筛选态。
 *
 * 这一套的判据全部来自 `/data/features.json`，脚本自己拉一份对着数——页面上写的
 * 「84 个地区」不能只是「看起来像个数」，它必须等于产物里那个维度的地区数。同理，
 * 「在地图上点亮这 84 个地区」点下去，地图上真正带 match 的要素也得数得清：
 * 84 个里有 1 个（留尼汪）在这版 50m 边界里没有面要素，所以是 83，页面必须自己
 * 把这个差额说出来，而不是让人数着屏幕上的颜色对不上账。
 *
 * 六类只在运行期才暴露的错，这里各有一条断言接着：
 *   · 维度导航是构建期渲染的，客户端 fetch 挂了也该看得见 → 直接对 HTML 源文本断言
 *   · 证据里的「原文」链接与产物里的 slug/anchor 不一致 → 逐条比对 href 集合
 *   · ?d= / ?c= / ?v= 与前进后退（pushState + popstate）走岔
 *   · 取值那一层没收窄：`?feat=curb:黑白相间` 亮的还是整维那批（等于取值条白点）
 *   · 筛选态忘了停巡览辉光 → 两层辉光打架（hint.mjs 那 10 条会跟着红）
 *   · 筛选着切主题，repaint 把填色换回热力图 → 命中的地区当场消失在同色陆地里
 */

const browser = await launch();
const { ok, fails, done } = reporter();

// ── 判据：产物自己 ───────────────────────────────────────────────────────
const F = await (await fetch(B + '/data/features.json')).json();
const labels = await (await fetch(B + '/geo/countries-labels.geojson')).json();
const onMap = new Set(labels.features.map((f) => String(f.properties.iso2)));
/**
 * 要素 id 这边自己算一份。
 *
 * 不用 querySourceFeatures 数「谁带 match」：geojson 源只在当前视口的瓦片里有要素，
 * 球面 zoom 1.6 只看得见一个半球——实测同一张图上它返回 73 个而不是 83 个，页面
 * 一点问题都没有，探针自己在骗人。所以照 MapView 的办法（iso2 → 要素 id，重复的
 * 取第一个）把 241 个 id 全列出来，再逐个 getFeatureState，与瓦片无关。
 */
const topo = await (await fetch(B + '/geo/countries.topo.json')).json();
const isoId = new Map();
for (const g of topo.objects.countries.geometries) {
  const iso = g.properties?.iso2;
  if (iso && g.id !== undefined && !isoId.has(String(iso))) isoId.set(String(iso), g.id);
}
const provinces = await (await fetch(B + '/geo/china-provinces.geojson')).json();
/** 全部可点亮的要素（国家 + 省份），逐个问 feature-state 就能数清筛选态 */
const ALL = [
  ...[...isoId.values()].map((id) => ['countries', id]),
  ...provinces.features.map((f) => ['china', String(f.properties.adcode)]),
];
const COUNTRY_IDS = [...isoId.values()];
/** 一批地区码里能点亮几个：有面要素的那些（省份 adcode 走 china 源） */
const canLightCodes = (codes) =>
  codes.filter((c) => isoId.has(c) || provinces.features.some((f) => String(f.properties.adcode) === c))
    .length;
const canLight = (d) => canLightCodes(d.regions);
const dimOf = (id) => F.dims.find((d) => d.id === id);
/** 覆盖最广的那个维度：/meta 落地默认给它，也是筛选态那一套的样本 */
const TOP = F.dims.reduce((a, b) => (b.regions.length > a.regions.length ? b : a));
const TOP_ON_MAP = TOP.regions.filter((c) => onMap.has(c)).length;
/** 21 个地区一个不缺的维度：用来验「不缺就不该多写一行差额」 */
const FULL = F.dims.find((d) => d.regions.length > 8 && d.regions.every((c) => onMap.has(c)));
/**
 * 取值样本：受控取值里覆盖最广、但**比整维窄**的那个。窄这一条是判据的要害——
 * 取值等于整维的话，「收到取值上」点亮的还是同一批地区，断言等于什么都没验。
 */
const valuesOf = (d) => {
  const byV = new Map();
  for (const c of d.claims)
    for (const v of c.v ?? []) {
      if (!byV.has(v)) byV.set(v, new Set());
      byV.get(v).add(c.c);
    }
  return byV;
};
const VALS = F.dims.flatMap((d) =>
  [...valuesOf(d)]
    .filter(([, codes]) => codes.size < d.regions.length)
    .map(([v, codes]) => ({ d, v, regions: [...codes].sort() })),
);
const V = VALS.reduce((a, b) => (b.regions.length > a.regions.length ? b : a));
const V_ON_MAP = canLightCodes(V.regions);
/** 取值最多的维度：用来验取值条截断时把「还有 N 个」如实写出来 */
const MANYV = F.dims.reduce((a, b) => (valuesOf(b).size > valuesOf(a).size ? b : a));
console.log(
  `产物：${F.counts.dims} 维 / ${F.counts.claims} 条断言 / ${F.counts.regions} 个地区 / ${F.counts.links} 条关系\n` +
    `样本：${TOP.id} ${TOP.name} ${TOP.regions.length} 个地区（地图上 ${TOP_ON_MAP}）、` +
    `${FULL.id} ${FULL.name} ${FULL.regions.length} 个（一个不缺）、` +
    `取值 ${V.d.id}:${V.v} ${V.regions.length} 个（整维 ${V.d.regions.length}，地图上 ${V_ON_MAP}）、` +
    `${MANYV.id} 有 ${valuesOf(MANYV).size} 个取值`,
);

// ── 1. 不带 JS 也看得见这站标了些什么（导航在构建期进 HTML） ─────────────
const html = await (await fetch(B + '/meta/')).text();
const missDim = F.dims.filter((d) => !html.includes(`data-dim="${d.id}"`)).map((d) => d.id);
const missFam = Object.values(F.families).filter((n) => !html.includes(n));
ok(missDim.length === 0, `${F.counts.dims} 个维度的导航都在静态 HTML 里（缺 ${missDim.join(',') || '无'}）`);
ok(missFam.length === 0, `七个家族的中文名都在（缺 ${missFam.join(',') || '无'}）`);
// React 在 {表达式} 和紧跟的文字之间插一个 <!-- --> 注释节点，源码里是
// `401<!-- --> 条断言`——按字面找必然扑空，页面其实一点问题都没有
ok(
  new RegExp(`${F.counts.claims}(<!-- -->)?\\s*条断言`).test(html),
  `页头的断言数与产物一致（${F.counts.claims}）`,
);

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => m.type() === 'error' && !isBeaconNoise(m) && errs.push('console: ' + m.text()));
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));

// ── 2. 落地默认给覆盖最广的维度 ─────────────────────────────────────────
await p.goto(B + '/meta/', { waitUntil: 'domcontentloaded' });
const sec = p.locator('[data-meta="dim"]');
await sec.waitFor();
ok(
  (await sec.getAttribute('data-meta-dim')) === TOP.id,
  `落地是覆盖最广的 ${TOP.name}（实到 ${await sec.getAttribute('data-meta-dim')}）`,
);
ok(
  (await p.locator('[data-meta-n]').innerText()).trim() === String(TOP.regions.length),
  `写着 ${TOP.regions.length} 个地区`,
);
ok(
  (await p.locator(`button[data-dim="${TOP.id}"]`).getAttribute('aria-pressed')) === 'true',
  '导航里对应那枚胶囊是按下态',
);
ok(
  (await p.locator('[data-meta-map]').getAttribute('href')) === `/?feat=${TOP.id}`,
  `「在地图上点亮」指向 /?feat=${TOP.id}`,
);

// ── 3. ?d= 直达，证据逐条对得上产物 ─────────────────────────────────────
const D = dimOf(FULL.id);
await p.goto(B + `/meta/?d=${D.id}`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-meta-dim="${D.id}"]`).waitFor();
// 证据本体是客户端 fetch 的，等第一张地区卡片出来再数
await p.locator('[data-region-card]').first().waitFor({ timeout: 20000 });
const cards = await p.locator('[data-region-card]').evaluateAll((els) => els.map((e) => e.dataset.code));
ok(
  cards.length === D.regions.length && cards.every((c) => D.regions.includes(c)),
  `${D.name} 列出 ${cards.length} 个地区（产物 ${D.regions.length}）`,
);
// hash 里是中文锚点，浏览器给的是百分号转义的，产物里是原文——要比就得先解回来
const evs = await p
  .locator('[data-ev]')
  .evaluateAll((els) => els.map((e) => new URL(e.href).pathname + decodeURIComponent(e.hash)));
const want = D.claims.filter((c) => c.src).map((c) => `/guide/${c.src.slug}/#${c.src.anchor}`);
const evBad = evs.filter((h) => !want.includes(h));
ok(evs.length === want.length, `${evs.length} 条证据都带「原文」链接（产物 ${want.length} 条）`);
ok(evBad.length === 0, `每条 href 都与产物的 slug/anchor 一致（不符 ${evBad.slice(0, 2).join(' ')}）`);
// 锚点在构建期断言过一定跳得中，这里抽一条真的跳过去看落点
const one = evs[0];
await p.goto(B + one, { waitUntil: 'domcontentloaded' });
const anchorHit = await p.evaluate(() => {
  const id = decodeURIComponent(location.hash.slice(1));
  return Boolean(document.getElementById(id));
});
ok(anchorHit, `抽一条证据链接跳过去，锚点在文档里（${decodeURIComponent(one)}）`);

// ── 4. 点地区卡片换视图，后退回得来（pushState + popstate） ──────────────
await p.goto(B + `/meta/?d=${D.id}`, { waitUntil: 'domcontentloaded' });
await p.locator('[data-region-card]').first().waitFor({ timeout: 20000 });
const jump = cards[0];
await p.locator(`[data-region-card][data-code="${jump}"]`).click();
await p.locator(`[data-meta-region="${jump}"]`).waitFor();
ok(new URL(p.url()).search === `?c=${jump}`, `点地区卡片写回 ?c=${jump}（实到 ${new URL(p.url()).search}）`);
await p.goBack();
await p.locator(`[data-meta-dim="${D.id}"]`).waitFor();
ok(true, '后退回到维度视图（popstate 也读 URL）');

// ── 5. 地区画像：它有哪些维度 + 作者写下的相似/易混 ──────────────────────
// 期望值这边独立算一遍：关系是无向的（from/to 谁在前面取决于句子出现在哪篇文档里），
// 两头都要能查到——读乌克兰那篇要看见俄罗斯，反过来也一样
const nbr = new Map();
for (const l of F.links)
  for (const t of l.to)
    for (const [a, b] of [[l.from, t], [t, l.from]]) {
      if (a === b || !F.regions[b]) continue;
      if (!nbr.has(a)) nbr.set(a, new Set());
      nbr.get(a).add(b);
    }
const dimsOfRegion = (code) => F.dims.filter((d) => d.claims.some((c) => c.c === code));
const PROFILE = Object.keys(F.regions).reduce((a, c) =>
  dimsOfRegion(c).length > dimsOfRegion(a).length ? c : a,
);
const wantDims = dimsOfRegion(PROFILE);
await p.goto(B + `/meta/?c=${PROFILE}`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-meta-region="${PROFILE}"]`).waitFor();
await p.locator('[data-dim-link]').first().waitFor({ timeout: 20000 });
const mine = await p.locator('[data-dim-link]').evaluateAll((els) => els.map((e) => e.dataset.code));
console.log(`\n${F.regions[PROFILE].name}：${mine.length} 个维度，${nbr.get(PROFILE)?.size ?? 0} 个相关地区`);
ok(
  mine.length === wantDims.length && mine.every((id) => wantDims.some((d) => d.id === id)),
  `${F.regions[PROFILE].name} 列出 ${mine.length} 个维度（产物 ${wantDims.length}）`,
);
ok(
  (await p.locator(`[data-meta-region="${PROFILE}"] [data-meta-n]`).innerText()).trim() ===
    String(wantDims.length),
  `「N 个维度有断言」写的是 ${wantDims.length}`,
);
const rel = await p.locator('[data-meta-rel] li').count();
ok(rel === (nbr.get(PROFILE)?.size ?? 0), `相似/易混列出 ${rel} 个（脚本自己数的是 ${nbr.get(PROFILE)?.size ?? 0}）`);
// 分组按关系类型分三段，段上的 data-meta-rel-group 等于 KIND_LABEL 的 key。
// 探针不用再钻到 li 里去看 span——版面改了选择器就跟着挂，关系类型写在了
// 分组 div 上更直白。
const relLabels = await p.locator('[data-meta-rel-group]').evaluateAll((els) =>
  [...new Set(els.map((e) => e.dataset.metaRelGroup))],
);
ok(
  relLabels.every((k) => ['confusable', 'similar', 'same'].includes(k)) &&
    (relLabels.includes('confusable') || relLabels.includes('similar') || relLabels.includes('same')),
  `关系类型只分 confusable / similar / same 三段（实到 ${relLabels.join('/')}）`,
);
// 点其中一个相关地区，跳到它自己的画像
const relFirst = await p.locator('[data-meta-rel] li button').first().innerText();
await p.locator('[data-meta-rel] li button').first().click();
await p.locator('[data-meta="region"]').waitFor();
const nowCode = await p.locator('[data-meta="region"]').getAttribute('data-meta-region');
ok(
  F.regions[nowCode]?.name === relFirst.split('\n')[0].trim(),
  `点相关地区走到它的画像（${relFirst.split('\n')[0].trim()} → ${nowCode}）`,
);

// ── 5b. 「共同点最多的地区」：算出来的那一节，数字必须能独立复算 ───────────
// 这一节唯一的风险就是「看起来很像对的」：屏幕上写着「智利 3 个取值 · 3 维」，
// 谁也不会去核。所以这里把 (维度,取值)→地区 从产物里重算一遍，逐行对——
// 三条规则一起验：跳过 source='fact'（行驶方向那批常识人人都有，算它等于没算）、
// 中国↔它自己的省份不算（省在国里面）、上一节列过的地区不再出现。
await p.goto(B + `/meta/?c=${PROFILE}`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-meta-region="${PROFILE}"]`).waitFor();
await p.locator('[data-meta-rel]').waitFor({ timeout: 20000 });

const pairs = new Map(); // "地区" → Map(对方 → {值, 维})
F.dims.forEach((d, di) => {
  const codesOf = new Map();
  for (const c of d.claims) {
    if (c.source === 'fact') continue;
    for (const v of c.v ?? []) codesOf.set(v, (codesOf.get(v) ?? new Set()).add(c.c));
  }
  for (const codes of codesOf.values()) {
    const list = [...codes];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i], list[j]];
        const prov = (x) => F.regions[x]?.kind === 'province';
        if ((a === 'CN' && prov(b)) || (b === 'CN' && prov(a))) continue;
        for (const [x, y] of [[a, b], [b, a]]) {
          if (!pairs.has(x)) pairs.set(x, new Map());
          const cur = pairs.get(x).get(y) ?? { n: 0, dims: new Set() };
          cur.n++;
          cur.dims.add(di);
          pairs.get(x).set(y, cur);
        }
      }
  }
});
// 复算只算「有资格上榜的全集」，不复算前六名：n 与维数并列时（美国有七八个地区
// 都是「2 个取值 / 2 维」）排序还看第三档——谁自己标得少谁在前。把那一档也抄一遍
// 就是把实现复制到探针里，抄错了两边一起错，等于没验。所以这里验的是：屏幕上每
// 一行都真的在全集里、数字对得上、且按 (取值数, 维数) 降序——名次并列的那几个
// 谁上榜不管。
const eligible = [...(pairs.get(PROFILE) ?? new Map())].filter(
  ([code, v]) => v.n >= 2 && F.regions[code] && !nbr.get(PROFILE)?.has(code),
);
const gotShared = await p.locator('[data-meta-shared] li button').evaluateAll((els) =>
  els.map((e) => ({
    code: e.dataset.sharedCode,
    n: Number(e.dataset.sharedN),
    label: e.dataset.sharedLabel ?? '',
  })),
);
console.log(
  `\n${F.regions[PROFILE].name}「共同点最多」${gotShared.length} 条：` +
    gotShared.map((g) => `${F.regions[g.code]?.name}/${g.label}`).join(' '),
);
const wantMap = new Map(eligible);
ok(
  gotShared.length === Math.min(6, eligible.length),
  `列出 ${gotShared.length} 条（够上榜的共 ${eligible.length} 个，一次最多 6 个）`,
);
ok(
  gotShared.every((g) => wantMap.has(g.code) && wantMap.get(g.code).n === g.n && g.n >= 2),
  `每条的取值个数与复算一致、且都 ≥2（${gotShared.map((g) => `${g.code}:${g.n}`).join(' ')}）`,
);
ok(
  gotShared.every(
    (g) => g.label === `${wantMap.get(g.code)?.n} 个取值 · ${wantMap.get(g.code)?.dims.size} 维`,
  ),
  `徽标上的「N 个取值 · M 维」也对得上（实到 ${gotShared[0]?.label}）`,
);
ok(
  gotShared.every((g, i) => {
    if (i === 0) return true;
    const a = wantMap.get(gotShared[i - 1].code);
    const b = wantMap.get(g.code);
    return a.n > b.n || (a.n === b.n && a.dims.size >= b.dims.size);
  }),
  `按 (取值数, 维数) 降序（实到 ${gotShared.map((g) => `${g.n}/${wantMap.get(g.code)?.dims.size}`).join(' ')}）`,
);
ok(
  gotShared.every((g) => !nbr.get(PROFILE)?.has(g.code)),
  '上一节（作者写下的参照）列过的地区不在这节里重复出现',
);
// 截掉的条数写在明面上：11 个够上榜、只列 6 个，那 5 个不能当没有过
const moreShared = Number(
  (await p
    .locator('[data-meta-shared] [data-shared-more]')
    .first()
    .getAttribute('data-shared-more')) ?? 0,
);
ok(
  moreShared === eligible.length - gotShared.length,
  `明说「另有 ${moreShared} 个也撞上两个以上」（复算 ${eligible.length - gotShared.length}）`,
);
// 反过来也要成立：共同点是对称的。但 SHARED_MAX=6 截断了双方列表——
// US↔TR 撞 5 个值、5 维，TR 跟更多国家撞得多，US 排在 TR 第 7 位就不进前 6。
// 所以遍历 US shared 前 6，挑第一个真的把 US 列在前 6 的国家。
// 数据扩量后撞 ≥2 值的国家变多（US 现在有 36 个够上榜的），前 6 个全是对称
// 同档（5/5 或 5/4），逐个 goto 验证会让探针跑 36 次。改成：先看前 6 里有没
// 有回环的，没有就把候选扩到前 12，再没有就把所有够上榜的都过一遍——总有一
// 个对称层会让 US 出现（前 6 名次并列越多，US 就越靠后）。
const SHARED_PROBE_LIMIT = Math.max(12, eligible.length);
let backPick = null;
const probeSeq = [...gotShared, ...eligible.map(([code, v]) => ({ code, n: v.n, label: '' }))]
  .filter((g, i, a) => a.findIndex((x) => x.code === g.code) === i)
  .slice(0, SHARED_PROBE_LIMIT);
for (const g of probeSeq) {
  await p.goto(B + `/meta/?c=${g.code}`, { waitUntil: 'domcontentloaded' });
  await p.locator(`[data-meta-region="${g.code}"]`).waitFor();
  await p.locator('[data-meta-shared]').waitFor({ timeout: 20000 });
  if (
    (await p.locator(`[data-meta-shared] [data-shared-code="${PROFILE}"]`).count()) === 1
  ) {
    backPick = g;
    break;
  }
}
ok(
  backPick !== null,
  `${F.regions[PROFILE].name}「共同点最多」前 6 里至少有一个把自己列了回来` +
    `（最浅一例 ${backPick ? `是 ${F.regions[backPick.code]?.name}（${backPick.label || `${wantMap.get(backPick.code)?.n}/${wantMap.get(backPick.code)?.dims.size}`}）` : `前 ${SHARED_PROBE_LIMIT} 个里无一满足`}）`,
);
await p.goto(B + `/meta/?c=${PROFILE}`, { waitUntil: 'domcontentloaded' });

// ── 6. 只被别人参照过、自己一条断言都没有的地区 ──────────────────────────
const BARE = Object.keys(F.regions).find(
  (c) => dimsOfRegion(c).length === 0 && (nbr.get(c)?.size ?? 0) > 0 && F.regions[c].guides > 0,
);
await p.goto(B + `/meta/?c=${BARE}`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-meta-region="${BARE}"]`).waitFor();
await p.locator('text=这个地区还没有标注过的特征').waitFor({ timeout: 20000 });
ok(true, `${F.regions[BARE].name} 直说「还没有标注过」，不装作没有特征`);
ok(
  await p.locator(`[data-meta-region="${BARE}"] a[href^="/guide/"]`).first().isVisible(),
  '它有攻略，所以照样给「读它的攻略」的出口',
);

// ── 7. 按地区搜：搜不到也要说清这份数据里有多少个 ────────────────────────
await p.locator('#meta-pick').fill(F.regions[PROFILE].name);
await p.locator(`[data-pick="${PROFILE}"]`).click();
await p.locator(`[data-meta-region="${PROFILE}"]`).waitFor();
ok(true, `按地区搜「${F.regions[PROFILE].name}」点进去落到它的画像`);
await p.locator('#meta-pick').fill('图寻国');
await p.waitForTimeout(200);
ok(
  (await p.locator('#meta-pick ~ div p').innerText()).includes(String(F.counts.regions)),
  `搜不到时报出「这 ${F.counts.regions} 个有特征数据的地区里没有它」`,
);
await p.screenshot({ path: 'shots/meta.png' });

// ── 8. 「在地图上点亮」真的落到首页筛选态 ────────────────────────────────
await p.goto(B + `/meta/?d=${TOP.id}`, { waitUntil: 'domcontentloaded' });
await p.locator('[data-meta-map]').click();
await p.waitForURL(new RegExp(`\\?feat=${TOP.id}$`), { timeout: 15000 });
const chip = p.locator(`[data-feat-chip="${TOP.id}"]`);
await chip.waitFor({ timeout: 20000 });
ok(true, `点「在地图上点亮」落到首页并进筛选态（${new URL(p.url()).search}）`);
ok(
  (await p.locator('[data-feat-n]').innerText()).trim() === `${TOP.regions.length} 个地区`,
  `胶囊写着 ${TOP.regions.length} 个地区`,
);
ok(
  (await p.locator('[data-feat-onmap]').innerText()).trim() === `地图上 ${TOP_ON_MAP}`,
  `如实交代差额：地图上 ${TOP_ON_MAP}（数据 ${TOP.regions.length}）`,
);
ok(
  (await p.locator(`[data-feat-chip="${TOP.id}"] a`).getAttribute('href')) === `/meta/?d=${TOP.id}`,
  '「看证据」回到 /meta 的同一个维度',
);

// ── 9. 地图那一层：match 的要素数、国名过滤、辉光退场 ────────────────────
await p.goto(B + `/?feat=${TOP.id}&debug`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-feat-chip="${TOP.id}"]`).waitFor({ timeout: 20000 });
await p.waitForTimeout(12000); // 远超 IDLE_RESUME_MS，巡览辉光该挑好几轮了

// feature-state 没有「全部列出」的 API，只能拿着 id 逐个问——id 全集是脚本从
// countries.topo.json / china-provinces.geojson 里算的（见文件头），所以这里数出来的
// 数与当前视口、瓦片层级、自转到哪儿全都无关。
const mapState = () =>
  p.evaluate(
    ([all, countryIds]) => {
      const m = window.__map;
      let match = 0;
      for (const [src, id] of all) if (m.getFeatureState({ source: src, id })?.match) match++;
      let hint = 0;
      for (const id of countryIds) if (m.getFeatureState({ source: 'countries', id })?.hint) hint++;
      const fill = m.getPaintProperty('countries-fill', 'fill-color');
      const filter = m.getFilter('country-labels');
      return {
        match,
        hint,
        // 热力表达式最后一档是 ['interpolate', …]，筛选态那支最后一档是基准陆地色
        fill: Array.isArray(fill[fill.length - 1]) ? 'heat' : 'match',
        filtered: Array.isArray(filter) ? filter[2]?.[1]?.length ?? -1 : null,
        labelStops: m.getPaintProperty('country-labels', 'text-opacity').length,
      };
    },
    [ALL, COUNTRY_IDS],
  );
/**
 * highlight() 要等 iso2→要素 id 那张表建好才落得下去，而 mapReady 比它早（表是
 * 异步 fetch 的）——所以给个上限轮询，别拿「还没落」当「点亮数不对」。
 */
const settle = async (want, ms = 10000) => {
  const t = Date.now();
  let s = await mapState();
  while (s.match !== want && Date.now() - t < ms) {
    await p.waitForTimeout(200);
    s = await mapState();
  }
  return s;
};
const s1 = await settle(TOP_ON_MAP);
console.log(`\n筛选态：${JSON.stringify(s1)}`);
// 顺手把「标注点是照面要素生成的」这条也钉住：两边各自数出来的应该一样多
ok(canLight(TOP) === TOP_ON_MAP, `能点亮的面要素数与标注点一致（${canLight(TOP)} / ${TOP_ON_MAP}）`);
ok(s1.match === TOP_ON_MAP, `地图上 ${s1.match} 个要素带 match（应 ${TOP_ON_MAP}）`);
ok(s1.fill === 'match', '填色换成了二值表达式（不再拿热力深浅说篇数）');
ok(s1.filtered === TOP.regions.length, `国名只留命中的那批（filter 里 ${s1.filtered} 个码）`);
ok(s1.labelStops === 7, `国名透明度换成不看 guideCount 的那支（${s1.labelStops} 档）`);
ok(s1.hint === 0, `筛选态下巡览辉光退场（实到 ${s1.hint} 个）`);

// 筛选着切主题：repaint 必须知道自己正在筛选态，否则填色被换回热力图，
// 命中的地区当场消失在一片同色的陆地里，而 feature-state 明明还在
await p.locator('button[aria-label^="切换配色"]').click();
await p.waitForTimeout(250);
await p.locator('button[role="option"]', { hasText: '深松' }).click();
await p.waitForTimeout(2500);
const s2 = await mapState();
ok(s2.fill === 'match' && s2.match === TOP_ON_MAP, `切主题后筛选态还在（${s2.fill} / ${s2.match} 个）`);
await p.screenshot({ path: 'shots/meta-filter.png' });

// ── 10. 清除：回常态，辉光回来 ───────────────────────────────────────────
await p.locator('[data-feat-clear]').click();
await p.waitForTimeout(1500);
const s3 = await settle(0, 4000);
ok((await p.locator('[data-feat-chip]').count()) === 0, '胶囊收走了');
ok(s3.match === 0 && s3.fill === 'heat', `match 全摘掉、填色回热力图（${s3.match} / ${s3.fill}）`);
ok(s3.filtered === null && s3.labelStops === 11, '国名过滤撤掉、透明度回常态那支');
const t0 = Date.now();
let back = s3.hint;
while (!back && Date.now() - t0 < 4000) {
  await p.waitForTimeout(200);
  back = (await mapState()).hint;
}
ok(back === 1, `退出筛选 ${Date.now() - t0}ms 后巡览辉光回来（实到 ${back} 个）`);

// ── 11. 一个不缺的维度：不该多写那行差额 ─────────────────────────────────
await p.goto(B + `/?feat=${FULL.id}&debug`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-feat-chip="${FULL.id}"]`).waitFor({ timeout: 20000 });
const s4 = await settle(canLight(FULL));
ok(s4.match === FULL.regions.length, `${FULL.name} ${s4.match} 个全点亮（应 ${FULL.regions.length}）`);
ok((await p.locator('[data-feat-onmap]').count()) === 0, '一个不缺时不写「地图上 N」这行');

// ── 12. 认不出的维度当没写这个参数 ───────────────────────────────────────
await p.goto(B + '/?feat=no-such-dim&debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(4000);
ok((await p.locator('[data-feat-chip]').count()) === 0, '?feat= 给个认不出的 id，不进筛选态也不报错');
ok((await mapState()).fill === 'heat', '地图仍是常态热力图');

// ── 13. 收到取值上：取值条 → 只亮这个取值命中的地区 ──────────────────────
// 「一个特征 → 哪些地区也有」问到底是这一层：整维的「围墙与栅栏」23 个地区说明
// 不了什么，收到「木栅栏」上才是一份能用的候选名单。
await p.goto(B + `/meta/?d=${MANYV.id}`, { waitUntil: 'domcontentloaded' });
await p.locator('[data-meta-values]').waitFor({ timeout: 20000 });
const allV = valuesOf(MANYV);
const chips = await p
  .locator('[data-meta-values] button[data-meta-value]')
  .evaluateAll((els) => els.map((e) => e.dataset.metaValue).filter(Boolean));
const chipBad = chips.filter((v) => !allV.has(v));
ok(chipBad.length === 0, `取值条上每个取值都在产物里（不符 ${chipBad.join(',') || '无'}）`);
// 截断了就得把截掉几个写出来：默默少列几个，看起来就像那些取值不存在
const moreTxt = await p.locator('[data-meta-values] span.self-center').count()
  ? await p.locator('[data-meta-values] span.self-center').innerText()
  : '';
const more = Number(moreTxt.match(/\d+/)?.[0] ?? 0);
ok(
  chips.length + more === allV.size,
  `列出 ${chips.length} 个 + 明说还有 ${more} 个 = 产物的 ${allV.size} 个取值`,
);

await p.goto(B + `/meta/?d=${V.d.id}`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-meta-values] button[data-meta-value="${V.v}"]`).click();
await p.locator(`[data-meta="dim"][data-meta-v="${V.v}"]`).waitFor({ timeout: 20000 });
ok(
  new URL(p.url()).searchParams.get('v') === V.v,
  `点取值胶囊写回 ?v=${V.v}（实到 ${new URL(p.url()).searchParams.get('v')}）`,
);
ok(
  (await p.locator('[data-meta-n]').innerText()).trim() === String(V.regions.length),
  `收到「${V.v}」上写着 ${V.regions.length} 个地区（整维是 ${V.d.regions.length}）`,
);
const vCards = await p.locator('[data-region-card]').evaluateAll((els) => els.map((e) => e.dataset.code));
ok(
  vCards.length === V.regions.length && vCards.every((c) => V.regions.includes(c)),
  `列出的地区正好是产物里带这个取值的那批（${vCards.length} / ${V.regions.length}）`,
);
ok(
  (await p.locator('[data-meta-map]').getAttribute('href')) ===
    `/?feat=${V.d.id}:${encodeURIComponent(V.v)}`,
  `「在地图上点亮」带上取值（/?feat=${V.d.id}:…）`,
);
// 取值是中文，URL 上是百分号转义的；再点一次同一枚该收回整维（胶囊是开关）
await p.locator(`[data-meta-values] button[data-meta-value="${V.v}"]`).click();
await p.locator('[data-meta="dim"]:not([data-meta-v])').waitFor({ timeout: 20000 });
ok(
  (await p.locator('[data-meta-n]').innerText()).trim() === String(V.d.regions.length),
  `再点一次收回整维（${V.d.regions.length} 个地区）`,
);

// 从 /meta 一路点到首页筛选态，地图上只亮这个取值的那批
await p.goto(B + `/meta/?d=${V.d.id}&v=${encodeURIComponent(V.v)}`, { waitUntil: 'domcontentloaded' });
await p.locator(`[data-meta="dim"][data-meta-v="${V.v}"]`).waitFor({ timeout: 20000 });
await p.locator('[data-meta-map]').click();
await p.waitForURL(/\?feat=/, { timeout: 15000 });
await p.locator(`[data-feat-chip="${V.d.id}"]`).waitFor({ timeout: 20000 });
ok(
  (await p.locator(`[data-feat-chip="${V.d.id}"]`).getAttribute('data-feat-v')) === V.v,
  `首页胶囊认出取值（data-feat-v=${await p.locator(`[data-feat-chip="${V.d.id}"]`).getAttribute('data-feat-v')}）`,
);
ok(
  (await p.locator('[data-feat-n]').innerText()).trim() === `${V.regions.length} 个地区`,
  `胶囊写着 ${V.regions.length} 个地区（不是整维的 ${V.d.regions.length}）`,
);
ok(
  (await p.locator(`[data-feat-chip="${V.d.id}"] a`).getAttribute('href')) ===
    `/meta/?d=${V.d.id}&v=${encodeURIComponent(V.v)}`,
  '「看证据」回到 /meta 的同一个取值',
);
// 地图那一层要 window.__map，它只在 ?debug 下挂出来——上面是从 /meta 点过来的，
// URL 上没有 debug，所以带着同一个参数再进一次
await p.goto(B + `/?feat=${V.d.id}:${encodeURIComponent(V.v)}&debug`, {
  waitUntil: 'domcontentloaded',
});
await p.locator(`[data-feat-chip="${V.d.id}"][data-feat-v="${V.v}"]`).waitFor({ timeout: 20000 });
const s5 = await settle(V_ON_MAP);
ok(s5.match === V_ON_MAP, `地图上 ${s5.match} 个要素带 match（应 ${V_ON_MAP}）`);
ok(s5.match < canLight(V.d), `确实比整维窄（${s5.match} < 整维 ${canLight(V.d)}）`);
ok(s5.filtered === V.regions.length, `国名只留这个取值命中的（filter 里 ${s5.filtered} 个码）`);

// 认不出的取值退回整维，而不是空着——语料重标一版，旧链接上的取值就可能不在了
await p.goto(B + `/?feat=${V.d.id}:${encodeURIComponent('没有这个取值')}&debug`, {
  waitUntil: 'domcontentloaded',
});
await p.locator(`[data-feat-chip="${V.d.id}"]`).waitFor({ timeout: 20000 });
ok(
  (await p.locator(`[data-feat-chip="${V.d.id}"]`).getAttribute('data-feat-v')) === null &&
    (await p.locator('[data-feat-n]').innerText()).trim() === `${V.d.regions.length} 个地区`,
  `?feat= 上认不出的取值退回整维 ${V.d.regions.length} 个（不是空着）`,
);
await p.goto(B + `/meta/?d=${V.d.id}&v=${encodeURIComponent('没有这个取值')}`, {
  waitUntil: 'domcontentloaded',
});
await p.locator('[data-region-card]').first().waitFor({ timeout: 20000 });
ok(
  (await p.locator('[data-meta="dim"]').getAttribute('data-meta-v')) === null &&
    (await p.locator('[data-meta-n]').innerText()).trim() === String(V.d.regions.length),
  '/meta 上同理：认不出的 ?v= 当没写，落回整维',
);
await p.screenshot({ path: 'shots/meta-value.png' });

// ── 15. 还没归取值的维度：不能只是少一排按钮 ────────────────────────────
// 这类维度句子和图都在（A/A2 段整节抽的），只是「哪些地区也有」这一层还问不出来。
// 默默少一排取值按钮，看着像页面坏了。样本从产物里挑取值为 0、断言最多的那一维；
// 标注推进到它身上时这段会自己失效——那时要改的是这里，不是把页面上那行提示删掉。
const NOV = F.dims
  .filter((d) => valuesOf(d).size === 0)
  .sort((a, b) => b.claims.length - a.claims.length)[0];
if (!NOV) {
  console.log('\n· 所有维度都有取值了，第 15 段该退休了');
} else {
  await p.goto(B + `/meta/?d=${NOV.id}`, { waitUntil: 'domcontentloaded' });
  // 等地区卡，不是等 [data-meta="dim"]：完整断言按需拉，本地秒回、线上有 RTT，
  // 骨架先到、数目和地区卡后到。之前只等骨架，线上抓到的是「0 条断言 / 0 张卡」那一帧
  await p.locator('[data-region-card]').first().waitFor({ timeout: 20000 });
  const nv = p.locator('[data-meta-novalues]');
  console.log(
    `\n没取值的维度 ${NOV.id} ${NOV.name}（${NOV.claims.length} 条断言）：「${
      (await nv.count()) ? (await nv.innerText()).trim() : '什么都没说'
    }」`,
  );
  ok((await nv.count()) === 1, `${NOV.name} 还没归取值，页面把这件事说出来`);
  ok((await p.locator('[data-meta-values]').count()) === 0, '没取值就不摆一个只有「全部」的空取值条');
  ok(
    (await nv.innerText()).includes(String(NOV.claims.length)),
    `提示里的断言数与产物一致（产物 ${NOV.claims.length}）`,
  );
  ok(
    (await p.locator('[data-region-card]').count()) > 0,
    '断言照样按地区列出来（没有取值不等于没有内容）',
  );
}

// ── 16. 断言还在路上时，不许先说一句假话 ──────────────────────────────
// 上一段那行提示只该出现在真的没取值的维度上。但完整断言（features.json）是按需拉的：
// 骨架先到、断言后到，中间那一帧 values 也是空的——分不清「还没标」和「还没到」，
// 有取值的维度就会先闪一行「这一维还没归受控取值」。本地秒回看不见，线上真抓到了。
// 所以这里把 features.json 拖慢 1.5 秒，把那一帧固定复现出来。
await p.route('**/data/features.json*', async (r) => {
  await new Promise((s) => setTimeout(s, 1500));
  await r.continue();
});
const RICH = F.dims.filter((d) => valuesOf(d).size > 0).sort((a, b) => b.claims.length - a.claims.length)[0];
await p.goto(B + `/meta/?d=${RICH.id}`, { waitUntil: 'domcontentloaded' });
await p.locator('[data-meta="dim"]').waitFor({ timeout: 20000 });
ok(
  (await p.locator('[data-meta-novalues]').count()) === 0,
  `${RICH.name}（${valuesOf(RICH).size} 个取值）的断言还在路上，页面不先说「还没归取值」`,
);
await p.locator('[data-meta-values]').waitFor({ timeout: 20000 });
ok(
  (await p.locator('[data-meta-novalues]').count()) === 0 &&
    (await p.locator('[data-region-card]').count()) > 0,
  '断言到手后取值条与地区卡正常出现（慢网只是慢，不是坏）',
);
await p.unroute('**/data/features.json*');

console.log(errs.length ? '\n页面错误：\n' + errs.join('\n') : '\n无 console/page 错误');
if (errs.length) fails.push('有 console/page 错误');
await browser.close();
done();
