#!/usr/bin/env node
/**
 * 发现脚本：量一遍 data/features/dims.json 里每个维度在语料里到底有多少料，
 * 顺手把「加粗短语」按跨国覆盖排出来当受控取值的候选。产出
 * data/features/vocab-report.json，只读，不动任何数据。
 *
 *   node scripts/mine-vocab.mjs            # 全量，写报告 + 打表
 *   node scripts/mine-vocab.mjs --dim=curb # 只看一个维度，连样例句一起打
 *
 * 为什么要常驻而不是跑一次就删：**维度表是数据不是代码**。以后想加「消防栓」
 * 「垃圾桶」这类特征，流程是往 dims.json 加一条关键词 → 重跑这个脚本 → 看它
 * 有多少候选句、覆盖多少国家 → 值不值得标注，一眼就知道。报告最后那份
 * `orphans`（跨国高频、但现有 42 维一个都不匹配的加粗短语）就是下一批维度的来源。
 *
 * 关键词只能当**候选生成器**，这份报告本身就是证据：每个维度都统计了
 * `noise.negation`（「不是木杆」）和 `noise.crossRef`（「和挪威一样」）两类必然
 * 混进来的句子。归成受控取值必须过一遍人的判断，这一条不是谨慎，是实测。
 */
import {
  boldPhrases,
  dimMatcher,
  docBody,
  loadCorpus,
  loadDims,
  mentionMatcher,
  sentences,
  stripMd,
  writeJson,
} from './corpus.mjs';

/** 否定/对比句的记号。命中这些的句子照样进候选，但标注时必须逐句看。 */
const NEGATION = /不是|并非|没有|不同于|区别于|不像|而非|而不是|极少|罕见|少见|不会|无[木水金]/;

const only = process.argv.find((a) => a.startsWith('--dim='))?.slice(6) ?? null;
const verbose = process.argv.includes('--verbose') || Boolean(only);

const C = loadCorpus();
const dims = loadDims().filter((d) => !only || d.id === only);
if (!dims.length) {
  console.error(`✗ dims.json 里没有 --dim=${only}`);
  process.exit(1);
}
const matchers = dims.map((d) => ({ dim: d, m: dimMatcher(d) }));
const mentions = mentionMatcher(C.isoOfName);

/** 每个维度一份累加器 */
const acc = new Map(
  dims.map((d) => [
    d.id,
    {
      cand: 0,
      regionCand: 0,
      countries: new Set(),
      provinces: new Set(),
      docs: new Set(),
      kw: new Map(),
      /** 加粗短语 → 出现次数 + 覆盖国家集合 */
      bold: new Map(),
      negation: 0,
      crossRef: 0,
      samples: [],
    },
  ]),
);
/** 全语料的加粗短语，用来找「现有维度没覆盖到」的那些 */
const boldAll = new Map();
const bump = (map, key, code) => {
  let e = map.get(key);
  if (!e) map.set(key, (e = { n: 0, cs: new Set() }));
  e.n++;
  if (code) e.cs.add(code);
};

let totalSentences = 0;
for (const doc of C.docs) {
  const text = stripMd(docBody(doc.md));
  const code = doc.code;
  for (const s of sentences(text)) {
    totalSentences++;
    const bolds = boldPhrases(s);
    for (const b of bolds) bump(boldAll, b, doc.kind === 'country' ? code : null);
    // 句子里提到的、不是本篇主角的国家 —— 跨国参照句的记号
    const others = mentions(s).filter((h) => h.code !== code);
    for (const { dim, m } of matchers) {
      if (!m.test(s)) continue;
      const a = acc.get(dim.id);
      a.cand++;
      a.docs.add(doc.slug);
      if (doc.kind === 'country') { a.regionCand++; if (code) a.countries.add(code); }
      else if (doc.kind === 'province') { a.regionCand++; if (code) a.provinces.add(code); }
      for (const k of m.hits(s)) bump(a.kw, k, code);
      for (const b of bolds) bump(a.bold, b, doc.kind === 'country' ? code : null);
      if (NEGATION.test(s)) a.negation++;
      if (others.length) a.crossRef++;
      if (a.samples.length < (verbose ? 12 : 3)) {
        a.samples.push({ c: code ?? doc.group ?? 'topic', slug: doc.slug, s: s.slice(0, 160) });
      }
    }
  }
}

const top = (map, n, by = 'cs') =>
  [...map]
    .sort((a, b) => (by === 'cs' ? b[1].cs.size - a[1].cs.size || b[1].n - a[1].n : b[1].n - a[1].n))
    .slice(0, n)
    .map(([k, v]) => [k, v.cs.size, v.n]);

