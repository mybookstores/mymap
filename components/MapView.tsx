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
import { useTheme } from '@/components/ThemeProvider';
import type { MapTheme } from '@/lib/theme';

// v6 的 worker 地址依赖 import.meta.url，经打包后失效（样式永远加载不完）。
// 显式指向 public/vendor/ 下的拷贝（见 scripts/copy-maplibre-worker.mjs）。
setWorkerUrl('/vendor/maplibre-gl-worker.mjs');

export interface RegionSel {
  kind: 'country' | 'province';
  code: string; // ISO alpha-2 或 adcode
  name: string;
}

/** 一个「有攻略的地区」：搜索的条目，同时也是巡览辉光的候选 */
export interface RegionPin {
  kind: 'country' | 'province';
  /** ISO alpha-2 或 adcode */
  code: string;
  /** guides-index 里的正式名（印度尼西亚） */
  name: string;
  /** 地图标注上的短名（印尼）。两个都能搜到 */
  alias?: string;
  count: number;
  /** 7 个有攻略但 50m 边界里没有独立面要素的地区没有坐标（RE/GI/SJ/MQ/UM/CX/CC） */
  lngLat?: [number, number];
}

/** 标注点位：国名一份、中国分省一份。首页拉，地图用，同一份对象 */
export interface MapLabels {
  country: FeatureCollection | null;
  china: FeatureCollection | null;
}

export interface MapViewHandle {
  clearSelection: () => void;
  drillChina: () => void;
  exitChina: () => void;
  setProjection: (p: 'globe' | 'mercator') => void;
  focusRegion: (r: Pick<RegionPin, 'kind' | 'code' | 'lngLat'>) => void;
  /**
   * 特征筛选态：命中的地区点亮、其余退回基准陆地色、只报命中者的国名。
   * 传 null 退出，一切回到攻略热力图。地区码是 ISO2 或省份 adcode。
   */
  highlight: (codes: string[] | null) => void;
}

interface Props {
  mode: 'world' | 'cn';
  onSelect: (sel: RegionSel | null) => void;
  /** 只用来挑巡览辉光的目标；搜索本身在 page.tsx 里 */
  pins?: RegionPin[];
  /**
   * 两个标注 geojson 的点位。首页为了搜索和飞行本来就要拉这两份，地图的标注源
   * 就吃它同一份，不再自己请求一次（理由写在 makeStyle 里那两个空源上）。
   * 到得比地图早或晚都行，pushLabels 两头都接得住。
   */
  labels?: MapLabels | null;
  /**
   * 抽屉是否开着。不能靠内部的 selRef 推断：点中国走的是
   * select('countries', undefined)——那版轮廓无九段线，不设选中态是刻意的——
   * 于是 selRef 留在 null，MapView 就以为没人在读攻略，自转和巡览辉光照跑。
   * 原先 8 秒的恢复延迟正好盖住了这个洞，收到 1 秒就露出来了。
   */
  drawerOpen?: boolean;
  /**
   * maplibre 实例已创建（不是样式/数据就绪，那两件 focusRegion 内部自己等）。
   * 深链必须等这一拍：本组件是 dynamic(ssr:false) 加载的，句柄出现得比
   * guides-index.json 到手晚，早调进来会被 mapRef.current?. 静静吞掉。
   * 从实例创建那个 effect 里发出，所以收到它时 ref 早已挂好（commit 先于 effect）。
   */
  onReady?: () => void;
}

/**
 * 交互后暂停自转的时长。
 * 原先 8s：一次触控板轻扫（算 wheel）就让地球停 8 秒，看着像「有时候有动画有时候没有」。
 * 收到 1s 后必须把拖拽也算作交互（见下面 pauseRotate 挂的那串事件）——
 * 否则拖超过 1 秒，自转就会在手指还按着的时候接管，跟人抢方向盘。
 */
const IDLE_RESUME_MS = 1000;
/** 命中容差：正点没打中时再按这个半径扩框重查一次，手机上才点得中小国家 */
const HIT_SLOP = 8;
/** 巡览辉光只点篇数够多的，免得整个自转过程一路乱闪 */
const HINT_MIN_GUIDES = 3;
/** 挑目标不必逐帧，半秒一次足够跟上 0.72°/s 的自转 */
const HINT_PICK_MS = 500;

// 攻略覆盖热力色阶：收录越多陆地越深/越亮（0 篇即基准陆地色），
// 五档与 lib/theme.ts 里的 ramp 一一对应。hover / selected 优先级最高。
const heatFill = (t: MapTheme, countProp = 'guideCount') =>
  [
    'case',
    ['boolean', ['feature-state', 'selected'], false], t.selected,
    ['boolean', ['feature-state', 'hover'], false], t.hover,
    [
      'interpolate',
      ['linear'],
      ['coalesce', ['get', countProp], 0],
      0, t.land,
      1, t.ramp[0],
      2, t.ramp[1],
      4, t.ramp[2],
      7, t.ramp[3],
      10, t.ramp[4],
    ],
  ] as unknown as string;

