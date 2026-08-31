import { BASE as B, isAnalytics, isBeaconNoise, launch, reporter } from './_harness.mjs';

// 文章页的内部导航 + 深链回地图。
//
// 266 篇攻略此前彼此不通，读完只有「返回地图」「全部攻略」两个通用出口。
// 现在每篇底部有三样：同地区的其他攻略、「在地图上看 X」、目录顺序上的上/下一篇。
// 这里守两头——文章页那几个链接在不在，以及首页接住 ?region= 之后镜头、
// 抽屉、选中态三件事对不对。
//
// 深链这条路比搜索那条更容易碎：搜索发生在人点开搜索框的时候，那会儿样式、
// 国界数据早就位了；深链是 guides-index 一到手就调 focusRegion，那时
// isoToFidRef 还是空的、china 源在样式里都还没建起来（setFeatureState 会直接抛）。
// 所以第 3 条（省份深链）顺带把 console 错误一起收，那是那道修复的唯一证据。
//
// 两种 URL 分工：
//  - 要查 __map 的必须带 ?debug（调试钩子只在带它时挂），写成 /?debug&region=ZA；
//  - 从文章页点过去那条不能带，它验的就是链接本身写对没写对，只看 DOM。
// reducedMotion 停掉自转，否则飞完之后镜头还在漂，中心断言必然假失败。

const browser = await launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
});
const p = await ctx.newPage();
const errs = [];
const beacons = [];
// isBeaconNoise 放过访问统计那条必然的 404（理由见 _harness.mjs）
p.on(
  'console',
  (m) => m.type() === 'error' && !isBeaconNoise(m) && errs.push('console: ' + m.text()),
);
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.on('request', (r) => isAnalytics(r.url()) && beacons.push(r.url()));

const { ok, fails, done } = reporter();

const drawer = () =>
  p.evaluate(() => {
    // 抽屉关掉后仍留在 DOM 里（只是 translate 出视口），isVisible() 恒为 true
    const a = document.querySelector('aside');
    return {
      open: Boolean(a) && a.getAttribute('aria-hidden') !== 'true',
      title: a?.querySelector('h2')?.textContent ?? '',
    };
  });
const view = () =>
  p.evaluate(() => {
    const m = window.__map;
    const c = m.getCenter();
    return { lng: +c.lng.toFixed(2), lat: +c.lat.toFixed(2), zoom: +m.getZoom().toFixed(2) };
  });
