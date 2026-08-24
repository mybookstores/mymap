'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { FeatureCollection } from 'geojson';
import type { MapLabels, MapViewHandle, RegionPin, RegionSel } from '@/components/MapView';
import GuideDrawer, { RegionGuide } from '@/components/GuideDrawer';
import RegionSearch, { FeatPin, TopicPin } from '@/components/RegionSearch';
import Starfield from '@/components/Starfield';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import { useTheme } from '@/components/ThemeProvider';
import { ArrowLeft, Book, Close, Globe, Grid, MapFlat, Search, Target } from '@/components/icons';

const MapView = dynamic(() => import('@/components/MapView'), { ssr: false });

interface GuidesIndex {
  countries: Record<string, RegionGuide>;
  provinces: Record<string, RegionGuide>;
  /** 归不到任何地区的 50 篇（比赛、电线杆Meta、语言文字…），地图上没有入口，只在搜索里 */
  topics: TopicPin[];
}

/** 标注点 geojson 的最小形状：只取 join 用得着的那几个字段 */
interface LabelFC {
  features: {
    geometry: { coordinates: [number, number] };
    properties: { iso2?: string; adcode?: string | number; nameZh?: string; name?: string };
  }[];
}

/**
 * 同一份文件的两种看法：`LabelFC` 是这里 join 要的那几个字段，`FeatureCollection`
 * 是 maplibre 灌进标注源时要的整体形状。合起来标一次，两个用处都不用 as 转。
 */
type LabelSrc = LabelFC & FeatureCollection;

const countOf = (g: RegionGuide) => (g.primary ? 1 : 0) + g.extra.length;

/**
 * 搜索项 = guides-index 里有攻略的地区（129 国 + 17 省），坐标从地图的标注点来。
 * 没攻略的国家不进搜索：点地图就能到，搜出来只会给一个空抽屉。
 *
 * 其中 7 个（RE/GI/SJ/MQ/UM/CX/CC）有攻略但 Natural Earth 50m 里没有独立面要素，
 * 地图上根本点不到——它们没有坐标，搜索是目前唯一的入口。
 */
function buildPins(idx: GuidesIndex, cl: LabelFC | null, pl: LabelFC | null): RegionPin[] {
  const anchor = (fc: LabelFC | null, key: 'iso2' | 'adcode', nameKey: 'nameZh' | 'name') => {
    const m = new Map<string, { name?: string; lngLat: [number, number] }>();
    for (const f of fc?.features ?? []) {
      const k = f.properties?.[key];
      if (k != null) m.set(String(k), { name: f.properties[nameKey], lngLat: f.geometry.coordinates });
    }
    return m;
  };
  const cs = anchor(cl, 'iso2', 'nameZh');
  const ps = anchor(pl, 'adcode', 'name');
  const pin = (
    kind: RegionPin['kind'],
    code: string,
    g: RegionGuide,
    a?: { name?: string; lngLat: [number, number] },
  ): RegionPin => ({
    kind,
    code,
    name: g.name,
    // 地图上写的是短名（印尼），索引里是正式名（印度尼西亚），两个都得能搜到
    alias: a?.name && a.name !== g.name ? a.name : undefined,
    count: countOf(g),
    lngLat: a?.lngLat,
  });
  return [
    ...Object.entries(idx.countries).map(([code, g]) => pin('country', code, g, cs.get(code))),
    ...Object.entries(idx.provinces).map(([code, g]) => pin('province', code, g, ps.get(code))),
  ];
}

const PROJECTIONS = [
  { id: 'globe', label: '3D 地球', Icon: Globe },
  { id: 'mercator', label: '2D 平面', Icon: MapFlat },
] as const;

/**
 * 当前筛的是哪一层：整个维度（v 为 null，「行驶方向」129 个地区全亮），
 * 还是维度下的一个取值（「靠左行驶」34 个）。regions 已经按这一层算好，
 * 地图那边只管点亮，不必再知道有没有取值这回事。
 */
type FeatSel = { dim: FeatPin; v: string | null; regions: string[] };

/**
 * 取值认不出来就退回整维，而不是空着——URL 上的取值是中文短语本身
 * （`?feat=curb:黑白相间`），语料重标一版就可能不在了，这种旧链接点亮整个维度
 * 仍然说得通，什么都不亮才是坏的。
 */
const selOf = (dim: FeatPin, v?: string | null): FeatSel => {
  const hit = v ? dim.values.find((x) => x.v === v) : null;
  return { dim, v: hit?.v ?? null, regions: hit?.regions ?? dim.regions };
};

