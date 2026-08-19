import { BASE as B, isBeaconNoise, launch, reporter } from './_harness.mjs';

// 搜索的十条路，每条都单独走一遍：
//  普通国家 / 中国（不设单省选中态）/ 省份（要先进分省模式）/
//  没有面要素的 7 个之一（只开抽屉、地图不动）/ 无结果 /
//  三段混排（地区在前、特征居中、专题保底两行）/ 键盘 /
//  特征维度（不跳页，就地把地图切进筛选态）/ 特征取值（只亮这一层，且排在整维前面）/
//  专题（跳文章页，不动地图）。
// 外加键盘：⌘K 唤起、↑↓ 选、Esc 关。
//
// 三类行的分辨方式：专题行是 <a href="/guide/…">，特征行带 data-feat（它也是
// <button>，跟地区行的标签名一样，所以不能只看标签名），其余就是地区行。
// 特征行再分两级：带 data-feat-v 的是取值行（只点亮这个取值），不带的是整维。
//
// reducedMotion 是为了停掉自转：不然「地图不动」这条断言在 8 秒闲置后必然假失败。

const browser = await launch();
const p = await (
  await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
).newPage();
const errs = [];
// isBeaconNoise 放过访问统计那条必然的 404（理由见 _harness.mjs）
p.on(
  'console',
  (m) => m.type() === 'error' && !isBeaconNoise(m) && errs.push('console: ' + m.text()),
);
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));

const { ok, fails, done } = reporter();

await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(12000);

const view = () =>
  p.evaluate(() => {
    const m = window.__map;
    const c = m.getCenter();
    return { lng: +c.lng.toFixed(2), lat: +c.lat.toFixed(2), zoom: +m.getZoom().toFixed(2) };
  });
// 抽屉关掉后仍留在 DOM 里（只是 translate 出视口），所以 isVisible() 恒为 true，
// 靠它判断「开没开」会全程假通过；aria-hidden 才是真状态。
const drawer = () =>
  p.evaluate(() => {
    const a = document.querySelector('aside');
    return {
      open: Boolean(a) && a.getAttribute('aria-hidden') !== 'true',
      title: a?.querySelector('h2')?.textContent ?? '',
    };
  });
const open = async () => {
  await p.locator('button[aria-label="搜索地区、特征或专题"]').click();
  await p.waitForTimeout(200);
};
const rows = () => p.locator('[role="option"]');
// 抽屉关掉再进下一条，否则 selRef 还占着，focusRegion 的选中态会串。
// 抽屉自己监听 Escape，不用去点那个已经移出视口的关闭按钮。
const reset = async () => {
  await p.keyboard.press('Escape');
  await p.waitForTimeout(600);
};

// ── 1. 普通国家：印 → 印度尼西亚 10 篇 ──────────────────────────
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('印');
await p.waitForTimeout(300);
const first = await rows().first().innerText();
console.log(`\n「印」首条：${first.replace(/\n/g, ' ')}（共 ${await rows().count()} 条）`);
ok(/印度尼西亚/.test(first) && /10 篇/.test(first), '首条是印度尼西亚 10 篇');
ok(/印尼/.test(first), '短名「印尼」作为别名显示（地图上写的是它）');
await p.keyboard.press('Enter');
await p.waitForTimeout(2600);
const vID = await view();
console.log(`飞到 ${JSON.stringify(vID)}`);
ok(Math.abs(vID.zoom - 3.2) < 0.05, `zoom 落在 3.2（实到 ${vID.zoom}）`);
ok(vID.lng > 100 && vID.lng < 125 && vID.lat > -8 && vID.lat < 5, '中心落在印尼');
const dID = await drawer();
ok(dID.open && dID.title === '印度尼西亚', `抽屉开着，标题是印度尼西亚（实到 ${dID.open ? dID.title : '未开'}）`);
const selID = await p.evaluate(() => {
  const m = window.__map;
  return m
    .queryRenderedFeatures({ layers: ['countries-fill'] })
    .filter((f) => m.getFeatureState({ source: 'countries', id: f.id })?.selected).length;
});
ok(selID >= 1, `印尼面要素设了 selected（${selID} 个）`);
await reset();

