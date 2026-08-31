import type { Metadata } from 'next';
import Link from 'next/link';
import { absUrl } from '@/lib/site';
import Search from '@/components/Search';
import { ArrowLeft } from '@/components/icons';
import { groupTopicDocs } from '@/lib/topics';

const DESC =
  '《图寻文档》里不归任何国家的专题——综合技巧、电线杆 meta、易混国家、植被气候、语言文字——按知识点反查。';

export const metadata: Metadata = {
  title: '全部专题',
  description: DESC,
  alternates: { canonical: absUrl('/topics/') },
  openGraph: {
    type: 'website',
    url: absUrl('/topics/'),
    title: '全部专题 · 图寻测绘台',
    description: DESC,
  },
};

export default function TopicsPage() {
  const groups = groupTopicDocs();
  // 防御：万一 BUCKET_MAP 把所有 group 都关了，回退到 0 篇，不硬撑空标题
  if (groups.length === 0) {
    return (
      <div className="relative min-h-dvh bg-space text-body">
        <div className="space-backdrop pointer-events-none fixed inset-0 z-0" />
        <main className="relative z-10 mx-auto max-w-5xl px-5 py-24 text-center">
          <h1 className="text-3xl font-bold text-bright">全部专题</h1>
          <p className="mt-3 text-sm text-muted">暂无收录专题。</p>
          <Link href="/" className="mt-6 inline-flex items-center gap-2 text-sm text-accent hover:underline">
            <ArrowLeft size={14} />
            回到地图
          </Link>
        </main>
      </div>
    );
  }

  const total = groups.reduce((n, g) => n + g.docs.length, 0);

  return (
    <div className="relative min-h-dvh bg-space text-body">
      {/* 深空氛围背景，与地图页统一（纯 CSS，无 canvas 开销） */}
      <div className="space-backdrop pointer-events-none fixed inset-0 z-0" />

      <header className="sticky top-0 z-40 border-b border-hairline bg-space/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <ArrowLeft size={16} />
            返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <span className="text-xs tabular-nums text-muted">{total} 篇</span>
        </div>
        {/* 搜索框留在 sticky header 里：列表比 /guides 短，但滚到哪儿都得能搜。
            结果面板以绝对定位浮出（见 globals.css），不撑高吸顶栏。 */}
        <div className="relative mx-auto max-w-5xl px-5 pb-3">
          <Search />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-5 py-12">
        {/* /topics 副标识与 /guides 区分：同款英文小标签 + 中文 h1。
            副标题写清「不归任何国家、需要时按知识点反查」——这是与 /guides 的关键差异。 */}
        <h1 className="text-4xl font-bold tracking-tight text-bright">全部专题</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
          共收录 <span className="tabular-nums text-bright">{total}</span> 篇专题，按{' '}
          <span className="tabular-nums text-bright">{groups.length}</span> 个主题分组 ·
          这些文档不归任何国家，需要时按知识点反查更顺。
        </p>

        <div className="mt-12 space-y-14">
          {groups.map(({ bucket, docs }) => (
            <section key={bucket}>
              {/* 沿用 /guides 的分组样式：底线 + 粗体 + 右侧计数小字。
                  因为 bucket 比 guides 的 top 少很多（6 vs 10+），空间更宽松。 */}
              <h2 className="mb-4 flex items-baseline gap-2.5 border-b border-hairline pb-3">
                <span className="text-xl font-semibold tracking-tight text-bright">{bucket}</span>
                <span className="text-xs tabular-nums text-faint">{docs.length} 篇</span>
              </h2>
              {/* 专题比攻略条目少得多（50 条），用单列密度更顺，
                  sm:grid-cols-2 在中等屏上不至于空旷。truncate 仍然需要 grid-cols-1
                  把下限归零，否则窄屏标题最小宽度撑破容器。 */}
              <ul className="-mx-2.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {docs.map((d) => (
                  <li key={d.slug}>
                    {/* prefetch={false} 同 /guides：专题页也是 30+ 链接，
                        默认 prefetch 会拉一堆 RSC payload，对长文攻略不划算。 */}
                    <Link
                      href={`/guide/${d.slug}/`}
                      prefetch={false}
                      className="block truncate rounded-md px-2.5 py-1.5 text-sm text-body transition-colors duration-150 hover:bg-surface hover:text-bright"
                    >
                      {d.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
