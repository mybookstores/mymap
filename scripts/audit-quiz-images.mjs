#!/usr/bin/env node
/**
 * 题图人工抽检的脚手架。**它不判断，它只把 400 多张图变成 10 张能一眼扫完的拼版，
 * 再把「肉眼看不出来」的那一类用像素查出来。**
 *
 *   node scripts/audit-quiz-images.mjs                 # 下载 + 检测 + 报告
 *   node scripts/audit-quiz-images.mjs --sheets        # 顺便拼出 10 张拼版供目视
 *   node scripts/audit-quiz-images.mjs --names=new.txt # 只看这些（一行一个题图名）
 *   node scripts/audit-quiz-images.mjs --pool=pole-material --unseen --sheets
 *                                                     # 看这个维度候选池里还没看过的
 *   node scripts/audit-quiz-images.mjs --unseen --mark  # 这批我一张张看过了，记进 seen.tsv
 *   node scripts/audit-quiz-images.mjs --strict        # 有未拉黑的可疑图就非零退出
 *
 * 为什么需要这一步：题图连着国别一起从攻略正文抽出来（scripts/mine-sections.mjs），
 * 「这张图属于哪个国家」永远对，但「这张图能不能当题面」是另一回事——
 * 讲街景覆盖时贴的地图截图、车顶广告上印着「GSV 360 Aruba」、plonkit 的车牌总览图，
 * 都是好素材、烂题面。看不出来的话，玩家点开就发现答案写在图上。
 *
 * 检测器只做一件事：**找 plonkit 的国家轮廓定位图**。那类合成图右下角贴一块国家剪影、
 * 用红色标出取景省份，缩略图上只有几十个像素，目视会漏掉一半。它们的剪影区是
 * **透明**的（不是白的）——实测 408 张里 44 张透明像素占比 ≥5%，全是这一类；
 * 其余 364 张 ≤0.8%，没有中间地带。所以阈值取 5%，不必调参。
 *
 * 目视那三类（地图截图 / 图上写地名 / 信息图）没有可靠的像素特征，靠拼版看——
 * 42 张一版、编号对着 index.tsv，10 次就能看完全部题库。看出来的写进
 * data/features/quiz-blocklist.json，build-features.mjs 下次构建就把它们排除。
 *
 * 图从 R2 的 w800 档拉，缓存在 --cache 目录（默认 /tmp/quiz-audit），重跑不重下。
 *
 * **拉黑一张会顶上来一张没人看过的图，所以这事得循环到干。** 题库每地区只取前 4 张
 * 候选图，屏蔽一张、后面那张就补进来。所以流程是：拼版 → 目视 → 写黑名单 →
 * `node scripts/build-features.mjs` → 再跑一次 `--unseen`，直到它报 0 张。
 * 「已经在题库里」**不等于**看过——中间那几轮就是这么漏掉 25 张的：审的是上一版题库，
 * 拉黑后新顶上来的那批直接进了题库，没人看过。所以看过哪些图记在 <cache>/seen.tsv 里
 * （`--sheets` 时按 image-map key 追加），`--unseen` 只信这份清单。因此**每轮要用同一个
 * `--cache`**，换目录等于把记录清零。
 *
 * `--pool=<dim>` 是另一条路：把该维度整个候选池看完（不只是抽中的 4 张/地区），
 * 一次看完就再也不会有新图顶上来。池子小的维度（电线杆 325 张）值得这么干，
 * 街景车那 996 张就没必要——它只会用到每地区前 4 张。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import pLimit from 'p-limit';
import { tierUrl } from '../lib/image-map.mjs';

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (f, d) => args.find((a) => a.startsWith(`${f}=`))?.slice(f.length + 1) ?? d;
const CACHE = opt('--cache', '/tmp/quiz-audit');
const SHEETS = path.join(CACHE, 'sheets');

/** 透明像素占比阈值。见上：实测两群之间差一个数量级，不是拍的 */
const ALPHA_MIN = 0.05;
/** 一张拼版几行几列。42 张在 1400×840 里每格 200px 宽——刚够看出图上有没有字 */
const COLS = 7;
const ROWS = 6;
const CELL = 200;

const quiz = JSON.parse(fs.readFileSync('public/data/quiz.json', 'utf8'));
const blocked = fs.existsSync('data/features/quiz-blocklist.json')
  ? JSON.parse(fs.readFileSync('data/features/quiz-blocklist.json', 'utf8')).blocked ?? {}
  : {};