/**
 * 特征筛选态的填色。命中取色阶最深那一档，其余一律退回基准陆地色。
 *
 * 为什么不是「命中的照原样、其余压暗一点」：筛选态下要回答的问题是「谁也有这个
 * 特征」，而热力深浅说的是「收录了几篇攻略」。两套语义叠在同一个色阶上，看到的人
 * 会以为深浅还在说篇数。所以这里干脆二值化，选中/悬停仍然压在最上面——手指底下的
 * 反馈优先于任何环境态。
 */
const matchFill = (t: MapTheme) =>
  [
    'case',
    ['boolean', ['feature-state', 'selected'], false], t.selected,
    ['boolean', ['feature-state', 'hover'], false], t.hover,
    ['boolean', ['feature-state', 'match'], false], t.ramp[4],
    t.land,
  ] as unknown as string;

// 国界发光：hover / selected / hint 时沿边描一圈辉光，透明度由 RAF 做呼吸。
// hint 是闲置自转时的「巡览辉光」——离视野中心最近的那个高攻略国家亮一圈，
// 替代被删掉的密度图例，让地图自己说清楚内容在哪。它排在 hover 之后：
// 手指底下的反馈永远优先于环境提示。默认 0 是给初始样式和 repaint() 用的，
// 那两处不知道当前该亮多少，等 RAF 下一跳（≤60ms）写进来。
const glowOpacity = (selVal: number, hintVal = 0) =>
  [
    'case',
    ['boolean', ['feature-state', 'selected'], false], selVal,
    ['boolean', ['feature-state', 'hover'], false], 0.5,
    ['boolean', ['feature-state', 'hint'], false], hintVal,
    0,
  ] as unknown as number;

/** 两点球面夹角（度）。只用来比远近，不需要真实距离 */
const angDist = (a: [number, number], b: [number, number]) => {
  const R = Math.PI / 180;
  const c =
    Math.sin(a[1] * R) * Math.sin(b[1] * R) +
    Math.cos(a[1] * R) * Math.cos(b[1] * R) * Math.cos((a[0] - b[0]) * R);
  return Math.acos(Math.min(1, Math.max(-1, c))) / R;
};

// 国界描边随攻略数微微提亮，给“有内容”的地区一点存在感
const lineColor = (t: MapTheme, countProp = 'guideCount') =>
  [
    'interpolate',
    ['linear'],
    ['coalesce', ['get', countProp], 0],
    0, t.line,
    3, t.lineMid,
    10, t.lineHi,
  ] as unknown as string;

const sky = (t: MapTheme, projection: 'globe' | 'mercator') => {
  const s = {
    'sky-color': t.sky,
    'sky-horizon-blend': 0.55,
    'horizon-color': t.horizon,
    'horizon-fog-blend': 0.55,
    'fog-color': t.fog,
    'fog-ground-blend': 0.85,
    // 强度由主题给（暖色系必须压低，否则球缘一圈绿，见 lib/theme.ts 的注释）；
    // 递减形状固定：贴近地面时大气就该退场，否则分省视图上像蒙了层灰
    'atmosphere-blend': [
      'interpolate', ['linear'], ['zoom'],
      0, t.atmosphere,
      5, t.atmosphere / 3,
      8, 0,
    ] as unknown as number,
  };
  // 大气效果只适合球面，2D 下会画出横向条带瑕疵
  return projection === 'globe'
    ? s
    : { ...s, 'atmosphere-blend': 0, 'fog-ground-blend': 0, 'horizon-fog-blend': 0 };
};

/**
 * 国名的常态透明度：有攻略的国家在世界视角就报出名字（0.9→1.4 淡入，默认 zoom 1.6
 * 已经满），没攻略的要放大到 2.2 才开始浮现，且只到 0.62。这就是被删掉的「攻略密度
 * 图例」的替代品：不再用一块色卡解释深浅代表什么，地图直接把有内容的地方念出来。
 * 碰撞时谁赢由 symbol-sort-key（-guideCount）决定，两者配套。
 *
 * 写法上必须是「外层一个 zoom interpolate + 各档取值再按数据分支」，不能写成
 * ['case', 有攻略, interpolate(zoom), interpolate(zoom)]：一个表达式里只允许出现
 * 一个 zoom 子表达式，两个会被样式校验整体驳回，连带整张样式加载失败
 * （错误信息是 layers[10].paint.text-opacity）。
 */
const LABEL_OPACITY = [
  'interpolate',
  ['linear'],
  ['zoom'],
  0.9, 0,
  1.4, ['case', ['>', ['coalesce', ['get', 'guideCount'], 0], 0], 0.95, 0],
  2.2, ['case', ['>', ['coalesce', ['get', 'guideCount'], 0], 0], 0.95, 0],
  3.0, ['case', ['>', ['coalesce', ['get', 'guideCount'], 0], 0], 0.95, 0.62],
] as unknown as number;

