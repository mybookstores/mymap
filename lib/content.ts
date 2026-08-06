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
