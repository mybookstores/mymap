#!/usr/bin/env node
/**
 * 构建攻略索引：把 content/raw/*.md + data/mapping.json + data/manifest.json
 * 汇总成前端可用的索引 public/data/guides-index.json：
 *   countries: { JP: {name, primary:{slug,title,updatedAt,wordCount,headings,hero}, extra:[...]}, ... }
 *   provinces: { "120000": {...}, ... }
 *   topics:    [{slug,title,group}]
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveImageThumb } from '../lib/image-map.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => fs.readFile(path.join(ROOT, p), 'utf8');
const readJson = (p) => read(p).then(JSON.parse);

function parseDoc(md) {
  // frontmatter 之后的正文
  const body = md.replace(/^---\n[\s\S]*?\n---\n/, '');
  const headings = [];
  let inCode = false;
  for (const line of body.split('\n')) {
    if (/^```/.test(line)) inCode = !inCode;
    if (inCode) continue;
    const m = /^(#{1,3})\s+(.+)/.exec(line);
    if (m) {
      // 剥离图片/链接/HTML 标签，抽屉预览里不能出现原始 URL 与 <font> 源码；
      // alt/链接文字允许一层嵌套方括号（CommonMark 平衡括号规则）
      const text = m[2]
        .replace(/!\[(?:[^[\]]|\[[^\]]*\])*\]\([^)]*\)/g, '')
        .replace(/\[((?:[^[\]]|\[[^\]]*\])*)\]\([^)]*\)/g, '$1')
        // 标签名须以 ASCII 字母打头，与 lib/content.ts 的 extractHeadings 一致：
        // 「<壹>」这类不是标签，页面上原样显示，抽屉预览里也应当留着
        .replace(/<\/?[A-Za-z][^>]*>/g, '')
        .replace(/[*`]/g, '')
        .trim();
      if (text) headings.push({ depth: m[1].length, text });
    }
    if (headings.length >= 30) break;
  }
  // 首图直接落进 guides-index.json 供抽屉运行期消费，所以替换也在这里做完，
  // GuideDrawer 无需改（与 ArticleRenderer 共用同一张表、同一套 key 规则）。
  // 抽屉里它只是一条 h-32 的窄带，取最小档就够。
  // 逐张往下找而不是只取第一张：首图可能正好是源站已失效的那种（resolveImageThumb
  // 返回 null），那就顺延到下一张，别让整个抽屉少一条 hero。
  let hero = null;
  for (const m of body.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)/g)) {
    hero = resolveImageThumb(m[1]);
    if (hero) break;
  }
  return { headings, hero };
}

async function docInfo(slug, manifest) {
  const meta = manifest[slug];
  if (!meta) return null;
  try {
    const md = await read(`content/raw/${slug}.md`);
    const { headings, hero } = parseDoc(md);
    return {
      slug,
      title: meta.title,
      updatedAt: meta.updatedAt,
      wordCount: meta.wordCount,
      headings: headings.slice(0, 12),
      hero,
    };
  } catch {
    return null; // 受限未抓到的文档
  }
}

async function main() {
  const mapping = await readJson('data/mapping.json');
  const manifest = await readJson('data/manifest.json');

  const out = { countries: {}, provinces: {}, topics: mapping.topics || [] };

  for (const [kind, src] of [
    ['countries', mapping.countries || {}],
    ['provinces', mapping.provinces || {}],
  ]) {
    for (const [key, region] of Object.entries(src)) {
      const primary = region.primary ? await docInfo(region.primary, manifest) : null;
      const extra = (
        await Promise.all((region.extra || []).map((s) => docInfo(s, manifest)))
      ).filter(Boolean);
      if (!primary && extra.length === 0) continue;
      out[kind][key] = { name: region.name, primary, extra };
    }
  }

  await fs.mkdir(path.join(ROOT, 'public/data'), { recursive: true });
  await fs.writeFile(
    path.join(ROOT, 'public/data/guides-index.json'),
    JSON.stringify(out),
  );
  console.log(
    `guides-index.json: countries=${Object.keys(out.countries).length}, provinces=${Object.keys(out.provinces).length}, topics=${out.topics.length}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