/**
 * 筛选态的国名透明度：不再按攻略数分档。命中「木杆」的 84 个地区里有一半没有攻略，
 * 拿常态那支表达式去画，它们的名字会被压成 0——筛选结果里最该被念出来的恰恰是
 * 这些还没写攻略的国家。谁出现由 setFilter 决定，这里只管淡入。
 */
const MATCH_LABEL_OPACITY = [
  'interpolate', ['linear'], ['zoom'], 0.9, 0, 1.4, 0.95,
] as unknown as number;

/**
 * 筛选态的落地处：填色二值化 + 只留命中者的国名。传 null 即恢复常态。
 *
 * 国名这一层不能走 feature-state：标注用的是单点源（country-pts），构建期只写了
 * 属性、没写要素 id，setFeatureState 在那儿是空转。所以按属性 setFilter，
 * 顺带把 opacity 换成不看 guideCount 的那支。
 */
function paintMatch(map: MLMap, t: MapTheme, codes: string[] | null) {
  for (const id of ['countries-fill', 'china-fill'])
    if (map.getLayer(id))
      map.setPaintProperty(id, 'fill-color', codes ? matchFill(t) : heatFill(t));
  if (!map.getLayer('country-labels')) return;
  map.setFilter('country-labels', codes ? ['in', ['get', 'iso2'], ['literal', codes]] : null);
  map.setPaintProperty(
    'country-labels',
    'text-opacity',
    codes ? MATCH_LABEL_OPACITY : LABEL_OPACITY,
  );
}

/**
 * 主题切换时逐个改 paint 属性，而不是 setStyle 重建——重建会丢掉 feature-state
 * （选中/悬停高亮）、丢掉已灌进 countries 源的 TopoJSON，还会闪一帧空地图。
 *
 * `codes` 是当前筛选态。少了它就是个真 bug：筛选着切主题，填色会被换回热力图，
 * 命中的地区当场消失在一片同色的陆地里，而 feature-state 明明还在。
 */
function repaint(
  map: MLMap,
  t: MapTheme,
  projection: 'globe' | 'mercator',
  codes: string[] | null,
) {
  // setPaintProperty 的第二参是 keyof AllPaintProperties（各图层类型的联合），
  // 图层 id 在这儿是运行期字符串，静态对不上，只能在这一处收口断言
  const set = (layer: string, prop: string, val: string) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, prop as 'fill-color', val);
  };
  set('bg', 'background-color', t.ocean);
  paintMatch(map, t, codes); // 填色（含筛选态的二值化）都在它里面
  for (const id of ['countries-line', 'china-line']) set(id, 'line-color', lineColor(t));
  for (const id of ['countries-glow', 'china-glow', 'nine-dash-glow'])
    set(id, 'line-color', t.glow);
  set('nine-dash-fill', 'fill-color', t.nineDash);
  set('nine-dash-line', 'line-color', t.nineDash);
  for (const id of ['country-labels', 'china-labels']) {
    set(id, 'text-color', t.label);
    set(id, 'text-halo-color', t.labelHalo);
  }
  try {
    map.setSky(sky(t, projection));
  } catch {
    // 老显卡上 sky 不受支持，配色其余部分照常生效
  }
}

/**
 * 命中检测：先按正点查，没打中再扩到 ±HIT_SLOP 的方框重查一次。
 * 两段式而不是直接扩框，是为了不牺牲精度——正点打中时结果和以前完全一样，
 * 只有落空（手机上点摩纳哥、马耳他这种一两像素的国家）时才吃这份容差。
 *
 * 开头那道往返投影是必需的：globe 投影下地球之外的太空也能 unproject 出一个
 * 真经纬度（1440×900、中心 116°E 时，左上角 (60,60) → 21.9°E/31.7°N，正好落在
 * 利比亚境内），而 queryRenderedFeatures 是在源坐标里判定的，于是「点一下太空」
 * 会开出一个 90° 开外国家的抽屉，光标在太空里划过也会点亮它。
 * project(unproject(pt)) 把两类点分得很干净：球面上 0px，刚出边缘 10~30px，
 * 画面四角 160~537px。放过 HIT_SLOP 以内的，等于边缘外一两像素仍算点中，
 * 与下面那份容差同一个尺度。mercator 下往返恒等，这段是空转。
 */
