import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { listDocSlugs, readDoc, extractHeadings, excerpt, imageUrls } from '@/lib/content';
import { docNav, regionGuide } from '@/lib/regions';
import { relatedRegions, sharedRegions } from '@/lib/features';
import { KIND_LABEL } from '@/lib/features-core';
import { absUrl, SITE_NAME } from '@/lib/site';
import { resolveImageMeta } from '@/lib/image-map.mjs';
import ArticleRenderer from '@/components/ArticleRenderer';
import Lightbox from '@/components/Lightbox';
import { ArrowLeft, ArrowRight, Globe } from '@/components/icons';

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

/** 关系用词（需区分 / 相似 / 也有）在 lib/features-core.ts，与 /meta 共用一份，
 *  免得同一对国家在两个页面上被说成不同的关系。这里只定颜色：文章页是纸面浅色，
 *  /meta 在暗色地图那套里，色值本来就不一样。 */
const KIND_STYLE = {
  confusable: 'bg-[#c2410c]/10 text-[#c2410c]',
  similar: 'bg-[#1f6bab]/10 text-[#1f6bab]',
  same: 'bg-ink/5 text-ink/50',
} as const;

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
  const nav = docNav(slug);
  const headings = extractHeadings(content).filter(
    (h) => h.depth <= 2 && h.text.trim() !== '', // 纯图片标题不进目录
  );
  const date = fmtDate(meta.updatedAt);
  // 特征关系。专题文档（电线杆 meta 大汇总这类）没有本国码，也就没有「与谁相似」
  const related = nav.region ? relatedRegions(nav.region.code) : { list: [], more: 0 };
  // 标注取值上撞得最多的地区。上面那份已经列出的排除掉——同一个地区在两节里
  // 各出现一次纯属占位，而这一节只有三个位置
  const shared = nav.region
    ? sharedRegions(nav.region.code, { exclude: related.list.map((r) => r.code) })
    : { list: [], more: 0 };

  return (
    <div className="min-h-dvh bg-paper text-ink">
      {/* 顶部导航（暗色，与地图页一致） */}
      <header className="sticky top-0 z-40 border-b border-hairline bg-space/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <ArrowLeft size={16} />
            返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <Link
            href="/guides/"
            className="text-sm text-body transition-colors hover:text-accent"
          >
            全部攻略
          </Link>
        </div>
      </header>

      <div className="mx-auto flex max-w-5xl gap-10 px-5 py-10">
        {/* data-pagefind-body：Pagefind 只索引带此标记的页面，首页地图与 /guides 列表
            这类导航页因此自动排除；同时顶部导航与右侧目录也不会进索引 */}
        <article data-pagefind-body className="min-w-0 flex-1">
          <header className="mb-8 border-b border-ink/10 pb-6">
            {/* 面包屑就是面包屑。uppercase 对中文无效、0.18em 字距只是把它拉散，
                再配一个小圆点——三样装饰叠在一条导航信息上 */}
            {meta.path && meta.path.length > 0 && (
              <p className="mb-3 text-xs text-[#1f6bab]">{meta.path.join(' · ')}</p>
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
                <span className="tabular-nums">{meta.wordCount.toLocaleString()} 字</span>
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

          {/* 读完之后往哪去。此前这里什么都没有：266 篇之间零内链，同一个国家的
              几篇互相看不见，想接着读只能回目录页从 253 条里翻。
              三条出口按「最近的关系」排——同地区 → 地图上的这个国家 → 目录顺序上
              的邻居。data-pagefind-ignore：这段每篇都有，进索引会让任意查询都命中全站。 */}
          <nav data-pagefind-ignore className="mt-14 border-t border-ink/10 pt-8">
            {nav.siblings.length > 0 && (
              <section className="mb-8">
                <h2 className="mb-3 text-sm font-semibold text-ink">
                  {nav.region?.name} 的其他攻略
                </h2>
                <ul className="-mx-2.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                  {nav.siblings.map((s) => (
                    <li key={s.slug}>
                      {/* prefetch={false} 同 /guides 页的理由：攻略页的 RSC payload
                          是整篇文章的序列化 React 树，单篇最高 1.04MB */}
                      <Link
                        href={`/guide/${s.slug}/`}
                        prefetch={false}
                        className="block truncate rounded-md px-2.5 py-1.5 text-sm text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink"
                      >
                        {s.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 「与谁像、跟谁容易混」——这是读完一篇最常想问的下一句。关系来自
                作者在正文里写下的参照句（「在意大利也有同样的护栏末端」）与他把
                哪几国写在同一节里，构建期由 features.json 算好，不发请求。
                有攻略的地区链到那篇，没攻略的（108 个国家没有）退回地图。 */}
            {related.list.length > 0 && nav.region && (
              <section className="mb-8">
                <h2 className="mb-1 text-sm font-semibold text-ink">
                  与{nav.region.name}相似或容易混的地区
                </h2>
                <p className="mb-3 text-xs text-ink/45">
                  来自攻略正文里作者写下的跨国参照
                  {related.more > 0 && `，另有 ${related.more} 个未列出`}
                </p>
                <ul className="-mx-2.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                  {related.list.map((r) => {
                    const guide = regionGuide(r.code);
                    return (
                      <li key={r.code}>
                        <Link
                          href={guide ? `/guide/${guide.slug}/` : `/?region=${r.code}`}
                          prefetch={false}
                          className="flex items-baseline gap-2 rounded-md px-2.5 py-1.5 transition-colors hover:bg-ink/5"
                        >
                          <span className="shrink-0 text-sm text-ink/75">{r.name}</span>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${KIND_STYLE[r.kind]}`}
                          >
                            {KIND_LABEL[r.kind]}
                          </span>
                          {r.dims.length > 0 && (
                            <span className="truncate text-xs text-ink/45">
                              {r.dims.slice(0, 3).join('、')}
                              {r.dims.length > 3 && ` +${r.dims.length - 3}`}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* 上一节是作者的原话，这一节是算出来的：把已经手工标了取值的那些维度
                （数目随标注推进长，别在这儿写死）两两对上，谁跟本国撞得最多。所以要把撞上的取值名字写出来
                （「木栅栏、黑白条纹」），而不是折算成一个「相似度 87%」——
                那个数字看着比作者的原话还权威，其实是我算的。
                只算有原文证据的断言：行驶方向那批常识补录人人都有，进来就把
                真正的共同点冲淡了（排除在 lib/features-core.ts 的 sharedIndex 里）。 */}
            {shared.list.length > 0 && nav.region && (
              <section className="mb-8" data-guide-shared>
                <h2 className="mb-1 text-sm font-semibold text-ink">
                  与{nav.region.name}共同点最多的地区
                </h2>
                <p className="mb-3 text-xs text-ink/45">
                  按手工标注的特征取值算的，不是作者原话
                  {shared.more > 0 && `，另有 ${shared.more} 个也撞上两个以上`}
                </p>
                <ul className="-mx-2.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                  {shared.list.map((r) => {
                    const guide = regionGuide(r.code);
                    return (
                      <li key={r.code}>
                        <Link
                          href={guide ? `/guide/${guide.slug}/` : `/?region=${r.code}`}
                          prefetch={false}
                          className="flex items-baseline gap-2 rounded-md px-2.5 py-1.5 transition-colors hover:bg-ink/5"
                        >
                          <span className="shrink-0 text-sm text-ink/75">{r.name}</span>
                          <span className="shrink-0 rounded bg-ink/[0.06] px-1.5 py-0.5 text-[11px] text-ink/55">
                            {r.n} 个共同取值
                          </span>
                          <span className="truncate text-xs text-ink/45">
                            {r.values.slice(0, 3).join('、')}
                            {r.values.length > 3 && ` +${r.values.length - 3}`}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {nav.region && (
              // 指名到地区：首页读 ?region= 后直接飞过去并开抽屉，
              // 比顶部那个「返回地图」（回去还得自己找）近一步
              <Link
                href={`/?region=${nav.region.code}`}
                className="inline-flex items-center gap-2 rounded-full border border-[#1f6bab]/30 px-4 py-2 text-sm text-[#1f6bab] transition-colors hover:bg-[#1f6bab]/8"
              >
                <Globe size={15} />
                在地图上看{nav.region.name}
              </Link>
            )}

            {(nav.prev || nav.next) && (
              <div className="mt-8 flex flex-wrap gap-3 border-t border-ink/10 pt-6">
                {nav.prev && (
                  <Link
                    href={`/guide/${nav.prev.slug}/`}
                    prefetch={false}
                    className="group min-w-0 flex-1 basis-56 rounded-lg border border-ink/10 px-4 py-3 transition-colors hover:border-[#1f6bab]/40 hover:bg-ink/[0.02]"
                  >
                    <span className="flex items-center gap-1.5 text-xs text-ink/45">
                      <ArrowLeft size={13} />
                      上一篇
                    </span>
                    <span className="mt-1 block truncate text-sm text-ink/80 group-hover:text-ink">
                      {nav.prev.title}
                    </span>
                  </Link>
                )}
                {nav.next && (
                  <Link
                    href={`/guide/${nav.next.slug}/`}
                    prefetch={false}
                    className="group min-w-0 flex-1 basis-56 rounded-lg border border-ink/10 px-4 py-3 text-right transition-colors hover:border-[#1f6bab]/40 hover:bg-ink/[0.02]"
                  >
                    <span className="flex items-center justify-end gap-1.5 text-xs text-ink/45">
                      下一篇
                      <ArrowRight size={13} />
                    </span>
                    <span className="mt-1 block truncate text-sm text-ink/80 group-hover:text-ink">
                      {nav.next.title}
                    </span>
                  </Link>
                )}
              </div>
            )}
          </nav>
        </article>
        {/* 正文图点开看 1600px 原图。挂在 article 外面、用事件委托抓点击，
            ArticleRenderer 因此不必变成 client 组件（那会把 5.9MB 映射表带进 bundle） */}
        <Lightbox />

        {headings.length > 1 && (
          <nav className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] w-56 shrink-0 self-start overflow-y-auto lg:block">
            <p className="mb-3 text-xs font-medium text-ink-soft">目录</p>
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
