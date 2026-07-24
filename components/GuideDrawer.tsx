'use client';

import { useEffect, useRef } from 'react';

export interface DocEntry {
  slug: string;
  title: string;
  updatedAt: string | null;
  wordCount: number;
  headings: { depth: number; text: string }[];
  hero: string | null;
}

export interface RegionGuide {
  name: string;
  primary: DocEntry | null;
  extra: DocEntry[];
}

interface Props {
  open: boolean;
  regionName: string;
  regionCode: string; // ISO 或 adcode
  guide: RegionGuide | null;
  isChinaWorld: boolean; // 世界模式下选中了中国
  onDrillChina: () => void;
  onClose: () => void;
}

const fmtDate = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

const fmtWords = (n: number) =>
  n >= 10000 ? `${(n / 10000).toFixed(1)} 万字` : `${n.toLocaleString()} 字`;

// 语雀图床有防盗链：no-referrer 放行；加载失败则整段隐藏，不留裂图
function HeroBand({ src }: { src: string }) {
  return (
    <div className="relative -mx-4 -mt-4 mb-3.5 h-32 overflow-hidden rounded-t-xl bg-gradient-to-br from-accent/12 via-panel to-space">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={(e) => {
          const w = e.currentTarget.parentElement as HTMLElement | null;
          if (w) w.style.display = 'none';
        }}
        className="h-full w-full scale-105 object-cover transition-transform duration-700 group-hover:scale-110"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/30 to-transparent" />
    </div>
  );
}

function DocCard({ doc, primary }: { doc: DocEntry; primary?: boolean }) {
  return (
    <div
      className={`group relative block overflow-hidden rounded-xl border p-4 transition-all duration-200 hover:-translate-y-0.5 ${
        primary
          ? 'border-accent/40 bg-accent/[0.06] hover:border-accent/70 hover:shadow-[0_10px_30px_-12px_var(--color-accent)]'
          : 'border-landline bg-panel/60 hover:border-accent/40 hover:bg-panel/80'
      }`}
    >
      {primary && doc.hero && <HeroBand src={doc.hero} />}
      <div className="flex items-start justify-between gap-3">
        {/* 拉伸链接：仅标题成为链接（可访问名 = 标题），after 伪元素把整卡变成点击热区 */}
        <h3 className="text-base font-semibold leading-snug text-bright">
          <a
            href={`/guide/${doc.slug}/`}
            className="rounded outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
          >
            {doc.title}
          </a>
        </h3>
        {primary && (
          <span className="relative z-10 shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent ring-1 ring-inset ring-accent/25">
            主攻略
          </span>
        )}
      </div>
      <p className="mt-1.5 font-mono text-xs text-body/60">
        {fmtWords(doc.wordCount)} · 更新于 {fmtDate(doc.updatedAt)}
      </p>
      {primary && doc.headings.length > 0 && (
        <ul className="mt-3 space-y-1 border-l border-accent/20 pl-3">
          {doc.headings.slice(0, 8).map((h, i) => (
            <li
              key={i}
              className="truncate text-sm text-body/75"
              style={{ paddingLeft: (h.depth - 1) * 10 }}
            >
              {h.text}
            </li>
          ))}
          {doc.headings.length > 8 && (
            <li className="text-xs text-body/55">…共 {doc.headings.length}+ 节</li>
          )}
        </ul>
      )}
      <span
        aria-hidden
        className={`mt-3.5 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
          primary
            ? 'bg-accent text-space group-hover:bg-accent/85'
            : 'border border-landline text-body group-hover:border-accent/50 group-hover:text-accent'
        }`}
      >
        阅读{primary ? '完整攻略' : ''}{' '}
        <span className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
      </span>
    </div>
  );
}

export default function GuideDrawer({
  open,
  regionName,
  regionCode,
  guide,
  isChinaWorld,
  onDrillChina,
  onClose,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panelRef.current?.scrollTo({ top: 0 });
  }, [open, regionCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <aside
      className={`absolute inset-y-0 right-0 z-30 flex w-full max-w-md transform flex-col border-l border-accent/15 bg-panel shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-transform duration-300 ease-out ${
        open ? 'translate-x-0' : 'translate-x-full'
      }`}
      aria-hidden={!open}
      // 关闭态移出视口但仍在 DOM：inert 阻止 Tab 聚焦到不可见元素
      inert={!open}
    >
      {/* 左缘辉光，与地图选中呼吸呼应 */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-accent/60 to-transparent"
      />
      <header className="flex items-start justify-between gap-4 border-b border-white/5 px-6 py-5">
        <div>
          <p className="flex items-center gap-1.5 font-mono text-xs tracking-widest text-accent/80">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_6px_var(--color-accent)]" />
            {regionCode}
          </p>
          <h2 className="mt-1.5 text-2xl font-bold text-bright">{regionName}</h2>
        </div>
        <button
          onClick={onClose}
          aria-label="关闭"
          className="rounded-lg border border-landline p-2 text-body/70 transition-colors hover:border-accent/50 hover:text-accent"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M1 1l12 12M13 1L1 13" />
          </svg>
        </button>
      </header>

      <div ref={panelRef} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {isChinaWorld && (
          <button
            onClick={onDrillChina}
            className="w-full rounded-xl border border-mint/40 bg-mint/10 px-4 py-3 text-left text-sm font-medium text-mint transition-colors hover:bg-mint/15"
          >
            🧭 进入中国分省模式 — 逐省查看识别攻略
          </button>
        )}

        {guide?.primary && <DocCard doc={guide.primary} primary />}

        {guide && guide.extra.length > 0 && (
          <div>
            <p className="mb-2 mt-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-body/50">
              <span className="inline-block h-3 w-0.5 bg-accent/60" />
              延伸阅读 · {guide.extra.length} 篇
            </p>
            <div className="space-y-3">
              {guide.extra.map((d) => (
                <DocCard key={d.slug} doc={d} />
              ))}
            </div>
          </div>
        )}

        {(!guide || (!guide.primary && guide.extra.length === 0)) && (
          <div className="rounded-xl border border-dashed border-landline bg-panel/40 p-8 text-center">
            <p className="text-4xl opacity-80">🛰️</p>
            <p className="mt-4 text-sm text-body/70">这个区域暂时还没有收录攻略</p>
            <p className="mt-1.5 text-xs text-body/45">
              《图寻文档》持续更新中，欢迎去社区投稿
            </p>
          </div>
        )}
      </div>

      <footer className="border-t border-landline px-6 py-3">
        <p className="text-xs text-body/40">
          内容来自图寻社区《图寻文档》· 版权归原作者所有
        </p>
      </footer>
    </aside>
  );
}