const rows = dims.map((d) => {
  const a = acc.get(d.id);
  return {
    id: d.id,
    name: d.name,
    family: d.family,
    batch: d.batch,
    cand: a.cand,
    regionCand: a.regionCand,
    countries: a.countries.size,
    provinces: a.provinces.size,
    docs: a.docs.size,
    noise: { negation: a.negation, crossRef: a.crossRef },
    kwTop: top(a.kw, 8),
    /** 受控取值的候选：这个维度的候选句里出现的加粗短语，按覆盖国家数排 */
    values: top(a.bold, 14).filter(([, cs]) => cs >= 2),
    samples: a.samples,
  };
});

// 现有 42 维一个都不匹配、却跨 4 国以上出现的加粗短语 = 下一批维度的候选。
// 光颜色词（「黄色」「红白相间」）滤掉：它们是**取值**不是维度，
// 各维度的 values 栏里已经按维度分好了，混进来只会把真正的漏项埋掉。
const COLOR_ONLY = /^[深浅淡亮暗]?[红橙黄绿蓝青紫黑白灰棕褐粉金银]{1,2}(色|白相间|黑相间|白条纹)?$/;
const orphans = [...boldAll]
  .filter(([k, v]) => v.cs.size >= 4 && !COLOR_ONLY.test(k) && !matchers.some(({ m }) => m.test(k)))
  .sort((a, b) => b[1].cs.size - a[1].cs.size)
  .slice(0, 60)
  .map(([k, v]) => [k, v.cs.size, v.n]);

if (!only) {
  writeJson('data/features/vocab-report.json', {
    _doc: [
      'node scripts/mine-vocab.mjs 的产物，只读。dims.json 的 batch 排序就按这里的 cand。',
      'cand=命中该维度关键词的句子数（全语料）；regionCand=其中来自国家/省份攻略的；',
      'countries=覆盖国家数；noise.negation=含否定/对比词的句子数（「不是木杆」）；',
      'noise.crossRef=句中提到了别国的句子数（「和挪威一样」）——这两栏加起来就是',
      '「关键词只能当候选生成器」的实测依据，归成受控取值必须过人的判断。',
      'values=该维度候选句里的加粗短语（覆盖 ≥2 国），受控取值词表从这里挑。',
      'orphans=跨 4 国以上、但现有维度一个都不匹配的加粗短语，下一批维度的来源。',
    ],
    corpus: {
      docs: C.docs.length,
      countryDocs: C.byKind('country').length,
      provinceDocs: C.byKind('province').length,
      topicDocs: C.byKind('topic').length,
      sentences: totalSentences,
    },
    dims: rows,
    orphans,
  });
}

// ── 打表 ────────────────────────────────────────────────────────────────
// 终端里中日韩字符占两格，padEnd 按码点数补空格会把整张表拧歪
const wide = (s) => [...String(s)].reduce((n, c) => n + (/[⺀-鿿＀-｠]/.test(c) ? 2 : 1), 0);
const pad = (s, n) => String(s) + ' '.repeat(Math.max(1, n - wide(s)));
console.log(`\n语料 ${C.docs.length} 篇，切出 ${totalSentences} 句\n`);
console.log(`${pad('维度', 16)}${pad('中文名', 14)}${pad('批次', 6)}${pad('候选', 7)}${pad('覆盖国', 8)}${pad('省', 4)}否定/跨国  取值候选`);
for (const r of [...rows].sort((a, b) => a.cand - b.cand)) {
  console.log(
    pad(r.id, 16) + pad(r.name, 14) + pad(r.batch, 6) + pad(r.cand, 7) +
      pad(r.countries, 8) + pad(r.provinces, 4) +
      pad(`${r.noise.negation}/${r.noise.crossRef}`, 11) +
      r.values.slice(0, 5).map(([v, cs]) => `${v}(${cs})`).join(' '),
  );
}
const sum = (f) => rows.reduce((n, r) => n + f(r), 0);
const byBatch = new Map();
for (const r of rows) {
  const b = String(r.batch);
  byBatch.set(b, (byBatch.get(b) ?? 0) + r.cand);
}
console.log(`\n合计 ${sum((r) => r.cand)} 句候选（其中否定/对比 ${sum((r) => r.noise.negation)}、跨国参照 ${sum((r) => r.noise.crossRef)}）`);
console.log('按批次：' + [...byBatch].sort().map(([b, n]) => `${b}=${n}`).join('  '));

if (verbose) {
  for (const r of rows) {
    console.log(`\n── ${r.id} ${r.name}（${r.cand} 句 / ${r.countries} 国）`);
    console.log('  关键词命中：' + r.kwTop.map(([k, cs, n]) => `${k} ${cs}国${n}次`).join('，'));
    console.log('  取值候选：' + r.values.map(([v, cs, n]) => `${v} ${cs}国${n}次`).join('，'));
    for (const s of r.samples) console.log(`  · [${s.c}] ${s.s}`);
  }
}
if (!only) {
  console.log(`\n候选新维度（跨 4 国以上、现有维度不匹配的加粗短语，前 20）：\n  ` +
    orphans.slice(0, 20).map(([k, cs]) => `${k}(${cs})`).join(' '));
  console.log('\n→ data/features/vocab-report.json');
}