// ── 2. 中国：等同点中国，飞过去但不设选中态 ────────────────────
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('中国');
await p.waitForTimeout(300);
await p.keyboard.press('Enter');
await p.waitForTimeout(2600);
const vCN = await view();
console.log(`中国 → ${JSON.stringify(vCN)}`);
ok(vCN.lng > 90 && vCN.lng < 120 && vCN.lat > 25 && vCN.lat < 45, '中心落在中国');
const selCN = await p.evaluate(() => {
  const m = window.__map;
  const any = (layer, source) =>
    m
      .queryRenderedFeatures({ layers: [layer] })
      .filter((f) => m.getFeatureState({ source, id: f.id })?.selected).length;
  return any('countries-fill', 'countries') + any('china-fill', 'china');
});
ok(selCN === 0, `中国不点亮任何要素（合规：countries 里那版轮廓无九段线，实到 ${selCN}）`);
const dCN = await drawer();
ok(dCN.open && dCN.title === '中国', `中国总览抽屉打开（实到 ${dCN.open ? dCN.title : '未开'}）`);
await reset();

// ── 3. 省份：要先进分省模式 ─────────────────────────────────────
// 用四川不用北京：北京一篇攻略都没有，本来就不该进搜索
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('四川');
await p.waitForTimeout(300);
await p.keyboard.press('Enter');
await p.waitForTimeout(2600);
const vSC = await view();
console.log(`四川 → ${JSON.stringify(vSC)}`);
ok(Math.abs(vSC.zoom - 5) < 0.05, `省份 zoom 5（实到 ${vSC.zoom}）`);
ok(vSC.lng > 99 && vSC.lng < 109 && vSC.lat > 26 && vSC.lat < 35, '中心落在四川');
ok(
  await p.locator('button:has-text("返回世界地图")').isVisible(),
  '进了分省模式（控件条上出现返回世界地图）',
);
const selSC = await p.evaluate(
  () => window.__map.getFeatureState({ source: 'china', id: '510000' })?.selected === true,
);
ok(selSC, '四川面要素设了 selected（adcode 就是 promoteId）');
await p.locator('button:has-text("返回世界地图")').click();
await reset();

