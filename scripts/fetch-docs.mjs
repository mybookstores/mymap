#!/usr/bin/env node
/**
 * 抓取语雀《图寻文档》全部文档 markdown。
 * 数据源为公开知识库，走匿名内部 API，礼貌限速（串行 + 200ms 抖动 + 指数退避重试）。
 * 产物:
 *   content/raw/{slug}.md   markdown 正文 + YAML frontmatter
 *   data/manifest.json      slug -> { updatedAt, wordCount, title } （增量同步依据）
 *   data/toc-tree.json      带分组路径的目录树（供导航/索引使用）
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BOOK_ID = 35361605;
const NAMESPACE = 'chaofun/tuxun';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RAW_DIR = path.join(ROOT, 'content/raw');
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
  'x-requested-with': 'XMLHttpRequest',
  referer: `https://www.yuque.com/${NAMESPACE}`,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = () => 150 + Math.random() * 150;

async function fetchJson(url, attempt = 1) {
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) {
      const e = new Error(`HTTP ${res.status}`);
      e.status = res.status;
      throw e;
    }
    return await res.json();
  } catch (err) {
    // 4xx（限流 429 除外）是永久性失败，重试只会白等
    if (attempt >= 4 || (err.status >= 400 && err.status < 500 && err.status !== 429)) {
      throw err;
    }
    const backoff = 1000 * 2 ** attempt;
    console.warn(`  retry ${attempt} after ${backoff}ms: ${url} (${err.message})`);
    await sleep(backoff);
    return fetchJson(url, attempt + 1);
  }
}

// YAML 安全：全部值用 JSON.stringify 编码
function frontmatter(obj) {
  const lines = Object.entries(obj).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  return `---\n${lines.join('\n')}\n---\n\n`;
}

async function main() {
  await fs.mkdir(RAW_DIR, { recursive: true });

  // 1. 文档列表（含更新时间/字数）
  console.log('fetching doc list...');
  const list = await fetchJson(`https://www.yuque.com/api/docs?book_id=${BOOK_ID}`);
  const docsMeta = new Map(list.data.map((d) => [d.slug, d]));

  // 2. 目录树：用 toc 快照建立 slug -> 分组路径
  const toc = JSON.parse(await fs.readFile(path.join(ROOT, 'data/yuque_toc.json'), 'utf8'));
  const byUuid = new Map(toc.map((n) => [n.uuid, n]));
  const groupPath = (node) => {
    const chain = [];
    let cur = node;
    while (cur && cur.parent_uuid) {
      cur = byUuid.get(cur.parent_uuid);
      if (cur) chain.unshift(cur.title);
    }
    return chain;
  };
  const tree = toc
    .filter((n) => n.type === 'DOC')
    .map((n) => ({ slug: n.url, title: n.title, path: groupPath(n) }));
  await fs.writeFile(path.join(ROOT, 'data/toc-tree.json'), JSON.stringify(tree, null, 1));

  // 3. 逐篇抓取（TOC 内的文档为准；列表中不在 TOC 的一并抓取标记为 orphan）
  const tocSlugs = new Set(tree.map((t) => t.slug));
  const targets = [
    ...tree,
    ...[...docsMeta.values()]
      .filter((d) => !tocSlugs.has(d.slug))
      .map((d) => ({ slug: d.slug, title: d.title, path: ['__orphan__'] })),
  ];

  let prev = {};
  try {
    prev = JSON.parse(await fs.readFile(path.join(ROOT, 'data/manifest.json'), 'utf8'));
  } catch {}

  const manifest = {};
  const skipped = [];
  let done = 0;
  for (const t of targets) {
    const meta = docsMeta.get(t.slug) || {};
    const file = path.join(RAW_DIR, `${t.slug}.md`);
    const entry = {
      title: t.title,
      updatedAt: meta.content_updated_at || null,
      wordCount: meta.word_count || 0,
    };
    // 增量：manifest 里时间没变且文件存在就跳过
    if (prev[t.slug]?.updatedAt === entry.updatedAt && (await fs.stat(file).catch(() => null))) {
      manifest[t.slug] = prev[t.slug];
      done++;
      continue;
    }

    try {
      const r = await fetchJson(
        `https://www.yuque.com/api/docs/${encodeURIComponent(t.slug)}?book_id=${BOOK_ID}&merge_dynamic_data=false&mode=markdown`,
      );
      const body = r?.data?.sourcecode ?? r?.data?.content ?? '';
      const fm = frontmatter({
        title: t.title,
        slug: t.slug,
        path: t.path,
        updatedAt: entry.updatedAt,
        wordCount: entry.wordCount,
        source: `https://www.yuque.com/${NAMESPACE}/${t.slug}`,
      });
      await fs.writeFile(file, fm + body);
      manifest[t.slug] = entry;
    } catch (err) {
      // 个别文档可能被单独设为私密/受限（如 china 篇 403），跳过不中断；
      // 上次抓过且本地文件还在时保留旧 manifest 条目，避免瞬时故障把文档挤出索引
      if (prev[t.slug] && (await fs.stat(file).catch(() => null))) {
        manifest[t.slug] = prev[t.slug];
        console.warn(`  kept stale: ${t.slug} (${err.message})`);
      } else {
        console.warn(`  skipped: ${t.slug} (${err.message})`);
      }
      skipped.push({ slug: t.slug, title: t.title, error: err.message });
    }
    done++;
    if (done % 20 === 0) console.log(`  ${done}/${targets.length}`);
    await sleep(jitter());
  }

  await fs.writeFile(path.join(ROOT, 'data/manifest.json'), JSON.stringify(manifest, null, 1));
  await fs.writeFile(path.join(ROOT, 'data/skipped.json'), JSON.stringify(skipped, null, 1));
  console.log(`done: ${Object.keys(manifest).length} docs -> content/raw/, skipped: ${skipped.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
