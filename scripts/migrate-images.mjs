#!/usr/bin/env node
/**
 * 把语雀 CDN 上的图片迁移到自建 Cloudflare R2，产出 data/image-map.json
 * （原链 → R2 链接）。渲染侧由 lib/image-map.mjs 查这张表做构建期替换。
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
 *
 * 设计要点:
 *   - 幂等：已在 image-map.json 里的图直接跳过（断点续传的主路径）；表丢了还有
 *     HeadObject 兜底，命中就只补写表、不重传。
 *   - 可回退：只有确认上传成功的图才写进表，失败的图查不到 → 渲染时原样走语雀。
 *     所以中途中断、部分迁移都能直接上线。
 *   - 保真：带 ?x-oss-process 的图按「处理后的那一张」下载与入库（那段 query 决定
 *     裁剪/缩放/水印，换成原图会让构图和尺寸都变样），key 里掺 query 的哈希区分。
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pLimit from 'p-limit';
import { imageKey } from '../lib/image-map.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAP_PATH = path.join(ROOT, 'data/image-map.json');
const RAW_DIR = path.join(ROOT, 'content/raw');
const KEY_PREFIX = 'img/';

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
  let skipped = 0;
  for (const f of files) {
    const text = await fs.readFile(path.join(RAW_DIR, f), 'utf8');
    for (const m of text.matchAll(IMG_RE)) {
      const key = imageKey(m[1]);
      // 只迁语雀：squarespace / googleusercontent 那几十张是别人的图床，不碰
      if (key.includes('cdn.nlark.com')) urls.add(key);
      else skipped++;
    }
  }
  return { urls: [...urls].sort(), skipped };
}

/**
 * R2 对象 key。用语雀 path 尾（时间戳 + uuid，天然唯一）作主体；带 query 的
 * 再掺 8 位 query 哈希——同一张原图会被不同水印参数引用多次（实测 50 组），
 * 不区分就会互相覆盖。
 */
function r2Key(url, ext) {
  const u = new URL(url);
  const base = u.pathname.split('/').pop() || 'image';
  const stem = base.replace(/\.[^.]+$/, '');
  const q = u.search
    ? '-' + crypto.createHash('sha1').update(u.search).digest('hex').slice(0, 8)
    : '';
  return `${KEY_PREFIX}${stem}${q}${ext}`;
}

const srcExt = (url) =>
  (new URL(url).pathname.match(/\.[a-z0-9]+$/i)?.[0] || '.bin').toLowerCase();

