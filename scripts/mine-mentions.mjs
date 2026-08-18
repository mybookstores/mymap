#!/usr/bin/env node
/**
 * B 段：把**正文里作者手写的跨国参照**抽成关系。这是三段抽取里最便宜的一段——
 * 「在意大利也有同样的护栏末端」这句话，作者已经替我们做完了判断：哪两国共享、
 * 共享在哪个特征上、凭什么这么说。关键词猜不出这个，只有人写得出来。
 *
 *   node scripts/mine-mentions.mjs        # 写 data/features/auto/mentions/links.json
 *   node scripts/mine-mentions.mjs --dry  # 只看会抽出什么（逐条列出，用来核对）
 *
 * 一句话要进来，四道关：
 *   1. 句子里提到别的地区（`mentionMatcher` 全等匹配，长名优先）；
 *   2. 两个地区不是同一个地方、也不是一个包着另一个。「云南的电线杆和缅甸的类似」
 *      是有用的（真邻国参照），「中国的电线杆和海南一样」不是（海南在中国里），
 *      香港那篇提到「香港」也不是（810000 和 HK 是同一个地方的两个码）；
 *   3. 有对照词（也 / 同样 / 类似 / 区分 / 不同…）——没有对照词的「意大利在欧洲」不是参照；
 *   4. 判得出维度（`dims.json` 的 kw 命中数最高的那个）。
 *
 * 三个实测出来的坑：
 *
 * 1. **地名被更长的地名吞掉。** `mentionMatcher` 做的是子串匹配（正文里国名没有边界可依），
 *    于是「加纳利群岛」里有加纳、「沿海地区」里有海地、「拉美国家」里有美国、
 *    「约旦河西岸」里有约旦、「不列颠哥伦比亚」里有哥伦比亚，山口县那句「中国地方」
 *    说的是日本的中国地方。下面 FALSE 那张表每一条都对应实测到的句子，不预防性堆。
 * 2. **和 A/A2 段撞车。** 捷克↔斯洛伐克在 A 段（同一节标题）、A2 段（对比表）、
 *    B 段（正文里互相提）会各出一条 pole-material 关系。同一条关系在 /meta 上列三遍
 *    是噪声，所以这里读一遍已有的 links 文件，撞了就跳过并计数——不是静默丢。
 * 3. **`coverage` 不出关系。** 「其他有街景覆盖的德语国家是德国和瑞士」判出来的维度是
 *    街景覆盖，但它说的是「谷歌开车去过哪」，不是「街上看得见什么」。挂到特征关系上，
 *    /meta 的「街景覆盖」下就会列出一堆没法用来定位的对照。
 */
import {
  dimMatcher,
  exists,
  loadCorpus,
  loadDims,
  mentionMatcher,
  nfkc,
  readJson,
  sectionsOf,
  sentences,
  stripMd,
  writeJson,
} from './corpus.mjs';

/** 对照词 → kind。**按顺序取第一个命中，所以具体的排在前面**（理由见每条注释） */
const KINDS = [
  // 「用来区分老挝和泰国」——作者明说这是个区分点，最强的信号
  [/区分|区别|弄混|混淆|辨别/, 'confusable'],
  // 「与俄罗斯类似，但…」——「类似」要盖过后面的「但」，不然全成 confusable
  [/类似|相似|相近|接近|差不多|颇有|模仿/, 'similar'],
  // 差异词排在 same 前面：「和附近的泰国和柬埔寨不同，这两国都使用白色牌照」
  // 里同时有「不同」和「都」，说的是差异。「不一样」也在这儿——它含着「一样」，
  // 放在 same 后面会被「一样」先接走（实测：卢森堡那条「与此很不一样」判成了 same）
  [/不一样|不同|不像|相反|而不是/, 'confusable'],
  // 「在意大利也有同样的护栏末端」
  [/也|同样|亦|一样|相同|同为|同属|都/, 'same'],
  // 「注意，爱沙尼亚…」——排在 same 后面：「注意，玻利维亚偶尔也用」该判 same
  [/注意/, 'confusable'],
];

