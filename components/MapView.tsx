'use client';

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Map as MLMap,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { FeatureCollection } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';

// v6 的 worker 地址依赖 import.meta.url，经打包后失效（样式永远加载不完）。
// 显式指向 public/vendor/ 下的拷贝（见 scripts/copy-maplibre-worker.mjs）。
setWorkerUrl('/vendor/maplibre-gl-worker.mjs');

export interface RegionSel {
  kind: 'country' | 'province';
  code: string; // ISO alpha-2 或 adcode
  name: string;
}

export interface MapViewHandle {
  clearSelection: () => void;
  drillChina: () => void;
  exitChina: () => void;
  setProjection: (p: 'globe' | 'mercator') => void;
}

interface Props {
  mode: 'world' | 'cn';
  onSelect: (sel: RegionSel | null) => void;
}

/** 交互后暂停自转的时长。太短会跟用户抢镜头，太长就等于没有自转 */
const IDLE_RESUME_MS = 8000;
/** 命中容差：正点没打中时再按这个半径扩框重查一次，手机上才点得中小国家 */
const HIT_SLOP = 8;

const C = {
  ocean: '#0c1a2e',
  land: '#1b2a3d',
  hover: '#3a6d97',
  selected: '#5aa0d8',
  line: '#31445c',
  nineDash: '#7bb0dc', // 南海断续线：国界级符号，比省界/国界都亮，海面上必须一眼可辨
  accent: '#5cc8ff',
  space: '#05080f',
};

// 攻略覆盖热力色阶：收录越多，陆地越亮、越偏电光青（0 篇即暗陆地色）。
// hover / selected 优先级最高。
const heatFill = (countProp = 'guideCount') =>
  [
    'case',
    ['boolean', ['feature-state', 'selected'], false], C.selected,
    ['boolean', ['feature-state', 'hover'], false], C.hover,
    [
      'interpolate',
      ['linear'],
      ['coalesce', ['get', countProp], 0],
      0, C.land,
      1, '#294c62',
      2, '#2f6478',
      4, '#37879b',
      7, '#43a6bd',
      10, '#58cfe0',
    ],
  ] as unknown as string;

// 国界发光：hover / selected 时沿边描一圈青色辉光；selected 的透明度由 RAF 做呼吸。
const glowOpacity = (selVal: number) =>
  [
    'case',
    ['boolean', ['feature-state', 'selected'], false], selVal,
    ['boolean', ['feature-state', 'hover'], false], 0.5,
    0,
  ] as unknown as number;

// 国界描边随攻略数微微提亮，给“有内容”的地区一点存在感
const lineColor = (countProp = 'guideCount') =>
  [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', countProp], 0],
    0, C.line,
    3, '#3d5f7e',
    10, '#4f83a6',
  ] as unknown as string;

const SKY = {
  'sky-color': '#0a1c34',
  'sky-horizon-blend': 0.55,
  'horizon-color': '#1f5a8a',
  'horizon-fog-blend': 0.55,
  'fog-color': '#0a1526',
  'fog-ground-blend': 0.85,
  'atmosphere-blend': [
    'interpolate', ['linear'], ['zoom'], 0, 0.75, 5, 0.25, 8, 0,
  ] as unknown as number,
};

/**
 * 命中检测：先按正点查，没打中再扩到 ±HIT_SLOP 的方框重查一次。
 * 两段式而不是直接扩框，是为了不牺牲精度——正点打中时结果和以前完全一样，
 * 只有落空（手机上点摩纳哥、马耳他这种一两像素的国家）时才吃这份容差。
 */
function hitTest(map: MLMap, pt: { x: number; y: number }) {
  const layers = { layers: ['china-fill', 'countries-fill'] };
  const exact = map.queryRenderedFeatures([pt.x, pt.y], layers)[0];
  if (exact) return exact;
  return map.queryRenderedFeatures(
    [
      [pt.x - HIT_SLOP, pt.y - HIT_SLOP],
      [pt.x + HIT_SLOP, pt.y + HIT_SLOP],
    ],
    layers,
  )[0];
}

// 国界源的初始占位。真实数据是 TopoJSON，需到端后 feature() 展开再灌进来
// （见下方 useEffect），故这里不能直接写 URL。
const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };
type CountriesTopology = Topology<{
  countries: GeometryCollection<{ [k: string]: unknown }>;
}>;

