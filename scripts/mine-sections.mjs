#!/usr/bin/env node
/**
 * A 段：把「按国家分节」的汇总文档整段抽成结构化特征。**零判断、可重跑**——
 * 国别不是猜的，是文档自己的 `###` 标题写着的。
 *
 *   node scripts/mine-sections.mjs          # 写 data/features/auto/sections/*.json
 *   node scripts/mine-sections.mjs --dry    # 只看会抽出什么，不落盘
 *
 * 产物是**生成物**，别手改：data/features/auto/sections/<dim>.json 每次重跑整体覆盖。
 * 一个抽取脚本一个目录（A2 段在 auto/compare/）：两段都会抽到 pole-material，
 * 平铺在 auto/ 下就是后跑的那个把前一个整份盖掉。
 * 手写的标注在 data/features/claims/<dim>.json，两边由 build-features.mjs 合并。
 * 分开放是因为它们的可信度和维护方式完全不同：auto 的错要去改脚本，claims 的错
 * 改文件本身；混在一个文件里，下次重跑就把手工标注冲掉了。
 *
 * 三条规则都是实测出来的，不是防御性代码：
 *   1. 标题先过 NFKC——`⿊⼭` 用的是康熙部首（U+2FCA U+2F2D），看着就是「黑山」，
 *      字节完全不同，NFKC 之后才相等。
 *   2. `1.墨西哥` `•水箱随处可见的国家` `刚果共和国(布)` 这些壳依次剥掉再认
 *      （corpus.mjs 的 headingCandidates）。
 *   3. 「A 与 B」式标题（捷克与斯洛伐克、波兰,罗马尼亚,匈牙利的电线杆区分…）
 *      拆开 → 每国各一条 claim + 一条 links{kind:'confusable'}。作者把它们写在
 *      一节里，本身就是「这几个容易混」的答案。
 *
 * 认不出的标题一律打出来。这个脚本不许静默丢东西——静默丢的表现是某个国家在
 * /meta 上凭空缺席，没人会发现。
 */
import { loadCorpus, loadDims, nfkc, sectionsOf, sentences, writeJson } from './corpus.mjs';

/**
 * 哪些文档按国家分节、每篇对应哪个维度。
 * 只列这几篇是安全边界：别的文档里出现「美国」这种标题往往是「和美国的区别」，
 * 按标题定国别会认错。
 */
const DOCS = [
  { slug: 'pvxwbo2qd8otr4ts', dim: 'pole-material', note: '各国电线杆meta大汇总（欧）' },
  { slug: 'ngcrbycbg90cdo1s', dim: 'pole-material', note: '各国电线杆meta大汇总（亚，非，大洋）' },
  { slug: 'lfopldqs78yvhrbc', dim: 'pole-material', note: '各国电线杆meta大汇总（北美，南美）' },
  { slug: 'google_special_car', dim: 'cam-car', note: '特殊街景车进阶' },
  { slug: 'water_tank', dim: 'watertank', note: '水箱教程' },
];

/**
 * 「这个国家没有这东西」的记号。google_special_car 里澳大利亚和新西兰那两节
 * 整节就是一句 `> **暂无计划**`——按标题定国别的话会记成「澳大利亚有特殊街景车」，
 * 正好记反。这类节整节丢掉，不是漏抽，是抽对。
 */
const NO_DATA = /暂无|尚无|无计划|待补充|施工中/;
/** 图注不能当证据句：「街景覆盖范围」「地理位置」在 /meta 上等于什么都没说 */
const CAPTION = /^(街景覆盖范围|地理位置|图例?|例图|示例|如下|如图|正文|简介|概述)$/;
/**
 * 只写了拍摄年月的行。google_special_car 用 h4/h5 分岛分年份（`##### 2023年6月`
 * `##### 2024年第三季度`），而 sectionsOf 只切到 h3，这些小标题就留在节内正文里、
 * 比真正的描述句还靠前。不滤掉的话安提瓜、牙买加、圣基茨、圣卢西亚四国的证据句
 * 就是「2023年6月。2024年2月」，而巴巴多斯会用掉配额、把「浅蓝色街景车」挤掉。
 * 整句必须**全部**由日期字符组成才算（末尾允许跟一个「覆盖/更新」这类动词），
 * 所以「2023年6月起车顶改为黄色」不会被误伤。
 */