// ── 下载（沿用 fetch-docs.mjs 的头与退避策略）────────────────────
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  referer: 'https://www.yuque.com/chaofun/tuxun',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(url, attempt = 1) {
  try {
    const res = await fetch(url, { headers: HEADERS });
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
 * 转码。目标是「更小且不更糊」，所以是取最优而不是无脑压：
 *  - svg 矢量原样传，栅格化只会又糊又大
 *  - png 多为界面/地图截图（大片纯色 + 细小文字），无损 webp 常比有损还小，
 *    而路牌、车牌这些细节正是本站的内容本身，能无损就无损
 *  - 任何候选都不比原图小就留原图（实测小 png 有损后反而胀一倍）
 *  - 转码失败（少数损坏/异格式）也留原图，总比丢图强
 */
async function transcode(buf, url) {
  const ext = srcExt(url);
  if (ext === '.svg') return { body: buf, ext: '.svg', type: 'image/svg+xml' };
  const keepOriginal = (extra) => ({
    body: buf,
    ext,
    type: MIME[ext] || 'application/octet-stream',
    ...extra,
  });
  try {
    const img = sharp(buf, { animated: ext === '.gif' });
    const cands = [await img.clone().webp({ quality: 80 }).toBuffer()];
    if (ext === '.png') cands.push(await img.clone().webp({ lossless: true }).toBuffer());
    const best = cands.reduce((a, b) => (b.length < a.length ? b : a));
    if (best.length >= buf.length) return keepOriginal({ kept: true });
    return { body: best, ext: '.webp', type: 'image/webp' };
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
// key 排序 + 每行一条：增量迁移的 diff 才是纯追加，而不是整文件重写
async function writeMap(map) {
  const sorted = Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
  const tmp = MAP_PATH + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(sorted, null, 1) + '\n');
  await fs.rename(tmp, MAP_PATH); // 原子替换，中断不会留下半张表
}

async function main() {
  const { urls: all, skipped } = await collectUrls();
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
    .filter((u) => !map[u] && (!MATCH || u.includes(MATCH)))
    .slice(0, LIMIT);
  console.log(
    `语雀图 ${all.length} 张（另有 ${skipped} 处非语雀外链不迁）` +
      `｜已在表内 ${all.length - all.filter((u) => !map[u]).length}｜本次待处理 ${todo.length}`,
  );
  console.log(`模式: ${DRY ? 'dry-run（不建客户端、不上传、不写表）' : '上传'}｜并发 ${CONCURRENCY}`);

  let s3 = null;
  let S3Cmd = null;
  if (!DRY) {
    const missing = Object.entries(ENV).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) {
      console.error(
        `✗ 缺少 R2 配置: ${missing.join(', ')}\n` +
          `   请照 .env.example 建 .env.local（不会入库，.gitignore 已含 .env*），\n` +
          `   开通步骤见 R2-SETUP.md。只想验证管道可加 --dry-run。`,
      );
      process.exit(1);
    }
    const sdk = await import('@aws-sdk/client-s3');
    S3Cmd = sdk;
    s3 = new sdk.S3Client({
      region: 'auto',
      endpoint: `https://${ENV.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: ENV.accessKeyId, secretAccessKey: ENV.secretAccessKey },
    });
  }

  const base = ENV.publicBase || 'https://<R2_PUBLIC_BASE>';
  const limit = pLimit(CONCURRENCY);
  const stats = { uploaded: 0, existed: 0, failed: 0, bytesIn: 0, bytesOut: 0, fellBack: 0, kept: 0 };
  const failures = [];
  let done = 0;
  let dirty = 0;

  await Promise.all(
    todo.map((url) =>
      limit(async () => {
        try {
          // 表丢了但对象还在时的兜底：命中就只补写表，不重传。
          // 候选两个 key——转码后是 .webp，留原图时是原扩展名（见 transcode）
          if (s3) {
            let hit = null;
            for (const ext of [...new Set(['.webp', srcExt(url)])]) {
              const key = r2Key(url, ext);
              try {
                await s3.send(new S3Cmd.HeadObjectCommand({ Bucket: ENV.bucket, Key: key }));
                hit = key;
                break;
              } catch {
                /* 不存在，试下一个 */
              }
            }
            if (hit) {
              map[url] = `${base}/${hit}`;
              stats.existed++;
              dirty++;
              return;
            }
          }

          const raw = await download(url);
          const { body, ext, type, fellBack, kept } = await transcode(raw, url);
          const key = r2Key(url, ext);
          stats.bytesIn += raw.length;
          stats.bytesOut += body.length;
          if (fellBack) stats.fellBack++;
          if (kept) stats.kept++;

          if (!DRY) {
            await s3.send(
              new S3Cmd.PutObjectCommand({
                Bucket: ENV.bucket,
                Key: key,
                Body: body,
                ContentType: type,
                // key 含内容指纹（时间戳+uuid[+query 哈希]），内容永不变，可以放心长缓存
                CacheControl: 'public, max-age=31536000, immutable',
              }),
            );
            map[url] = `${base}/${key}`;
            dirty++;
          }
          stats.uploaded++;
          if (DRY) console.log(`  ${(raw.length / 1024).toFixed(0)}KB → ${(body.length / 1024).toFixed(0)}KB  ${base}/${key}`);
        } catch (e) {
          // 永久失败不写表 → 该图继续走语雀原链，不影响上线
          stats.failed++;
          failures.push(`${url} :: ${e.message}`);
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
      (stats.kept ? `｜转 webp 不划算保留原图 ${stats.kept}` : '') +
      (stats.fellBack ? `｜转码失败保留原图 ${stats.fellBack}` : ''),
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
