import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, 'content/raw');

export interface DocMeta {
  title: string;
  slug: string;
  path: string[];
  updatedAt: string | null;
  wordCount: number;
  source: string;
}

export function listDocSlugs(): string[] {
  if (!fs.existsSync(RAW_DIR)) return [];
  return fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.replace(/\.md$/, ''));
}

export function readDoc(slug: string): { meta: DocMeta; content: string } | null {
  const file = path.join(RAW_DIR, `${slug}.md`);
  if (!fs.existsSync(file)) return null;
  const { data, content } = matter(fs.readFileSync(file, 'utf8'));
  return { meta: data as DocMeta, content };
}

/**
 * 抽一段纯文本摘要，给 <meta name="description"> 和分享卡片用。
 *
 * 语雀正文脏得很，直接截前 N 个字会得到一堆 `<font style="color:...">` 源码或者
 * 图片 URL。所以按行过一遍，跳过这些「不是给人读的第一句话」的东西：
 *   - ``` 代码块、::: 提示块（后者在本库里几乎全是版权声明与免责条款，
 *     hubei 开头就是两大段，拿它当摘要等于每篇都在讲版权）
 *   - 标题、纯图片行、表格、分割线、<a name=...> 这类锚点残留
 * 剩下的行再剥掉行内标记（图片、链接壳、粗斜体、行内代码、HTML 标签）。
 */
export function excerpt(markdown: string, max = 150): string {
  const parts: string[] = [];
  let inCode = false;
  let inFence = false;
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (/^```/.test(line)) { inCode = !inCode; continue; }
    if (/^:::/.test(line)) { inFence = !/^:::\s*$/.test(line); continue; } // `:::danger` 开、裸 `:::` 关
    if (inCode || inFence) continue;
    if (!line) continue;
    if (/^#{1,6}\s/.test(line)) continue;
    if (/^([-*_])\s*(\1\s*){2,}$/.test(line)) continue; // 分割线
    if (/^\|/.test(line)) continue; // 表格

    const text = line
      .replace(/^[>\s]+/, '') // 引用标记
      .replace(/^(?:[-+*]|\d+[.)])\s+/, '') // 列表标记
      .replace(/!\[(?:[^[\]]|\[[^\]]*\])*\]\([^)]*\)/g, '') // 图片整体丢弃
      .replace(/\[((?:[^[\]]|\[[^\]]*\])*)\]\([^)]*\)/g, '$1') // 链接只留文字
      .replace(/<\/?[A-Za-z][^>]*>/g, '') // HTML 标签（<font>/<u>/<br> 等）
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;

    parts.push(text);
    if (parts.join(' ').length >= max) break;
  }
  const s = parts.join(' ');
  // 截断落在词/句中间不好看，但中文没有词边界，按标点回退一格最省事
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('，'), cut.lastIndexOf('、'));
  return (stop > max * 0.6 ? cut.slice(0, stop + 1) : cut) + '…';
}

/** 正文里出现的图片 URL，按文档顺序。取分享卡片的封面用，只需要前几张。 */
export function imageUrls(markdown: string, limit = 5): string[] {
  const out: string[] = [];
  for (const m of markdown.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)/g)) {
    out.push(m[1]);
    if (out.length >= limit) break;
  }
  return out;
}

export interface Heading {
  depth: number;
  text: string;
  id: string;
}

/** 提取 h1-h3 标题并生成锚点 id（与渲染端规则一致） */
export function extractHeadings(markdown: string): Heading[] {
  const seen = new Map<string, number>();
  const out: Heading[] = [];
  let inCode = false;
  for (const line of markdown.split('\n')) {
    if (/^```/.test(line)) inCode = !inCode;
    if (inCode) continue;
    const m = /^(#{1,3})\s+(.+)/.exec(line);
    if (!m) continue;
    // 与渲染端 ArticleRenderer 的 textOf 结果对齐：
    // 图片整体删除（<img> 无子文本）、链接保留链接文字，否则两端锚点 id 不一致。
    // alt/链接文字允许一层嵌套方括号（CommonMark 平衡括号规则）
    const text = m[2]
      .replace(/!\[(?:[^[\]]|\[[^\]]*\])*\]\([^)]*\)/g, '')
      .replace(/\[((?:[^[\]]|\[[^\]]*\])*)\]\([^)]*\)/g, '$1')
      // 标签名必须以 ASCII 字母打头——HTML 分词器就是这么定的，`<` 后面跟别的
      // 字符根本不开标签。hubei 的「# <壹> 基本要素」里 <壹> 是普通文本，页面上
      // 照原样显示；这里若按 /<[^>]+>/ 一并剥掉，算出的 id 是「基本要素」，而
      // 渲染端拿到的是「<壹> 基本要素」→「壹-基本要素」，目录点了跳不动。
      .replace(/<\/?[A-Za-z][^>]*>/g, '')
      .replace(/[*`]/g, '')
      .trim();
    const id = slugifyHeading(text, seen);
    out.push({ depth: m[1].length, text, id });
  }
  return out;
}

export function slugifyHeading(text: string, seen?: Map<string, number>): string {
  let id = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  if (!id) id = 'section';
  if (seen) {
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    if (n > 0) id = `${id}-${n}`;
  }
  return id;
}
