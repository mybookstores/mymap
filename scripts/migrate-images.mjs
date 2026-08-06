#!/usr/bin/env node
/**
 * 把正文里的外链图片迁移到自建 Cloudflare R2，产出 data/image-map.json
 * （原链 → R2 链接）。渲染侧由 lib/image-map.mjs 查这张表做构建期替换。
 * 主体是语雀 CDN 的 2.5 万张，另有 30 张 squarespace / googleusercontent 的
 * 第三方图一并迁走——留着直链就是多一处别人手里的命门。
 *
 * 这是一次性/增量的手动脚本，**不进 build 主流程**：它很重（2.5 万张图）且需要凭证。
 *
 *   npm run migrate:images -- --dry-run --limit 5   # 无凭证也能跑，验证管道
 *   npm run migrate:images                          # 真上传（需 .env.local）
 *
 * 参数:
 *   --dry-run          只下载 + 转码 + 算 key，不建 S3 客户端、不上传、不写表
 *   --limit N          只处理前 N 张（配合 --dry-run 取小样本）
 *   --match SUBSTR     只处理 URL 含该子串的图（取特定样本，如 x-oss-process）
 *   --concurrency N    并发数，默认 12
 *   --force            忽略已有映射，全部重新处理
 *   --tiers            不迁移，只为已有 master 补 srcset 小档（见 TIERS）
 *   --prune            不迁移，只删除 bucket 里没被 image-map.json 引用的对象
 *
 * 设计要点:
 *   - 幂等：已在 image-map.json 里的图直接跳过（断点续传的主路径）；表丢了还有
 *     HeadObject 兜底，命中就只补写表、不重传。
 *   - 可回退：只有确认上传成功的图才写进表，失败的图查不到 → 渲染时原样走原链。
 *     所以中途中断、部分迁移都能直接上线。例外是源站 404/410 的图，见表结构。
 *   - 保真：带 ?x-oss-process 的图按「处理后的那一张」下载与入库（那段 query 决定
 *     裁剪/缩放/水印，换成原图会让构图和尺寸都变样），key 里掺 query 的哈希区分。
 *
 * 表结构（v3）:
 *   { "原URL": ["R2 URL", 宽, 高, [已上传的小档宽度…]] }
 *   宽高是给渲染端写 <img width height> 用的——没有它就没有内在宽高比，图一到位
 *   就把下方内容顶开，实测 /guide/japan/ CLS 0.19、hubei 0.10，两次大跳全部来自
 *   IMG。第 4 项是 srcset 的小档清单，只记确认上传成功的宽度。
 *   v2 是无第 4 项、v1 是 { "原URL": "R2 URL" }，lib/image-map.mjs 三种都认，
 *   所以迁移跑到一半也能照常构建（旧条目继续用、只是少 srcset / 少宽高）。
 *
 *   还有一种值 0，表示「源站已 404/410」：这种图回退原链也是碎图标，渲染端见 0
 *   直接不输出 <img>。0 不满足 isCurrent，每次重跑都会再拉一遍，图回来了自动转正。
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pLimit from 'p-limit';
import { imageKey, tierUrl } from '../lib/image-map.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAP_PATH = path.join(ROOT, 'data/image-map.json');
const RAW_DIR = path.join(ROOT, 'content/raw');

/**
 * 正文栏固定 720 CSS px，2x 屏要 1440、3x 手机（宽 ~350）要 1050，1600 全覆盖还留余量。
 * 首轮迁移只转格式没缩放，于是 4000×2250 的原图被塞进 720px 的栏里：/guide/hubei/
 * 单页 194 张图 40.4MB，其中 139 张的原图宽超过显示宽两倍以上。
 */
const MAX_W = 1600;

/**
 * key 里带宽度档位，不是为了好看：
 *  - 首轮的对象是全尺寸的，沿用同一个 key 就得覆盖写。而对象带
 *    `immutable, max-age=31536000`，已经缓存到浏览器/CDN 的旧大图不会失效，
 *    省流量的目的直接落空。换 key 等于天然的缓存击穿。
 *  - HeadObject 幂等判定也才有意义：新档位下命中 = 这张确实缩放过了。
 * 迁完用 --prune 清掉旧的 img/*（首轮 24981 个对象 2.04GB）。
 */
const KEY_PREFIX = `img/w${MAX_W}/`;

