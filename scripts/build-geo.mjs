#!/usr/bin/env node
/**
 * 处理地理边界数据：
 *  - world-atlas countries-110m (TopoJSON) -> GeoJSON，注入 iso2 / 中文名 / hasGuide
 *  - DataV 中国省界 -> 规范 adcode 字符串，注入 hasGuide
 * 产物: public/geo/countries.geojson, public/geo/china-provinces.geojson
 *
 * 合规处理：world-atlas 的台湾要素标记 overrideIso=CN（点击并入中国，不作为国家）；
 * 渲染层中国整体由 DataV 数据（含台湾省、南海诸岛与九段线）覆盖绘制。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { feature } from 'topojson-client';
import countriesLib from 'i18n-iso-countries';
import zhLocale from 'i18n-iso-countries/langs/zh.json' with { type: 'json' };

countriesLib.registerLocale(zhLocale);

const ROOT = new URL('..', import.meta.url).pathname;
const read = (p) => fs.readFile(path.join(ROOT, p), 'utf8').then(JSON.parse);

/**
 * 反经线（180°）处理：跨越处相邻点经度差 >180°，把环“解卷”为连续坐标
 * （允许超出 ±180，MapLibre 世界副本会正确渲染）；否则墨卡托下会出现
 * 横贯全图的直线与破碎填充（斐济、俄罗斯楚科奇、南极洲）。
 * 纬度钳制到墨卡托可表示范围，南极洲 -90° 顶点会导致投影发散。
 */
const LAT_LIMIT = 85.051129;
function unwrapRing(ring) {
  let offset = 0;
  let prev = null;
  return ring.map(([lon, lat]) => {
    if (prev !== null) {
      const d = lon + offset - prev;
      if (d > 180) offset -= 360;
      else if (d < -180) offset += 360;
    }
    const x = lon + offset;
    prev = x;
    return [x, Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, lat))];
  });
}
function unwrapGeometry(geom) {
  if (!geom) return;
  if (geom.type === 'Polygon') {
    geom.coordinates = geom.coordinates.map(unwrapRing);
  } else if (geom.type === 'MultiPolygon') {
    geom.coordinates = geom.coordinates.map((poly) => poly.map(unwrapRing));
  }
}

async function main() {
  let mapping = { countries: {}, provinces: {} };
  try {
    mapping = await read('data/mapping.json');
  } catch {
    console.warn('mapping.json 不存在，hasGuide 全部置 false（之后重跑本脚本）');
  }

  // ── 世界国家 ──
  const topo = await read('data/geo/countries-110m.json');
  const fc = feature(topo, topo.objects.countries);
  for (const f of fc.features) {
    unwrapGeometry(f.geometry);
    const numeric = String(f.id).padStart(3, '0');
    const iso2 = countriesLib.numericToAlpha2(numeric) || null;
    const nameEn = f.properties?.name || '';
    const nameZh = (iso2 && countriesLib.getName(iso2, 'zh')) || nameEn;
    f.properties = { iso2, nameEn, nameZh };
    if (iso2 === 'TW') {
      f.properties.overrideIso = 'CN'; // 合规：台湾并入中国
      f.properties.nameZh = '中国台湾';
    }
    const effIso = f.properties.overrideIso || iso2;
    f.properties.hasGuide = Boolean(effIso && mapping.countries?.[effIso]);
  }
  await fs.mkdir(path.join(ROOT, 'public/geo'), { recursive: true });
  await fs.writeFile(
    path.join(ROOT, 'public/geo/countries.geojson'),
    JSON.stringify(fc),
  );
  const withIso = fc.features.filter((f) => f.properties.iso2).length;
  console.log(
    `countries.geojson: ${fc.features.length} features (${withIso} 带 iso2), hasGuide=${fc.features.filter((f) => f.properties.hasGuide).length}`,
  );

  // ── 中国省界 ──
  const china = await read('data/geo/china-provinces.json');
  for (const f of china.features) {
    const adcode = String(f.properties.adcode);
    f.properties = {
      adcode,
      name: f.properties.name || '',
      isNineDash: adcode.includes('JD'),
      hasGuide: Boolean(mapping.provinces?.[adcode]),
      center: f.properties.center || null,
    };
  }
  await fs.writeFile(
    path.join(ROOT, 'public/geo/china-provinces.geojson'),
    JSON.stringify(china),
  );
  console.log(
    `china-provinces.geojson: ${china.features.length} features, hasGuide=${china.features.filter((f) => f.properties.hasGuide).length}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
