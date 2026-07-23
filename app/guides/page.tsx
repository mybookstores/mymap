import type { Metadata } from 'next';
import Link from 'next/link';
import fs from 'node:fs';
import path from 'node:path';
import { listDocSlugs } from '@/lib/content';

export const metadata: Metadata = { title: '全部攻略' };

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
    <div className="min-h-dvh bg-space text-body">
      <header className="sticky top-0 z-40 border-b border-landline bg-space/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <span aria-hidden>←</span> 返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <span className="font-mono text-xs text-body/50">{docs.length} 篇</span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10">
        <h1 className="text-3xl font-bold text-bright">全部攻略</h1>
        <p className="mt-2 text-sm text-body/60">
          按《图寻文档》原目录组织 · 也可以回到地图上按区域浏览
        </p>

        <div className="mt-10 space-y-12">
          {[...groups.entries()].map(([top, subs]) => (
            <section key={top}>
              <h2 className="mb-4 border-b border-landline pb-2 text-xl font-semibold text-bright">
                {top}
              </h2>
              <div className="space-y-6">
                {[...subs.entries()].map(([sub, items]) => (
                  <div key={sub}>
                    {sub !== '·' && (
                      <h3 className="mb-2 text-xs font-medium uppercase tracking-widest text-accent/70">
                        {sub}
                      </h3>
                    )}
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {items.map((d) => (
                        <li key={d.slug}>
                          <Link
                            href={`/guide/${d.slug}/`}
                            className="block truncate rounded-lg border border-landline/60 bg-panel/40 px-4 py-2.5 text-sm transition-colors hover:border-accent/50 hover:text-accent"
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
          ))}
        </div>
      </main>
    </div>
  );
}
