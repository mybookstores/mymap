'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { MapViewHandle, RegionSel } from '@/components/MapView';
import GuideDrawer, { RegionGuide } from '@/components/GuideDrawer';
import Starfield from '@/components/Starfield';

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false });

interface GuidesIndex {
  countries: Record<string, RegionGuide>;
  provinces: Record<string, RegionGuide>;
  topics: { slug: string; title: string; group: string }[];
}

interface ViewState {
  lng: number;
  lat: number;
  zoom: number;
}

const fmtLat = (v: number) => `${Math.abs(v).toFixed(1)}°${v >= 0 ? 'N' : 'S'}`;
const fmtLng = (v: number) => {
  const l = ((((v + 180) % 360) + 360) % 360) - 180; // 归一化到 ±180
  return `${Math.abs(l).toFixed(1)}°${l >= 0 ? 'E' : 'W'}`;
};

export default function Home() {
  const mapRef = useRef<MapViewHandle>(null);
  const [index, setIndex] = useState<GuidesIndex | null>(null);
  const [selected, setSelected] = useState<RegionSel | null>(null);
  const [mode, setMode] = useState<'world' | 'cn'>('world');
  const [projection, setProjection] = useState<'globe' | 'mercator'>('globe');
  const [view, setView] = useState<ViewState>({ lng: 105, lat: 25, zoom: 1.6 });

  useEffect(() => {
    fetch('/data/guides-index.json')
      .then((r) => r.json())
      .then(setIndex)
      .catch((e) => console.error('load guides-index failed', e));
  }, []);

  // 收录规模统计（去重按 slug），用于顶部仪表盘
  const stats = useMemo(() => {
    if (!index) return null;
    const seen = new Set<string>();
    let docs = 0;
    let words = 0;
    for (const r of [
      ...Object.values(index.countries),
      ...Object.values(index.provinces),
    ]) {
      for (const d of [r.primary, ...r.extra]) {
        if (!d || seen.has(d.slug)) continue;
        seen.add(d.slug);
        docs += 1;
        words += d.wordCount || 0;
      }
    }
    return {
      countries: Object.keys(index.countries).length,
      provinces: Object.keys(index.provinces).length,
      topics: index.topics.length,
      docs,
      words,
    };
  }, [index]);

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
      <Starfield />
      <MapView ref={mapRef} mode={mode} onSelect={handleSelect} onView={setView} />

      {/* 顶部左侧：标题 + 仪表盘 + 操作区（避开右侧抽屉） */}
      <header className="pointer-events-none absolute left-5 top-4 z-20 flex flex-col items-start gap-2.5">
        <div className="panel-glass pointer-events-auto overflow-hidden rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="stat-dot h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)]" />
            <h1 className="text-lg font-bold tracking-wide text-bright">图寻测绘台</h1>
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent/70">
              cartography
            </span>
          </div>
          <p className="mt-1 hidden text-xs text-body/55 sm:block">
            点击任意国家 / 省份，查看街景识别攻略
          </p>
          {stats && (
            <div className="mt-3 flex items-stretch gap-3 border-t border-white/5 pt-2.5">
              <Stat value={stats.docs} label="篇攻略" />
              <Divider />
              <Stat value={`${(stats.words / 10000).toFixed(0)}万`} label="累计字数" />
              <Divider />
              <Stat value={stats.countries} label="国家" />
              <Divider />
              <Stat value={stats.provinces} label="省份" />
            </div>
          )}
        </div>

        <nav className="pointer-events-auto flex items-center gap-2">
          {mode === 'cn' && (
            <button
              onClick={exitChina}
              className="panel-glass rounded-xl px-4 py-2.5 text-sm font-medium text-mint transition-colors hover:bg-mint/10"
            >
              ← 返回世界
            </button>
          )}
          <button
            onClick={toggleProjection}
            className="panel-glass rounded-xl px-4 py-2.5 text-sm font-medium text-body transition-colors hover:text-accent"
            title="切换 3D 地球 / 2D 平面"
          >
            {projection === 'globe' ? '🌐 3D 地球' : '🗺️ 2D 平面'}
          </button>
          <a
            href="/guides/"
            className="panel-glass rounded-xl px-4 py-2.5 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            全部攻略
          </a>
        </nav>
      </header>

      {/* 左下角图例：攻略覆盖热力色阶 */}
      <div className="panel-glass pointer-events-none absolute bottom-8 left-5 z-20 rounded-xl px-4 py-3">
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-body/70">
          {mode === 'cn' ? 'CHINA · 分省模式' : 'WORLD · 全球模式'}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-body/80">少</span>
          <span
            className="h-2.5 w-28 rounded-full"
            style={{
              background:
                'linear-gradient(90deg,#1b2a3d,#294c62,#2f6478,#37879b,#43a6bd,#58cfe0)',
            }}
          />
          <span className="text-[10px] text-body/80">多</span>
        </div>
        <p className="mt-1.5 text-[11px] text-body/70">攻略收录密度 · 越亮越多</p>
      </div>

      {/* 底部居中：坐标 HUD 状态栏 */}
      <div className="pointer-events-none absolute bottom-8 left-1/2 z-20 hidden -translate-x-1/2 md:block">
        <div className="hud-sweep panel-glass relative flex items-center gap-4 overflow-hidden rounded-full px-5 py-2 font-mono text-xs text-body/80">
          <HudCell label="LNG" value={fmtLng(view.lng)} />
          <HudCell label="LAT" value={fmtLat(view.lat)} />
          <HudCell label="ZOOM" value={view.zoom.toFixed(2)} />
          <HudCell
            label="PROJ"
            value={projection === 'globe' ? 'GLOBE' : 'PLANE'}
            accent
          />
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

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex flex-col">
      <span className="font-mono text-base font-semibold leading-none text-bright">
        {value}
      </span>
      <span className="mt-1 text-[10px] tracking-wide text-body/80">{label}</span>
    </div>
  );
}

function Divider() {
  return <span className="w-px self-stretch bg-white/8" />;
}

function HudCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-[9px] tracking-[0.15em] text-body/80">{label}</span>
      <span className={accent ? 'text-accent' : 'text-bright'}>{value}</span>
    </span>
  );
}
