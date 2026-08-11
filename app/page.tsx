'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { MapViewHandle, RegionSel } from '@/components/MapView';
import GuideDrawer, { RegionGuide } from '@/components/GuideDrawer';
import Starfield from '@/components/Starfield';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { useTheme } from '@/components/ThemeProvider';
import { ArrowLeft, Globe, MapFlat } from '@/components/icons';

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false });

interface GuidesIndex {
  countries: Record<string, RegionGuide>;
  provinces: Record<string, RegionGuide>;
  topics: { slug: string; title: string; group: string }[];
}

const PROJECTIONS = [
  { id: 'globe', label: '3D 地球', Icon: Globe },
  { id: 'mercator', label: '2D 平面', Icon: MapFlat },
] as const;

/**
 * 底部控件条与左下切换器共用：躲开 iPhone 的 home indicator。
 * 两个断点各写一遍完整字面量——Tailwind 是扫源码文本生成类的，
 * `sm:${SAFE_BOTTOM}` 这种拼出来的名字它看不见，样式不会被生成。
 */
const SAFE_BOTTOM = 'bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]';
const SAFE_BOTTOM_SM = 'sm:bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]';

export default function Home() {
  const mapRef = useRef<MapViewHandle>(null);
  const [index, setIndex] = useState<GuidesIndex | null>(null);
  const [selected, setSelected] = useState<RegionSel | null>(null);
  const [mode, setMode] = useState<'world' | 'cn'>('world');
  const [projection, setProjection] = useState<'globe' | 'mercator'>('globe');
  const { theme } = useTheme();

  useEffect(() => {
    fetch('/data/guides-index.json')
      .then((r) => r.json())
      .then(setIndex)
      .catch((e) => console.error('load guides-index failed', e));
  }, []);

  // 关抽屉的 300ms 滑出动画期间继续渲染最后一次的内容，避免闪变成空状态
  const lastSelRef = useRef<RegionSel | null>(null);
  if (selected) lastSelRef.current = selected;
  const shown = selected ?? lastSelRef.current;

  const guide: RegionGuide | null = shown
    ? (shown.kind === 'country'
        ? index?.countries[shown.code]
        : index?.provinces[shown.code]) ?? null
    : null;

  const handleSelect = (sel: RegionSel | null) => {
    setSelected(sel);
    if (!sel) mapRef.current?.clearSelection();
  };

  const closeDrawer = () => {
    setSelected(null);
    mapRef.current?.clearSelection();
  };

  const drillChina = () => {
    setMode('cn');
    setSelected(null);
    mapRef.current?.clearSelection();
    mapRef.current?.drillChina();
  };

  const exitChina = () => {
    setMode('world');
    setSelected(null);
    mapRef.current?.clearSelection();
    mapRef.current?.exitChina();
  };

  const pickProjection = (next: 'globe' | 'mercator') => {
    if (next === projection) return;
    setProjection(next);
    mapRef.current?.setProjection(next);
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-space-deep">
      {/* 氛围底色一直在（明色主题下它就是一层极淡的纸面不匀），
          闪烁的星点只在暗色主题下画——白底星空是没有的东西 */}
      <div aria-hidden className="space-backdrop pointer-events-none absolute inset-0 z-0" />
      {theme.mode === 'dark' && <Starfield />}
      <MapView ref={mapRef} mode={mode} onSelect={handleSelect} />

      {/* 视觉上首页没有站名——地图自己就是内容，不需要一张卡片来介绍它。
          但 h1 不能没有：屏幕阅读器靠它定位，搜索引擎靠它理解这一页是什么。 */}
      <h1 className="sr-only">图寻测绘台 · 全球街景识别攻略地图</h1>

      {/* 底部唯一的控件条。
          之前这些东西装在左上角一块磨砂玻璃面板里，连同站名、收录统计、
          攻略密度图例——一张地图站，却先用三分之一的注意力讲自己。
          现在整个视口只剩地球，操作沉到底部一条 pill 里：读图时它在余光外，
          要用时手指够得着（拇指热区）。 */}
      <div
        className={`pointer-events-none fixed ${SAFE_BOTTOM} left-1/2 z-20 -translate-x-1/2`}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-surface p-1 shadow-[var(--shadow-lift)]">
          {mode === 'world' ? (
            // 分段开关：滑块指出「现在在哪一档」，两个选项同时可见。
            // 原先是一个按钮显示当前模式、点一下切换——看不出还能切到哪去。
            <div role="group" aria-label="地图投影" className="relative flex">
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 w-1/2 rounded-full bg-surface-hi transition-transform duration-200 ease-out ${
                  projection === 'mercator' ? 'translate-x-full' : ''
                }`}
              />
              {PROJECTIONS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => pickProjection(id)}
                  aria-pressed={projection === id}
                  // min-h-11 = 44px，Apple HIG 的最小热区。桌面上鼠标够精准，
                  // 收回 py-1.5 的 28px，不然这条 pill 在 1440 屏上显得笨重
                  className={`relative flex min-h-11 flex-1 basis-1/2 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs transition-colors duration-150 sm:min-h-0 ${
                    projection === id ? 'text-bright' : 'text-muted hover:text-body'
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>
          ) : (
            // 俯视中国时切投影没意义，而这是退出分省模式的唯一出口，不能藏
            <button
              onClick={exitChina}
              className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs text-mint transition-colors duration-150 hover:bg-surface-hi sm:min-h-0"
            >
              <ArrowLeft size={14} />
              返回世界地图
            </button>
          )}

          <span aria-hidden className="h-4 w-px shrink-0 bg-hairline" />

          <a
            href="/guides/"
            className="flex min-h-11 items-center whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs text-muted transition-colors duration-150 hover:bg-surface-hi hover:text-bright sm:min-h-0"
          >
            全部攻略
          </a>
        </div>
      </div>

      {/* 小屏放左上：390 宽的屏幕上，居中的控件条从 x=60 铺到 330，左下角那枚
          配色胶囊会正好压在它上面（不只是难看，还会抢走 3D 按钮的点击）。
          桌面宽度够，仍旧收在左下角，离视线中心远。 */}
      <ThemeSwitcher className={`fixed left-4 top-4 z-20 sm:top-auto ${SAFE_BOTTOM_SM}`} />

      <GuideDrawer
        open={Boolean(selected)}
        regionName={shown?.name ?? ''}
        regionCode={shown?.code ?? ''}
        guide={guide}
        isChinaWorld={shown?.kind === 'country' && shown.code === 'CN' && mode === 'world'}
        onDrillChina={drillChina}
        onClose={closeDrawer}
      />
    </main>
  );
}
