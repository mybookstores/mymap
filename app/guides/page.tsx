import type { Metadata } from 'next';
import Link from 'next/link';
import fs from 'node:fs';
import path from 'node:path';
import { listDocSlugs } from '@/lib/content';
import { absUrl } from '@/lib/site';
import Search from '@/components/Search';

const DESC = '《图寻文档》全部 266 篇街景识别攻略，按原目录组织，支持中文全文搜索。';

export const metadata: Metadata = {
  title: '全部攻略',
  description: DESC,
  alternates: { canonical: absUrl('/guides/') },
  openGraph: {
    type: 'website',
    url: absUrl('/guides/'),
    title: '全部攻略 · 图寻测绘台',
    description: DESC,
  },
};

interface TocDoc {
  slug: string;
  title: string;
  path: string[];
}

export default function GuidesPage() {
  const tree: TocDoc[] = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'data/toc-tree.json'), 'utf8'),
  );
  const available = new Set(listDocSlugs());
  const docs = tree.filter((d) => available.has(d.slug));

  // 按一级目录分组，组内按二级目录再分小节
  const groups = new Map<string, Map<string, TocDoc[]>>();
  for (const d of docs) {
    const top = d.path[0] ?? '开篇';
    const sub = d.path.slice(1).join(' / ') || '·';
    if (!groups.has(top)) groups.set(top, new Map());
    const g = groups.get(top)!;
    if (!g.has(sub)) g.set(sub, []);
    g.get(sub)!.push(d);
  }

  return (
    <div className="relative min-h-dvh bg-space text-body">
      {/* 深空氛围背景，与地图页统一（纯 CSS，无 canvas 开销） */}
      <div className="space-backdrop pointer-events-none fixed inset-0 z-0" />

      <header className="sticky top-0 z-40 border-b border-landline bg-space/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <span aria-hidden>←</span> 返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <span className="font-mono text-xs text-body/70">{docs.length} 篇</span>
        </div>
        {/* 搜索框留在 sticky header 里：列表有 266 条，滚到哪儿都得能搜。
            结果面板以绝对定位浮出（见 globals.css），不撑高吸顶栏。 */}
        <div className="relative mx-auto max-w-5xl px-5 pb-3">
          <Search />
        </div>
        <div className="h-px bg-gradient-to-r from-accent/60 via-mint/30 to-transparent" />
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-5 py-12">
        <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-accent/70">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)]" />
          guide library · 攻略库
        </p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-bright">全部攻略</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-body/60">
          共收录 <span className="font-mono text-bright">{docs.length}</span> 篇，按《图寻文档》原目录组织 ·
          也可以回到地图上按区域浏览。
        </p>

        <div className="mt-12 space-y-14">
          {[...groups.entries()].map(([top, subs]) => {
            const count = [...subs.values()].reduce((n, arr) => n + arr.length, 0);
            return (
              <section key={top}>
                <h2 className="mb-5 flex items-baseline gap-3 border-b border-landline pb-2.5">
                  <span className="inline-block h-4 w-1 rounded-full bg-accent" />
                  <span className="text-xl font-semibold text-bright">{top}</span>
                  <span className="font-mono text-xs text-body/60">{count} 篇</span>
                </h2>
                <div className="space-y-7">
                  {[...subs.entries()].map(([sub, items]) => (
                    <div key={sub}>
                      {sub !== '·' && (
                        <h3 className="mb-2.5 text-xs font-medium uppercase tracking-[0.18em] text-accent/70">
                          {sub}
                        </h3>
                      )}
                      {/* grid-cols-1 不是冗余：不写的话窄屏走隐式轨道，尺寸取
                          min-content，而卡片标题是 truncate（nowrap）的，其
                          min-content 等于整条标题宽——轨道被撑到 424px 塞进
                          350px 容器，整页横向溢出。grid-cols-1 是
                          repeat(1,minmax(0,1fr))，下限归零，truncate 才生效。
                          宽屏的 sm:grid-cols-2 同理，所以一直没暴露。 */}
                      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {items.map((d) => (
                          <li key={d.slug}>
                            {/* prefetch={false} 不能省：本页有 266 个 Link，默认策略会
                                在卡片进视口时各拉一份 RSC payload。而攻略页的 payload
                                是整篇文章的序列化 React 树，guide/*　/index.txt 全站 19MB、
                                单篇最高 1.04MB（cn_taxi_all）。实测滑到底：桌面 155 个
                                请求 8.95MB，手机单列进视口的更多，249 个请求 14.97MB
                                ——用户只是扫一眼目录就下完了小半个站。攻略是长文，
                                预取省下的那点感知延迟远抵不上这份流量。 */}
                            <Link
                              href={`/guide/${d.slug}/`}
                              prefetch={false}
                              className="group flex items-center justify-between gap-3 rounded-xl border border-landline/60 bg-panel/40 px-4 py-3 text-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/50 hover:bg-panel/70 hover:shadow-[0_8px_24px_-14px_var(--color-accent)]"
                            >
                              <span className="min-w-0 truncate text-body/90 transition-colors group-hover:text-bright">
                                {d.title}
                              </span>
                              <span
                                aria-hidden
                                className="shrink-0 text-body/30 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-accent"
                              >
                                →
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
