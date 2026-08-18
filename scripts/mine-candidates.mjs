#!/usr/bin/env node
/**
 * C 段的取料脚本：把一个维度在全语料里的候选句捞出来，**带齐出处**摊给人看，
 * 标注的人只做一件事——判断这句话到底说了什么，然后写进
 * data/features/claims/<dim>.json。脚本不写 claims，一条也不写。
 *
 *   node scripts/mine-candidates.mjs --dim=curb          # 一个维度
 *   node scripts/mine-candidates.mjs --batch=1           # 一整个批次（dims.json 的 batch 字段）
 *   node scripts/mine-candidates.mjs --dim=curb --all    # 连已标过的一起列（默认跳过）
 *   node scripts/mine-candidates.mjs --batch=1 --write   # 顺手把清单写成 JSON 便于逐条勾
 *
 * 为什么脚本不直接归取值：`data/features/vocab-report.json` 里每个维度都统计了
 * 两栏噪声——`negation`（「不是木杆」「这里没有路缘石」）和 `crossRef`
 * （「和挪威一样，只是白圈更宽」，主角其实是挪威）。关键词命中 ≠ 这个地区有这个
 * 特征，把命中直接当断言，等于把一批反例写成正例，而且**页面照常打开**，
 * 没人会发现。所以这里只负责「摊开、标好出处、标出可疑」。
 *
 * 三条硬规则：
 *
 * 1. **没有标题锚点的句子不进清单。** 证据链接是 `/guide/<slug>/#<anchor>`，
 *    落在文档开头无标题那段的句子没有锚点可跳；build-features 也会因为缺
 *    src.anchor 直接拦住。与其标完再被拦，不如一开始就不摊出来（末尾会报出
 *    因此丢掉多少句，不闷着）。
 *
 * 2. **归属只认标题里的全等国名，认不出就写 null。** 主角是「这一篇/这一节讲谁」：
 *    国家攻略用文档的 code，汇总文档用那一节的标题（或它的上级标题）。
 *    句子里提到的别国**不算**归属——那是 B 段（跨国参照）的活，已经做完了。
 *
 * 3. **断点续跑按（地区, 出处, 句子）三元组跳过。** 与 build-features 的去重键
 *    一致：同一节里一个维度可以有好几句话，各自成一条 claim，不能只按节去重。
 */
import {
  dimMatcher,
  exists,
  loadCorpus,
  loadDimsFile,
  readJson,
  sectionsOf,
  sentences,
  writeJson,
} from './corpus.mjs';

/** 否定/对比句的记号，跟 mine-vocab.mjs 用的是同一条——两边漂了就对不上账 */
const NEGATION = /不是|并非|没有|不同于|区别于|不像|而非|而不是|极少|罕见|少见|不会|无[木水金]/;

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const only = arg('dim');
const batch = arg('batch');
const showAll = process.argv.includes('--all');
const doWrite = process.argv.includes('--write');

const C = loadCorpus();
const dims = loadDimsFile().dims.filter((d) =>
  only ? d.id === only : batch ? String(d.batch) === batch : false,
);
if (!dims.length) {
  console.error('✗ 用 --dim=<id> 或 --batch=<n> 指定要取料的维度');
  process.exit(1);
}

/** 终端里中日韩字符占两格 */
const wide = (s) => [...String(s)].reduce((n, c) => n + (/[⺀-鿿＀-｠]/.test(c) ? 2 : 1), 0);
const pad = (s, n) => String(s) + ' '.repeat(Math.max(1, n - wide(s)));

/** 已标过的三元组（地区|出处|句子），断点续跑靠它 */
function doneKeys(dim) {
  const f = `data/features/claims/${dim}.json`;
  if (!exists(f)) return new Set();
  return new Set(
    (readJson(f).claims ?? []).map((c) => `${c.c}|${c.src?.slug}#${c.src?.anchor}|${c.text ?? ''}`),
  );
}

