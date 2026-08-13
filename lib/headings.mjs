/**
 * 标题 → 锚点 id 的唯一实现。
 *
 * 之所以是 `.mjs` 而不是 `.ts`：这条规则有三方使用者——渲染端
 * （components/ArticleRenderer.tsx 给每个 h1-h3 挂 id）、服务端目录
 * （lib/content.ts 的 extractHeadings）、以及 scripts/ 下的 node 脚本
 * （特征标注要把证据句指到 `/guide/<slug>/#<anchor>`）。node 脚本读不了 .ts，
 * 照抄一份规则的话两边会无声漂移，漂移的表现是**深链全部跳不动**——
 * 页面照开、位置不对，探针也看不出来。所以放在这里，三方都 import 同一份。
 * （同 lib/image-map.mjs 的做法，tsconfig 开着 allowJs。）
 */

/** @typedef {{ depth: number, text: string, id: string }} Heading */

/**
 * 提取 h1-h3 标题并生成锚点 id（与渲染端规则一致）
 * @param {string} markdown
 * @returns {Heading[]}
 */
export function extractHeadings(markdown) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Heading[]} */
  const out = [];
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

/**
 * @param {string} text
 * @param {Map<string, number>} [seen] 传了就按同名出现次数加 `-1` `-2` 后缀
 * @returns {string}
 */
export function slugifyHeading(text, seen) {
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
