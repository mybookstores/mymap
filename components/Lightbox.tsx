'use client';

import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';

/**
 * 正文图片灯箱。
 *
 * 这站的内容就是「看清路牌上那几个字」，而正文栏只有 720 CSS px，srcset 又让 1x 屏
 * 只下 800 档——R2 上躺着的 1600px master 在页面上从来没被看到过。灯箱把它调出来。
 *
 * 用事件委托而不是给每张 <img> 包一层组件：ArticleRenderer 是 Server Component
 * （5.9MB 的图片映射表全靠它不进客户端包），一旦为了绑 onClick 给它加 'use client'，
 * 整张表就会被打进 bundle。委托只需要在页面上挂这么一个客户端组件，正文那 226 个
 * <img> 仍然是纯服务端渲染出来的静态 HTML。
 *
 * 每次点击时重新扫一遍 DOM 取图片列表，而不是 mount 时缓存一份：正文是静态的，
 * 扫一次几毫秒，省掉一套「列表何时失效」的心智负担。
 */

interface Shot {
  /** master 档（1600px）。ArticleRenderer 写进 src 的就是它，srcset 里才是小档 */
  src: string;
  /** 页面上实际下过的那一档，已在缓存里，用来秒出画面、等 master 到位再换 */
  preview: string;
  alt: string;
  w: number;
  h: number;
}

function collect(): Shot[] {
  return [...document.querySelectorAll<HTMLImageElement>('.article-body img')]
    .filter((el) => !(el.complete && el.naturalWidth === 0)) // 加载失败的不进列表
    .map((el) => ({
      src: el.src,
      preview: el.currentSrc || el.src,
      alt: el.alt || '',
      // 属性里的宽高是 master 的内在尺寸；naturalWidth 是当前档位的，不能混用
      w: Number(el.getAttribute('width')) || el.naturalWidth || 0,
      h: Number(el.getAttribute('height')) || el.naturalHeight || 0,
    }));
}