/**
 * 一节的归属：先看这一节的标题，再顺着上级标题往上找。
 * 国家/省份攻略直接用文档的 code——那一篇通篇讲的就是它。
 */
function ownerOf(doc, sec) {
  if (doc.code) return { code: doc.code, via: 'doc' };
  for (const h of [sec.heading, ...[...sec.path].reverse()]) {
    const hit = h && C.resolveHeading(h);
    if (hit) return { code: hit.code, via: h };
  }
  return null;
}

const report = {};
for (const d of dims) {
  const m = dimMatcher(d);
  const done = doneKeys(d.id);
  const rows = [];
  let skipped = 0;
  let noAnchor = 0;

  for (const doc of C.docs) {
    for (const sec of sectionsOf(doc.md)) {
      if (!sec.text.trim()) continue;
      const hits = sentences(sec.text).filter((s) => m.test(s));
      if (!hits.length) continue;
      if (!sec.id) { noAnchor += hits.length; continue; } // 规则 1
      const owner = ownerOf(doc, sec);
      for (const s of hits) {
        const text = s.replace(/\*+/g, '').trim();
        const key = `${owner?.code ?? '?'}|${doc.slug}#${sec.id}|${text}`;
        if (!showAll && done.has(key)) { skipped++; continue; }
        rows.push({
          c: owner?.code ?? null,
          name: owner ? (C.mapping.countries?.[owner.code]?.name ?? owner.code) : null,
          via: owner?.via ?? null,
          slug: doc.slug,
          anchor: sec.id,
          heading: sec.heading,
          kw: m.hits(s),
          neg: NEGATION.test(s),
          text,
        });
      }
    }
  }

  // 打表：按地区聚，同一个地区的句子挨着看才判得动（一句说「有」一句说「没有」）
  rows.sort((a, b) => String(a.c).localeCompare(String(b.c)) || a.slug.localeCompare(b.slug));
  const codes = new Set(rows.filter((r) => r.c).map((r) => r.c));
  console.log(
    `\n${'═'.repeat(76)}\n── ${d.id} ${d.name}（${d.family}）` +
      ` ${rows.length} 句待标 / ${codes.size} 个地区` +
      `${skipped ? ` / 已标过跳过 ${skipped} 句` : ''}` +
      `${noAnchor ? ` / 无锚点丢弃 ${noAnchor} 句` : ''}\n${'═'.repeat(76)}`,
  );
  console.log(`   关键词：${d.kw.join(' ')}\n`);
  for (const r of rows) {
    console.log(
      `${pad(r.c ?? '——', 8)}${pad(r.name ?? '（认不出归属）', 14)}${r.neg ? '¬ ' : '  '}` +
        `${r.text}\n${' '.repeat(24)}↳ ${r.slug}#${r.anchor}${r.via && r.via !== 'doc' ? `（凭标题「${r.via}」）` : ''}`,
    );
  }
  report[d.id] = { name: d.name, family: d.family, kw: d.kw, rows };
}

const total = Object.values(report).reduce((n, r) => n + r.rows.length, 0);
const negs = Object.values(report).reduce((n, r) => n + r.rows.filter((x) => x.neg).length, 0);
const noOwner = Object.values(report).reduce((n, r) => n + r.rows.filter((x) => !x.c).length, 0);
console.log(
  `\n合计 ${total} 句待标（含否定/对比 ${negs} 句、归属认不出 ${noOwner} 句）` +
    `\n下一步：判断每句说了什么 → data/features/claims/<dim>.json，取值只能用 taxonomy.json 里有的`,
);

if (doWrite) {
  const p = writeJson('data/features/candidates/last.json', {
    _doc: [
      'node scripts/mine-candidates.mjs --write 的产物，标注时的草稿纸，不参与构建。',
      '（data/features/candidates/ 已 gitignore：它随时可重跑，提交的是标注结果 claims/。）',
    ],
    dims: report,
  });
  console.log(`\n→ ${p}`);
}
