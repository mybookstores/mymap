import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { listDocSlugs, readDoc, extractHeadings } from '@/lib/content';
import ArticleRenderer from '@/components/ArticleRenderer';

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
  return { title: doc?.meta.title ?? '攻略' };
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
        <article className="min-w-0 flex-1">
          <header className="mb-8 border-b border-ink/10 pb-6">
            {meta.path && meta.path.length > 0 && (
              <p className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#1f6bab]">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1f6bab]" />
                {meta.path.join(' · ')}
              </p>
            )}
            <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{meta.title}</h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink/55">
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
            <p className="mt-2 text-xs text-ink/40">
              本文来自图寻社区《图寻文档》，版权归原作者所有
            </p>
          </header>
          <ArticleRenderer markdown={content} />
        </article>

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
