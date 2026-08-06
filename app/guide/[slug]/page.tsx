import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { listDocSlugs, readDoc, extractHeadings, excerpt, imageUrls } from '@/lib/content';
import { absUrl, SITE_NAME } from '@/lib/site';
import { resolveImageMeta } from '@/lib/image-map.mjs';
import ArticleRenderer from '@/components/ArticleRenderer';
import Lightbox from '@/components/Lightbox';

export function generateStaticParams() {
  return listDocSlugs().map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doc = readDoc(slug);
  if (!doc) return { title: '攻略' };
  const { meta, content } = doc;

  // 7 篇纯图册（各类分布图、气候图）抽不出正文，退回模板文案，
  // 总比让搜索结果和分享卡片显示全站同一句站点简介强
  const description =
    excerpt(content) ||
    `${meta.title}｜图寻街景识别攻略${meta.path?.length ? `（${meta.path.join(' · ')}）` : ''}，来自图寻社区《图寻文档》。`;

  // 封面从正文靠前的图里挑。跳过源站已失效的（resolveImageMeta 标了 dead）；
  // 用 master 档而不是缩略图——社交平台只抓一次，清晰度优先。
  // 优先挑接近卡片比例的那张：japan 的首图是 1600×300 的横幅，各家卡片按 1.91:1
  // 裁，这种细长条出来只剩中间一道。挑不到就退回第一张能用的。
  const usable = imageUrls(content, 8)
    .map((u) => resolveImageMeta(u))
    .filter((m) => !m.dead && m.width && m.height);
  const ratio = (m: { width?: number; height?: number }) => m.width! / m.height!;
  const cover =
    usable.find((m) => m.width! >= 600 && ratio(m) >= 1.1 && ratio(m) <= 2.6) ?? usable[0];

  const url = absUrl(`/guide/${slug}/`);
  return {
    title: meta.title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName: SITE_NAME,
      locale: 'zh_CN',
      url,
      title: `${meta.title} · ${SITE_NAME}`,
      description,
      modifiedTime: meta.updatedAt ?? undefined,
      ...(cover && {
        images: [{ url: cover.src, width: cover.width, height: cover.height, alt: meta.title }],
      }),
    },
    twitter: { card: cover ? 'summary_large_image' : 'summary' },
  };
}

const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }) : null;

export default async function GuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = readDoc(slug);
  if (!doc) notFound();

  const { meta, content } = doc;
  const headings = extractHeadings(content).filter(
    (h) => h.depth <= 2 && h.text.trim() !== '', // 纯图片标题不进目录
  );
  const date = fmtDate(meta.updatedAt);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      {/* 顶部导航（暗色，与地图页一致） */}
      <header className="sticky top-0 z-40 border-b border-landline bg-space/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <span aria-hidden>←</span> 返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <Link
            href="/guides/"
            className="text-sm text-body transition-colors hover:text-accent"
          >
            全部攻略
          </Link>
        </div>
        {/* 一道极细的辉光分隔，衔接暗色导航与亮色正文 */}
        <div className="h-px bg-gradient-to-r from-accent/70 via-mint/40 to-transparent" />
      </header>

      <div className="mx-auto flex max-w-5xl gap-10 px-5 py-10">
        {/* data-pagefind-body：Pagefind 只索引带此标记的页面，首页地图与 /guides 列表
            这类导航页因此自动排除；同时顶部导航与右侧目录也不会进索引 */}
        <article data-pagefind-body className="min-w-0 flex-1">
          <header className="mb-8 border-b border-ink/10 pb-6">
            {meta.path && meta.path.length > 0 && (
              <p className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#1f6bab]">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1f6bab]" />
                {meta.path.join(' · ')}
              </p>
            )}
            <h1 data-pagefind-meta="title" className="text-3xl font-bold leading-tight sm:text-4xl">
              {meta.title}
            </h1>
            {/* 字数/日期/「语雀原文」与版权声明每篇一模一样，进索引只会让任意
                查询都命中全站 266 篇，故排除 */}
            <p
              data-pagefind-ignore
              className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink/55"
            >
              {meta.wordCount > 0 && (
                <span className="font-mono">{meta.wordCount.toLocaleString()} 字</span>
              )}
              {date && (
                <>
                  <span className="text-ink/25">·</span>
                  <span>更新于 {date}</span>
                </>
              )}
              {meta.source && (
                <>
                  <span className="text-ink/25">·</span>
                  <a
                    href={meta.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1f6bab] hover:underline"
                  >
                    语雀原文 ↗
                  </a>
                </>
              )}
            </p>
            <p data-pagefind-ignore className="mt-2 text-xs text-ink/40">
              本文来自图寻社区《图寻文档》，版权归原作者所有
            </p>
          </header>
          <ArticleRenderer markdown={content} />
        </article>
        {/* 正文图点开看 1600px 原图。挂在 article 外面、用事件委托抓点击，
            ArticleRenderer 因此不必变成 client 组件（那会把 5.9MB 映射表带进 bundle） */}
        <Lightbox />

        {headings.length > 1 && (
          <nav className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] w-56 shrink-0 self-start overflow-y-auto lg:block">
            <p className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-ink/40">
              <span className="inline-block h-3 w-0.5 bg-[#1f6bab]" /> 目录
            </p>
            <ul className="space-y-1.5 border-l border-ink/10">
              {headings.map((h) => (
                <li key={h.id}>
                  <a
                    href={`#${h.id}`}
                    className="block truncate border-l-2 border-transparent pl-3 text-sm text-ink/60 transition-all hover:border-[#1f6bab] hover:pl-4 hover:text-ink"
                    style={{ marginLeft: (h.depth - 1) * 10 }}
                  >
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