// ── 4. 留尼汪：有攻略但 50m 里没有面要素 → 只开抽屉，地图不动 ────
const before = await view();
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('留尼汪');
await p.waitForTimeout(300);
const nRE = await rows().count();
await p.keyboard.press('Enter');
await p.waitForTimeout(2600);
const after = await view();
console.log(`留尼汪：${nRE} 条，镜头 ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
ok(nRE >= 1, '留尼汪能搜到（地图上点不到，搜索是唯一入口）');
ok(
  before.lng === after.lng && before.lat === after.lat && before.zoom === after.zoom,
  '选中它地图不动',
);
const dRE = await drawer();
ok(dRE.open && /留尼汪/.test(dRE.title), `抽屉照样打开（实到 ${dRE.open ? dRE.title : '未开'}）`);
await reset();

// ── 5. 无结果 ───────────────────────────────────────────────────
await open();
// 不用「蒙古」：它是「内蒙古自治区」的子串，照样出结果。乍得才是真的一篇没有
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('乍得');
await p.waitForTimeout(300);
ok(await rows().count() === 0, '乍得没有攻略，不出结果');
ok(
  await p.locator('text=没有找到相关地区、特征或专题').isVisible(),
  '给了「没有找到相关地区、特征或专题」',
);
ok(
  await p.locator('#region-search-list a[href="/guides/"]').isVisible(),
  '给了去 /guides 搜正文的出口',
);
await p.keyboard.press('Escape');
await p.waitForTimeout(300);
ok(await p.locator('input[aria-label="搜索地区、特征或专题"]').count() === 0, 'Esc 收回输入框');

// ── 6. 混排：地区在前，特征居中，专题不能被挤没 ─────────────────
// 「国」是最挤的那种前缀：9 个地区（孟加拉国/中国/韩国/泰国…，加上别名更多）
// 撞上 16 篇专题（跨国越境街景、各国电线杆 meta…），再加一个维度（国旗与涂装）。
// 8 行里三段都要露得出来，否则「专题/特征进搜索」这件事在最常见的输入下等于没做。
//
// 地区行和特征行现在都是 <button>，光看标签名分不出来了，靠 data-feat 认特征那段。
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('国');
await p.waitForTimeout(300);
const seq = await rows().evaluateAll((els) =>
  els.map((e) => (e.dataset.feat ? 'feat' : e.tagName === 'A' ? 'topic' : 'region')),
);
const nOf = (k) => seq.filter((t) => t === k).length;
const nReg = nOf('region');
const nTop = nOf('topic');
console.log(`\n「国」${nReg} 地区 + ${nOf('feat')} 特征 + ${nTop} 专题，顺序 ${seq.join(',')}`);
ok(seq.length === 8, `一共 8 行（实到 ${seq.length}）`);
// 特征那段的行数会随标注长——「国」现在既命中「国旗与涂装」这一维，也命中
// 「与邻国语言不相似」这个取值。所以量的是保底（至少露一行、最多占满 FEAT_SLOTS），
// 不是写死几行：写死的话每标一批数据就红一次，红的还不是它要守的那件事。
ok(nOf('feat') >= 1 && nOf('feat') <= 2, `特征保底（实到 ${nOf('feat')}）`);
ok(nTop === 2, `专题保底两行（实到 ${nTop}）`);
ok(
  seq.join(',') ===
    [
      ...Array(nReg).fill('region'),
      ...Array(nOf('feat')).fill('feat'),
      ...Array(nTop).fill('topic'),
    ].join(','),
  '三段各自连续，顺序是 地区 → 特征 → 专题',
);
for (const [k, head] of [
  ['feat', '特征（在地图上点亮所有也有它的地区）'],
  ['topic', '专题攻略'],
])
  ok(
    await p.locator('#region-search-list p[aria-hidden="true"]', { hasText: head }).isVisible(),
    `${k === 'feat' ? '特征' : '专题'}那一段有小标题「${head}」`,
  );
const hrefs = await p.locator('#region-search-list a[role="option"]').evaluateAll((els) =>
  els.map((e) => new URL(e.href).pathname),
);
ok(
  hrefs.every((h) => /^\/guide\/[^/]+\/$/.test(h)),
  `专题行是真链接（${hrefs.join(' ')}）`,
);
await p.screenshot({ path: 'shots/search.png' });
await p.keyboard.press('Escape');
await p.waitForTimeout(300);

// ── 7. 键盘：⌘K 唤起 + ↑↓ 选 ────────────────────────────────────
await p.keyboard.press('Meta+k');
await p.waitForTimeout(300);
ok(await p.locator('input[aria-label="搜索地区、特征或专题"]').count() === 1, '⌘K 唤起搜索');
await p.keyboard.type('岛');
await p.waitForTimeout(300);
const n = await rows().count();
const sel0 = await rows().nth(0).getAttribute('aria-selected');
await p.keyboard.press('ArrowDown');
const sel1 = await rows().nth(1).getAttribute('aria-selected');
await p.keyboard.press('ArrowUp');
const back0 = await rows().nth(0).getAttribute('aria-selected');
console.log(`「岛」${n} 条，↓ 后第二条 aria-selected=${sel1}，↑ 回到第一条=${back0}`);
ok(sel0 === 'true' && sel1 === 'true' && back0 === 'true', '↑↓ 在结果间移动高亮');
ok(n <= 8, `最多 8 条（实到 ${n}）`);

// ── 8. 特征行：回车不跳页，就地把地图切进筛选态 ─────────────────
// 「木杆」一个地区、一篇专题都不匹配，两行都是电线杆材质这一维的：取值行「木杆」
// 在前，整维行在后（「木杆」既是受控取值，也是 dims.json 里这一维的候选关键词——
// 搜的人不该先记住「电线杆材质」四个字的学名）。回车落在第一行，所以进的是取值
// 那一层：搜「木杆」要的就是那些木杆国家，整维里过半是混凝土杆。
// 地图那一层（点亮几个、辉光退场、切主题不丢）在 checks/meta.mjs 里量，这里只验
// 「搜索这条路真的能把地图切过去」。
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('木杆');
await p.waitForTimeout(300);
const seqMG = await rows().evaluateAll((els) =>
  els.map((e) => `${e.dataset.feat ?? e.tagName}${e.dataset.featV ? `:${e.dataset.featV}` : ''}`),
);
ok(
  seqMG.join(',') === 'pole-material:木杆,pole-material',
  `取值行在前、整维行在后（实到 ${seqMG.join(',')}）`,
);
await p.keyboard.press('Enter');
await p.waitForTimeout(1200);
const chip = p.locator('[data-feat-chip="pole-material"]');
ok(await chip.isVisible(), '回车就地进筛选态，底部出现特征胶囊');
ok((await chip.getAttribute('data-feat-v')) === '木杆', '胶囊说的是取值那一层，不是整维');
// 期望数从产物里读，不写死：标注一变厚这个数就变，探针不该因此变红
const wantMG = await p.evaluate(async () => {
  const f = await (await fetch('/data/feat-dims.json')).json();
  const d = f.dims.find((x) => x.id === 'pole-material');
  return d.values.find((v) => v.v === '木杆').regions.length;
});
ok(
  (await p.locator('[data-feat-n]').innerText()).trim() === `${wantMG} 个地区`,
  `胶囊报出覆盖数（产物 ${wantMG} / 实到 ${(await p.locator('[data-feat-n]').innerText()).trim()}）`,
);
ok(
  (await p.locator('input[aria-label="搜索地区、特征或专题"]').count()) === 0,
  '搜索自己收起来（结果面板和胶囊浮在同一片位置上）',
);
// 只求个下界：源查询只返回当前视口瓦片里的要素，球面上一次看不见这一批地区的全部
// （完整的「N 个里点亮 N-1 个」在 checks/meta.mjs 里按要素 id 逐个数）
const nMatch = await p.evaluate(() => {
  const m = window.__map;
  const seen = new Set();
  for (const f of m.querySourceFeatures('countries')) {
    if (f.id === undefined) continue;
    if (m.getFeatureState({ source: 'countries', id: f.id })?.match) seen.add(f.id);
  }
  return seen.size;
});
ok(nMatch > 1, `视口里已经点亮 ${nMatch} 个要素（下界）`);
await p.screenshot({ path: 'shots/search-feat.png' });
await p.locator('[data-feat-clear]').click();
await p.waitForTimeout(600);
ok((await p.locator('[data-feat-chip]').count()) === 0, '✕ 退出筛选态');

// ── 8b. 取值行：搜「黑白相间」直接落到那一层，不是整个维度 ────────
// 判据现拉 feat-dims.json，不写死数——取值是标注出来的，标一批就变一次。
const FD = await (await fetch(B + '/data/feat-dims.json')).json();
const dimOf = (id) => FD.dims.find((d) => d.id === id);
const vOf = (id, v) => dimOf(id).values.find((x) => x.v === v);
const CURB = vOf('curb', '黑白相间');
await open(); // 上一条进筛选态时搜索自己收起来了，这里要重新点开
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('黑白相间');
await p.waitForTimeout(300);
const seqHB = await rows().evaluateAll((els) =>
  els.map((e) => `${e.dataset.feat ?? e.tagName}:${e.dataset.featV ?? ''}`),
);
console.log(`\n「黑白相间」${seqHB.length} 条（${seqHB.join(' ')}）`);
// 同一个取值名会挂在好几个维度上（路缘石黑白相间、指路箭头黑白相间…），所以这里
// 不数行数，只要求：出来的每一行都是「黑白相间」那一层、且路缘石那条在其中。
ok(
  seqHB.length > 0 && seqHB.every((s) => s.endsWith(':黑白相间')) && seqHB.includes('curb:黑白相间'),
  `每行都是黑白相间这一层、含路缘石（实到 ${seqHB.join(' ') || '无'}）`,
);
// 回车按的是高亮那一行，所以要点名点路缘石这条，不能赌它排第一
await p.locator('#region-search-list [data-feat="curb"][data-feat-v="黑白相间"]').click();
await p.waitForTimeout(1200);
ok(
  (await p.locator('[data-feat-chip="curb"]').getAttribute('data-feat-v')) === '黑白相间',
  '回车进的是取值那一层的筛选态',
);
ok(
  (await p.locator('[data-feat-n]').innerText()).trim() === `${CURB.regions.length} 个地区`,
  `胶囊写着 ${CURB.regions.length} 个地区（整维是 ${dimOf('curb').regions.length}）`,
);
await p.locator('[data-feat-clear]').click();
await p.waitForTimeout(600);

// 同一个词既命中维度关键词又命中取值时，取值行必须在前：搜「靠左」要的是那批
// 左行地区，「行驶方向」整维把右行的也点亮了，回车下去等于没筛
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('靠左');
await p.waitForTimeout(300);
const seqZZ = await rows().evaluateAll((els) =>
  els.map((e) => `${e.dataset.feat}:${e.dataset.featV ?? ''}`),
);
console.log(`「靠左」${seqZZ.length} 条（${seqZZ.join(' ')}）`);
ok(
  seqZZ[0] === 'drive-side:靠左行驶' && seqZZ.includes('drive-side:'),
  `取值行排在整维行前面，两级都在（实到 ${seqZZ.join(' ')}）`,
);
await p.keyboard.press('Escape');
await p.waitForTimeout(300);

// ── 9. 专题：回车离开地图，落到文章页 ───────────────────────────
// 放最后：这一条会真的跳走，后面的地区断言就没有 window.__map 了。
// 「电线杆」三篇的标题里都带它、分组也叫「电线杆Meta」，一个地区都不匹配；
// 但特征行（电线杆材质这一维、路灯的「装于电线杆上」这个取值…）排在它们前面，
// 所以要一路 ↓ 到第一篇专题再回车——否则回车按的是特征行，切的是地图，压根不会跳页。
// 特征行有几行随标注长，这里数出来再走，别写死「↓ 一次」。
await open();
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('电线杆');
await p.waitForTimeout(300);
const seqDX = await rows().evaluateAll((els) =>
  els.map((e) => (e.dataset.feat ? 'feat' : e.tagName === 'A' ? 'topic' : 'region')),
);
const iTop = seqDX.indexOf('topic');
for (let i = 0; i < iTop; i++) {
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(80);
}
// 行文字是「标题 + 分组」两段，取第一段
const firstTitle = (await rows().nth(iTop).innerText()).split('\n')[0].trim();
console.log(`\n「电线杆」${seqDX.length} 条（${seqDX.join(',')}），第 ${iTop + 1} 行「${firstTitle}」`);
ok(
  iTop > 0 && !seqDX.includes('region') && seqDX.filter((t) => t === 'topic').length === 3,
  `特征行在前、三篇专题在后、没有地区（实到 ${seqDX.join(',')}）`,
);
await p.keyboard.press('Enter');
await p.waitForURL(/\/guide\/[^/]+\//, { timeout: 15000 });
const h1 = (await p.locator('h1').first().innerText()).trim();
console.log(`回车落到 ${new URL(p.url()).pathname}，h1「${h1}」`);
ok(h1 === firstTitle, `跳到的正是那一篇（h1「${h1}」）`);
await p.screenshot({ path: 'shots/search-topic.png' });

console.log(errs.length ? '\n页面错误：\n' + errs.join('\n') : '\n无 console/page 错误');
if (errs.length) fails.push('有 console/page 错误');
await browser.close();
done();
