import fs from 'node:fs';
import path from 'node:path';
import { listDocSlugs } from './content';

/**
 * 文章页的内部导航数据。
 *
 * 266 篇攻略此前彼此不通：每篇只有「返回地图」「全部攻略」两个出口，读完一篇
 * 想看同一个国家的另一篇，只能回目录页从 253 条里找。这里把三份既有数据凑成
 * 每篇文章的上下文，不新增构建产物：
 *   data/mapping.json   地区 → primary + extra，反过来就是「这篇属于哪个地区」
 *   data/toc-tree.json  《图寻文档》的原始目录顺序，就是上一篇/下一篇的顺序
 *   data/manifest.json  标题（toc 里没有的 13 篇也能取到）
 *
 * 三份都在构建期读，静态导出后没有运行时开销。
 */

const ROOT = process.cwd();
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

export interface DocLink {
  slug: string;
  title: string;
}

export interface DocRegion {
  kind: 'country' | 'province';
  /** 国家是 ISO2，省份是 adcode——首页 ?region= 两种都按这个值找 */
  code: string;
  name: string;
}

export interface DocNav {
  /** 专题类文章没有地区（66 篇里的电线杆 meta、植被、气候之类） */
  region: DocRegion | null;
  /** 同一地区的其他攻略。129 国里只有 22 个国家 + 4 个省有第二篇 */
  siblings: DocLink[];
  prev: DocLink | null;
  next: DocLink | null;
}

interface Nav {
  bySlug: Map<string, { region: DocRegion; all: string[] }>;
  /** 反向：地区码 → 它的首篇攻略。文章页底部的特征关系要链到那个地区去 */
  byCode: Map<string, DocLink>;
  order: string[];
  title: (slug: string) => string;
}

let cache: Nav | null = null;

function build(): Nav {
  const mapping = readJson('data/mapping.json') as {
    countries: Record<string, { name: string; primary?: string; extra?: string[] }>;
    provinces: Record<string, { name: string; primary?: string; extra?: string[] }>;
  };
  const manifest = readJson('data/manifest.json') as Record<string, { title?: string }>;
  const toc = readJson('data/toc-tree.json') as { slug: string; title: string }[];
  const available = new Set(listDocSlugs());

  const bySlug = new Map<string, { region: DocRegion; all: string[] }>();
  const byCode = new Map<string, DocLink>();
  for (const [kind, src] of [
    ['country', mapping.countries],
    ['province', mapping.provinces],
  ] as const) {
    for (const [code, r] of Object.entries(src)) {
      const all = [r.primary, ...(r.extra ?? [])].filter(
        (s): s is string => typeof s === 'string' && available.has(s),
      );
      const region: DocRegion = { kind, code, name: r.name };
      for (const s of all) bySlug.set(s, { region, all });
      if (all.length) byCode.set(code, { slug: all[0], title: r.name });
    }
  }

  // 目录里没有的那 13 篇（法规条文、每日挑战、重庆进阶…）不参与上一篇/下一篇：
  // 硬塞进序列只会让相邻文章之间毫无关系。它们仍有地区链和同地区其他攻略。
  const order = toc.map((d) => d.slug).filter((s) => available.has(s));
  const tocTitle = new Map(toc.map((d) => [d.slug, d.title]));

  return {
    bySlug,
    byCode,
    order,
    title: (slug) => manifest[slug]?.title ?? tocTitle.get(slug) ?? slug,
  };
}

/**
 * 地区码 → 首篇攻略。129 国里有 108 个国家没有攻略（特征关系照样能指向它们，
 * 比如「与也门相同」），这时返回 null，页面退回到 `/?region=` 让地图去接。
 */
export function regionGuide(code: string): DocLink | null {
  cache ??= build();
  return cache.byCode.get(code) ?? null;
}

export function docNav(slug: string): DocNav {
  cache ??= build();
  const { bySlug, order, title } = cache;
  const link = (s: string | undefined): DocLink | null => (s ? { slug: s, title: title(s) } : null);

  const hit = bySlug.get(slug);
  const i = order.indexOf(slug);
  return {
    region: hit?.region ?? null,
    siblings: (hit?.all ?? []).filter((s) => s !== slug).map((s) => ({ slug: s, title: title(s) })),
    prev: i > 0 ? link(order[i - 1]) : null,
    next: i >= 0 && i < order.length - 1 ? link(order[i + 1]) : null,
  };
}