/**
 * 底部控件条与左下切换器共用：躲开 iPhone 的 home indicator。
 * 两个断点各写一遍完整字面量——Tailwind 是扫源码文本生成类的，
 * `sm:${SAFE_BOTTOM}` 这种拼出来的名字它看不见，样式不会被生成。
 */
const SAFE_BOTTOM = 'bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]';
const SAFE_BOTTOM_SM = 'sm:bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem))]';

export default function Home() {
  const mapRef = useRef<MapViewHandle>(null);
  const [mapReady, setMapReady] = useState(false);
  const [index, setIndex] = useState<GuidesIndex | null>(null);
  const [pins, setPins] = useState<RegionPin[]>([]);
  /** 两个标注 geojson 的原始点位，直接递给地图当标注源（不让它再请求一次） */
  const [labels, setLabels] = useState<MapLabels | null>(null);
  /** 30 个有断言的特征维度（public/data/feat-dims.json，7KB）。搜索第三段与筛选都用它 */
  const [feats, setFeats] = useState<FeatPin[]>([]);
  /** 当前的特征筛选，null = 常态热力图 */
  const [feat, setFeat] = useState<FeatSel | null>(null);
  /** 地图上真有面要素的地区码。筛选态要如实交代「数据 84 个 / 地图 83 个」的差额 */
  const [geoCodes, setGeoCodes] = useState<Set<string> | null>(null);
  const [selected, setSelected] = useState<RegionSel | null>(null);
  const [mode, setMode] = useState<'world' | 'cn'>('world');
  const [projection, setProjection] = useState<'globe' | 'mercator'>('globe');
  const [searching, setSearching] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    // 两个标注 geojson 全站只在这里请求一次：地图的标注源也吃这一份（labels 传下去），
    // 它自己不再拉——同一个 URL 两个请求方，线上会多出一条被浏览器掐掉的幽灵请求，
    // 理由写在 MapView 的 makeStyle 上。
    // 拿不到就退化成「搜索能搜到、但选中不飞过去」，不该连带整个索引一起失败。
    const label = (u: string) =>
      fetch(u)
        .then((r) => r.json())
        .catch(() => null);
    Promise.all([
      fetch('/data/guides-index.json').then((r) => r.json()),
      label('/geo/countries-labels.geojson'),
      label('/geo/china-labels.geojson'),
    ])
      .then(([idx, cl, pl]: [GuidesIndex, LabelSrc | null, LabelSrc | null]) => {
        setIndex(idx);
        setPins(buildPins(idx, cl, pl));
        setLabels({ country: cl, china: pl });
        // 标注点是按面要素生成的，所以「在标注里」等于「地图上点得亮」。
        // 拿不到就不显示差额——宁可少说一句，也不能报一个猜的数
        if (cl)
          setGeoCodes(
            new Set([
              ...cl.features.map((f) => String(f.properties?.iso2 ?? '')),
              ...(pl?.features ?? []).map((f) => String(f.properties?.adcode ?? '')),
            ]),
          );
      })
      .catch((e) => console.error('load guides-index failed', e));
  }, []);

  // 特征维度表单独拉：6KB，而且它挂了只该让搜索少一段、地图筛选进不去，
  // 不该把 146 个地区的索引一起拖下水
  useEffect(() => {
    fetch('/data/feat-dims.json')
      .then((r) => r.json())
      .then((f: { dims: FeatPin[] }) => setFeats(f.dims))
      .catch((e) => console.error('load feat-dims failed', e));
  }, []);

  /**
   * 文章页的「在地图上看 X」落到这里：/?region=BW（国家 ISO2）或 /?region=120000
   * （省份 adcode）。两种码不会撞——一个全字母、一个全数字，所以只用一个参数名，
   * 直接拿 pins 里的 code 对。
   *
   * 挂在 pins 上而不是挂载即读：坐标要等两个标注 geojson 到位，早跑一步就只能开
   * 抽屉、飞不过去。用 ref 挡住重复执行——pins 只 set 一次，但 StrictMode 下
   * effect 会跑两遍，flyTo 连着来两次会把第二次的动画掐断在半路。
   * 不清掉 URL 上的参数：这条地址是可分享的，刷新应该还回到同一个地区。
   *
   * 还得等 mapReady——这是线上真出过的回归：MapView 走 dynamic(ssr:false)，
   * 它那份 chunk（maplibre 占大头）比三个 JSON 慢得多。本地 8899 万物即时，
   * chunk 总能赢；线上 JSON 走 CDN 秒回，pins 到手时 mapRef.current 还是 null，
   * focusRegion 整个被 ?. 吞掉。抽屉和分省模式是纯 state 所以照常开，症状只是
   * 「镜头没飞、国家没点亮」，本地 196 条断言一条都照不出来。
   */
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || pins.length === 0 || !mapReady) return;
    const code = new URLSearchParams(window.location.search).get('region');
    if (!code) return;
    const pin = pins.find((p) => p.code === code);
    if (!pin) return; // 没攻略的地区不在 pins 里，当没写这个参数
    deepLinked.current = true;
    pickRegion(pin);
  }, [pins, mapReady]);

  /**
   * /meta 上那枚「在地图上点亮这 84 个地区」落到这里：`/?feat=pole-material`，
   * 选了取值的话是 `/?feat=curb:黑白相间`（取值里没有冒号，所以只在第一个冒号上切）。
   * 等 mapReady 的理由与 ?region= 完全相同（上面那段回归注释），另外还要等 feats
   * 到手——URL 上只有维度 id 和取值，地区码在 feat-dims.json 里。
   */
  const featLinked = useRef(false);
  useEffect(() => {
    if (featLinked.current || feats.length === 0 || !mapReady) return;
    const raw = new URLSearchParams(window.location.search).get('feat');
    if (!raw) return;
    const at = raw.indexOf(':');
    const d = feats.find((f) => f.id === (at < 0 ? raw : raw.slice(0, at)));
    if (!d) return; // 认不出的维度就当没写这个参数
    featLinked.current = true;
    applyFeat(selOf(d, at < 0 ? null : raw.slice(at + 1)));
  }, [feats, mapReady]);

  // `/` 和 ⌘K 唤起搜索。`/` 要避开输入态，否则在搜索框里打斜杠会自己跟自己抢
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        t instanceof HTMLElement &&
        (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      const hotkey =
        (e.key === 'k' && (e.metaKey || e.ctrlKey)) ||
        (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey);
      if (!hotkey) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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

  /**
   * 搜索里选中一个地区。四条路各不相同：
   *  - 省份：先进分省模式（世界视角下单省不可交互），再飞过去；
   *  - 中国：等同在地图上点中国——开总览抽屉、不设单省选中态；
   *  - 那 7 个没有面要素的：只开抽屉，地图不动（focusRegion 内部按 lngLat 判定）；
   *  - 其余国家：飞过去 + 选中。
   */
  const pickRegion = (p: RegionPin) => {
    setSearching(false);
    setMode(p.kind === 'province' ? 'cn' : 'world');
    setSelected({ kind: p.kind, code: p.code, name: p.name });
    mapRef.current?.focusRegion({ kind: p.kind, code: p.code, lngLat: p.lngLat });
  };

  /**
   * 进/出特征筛选态。传 null 退出，地图回到攻略热力图。
   *
   * 进筛选前先收摊：抽屉开着的话，刚点亮的那批地区有一半被它盖住，底部的筛选胶囊
   * 也会被压掉；分省模式同理——筛选亮的是国家，俯视中国时一个都看不见。
   */
  const applyFeat = (sel: FeatSel | null) => {
    setFeat(sel);
    setSearching(false);
    if (sel) {
      setSelected(null);
      mapRef.current?.clearSelection();
      if (mode === 'cn') {
        setMode('world');
        mapRef.current?.exitChina();
      }
    }
    mapRef.current?.highlight(sel ? sel.regions : null);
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
      <MapView
        ref={mapRef}
        mode={mode}
        onSelect={handleSelect}
        pins={pins}
        labels={labels}
        drawerOpen={Boolean(selected)}
        onReady={() => setMapReady(true)}
      />

      {/* 视觉上首页没有站名——地图自己就是内容，不需要一张卡片来介绍它。
          但 h1 不能没有：屏幕阅读器靠它定位，搜索引擎靠它理解这一页是什么。 */}
      <h1 className="sr-only">图寻测绘台 · 全球街景识别攻略地图</h1>

      {/* 右上角导航：全部攻略 / 特征反查 / 猜国家 / 搜索，四枚图标一字排开。
          之前这些是底部 pill 里带文字的按钮，字数一多 pill 就被挤变形；现在
          字全去了，只留图标，390 宽的屏上 4×44=176px，余下空间足够。整条
          pill 用 bg-surface + shadow-lift 自带「浮起来」的层次，跟底部 3D/2D
          那一枚形成上下两件——读图时都不在视线中心，要用时手指够得着。

          搜索点击后整条 pill 就地变成输入框，结果面板往下掉、右对齐——见
          RegionSearch 的 placement='top'。输入框在顶部是少见的设计，但底部
          pill 留给 3D/2D，不能抢。 */}
      <div
        className="fixed right-4 top-4 z-20 flex items-center gap-1 rounded-full bg-surface p-1 shadow-[var(--shadow-lift)]"
      >
        {searching ? (
          <RegionSearch
            placement="top"
            pins={pins}
            topics={index?.topics ?? []}
            feats={feats}
            onPick={pickRegion}
            onPickFeat={(d, v) => applyFeat(selOf(d, v))}
            onClose={() => setSearching(false)}
          />
        ) : (
          <>
            <a
              href="/guides/"
              aria-label="全部攻略"
              className="flex min-h-11 items-center rounded-full px-3 text-muted transition-colors duration-150 hover:bg-surface-hi hover:text-bright sm:min-h-0 sm:py-2.5"
            >
              <Book size={14} />
            </a>
            <a
              href="/meta/"
              aria-label="特征反查"
              className="flex min-h-11 items-center rounded-full px-3 text-muted transition-colors duration-150 hover:bg-surface-hi hover:text-bright sm:min-h-0 sm:py-2.5"
            >
              <Grid size={14} />
            </a>
            <a
              href="/quiz/"
              aria-label="猜国家"
              className="flex min-h-11 items-center rounded-full px-3 text-muted transition-colors duration-150 hover:bg-surface-hi hover:text-bright sm:min-h-0 sm:py-2.5"
            >
              <Target size={14} />
            </a>
            <button
              onClick={() => setSearching(true)}
              aria-label="搜索地区、特征或专题"
              className="flex min-h-11 items-center rounded-full px-3 text-muted transition-colors duration-150 hover:bg-surface-hi hover:text-bright sm:min-h-0 sm:py-2.5"
            >
              <Search size={14} />
            </button>
          </>
        )}
      </div>

      {/* 底部唯一的控件条：只剩 3D/2D 切换，再带上筛选胶囊。
          之前这条 pill 里塞了 3D/2D + 全部攻略 + 特征反查 + 猜国家 + 搜索，
          字一多 pill 就过 400px；现在 3D/2D 单独占这条位置，pill 在 390 屏
          上只有 100 多 px，居中放得开，余白也好看。

          筛选胶囊贴在 3D/2D 上方：进/退筛选态就把这条消息带出来，不另占
          一行；分省模式时切投影没意义，把 3D/2D 换成「返回世界地图」。 */}
      <div
        className={`pointer-events-none fixed ${SAFE_BOTTOM} left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2`}
      >
        {/* 筛选态的说明就一行，贴在控件条上方。搜索展开时收起：结果面板浮在同一片
            位置上，两个都在会叠住。容器是 bottom 锚定的，多这一行不会把控件条顶走。 */}
        {feat && !searching && (
          <div
            data-feat-chip={feat.dim.id}
            data-feat-v={feat.v ?? undefined}
            className="pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-xs shadow-[var(--shadow-lift)]"
          >
            {/* 筛到取值时两级都写出来：光写「靠左行驶」看不出是哪个维度下的，
                光写「行驶方向」又不像只亮了一半 */}
            <span className="truncate text-bright">
              {feat.dim.name}
              {feat.v && ` · ${feat.v}`}
            </span>
            <span data-feat-n className="shrink-0 tabular-nums text-muted">
              {feat.regions.length} 个地区
            </span>
            {/* 数据里有、这版边界里没有独立面要素的（留尼汪、马提尼克、直布罗陀、
                圣诞岛）点不亮。少亮几个就说少亮几个，不能让人数着屏幕上的颜色对不上账 */}
            {geoCodes && feat.regions.filter((c) => geoCodes.has(c)).length < feat.regions.length && (
              <span
                data-feat-onmap
                title="其余几个在这版 50m 边界里没有独立面要素（留尼汪、马提尼克这类），地图上画不出来"
                className="shrink-0 tabular-nums text-faint"
              >
                地图上 {feat.regions.filter((c) => geoCodes.has(c)).length}
              </span>
            )}
            <a
              href={`/meta/?d=${feat.dim.id}${feat.v ? `&v=${encodeURIComponent(feat.v)}` : ''}`}
              className="shrink-0 text-mint transition-colors hover:text-bright"
            >
              看证据
            </a>
            <button
              data-feat-clear
              onClick={() => applyFeat(null)}
              aria-label="退出特征筛选"
              className="-mr-1 flex shrink-0 items-center rounded-full px-1.5 py-1 text-muted transition-colors hover:text-bright"
            >
              <Close size={12} />
            </button>
          </div>
        )}

        <div className="pointer-events-auto flex items-center rounded-full bg-surface p-1 shadow-[var(--shadow-lift)]">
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