const style: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
  sources: {
    countries: { type: 'geojson', data: EMPTY_FC },
    china: { type: 'geojson', data: '/geo/china-provinces.geojson', promoteId: 'adcode' },
    // 标注专用单点源（构建期每要素一个锚点，避免 MultiPolygon 重复标签）
    'country-pts': { type: 'geojson', data: '/geo/countries-labels.geojson' },
    'china-pts': { type: 'geojson', data: '/geo/china-labels.geojson' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': C.ocean } },
    {
      id: 'countries-fill',
      type: 'fill',
      source: 'countries',
      paint: { 'fill-color': heatFill() },
    },
    {
      id: 'countries-glow',
      type: 'line',
      source: 'countries',
      paint: {
        'line-color': C.accent,
        'line-blur': 3,
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.5, 5, 3.5],
        'line-opacity': glowOpacity(0.85),
      },
    },
    {
      id: 'countries-line',
      type: 'line',
      source: 'countries',
      paint: { 'line-color': lineColor(), 'line-width': 0.6 },
    },
    // 中国整体用 DataV 数据覆盖绘制（含台湾省与南海诸岛，合规边界）
    {
      id: 'china-fill',
      type: 'fill',
      source: 'china',
      filter: ['!', ['get', 'isNineDash']],
      paint: { 'fill-color': heatFill() },
    },
    {
      id: 'china-glow',
      type: 'line',
      source: 'china',
      filter: ['!', ['get', 'isNineDash']],
      paint: {
        'line-color': C.accent,
        'line-blur': 3,
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 1.5, 5, 3.5],
        'line-opacity': glowOpacity(0.85),
      },
    },
    {
      id: 'china-line',
      type: 'line',
      source: 'china',
      filter: ['!', ['get', 'isNineDash']],
      paint: {
        'line-color': lineColor(),
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.3, 5, 1],
      },
    },
    // ── 南海断续线（九段线）──
    // 它是国界级符号，必须在任何视图下都看得见。DataV 把每一段画成细长闭合面，
    // 所以既填充（高缩放下才是实心短划，只描边会成空心圈）又描边（低缩放下面
    // 退化成亚像素，靠线宽下限撑住）。原先它混在 china-line 里，拿的是省界色
    // #31445c + 0.3px，在 #0c1a2e 的海面上等于没画。
    {
      id: 'nine-dash-glow',
      type: 'line',
      source: 'china',
      filter: ['get', 'isNineDash'],
      paint: {
        'line-color': C.accent,
        'line-blur': 4,
        'line-width': ['interpolate', ['linear'], ['zoom'], 0, 3, 3, 5, 6, 8],
        'line-opacity': 0.22,
      },
    },
    {
      id: 'nine-dash-fill',
      type: 'fill',
      source: 'china',
      filter: ['get', 'isNineDash'],
      paint: { 'fill-color': C.nineDash },
    },
    {
      id: 'nine-dash-line',
      type: 'line',
      source: 'china',
      filter: ['get', 'isNineDash'],
      paint: {
        'line-color': C.nineDash,
        // 低缩放下各段都退化成亚像素细面，整条线全靠这个描边撑着（尤其 119°E
        // 那段只有 0.02° 宽，比邻段窄一个量级），所以下限给足
        'line-width': ['interpolate', ['linear'], ['zoom'], 0, 1.4, 2, 1.8, 5, 2.4, 8, 3.2],
      },
    },
    // ── 中文标注：CJK 由 localIdeographFontFamily 本地渲染，随缩放渐显 ──
    {
      id: 'country-labels',
      type: 'symbol',
      source: 'country-pts',
      layout: {
        'text-field': ['get', 'nameZh'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1.2, 9, 3, 13, 6, 17],
        'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'guideCount'], 0]],
        'text-max-width': 6,
        'text-padding': 6,
      },
      paint: {
        'text-color': '#dbe7f5',
        'text-halo-color': '#081320',
        'text-halo-width': 1.3,
        'text-halo-blur': 0.6,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 1.1, 0, 1.9, 0.92],
      },
    },
    {
      id: 'china-labels',
      type: 'symbol',
      source: 'china-pts',
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2.8, 10, 5, 15],
        'text-padding': 4,
      },
      paint: {
        'text-color': '#e6eef8',
        'text-halo-color': '#081320',
        'text-halo-width': 1.2,
        // 进入分省模式（放大到中国）才浮现，世界视角不打扰
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 2.6, 0, 3.4, 1],
      },
    },
  ],
};