export default function Lightbox() {
  const [shots, setShots] = useState<Shot[]>([]);
  const [i, setI] = useState(-1);
  const [zoom, setZoom] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const open = i >= 0 && i < shots.length;
  const shot = open ? shots[i] : null;

  const go = useCallback(
    (d: number) => {
      setI((prev) => (shots.length ? (prev + d + shots.length) % shots.length : prev));
      setZoom(false);
      setLoaded(false);
    },
    [shots.length],
  );

  const close = useCallback(() => {
    setI(-1);
    setZoom(false);
    restoreFocus.current?.focus();
  }, []);

  // 开灯箱：委托到 document，正文里任何一张图（含 rehype-raw 渲染的原始 <img>）都算
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const el = (e.target as HTMLElement)?.closest?.('.article-body img');
      if (!(el instanceof HTMLImageElement)) return;
      // 被 <a> 包着的图保留原本的跳转行为，别抢
      if (el.closest('a')) return;
      const list = collect();
      const idx = list.findIndex((s) => s.src === el.src);
      if (idx < 0) return;
      e.preventDefault();
      restoreFocus.current = document.activeElement as HTMLElement;
      setShots(list);
      setI(idx);
      setZoom(false);
      setLoaded(false);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // 键盘：Esc 关、左右翻。放在 open 依赖里，关着的时候不占用方向键
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close, go]);

  // 锁背景滚动。补上滚动条宽度，否则打开瞬间整页会横向跳一下
  useEffect(() => {
    if (!open) return;
    const { body } = document;
    const gap = window.innerWidth - document.documentElement.clientWidth;
    const prev = [body.style.overflow, body.style.paddingRight];
    body.style.overflow = 'hidden';
    if (gap > 0) body.style.paddingRight = `${gap}px`;
    closeRef.current?.focus();
    return () => {
      body.style.overflow = prev[0];
      body.style.paddingRight = prev[1];
    };
  }, [open]);

  // 探测 master 到位没有。不靠 <img onLoad>：相邻两张被预取过，命中缓存时 load
  // 事件会赶在 React 把监听挂上去之前就烧掉，结果图明明显示出来了 opacity 还是 0。
  // 另起一个 Image() 探测，浏览器会与页面上那张共用同一份缓存，不产生额外请求。
  useEffect(() => {
    const src = shot?.src;
    if (!src) return;
    const probe = new Image();
    const done = () => setLoaded(true);
    probe.onload = done;
    probe.onerror = done; // 探测失败也放行，总不能一直卡在占位图上
    probe.src = src;
    if (probe.complete) done();
    return () => {
      probe.onload = probe.onerror = null;
    };
  }, [shot?.src]);

  // 预取相邻两张的 master，翻页时不用干等
  useEffect(() => {
    if (!open) return;
    for (const d of [1, -1]) {
      const n = shots[(i + d + shots.length) % shots.length];
      if (n && n.src !== shots[i].src) new Image().src = n.src;
    }
  }, [open, i, shots]);

  // 手机上左右滑翻页。放大状态下让位给拖动查看
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    touch.current = zoom ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    const dx = e.changedTouches[0].clientX - t.x;
    const dy = e.changedTouches[0].clientY - t.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? -1 : 1);
  };

  if (!open || !shot) return null;

  const btn =
    'grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white/80 backdrop-blur ' +
    'transition hover:bg-white/20 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`图片 ${i + 1} / ${shots.length}${shot.alt ? ` · ${shot.alt}` : ''}`}
      className="fixed inset-0 z-[100] flex flex-col bg-black/92 backdrop-blur-sm"
      onClick={close}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3">
        <span className="font-mono text-xs text-white/60">
          {i + 1} / {shots.length}
          {shot.w > 0 && <span className="ml-2 text-white/35">{shot.w}×{shot.h}</span>}
        </span>
        <button ref={closeRef} className={btn} onClick={close} aria-label="关闭（Esc）">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* 图片区。点图切换「适应屏幕 ↔ 原始像素」，点空白处关闭，所以这里要挡掉冒泡 */}
      <div
        className={`relative min-h-0 flex-1 ${zoom ? 'overflow-auto' : 'overflow-hidden'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {zoom ? (
          <div className="flex min-h-full min-w-full items-center justify-center p-2">
            <img
              src={shot.src}
              alt={shot.alt}
              style={shot.w ? { width: shot.w } : undefined}
              className="max-w-none cursor-zoom-out rounded"
              onClick={() => setZoom(false)}
            />
          </div>
        ) : (
          <>
            {/* 页面上已经下过的那一档先顶上，master 到位再淡入——否则点开是一片黑 */}
            {!loaded && (
              <img
                src={shot.preview}
                alt=""
                aria-hidden
                className="absolute inset-0 h-full w-full object-contain p-2"
              />
            )}
            <img
              key={shot.src}
              src={shot.src}
              alt={shot.alt}
              onLoad={() => setLoaded(true)}
              onClick={() => setZoom(true)}
              className={`absolute inset-0 h-full w-full cursor-zoom-in object-contain p-2 transition-opacity duration-200 ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        )}
      </div>

      {shots.length > 1 && (
        <>
          <button
            className={`${btn} absolute left-3 top-1/2 -translate-y-1/2`}
            onClick={(e) => { e.stopPropagation(); go(-1); }}
            aria-label="上一张（←）"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button
            className={`${btn} absolute right-3 top-1/2 -translate-y-1/2`}
            onClick={(e) => { e.stopPropagation(); go(1); }}
            aria-label="下一张（→）"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </>
      )}

      <div className="shrink-0 px-4 py-3 text-center">
        {shot.alt && <p className="mx-auto max-w-2xl text-sm text-white/70">{shot.alt}</p>}
        {/* 手机上没有方向键和 Esc，提示分屏幕给 */}
        <p className="mt-1 font-mono text-[11px] text-white/30">
          {zoom ? '点图缩回' : '点图看原始像素'}
          <span className="lg:hidden"> · 左右滑动翻页</span>
          <span className="hidden lg:inline"> · ← → 翻页 · Esc 关闭</span>
        </p>
      </div>
    </div>,
    document.body,
  );
}
