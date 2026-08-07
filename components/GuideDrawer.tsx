'use client';

import { useEffect, useRef, type TouchEvent } from 'react';
import { ArrowRight, Close, Layers, MapPinOff } from '@/components/icons';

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

/**
 * 主攻略缩略图。原先是满宽 128px 的 object-cover 横幅，把竖图和白底信息图硬裁成
 * 一条——俄罗斯那张裁完只剩「.RU + 半个红绿灯」，像贴了块补丁。改成 72 见方
 * object-contain，整张图按比例看全，白底图也有个浅色垫底不至于糊在深色面板上。
 * 图挂了就整块隐藏，不留裂图占位。
 */
function Thumb({ src }: { src: string }) {
  return (
    <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-lg bg-white/[0.06] p-1">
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
        className="h-full w-full object-contain"
      />
    </div>
  );
}

/**
 * 主攻略卡：全抽屉唯一有边框的块。
 * 以前这里底部还挂着一个亮青实心的「阅读完整攻略 →」，是页面上视觉重量最大的
 * 元素，偏偏它是 <span aria-hidden> 假按钮——真正的热区是整卡的拉伸链接。
 * 删掉，右侧留一个箭头做去向指示就够了。
 */
function PrimaryCard({ doc }: { doc: DocEntry }) {
  return (
    <div className="group relative rounded-xl border border-accent/35 bg-accent/[0.06] p-4 transition-colors hover:border-accent/70">
      <div className="flex gap-3">
        {doc.hero && <Thumb src={doc.hero} />}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            {/* 拉伸链接：仅标题成为链接（可访问名 = 标题），after 伪元素把整卡变成热区 */}
            <h3 className="min-w-0 flex-1 text-base font-semibold leading-snug text-bright">
              <a
                href={`/guide/${doc.slug}/`}
                className="rounded outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
              >
                {doc.title}
              </a>
            </h3>
            <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent ring-1 ring-inset ring-accent/25">
              主攻略
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <p className="truncate font-mono text-xs text-muted">
              {fmtWords(doc.wordCount)} · {fmtDate(doc.updatedAt)}
            </p>
            <ArrowRight
              size={16}
              className="shrink-0 text-accent transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </div>
        </div>
      </div>

      {doc.headings.length > 0 && (
        <ul className="mt-3.5 space-y-1 border-l border-accent/20 pl-3">
          {doc.headings.slice(0, 5).map((h, i) => (
            <li
              key={i}
              className="truncate text-sm text-muted"
              style={{ paddingLeft: (h.depth - 1) * 10 }}
            >
              {h.text}
            </li>
          ))}
          {doc.headings.length > 5 && (
            <li className="text-xs text-faint">共 {doc.headings.length} 节</li>
          )}
        </ul>
      )}
    </div>
  );
}

/** 延伸阅读：一行标题 + 一行元信息，只用分隔线分隔。不再每篇都顶一个边框卡片 */
function ExtraRow({ doc }: { doc: DocEntry }) {
  return (
    <li className="group border-b border-white/5 last:border-0">
      <a
        href={`/guide/${doc.slug}/`}
        className="flex items-center gap-3 rounded py-3 outline-none focus-visible:underline"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-body transition-colors group-hover:text-accent">
            {doc.title}
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted">
            {fmtWords(doc.wordCount)} · {fmtDate(doc.updatedAt)}
          </p>
        </div>
        <ArrowRight
          size={16}
          className="shrink-0 text-faint transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-accent"
        />
      </a>
    </li>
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

  const total = (guide?.primary ? 1 : 0) + (guide?.extra.length ?? 0);

  // 小屏下滑关闭。判定沿用灯箱那套位移比较，只是换成纵向；并且要求列表已滚到顶，
  // 否则用户在长目录里往下翻页会被误判成「想关掉」
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    touch.current =
      (panelRef.current?.scrollTop ?? 0) <= 0
        ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
        : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.changedTouches[0].clientX - t.x;
    const dy = e.changedTouches[0].clientY - t.y;
    if (dy > 60 && dy > Math.abs(dx) * 1.5) onClose();
  };

  return (
    <>
      {/* 小屏遮罩：底部升起的抽屉盖住下半屏，点上半屏的地图就该收起来。
          桌面右侧抽屉不挡地图主体，不需要这层 */}
      <div
        aria-hidden
        onClick={onClose}
        // z-10 压在地图之上、左上面板（z-20）之下：sheet 开着也还能收起那块面板
        className={`absolute inset-0 z-10 bg-black/40 transition-opacity duration-300 sm:hidden ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <aside
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        // 小屏：底部升起的 sheet，最高 85dvh，地图上半截始终露着。
        // sm 起：还是右侧那条满高抽屉。
        className={`absolute inset-x-0 bottom-0 z-30 flex max-h-[85dvh] transform flex-col rounded-t-xl border-t border-white/10 bg-panel shadow-[0_-24px_60px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-transform duration-300 ease-out sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-full sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0 sm:shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.8)] ${
          open ? 'translate-y-0 sm:translate-x-0' : 'translate-y-full sm:translate-x-full sm:translate-y-0'
        }`}
        aria-hidden={!open}
        // 关闭态移出视口但仍在 DOM：inert 阻止 Tab 聚焦到不可见元素
        inert={!open}
      >
        {/* 抓手：告诉用户这东西能往下推 */}
        <span aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-white/20 sm:hidden" />
        {/* 左缘辉光，与地图选中呼吸呼应 */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 hidden w-px bg-gradient-to-b from-transparent via-accent/60 to-transparent sm:block"
        />
        <header className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-bold text-bright">{regionName}</h2>
            <p className="mt-1 font-mono text-xs text-muted">
              {regionCode}
              {total > 0 && ` · ${total} 篇攻略`}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="shrink-0 rounded-lg border border-landline p-2 text-muted transition-colors hover:border-accent/50 hover:text-accent"
          >
            <Close size={14} />
          </button>
        </header>

        <div ref={panelRef} className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {isChinaWorld && (
            <button
              onClick={onDrillChina}
              className="mb-4 flex w-full items-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-4 py-3 text-left text-sm font-medium text-mint transition-colors hover:bg-mint/15"
            >
              <Layers size={16} />
              进入中国分省模式 — 逐省查看识别攻略
            </button>
          )}

          {guide?.primary && <PrimaryCard doc={guide.primary} />}

          {guide && guide.extra.length > 0 && (
            <>
              <p className="mb-1 mt-5 text-xs text-muted">
                延伸阅读 · {guide.extra.length} 篇
              </p>
              <ul>
                {guide.extra.map((d) => (
                  <ExtraRow key={d.slug} doc={d} />
                ))}
              </ul>
            </>
          )}

          {(!guide || (!guide.primary && guide.extra.length === 0)) && (
            <div className="rounded-xl border border-dashed border-landline bg-panel/40 p-8 text-center">
              <MapPinOff size={32} className="mx-auto text-faint" />
              <p className="mt-3.5 text-sm text-muted">这个区域暂时还没有收录攻略</p>
              <p className="mt-1.5 text-xs text-faint">
                《图寻文档》持续更新中，欢迎去社区投稿
              </p>
            </div>
          )}
        </div>

        <footer className="border-t border-white/10 px-5 py-3 sm:px-6">
          <p className="text-xs text-faint">
            内容来自图寻社区《图寻文档》· 版权归原作者所有
          </p>
        </footer>
      </aside>
    </>
  );
}