const MapView = forwardRef<MapViewHandle, Props>(function MapView(
  { mode, onSelect },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const modeRef = useRef(mode);
  const hoverRef = useRef<{ source: string; id: string | number } | null>(null);
  const selRef = useRef<{ source: string; id: string | number } | null>(null);
  // 最后一次人为操作的时间戳。原先这里是个 boolean，一旦置 true 就再也不会翻回来，
  // 而「点一个国家看攻略」正好触发 mousedown——于是用户点完第一下，自转就永远没了
  const lastInteractRef = useRef(0);
  const [hoverName, setHoverName] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  modeRef.current = mode;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new MLMap({
      container: containerRef.current,
      style,
      center: [105, 25],
      zoom: 1.6,
      minZoom: 0.8,
      maxZoom: 9,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
      // CJK 字形本地渲染（无需从 glyphs 服务器下载中文），标注全是中文即零外部字体请求
      localIdeographFontFamily:
        "'PingFang SC','Noto Sans CJK SC','Microsoft YaHei',sans-serif",
    });
    mapRef.current = map;
    // 容器尺寸可能在样式就绪后才稳定，主动补一次 resize
    requestAnimationFrame(() => map.resize());
    map.once('load', () => map.resize());
    map.on('error', (e) => console.error('map error:', e.error?.message ?? e));
    if (process.env.NODE_ENV !== 'production') {
      (window as unknown as { __map?: MLMap }).__map = map;
    }

    map.on('style.load', () => {
      // 大气层与太空色（sky 属性对 globe 生效；失败不致命）
      try {
        map.setSky({ ...SKY });
      } catch (e) {
        console.warn('setSky unsupported', e);
      }
    });

    // ── 国界数据：TopoJSON 到端后展开 ──────────────────────────────
    // 50m 精度下等价 GeoJSON gzip 后 551KB，TopoJSON 只要 227KB（共享 arc，
    // 每条国界只存一份）。unwrap / 极环闭合 / 属性注入都已在构建期烘焙进去，
    // 这里只需一次 feature()。与样式和 worker 初始化并行拉取，不阻塞地图创建。
    let disposed = false;
    const styleReady = new Promise<void>((resolve) => {
      if (map.isStyleLoaded()) resolve();
      else map.once('style.load', () => resolve());
    });
    Promise.all([
      fetch('/geo/countries.topo.json').then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<CountriesTopology>;
      }),
      styleReady,
    ])
      .then(([topo]) => {
        if (disposed) return;
        const fc = feature(topo, topo.objects.countries) as FeatureCollection;
        (map.getSource('countries') as GeoJSONSource | undefined)?.setData(fc);
      })
      .catch((e) => console.error('国界数据加载失败:', e));

    const setHover = (source: string, id: string | number | undefined, name?: string) => {
      if (hoverRef.current) {
        map.setFeatureState(
          { source: hoverRef.current.source, id: hoverRef.current.id },
          { hover: false },
        );
        hoverRef.current = null;
      }
      if (id !== undefined && id !== null && source) {
        map.setFeatureState({ source, id }, { hover: true });
        hoverRef.current = { source, id };
      }
      if (name) {
        setHoverName(name);
        map.getCanvas().style.cursor = 'pointer';
      } else {
        setHoverName(null);
        map.getCanvas().style.cursor = '';
      }
    };

    // 触屏上 maplibre 会把 tap 合成一次 mousemove，于是手指点哪儿哪儿冒出个跟随
    // tooltip，还赖着不走。只有真有悬停能力的设备才挂这套。
    if (window.matchMedia('(hover: hover)').matches) {
      map.on('mousemove', (e: MapMouseEvent) => {
        setPos({ x: e.point.x, y: e.point.y });
        const f = hitTest(map, e.point);
        if (!f) return setHover('', undefined);
        if (f.layer.id === 'china-fill') {
          if (modeRef.current === 'cn') {
            setHover('china', f.id as string, f.properties.name as string);
          } else {
            // 世界模式下中国按整体交互：不点亮光标下的单省，只给提示与手型
            setHover('', undefined, '中国');
          }
        } else {
          const name = (f.properties.nameZh as string) || (f.properties.nameEn as string);
          setHover('countries', f.id as number, name);
        }
      });

      // 指针离开画布（移入覆盖层按钮或窗口外）时清掉悬停高亮与 tooltip
      map.on('mouseout', () => setHover('', undefined));
    }

    const select = (source: string, id: string | number | undefined) => {
      if (selRef.current) {
        map.setFeatureState(
          { source: selRef.current.source, id: selRef.current.id },
          { selected: false },
        );
        selRef.current = null;
      }
      if (id !== undefined && id !== null) {
        map.setFeatureState({ source, id }, { selected: true });
        selRef.current = { source, id };
      }
    };

    map.on('click', (e: MapMouseEvent) => {
      const f = hitTest(map, e.point);
      if (!f) {
        select('', undefined);
        onSelect(null);
        return;
      }
      if (f.layer.id === 'china-fill') {
        if (modeRef.current === 'cn') {
          select('china', f.id as string);
          onSelect({
            kind: 'province',
            code: String(f.properties.adcode),
            name: f.properties.name as string,
          });
        } else {
          select('china', undefined); // 世界模式下选中中国不高亮单省
          onSelect({ kind: 'country', code: 'CN', name: '中国' });
        }
        return;
      }
      const iso = (f.properties.overrideIso as string) || (f.properties.iso2 as string);
      if (!iso) return; // 无 ISO 码的争议地区（科索沃等）：不响应，也不误关已打开的抽屉
      if (iso === 'CN') {
        select('countries', undefined);
        onSelect({ kind: 'country', code: 'CN', name: '中国' });
        return;
      }
      select('countries', f.id as number);
      onSelect({
        kind: 'country',
        code: iso,
        name: (f.properties.nameZh as string) || (f.properties.nameEn as string),
      });
    });

    // 交互后暂停自转，闲置够久自己恢复。自转本身只调 setCenter，触发的是 move，
    // 不会走到这几个监听里，所以不存在自锁。
    const pauseRotate = () => {
      lastInteractRef.current = performance.now();
    };
    map.on('mousedown', pauseRotate);
    map.on('wheel', pauseRotate);
    map.on('touchstart', pauseRotate);
    const stillMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0;
    let lastPulse = 0;
    const rotate = () => {
      const now = performance.now();
      if (
        modeRef.current === 'world' &&
        !selRef.current && // 抽屉开着不转，否则刚选中的国家会自己飘出视野
        now - lastInteractRef.current > IDLE_RESUME_MS &&
        !stillMotion.matches
      ) {
        const c = map.getCenter();
        map.setCenter([c.lng + 0.012, c.lat]); // ≈0.72°/s，绕一圈约 8 分钟
      }
      // 选中区域的边界辉光做缓慢呼吸（约 60ms 一跳，节流避免逐帧重编译表达式）
      if (selRef.current && now - lastPulse > 60) {
        lastPulse = now;
        const p = 0.4 + 0.45 * (0.5 + 0.5 * Math.sin(now / 650));
        map.setPaintProperty('countries-glow', 'line-opacity', glowOpacity(p));
        map.setPaintProperty('china-glow', 'line-opacity', glowOpacity(p));
      }
      raf = requestAnimationFrame(rotate);
    };
    // 直接起 rAF，不等 map 'load'。
    // 这才是「自转没了」的真凶：'load' 要求首帧「视觉完整」，而样式里挂着
    // glyphs: fonts.openmaptiles.org——那台字体服务器一慢/一挂，事件就永远不来，
    // 循环压根没启动过（连带选中辉光的呼吸、当年那个坐标 HUD 也一直是死的）。
    // 循环里只用 getCenter/setCenter，样式没就绪也安全；setPaintProperty 那支
    // 要选中了才走，那时图层早在了。
    raf = requestAnimationFrame(rotate);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    clearSelection() {
      const map = mapRef.current;
      if (!map || !selRef.current) return;
      map.setFeatureState(
        { source: selRef.current.source, id: selRef.current.id },
        { selected: false },
      );
      selRef.current = null;
    },
    drillChina() {
      // 只是把闲置计时器推后，不再永久落锁——退回世界模式后自转还得能起来
      lastInteractRef.current = performance.now();
      mapRef.current?.flyTo({ center: [104.5, 36], zoom: 3.4, duration: 1600 });
    },
    exitChina() {
      lastInteractRef.current = performance.now();
      mapRef.current?.flyTo({ center: [105, 25], zoom: 1.6, duration: 1400 });
    },
    setProjection(p) {
      try {
        const map = mapRef.current;
        if (!map) return;
        map.setProjection({ type: p });
        // 大气效果只适合球面，2D 下会画出横向条带瑕疵
        map.setSky(
          p === 'globe'
            ? { ...SKY }
            : { ...SKY, 'atmosphere-blend': 0, 'fog-ground-blend': 0, 'horizon-fog-blend': 0 },
        );
      } catch (e) {
        console.warn('setProjection failed', e);
      }
    },
  }));

  return (
    <div className="absolute inset-0">
      {/* maplibre 会把容器改成 position:relative，不能依赖 inset-0，必须显式撑满 */}
      <div ref={containerRef} className="h-full w-full" />
      {hoverName && (
        <div
          className="panel-glass pointer-events-none absolute z-20 rounded-lg px-3 py-1.5 text-sm text-bright"
          style={{ left: pos.x + 14, top: pos.y + 14 }}
        >
          {hoverName}
        </div>
      )}
    </div>
  );
});

export default MapView;