const imap = JSON.parse(fs.readFileSync('data/image-map.json', 'utf8'));
/** R2 master URL → image-map 的 key（语雀原链）。黑名单按 key 记，题库里只有 R2 URL */
const keyOfUrl = new Map();
for (const [key, v] of Object.entries(imap)) {
  const url = typeof v === 'string' ? v : Array.isArray(v) ? v[0] : null;
  if (url) keyOfUrl.set(url, key);
}
const blockedUrls = new Set(
  Object.keys(blocked)
    .map((k) => (typeof imap[k] === 'string' ? imap[k] : imap[k]?.[0]))
    .filter(Boolean),
);

// 文件名 = <维度>_<地区码>_<第几张>。黑名单里也用它做人可读的前缀，两处必须同一套
const seen = new Map();
const named = (dim, c, url) => {
  const k = `${dim}|${c}`;
  const n = (seen.get(k) ?? 0) + 1;
  seen.set(k, n);
  return { name: `${dim}_${c}_${n}`, url, key: keyOfUrl.get(url) ?? null };
};

const pool = opt('--pool', null);
let items;
if (pool) {
  // 候选池模式：把这个维度**所有**候选图看完，不只是这轮抽中的那 4 张/地区。
  // 这才是让审图收敛的做法——按题库看，每拉黑一张就顶上来一张没看过的，永远看不完。
  // auto 下一个抽取脚本一个目录（sections / compare），同一个维度两边都可能有
  const src = [
    ...fs
      .readdirSync('data/features/auto', { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `data/features/auto/${d.name}/${pool}.json`),
    `data/features/claims/${pool}.json`,
  ]
    .filter((f) => fs.existsSync(f))
    .flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')).claims ?? []);
  items = [];
  for (const c of src)
    for (const key of c.imgs ?? []) {
      const v = imap[key];
      const url = typeof v === 'string' ? v : Array.isArray(v) ? v[0] : null;
      if (!url) continue; // 没迁移/已失效的图 build-features 也不会用
      const it = named(pool, c.c, url);
      it.key = key;
      if (!blocked[key]) items.push(it);
    }
  console.log(`--pool=${pool}：候选图 ${items.length} 张（已拉黑的不再看）`);
} else {
  items = quiz.questions.map((q) => named(q.dim, q.c, q.img.src));
}

const only = opt('--names', null);
if (only) {
  const want = new Set(fs.readFileSync(only, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
  items = items.filter((it) => want.has(it.name));
  console.log(`--names：${want.size} 个名字，命中 ${items.length} 张`);
}
// 看过的图记在 <cache>/seen.tsv：拼过版的 + 已拉黑的（拉黑本身就是看过的结论）
const SEEN = path.join(CACHE, 'seen.tsv');
const seenKeys = new Set(Object.keys(blocked));
if (fs.existsSync(SEEN))
  for (const l of fs.readFileSync(SEEN, 'utf8').split('\n')) {
    const k = l.split('\t')[0].trim();
    if (k) seenKeys.add(k);
  }
if (has('--unseen')) {
  const before = items.length;
  items = items.filter((it) => !it.key || !seenKeys.has(it.key));
  console.log(`--unseen：去掉看过的 ${before - items.length} 张，还剩 ${items.length} 张`);
}
// 题库已经排除掉的图这里也看不到（build-features 不会把它们写进 quiz.json），
// 所以下面这行永远是 0；留着是为了在 quiz.json 与黑名单脱节时立刻发现
const stillIn = items.filter((it) => blockedUrls.has(it.url));

fs.mkdirSync(CACHE, { recursive: true });
const limit = pLimit(8);
let got = 0;
let miss = 0;
await Promise.all(
  items.map((it) =>
    limit(async () => {
      // 文件名里带 URL 摘要：名字会跨轮复用（拉黑 GR_4 后顶上来的还叫 GR_4），
      // 只按名字缓存会把上一轮那张当成这一轮的——这坑踩过，看的是旧图
      const h = crypto.createHash('sha1').update(it.url).digest('hex').slice(0, 6);
      it.file = path.join(CACHE, `${it.name}-${h}${path.extname(new URL(it.url).pathname) || '.webp'}`);
      if (fs.existsSync(it.file) && fs.statSync(it.file).size > 0) return;
      // w800 够看，也是页面上实际取的那一档
      const r = await fetch(tierUrl(it.url, 800)).catch(() => null);
      if (!r?.ok) {
        // 小图没有 800 档，回退 master
        const m = await fetch(it.url).catch(() => null);
        if (!m?.ok) {
          it.dead = true;
          miss++;
          console.log(`  取不到 ${it.name} ${it.url}`);
          return;
        }
        fs.writeFileSync(it.file, Buffer.from(await m.arrayBuffer()));
      } else {
        fs.writeFileSync(it.file, Buffer.from(await r.arrayBuffer()));
      }
      got++;
    }),
  ),
);
const live = items.filter((it) => !it.dead);
console.log(`题库 ${items.length} 张，新下载 ${got}，缓存命中 ${live.length - got}，取不到 ${miss}`);
if (stillIn.length) console.log(`⚠ 黑名单里的图仍在 quiz.json：${stillIn.map((i) => i.name).join(' ')}`);

// ── 检测：带 alpha 且透明占比超阈值的，就是带轮廓定位图的合成图 ──────────
const suspects = [];
for (const it of live) {
  const meta = await sharp(it.file).metadata().catch(() => null);
  if (!meta) {
    console.log(`  读不出 ${it.name}`);
    continue;
  }
  it.w = meta.width;
  it.h = meta.height;
  if (!meta.hasAlpha) continue;
  const { data, info } = await sharp(it.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let tr = 0;
  for (let o = 3; o < data.length; o += 4) if (data[o] < 200) tr++;
  it.alpha = tr / (info.width * info.height);
  if (it.alpha >= ALPHA_MIN) suspects.push(it);
}
suspects.sort((a, b) => b.alpha - a.alpha);
const fresh = suspects.filter((it) => !it.key || !blocked[it.key]);
console.log(
  `\n透明像素 ≥${ALPHA_MIN * 100}%：${suspects.length} 张（疑似 plonkit 轮廓定位图），` +
    `其中未拉黑 ${fresh.length} 张`,
);
for (const it of fresh) console.log(`  ${it.alpha.toFixed(3)}  ${it.name}\n            ${it.key ?? it.url}`);

// 顺手报一下退化的图：1px 高的横线、几十像素的图标，当题面毫无意义
const degenerate = live.filter(
  (it) => it.w && it.h && (it.w / it.h > 6 || it.h / it.w > 3 || it.w < 120 || it.h < 90),
);
const freshDeg = degenerate.filter((it) => !it.key || !blocked[it.key]);
if (freshDeg.length) {
  console.log(`\n尺寸退化、未拉黑 ${freshDeg.length} 张：`);
  for (const it of freshDeg) console.log(`  ${it.w}×${it.h}  ${it.name}\n            ${it.key ?? it.url}`);
}

// ── 拼版：目视那三类只能靠看 ────────────────────────────────────────────
if (has('--sheets')) {
  fs.mkdirSync(SHEETS, { recursive: true });
  const per = COLS * ROWS;
  const idx = live.map((it, i) => `${i}\t${path.basename(it.file)}`).join('\n');
  fs.writeFileSync(path.join(SHEETS, 'index.tsv'), `${idx}\n`);
  // 拼进版里就算看过了。追加而不是覆盖：这份清单要跨轮次累积
  fs.appendFileSync(SEEN, live.filter((it) => it.key).map((it) => `${it.key}\t${it.name}\n`).join(''));
  for (let s = 0; s * per < live.length; s++) {
    const slice = live.slice(s * per, (s + 1) * per);
    const layers = [];
    for (const [i, it] of slice.entries()) {
      const gi = s * per + i;
      const buf = await sharp(it.file)
        .flatten({ background: '#000' }) // 透明区压成黑，否则合成时看不见剪影
        .resize(CELL, Math.round((CELL * 3) / 5), { fit: 'inside' })
        .png()
        .toBuffer()
        .catch(() => null);
      if (!buf) continue;
      const left = (i % COLS) * CELL;
      const top = Math.floor(i / COLS) * Math.round((CELL * 3) / 5);
      layers.push({ input: buf, left, top });
      // 编号叠在左上角：看到问题要能立刻查回文件名
      layers.push({
        input: Buffer.from(
          `<svg width="${CELL}" height="20"><rect width="26" height="20" fill="#000"/>` +
            `<text x="2" y="15" font-family="monospace" font-size="15" fill="#0f0">${gi}</text></svg>`,
        ),
        left,
        top,
      });
    }
    const out = path.join(SHEETS, `s${s}.png`);
    await sharp({
      create: {
        width: COLS * CELL,
        height: ROWS * Math.round((CELL * 3) / 5),
        channels: 3,
        background: '#111',
      },
    })
      .composite(layers)
      .png()
      .toFile(out);
    console.log(`  ${out}`);
  }
  console.log(`拼版好了：${SHEETS}/s*.png，编号对 ${SHEETS}/index.tsv`);
}

// 剩几张的时候不值得拼版，直接一张张读图看完，再用 --mark 记进 seen.tsv。
// 只有人真的看过才该加这个参数——加错了下轮 --unseen 就把它们当看过跳过了
if (has('--mark')) {
  fs.appendFileSync(SEEN, live.filter((it) => it.key).map((it) => `${it.key}\t${it.name}\n`).join(''));
  console.log(`--mark：${live.filter((it) => it.key).length} 张记进 ${SEEN}`);
}

if (has('--strict') && (fresh.length || freshDeg.length)) process.exit(1);