function hitTest(map: MLMap, pt: { x: number; y: number }) {
  const back = map.project(map.unproject([pt.x, pt.y]));
  if (Math.hypot(back.x - pt.x, back.y - pt.y) > HIT_SLOP) return undefined;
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

// 样式里**故意没有** glyphs。maplibre 的 GlyphManager 第一句判断就是
// `if (!this.url || charUsesLocalIdeographFontFamily(id))` → 走本地 TinySDF，
// 也就是说：不给字形服务器地址，所有字形一律在浏览器里画，零网络请求。
//
// 原先这里挂着 fonts.openmaptiles.org。全站 271 个标注只有一个非汉字字符
// （圣赫勒拿…特里斯坦-达库尼亚 里的 ASCII 连字符），却足以让 maplibre 去拉
// 0-255 那段；而那台服务器在部分网络下解析到 Facebook 的 IP，证书对不上，
// 请求失败——一次失败把整个 symbol 排版卡死，237 个国名一个都不显示。
// A/B 对照见 shots/lbl-glyph-{fail,stub}.png。
const makeStyle = (C: MapTheme): StyleSpecification => ({
  version: 8,
  projection: { type: 'globe' },
  sources: {
    countries: { type: 'geojson', data: EMPTY_FC },
    china: { type: 'geojson', data: '/geo/china-provinces.geojson', promoteId: 'adcode' },
    // 标注专用单点源（构建期每要素一个锚点，避免 MultiPolygon 重复标签）。
    // 这里同样是占位：两份点位由首页拉一次再用 labels 传进来（见 pushLabels）。
    //
    // 原先这两行直接写 URL，于是同一个文件有两个请求方——首页要坐标做搜索和飞行，
    // 地图要点位画标注。本地看不出问题（同一台机器，先到的那次几毫秒就完事），
    // 线上 maplibre 那次命中内存缓存，Chromium 会替它再起一个网络请求然后立刻掐掉，
    // devcheck 于是稳定收到两条 net::ERR_ABORTED。标注是照样画出来了，
    // 但让探针学会忽略这种噪声是把耳朵堵上——少发一次请求才是治它。
    'country-pts': { type: 'geojson', data: EMPTY_FC },
    'china-pts': { type: 'geojson', data: EMPTY_FC },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': C.ocean } },
    {
      id: 'countries-fill',
      type: 'fill',
      source: 'countries',
      paint: { 'fill-color': heatFill(C) },
    },
    {
      id: 'countries-glow',
      type: 'line',
      source: 'countries',
      paint: {
        'line-color': C.glow,
        'line-blur': 3,
        'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.5, 5, 3.5],
        'line-opacity': glowOpacity(0.85),
      },
    },
    {
      id: 'countries-line',
      type: 'line',
      source: 'countries',
      paint: { 'line-color': lineColor(C), 'line-width': 0.6 },
    },
    // 中国整体用 DataV 数据覆盖绘制（含台湾省与南海诸岛，合规边界）
    {
      id: 'china-fill',
      type: 'fill',
      source: 'china',
      filter: ['!', ['get', 'isNineDash']],
      paint: { 'fill-color': heatFill(C) },
    },
    {
      id: 'china-glow',
      type: 'line',
      source: 'china',
      filter: ['!', ['get', 'isNineDash']],
      paint: {
        'line-color': C.glow,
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
        'line-color': lineColor(C),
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
        'line-color': C.glow,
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
    // ── 中文标注 ──────────────────────────────────────────────────
    // 两层都不写 text-font，用 style-spec 的默认字体栈。这不是省事：
    // GlyphManager 里 `usesLocalIdeographFontFamily = stack === defaultStack && …`，
    // 一旦自定义了栈名（这儿原先写的是 'Noto Sans Regular'），条件不成立，
    // localIdeographFontFamily 那串 PingFang SC 就永远轮不上，中文实际是拿一个
    // 不存在的字体名交给浏览器兜底画的——macOS 上碰巧还行，别的平台看运气。
    {
      id: 'country-labels',
      type: 'symbol',
      source: 'country-pts',
      layout: {
        'text-field': ['get', 'nameZh'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 1.2, 10, 3, 13, 6, 17],
        'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'guideCount'], 0]],
        'text-max-width': 6,
        'text-padding': 6,
      },
      paint: {
        'text-color': C.label,
        'text-halo-color': C.labelHalo,
        'text-halo-width': 1.3,
        'text-halo-blur': 0.6,
        // 分档理由与「一个表达式只许一个 zoom」那条约束都在 LABEL_OPACITY 上面。
        // 提成常量是因为筛选态要换掉它、退出时要换回来，两处写死迟早对不上。
        'text-opacity': LABEL_OPACITY,
      },
    },
    {
      id: 'china-labels',
      type: 'symbol',
      source: 'china-pts',
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2.8, 10, 5, 15],
        'text-padding': 4,
      },
      paint: {
        'text-color': C.label,
        'text-halo-color': C.labelHalo,
        'text-halo-width': 1.2,
        // 进入分省模式（放大到中国）才浮现，世界视角不打扰
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 2.6, 0, 3.4, 1],
      },
    },
  ],
});

