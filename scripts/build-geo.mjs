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
import { fileURLToPath } from 'node:url';
import { feature } from 'topojson-client';
import countriesLib from 'i18n-iso-countries';
import zhLocale from 'i18n-iso-countries/langs/zh.json' with { type: 'json' };

countriesLib.registerLocale(zhLocale);

const ROOT = fileURLToPath(new URL('..', import.meta.url));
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
    geom.coordinates = geom.coordinates.map((r) => closePolarRing(unwrapRing(r)));
  } else if (geom.type === 'MultiPolygon') {
    geom.coordinates = geom.coordinates.map((poly) =>
      poly.map((r) => closePolarRing(unwrapRing(r))),
    );
  }
}

/**
 * 绕极环（南极洲）经度净累计 ±360°，解卷后首尾点相差 360° 成为未闭合环，
 * 渲染器隐式闭合会在环的起始纬度拉一条横贯全宽的弦，底部填充破碎。
 * 补极侧底边后闭合：… → [首经+360, 极限纬] → [首经, 极限纬] → 首点。
 */
function closePolarRing(ring) {
  const first = ring[0];
  const dLon = ring[ring.length - 1][0] - first[0];
  if (Math.abs(Math.abs(dLon) - 360) > 1e-9) return ring; // 非绕极环原样返回
  while (
    ring.length > 1 &&
    ring[ring.length - 1][0] === ring[ring.length - 2][0] &&
    ring[ring.length - 1][1] === ring[ring.length - 2][1]
  ) {
    ring.pop(); // 去掉解卷产生的重复尾点
  }
  const polarLat = first[1] < 0 ? -LAT_LIMIT : LAT_LIMIT;
  ring.push([first[0] + dLon, polarLat], [first[0], polarLat], [...first]);
  return ring;
}

// world-atlas 中无 ISO 码的争议地区，补中文名用于 tooltip
const NO_ISO_ZH = {
  Kosovo: '科索沃',
  Somaliland: '索马里兰',
  'N. Cyprus': '北塞浦路斯',
  'Northern Cyprus': '北塞浦路斯',
};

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
  fc.features.forEach((f, i) => {
    unwrapGeometry(f.geometry);
    // 科索沃/索马里兰/北塞浦路斯在源数据中无 id，会成为 hover 死区；
    // 补数值 id 仅供 feature-state 使用，不参与 ISO 反查（库对超长数字宽松解析会错配）
    const hadId = f.id != null;
    if (!hadId) f.id = 900 + i;
    const iso2 = hadId
      ? countriesLib.numericToAlpha2(String(f.id).padStart(3, '0')) || null
      : null;
    const nameEn = f.properties?.name || '';
    const nameZh =
      (iso2 && countriesLib.getName(iso2, 'zh')) || NO_ISO_ZH[nameEn] || nameEn;
    f.properties = { iso2, nameEn, nameZh };
    if (iso2 === 'TW') {
      f.properties.overrideIso = 'CN'; // 合规：台湾并入中国
      f.properties.nameZh = '中国台湾';
    }
    const effIso = f.properties.overrideIso || iso2;
    f.properties.hasGuide = Boolean(effIso && mapping.countries?.[effIso]);
  });
  await fs.mkdir(path.join(ROOT, 'public/geo'), { recursive: true });
  await fs.writeFile(
    path.join(ROOT, 'public/geo/countries.geojson'),
    JSON.stringify(fc),
  );
  const withIso = fc.features.filter((f) => f.properties.iso2).length;
  console.log(
    `countries.geojson: ${fc.features.length} features (${withIso} 带 iso2), hasGuide=${fc.features.filter((f) => f.properties.hasGuide).length}`,
  );
  // 有攻略但在当前精度边界中无面要素的国家（多为小岛国）——提醒而非静默丢失
  const seenIso = new Set(
    fc.features.map((f) => f.properties.overrideIso || f.properties.iso2).filter(Boolean),
  );
  const missing = Object.keys(mapping.countries || {}).filter((iso) => !seenIso.has(iso));
  if (missing.length) {
    console.warn(
      `⚠ ${missing.length} 个有攻略的国家在 110m 边界中无面要素（地图上不可点，待升级 50m）: ${missing.join(', ')}`,
    );
  }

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
