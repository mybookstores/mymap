'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { MapViewHandle, RegionSel } from '@/components/MapView';
import GuideDrawer, { RegionGuide } from '@/components/GuideDrawer';
import Starfield from '@/components/Starfield';
import { ArrowLeft, ChevronDown, Globe, MapFlat } from '@/components/icons';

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

export default function Home() {
  const mapRef = useRef<MapViewHandle>(null);
  const [index, setIndex] = useState<GuidesIndex | null>(null);
  const [selected, setSelected] = useState<RegionSel | null>(null);
  const [mode, setMode] = useState<'world' | 'cn'>('world');
  const [projection, setProjection] = useState<'globe' | 'mercator'>('globe');
  // 小屏折叠态。390 宽的屏上这块面板展开要吃掉近三分之一视野，而这是一张地图站
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    fetch('/data/guides-index.json')
      .then((r) => r.json())
      .then(setIndex)
      .catch((e) => console.error('load guides-index failed', e));
  }, []);

  // 收录规模（去重按 slug）。只报「篇 / 国 / 省」三个数——原先还并排了一个
  // 「累计字数 83万」，那是作者的 KPI，读者拿它做不了任何决定
  const stats = useMemo(() => {
    if (!index) return null;
    const seen = new Set<string>();
    for (const r of [
      ...Object.values(index.countries),
      ...Object.values(index.provinces),
    ]) {
      for (const d of [r.primary, ...r.extra]) if (d) seen.add(d.slug);
    }
    return {
      countries: Object.keys(index.countries).length,
      provinces: Object.keys(index.provinces).length,
      docs: seen.size,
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

  const pickProjection = (next: 'globe' | 'mercator') => {
    if (next === projection) return;
    setProjection(next);
    mapRef.current?.setProjection(next);
  };

  // 小屏折叠、sm 以上永远展开。用 hidden 而不是条件渲染，是为了让 sm: 断点能直接
  // 覆盖回来——否则窄窗口拉宽时面板还得等一次 state 变化才回来
  const fold = panelOpen ? '' : 'hidden';

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-space-deep">
      <Starfield />
      <MapView ref={mapRef} mode={mode} onSelect={handleSelect} />

      {/* 左上角唯一的控制面板。
          之前它是个三层楼的 dashboard 卡片：标题舱 / 控件舱 / 图例舱，两条
          横分隔线，270px 高。可里面统共就一个站名、两个按钮、一个链接、一条
          色带——分区线是在暗示「这里信息多到需要组织」，其实没有。
          现在只剩「是什么」和「怎么操作」两段，一条线，160px。 */}
      <header className="panel-glass absolute inset-x-3 top-3 z-20 overflow-hidden rounded-xl sm:inset-x-auto sm:left-5 sm:top-4 sm:w-80">
        <div className="flex items-start gap-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-bright">图寻测绘台</h1>
            {/* 这儿原本还有一句「点击任意国家 / 省份，查看街景识别攻略」。
                地图 hover 有高亮有 tooltip、点下去就出抽屉——写这句等于在门上
                贴「此门可推」。不信任界面本身、拿文案去补说明，是 AI 味的大头 */}
            {/* 返回世界地图不参与折叠：小屏下进了分省模式，这是唯一的退路 */}
            {mode === 'cn' && (
              <button
                onClick={exitChina}
                className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-mint transition-colors hover:text-mint/75"
              >
                <ArrowLeft size={14} />
                分省模式 · 返回世界地图
              </button>
            )}
            {stats && (
              // 「已覆盖」不是废话：这里数的是能从地图点到的 200 篇，而 /guides
              // 列的是全部 253 篇（专题、总论那些挂不到具体区域上）。不加限定词，
              // 两个页面的数字就会互相打脸
              <p className={`mt-1 text-xs tabular-nums text-faint ${fold} sm:block`}>
                已覆盖 {stats.countries} 国 · {stats.provinces} 省 · {stats.docs} 篇攻略
              </p>
            )}
          </div>
          <button
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-label={panelOpen ? '收起面板' : '展开面板'}
            className="-mr-1.5 -mt-0.5 shrink-0 rounded-lg p-1.5 text-muted transition-colors hover:text-accent sm:hidden"
          >
            <ChevronDown
              size={18}
              className={`transition-transform duration-200 ${panelOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        <div className={`border-t border-hairline px-4 py-2.5 ${fold} sm:block`}>
          <div className="flex items-center">
            {/* 原先是一个按钮显示「当前模式」、点一下切换——看不出还能切到哪去。
                分段控件把两个选项同时摆出来，当前档高亮。
                选中态曾经是 bg-accent/15 + text-accent：地图上真正需要青色的是
                被选中的那个国家，控件不该跟它抢。分段控件本来就靠「抬起来的那一格」
                表意，中性提亮 + 字色对比足够读出当前档。
                外面那圈 border + p-0.5 的凹槽也去了：面板里再画一个框，就是盒中盒。
                -ml-2.5 抵消按钮自己的内缩，让「3D」的字头与站名左缘对齐。 */}
            <div role="group" aria-label="地图投影" className="-ml-2.5 flex">
              {PROJECTIONS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => pickProjection(id)}
                  aria-pressed={projection === id}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors duration-150 ${
                    projection === id
                      ? 'bg-white/[0.09] text-bright'
                      : 'text-muted hover:text-body'
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>
            {/* 这个链接本来也配了个 List 图标。3D / 2D 的图标是在辨识两种投影，
                一组两个；再给旁边的文字链接挂第三个，图标就成了摆设 */}
            <a
              href="/guides/"
              className="-mr-2 ml-auto rounded-md px-2 py-1.5 text-xs text-muted transition-colors duration-150 hover:text-bright"
            >
              全部攻略
            </a>
          </div>

          {/* 图例原本自己占一个舱室、还带一条分隔线。它是地图的注解，跟投影切换
              同属「读图工具」，并进同一段就够了。色带六段与 MapView 的
              fill-color 插值逐档对齐（0 / 1 / 2 / 4 / 7 / 10 篇） */}
          {/* label 与刻度分两组：四个 span 平铺一行 gap-2 时读出来是
              「攻略密度 少 …… 多」，前两个词连读像在说「密度很少」 */}
          <div className="mt-2 flex items-center gap-3">
            <span className="text-[10px] text-faint">攻略密度</span>
            <span className="flex flex-1 items-center gap-1.5">
              <span className="text-[10px] text-faint">少</span>
              <span
                className="h-1 flex-1 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg,#1b2a3d,#294c62,#2f6478,#37879b,#43a6bd,#58cfe0)',
                }}
              />
              <span className="text-[10px] text-faint">多</span>
            </span>
          </div>
        </div>
      </header>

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
