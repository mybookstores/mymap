#!/usr/bin/env node
/**
 * 把散在 data/features/ 下的三种来源合成前端产物，并且**逐条校验**：
 *
 *   data/features/auto/<段>/<dim>.json  脚本抽的（整体覆盖）：
 *        sections=A 段（按国家分节的汇总文档）、compare=A2 段（共有/独有/易混段落）、
 *        mentions=B 段（正文里作者手写的跨国参照，只出 links.json，不出 claim）
 *   data/features/claims/<dim>.json  手写标注的（C 段，增量）
 *   data/features/{links,facts,taxonomy}.json  手写的关系 / 外部常识 / 受控取值
 *        ↓
 *   public/data/features.json        /meta 特征反查页 + 文章页「相似的国家」
 *   public/data/quiz.json            /quiz 看图猜国家题库
 *
 *   node scripts/build-features.mjs           # 校验 + 写产物（prebuild 里跑这个）
 *   node scripts/build-features.mjs --verify  # 只校验，不落盘
 *
 * 校验不是可选步骤，任何一条不过就非零退出、把构建拦住。要拦的是**静默错**——
 * 这几类错误页面都照常打开，只是「去看证据」那条路是死的，没人会发现：
 *   · anchor 不在文档的标题里 → `/guide/<slug>/#<anchor>` 打开了但位置不对
 *   · c 不在 mapping/geojson 里 → /meta 上列出一个地图上点不到的国家
 *   · 图 key 不在 image-map.json 里 → 题目是个碎图标
 * 探针查得出白屏，查不出这些，所以这道关必须在构建期。
 *
 * 题库另有两条只有生成期才知道的规则：
 *   1. 一张图在多个国家的节里出现过 → 整张排除。多国标题（「捷克与斯洛伐克」）
 *      下的图没有唯一答案，出成题就是错题。
 *   2. 每个（维度, 地区）最多 PER_REGION 张。伊朗一个国家在特殊街景车里有 117 张，
 *      不设上限的话半套题都在问伊朗。
 */
import fs from 'node:fs';
import path from 'node:path';
import { extractHeadings } from '../lib/headings.mjs';
import { resolveImageMeta, resolveImageThumb } from '../lib/image-map.mjs';
import { ROOT, exists, loadCorpus, loadDimsFile, read, readJson, writeJson } from './corpus.mjs';

/** 同一个（维度, 地区）最多出几张题图 */
const PER_REGION = 4;

const VERIFY_ONLY = process.argv.includes('--verify');

const C = loadCorpus();
const dimsFile = loadDimsFile();
const dims = dimsFile.dims;
/** 家族 id → 中文名。/meta 按它分栏，所以缺一个就是页面上一栏没标题 */
const families = dimsFile.families ?? {};
const dimById = new Map(dims.map((d) => [d.id, d]));

/** 校验失败收集起来一次全报，别让人跑一次修一条 */
const errors = [];
const warns = [];
let assertions = 0;
const check = (ok, msg) => {
  assertions++;
  if (!ok) errors.push(msg);
  return ok;
};

// ── 地区显示名：ISO2/adcode → 中文名 ───────────────────────────────────────
// mapping 里是正式名（「印度尼西亚」），geojson 标注层是短名（「印尼」）。
// /meta 和 /quiz 的选项都要短名——四个选项挤在一行，「刚果民主共和国」会撑爆。
const shortName = new Map();
for (const f of JSON.parse(read('public/geo/countries-labels.geojson')).features) {
  shortName.set(f.properties.iso2, f.properties.nameZh);
}
for (const f of JSON.parse(read('public/geo/china-labels.geojson')).features) {
  shortName.set(String(f.properties.adcode), f.properties.name);
}
const nameOf = (code) =>
  shortName.get(code) ??
  C.mapping.countries?.[code]?.name ??
  C.mapping.provinces?.[code]?.name ??
  null;