/**
 * 假地名：地名被更长的地名或词组吞掉。左边是**吞掉它的那个词**，右边是被误认的码。
 * 判的是位置重叠——句子里另有一处真提到这个国家的，那处照样算。
 */
const FALSE = [
  [/加纳利/, 'GH'], // 西班牙的加纳利群岛
  [/中国地方/, 'CN'], // 日本山口县那句：日本的中国地方（Chūgoku）
  [/中非常/, 'CF'], // 「在…中非常常见」
  [/(?:沿|地中|波罗的|黑|红|里)海地区/, 'HT'], // 沿海地区 / 地中海地区 / 波罗的海地区
  [/(?:拉|南|北|中)美国家/, 'US'], // 拉美国家 / 南美国家
  [/约旦河/, 'JO'], // 约旦河西岸（以色列车牌那句）
  [/利比里亚\s*[（(]?Liberia/i, 'LR'], // 哥斯达黎加的利比里亚镇
  [/不列颠哥伦比亚|哥伦比亚省/, 'CO'], // 加拿大的不列颠哥伦比亚省
  [/印度洋/, 'IN'],
  [/印度教/, 'IN'], // 「印度教寺庙」说的是宗教，不是那个国家
  [/日本海/, 'JP'],
  [/长白山西路/, '140000'], // 长春那条路，不是山西
  [/新墨西哥/, 'MX'], // 美国的新墨西哥州
  [/尼日尔州/, 'NE'], // 尼日利亚的尼日尔州（同名，一个是州一个是国）
  [/纽芬兰/, 'FI'], // 加拿大的纽芬兰，里面有「芬兰」
  [/马里兰|马里蒂马/, 'ML'], // 美国马里兰州、意大利 Cupra Marittima
  [/埃马里/, 'ML'], // 爱沙尼亚的埃马里（Ämari）
  [/普巴林加/, 'BH'], // 印尼的普巴林加（Purbalingga）
  [/凡湖北岸|湖北岸/, '420000'], // 土耳其凡湖的北岸，不是湖北省
  [/蒙古文|蒙古语|蒙古族/, 'MN'], // 内蒙古那些句子说的是文字和民族
  [/朝鲜文|朝鲜语|朝鲜族/, 'KP'], // 同上，延边那几句
  [/中国香港|中国台湾/, 'CN'], // 「中国香港同样左行」里的 CN 是修饰语，HK/TW 才是主体
  [/意大利五针松|意大利柏|意大利石松/, 'IT'], // 树种名带国名（拉曼恰那句）
  [/苏丹草原|苏丹萨瓦纳/, 'SD'], // 植被带名（Sudan Savanna），跨十几国
];

/** 这些维度不出关系（理由见文件头第 3 条） */
const SKIP_DIMS = new Set(['coverage']);

/**
 * 逐条判断表。key 是 `<slug>#<anchor>|<句头 12 字>`，value：
 *   null                 这句不出关系（不是特征参照 / 维度判错且没有对的维度可给）
 *   { dim, kind, to }    覆盖自动判的结果（只写要改的那个字段）
 * 用句头而不是序号：文档重新同步后序号会整体挪，句头不会。
 * 表里有 key 但语料里找不到的，脚本会报出来——别让它悄悄失效。
 *
 * 这 29 条是把 --dry 的 340 条逐条读完标出来的。三类误判自动判不出来，只能人看：
 * 「边境」句（本国的地形/道路延伸到某国边境，不是两国共享）、语言与树种名里的国名、
 * 以及把否定句读成共享（「不同于新疆、西藏，吉林没有特殊文字」）。
 */
const FIX = {
  // ── 不是特征参照 ─────────────────────────────────────────────────────
  'tianjin#3-2-2-铁路|武清站,位于武清城区南侧': null, // 「模仿意大利建筑风格的武清佛罗伦萨小镇」，一个楼盘
  'jilin#简介|满洲式建筑不仅有中、日、': null, // 「印度式拱窗」是兴亚式建筑的元素列举
  'switzerland#step-2-regional-and-canton-specific-clues-区域特定线索|石墙主要分布在汝拉山脉,': null, // 「使用意大利语的地区」指瑞士境内
  'shanghai#公交|据说,上海公交每天都能运': null, // 「运输一个新加坡的总人口」——量词
  'namibia#第一步-识别纳米比亚|许多休息站与路口都能发现': null, // 垃圾桶涂成尼日利亚国旗配色，不是两国共享特征
  'usa_mistystar_observer#3-4埃尔帕索|埃尔帕索使用的红绿灯和奥': null, // 「西班牙语」在这儿是埃尔帕索与奥斯汀的区分点
  'oman#道路|图中黑色实线为国界线,其': null, // 一张图的方位说明
  // 这两句都在讲拉丁字母通例（华南方言的拼音那一节），与葡萄牙这个国家无关。
  // 两句同 key，前一句 null 掉之后后一句会顶上来，所以两条都得写
  'china_match_beginner#华南地区|葡萄牙语也是一种采用拉丁': null,
  'china_match_beginner#华南地区|与英语不同的是,葡萄牙语': null,
  'a_learnable_chile#第一部分-卢塔河谷路段|译者注:大丝葵原产于墨西': null, // 译者注在讲树种原产地
  'san-marino#第一部分-辨别圣马力诺|很多路牌上都写有附近的意': null, // 路牌上的意大利地名是指路内容，不是路牌配色
  'metas_and_tips_for_south_africa#电线杆|"["杆_Mani-to': null, // 关系本身对（曼尼托巴），但证据句是表格乱码，不能拿去 /meta 展示
  'jilin#摘要|辨识方面,不同于新疆、西': null, // 否定句：吉林**没有**特殊文字线索，两边不是共享而是相反
  // 「本国的东西一直延伸到某国边境」——讲的是自己境内的分布，不是两国共享
  'france_tips_for_geoguessr#阿尔卑斯山地区的房屋|另一个值得注意的建筑风格': null, // 法国东部靠近瑞士边境
  'yunnan#德宏傣族景颇族自治州|德宏州,全称德宏傣族景颇': null, // 三面被缅甸包围
  'a_learnable_argentina#米西奥内斯省|米西奥内斯省位于东北部,': null, // 东与巴西交界
  'liechtenstein#景观与植被|从列支敦士登东北部的Be': null, // 延伸到奥地利边境
  'guide_to_regionguess_turkey#农业|水稻在希腊边境沿线及巴勒': null, // 希腊边境沿线的水稻，土耳其境内
  'mongolia#道路|乔伊尔公路(TheCho': null, // 延伸到中国边境的扎门乌德
  'senegal#街景车|沿着毛里塔尼亚边境,从马': null, // 沿着毛里塔尼亚边境的土路
  'france#建筑|其他分布地区包括比利时边': null, // 比利时边境附近，而且说的是屋顶不是路面
  'bolivia#第二部分-辨别具体区域|与之相反,南半部分的草原': null, // 西南方向通往智利的道路

  // ── 维度判错 / 强弱判错 ──────────────────────────────────────────────
  'botswana#第一步-识别博茨瓦纳|黄色外线也存在于其他一些': { dim: 'line-edge' }, // 说的是黄色路缘外线，被 climate 的「干旱」抢走了
  'usa_mistystar_observer#4-芬兰语|在密歇根州上半岛的汉考克': { dim: 'script', kind: 'confusable' }, // 路牌上有芬兰语——看见芬兰语不等于在芬兰
  'a_learnable_chile#第三部分-劳卡国家公园路段|你也可以在路边找到智利的': { kind: 'similar' }, // 「长得像西班牙路桩」
  'namibia#第一步-识别纳米比亚|很多纳米比亚的老建筑也能': { kind: 'similar' }, // 「反映出德国的风格」
  'yunnan#昭通市|该道路的辨别特征是整条路': { kind: 'same' }, // 云南这段路上是四川式护栏，共享而不是区分
  'ukraine#第1-1部分-乌克兰特征技巧|大多数乡村道路都有很多坑': { kind: 'confusable' }, // 「而俄罗斯的道路通常要好一些」
  'czechia#第1-2部分-与斯洛伐克不同|总的来说,斯洛伐克有更多': { kind: 'confusable' }, // 整节就叫「与斯洛伐克不同」
  'thailand#第一步-认识泰国|在东南亚,这种水泥路在菲': { to: ['PH'] }, // 原句写着「但在印度尼西亚不太常见」，印尼不算共享
};

const DRY = process.argv.includes('--dry');
const C = loadCorpus();
const dims = loadDims();
const matchers = dims.map(dimMatcher);
const dimName = new Map(dims.map((d) => [d.id, d.name]));
const mention = mentionMatcher(C.isoOfName);

const isProvince = (code) => Boolean(C.mapping.provinces?.[code]);

/**
 * 两个码指着同一个地方、或者一个包着另一个 —— 连起来说「这两个地区共享特征」
 * 是句废话。中国的省份文档 ↔ CN 是包含；810000（香港特别行政区）↔ HK 是同一个
 * 地方在两张表里的两个码（省份表按 adcode、地图标注层按 ISO2，名字都叫「香港」）。
 * 省份 ↔ 外国**不**在此列：「云南的电线杆和缅甸的类似」是真参照，该留。
 */
const nested = (a, b) => {
  const p = isProvince(a) ? a : isProvince(b) ? b : null;
  if (!p) return false;
  const other = p === a ? b : a;
  return other === 'CN' || (p === '810000' && other === 'HK');
};

/** 已有的关系（A 段标题级 + A2 段对比表 + 手写），撞了就跳过 */
const taken = new Set();
for (const p of [
  'data/features/auto/sections/links.json',
  'data/features/auto/compare/links.json',
  'data/features/links.json',
]) {
  if (!exists(p)) continue;
  for (const l of readJson(p).links ?? []) taken.add(`${l.dim}|${[l.from, ...l.to].sort().join('-')}`);
}

const report = { false: [], skipDim: [], nested: [], dup: [], kept: [], fixes: new Set() };
const links = [];
const linkKeys = new Set();

for (const doc of C.docs) {
  if (!doc.code) continue; // 专题文档没有本国，参照的 from 无从谈起
  const own = doc.code;

  for (const sec of sectionsOf(doc.md)) {
    for (const raw of sentences(sec.text)) {
      const s = nfkc(stripMd(raw).replace(/\*+/g, '').trim());
      if (!s) continue;

      // 假地名的位置先算出来：判某个提及是不是被吞掉，要看位置重叠
      const falseSpans = [];
      for (const [re, code] of FALSE) {
        for (const m of s.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))) {
          falseSpans.push({ code, at: m.index, end: m.index + m[0].length });
        }
      }

      const to = [];
      for (const m of mention(s)) {
        if (m.code === own || !C.hasCode(m.code)) continue;
        // 每一处出现都被假地名盖住，才算假提及
        const spots = [...s.matchAll(new RegExp(m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].map((x) => ({
          at: x.index,
          end: x.index + m.name.length,
        }));
        const allFake = spots.every((sp) =>
          falseSpans.some((f) => f.code === m.code && sp.at < f.end && f.at < sp.end),
        );
        if (allFake) {
          report.false.push({ slug: doc.slug, name: m.name, s: s.slice(0, 52) });
          continue;
        }
        if (nested(own, m.code)) {
          report.nested.push({ slug: doc.slug, from: own, to: m.code, name: m.name, s: s.slice(0, 46) });
          continue;
        }
        to.push(m.code);
      }
      if (!to.length) continue;

      const kind = KINDS.find(([re]) => re.test(s))?.[1];
      if (!kind) continue; // 没有对照词：只是提到了那个国家

      let dim = null;
      let n = 0;
      for (const m of matchers) {
        const h = m.hits(s).length;
        if (h > n) { n = h; dim = m.id; }
      }

      const key = `${doc.slug}#${sec.id}|${s.replace(/\s/g, '').slice(0, 12)}`;
      let fix;
      if (key in FIX) {
        report.fixes.add(key);
        fix = FIX[key];
        if (fix === null) continue;
      }
      dim = fix?.dim ?? dim;
      if (!dim) continue;
      if (SKIP_DIMS.has(dim)) {
        report.skipDim.push({ dim, slug: doc.slug, s: s.slice(0, 56) });
        continue;
      }

      // FIX 可以裁 to：「这种水泥路在菲律宾同样很常见，但在印度尼西亚不太常见」
      // 一句里既有共享的也有不共享的，整条丢掉可惜，把不共享的那个摘出去就行
      const tos = fix?.to ?? to;
      const k = `${dim}|${[own, ...tos].sort().join('-')}`;
      if (taken.has(k)) {
        report.dup.push({ dim, k, slug: doc.slug, s: s.slice(0, 46) });
        continue;
      }
      if (linkKeys.has(k)) continue; // 本段自己重复（同一组国家同一维度在两句里都提到）
      linkKeys.add(k);

      const l = {
        from: own,
        to: tos,
        dim,
        kind: fix?.kind ?? kind,
        text: s.slice(0, 180),
        src: { slug: doc.slug, anchor: sec.id, heading: sec.heading },
      };
      links.push(l);
      report.kept.push(l);
    }
  }
}

// ── 落盘 ────────────────────────────────────────────────────────────────
links.sort((a, b) => (a.dim ?? '').localeCompare(b.dim ?? '') || a.from.localeCompare(b.from));

console.log(`${links.length} 条跨国参照，来自 ${new Set(links.map((l) => l.src.slug)).size} 篇\n`);
const byDim = new Map();
for (const l of links) byDim.set(l.dim, (byDim.get(l.dim) ?? 0) + 1);
for (const [d, k] of [...byDim].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${d.padEnd(16)} ${String(k).padStart(3)} 条  ${dimName.get(d) ?? ''}`);
}
const byKind = new Map();
for (const l of links) byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + 1);
console.log(`  ${[...byKind].map(([k, v]) => `${k} ${v}`).join(' · ')}`);

console.log(
  `\n没收进来的：假地名 ${report.false.length}、同地或包含（中国↔省份）${report.nested.length}、` +
    `街景覆盖 ${report.skipDim.length}、与 A/A2 段重复 ${report.dup.length}`,
);

if (DRY) {
  console.log(`\n逐条列出（--dry 才列，用来核对）：`);
  for (const l of links) {
    console.log(
      `  ${l.dim.padEnd(14)} ${l.kind.padEnd(10)} ${l.from}→${l.to.join(',')}\n` +
        `        ${l.text.slice(0, 88)}\n        ${l.src.slug}#${l.src.anchor}|${l.text.replace(/\s/g, '').slice(0, 12)}`,
    );
  }
  console.log(`\n假地名挡掉的 ${report.false.length} 处：`);
  for (const r of report.false) console.log(`  ${r.slug.padEnd(20)} 「${r.name}」 ${r.s}`);
  console.log(`\n与 A/A2 段重复的 ${report.dup.length} 处：`);
  for (const r of report.dup) console.log(`  ${r.k.padEnd(28)} ${r.s}`);
  console.log(`\n街景覆盖挡掉的 ${report.skipDim.length} 处：`);
  for (const r of report.skipDim) console.log(`  ${r.slug.padEnd(20)} ${r.s}`);
}

const stale = Object.keys(FIX).filter((k) => !report.fixes.has(k));
if (stale.length) {
  console.log(`\n⚠ FIX 里 ${stale.length} 条对不上语料（文档改过？这几条已经不起作用了）：`);
  for (const k of stale) console.log(`  ${k}`);
}

if (!DRY) {
  writeJson('data/features/auto/mentions/links.json', {
    _doc: [
      'scripts/mine-mentions.mjs 的产物（B 段），**别手改**：每次重跑整体覆盖。',
      '来源是国别/省份攻略正文里作者手写的跨国参照句（「在意大利也有同样的…」）。',
      'kind：same 也有 / similar 相似但有别 / confusable 需要区分。',
      '与 A 段（同一节标题）、A2 段（对比表）重复的关系已在生成时跳过。',
    ],
    source: 'auto:mentions',
    links,
  });
}
