'use client';

import { useEffect, useRef } from 'react';

/**
 * 地图画布之下的星野。globe 投影在球体之外是透明的，星野透出来 → 悬浮的地球。
 * 纯 canvas 绘制：一次性铺星点，少量星做低频闪烁；随窗口尺寸重铺。
 * 尊重 prefers-reduced-motion（关闭闪烁）。
 *
 * 只画星点，不再自带 .space-backdrop 那层底：明色主题下星野整个不渲染，
 * 但氛围底色还得在，所以那层挪到了调用方（app/page.tsx）。
 */
export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stars: {
      x: number;
      y: number;
      r: number;
      base: number;
      tw: number;
      ph: number;
      hue: string;
    }[] = [];
    let raf = 0;
    let w = 0;
    let h = 0;

    const build = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 星密度按面积走，桌面/移动都均匀
      const count = Math.round((w * h) / 5200);
      stars = Array.from({ length: count }, () => {
        const roll = Math.random();
        // 极少数偏冷蓝/青，大多数近白，制造层次
        const hue =
          roll > 0.94
            ? 'rgba(150,200,255,'
            : roll > 0.88
              ? 'rgba(190,240,255,'
              : 'rgba(236,242,250,';
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r: Math.random() * 1.1 + 0.25,
          base: Math.random() * 0.5 + 0.25,
          tw: Math.random() * 0.35 + 0.1, // 闪烁幅度
          ph: Math.random() * Math.PI * 2,
          hue,
        };
      });
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const a = reduce
          ? s.base
          : s.base + Math.sin(t / 1600 + s.ph) * s.tw;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `${s.hue}${Math.max(0, Math.min(1, a)).toFixed(3)})`;
        ctx.fill();
      }
    };

    const loop = (t: number) => {
      draw(t);
      raf = requestAnimationFrame(loop);
    };

    build();
    if (reduce) {
      draw(0);
    } else {
      raf = requestAnimationFrame(loop);
    }

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        build();
        if (reduce) draw(0);
      }, 150);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
      <canvas ref={ref} className="h-full w-full" />
    </div>
  );
}