const MapView = forwardRef<MapViewHandle, Props>(function MapView(
  { mode, onSelect, pins, labels, drawerOpen, onReady },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const modeRef = useRef(mode);
  const hoverRef = useRef<{ source: string; id: string | number } | null>(null);
  const selRef = useRef<{ source: string; id: string | number } | null>(null);
  const hintRef = useRef<string | number | null>(null);
  // ISO2 → 面要素 id。setFeatureState 只认 id，而搜索和巡览辉光手上只有 ISO 码。
  // countries 源没有 promoteId（构建期已保证每个要素都带 id），所以得自己建这张表。
  const isoToFidRef = useRef(new Map<string, string | number>());
  // 「样式已就绪 + 国界数据已落地」的那一拍。深链（文章页的「在地图上看」）会在这
  // 之前就调 focusRegion，那时点亮所需的东西一个都还没有，见 focusRegion 里的用法。
  const readyRef = useRef<Promise<unknown> | null>(null);
  // 「样式就绪」单独留一份。标注不该挂在 readyRef 上——那个还等着 227KB 的国界
  // TopoJSON，国界挂了标注不该跟着一起没有。
  const styleReadyRef = useRef<Promise<void> | null>(null);
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  /**
   * 把首页拉好的点位灌进两个标注源。数据和样式谁先到都不确定：
   * 数据先到就等 styleReady，样式先到就由下面那个 effect 在数据到手时补一遍。
   */
  const pushLabels = () => {
    const map = mapRef.current;
    const l = labelsRef.current;
    if (!map || !l) return;
    void (styleReadyRef.current ?? Promise.resolve()).then(() => {
      // 这一拍之间可能已经卸载（cleanup 里 map.remove() 后把 mapRef 置空），
      // 往拆掉的地图里 setData 会抛
      if (mapRef.current !== map) return;
      if (l.country) (map.getSource('country-pts') as GeoJSONSource | undefined)?.setData(l.country);
      if (l.china) (map.getSource('china-pts') as GeoJSONSource | undefined)?.setData(l.china);
    });
  };
  useEffect(() => {
    pushLabels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labels]);
  // 当前特征筛选的地区码，null = 常态。换主题时 repaint 要看它，巡览辉光要看它
  const matchRef = useRef<string[] | null>(null);
  /** 已经打上 match 的要素，退出筛选时要逐个摘掉——feature-state 没有「全清」 */
  const matchedRef = useRef<{ source: string; id: string | number }[]>([]);
  // 巡览辉光的候选。中国排除：它被 china-fill 盖着，countries-glow 画的是
  // Natural Earth 那版轮廓（无九段线、无台湾），亮出来是合规问题；
  // 何况首屏本来就居中在它上面，不需要再指一次。
  const hintCandRef = useRef<{ code: string; lngLat: [number, number] }[]>([]);
  hintCandRef.current = (pins ?? [])
    .filter(
      (p): p is RegionPin & { lngLat: [number, number] } =>
        p.kind === 'country' && p.code !== 'CN' && p.count >= HINT_MIN_GUIDES && Boolean(p.lngLat),
    )
    .map((p) => ({ code: p.code, lngLat: p.lngLat }));
  // select() 建在初始化 effect 里（它闭包着 map），而 focusRegion 挂在 handle 上，
  // 两边够不着，用这个 ref 递一手
  const selectRef = useRef<((source: string, id: string | number | undefined) => void) | null>(
    null,
  );
  // 最后一次人为操作的时间戳。原先这里是个 boolean，一旦置 true 就再也不会翻回来，
  // 而「点一个国家看攻略」正好触发 mousedown——于是用户点完第一下，自转就永远没了。
  // 真正的初值在建图时种（见 IDLE_RESUME_MS 那段注释），这里的 0 只是占位。
  const lastInteractRef = useRef(0);
  /** 鼠标/手指是否正按着。按住不动时时间戳不会被推后，得靠它兜住 */
  const heldRef = useRef(false);
  const [hoverName, setHoverName] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });

  const mapTheme = useTheme().theme.map;
  // 初始化 effect 的依赖是空数组（地图只建一次），拿不到最新的 theme，走 ref
  const themeRef = useRef(mapTheme);
  themeRef.current = mapTheme;
  const projRef = useRef<'globe' | 'mercator'>('globe');

  modeRef.current = mode;
  const drawerRef = useRef(false);
  drawerRef.current = Boolean(drawerOpen);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new MLMap({
      container: containerRef.current,
      style: makeStyle(themeRef.current),
      center: [105, 25],
      zoom: 1.6,
      minZoom: 0.8,
      maxZoom: 9,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
      // 配合样式里不写 glyphs（见 makeStyle 上方注释）：整张图零外部字体请求，
      // 中文用这里指定的系统字体在 canvas 上现画成 SDF
      localIdeographFontFamily:
        "'PingFang SC','Noto Sans CJK SC','Microsoft YaHei',sans-serif",
    });
    mapRef.current = map;
    // 容器尺寸可能在样式就绪后才稳定，主动补一次 resize
    requestAnimationFrame(() => map.resize());
    map.once('load', () => map.resize());
    map.on('error', (e) => console.error('map error:', e.error?.message ?? e));
    // dev 下常开；生产构建要显式带 ?debug 才挂上——视觉回归脚本跑的是 out/ 里的
    // 静态产物，没这个把手就只能靠截图肉眼比对，验不了「paint 属性真的换了」
    if (process.env.NODE_ENV !== 'production' || location.search.includes('debug')) {
      (window as unknown as { __map?: MLMap }).__map = map;
    }

    map.on('style.load', () => {
      // 大气层与太空色（sky 属性对 globe 生效；失败不致命）
      try {
        map.setSky(sky(themeRef.current, projRef.current));
      } catch (e) {
        console.warn('setSky unsupported', e);
      }
    });

    // ── 国界数据：TopoJSON 到端后展开 ──────────────────────────────
    // 50m 精度下等价 GeoJSON gzip 后 551KB，TopoJSON 只要 227KB（共享 arc，
    // 每条国界只存一份）。unwrap / 极环闭合 / 属性注入都已在构建期烘焙进去，
    // 这里只需一次 feature()。与样式和 worker 初始化并行拉取，不阻塞地图创建。
    let disposed = false;
    // 同上：问图层在不在，别问 isStyleLoaded()。这一处目前碰巧是对的（promise
    // 建在 style.load 之前，once 接得住），但留着同一个错误写法迟早会被抄走
    const styleReady = new Promise<void>((resolve) => {
      if (map.getLayer('bg')) resolve();
      else map.once('style.load', () => resolve());
    });
    styleReadyRef.current = styleReady;
    // 首页的两个 geojson 可能比地图先到手（它们比 227KB 的国界小一个量级），
    // 那时 pushLabels 无处可灌，在这里补一次
    pushLabels();
    readyRef.current = Promise.all([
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
        // 顺手建 ISO2 → id 表。用原始 iso2 而不是 overrideIso：后者只有台湾一处，
        // 拿它建表会让 CN 指到台湾那个要素上去。
        const m = new Map<string, string | number>();
        for (const f of fc.features) {
          const iso = f.properties?.iso2 as string | undefined;
          if (iso && f.id !== undefined && !m.has(iso)) m.set(iso, f.id);
        }
        isoToFidRef.current = m;
      })
      .catch((e) => console.error('国界数据加载失败:', e));

    // 放在 readyRef 建好之后才报「我起来了」：深链听到这一声就会立刻调
    // focusRegion，而它点亮那半步是挂在 readyRef 上的——早报一拍，
    // readyRef 还是 null，`readyRef.current?.then` 又会把它静静吞掉，
    // 就是上面那个 ?. 的翻版。
    onReadyRef.current?.();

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
    selectRef.current = select;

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
    //
    // drag / zoom / rotate / pitch 是后补的：暂停只有 1 秒，而 mousedown 在一次
    // 拖拽里只响一次，光靠它，拖过 1 秒自转就在手指还按着的时候接管了。这几个
    // 事件在整个手势期间持续触发，等于「手没停，计时器就一直被推后」。
    // 它们也会被 flyTo/easeTo 触发（drillChina、搜索飞行），那同样该算「镜头正忙」。
    const pauseRotate = () => {
      lastInteractRef.current = performance.now();
    };
    for (const ev of ['mousedown', 'wheel', 'touchstart', 'drag', 'zoom', 'rotate', 'pitch'] as const)
      map.on(ev, pauseRotate);
    // 按住不动是上面那串事件的盲区：mousedown 只响一次，手停着 drag 也不再来，
    // 于是 1 秒后自转会在按键还没松的时候接管，把地球从光标底下抽走。
    // 松键可能发生在画布外（拖出视口再松），所以监听挂 window 而不是 map。
    const release = () => {
      heldRef.current = false;
      lastInteractRef.current = performance.now();
    };
    const grab = () => {
      heldRef.current = true;
    };
    map.on('mousedown', grab);
    map.on('touchstart', grab);
    window.addEventListener('mouseup', release);
    window.addEventListener('touchend', release);
    window.addEventListener('touchcancel', release);
    // 计时器种在挂载这一刻，而不是留着 useRef(0)。留 0 等于「上次交互发生在页面
    // 时间原点」，首次起转的等待就变成 IDLE_RESUME_MS 减去加载耗时——加载一慢过
    // 这个数，地图一出来就直接转。实测同一份构建挂载在 0.3s 和 1.0s，
    // 首转都固定落在 8035ms，等待被吃掉了 0.7 秒。
    lastInteractRef.current = performance.now();
    const stillMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const setHint = (id: string | number | null) => {
      if (hintRef.current === id) return;
      if (hintRef.current !== null)
        map.setFeatureState({ source: 'countries', id: hintRef.current }, { hint: false });
      hintRef.current = id;
      if (id !== null) map.setFeatureState({ source: 'countries', id }, { hint: true });
    };
    let raf = 0;
    let lastPulse = 0;
    let lastPick = 0;
    const rotate = () => {
      const now = performance.now();
      const idle = !heldRef.current && now - lastInteractRef.current > IDLE_RESUME_MS;
      if (
        modeRef.current === 'world' &&
        !selRef.current && // 抽屉开着不转，否则刚选中的国家会自己飘出视野
        !drawerRef.current && // 中国总览那条路 selRef 是空的，得看抽屉自己
        idle &&
        !stillMotion.matches
      ) {
        const c = map.getCenter();
        map.setCenter([c.lng + 0.012, c.lat]); // ≈0.72°/s，绕一圈约 8 分钟
      }
      // 巡览辉光：自转把世界一个个转过来，这一层只负责在转到的地方标出「这里有内容」。
      // 不新建镜头控制、不跟自转抢方向盘——所以自转那 10 项断言原样成立。
      // 有人在看（未闲置）、抽屉开着、或进了分省模式，都退场。
      // 退场不进节流：它只是几个布尔的与或，而挑目标要算九个球面距离——节流是为后者
      // 设的。原先两支都关在里面，于是「点一下，辉光要等最多半秒才灭」，手感上像没反应。
      // 线上更明显：RAF 被瓦片解析挤稀，实测 400ms 后还亮着（hint.mjs 那条只在线上红）。
      // 筛选态也退场：那时全图已经在用「亮/暗」说命中与否，再插一层会呼吸的辉光，
      // 看的人分不清哪一圈是「命中」哪一圈是「顺路指一下」——两层辉光打架。
      const retire =
        modeRef.current !== 'world' ||
        selRef.current ||
        drawerRef.current ||
        matchRef.current !== null ||
        !idle;
      if (retire) {
        setHint(null);
      } else if (now - lastPick > HINT_PICK_MS) {
        lastPick = now;
        // 永远点最近的那一个，不设距离上限。设过 35°：一圈 8 分钟里有 3 分钟
        // 一个都够不上，只有葡萄牙/美国/菲律宾轮得到，篇数最多的印尼永远不亮，
        // 断断续续看着像坏了。实测最近候选离中心中位 29°、最远 60°，
        // 全程都落在可见半球里（zoom 1.6 大约能看到 ±70°），所以不会点到背面去。
        const c = map.getCenter();
        const here: [number, number] = [c.lng, c.lat];
        let best: string | null = null;
        let bestD = Infinity;
        for (const p of hintCandRef.current) {
          const d = angDist(here, p.lngLat);
          if (d < bestD) {
            bestD = d;
            best = p.code;
          }
        }
        setHint((best && isoToFidRef.current.get(best)) ?? null);
      }
      // 选中区域和巡览目标的边界辉光都做缓慢呼吸（约 60ms 一跳，节流避免逐帧重编译
      // 表达式）。巡览那档在 0.20~0.40 之间摆，比选中的 0.4~0.85 弱一档，不抢戏；
      // reduced-motion 下取固定 0.30——提示还在，只是不动。
      if ((selRef.current || hintRef.current !== null) && now - lastPulse > 60) {
        lastPulse = now;
        const p = 0.4 + 0.45 * (0.5 + 0.5 * Math.sin(now / 650));
        const h = stillMotion.matches ? 0.3 : 0.2 + 0.2 * (0.5 + 0.5 * Math.sin(now / 900));
        map.setPaintProperty('countries-glow', 'line-opacity', glowOpacity(p, h));
        map.setPaintProperty('china-glow', 'line-opacity', glowOpacity(p, h));
      }
      raf = requestAnimationFrame(rotate);
    };
    // 直接起 rAF，不等 map 'load'。
    // 当年「自转没了」就是因为等它：'load' 要求首帧「视觉完整」，而样式里挂着
    // glyphs: fonts.openmaptiles.org——那台字体服务器一慢/一挂，事件就永远不来，
    // 循环压根没启动过（连带选中辉光的呼吸、当年那个坐标 HUD 也一直是死的）。
    // 那个外部依赖现在已经拆掉了，但这里继续不等 'load'：一个只用
    // getCenter/setCenter 的循环，没有任何理由把自己拴在「首帧视觉完整」上。
    // setPaintProperty 那支要选中了才走，那时图层早在了。
    raf = requestAnimationFrame(rotate);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('mouseup', release);
      window.removeEventListener('touchend', release);
      window.removeEventListener('touchcancel', release);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 换主题。首次挂载时这里跑一遍是空转（样式就是拿同一套色建的），
  // 但 ThemeProvider 晚一帧才从 <html data-theme> 校准 id，所以不能省。
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const run = () => repaint(map, mapTheme, projRef.current, matchRef.current);
    // 就绪判定必须问「图层在不在」，不能问 isStyleLoaded()。后者要求所有源都
    // 报完成，而这张图里它在整个会话中恒为 false（跟自转那次是同一个坑：外部
    // glyphs 服务器 + 几个 geojson 源，凑不齐「视觉完整」这个条件）。于是原先
    // 这里永远走 else，而 style.load 早在初始化时就发过了，once 再也不触发
    // ——换主题时 UI 变了、地图一动不动。
    if (map.getLayer('bg')) {
      run();
      return;
    }
    map.once('style.load', run);
    return () => {
      map.off('style.load', run);
    };
  }, [mapTheme]);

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
    /**
     * 搜索选中一个地区：飞过去 + 设选中态。开抽屉由调用方负责（它才知道攻略数据）。
     * 那 7 个在 50m 边界里没有面要素的地区（RE/GI/SJ/MQ/UM/CX/CC）没有坐标，
     * 飞过去也没东西可看、更没有要素能点亮，所以只开抽屉、地图不动。
     */
    focusRegion({ kind, code, lngLat }) {
      const map = mapRef.current;
      if (!map) return;
      // 必须推后闲置计时器：不然飞完 8 秒自转就接管，把刚找到的地方转走
      lastInteractRef.current = performance.now();
      if (!lngLat) return;
      map.flyTo({ center: lngLat, zoom: kind === 'province' ? 5 : 3.2, duration: 1800 });
      const light = () => {
        // 中国只飞不点亮：countries 源里那个要素画的是 Natural Earth 版轮廓
        // （无九段线、无台湾），描一圈辉光是合规问题。地图上点中国走的也是这条路。
        if (kind === 'country' && code === 'CN') return selectRef.current?.('', undefined);
        if (kind === 'province') {
          selectRef.current?.('china', code); // china 源 promoteId 就是 adcode
        } else {
          const fid = isoToFidRef.current.get(code);
          if (fid !== undefined) selectRef.current?.('countries', fid);
        }
      };
      // 搜索选中时数据早就位了，直接点亮。深链（/?region=BW，来自文章页的
      // 「在地图上看」）不一样：它在 guides-index 一到手就调进来，那时样式可能还没
      // load 完（setFeatureState 会因为 china 源不存在直接抛）、ISO2→id 表也还是空的。
      // 所以数据没到就挂到 readyRef 那一拍上，飞行动画照旧立即开始。
      if (isoToFidRef.current.size) light();
      else readyRef.current?.then(light);
    },
    highlight(codes) {
      const map = mapRef.current;
      if (!map) return;
      // 先记状态：巡览辉光在 RAF 里读它，不能等下面那个 promise
      matchRef.current = codes?.length ? codes : null;
      const apply = () => {
        for (const f of matchedRef.current) map.setFeatureState(f, { match: false });
        matchedRef.current = [];
        for (const code of matchRef.current ?? []) {
          const fid = isoToFidRef.current.get(code);
          if (fid !== undefined) matchedRef.current.push({ source: 'countries', id: fid });
          // 省份 adcode（纯数字）走 china 源，它的 promoteId 就是 adcode。
          // C 段标完批次 1 之后这条真在用了：路缘石有天津/山西，门牌有上海/云南，
          // 招牌有内蒙古/新疆——世界视角下省份面要素照样点得亮
          else if (/^\d+$/.test(code)) matchedRef.current.push({ source: 'china', id: code });
          // 剩下的是数据里有、50m 边界里没有独立面要素的地区（RE/MQ/GI/CX）：
          // 点不亮。调用方要把「数据里 N 个 / 地图上 M 个」的差额写在明面上
        }
        for (const f of matchedRef.current) map.setFeatureState(f, { match: true });
        paintMatch(map, themeRef.current, matchRef.current);
      };
      // 深链 /?feat=pole-material 会在 feat-dims.json 一到手就调进来，那时
      // ISO2→id 表可能还是空的、图层也还没建好（setPaintProperty 会抛）。
      // 与 focusRegion 同一个坑、同一个解法。
      if (isoToFidRef.current.size) apply();
      else readyRef.current?.then(apply);
    },
    setProjection(p) {
      projRef.current = p;
      try {
        const map = mapRef.current;
        if (!map) return;
        map.setProjection({ type: p });
        map.setSky(sky(themeRef.current, p));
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
          className="pointer-events-none absolute z-20 rounded-lg bg-surface px-3 py-1.5 text-sm text-bright shadow-[var(--shadow-lift)]"
          style={{ left: pos.x + 14, top: pos.y + 14 }}
        >
          {hoverName}
        </div>
      )}
    </div>
  );
});

export default MapView;