const DATE_LINE = /^(?=.*\d)[\d一二三四〇\s年月日季度第.~\-—－至到、，,]+(?:覆盖|更新|拍摄|上线|新增)?$/;

/** 洲名：h2 祖先里写着的。给小测出干扰项用（同洲的国家才像样） */
const CONTINENT = /^(亚洲|欧洲|非洲|大洋洲|北美洲|南美洲|美洲|中美洲|加勒比|太平洋|大西洋|印度洋|拉美|中东)/;
const cleanContinent = (s) => nfkc(s).replace(/大陆|岛屿|地区/g, '').trim();

/** 「A 与 B 的电线杆区分」→ ['A','B']；不是多国标题就返回 null */
function splitMulti(heading) {
  const bare = nfkc(heading)
    .replace(/^\d+[.、)]\s*/, '')
    .replace(/的?(电线杆)?区分$/, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();
  if (!/[与和、，,]/.test(bare)) return null;
  const parts = bare.split(/[与和、，,]/).map((s) => s.trim()).filter(Boolean);
  return parts.length >= 2 ? parts : null;
}

const DRY = process.argv.includes('--dry');
const C = loadCorpus();
const dims = new Map(loadDims().map((d) => [d.id, d]));

/** dim → claims；links 单独一份 */
const byDim = new Map();
const links = [];
const unresolved = [];
const skipped = [];
const negative = [];
const empty = [];
let sections = 0;

for (const { slug, dim, note } of DOCS) {
  const doc = C.bySlug(slug);
  if (!doc) { console.error(`✗ 语料里没有 ${slug}（${note}）`); process.exit(1); }
  if (!dims.has(dim)) { console.error(`✗ dims.json 里没有 ${dim}`); process.exit(1); }
  const seen = new Set();
  let continent = null;

  for (const sec of sectionsOf(doc.md)) {
    if (!sec.depth || !sec.heading) continue;
    sections++;
    // 洲是 h1/h2 上写的，往下继承到每个国家节
    const c = cleanContinent(sec.heading);
    if (CONTINENT.test(c) && sec.depth <= 2) continent = c;

    const hit = C.resolveHeading(sec.heading);
    const multi = hit ? null : splitMulti(sec.heading);
    const parts = hit
      ? [hit]
      : (multi ?? []).map((n) => C.resolve(n)).filter(Boolean);

    if (!parts.length) {
      unresolved.push({ slug, depth: sec.depth, heading: sec.heading });
      continue;
    }
    // 多国标题里有认不出的成员就整节退回：只抽一半会把「这几个容易混」记成
    // 一条缺人的关系，比不抽更糟
    if (multi && parts.length !== multi.length) {
      unresolved.push({ slug, depth: sec.depth, heading: sec.heading, half: true });
      continue;
    }

    if (NO_DATA.test(sec.text)) {
      negative.push({ slug, heading: sec.heading, text: sec.text.replace(/\s+/g, ' ').slice(0, 40) });
      continue;
    }
    const text = evidence(sec.text);
    const imgs = sec.images;
    // 证据是硬要求：一句话或一张图，两样都没有就不是 claim。
    // 「英国与爱尔兰的电线杆区分」那节正文是空的——claim 不出，
    // 但标题本身仍是「这两个容易混」的答案，links 那条照记。
    const claimable = Boolean(text || imgs.length);
    if (!claimable) empty.push({ slug, heading: sec.heading });

    const codes = [];
    for (const p of parts) {
      if (!C.hasCode(p.code)) {
        skipped.push({ slug, heading: sec.heading, code: p.code });
        continue;
      }
      const key = `${p.code}|${sec.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      codes.push(p.code);
      if (!claimable) continue;
      if (!byDim.has(dim)) byDim.set(dim, []);
      byDim.get(dim).push({
        c: p.code,
        kind: p.kind,
        text,
        src: { slug, anchor: sec.id, heading: sec.heading },
        region: continent,
        imgs,
      });
    }
    if (multi && codes.length >= 2) {
      links.push({
        from: codes[0],
        to: codes.slice(1),
        dim,
        kind: 'confusable',
        text: `作者把它们写在同一节里：${sec.heading}`,
        src: { slug, anchor: sec.id, heading: sec.heading },
      });
    }
  }
}

/**
 * 证据句：这一节开头的一两句。整节全塞进去在 /meta 上是一堵墙，
 * 而只取半句话又看不出说的是什么，所以攒到 40 字为止、最多两句、硬顶 180 字。
 * 加粗标记要剥掉——UI 上会原样显示成星号。
 */
function evidence(text) {
  const out = [];
  for (const s of sentences(text.replace(/\*+/g, ''))) {
    if (CAPTION.test(s) || DATE_LINE.test(s)) continue;
    out.push(s);
    if (out.join('。').length >= 40 || out.length >= 2) break;
  }
  return out.join('。').slice(0, 180);
}

// ── 落盘 ────────────────────────────────────────────────────────────────
const stamp = (dim, claims) => ({
  _doc: [
    'scripts/mine-sections.mjs 的产物，**别手改**：每次重跑整体覆盖。',
    '手写标注放 data/features/claims/<dim>.json，build-features.mjs 会把两边合并。',
    'c=ISO2 或省份 adcode；src.anchor 是 lib/headings.mjs 算的锚点，',
    '`/guide/<slug>/#<anchor>` 一定跳得中；imgs 是 data/image-map.json 的 key（语雀原链），',
    '取图统一走 lib/image-map.mjs 的 resolveImageMeta，不在这里派生 R2 地址。',
  ],
  dim,
  source: 'auto:sections',
  claims: claims.sort((a, b) => a.c.localeCompare(b.c) || a.src.slug.localeCompare(b.src.slug)),
});

