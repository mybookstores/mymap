import type { Metadata } from 'next';
import Link from 'next/link';
import fs from 'node:fs';
import path from 'node:path';
import { listDocSlugs } from '@/lib/content';
import { absUrl } from '@/lib/site';
import Search from '@/components/Search';
import { ArrowLeft } from '@/components/icons';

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
          <span className="text-xs tabular-nums text-muted">{docs.length} 篇</span>
        </div>
        {/* 搜索框留在 sticky header 里：列表有 266 条，滚到哪儿都得能搜。
            结果面板以绝对定位浮出（见 globals.css），不撑高吸顶栏。 */}
        <div className="relative mx-auto max-w-5xl px-5 pb-3">
          <Search />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-5 py-12">
        {/* 这儿原本顶着一行「● GUIDE LIBRARY · 攻略库」的大写英文小标签，
            下面紧跟着的 h1 就叫「全部攻略」——同一件事说两遍，第二遍还是装饰体 */}
        <h1 className="text-4xl font-bold tracking-tight text-bright">全部攻略</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
          共收录 <span className="tabular-nums text-bright">{docs.length}</span> 篇，按《图寻文档》原目录组织 ·
          也可以回到地图上按区域浏览。
        </p>

        <div className="mt-12 space-y-14">
          {[...groups.entries()].map(([top, subs]) => {
            const count = [...subs.values()].reduce((n, arr) => n + arr.length, 0);
            return (
              <section key={top}>
                {/* 标题旁原本立着一根青色小竖条。装饰性 accent 用一次不显眼，
                    但全站十几个分组各来一根，主强调色就贬值成了「小装饰」 */}
                <h2 className="mb-4 flex items-baseline gap-2.5 border-b border-hairline pb-3">
                  <span className="text-xl font-semibold tracking-tight text-bright">{top}</span>
                  <span className="text-xs tabular-nums text-faint">{count} 篇</span>
                </h2>
                <div className="space-y-6">
                  {[...subs.entries()].map(([sub, items]) => (
                    <div key={sub}>
                      {sub !== '·' && (
                        <h3 className="mb-1.5 text-xs font-medium text-faint">{sub}</h3>
                      )}
                      {/* grid-cols-1 不是冗余：不写的话窄屏走隐式轨道，尺寸取
                          min-content，而卡片标题是 truncate（nowrap）的，其
                          min-content 等于整条标题宽——轨道被撑到 424px 塞进
                          350px 容器，整页横向溢出。grid-cols-1 是
                          repeat(1,minmax(0,1fr))，下限归零，truncate 才生效。
                          宽屏的 sm:grid-cols-2 同理，所以一直没暴露。 */}
                      {/* 去容器。目录是列表，不是卡片集合——253 个描边圆角盒子、
                          每个还配一个 →，密度全是边框堆出来的，眼睛没有落点。
                          现在只剩文字，hover 才浮出一层底色；-mx-2.5 把那层底色
                          向外撑出去，文字左缘仍与分组标题对齐。 */}
                      {/* 三列不是为了塞得下，是因为塞不满：标题中位数只有 5 个
                          全角字（「埃及」「加纳」这种），两列时每行右边空掉一大半，
                          206 条的「世界教程」还要滚三屏。三列下每列约 22 字宽，
                          258 条里只有 3 条会被 truncate 掉尾巴。 */}
                      <ul className="-mx-2.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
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
                              className="block truncate rounded-md px-2.5 py-1.5 text-sm text-body transition-colors duration-150 hover:bg-surface hover:text-bright"
                            >
                              {d.title}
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
