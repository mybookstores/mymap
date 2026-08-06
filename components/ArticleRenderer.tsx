import ReactMarkdown from 'react-markdown';
import type { ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeRaw from 'rehype-raw';
import { slugifyHeading } from '@/lib/content';
import { IMG_SIZES, resolveImageMeta } from '@/lib/image-map.mjs';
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
          img: ({ node, ...props }: ComponentProps<'img'> & ExtraProps) => {
            // 已迁移到 R2 的换成自有链接，其余原样走语雀（rehype-raw 让正文里
            // 少数原始 <img> 也走这里）。本组件是 Server Component，替换发生在
            // 构建期，映射表不进客户端包——加 'use client' 会把 5MB 表带进去。
            // React 19 起 img.src 的类型含 Blob（markdown 里不可能出现），原样放行
            const hit = typeof props.src === 'string' ? resolveImageMeta(props.src) : null;
            // 源站已 404 的图（迁移脚本探到并记了 0）整个不渲染：链接指向的东西
            // 已经没了，留个 <img> 只会在正文中间摆一个碎图标。正文照常读得通。
            if (hit?.dead) return null;
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                {...props}
                src={hit ? hit.src : props.src}
                // 写内在宽高，图片才有宽高比可占位：否则每张懒加载的图一到位就把
                // 下方内容顶开（实测 /guide/japan/ CLS 0.19）。globals.css 里
                // `max-width:100%; height:auto` 保证这只提供比例、不锁死显示尺寸。
                // 未迁移的图查不到尺寸，此处不写，行为与迁移前一致。
                {...(hit?.width && { width: hit.width, height: hit.height })}
                // 有小档才写 srcset：正文栏 720 CSS px，1x 桌面/2x 手机取 800 档
                // 就够，别让所有人都下 1600 档（hubei 单页差 17MB）。
                // sizes 必须跟着写，否则浏览器按 100vw 估算、一路取最大档。
                {...(hit?.srcSet && { srcSet: hit.srcSet, sizes: IMG_SIZES })}
                alt={props.alt ?? ''}
                loading="lazy"
                // 仍有图回退语雀时需要它绕防盗链；对 R2 无副作用
                referrerPolicy="no-referrer"
              />
            );
          },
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