/** slug → 该文档所有标题锚点。anchor 校验就靠它 */
const anchorCache = new Map();
function anchorsOf(slug) {
  if (anchorCache.has(slug)) return anchorCache.get(slug);
  let set = null;
  const file = path.join(ROOT, `content/raw/${slug}.md`);
  if (fs.existsSync(file)) {
    const body = fs.readFileSync(file, 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
    set = new Set(extractHeadings(body).map((h) => h.id));
  }
  anchorCache.set(slug, set);
  return set;
}

// ── 读入 ────────────────────────────────────────────────────────────────
const taxonomy = exists('data/features/taxonomy.json')
  ? readJson('data/features/taxonomy.json').values ?? {}
  : {};

const listJson = (dir) =>
  exists(dir)
    ? fs
        .readdirSync(path.join(ROOT, dir))
        .filter((f) => f.endsWith('.json'))
        .sort()
    : [];

/** dim → claims（auto 与 claims 合成一条流，只有 source 字段不同） */
const claimsByDim = new Map();
const push = (dim, claim) => {
  if (!claimsByDim.has(dim)) claimsByDim.set(dim, []);
  claimsByDim.get(dim).push(claim);
};

/**
 * auto 下**一个抽取脚本一个目录**（`sections` = A 段汇总文档、`compare` = A2 段比较段落）。
 * 平铺过就出过问题：两段都会抽到 pole-material，后跑的那个把前一个整份盖掉，
 * 而两边都是「重跑即覆盖」的产物，谁也看不出少了一半。目录一分，各自覆盖各自的。
 */
const autoDirs = fs
  .readdirSync(path.join(ROOT, 'data/features/auto'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => `data/features/auto/${d.name}`)
  .sort();

for (const [dir, source] of [...autoDirs.map((d) => [d, 'auto']), ['data/features/claims', 'manual']]) {
  for (const file of listJson(dir)) {
    if (file === 'links.json') continue; // 关系单独一份，不是 claim
    const dim = file.replace(/\.json$/, '');
    const doc = readJson(`${dir}/${file}`);
    check(dimById.has(dim), `${dir}/${file}：dims.json 里没有维度 ${dim}`);
    check(doc.dim === dim, `${dir}/${file}：文件名与 dim 字段不一致（${doc.dim}）`);
    for (const c of doc.claims ?? []) push(dim, { ...c, source });
  }
}

/**
 * 同一句证据 auto 抽过、我又手工标了取值：这不是重复，是升级。auto 那条带图没有 `v`
 * （A/A2 段整节抽，说不出取值），manual 那条有 `v` 没有图。合成一条：图留下、取值并上、
 * 算 manual（取值是手判的）。不合的话 /meta 上同一句会并排出现两遍，校验也当重复报错——
 * 那等于逼我为了绕开校验放弃给这句标取值。
 */
{
  const keyOf = (c) => `${c.c}|${c.src?.slug ?? ''}#${c.src?.anchor ?? ''}|${c.text ?? ''}`;
  let upgraded = 0;
  for (const [dim, claims] of claimsByDim) {
    const manual = new Map();
    for (const c of claims) if (c.source === 'manual') manual.set(keyOf(c), c);
    if (!manual.size) continue;
    const kept = [];
    for (const c of claims) {
      const m = c.source === 'auto' && manual.get(keyOf(c));
      if (!m) {
        kept.push(c);
        continue;
      }
      m.imgs = [...new Set([...(m.imgs ?? []), ...(c.imgs ?? [])])];
      upgraded++;
    }
    claimsByDim.set(dim, kept);
  }
  if (upgraded) console.log(`· 手工取值升级 ${upgraded} 条 auto 断言（同句合成一条，图留下）`);
}

const links = [];
for (const [file, source] of [
  ...autoDirs.map((d) => [`${d}/links.json`, 'auto']),
  ['data/features/links.json', 'manual'],
]) {
  if (!exists(file)) continue;
  for (const l of readJson(file).links ?? []) links.push({ ...l, source });
}

/**
 * 外部常识（行驶方向这类「查一次永远成立」的事实）。语料里作者不写是合理的，
 * 但它没有证据句和出处——所以走单独的 source:'fact'，前端要与有证据的 claim
 * 视觉上分开。数据可信度不能被 UI 抹平。
 */
if (exists('data/features/facts.json')) {
  const f = readJson('data/features/facts.json');
  // 有原文出处、且**说了取值**的断言优先，常识只补空缺：语料里能引到「乌干达行驶
  // 方向为左行」，就不该再挂一条没出处的同话。反过来，只判断「这一维度有没有条目」
  // 是不够的——A/A2 段抽出来的 auto 条目大多没有 v（整节比较、只带图），
  // 它没说是哪边，压掉常识就等于把这个地区的行驶方向抹成空白。
  let filled = 0;
  let skipped = 0;
  const stated = new Set();
  for (const [dim, claims] of claimsByDim)
    for (const c of claims) if (c.v?.length) stated.add(`${dim}|${c.c}`);
  for (const [dim, entries] of Object.entries(f.facts ?? {})) {
    check(dimById.has(dim), `facts.json：dims.json 里没有维度 ${dim}`);
    for (const [c, v] of Object.entries(entries)) {
      if (stated.has(`${dim}|${c}`)) {
        skipped++;
        continue;
      }
      push(dim, { c, v: Array.isArray(v) ? v : [v], source: 'fact', imgs: [] });
      filled++;
    }
  }
  console.log(`· 常识补录 ${filled} 条（另有 ${skipped} 条已有带取值的原文断言，让位）`);
}

// ── 逐条校验 ─────────────────────────────────────────────────────────────
// 先校 dims.json 自己：家族名缺一个，/meta 上就多出一栏没有标题的孤儿维度
for (const d of dims)
  check(Boolean(families[d.family]), `dims.json：维度 ${d.id} 的家族 ${d.family} 不在 families 里`);

/** (dim,img) → 出现过的地区集合。一张图落在多个国家名下就没有唯一答案 */
const ownersOfImg = new Map();
const seenClaim = new Set();

for (const [dim, claims] of claimsByDim) {
  for (const c of claims) {
    const at = `${dim}/${c.c}${c.src ? `@${c.src.slug}#${c.src.anchor}` : ''}`;
    check(Boolean(nameOf(c.c)) && C.hasCode(c.c), `${at}：地区码不在 mapping/geojson 里`);

    if (c.source === 'fact') {
      check(Array.isArray(c.v) && c.v.length > 0, `${at}：facts 条目没有取值`);
    } else {
      // 证据是硬要求：一句话或一张图。两样都没有的条目在 /meta 上等于什么都没说
      check(Boolean(c.text) || (c.imgs?.length ?? 0) > 0, `${at}：既没有证据句也没有图`);
      check(Boolean(c.src?.slug && c.src?.anchor), `${at}：缺 src.slug / src.anchor`);
      const anchors = anchorsOf(c.src?.slug);
      if (check(anchors !== null, `${at}：content/raw/${c.src?.slug}.md 不存在`)) {
        check(anchors.has(c.src.anchor), `${at}：锚点不在文档标题里（深链会跳不中）`);
      }
    }

    if (c.v?.length && taxonomy[dim]) {
      for (const v of c.v) check(taxonomy[dim].includes(v), `${at}：取值 ${v} 不在 taxonomy 里`);
    }

    // 出处要连 slug 一起算：四篇 confused_* 的表格都在各自文档的 `人文` 节里，
    // 只按 anchor 去重会把它们判成同一处。证据句也进 key——同一节里一个维度可以有
    // 好几块（捷克那节 sign-color 有八块，各一句话各一张图），并掉就白丢七条。
    const key = `${dim}|${c.c}|${c.src?.slug ?? ''}#${c.src?.anchor ?? c.source}|${c.text ?? ''}`;
    check(!seenClaim.has(key), `${at}：同一维度同一地区同一出处同一句话重复了`);
    seenClaim.add(key);

    for (const img of c.imgs ?? []) {
      const meta = resolveImageMeta(img);
      if (meta.dead) {
        warns.push(`${at}：图已失效（源站 404），题库里会跳过`);
        continue;
      }
      if (!meta.width) warns.push(`${at}：图不在 image-map.json 里（还没迁到 R2）`);
      const k = `${dim}|${img}`;
      if (!ownersOfImg.has(k)) ownersOfImg.set(k, new Set());
      ownersOfImg.get(k).add(c.c);
    }
  }
}

const linkKeys = new Set();
for (const l of links) {
  const at = `links ${l.from}→${(l.to ?? []).join(',')}`;
  // dim 为 null = 整节级别的关系（作者拿一整节讲这两国怎么分，不限某个维度）。
  // 硬挂到某个维度上，/meta 那个维度下就会凭空多出一条关系
  check(l.dim === null || dimById.has(l.dim), `${at}：dims.json 里没有维度 ${l.dim}`);
  check(Boolean(nameOf(l.from)) && C.hasCode(l.from), `${at}：from 地区码无效`);
  check(Array.isArray(l.to) && l.to.length > 0, `${at}：to 为空`);
  for (const t of l.to ?? []) {
    check(Boolean(nameOf(t)) && C.hasCode(t), `${at}：to 里 ${t} 地区码无效`);
    check(t !== l.from, `${at}：from 与 to 撞了`);
  }
  check(['same', 'similar', 'confusable'].includes(l.kind), `${at}：kind 取值不认识（${l.kind}）`);
  if (l.src?.slug) {
    const anchors = anchorsOf(l.src.slug);
    if (check(anchors !== null, `${at}：content/raw/${l.src.slug}.md 不存在`)) {
      check(anchors.has(l.src.anchor), `${at}：锚点不在文档标题里`);
    }
  }
  const key = `${l.dim}|${[l.from, ...(l.to ?? [])].sort().join('-')}`;
  check(!linkKeys.has(key), `${at}：同一维度下这组关系重复了`);
  linkKeys.add(key);
}

if (errors.length) {
  console.error(`\n✗ 特征数据校验不通过，${errors.length} 处（共 ${assertions} 条断言）：`);
  for (const e of errors.slice(0, 40)) console.error('  ' + e);
  if (errors.length > 40) console.error(`  …还有 ${errors.length - 40} 处`);
  process.exit(1);
}

// ── features.json ───────────────────────────────────────────────────────
/** 地区表：名字 + 作者把它归在哪一节（洲/洋）。干扰项和 /meta 分栏都用它 */
const regions = {};
const groupOf = new Map();
for (const [, claims] of claimsByDim) {
  for (const c of claims) if (c.region && !groupOf.has(c.c)) groupOf.set(c.c, c.region);
}
const touch = (code) => {
  if (regions[code]) return;
  regions[code] = {
    name: nameOf(code),
    kind: C.mapping.provinces?.[code] ? 'province' : 'country',
    group: groupOf.get(code) ?? null,
    guides: [C.mapping.countries?.[code], C.mapping.provinces?.[code]]
      .filter(Boolean)
      .flatMap((r) => [r.primary, ...(r.extra ?? [])].filter(Boolean)).length,
  };
};

const outDims = [];
for (const d of dims) {
  const claims = claimsByDim.get(d.id);
  if (!claims?.length) continue; // 没标的维度不出现，不用空壳占位
  claims.sort((a, b) => a.c.localeCompare(b.c) || (a.src?.slug ?? '').localeCompare(b.src?.slug ?? ''));
  for (const c of claims) touch(c.c);
  outDims.push({
    id: d.id,
    name: d.name,
    family: d.family,
    ask: d.ask ?? null,
    // 候选关键词也发给前端：首页搜第三段靠它，搜「木杆」「靠左」能落到维度上，
    // 而不是只能记住「电线杆材质」这个正式名。它本来就是给人看的词表。
    kw: d.kw,
    regions: [...new Set(claims.map((c) => c.c))].sort(),
    claims: claims.map((c) => ({
      c: c.c,
      v: c.v ?? null,
      text: c.text ?? '',
      src: c.src ?? null,
      source: c.source,
      // 缩略图只放一张：/meta 一屏几十条，每条一张 400px 的带子就够，
      // 全部图只在题库里展开。逐张往下找是因为首图可能正好失效。
      thumb: (c.imgs ?? []).reduce((acc, img) => acc ?? resolveImageThumb(img), null) ?? null,
      imgs: (c.imgs ?? []).length,
    })),
  });
}
for (const l of links) [l.from, ...l.to].forEach(touch);

const features = {
  _doc: [
    'node scripts/build-features.mjs 的产物（生成物但提交，与 guides-index.json 同待遇）。',
    '别手改：源头在 data/features/{auto,claims}/<dim>.json 与 links.json。',
    'source=auto 脚本抽的 / manual 手写标注 / fact 外部常识（无证据句，前端要标注出来）。',
    'regions[code].group 是作者在汇总文档里把它归在哪一节（洲或洋），干扰项按它挑。',
    'src.anchor 已由构建期断言过在文档标题里，`/guide/<slug>/#<anchor>` 一定跳得中。',
    'dims 只收「有断言的维度」；dimNames 是全 42 维的名字表，用来给只有关系没有',
    '断言的维度（tree、vegetation…）在页面上写出中文名，不然那里会漏出英文 id。',
  ],
  counts: {
    dims: outDims.length,
    claims: outDims.reduce((n, d) => n + d.claims.length, 0),
    regions: Object.keys(regions).length,
    links: links.length,
  },
  families,
  dimNames: Object.fromEntries(dims.map((d) => [d.id, d.name])),
  regions,
  dims: outDims,
  links: links.map(({ source, ...l }) => ({ ...l, source })),
};

/**
 * 首页要用的瘦身版：只有维度和命中的地区码，没有证据句、没有图。
 *
 * 为什么不让首页直接读 features.json：那份 246KB（gzip 55KB）里九成是证据句和
 * 缩略图 URL，首页一样都不用——它只需要「搜索里列哪些维度」和「?feat=<dim> 该点亮
 * 哪些地区」。一张地图站的首屏不该为了搜索框里两行结果多下 55KB。
 */
const featDims = {
  _doc: [
    'node scripts/build-features.mjs 的产物，首页（搜索第三段 + ?feat= 筛选）用。别手改。',
    'features.json 的瘦身版：只有维度与命中的地区码，证据句、缩略图都不在这儿。',
    'regions 里可能有地图上没有面要素的地区（RE 留尼汪这类），点亮时会少几个，',
    '首页要把「数据里 N 个 / 地图上 M 个」的差额如实写出来。',
    'values 是维度下的受控取值 → 命中地区，`?feat=<dim>:<取值>` 与搜索里的取值行用它；',
    '只有 C 段标过的维度才有（取值是中文短语本身，URL 上要 encodeURIComponent）。',
  ],
  families,
  dims: outDims.map((d) => {
    // 取值 → 地区。同一地区在一个维度下可以有好几条断言（土耳其的水箱有四条），
    // 所以先按取值聚地区码去重，再按覆盖广的排前面——搜索和取值条都照这个顺序列。
    const byValue = new Map();
    for (const c of d.claims)
      for (const v of c.v ?? []) {
        if (!byValue.has(v)) byValue.set(v, new Set());
        byValue.get(v).add(c.c);
      }
    return {
      id: d.id,
      name: d.name,
      family: d.family,
      kw: d.kw,
      claims: d.claims.length,
      regions: d.regions,
      values: [...byValue]
        .map(([v, codes]) => ({ v, regions: [...codes].sort() }))
        .sort((a, b) => b.regions.length - a.regions.length || a.v.localeCompare(b.v, 'zh')),
    };
  }),
};

// ── quiz.json ───────────────────────────────────────────────────────────
const blocked = exists('data/features/quiz-blocklist.json')
  ? readJson('data/features/quiz-blocklist.json').blocked ?? {}
  : {};

const questions = [];
const quizDims = [];
const dropped = { ambiguous: 0, dead: 0, blocked: 0, capped: 0, dup: 0 };

for (const d of dims) {
  const claims = claimsByDim.get(d.id);
  if (!d.ask || !claims?.length) continue; // 没题干的维度不出题（没配图或图里带答案）
  let n = 0;
  const usedImg = new Set();
  /**
   * 地区 → 已出题数。**按地区数，不按 claim 数**：一个国家在同一维度下常有好几条
   * claim（A 段的汇总文档一条、A2 段的比较小节又一条），计数放在 claim 里面的话
   * PER_REGION 就成了「每条 claim 4 张」，上限形同没有；而且题号 `${dim}:${c}:${n}`
   * 会在两条 claim 之间从 1 重新数一遍，撞出重复的 React key。
   */
  const takenBy = new Map();
  for (const c of claims) {
    if (c.source === 'fact') continue;
    for (const img of c.imgs ?? []) {
      if (blocked[img]) { dropped.blocked++; continue; }
      if ((ownersOfImg.get(`${d.id}|${img}`)?.size ?? 0) > 1) { dropped.ambiguous++; continue; }
      if (usedImg.has(img)) { dropped.dup++; continue; }
      const meta = resolveImageMeta(img);
      if (meta.dead) { dropped.dead++; continue; }
      const taken = (takenBy.get(c.c) ?? 0) + 1;
      if (taken > PER_REGION) { dropped.capped++; continue; }
      usedImg.add(img);
      takenBy.set(c.c, taken);
      questions.push({
        id: `${d.id}:${c.c}:${taken}`,
        dim: d.id,
        c: c.c,
        img: { src: meta.src, w: meta.width ?? null, h: meta.height ?? null, srcSet: meta.srcSet ?? null },
        text: c.text ?? '',
        src: c.src,
      });
      n++;
    }
  }
  if (n) {
    quizDims.push({
      id: d.id,
      name: d.name,
      ask: d.ask,
      n,
      regions: [...new Set(questions.filter((q) => q.dim === d.id).map((q) => q.c))].length,
    });
  }
}

/**
 * 天然干扰组：作者把几个国家写在同一节里（「捷克与斯洛伐克」），本身就是
 * 「这几个容易混」的答案。客户端出干扰项时优先从这里挑，挑不满再退到同洲、同维度。
 */
const groups = links
  .filter((l) => l.kind === 'confusable' || l.kind === 'similar')
  .map((l) => [l.from, ...l.to]);

const quizRegions = {};
for (const q of questions) {
  quizRegions[q.c] ??= { name: nameOf(q.c), group: groupOf.get(q.c) ?? null };
}

const quiz = {
  _doc: [
    'node scripts/build-features.mjs 的产物，/quiz 用。别手改。',
    '一张图只在一个国家名下出现才进题库（多国标题下的图没有唯一答案）；',
    `每个（维度, 地区）最多 ${PER_REGION} 张（伊朗一国在特殊街景车里有 117 张）。`,
    '图里自带国名或中文说明的，把 key 写进 data/features/quiz-blocklist.json 就会被排除。',
    'groups=作者写在同一节里的国家组，客户端出干扰项优先从这里挑；',
    'regions[code].group=作者归的洲/洋，干扰项的第二档来源。随机只在客户端发生，题库本身确定。',
  ],
  counts: {
    questions: questions.length,
    dims: quizDims.length,
    regions: Object.keys(quizRegions).length,
    dropped,
  },
  dims: quizDims,
  regions: quizRegions,
  groups,
  questions,
};

// ── 落盘 ────────────────────────────────────────────────────────────────
console.log(`\n校验通过：${assertions} 条断言`);
if (warns.length) {
  console.log(`\n${warns.length} 处提醒（不拦构建）：`);
  for (const w of warns.slice(0, 12)) console.log('  ' + w);
  if (warns.length > 12) console.log(`  …还有 ${warns.length - 12} 处`);
}
console.log('\n特征：');
for (const d of outDims) {
  const withImg = d.claims.filter((c) => c.thumb).length;
  console.log(
    `  ${d.id.padEnd(16)} ${String(d.claims.length).padStart(3)} 条 / ${String(d.regions.length).padStart(3)} 个地区 / ${withImg} 条有图`,
  );
}
console.log(`  合计 ${features.counts.regions} 个地区、${links.length} 条跨国关系`);
console.log('\n题库：');
for (const d of quizDims) console.log(`  ${d.id.padEnd(16)} ${String(d.n).padStart(3)} 题 / ${d.regions} 个地区`);
console.log(
  `  共 ${questions.length} 题；排除：多国共用图 ${dropped.ambiguous}、超过每地区 ${PER_REGION} 张 ${dropped.capped}、` +
    `重复 ${dropped.dup}、失效图 ${dropped.dead}、人工屏蔽 ${dropped.blocked}`,
);

if (VERIFY_ONLY) {
  console.log('\n--verify：只校验，没写文件');
} else {
  for (const [p, v] of [
    ['public/data/features.json', features],
    ['public/data/feat-dims.json', featDims],
    ['public/data/quiz.json', quiz],
  ]) {
    writeJson(p, v, { pretty: false });
    const kb = (fs.statSync(path.join(ROOT, p)).size / 1024).toFixed(0);
    console.log(`\n→ ${p}（${kb}KB）`);
  }
}
