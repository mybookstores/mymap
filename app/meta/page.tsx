import type { Metadata } from 'next';
import Link from 'next/link';
import fs from 'node:fs';
import path from 'node:path';
import { regionGuide } from '@/lib/regions';
import { absUrl } from '@/lib/site';
import MetaBrowser, { type MetaDim, type MetaRegion } from '@/components/MetaBrowser';
import { ArrowLeft } from '@/components/icons';

const DESC =
  '特征反查：看到一根木杆、一块蓝底路牌，反查还有哪些国家也是这样。证据句与出处锚点全部指回《图寻文档》攻略原文。';

export const metadata: Metadata = {
  title: '特征反查',
  description: DESC,
  alternates: { canonical: absUrl('/meta/') },
  openGraph: {
    type: 'website',
    url: absUrl('/meta/'),
    title: '特征反查 · 图寻测绘台',
    description: DESC,
  },
};

interface FeaturesFile {
  counts: { dims: number; claims: number; regions: number; links: number };
  families: Record<string, string>;
  dimNames: Record<string, string>;
  regions: Record<string, { name: string }>;
  dims: { id: string; name: string; family: string; regions: string[]; claims: unknown[] }[];
  links: { dim: string | null }[];
}

export default function MetaPage() {
  // 与 /quiz 同一笔账：导航（哪些维度、各多少地区）在构建期进 HTML，不带 JS 也
  // 看得见这站标了些什么；244KB 的证据本体由客户端 fetch。文件读不到就该让构建
  // 失败——静态导出不该带着空页面上线。
  const data: FeaturesFile = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'public/data/features.json'), 'utf8'),
  );

  const linksByDim = new Map<string, number>();
  for (const l of data.links) {
    if (l.dim) linksByDim.set(l.dim, (linksByDim.get(l.dim) ?? 0) + 1);
  }

  const dims: MetaDim[] = data.dims.map((d) => ({
    id: d.id,
    name: d.name,
    family: d.family,
    claims: d.claims.length,
    regions: d.regions.length,
    links: linksByDim.get(d.id) ?? 0,
  }));

  // 地区选择器的名单。slug 在构建期查一次（regionGuide 读的是 mapping + 文档清单，
  // 客户端拿不到），174 个地区里只有 66 个有攻略，其余靠地图接住
  const regions: MetaRegion[] = Object.entries(data.regions)
    .map(([code, r]) => {
      const guide = regionGuide(code);
      return { code, name: r.name, ...(guide ? { slug: guide.slug } : {}) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh'));

  return (
    <div className="relative min-h-dvh bg-space text-body">
      <div className="space-backdrop pointer-events-none fixed inset-0 z-0" />

      <header className="sticky top-0 z-40 border-b border-hairline bg-space/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <ArrowLeft size={16} />
            返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <span className="text-xs tabular-nums text-muted">{data.counts.claims} 条断言</span>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 py-10">
        <h1 className="text-4xl font-bold tracking-tight text-bright">特征反查</h1>
        {/* 数字全部从 features.json 读，不写死：标注是增量往前推的，写死的文案第二天就假了 */}
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">
          看到一根木杆、一块蓝底路牌，问题往往不是「这是哪国」，而是「还有哪些国家也这样」。
          这里把 {data.counts.dims} 个维度、{data.counts.claims} 条断言、
          {data.counts.regions} 个地区按两个方向摊开：选一个特征看谁也有，或者选一个地区看它有哪些特征。
          每条都带原文证据句和出处锚点，
          另有 {data.counts.links} 条作者在正文里写下的跨国参照（「在斯洛文尼亚也能找到」）。
        </p>

        <div className="mt-10">
          <MetaBrowser
            families={data.families}
            dims={dims}
            regions={regions}
            allDims={Object.keys(data.dimNames).length}
          />
        </div>
      </main>
    </div>
  );
}