// 深链要等三件事：地图起来、guides-index 到手（深链就挂在它后面）、1.8s 飞行动画
const deep = async (q) => {
  await p.goto(`${B}/?debug&${q}`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(13000);
};

// ── 1. 文章页底部那三样 ─────────────────────────────────────────
// 南非是少数有 extra 的 22 个国家之一（3 篇），三样能一次全查到
await p.goto(B + '/guide/south-africa/', { waitUntil: 'domcontentloaded' });
const nav = await p.evaluate(() => {
  const n = document.querySelector('article nav[data-pagefind-ignore]');
  const hrefs = [...(n?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'));
  return {
    has: Boolean(n),
    hrefs,
    sibs: n?.querySelector('h2')?.textContent ?? '',
    label: [...(n?.querySelectorAll('a') ?? [])]
      .map((a) => a.textContent.trim())
      .find((t) => t.startsWith('在地图上看')),
  };
});
console.log(`\n南非页导航：${nav.sibs} / ${nav.label}\n  ${nav.hrefs.join('\n  ')}`);
ok(nav.has, '文章底部有导航区且带 data-pagefind-ignore（每篇都有的东西不该进索引）');
ok(nav.sibs === '南非 的其他攻略', `列出同地区其他攻略（实到「${nav.sibs}」）`);
ok(nav.hrefs.filter((h) => h.startsWith('/guide/')).length >= 4, '同地区 2 篇 + 上/下一篇 2 条');
ok(nav.hrefs.includes('/?region=ZA'), '有回地图的深链 /?region=ZA');
ok(nav.label === '在地图上看南非', `深链写的是国名（实到「${nav.label}」）`);

// 上/下一篇不能指到不存在的页上去（slug 来自语雀，改名过好几轮）
const codes = await p.evaluate(async (hrefs) => {
  const out = {};
  for (const h of hrefs) out[h] = (await fetch(h, { method: 'HEAD' })).status;
  return out;
}, nav.hrefs.filter((h) => h.startsWith('/guide/')));
console.log(`目标页状态 ${JSON.stringify(codes)}`);
ok(
  Object.values(codes).every((c) => c === 200),
  `导航里的攻略链接全部可达（${Object.values(codes).join('/')}）`,
);

// ── 1b. 「相似或容易混的地区」──────────────────────────────────
// B 段抽出来的 302 条跨国参照挂在这儿。查的是三件事：这段在不在、条目指到的
// 地方存不存在（108 个国家没有攻略，那些必须退回 /?region=，不能生成 404 链接）、
// 以及超过 10 个时有没有如实写出「另有 N 个未列出」——截断了当没截过是数据不诚实。
const rel = () =>
  p.evaluate(() => {
    const KIND_LABEL = { confusable: '需区分', similar: '相似', same: '也有' };
    const h = [...document.querySelectorAll('article nav h2')].find((x) => /相似或容易混/.test(x.textContent));
    const sec = h?.closest('section');
    if (!sec) return { has: false, note: '', items: [] };
    const items = [];
    sec.querySelectorAll('[data-guide-rel-group]').forEach((g) => {
      const kind = g.getAttribute('data-guide-rel-group');
      const badge = KIND_LABEL[kind] ?? '';
      g.querySelectorAll('li').forEach((li) => {
        const a = li.querySelector('a');
        if (!a) return;
        items.push({
          href: a.getAttribute('href'),
          name: a.querySelector('span')?.textContent?.trim() ?? '',
          badge,
        });
      });
    });
    return { has: Boolean(sec), note: sec.querySelector('p')?.textContent?.trim() ?? '', items };
  });

const rZA = await rel();
console.log(
  `\n南非「相似或容易混」${rZA.items.length} 条：${rZA.items.map((i) => `${i.name}/${i.badge}→${i.href}`).join(' ')}`,
);
ok(rZA.has, '文章底部有「相似或容易混的地区」一段');
ok(rZA.items.length >= 3, `列出了多个地区（实到 ${rZA.items.length} 个）`);
ok(
  rZA.items.every((i) => ['需区分', '相似', '也有'].includes(i.badge)),
  '每条都标了关系强弱（需区分 / 相似 / 也有）',
);
ok(
  rZA.items.every((i) => /^\/guide\/[a-z0-9_-]+\/$/.test(i.href) || /^\/\?region=[A-Z0-9]+$/.test(i.href)),
  '链接要么指到攻略、要么退回地图深链（没攻略的国家不能生成 404 链接）',
);
const relCodes = await p.evaluate(async (hrefs) => {
  const out = {};
  for (const h of hrefs) out[h] = (await fetch(h, { method: 'HEAD' })).status;
  return out;
}, rZA.items.map((i) => i.href).filter((h) => h.startsWith('/guide/')));
console.log(`目标页状态 ${JSON.stringify(relCodes)}`);
ok(
  Object.values(relCodes).every((c) => c === 200),
  `指向的攻略页全部可达（${Object.values(relCodes).join('/') || '本页无攻略链接'}）`,
);

// 乌克兰被 11 个地区参照过，是唯一能验到「截断要说出来」的页面
await p.goto(B + '/guide/ukraine/', { waitUntil: 'domcontentloaded' });
const rUA = await rel();
console.log(`乌克兰 ${rUA.items.length} 条 · ${rUA.note}`);
ok(rUA.items.length === 10, `一页最多 10 个（实到 ${rUA.items.length}）`);
ok(/另有 \d+ 个未列出/.test(rUA.note), `截掉的条数写在明面上（实到「${rUA.note}」）`);
ok(rUA.items.some((i) => i.badge === '需区分'), '乌俄这种作者明说要区分的，标的是「需区分」');

// ── 1c. 「共同点最多的地区」（算出来的那一节）────────────────────
// 与上面那节的分工是这一段的全部意义：上面是作者写下的参照句，这里是把 C 段
// 手工标注的取值两两对上算出来的。所以要守三件事——
//   · 撞不满两个取值就整节不出现（冰岛就是这种：标注还薄，算不出共同点。
//     宁可空着，也不摆一行「共 1 个取值」充数）
//   · 上一节列过的地区不再出现（两节各说各的，这节只有三个位置）
//   · 每一行报的是「几个取值 + 取值名」，不是一个算出来的相似度百分数
const shared = () =>
  p.evaluate(() => {
    const sec = document.querySelector('article [data-guide-shared]');
    if (!sec) return { has: false, note: '', items: [] };
    const items = [];
    sec.querySelectorAll('li').forEach((li) => {
      const a = li.querySelector('a');
      if (!a) return;
      const spans = a.querySelectorAll('span');
      const p = li.querySelector('p');
      items.push({
        href: a.getAttribute('href'),
        name: spans[0]?.textContent?.trim() ?? '',
        badge: spans[1]?.textContent?.trim() ?? '',
        values: p?.textContent?.trim() ?? '',
      });
    });
    return { has: Boolean(sec), note: sec.querySelector('p')?.textContent?.trim() ?? '', items };
  });

// 还停在乌克兰那页。它是「两节零重叠」最容易破的一页：与它撞得最多的是俄罗斯
// （电线杆四维标完后共 8 个取值），而俄罗斯刚在上一节以「需区分」列过。
const sUA = await shared();
const uaRel = new Set(rUA.items.map((i) => i.name));
console.log(
  `乌克兰「共同点最多」${sUA.items.length} 条：${sUA.items.map((i) => `${i.name}/${i.badge}`).join(' ')}`,
);
ok(sUA.has && sUA.items.length > 0, `乌克兰算得出共同点（${sUA.items.length} 条）`);
ok(
  !sUA.items.some((i) => uaRel.has(i.name)),
  `撞得最多的俄罗斯已在上一节出现，这节不再重复（上节 ${uaRel.size} 个）`,
);

// 「撞不满两个取值就整节不出现」要有个真薄的地区来验。马达加斯加现在最薄：
// 只标了 drive-side 一个值（与 90+ 国家共享），其他维度都空，撞不出 ≥2。
// 之前是冰岛担这个角色，加 sign-color/bollard/sign-arrow 后冰岛撞 TR/PT 共 3-4 个取值，
// 这条断言的探针要换，不是 nav.mjs 坏了。
await p.goto(B + '/guide/madagascar/', { waitUntil: 'domcontentloaded' });
const sIS = await shared();
ok(!sIS.has, `马达加斯加撞不满两个取值，整节不出现（实到 ${sIS.items.length} 条）`);

await p.goto(B + '/guide/south-africa/', { waitUntil: 'domcontentloaded' });
const sZA = await shared();
const nZA = sZA.items.map((i) => Number(i.badge.match(/^(\d+) 个取值 · \d+ 维$/)?.[1]));
console.log(
  `\n南非「共同点最多」${sZA.items.length} 条：${sZA.items.map((i) => `${i.name}/${i.badge}/${i.values}`).join(' ')}`,
);
ok(sZA.has && sZA.items.length > 0, `文章底部有「共同点最多的地区」一段（${sZA.items.length} 条）`);
ok(
  nZA.every((n) => n >= 2) && nZA.every((n, i) => i === 0 || n <= nZA[i - 1]),
  `每条都报「N 个共同取值」且 N≥2、按多到少排（实到 ${nZA.join('≥')}）`,
);
ok(
  sZA.items.every((i) => i.values.length > 0),
  '撞上的取值名字写出来了（不是一个算出来的相似度）',
);
// 篇尾只给三个位置，南非够上榜的有十几个——截掉的照样要写出来
ok(
  sZA.items.length < 3 || /另有 \d+ 个也撞上两个以上/.test(sZA.note),
  `截掉的条数写在明面上（实到「${sZA.note}」）`,
);
const zaNames = new Set((await rel()).items.map((i) => i.name));
ok(
  sZA.items.every((i) => !zaNames.has(i.name)),
  `与上一节零重叠（上节 ${zaNames.size} 个：${[...zaNames].join('、')}）`,
);
// 这一节的地区多半没有攻略（南非撞上的印度、阿根廷、比利时都没有），链接形状
// 与上一节同一条规矩：没攻略的退回地图深链，不许生成 404
ok(
  sZA.items.every(
    (i) => /^\/guide\/[a-z0-9_-]+\/$/.test(i.href) || /^\/\?region=[A-Z0-9]+$/.test(i.href),
  ),
  `链接要么指到攻略、要么退回地图深链（${sZA.items.map((i) => i.href).join(' ')}）`,
);

// ── 2. 从文章页点过去（这条不带 ?debug，只看链接与抽屉）────────
await p.goto(B + '/guide/south-africa/', { waitUntil: 'domcontentloaded' });
await p.locator('article nav a:has-text("在地图上看")').click();
await p.waitForTimeout(13000);
const url = p.url();
const dZA = await drawer();
console.log(`点「在地图上看南非」→ ${url} / 抽屉 ${JSON.stringify(dZA)}`);
ok(/\?region=ZA$/.test(url), `落到 ?region=ZA（实到 ${url}）`);
ok(dZA.open && dZA.title === '南非', `抽屉直接开在南非（实到 ${dZA.open ? dZA.title : '未开'}）`);

// ── 3. 省份深链：进分省模式 + 点亮，且不许抛错 ──────────────────
// 这是修复的靶子：早于样式 load 调 setFeatureState('china', …) 会抛
// 「There is no source with ID 'china'」，页面看着正常，控制台一条红的。
errs.length = 0;
await deep('region=510000'); // 四川
const vSC = await view();
const dSC = await drawer();
const selSC = await p.evaluate(
  () => window.__map.getFeatureState({ source: 'china', id: '510000' })?.selected === true,
);
console.log(`四川深链 → ${JSON.stringify(vSC)} 抽屉 ${JSON.stringify(dSC)} 选中 ${selSC}`);
ok(Math.abs(vSC.zoom - 5) < 0.05, `省份 zoom 5（实到 ${vSC.zoom}）`);
ok(vSC.lng > 99 && vSC.lng < 109 && vSC.lat > 26 && vSC.lat < 35, '中心落在四川');
ok(dSC.open && /四川/.test(dSC.title), `抽屉开在四川（实到 ${dSC.open ? dSC.title : '未开'}）`);
ok(selSC, '四川面要素设了 selected（等数据到位后补的那一拍生效了）');
ok(
  await p.locator('button:has-text("返回世界地图")').isVisible(),
  '进了分省模式（控件条上出现返回世界地图）',
);
console.log(errs.length ? '页面错误：\n' + errs.join('\n') : '无 console/page 错误');
ok(errs.length === 0, `深链不抛错（实到 ${errs.length} 条）`);

// ── 4. 国家深链：镜头 + 选中态 ─────────────────────────────────
await deep('region=ZA');
const vZA = await view();
const selCount = await p.evaluate(() => {
  const m = window.__map;
  return m
    .queryRenderedFeatures({ layers: ['countries-fill'] })
    .filter((f) => m.getFeatureState({ source: 'countries', id: f.id })?.selected).length;
});
console.log(`南非深链 → ${JSON.stringify(vZA)} 选中 ${selCount} 个`);
ok(Math.abs(vZA.zoom - 3.2) < 0.05, `国家 zoom 3.2（实到 ${vZA.zoom}）`);
ok(vZA.lng > 18 && vZA.lng < 33 && vZA.lat > -35 && vZA.lat < -22, '中心落在南非');
ok(selCount === 1, `有且仅一个要素点亮（实到 ${selCount}）`);

// ── 5. 慢 chunk 下的深链（线上真出过的回归）─────────────────────
// MapView 走 dynamic(ssr:false)。线上 guides-index.json 走 CDN 秒回，512K 的
// maplibre chunk 排在它后面三位，pins 到手时 mapRef.current 还是 null——整个
// focusRegion 被 `mapRef.current?.` 静静吞掉。抽屉和分省模式是纯 React state，
// 照常开，症状只剩「镜头没飞、国家没点亮」。本地 8899 万物即时，chunk 总能赢
// 这场竞态，上面第 3、4 节一路全绿，线上一跑就是 7 项红。
// 所以这里按内容认出带 maplibre 的那份 chunk（文件名带 hash，线上本地还不一样）
// 压它 3 秒，把线上的到达顺序搬到本地来。
const SLOW = '**/_next/static/chunks/*.js';
await p.route(SLOW, async (route) => {
  const res = await route.fetch();
  const body = await res.body();
  if (body.includes('maplibre')) await new Promise((r) => setTimeout(r, 3000));
  await route.fulfill({ response: res, body });
});
await deep('region=ZA');
await p.unroute(SLOW);
const vSlow = await view();
const selSlow = await p.evaluate(() => {
  const m = window.__map;
  return m
    .queryRenderedFeatures({ layers: ['countries-fill'] })
    .filter((f) => m.getFeatureState({ source: 'countries', id: f.id })?.selected).length;
});
console.log(`慢 chunk 深链 → ${JSON.stringify(vSlow)} 选中 ${selSlow} 个`);
ok(Math.abs(vSlow.zoom - 3.2) < 0.05, `chunk 迟到也照飞（zoom 实到 ${vSlow.zoom}）`);
ok(vSlow.lng > 18 && vSlow.lng < 33 && vSlow.lat > -35 && vSlow.lat < -22, '中心仍落在南非');
ok(selSlow === 1, `仍有且仅一个要素点亮（实到 ${selSlow}）`);

// ── 6. 中国深链：开总览抽屉但不点亮任何要素 ─────────────────────
await deep('region=CN');
const dCN = await drawer();
const selCN = await p.evaluate(() => {
  const m = window.__map;
  const any = (layer, source) =>
    m
      .queryRenderedFeatures({ layers: [layer] })
      .filter((f) => m.getFeatureState({ source, id: f.id })?.selected).length;
  return any('countries-fill', 'countries') + any('china-fill', 'china');
});
ok(dCN.open && dCN.title === '中国', `中国总览抽屉打开（实到 ${dCN.open ? dCN.title : '未开'}）`);
ok(selCN === 0, `中国不点亮任何要素（合规：那版轮廓无九段线，实到 ${selCN}）`);

// ── 7. 认不出的 code：当没写这个参数，不能开一个空抽屉 ──────────
// TD 乍得一篇攻略都没有，不在 pins 里；ZZ 根本不是国家
errs.length = 0;
await deep('region=ZZ');
const dZZ = await drawer();
ok(!dZZ.open, `?region=ZZ 不开抽屉（实到 ${dZZ.open ? dZZ.title : '未开'}）`);
ok(errs.length === 0, `?region=ZZ 不抛错（实到 ${errs.length} 条）`);

// ── 8. 404 页 ───────────────────────────────────────────────────
// 静态服务器的未匹配路径走的是它自己那张英文 404，不是 out/404.html
//（只有 Vercel 会把它当兜底页），所以直接取文件本身。
await p.goto(B + '/404.html', { waitUntil: 'domcontentloaded' });
const nf = await p.evaluate(() => ({
  h1: document.querySelector('h1')?.textContent ?? '',
  robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '',
  outs: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')),
}));
console.log(`\n404：${nf.h1} / robots=${nf.robots} / ${nf.outs.join(' ')}`);
ok(/坐标/.test(nf.h1), `是站内那张中文 404（实到「${nf.h1}」）`);
ok(/noindex/.test(nf.robots), `404 不进索引（robots=${nf.robots}）`);
ok(nf.outs.includes('/') && nf.outs.includes('/guides/'), '两个出口都在（回地图 / 全部攻略）');

// ── 9. 访问统计的 beacon 有没有发出去 ───────────────────────────
// 只断言「请求发出了」，不看状态码：那个路径由 Vercel 平台提供，本机静态服务器
// 必然 404（线上实测 200）。两台机器上的 URL 还不一样，认法见 _harness 的
// isAnalytics——线上是一段随机 hex 目录，最早只按 /_vercel/insights 数，
// 本地 5 条线上 0 条，是这条断言唯一红过的原因。
// 注意对着 next dev 跑时这条必然不过——@vercel/analytics 在 dev 下只打一行 debug。
console.log(`统计请求 ${beacons.length} 条：${beacons[0] ?? '无'}`);
ok(beacons.length > 0, `访问统计脚本接上了（${beacons.length} 条统计请求）`);

await p.screenshot({ path: 'shots/nav-404.png' });
await browser.close();
done();