console.log(`\n扫了 ${DOCS.length} 篇、${sections} 个标题节\n`);
for (const [dim, claims] of [...byDim].sort()) {
  const cs = new Set(claims.map((c) => c.c));
  const imgs = claims.reduce((n, c) => n + c.imgs.length, 0);
  const noImg = claims.filter((c) => !c.imgs.length).length;
  const noText = claims.filter((c) => !c.text).length;
  console.log(
    `${dim.padEnd(16)} ${String(claims.length).padStart(3)} 条 / ${cs.size} 个地区 / ${imgs} 张图` +
      `${noImg ? `（${noImg} 条没图）` : ''}${noText ? `（${noText} 条没证据句）` : ''}`,
  );
  if (!DRY) console.log('  → ' + writeJson(`data/features/auto/sections/${dim}.json`, stamp(dim, claims)).replace(process.cwd() + '/', ''));
}
if (links.length) {
  links.sort((a, b) => a.from.localeCompare(b.from));
  if (!DRY) {
    writeJson('data/features/auto/sections/links.json', {
      _doc: [
        'A 段自动抽出的跨国关系（生成物，别手改）：作者把几个国家写在同一节里，',
        '本身就是「这几个容易混」的答案。手写的关系放 data/features/links.json。',
      ],
      source: 'auto:sections',
      links,
    });
  }
  console.log(`\nlinks ${links.length} 条：` + links.map((l) => [l.from, ...l.to].join('↔')).join('，'));
}

if (negative.length) {
  console.log(`\n整节丢掉 ${negative.length} 个（写的是「没有这东西」，按标题定国别正好记反）：`);
  for (const n of negative) console.log(`  ${n.heading} —— ${n.text}`);
}
if (empty.length) {
  console.log(`\n没证据也没图的 ${empty.length} 节（不出 claim；多国标题的关系仍记在 links 里）：`);
  for (const e of empty) console.log(`  ${e.slug} ${e.heading}`);
}
if (skipped.length) {
  console.log(`\n跳过 ${skipped.length} 节（认得出是什么，但地图上没有面要素、也没有攻略）：`);
  for (const s of skipped) console.log(`  ${s.heading} → ${s.code}`);
}
console.log(`\n认不出国别的标题 ${unresolved.length} 个（多数是「概述」「亚洲」这种结构标题，正常）：`);
for (const u of unresolved) console.log(`  ${u.slug} h${u.depth} ${u.heading}${u.half ? '  ← 多国标题里有成员认不出，整节退回' : ''}`);
