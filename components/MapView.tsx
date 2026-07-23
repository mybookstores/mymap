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
  type MapMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl';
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

const C = {
  ocean: '#0e1a2b',
  land: '#1e2d40',
  landLit: '#27405c',
  hover: '#33547a',
  selected: '#3d6288',
  line: '#31445c',
  accent: '#5cc8ff',
  space: '#05080f',
};

const fillColor = (litProp: string) => [
  'case',
  ['boolean', ['feature-state', 'selected'], false], C.selected,
  ['boolean', ['feature-state', 'hover'], false], C.hover,
  ['boolean', ['get', litProp], false], C.landLit,
  C.land,
] as unknown as string;

const SKY = {
  'sky-color': '#0b1830',
  'horizon-color': '#123252',
  'fog-color': '#0b1220',
  'sky-horizon-blend': 0.6,
  'horizon-fog-blend': 0.7,
  'fog-ground-blend': 0.9,
  'atmosphere-blend': [
    'interpolate', ['linear'], ['zoom'], 0, 0.5, 6, 0,
  ] as unknown as number,
};

const style: StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  sources: {
    countries: { type: 'geojson', data: '/geo/countries.geojson' },
    china: { type: 'geojson', data: '/geo/china-provinces.geojson', promoteId: 'adcode' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': C.ocean } },
    {
      id: 'countries-fill',
      type: 'fill',
      source: 'countries',
      paint: { 'fill-color': fillColor('hasGuide') },
    },
    {
      id: 'countries-line',
      type: 'line',
      source: 'countries',
      paint: { 'line-color': C.line, 'line-width': 0.6 },
    },
    // 中国整体用 DataV 数据覆盖绘制（含台湾省与南海诸岛，合规边界）
    {
      id: 'china-fill',
      type: 'fill',
      source: 'china',
      filter: ['!', ['get', 'isNineDash']],
      paint: { 'fill-color': fillColor('hasGuide') },
    },
    {
      id: 'china-line',
      type: 'line',
      source: 'china',
      paint: {
        'line-color': C.line,
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.3, 5, 1],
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
  const interactedRef = useRef(false);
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

    map.on('mousemove', (e: MapMouseEvent) => {
      setPos({ x: e.point.x, y: e.point.y });
      const feats = map.queryRenderedFeatures(e.point, {
        layers: ['china-fill', 'countries-fill'],
      });
      const f = feats[0];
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
      const feats = map.queryRenderedFeatures(e.point, {
        layers: ['china-fill', 'countries-fill'],
      });
      const f = feats[0];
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

    // 闲置时缓慢自转，任何交互即永久停止
    const stopRotate = () => {
      interactedRef.current = true;
    };
    map.on('mousedown', stopRotate);
    map.on('wheel', stopRotate);
    map.on('touchstart', stopRotate);
    let raf = 0;
    const rotate = () => {
      if (!interactedRef.current && modeRef.current === 'world') {
        const c = map.getCenter();
        map.setCenter([c.lng + 0.012, c.lat]);
      }
      raf = requestAnimationFrame(rotate);
    };
    map.on('load', () => {
      raf = requestAnimationFrame(rotate);
    });

    return () => {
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
      interactedRef.current = true;
      mapRef.current?.flyTo({ center: [104.5, 36], zoom: 3.4, duration: 1600 });
    },
    exitChina() {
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
          className="pointer-events-none absolute z-20 rounded-md border border-[#31445c] bg-[#101b2e]/90 px-2.5 py-1 text-sm text-bright backdrop-blur"
          style={{ left: pos.x + 14, top: pos.y + 14 }}
        >
          {hoverName}
        </div>
      )}
    </div>
  );
});

export default MapView;
