import type { Processor } from 'unified';

/**
 * 语雀导出 markdown 的三处方言，会让 CommonMark 把正文当成别的东西。
 * 三者都只影响渲染管线（ArticleRenderer），不改 content/raw/*.md ——
 * 那份要与语雀 sync 保持一致，下次同步会覆盖任何本地改动。
 */

/**
 * 关掉 micromark 的「缩进代码块」构造。
 *
 * 语雀把嵌套有序列表导成 4 个前导空格：
 *
 *     日本的地区可以通过三种方式划分。      ← 普通段落
 *
 *         1. 岛屿：日本由四个主要岛屿组成…  ← 4 空格
 *
 * CommonMark 里「顶层 4+ 空格缩进」= 缩进代码块，于是整段正文（含 **加粗**、
 * <font>、![](图)）被塞进不换行的 <pre>，把版面横向撑爆——实测 japan 页在
 * 1440px 视口溢出 4513px，iPhone 上 5355px。全站 28 篇 705 行中招。
 *
 * 之所以敢整个关掉：扫过 266 篇原文，围栏标记只有 sulawesi 那篇的两行 `~~~~`
 * （删除线 `~~` 连写的产物，围出来的是个空块），没有一行真代码；其余 <pre>
 * 全部来自这个误判。而且 codeFenced 与 codeIndented 是两个独立构造，关掉后者
 * 动不到前者。同时确认缩进块里标题行 0 处，因此 lib/content.ts 的
 * extractHeadings（按 /^#{1,3}/ 逐行扫，要求零缩进）与渲染端仍然一一对应，
 * TOC 锚点不会脱节。
 *
 * remark-parse 的 parser 是在「解析时」才读 micromarkExtensions 的闭包，
 * 所以作为 remarkPlugins 里的一员追加即可生效（remark-gfm 同款做法）。
 */
export function remarkNoIndentedCode(this: Processor) {
  // micromarkExtensions 是 remark-parse 对 unified 的 Data 接口做模块增强补上的，
  // 而 remark-parse 只是 react-markdown 的间接依赖、类型没进本项目编译范围，
  // 故在此显式标注该字段形状。
  const data = this.data() as unknown as { micromarkExtensions?: unknown[] };
  (data.micromarkExtensions ??= []).push({ disable: { null: ['codeIndented'] } });
}

/**
 * 单行闭合的 <details> 折叠块后面补一个空行。
 *
 * CommonMark 的 HTML 块从 <details> 起、到「空行」止。语雀导出的折叠块是
 * 单行闭合的，但紧跟其后的下一行之间没有空行：
 *
 *     <details class="lake-collapse"><summary>译者注</summary><p>…</p></details>
 *     ![](https://cdn.nlark.com/…/1.png)      ← 被吞进 HTML 块，原样吐成字面文本
 *
 * 于是这一行既不渲染成图（读者看到裸的 ![](url) 源码），也因为从没变成 <img>
 * 而躲过了 ArticleRenderer 的 image-map 替换，至今直连语雀图床。全站 24 个
 * 折叠块吞掉 20 行 markdown，其中 3 行是标题——它们被 extractHeadings 数进了
 * 目录、页面上却没有对应锚点，点了跳不动，补空行后这批锚点一并修好。
 *
 * 只处理「整个 <details>…</details> 在同一行」这一种形态：扫过全站 24 个折叠块
 * 全是这个样子，且 <details> 是全站唯一出现过、名字在 CommonMark 块级标签表里
 * 的标签（HTML 块「条件 6」）。若日后语雀改成多行折叠块（</details> 单独成行），
 * 内容会在 </details> 之前就被吞掉，这条规则救不了，需要另作处理。
 *
 * ---
 *
 * 第二条替换：把「整行只有一个标签」的行与紧随的非空行接起来。
 *
 * HTML 块还有个「条件 7」：任意标签单独占一行（后面只剩空白）也开块，同样到空行
 * 才止——不看标签名，所以 <font> 也算。语雀导出里就有这种行：
 *
 *     <font style="color:#000000;">              ← 整行只有这一个标签，开块
 *     </font>![](https://cdn.nlark.com/…/1.png)   ← 被吞，图吐成字面文本
 *
 * 症状与 <details> 那条一样（既不成图、也躲过 image-map 替换直连语雀），但成因
 * 不同，得单独处理。全站符合「孤立标签行 + 下一行非空」的只有 3 行：peru 这行图、
 * turkey 一行 8 个 **加粗** 被吐成字面量、xizang 一行纯文本（接不接都一样）。
 * 另有 13 行孤立 </font> 后面就是空行，块立即结束、本就无害，规则不会碰到它们。
 *
 * 接行而不是补空行：补空行会让 <font> 开标签自己成一个块、与后文的 </font> 拆散；
 * 接行则回到语雀本来的意思——这个 <font> 就是要包住后面那段。接完该行不再是
 * 「标签独占一行」，条件 7 不成立，正文按 markdown 解析。
 * 单行闭合的 <details> 有两个标签、匹配不到这条，两条规则互不干扰。
 */
export function normalizeYuqueMarkdown(md: string): string {
  return md
    .replace(/^([ \t]{0,3}<details[^\n]*<\/details>[ \t]*)\n(?![ \t]*$)/gm, '$1\n\n')
    .replace(/^([ \t]{0,3}<\/?[a-zA-Z][^\n>]*>)[ \t]*\n(?=[ \t]*\S)/gm, '$1');
}