/**
 * srcset 的小档。正文栏只有 720 CSS px（布局推导见 lib/image-map.mjs 的 IMG_SIZES），
 * 让所有人都下 1600 档纯属浪费——实测 /guide/hubei/ 226 张图 27.6MB，800 档只要 10.8MB。
 *   800  → 1x 桌面(720) 与 2x 手机(390×2=780)，绝大多数访问落这一档
 *   1200 → 3x 手机(390×3=1170) 与 1.5x 桌面
 *   1600 → 2x 桌面(1440)，即 master 本身
 * 小档从 R2 上的 master 缩，不再回源语雀：master 已经是 1600 档的成品，再拉一遍
 * 23.5GB 原图既慢又是白占别人带宽，而降采样本身会把 q80 的伪影一起低通掉。
 */
const TIERS = [800, 1200];

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const num = (f, d) => {
  const i = argv.indexOf(f);
  return i === -1 ? d : Number(argv[i + 1]);
};
const str = (f) => {
  const i = argv.indexOf(f);
  return i === -1 ? null : argv[i + 1];
};
const DRY = has('--dry-run');
const FORCE = has('--force');
const PRUNE = has('--prune');
const TIERS_ONLY = has('--tiers');
const LIMIT = num('--limit', Infinity);
const MATCH = str('--match');
const CONCURRENCY = num('--concurrency', 12);

// ── .env.local ────────────────────────────────────────────────
// node --env-file 在文件缺失时直接退出，而 --dry-run 本就不需要凭证，故自己解析
function loadEnv() {
  try {
    const txt = fsSync.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
    for (const line of txt.split('\n')) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (!m) continue;
      const v = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
      if (!(m[1] in process.env)) process.env[m[1]] = v;
    }
  } catch {
    /* 没有 .env.local：dry-run 照跑，真上传时下面会报缺凭证 */
  }
}
loadEnv();

const ENV = {
  accountId: process.env.R2_ACCOUNT_ID,
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET,
  publicBase: (process.env.R2_PUBLIC_BASE || '').replace(/\/+$/, ''),
};

