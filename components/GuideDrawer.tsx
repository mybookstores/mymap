'use client';

import { useEffect, useRef, type TouchEvent } from 'react';
import { Close, Layers, MapPinOff } from '@/components/icons';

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
    <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-md bg-white/[0.05] p-1">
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
 * 主攻略卡：全抽屉唯一的「块」。
 *
 * 之前这张卡里青色出现了五次——边框、底色、「主攻略」pill 及其 ring、箭头、
 * 目录左竖线。全都在喊，于是谁也没被听见。现在卡片靠明度浮起来（surface 比
 * 抽屉底亮一档，无描边），青色只留给「主攻略」四个字本身，一屏一次。
 * pill 那个 rounded-full + 底色 + ring 的组合尤其扎眼，是组件库默认 badge 的
 * 长相，删掉换成标题上方一行小字。
 */
function PrimaryCard({ doc }: { doc: DocEntry }) {
  return (
    <div className="group relative rounded-lg bg-surface p-4 transition-colors duration-150 hover:bg-surface-hi">
      <div className="flex gap-3.5">
        {doc.hero && <Thumb src={doc.hero} />}
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-accent">主攻略</p>
          {/* 拉伸链接：仅标题成为链接（可访问名 = 标题），after 伪元素把整卡变成热区 */}
          <h3 className="mt-1 text-[17px] font-semibold leading-snug tracking-tight text-bright">
            <a
              href={`/guide/${doc.slug}/`}
              className="rounded outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
            >
              {doc.title}
            </a>
          </h3>
          <p className="mt-1.5 truncate text-xs tabular-nums text-faint">
            {fmtWords(doc.wordCount)} · {fmtDate(doc.updatedAt)}
          </p>
        </div>
      </div>

      {doc.headings.length > 0 && (
        <ul className="mt-4 space-y-1 border-l border-hairline pl-3.5">
          {doc.headings.slice(0, 5).map((h, i) => (
            <li
              key={i}
              className="truncate text-[13px] text-muted"
              style={{ paddingLeft: (h.depth - 1) * 10 }}
            >
              {h.text}
            </li>
          ))}
          {doc.headings.length > 5 && (
            <li className="pt-0.5 text-xs text-faint">共 {doc.headings.length} 节</li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * 延伸阅读：纯文字两行，没有边框、没有分隔线、没有箭头。
 * 六条各带一道分隔线加一个 → 的时候，列表读起来像表格；靠行距和字色分层
 * 就够了，hover 时才浮出一层底色。
 */
function ExtraRow({ doc }: { doc: DocEntry }) {
  return (
    <li>
      <a
        href={`/guide/${doc.slug}/`}
        className="-mx-2.5 block rounded-md px-2.5 py-2 outline-none transition-colors duration-150 hover:bg-surface focus-visible:underline"
      >
        <p className="truncate text-sm text-body">{doc.title}</p>
        <p className="mt-0.5 truncate text-xs tabular-nums text-faint">
          {fmtWords(doc.wordCount)} · {fmtDate(doc.updatedAt)}
        </p>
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
        className={`absolute inset-x-0 bottom-0 z-30 flex max-h-[85dvh] transform flex-col rounded-t-xl border-t border-hairline bg-panel shadow-[0_-24px_60px_-30px_rgba(0,0,0,0.8)] backdrop-blur-xl transition-transform duration-300 ease-out sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-full sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0 sm:shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.8)] ${
          open ? 'translate-y-0 sm:translate-x-0' : 'translate-y-full sm:translate-x-full sm:translate-y-0'
        }`}
        aria-hidden={!open}
        // 关闭态移出视口但仍在 DOM：inert 阻止 Tab 聚焦到不可见元素
        inert={!open}
      >
        {/* 抓手：告诉用户这东西能往下推 */}
        <span aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-white/20 sm:hidden" />
        {/* 这儿原本还有一道左缘青色辉光。抽屉左边已经有一条发丝边界了，
            再叠一层渐变光只是又一处 accent —— 装饰不该和主强调色抢同一支笔 */}
        <header className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-bold tracking-tight text-bright">{regionName}</h2>
            <p className="mt-1 text-xs tabular-nums text-faint">
              {regionCode}
              {total > 0 && ` · ${total} 篇攻略`}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="-mr-1 shrink-0 rounded-md p-2 text-muted transition-colors duration-150 hover:bg-surface hover:text-bright"
          >
            <Close size={16} />
          </button>
        </header>

        <div ref={panelRef} className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {isChinaWorld && (
            // 原先是薄荷绿描边 + 实心底的整块。mint 全站只在这一处出现，做成色块
            // 就成了抽屉里最重的元素，压过它下面真正要读的主攻略。降成中性卡面，
            // 只保留 mint 文字色区分「这是导航，不是文章」
            <button
              onClick={onDrillChina}
              className="mb-4 flex w-full items-center gap-2.5 rounded-lg bg-surface px-4 py-3 text-left text-sm text-mint transition-colors duration-150 hover:bg-surface-hi"
            >
              <Layers size={16} className="shrink-0" />
              进入中国分省模式 — 逐省查看识别攻略
            </button>
          )}

          {guide?.primary && <PrimaryCard doc={guide.primary} />}

          {guide && guide.extra.length > 0 && (
            <>
              <p className="mb-1.5 mt-6 text-xs font-medium text-faint">
                延伸阅读 · {guide.extra.length} 篇
              </p>
              <ul className="space-y-0.5">
                {guide.extra.map((d) => (
                  <ExtraRow key={d.slug} doc={d} />
                ))}
              </ul>
            </>
          )}

          {(!guide || (!guide.primary && guide.extra.length === 0)) && (
            // 虚线边框是「这里空着」的老套写法，也是一处多余的框。留白 + 一档
            // 底色就足以表达空态
            <div className="rounded-lg bg-surface p-8 text-center">
              <MapPinOff size={32} className="mx-auto text-faint" />
              <p className="mt-3.5 text-sm text-muted">这个区域暂时还没有收录攻略</p>
              <p className="mt-1.5 text-xs text-faint">
                《图寻文档》持续更新中，欢迎去社区投稿
              </p>
            </div>
          )}
        </div>

        <footer className="border-t border-hairline px-5 py-3 sm:px-6">
          <p className="text-xs text-faint">
            内容来自图寻社区《图寻文档》· 版权归原作者所有
          </p>
        </footer>
      </aside>
    </>
  );
}
