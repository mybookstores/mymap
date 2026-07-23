'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { MapViewHandle, RegionSel } from '@/components/MapView';
import GuideDrawer, { RegionGuide } from '@/components/GuideDrawer';

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false });

interface GuidesIndex {
  countries: Record<string, RegionGuide>;
  provinces: Record<string, RegionGuide>;
  topics: { slug: string; title: string; group: string }[];
}

export default function Home() {
  const mapRef = useRef<MapViewHandle>(null);
  const [index, setIndex] = useState<GuidesIndex | null>(null);
  const [selected, setSelected] = useState<RegionSel | null>(null);
  const [mode, setMode] = useState<'world' | 'cn'>('world');
  const [projection, setProjection] = useState<'globe' | 'mercator'>('globe');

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

  const toggleProjection = () => {
    const next = projection === 'globe' ? 'mercator' : 'globe';
    setProjection(next);
    mapRef.current?.setProjection(next);
  };

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-space-deep">
      <MapView ref={mapRef} mode={mode} onSelect={handleSelect} />

      {/* 顶部左侧：标题 + 操作区（避开右侧抽屉） */}
      <header className="pointer-events-none absolute left-5 top-4 z-20 flex flex-col items-start gap-2">
        <div className="pointer-events-auto flex items-baseline gap-3 rounded-xl border border-landline bg-panel/80 px-4 py-2.5 backdrop-blur">
          <h1 className="text-lg font-bold tracking-wide text-bright">图寻测绘台</h1>
          <p className="hidden text-xs text-body/60 sm:block">
            点击任意国家 / 省份，查看街景识别攻略
          </p>
        </div>
        <nav className="pointer-events-auto flex items-center gap-2">
          {mode === 'cn' && (
            <button
              onClick={exitChina}
              className="rounded-xl border border-mint/40 bg-panel/80 px-4 py-2.5 text-sm font-medium text-mint backdrop-blur transition-colors hover:bg-mint/10"
            >
              ← 返回世界
            </button>
          )}
          <button
            onClick={toggleProjection}
            className="rounded-xl border border-landline bg-panel/80 px-4 py-2.5 text-sm font-medium text-body backdrop-blur transition-colors hover:border-accent/50 hover:text-accent"
            title="切换 3D 地球 / 2D 平面"
          >
            {projection === 'globe' ? '🌐 3D' : '🗺️ 2D'}
          </button>
          <a
            href="/guides/"
            className="rounded-xl border border-landline bg-panel/80 px-4 py-2.5 text-sm font-medium text-body backdrop-blur transition-colors hover:border-accent/50 hover:text-accent"
          >
            全部攻略
          </a>
        </nav>
      </header>

      {/* 左下角图例 */}
      <div className="pointer-events-none absolute bottom-8 left-5 z-20 rounded-xl border border-landline bg-panel/80 px-4 py-3 backdrop-blur">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-body/50">
          {mode === 'cn' ? 'CHINA · 分省模式' : 'WORLD · 全球模式'}
        </p>
        <div className="flex items-center gap-2 text-xs text-body/80">
          <span className="inline-block h-3 w-3 rounded-sm bg-land-lit" /> 有攻略
          <span className="ml-3 inline-block h-3 w-3 rounded-sm bg-land" /> 待收录
        </div>
      </div>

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