// ── 收集图片 URL ──────────────────────────────────────────────
// markdown 图片语法 + rehype-raw 会渲染的原始 <img>，两种都要。
// alt 允许一层嵌套方括号（CommonMark 平衡括号规则）——正文里确有 `![某某地图[6]](...)`
// 这种带角标的 alt，`[^\]]*` 会在第一个 ] 断掉、整张图漏迁（实测漏了 11 张）
const IMG_RE =
  /(?:!\[(?:[^[\]]|\[[^\]]*\])*\]\(|<img[^>]+src=["'])(https?:\/\/[^)"'\s>]+)/g;

async function collectUrls() {
  const files = (await fs.readdir(RAW_DIR)).filter((f) => f.endsWith('.md'));
  const urls = new Set();
  for (const f of files) {
    const text = await fs.readFile(path.join(RAW_DIR, f), 'utf8');
    for (const m of text.matchAll(IMG_RE)) urls.add(imageKey(m[1]));
  }
  const sorted = [...urls].sort();
  // 一并迁走 squarespace / googleusercontent 那 30 张第三方图：留着它们直链，
  // 就等于站点还有一处命门捏在别人手里（denmark 那两张已经 404 了就是先例）。
  // 何况我们本来就在热链人家的带宽，转存反而不再消耗对方。
  const hosts = {};
  for (const u of sorted) {
    const h = new URL(u).host;
    hosts[h] = (hosts[h] || 0) + 1;
  }
  return { urls: sorted, hosts };
}

const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');

/**
 * R2 对象 key。用语雀 path 尾（时间戳 + uuid，天然唯一）作主体；带 query 的
 * 再掺 8 位 query 哈希——同一张原图会被不同水印参数引用多次（实测 50 组），
 * 不区分就会互相覆盖。
 *
 * 第三方图床（squarespace / googleusercontent 那 30 张）的文件名是人起的
 * （`Denmark_Bus_Sign_Map.png`），不具备唯一性，所以另起一套：`ext-<路径哈希>-<名>`。
 * 前缀分开也让它们在 bucket 里一眼可辨。语雀那 24,981 个 key 的规则一个字没动，
 * 不会因此触发重传。
 */
function r2Key(url, ext) {
  const u = new URL(url);
  const base = u.pathname.split('/').pop() || 'image';
  const stem = base.replace(/\.[^.]+$/, '');
  const q = u.search ? '-' + sha1(u.search).slice(0, 8) : '';
  if (u.host.endsWith('cdn.nlark.com')) return `${KEY_PREFIX}${stem}${q}${ext}`;
  const safe = stem.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 40);
  return `${KEY_PREFIX}ext-${sha1(u.origin + u.pathname).slice(0, 12)}-${safe}${q}${ext}`;
}

const srcExt = (url) =>
  (new URL(url).pathname.match(/\.[a-z0-9]+$/i)?.[0] || '.bin').toLowerCase();

// ── 下载（沿用 fetch-docs.mjs 的头与退避策略）────────────────────
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
// 语雀 CDN 认 referer 防盗链；第三方图床不认，带上反而像在冒充，只给 UA
const headersFor = (url) =>
  new URL(url).host.endsWith('cdn.nlark.com')
    ? { 'User-Agent': UA, referer: 'https://www.yuque.com/chaofun/tuxun' }
    : { 'User-Agent': UA };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(url, attempt = 1) {
  try {
    const res = await fetch(url, { headers: headersFor(url) });
    if (!res.ok) {
      const e = new Error(`HTTP ${res.status}`);
      e.status = res.status;
      throw e;
    }
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    // 4xx（429 除外）是永久失败，重试只会白等
    if (attempt >= 4 || (err.status >= 400 && err.status < 500 && err.status !== 429)) throw err;
    await sleep(1000 * 2 ** attempt);
    return download(url, attempt + 1);
  }
}

const MIME = {
  '.png': 'image/png',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

/**
 * 读宽高。animated 时 metadata().height 是整条雪碧图的高（页数 × 单页高），
 * 要的是单页高，否则写进 <img height> 会离谱地大。
 * metadata() 只解头部不解码全图，25k 张也不算负担。
 */
async function dimsOf(buf, animated) {
  try {
    const m = await sharp(buf, { animated }).metadata();
    const h = m.pageHeight ?? m.height;
    return m.width && h ? { w: m.width, h } : null;
  } catch {
    return null;
  }
}

/**
 * 缩放 + 转码。目标是「更小且不更糊」，所以是取最优而不是无脑压：
 *  - 超过 MAX_W 的一律缩到 MAX_W（withoutEnlargement 保证小图不会被放大糊掉）
 *  - svg 矢量原样传，栅格化只会又糊又大；宽高从头部读
 *  - png 多为界面/地图截图（大片纯色 + 细小文字），无损 webp 常比有损还小，
 *    而路牌、车牌这些细节正是本站的内容本身，能无损就无损
 *  - 转码失败（少数损坏/异格式）留原图，总比丢图强
 *
 * 「候选不比原图小就留原图」这条只在**没缩放**时成立：缩过的图尺寸已经不同，
 * 原图不是它的替代品，再小也不能拿来顶替。
 */
async function transcode(buf, url) {
  const ext = srcExt(url);
  if (ext === '.svg')
    return { body: buf, ext: '.svg', type: 'image/svg+xml', dims: await dimsOf(buf, false) };

  const animated = ext === '.gif';
  const keepOriginal = async (extra) => {
    // 第三方图床的 URL 未必带扩展名（googleusercontent 那张就没有），
    // 靠 sharp 嗅探真实格式定 ContentType——传成 octet-stream 浏览器不会当图渲染
    let type = MIME[ext];
    if (!type) {
      const f = await sharp(buf)
        .metadata()
        .then((m) => m.format)
        .catch(() => null);
      type = MIME[`.${f}`] || 'application/octet-stream';
    }
    return { body: buf, ext, type, dims: await dimsOf(buf, animated), ...extra };
  };
  try {
    const img = sharp(buf, { animated });
    const src = await img.metadata();
    const resized = src.width > MAX_W;
    const pipe = () =>
      resized ? img.clone().resize({ width: MAX_W, withoutEnlargement: true }) : img.clone();

    const cands = [await pipe().webp({ quality: 80 }).toBuffer()];
    if (ext === '.png') cands.push(await pipe().webp({ lossless: true }).toBuffer());
    const best = cands.reduce((a, b) => (b.length < a.length ? b : a));

    if (!resized && best.length >= buf.length) return keepOriginal({ kept: true });
    return {
      body: best,
      ext: '.webp',
      type: 'image/webp',
      dims: await dimsOf(best, animated),
      resized,
    };
  } catch (e) {
    return keepOriginal({ fellBack: e.message });
  }
}

// ── 映射表读写 ────────────────────────────────────────────────
async function readMap() {
  try {
    return JSON.parse(await fs.readFile(MAP_PATH, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * 这张图是否已经是本轮（当前 MAX_W 档位）的成果。
 * 光看「表里有没有」不够：首轮留下的是 v1 字符串条目、指向全尺寸对象，
 * 那些必须重做。按 URL 前缀判定，换档位时自动全量重跑，不用手动 --force。
 */
const isCurrent = (v) =>
  Array.isArray(v) && v.length >= 3 && typeof v[0] === 'string' && v[0].includes(`/${KEY_PREFIX}`);

// key 排序 + 每行一条：增量迁移的 diff 才是纯追加，而不是整文件重写。
// 手写而不用 JSON.stringify(_, null, 1)：那样每个 [url, w, h] 会被拆成 5 行。
async function writeMap(map) {
  const lines = Object.keys(map)
    .sort()
    .map((k) => ` ${JSON.stringify(k)}: ${JSON.stringify(map[k])}`);
  const tmp = MAP_PATH + '.tmp';
  await fs.writeFile(tmp, `{\n${lines.join(',\n')}\n}\n`);
  await fs.rename(tmp, MAP_PATH); // 原子替换，中断不会留下半张表
}

/** 建 S3 客户端（顺带校验凭证齐全）。dry-run 不走这里，所以缺凭证也能验管道。 */
async function makeS3() {
  const missing = Object.entries(ENV).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.error(
      `✗ 缺少 R2 配置: ${missing.join(', ')}\n` +
        `   请照 .env.example 建 .env.local（不会入库，.gitignore 已含 .env*），\n` +
        `   开通步骤见 R2-SETUP.md。只想验证管道可加 --dry-run。`,
    );
    process.exit(1);
  }
  const S3Cmd = await import('@aws-sdk/client-s3');
  const s3 = new S3Cmd.S3Client({
    region: 'auto',
    endpoint: `https://${ENV.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: ENV.accessKeyId, secretAccessKey: ENV.secretAccessKey },
  });
  return { s3, S3Cmd };
}

/**
 * 清理 bucket 里没被 data/image-map.json 引用的对象（换档位后遗留的旧档等）。
 *
 * 判据取「表里引用了没有」而不是「key 前缀对不对」：前缀判据会把 srcset 小档
 * （img/w800、img/w1200）当成旧档一起删光，而且漏掉当前前缀下的孤儿。表是渲染端
 * 唯一的真相来源——表里没有的对象，站点上任何一处都不会引用到。
 *
 * 单独一条路径、不与迁移混跑：先把新档全传完、site 上线确认正常，再来删旧的。
 * `--prune --dry-run` 只列不删，先看清楚要删什么。删除不可逆。
 */
async function prune() {
  const map = await readMap();
  const live = new Set();
  for (const v of Object.values(map)) {
    if (typeof v === 'string') live.add(new URL(v).pathname.replace(/^\/+/, ''));
    else if (Array.isArray(v)) {
      const key = new URL(v[0]).pathname.replace(/^\/+/, '');
      live.add(key);
      for (const t of v[3] || []) live.add(tierUrl(key, t));
    }
  }
  if (!live.size) {
    console.error('✗ data/image-map.json 是空的——那样会删光整个 bucket，拒绝执行。');
    process.exit(1);
  }

  const { s3, S3Cmd } = await makeS3();
  const victims = [];
  let total = 0;
  let token;
  do {
    const page = await s3.send(
      new S3Cmd.ListObjectsV2Command({ Bucket: ENV.bucket, ContinuationToken: token }),
    );
    for (const o of page.Contents || []) {
      total++;
      if (!live.has(o.Key)) victims.push({ Key: o.Key, size: o.Size || 0 });
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);

  const bytes = victims.reduce((n, v) => n + v.size, 0);
  const missing = live.size - (total - victims.length);
  console.log(
    `bucket 共 ${total} 个对象｜表里引用 ${live.size} 个｜表里没引用的 ${victims.length} 个` +
      `（${(bytes / 1048576).toFixed(1)}MB）`,
  );
  if (missing > 0)
    console.warn(`⚠ 表里有 ${missing} 个 key 在 bucket 里找不到——这些图线上会 404，建议先查清再删`);
  if (!victims.length) return;
  if (DRY) {
    victims.slice(0, 10).forEach((v) => console.log(`  会删 ${v.Key}`));
    if (victims.length > 10) console.log(`  …另有 ${victims.length - 10} 个`);
    console.log('dry-run：未删除任何对象。去掉 --dry-run 才会真删。');
    return;
  }
  // DeleteObjects 单次上限 1000
  let deleted = 0;
  for (let i = 0; i < victims.length; i += 1000) {
    const batch = victims.slice(i, i + 1000);
    const res = await s3.send(
      new S3Cmd.DeleteObjectsCommand({
        Bucket: ENV.bucket,
        Delete: { Objects: batch.map(({ Key }) => ({ Key })), Quiet: true },
      }),
    );
    deleted += batch.length - (res.Errors?.length || 0);
    (res.Errors || []).forEach((e) => console.warn(`  ✗ ${e.Key}: ${e.Message}`));
    console.log(`  已删 ${deleted}/${victims.length} …`);
  }
  console.log(`\n删除完成 ${deleted} 个对象，释放约 ${(bytes / 1048576).toFixed(1)}MB`);
}

/**
 * 为已有 master 补 srcset 小档。独立一条路径：master 迁移已经跑完并上线，
 * 这一步是纯增量，中断了重跑即可（表里记了哪些档已成，不会重传）。
 */
async function buildTiers() {
  const { s3, S3Cmd } = await makeS3();
  const map = await readMap();

  let skipNonWebp = 0;
  const todo = [];
  for (const [url, v] of Object.entries(map)) {
    if (!isCurrent(v)) continue;
    if (MATCH && !url.includes(MATCH)) continue;
    // 只给 webp master 拆档：留原图的（gif/png 转 webp 不划算的那 192 张、svg、
    // 转码失败的）扩展名不是 .webp，拆档就得让小档换扩展名，档位间的纯路径替换
    // 也就不成立了。这些图本来就小（正因为小才没转成 webp）。
    if (!v[0].endsWith('.webp')) {
      skipNonWebp++;
      continue;
    }
    const have = v[3] || [];
    // 只做比 master 明显小的档：1389px 的图再切 1200 档，省不下几个字节
    const want = TIERS.filter((t) => v[1] > t * 1.1 && !have.includes(t));
    if (want.length) todo.push({ url, v, have, want });
  }
  const capped = todo.slice(0, LIMIT);

  console.log(
    `表内 master ${Object.values(map).filter(isCurrent).length} 张` +
      `｜留原图不拆档 ${skipNonWebp}｜待补小档 ${todo.length} 张（本次处理 ${capped.length}）`,
  );
  console.log(`档位 ${TIERS.join('/')}｜模式: ${DRY ? 'dry-run（不上传、不写表）' : '上传'}｜并发 ${CONCURRENCY}`);

  const limit = pLimit(CONCURRENCY);
  const stats = { made: 0, failed: 0, bytesMaster: 0, bytesTier: 0 };
  const failures = [];
  let done = 0;
  let dirty = 0;

  await Promise.all(
    capped.map(({ url, v, have, want }) =>
      limit(async () => {
        try {
          const masterKey = new URL(v[0]).pathname.replace(/^\/+/, '');
          const obj = await s3.send(
            new S3Cmd.GetObjectCommand({ Bucket: ENV.bucket, Key: masterKey }),
          );
          const buf = Buffer.from(await obj.Body.transformToByteArray());
          stats.bytesMaster += buf.length;

          // gif 源转出来的 master 是动图 webp，不加 animated 会只留第一帧
          const animated = srcExt(url) === '.gif';
          const png = srcExt(url) === '.png';
          const made = [];
          for (const t of want) {
            const img = sharp(buf, { animated }).resize({ width: t, withoutEnlargement: true });
            const cands = [await img.clone().webp({ quality: 80 }).toBuffer()];
            if (png) cands.push(await img.clone().webp({ lossless: true }).toBuffer());
            const body = cands.reduce((a, b) => (b.length < a.length ? b : a));
            const dims = await dimsOf(body, animated);
            stats.bytesTier += body.length;
            if (!DRY) {
              await s3.send(
                new S3Cmd.PutObjectCommand({
                  Bucket: ENV.bucket,
                  Key: tierUrl(masterKey, t),
                  Body: body,
                  ContentType: 'image/webp',
                  CacheControl: 'public, max-age=31536000, immutable',
                  ...(dims && { Metadata: { w: String(dims.w), h: String(dims.h) } }),
                }),
              );
            }
            made.push(t);
            stats.made++;
          }
          if (!DRY && made.length) {
            map[url] = [v[0], v[1], v[2], [...have, ...made].sort((a, b) => a - b)];
            dirty++;
          }
          if (DRY)
            console.log(`  ${v[1]}px master ${(buf.length / 1024).toFixed(0)}KB → 补 ${made.join('/')} 档`);
        } catch (e) {
          // 补档失败不写表 → 该图继续只用 master，srcset 里不会出现坏链
          stats.failed++;
          failures.push(`${url} :: ${e.message}`);
        } finally {
          if (++done % 200 === 0) {
            if (dirty && !DRY) await writeMap(map);
            dirty = 0;
            console.log(`  ${done}/${capped.length} …`);
          }
        }
      }),
    ),
  );

  if (!DRY) await writeMap(map);
  console.log(`\n生成小档 ${stats.made} 个｜失败 ${stats.failed} 张`);
  console.log(
    `读取 master ${(stats.bytesMaster / 1048576).toFixed(1)}MB → 小档合计 ${(stats.bytesTier / 1048576).toFixed(1)}MB`,
  );
  if (failures.length) {
    console.warn(`\n⚠ ${failures.length} 张补档失败（这些图仍只用 master，重跑会再试）:`);
    failures.slice(0, 20).forEach((f) => console.warn('  ' + f));
    if (failures.length > 20) console.warn(`  …另有 ${failures.length - 20} 条`);
  }
}

async function main() {
  if (PRUNE) return prune();
  if (TIERS_ONLY) return buildTiers();

  const { urls: all, hosts } = await collectUrls();
  const map = FORCE ? {} : await readMap();

  // key 冲突会让两张不同的图互相覆盖，且事后极难发现，宁可当场停下
  const seen = new Map();
  for (const u of all) {
    const k = r2Key(u, '.webp');
    if (seen.has(k)) {
      console.error(`✗ R2 key 冲突: ${k}\n   ${seen.get(k)}\n   ${u}`);
      process.exit(1);
    }
    seen.set(k, u);
  }

  const todo = all
    .filter((u) => !isCurrent(map[u]) && (!MATCH || u.includes(MATCH)))
    .slice(0, LIMIT);
  const stale = all.filter((u) => map[u] && !isCurrent(map[u])).length;
  console.log(
    `图 ${all.length} 张（${Object.entries(hosts)
      .sort((a, b) => b[1] - a[1])
      .map(([h, n]) => `${h} ${n}`)
      .join('｜')}）`,
  );
  console.log(
    `已是 ${KEY_PREFIX} 档 ${all.filter((u) => isCurrent(map[u])).length}` +
      `｜旧档/失败待重做 ${stale}｜本次待处理 ${todo.length}`,
  );
  console.log(`模式: ${DRY ? 'dry-run（不建客户端、不上传、不写表）' : '上传'}｜并发 ${CONCURRENCY}｜上限宽 ${MAX_W}px`);

  let s3 = null;
  let S3Cmd = null;
  if (!DRY) ({ s3, S3Cmd } = await makeS3());

  const base = ENV.publicBase || 'https://<R2_PUBLIC_BASE>';
  const limit = pLimit(CONCURRENCY);
  const stats = {
    uploaded: 0, existed: 0, failed: 0, dead: 0, bytesIn: 0, bytesOut: 0,
    fellBack: 0, kept: 0, resized: 0, noDims: 0,
  };
  const failures = [];
  let done = 0;
  let dirty = 0;

  await Promise.all(
    todo.map((url) =>
      limit(async () => {
        try {
          // 表丢了但对象还在时的兜底：命中就只补写表、不重传。宽高存在对象的
          // 用户元数据里，正是为了这条路径——否则命中也拿不到宽高，只能退回重传。
          // 候选两个 key——转码后是 .webp，留原图时是原扩展名（见 transcode）
          if (s3) {
            for (const ext of [...new Set(['.webp', srcExt(url)])]) {
              const key = r2Key(url, ext);
              try {
                const head = await s3.send(
                  new S3Cmd.HeadObjectCommand({ Bucket: ENV.bucket, Key: key }),
                );
                const w = Number(head.Metadata?.w);
                const h = Number(head.Metadata?.h);
                if (!(w > 0 && h > 0)) break; // 元数据缺失：当没传过，往下重做
                map[url] = [`${base}/${key}`, w, h];
                stats.existed++;
                dirty++;
                return;
              } catch {
                /* 不存在，试下一个 */
              }
            }
          }

          const raw = await download(url);
          const { body, ext, type, fellBack, kept, dims, resized } = await transcode(raw, url);
          const key = r2Key(url, ext);
          stats.bytesIn += raw.length;
          stats.bytesOut += body.length;
          if (fellBack) stats.fellBack++;
          if (kept) stats.kept++;
          if (resized) stats.resized++;
          if (!dims) stats.noDims++;

          if (!DRY) {
            await s3.send(
              new S3Cmd.PutObjectCommand({
                Bucket: ENV.bucket,
                Key: key,
                Body: body,
                ContentType: type,
                // key 含内容指纹（时间戳+uuid[+query 哈希]）与宽度档位，内容永不变，
                // 可以放心长缓存；换档位是换 key，不会撞上这里的 immutable
                CacheControl: 'public, max-age=31536000, immutable',
                ...(dims && { Metadata: { w: String(dims.w), h: String(dims.h) } }),
              }),
            );
            // 读不出宽高的（极少数损坏/异格式）退回 v1 字符串条目：
            // 渲染端照样能替换 src，只是这张不写 width/height
            map[url] = dims ? [`${base}/${key}`, dims.w, dims.h] : `${base}/${key}`;
            dirty++;
          }
          stats.uploaded++;
          if (DRY)
            console.log(
              `  ${(raw.length / 1024).toFixed(0)}KB → ${(body.length / 1024).toFixed(0)}KB` +
                `  ${dims ? `${dims.w}×${dims.h}` : '尺寸未知'}${resized ? ' (已缩放)' : ''}  ${base}/${key}`,
            );
        } catch (e) {
          // 永久失败不写表 → 该图继续走原链，不影响上线
          stats.failed++;
          failures.push(`${url} :: ${e.message}`);
          // 但 404/410 是「源站上这张图没了」，回退原链只会渲染出一个碎图标
          // （denmark 那两张 squarespace 图就是）。记成 0 让渲染端整个跳过它。
          // 标记不是终态：0 不满足 isCurrent，下次重跑照样会再去拉一遍，
          // 图要是回来了就自动转正。
          if ((e.status === 404 || e.status === 410) && !DRY) {
            map[url] = 0;
            stats.dead++;
            dirty++;
          }
        } finally {
          // 边跑边落盘：2.5 万张跑一半崩了也不用从头再来
          if (++done % 200 === 0) {
            if (dirty && !DRY) await writeMap(map);
            dirty = 0;
            console.log(`  ${done}/${todo.length} …`);
          }
        }
      }),
    ),
  );

  if (!DRY) await writeMap(map);

  const pct = stats.bytesIn ? (100 - (stats.bytesOut / stats.bytesIn) * 100).toFixed(1) : '0';
  console.log(
    `\n上传 ${stats.uploaded}｜已存在 ${stats.existed}｜失败 ${stats.failed}` +
      (stats.dead ? `（其中源站已 404/410 ${stats.dead} 张，标记为不渲染）` : '') +
      (stats.kept ? `｜转 webp 不划算保留原图 ${stats.kept}` : '') +
      (stats.fellBack ? `｜转码失败保留原图 ${stats.fellBack}` : ''),
  );
  console.log(
    `缩到 ${MAX_W}px ${stats.resized} 张` +
      (stats.noDims ? `｜读不出宽高 ${stats.noDims} 张（这些不写 width/height）` : ''),
  );
  console.log(
    `体积 ${(stats.bytesIn / 1048576).toFixed(1)}MB → ${(stats.bytesOut / 1048576).toFixed(1)}MB（省 ${pct}%）`,
  );
  if (!DRY) console.log(`data/image-map.json: ${Object.keys(map).length} 条`);
  if (failures.length) {
    console.warn(`\n⚠ ${failures.length} 张失败（这些图仍走语雀原链，重跑本脚本会再试）:`);
    failures.slice(0, 20).forEach((f) => console.warn('  ' + f));
    if (failures.length > 20) console.warn(`  …另有 ${failures.length - 20} 条`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
