import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { slugifyHeading } from '@/lib/content';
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
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw]}
        components={{
          h1: heading('h1'),
          h2: heading('h2'),
          h3: heading('h3'),
          img: (props: ComponentProps<'img'>) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              {...props}
              alt={props.alt ?? ''}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ),
          a: (props: ComponentProps<'a'>) => {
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
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
