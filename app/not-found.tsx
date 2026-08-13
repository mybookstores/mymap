import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, MapPinOff } from '@/components/icons';

export const metadata: Metadata = {
  title: '找不到这一页',
  // 404 不该被收录，也不该把 PageRank 传出去
  robots: { index: false, follow: false },
};

/**
 * 静态导出下这一页会生成 out/404.html，Vercel 自动用它兜住所有未匹配路径。
 * 之前走的是 Next 默认那页：白底、一行「404 This page could not be found」，
 * 和站内其余页面（深空底 + 中文）像两个网站，而且没有任何回去的路。
 *
 * 攻略的 slug 都是从语雀同步来的英文串（south_africa_in_depth_landscape_guide
 * 这种），手打错、或者语雀那边改了标题重新生成 slug，都会落到这里，
 * 所以两个出口都给足：回地图按区域找，或去目录页用全文搜索。
 */
export default function NotFound() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-space px-6 text-center text-body">
      <div aria-hidden className="space-backdrop pointer-events-none fixed inset-0 z-0" />

      <div className="relative z-10">
        <MapPinOff size={40} className="mx-auto text-faint" />
        <p className="mt-6 text-sm tabular-nums tracking-widest text-faint">404</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-bright sm:text-3xl">
          这个坐标上没有东西
        </h1>
        <p className="mx-auto mt-4 max-w-sm text-sm leading-relaxed text-muted">
          页面可能已经改名或从未存在。回地图上按区域找，或者去目录里搜一下。
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-5 text-sm text-bright shadow-[var(--shadow-lift)] transition-colors hover:bg-surface-hi"
          >
            <ArrowLeft size={15} />
            返回地图
          </Link>
          <Link
            href="/guides/"
            className="flex min-h-11 items-center rounded-full px-5 text-sm text-muted transition-colors hover:bg-surface hover:text-bright"
          >
            全部攻略
          </Link>
        </div>
      </div>
    </main>
  );
}
