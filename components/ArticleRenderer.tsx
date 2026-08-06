import ReactMarkdown from 'react-markdown';
import type { ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeRaw from 'rehype-raw';
import { slugifyHeading } from '@/lib/content';
import { resolveImage } from '@/lib/image-map.mjs';
import { normalizeYuqueMarkdown, remarkNoIndentedCode } from '@/lib/markdown-quirks';
import type { ComponentProps, ReactNode } from 'react';

/** 从 heading 的 React children 中还原纯文本（与 extractHeadings 的取文规则对应） */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children);
  }
  return '';
}

export default function ArticleRenderer({ markdown }: { markdown: string }) {
  // 渲染按文档顺序进行，与 extractHeadings 共用同一去重表即可对齐锚点
  const seen = new Map<string, number>();
  const heading = (Tag: 'h1' | 'h2' | 'h3') =>
    function Heading({ children }: { children?: ReactNode }) {
      const id = slugifyHeading(textOf(children).trim(), seen);
      return <Tag id={id}>{children}</Tag>;
    };

  return (
    <div className="article-body">
      <ReactMarkdown
        // remarkCjkFriendly 放在 remarkGfm 之后：CommonMark 规定 ** 要闭合，
        // 其右侧定界符须「前面不是空白，且（前面不是标点，或后面是空白/标点）」。
        // 中文里 **加粗，**后面 这种写法极常见，前是「，」后是汉字 → 不满足，
        // ** 永远闭不上、原样吐成字面量。它按 CJK 友好强调提案放宽这条规则。
        // 实测全站正文里的 * 字符 4119 → 1611，<strong> +628，正文一个字没变。
        remarkPlugins={[remarkGfm, remarkCjkFriendly, remarkNoIndentedCode]}
        rehypePlugins={[rehypeRaw]}
        components={{
          h1: heading('h1'),
          h2: heading('h2'),
          h3: heading('h3'),
          // react-markdown 会额外塞一个 node（hast 元素）进来，不能跟着 {...props}
          // 铺到 DOM 上：既渲染出无效属性 node="[object Object]"，又把整棵 hast
          // （含替换前的语雀原链）序列化进 RSC payload，白白拖大每个页面
          img: ({ node, ...props }: ComponentProps<'img'> & ExtraProps) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              {...props}
              // 已迁移到 R2 的换成自有链接，其余原样走语雀（rehype-raw 让正文里
              // 少数原始 <img> 也走这里）。本组件是 Server Component，替换发生在
              // 构建期，映射表不进客户端包——加 'use client' 会把 3-4MB 表带进去。
              // React 19 起 img.src 的类型含 Blob（markdown 里不可能出现），原样放行
              src={typeof props.src === 'string' ? resolveImage(props.src) : props.src}
              alt={props.alt ?? ''}
              loading="lazy"
              // 仍有图回退语雀时需要它绕防盗链；对 R2 无副作用
              referrerPolicy="no-referrer"
            />
          ),
          a: ({ node, ...props }: ComponentProps<'a'> & ExtraProps) => {
            const external = /^https?:\/\//.test(props.href ?? '');
            return (
              <a
                {...props}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer' : undefined}
              />
            );
          },
        }}
      >
        {normalizeYuqueMarkdown(markdown)}
      </ReactMarkdown>
    </div>
  );
}
