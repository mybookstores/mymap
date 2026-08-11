#!/usr/bin/env node
/**
 * 处理地理边界数据：
 *  - world-atlas countries-50m (TopoJSON) -> 注入 iso2 / 中文名 / hasGuide -> 重新拓扑化后回写 TopoJSON
 *  - DataV 中国省界 -> 规范 adcode 字符串，注入 hasGuide
 * 产物: public/geo/countries.topo.json, public/geo/china-provinces.geojson
 *
 * 为什么国界产物是 TopoJSON 而不是 GeoJSON：50m 精度下 GeoJSON 会把每条共享国界
 * 存两遍（相邻两国各一份），实测 gzip 后 551KB；TopoJSON 共享 arc + 量化整数编码，
 * 同样精度只要 227KB。unwrap / 极环闭合 / 属性注入全部在构建期烘焙进去，
 * 客户端（MapView）只需一次 feature() 展开，代价约 1KB gzip。
 *
 * 合规处理：world-atlas 的台湾要素标记 overrideIso=CN（点击并入中国，不作为国家），
 * 且不进国家标注层（由 DataV 出「台湾省」）；渲染层中国整体由 DataV 数据
 * （含台湾省、南海诸岛与九段线）覆盖绘制。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature } from 'topojson-client';
import { topology } from 'topojson-server';
import countriesLib from 'i18n-iso-countries';
import zhLocale from 'i18n-iso-countries/langs/zh.json' with { type: 'json' };

countriesLib.registerLocale(zhLocale);

/**
 * 回写 TopoJSON 的量化档位。解卷后的 bbox 宽约 372°（少数环会越过 ±180 一点），
 * 故 1e5 对应格子 0.0037°（≈410m）——恰好等于 world-atlas 50m 源数据自身的量化
 * 精度 0.0036°，即"零额外精度损失"的最小档位。调低会压扁摩纳哥、皮特凯恩这类
 * 微型国（正是本次升级要补的目标），调高只是徒增体积。
 */
const QUANTIZATION = 1e5;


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
function unwrapPolygon(rings) {
  // 丢掉零面积的退化环：world-atlas 把南极的 -90° 极线单独存成多边形的第一个环，
  // 它面积为零却因排在首位被渲染器当成外环，真正的海岸线环反被当作孔洞挖掉
  // （表现为南极大片没有填充、只剩描边）。零面积环对填充毫无贡献，直接丢弃后
  // 海岸线环自然回到外环位置。110m 的南极只有一个环，所以升级前没暴露。
  return rings
    .map((r) => closePolarRing(unwrapRing(r)))
    .filter((r) => Math.abs(ringArea(r)) > 1e-9);
}
function unwrapGeometry(geom) {
  if (!geom) return;
  if (geom.type === 'Polygon') {
    geom.coordinates = unwrapPolygon(geom.coordinates);
  } else if (geom.type === 'MultiPolygon') {
    geom.coordinates = geom.coordinates
      .map((poly) => unwrapPolygon(poly))
      .filter((poly) => poly.length);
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

// 一个地区收录的攻略篇数（主攻略 + 延伸阅读），用于地图上的热力色阶
const countGuides = (region) =>
  region ? (region.primary ? 1 : 0) + (region.extra?.length || 0) : 0;

// ── 标注锚点：为每个（多）多边形要素取"最大外环质心"作单一标签位置 ──
// symbol 层直接吃多边形源会给 MultiPolygon 的每个岛屿各放一个标签（俄罗斯×3、
// 印尼×N），故改为构建期生成单点源，一个要素一个标签。
function ringArea(ring) {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}
function ringCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    const cross = x1 * y2 - x2 * y1;
    a += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  a /= 2;
  if (Math.abs(a) < 1e-9) {
    let sx = 0, sy = 0;
    for (const [x, y] of ring) { sx += x; sy += y; }
    return [sx / ring.length, sy / ring.length];
  }
  return [cx / (6 * a), cy / (6 * a)];
}

// 射线法：点是否在单个环内
function pointInRing([px, py], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
// 在外环内且不在任何孔洞内
function pointInPolygon(pt, rings) {
  if (!pointInRing(pt, rings[0])) return false;
  for (let k = 1; k < rings.length; k++) if (pointInRing(pt, rings[k])) return false;
  return true;
}
// 点到线段距离（度，仅用于比较，无需地理精确）
function distToSeg([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx, qy = ay + t * dy;
  return Math.hypot(px - qx, py - qy);
}
function distToPolygon(pt, rings) {
  let min = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const d = distToSeg(pt, ring[j], ring[i]);
      if (d < min) min = d;
    }
  }
  return min;
}
// 极点不可达点近似：外环 bbox 上打网格，取落在多边形内、距边界最远的内点
// （凹形/新月形国家的面积质心会落到境外，此法保证锚点在境内）
function poleOfInaccessibility(rings) {
  const outer = rings[0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of outer) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const N = 48;
  let best = null, bestD = -Infinity;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const x = minX + ((i + 0.5) * (maxX - minX)) / N;
      const y = minY + ((j + 0.5) * (maxY - minY)) / N;
      if (!pointInPolygon([x, y], rings)) continue;
      const d = distToPolygon([x, y], rings);
      if (d > bestD) { bestD = d; best = [x, y]; }
    }
  }
  return best;
}
function labelPoint(geom) {
  if (!geom) return null;
  // 取最大外环面积的那个多边形（连同其孔洞环，用于避开孔洞）
  let bestPoly = null, bestA = -1;
  const consider = (poly) => {
    if (!poly || !poly[0]) return;
    const A = Math.abs(ringArea(poly[0]));
    if (A > bestA) { bestA = A; bestPoly = poly; }
  };
  if (geom.type === 'Polygon') consider(geom.coordinates);
  else if (geom.type === 'MultiPolygon') for (const poly of geom.coordinates) consider(poly);
  if (!bestPoly) return null;

  let pt = ringCentroid(bestPoly[0]);
  // 质心落到境外/孔洞里时，回退到境内极点不可达点
  if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1]) || !pointInPolygon(pt, bestPoly)) {
    pt = poleOfInaccessibility(bestPoly) || pt;
  }
  if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return null;
  let [lng, lat] = pt;
  lng = (((lng + 180) % 360) + 360) % 360 - 180; // 解卷后经度可能越界，归一化回 ±180
  return [lng, lat];
}
const hasCJK = (s) => /[一-鿿]/.test(s || '');

// 最大外环面积（度²，仅用于同名要素间比大小）
function maxRingArea(geom) {
  if (!geom) return 0;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates || [];
  let best = 0;
  for (const poly of polys) {
    if (poly?.[0]) best = Math.max(best, Math.abs(ringArea(poly[0])));
  }
  return best;
}

/**
 * 同一国家被源数据拆成多个要素时（如澳大利亚本土 + 阿什莫尔礁，两者共用 id=036），
 * 逐要素生成标注会在那粒礁石上再标一次"澳大利亚"。按名字归并，只保留最大的那块。
 */
function dedupeLabels(features, nameKey) {
  const best = new Map();
  for (const f of features) {
    const k = f.properties[nameKey];
    const prev = best.get(k);
    if (!prev || f.properties._area > prev.properties._area) best.set(k, f);
  }
  return [...best.values()].map(({ properties: { _area, ...rest }, ...f }) => ({
    ...f,
    properties: rest,
  }));
}


async function main() {
  let mapping = { countries: {}, provinces: {} };
  try {
    mapping = await read('data/mapping.json');
  } catch {
    console.warn('mapping.json 不存在，hasGuide 全部置 false（之后重跑本脚本）');
  }

  // ── 世界国家 ──
  const topo = await read('data/geo/countries-50m.json');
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
    const region = effIso ? mapping.countries?.[effIso] : null;
    f.properties.hasGuide = Boolean(region);
    f.properties.guideCount = countGuides(region);
  });
  await fs.mkdir(path.join(ROOT, 'public/geo'), { recursive: true });

  // 国家标注点：单点一标签，跳过无中文名要素（如南极洲，避免拉丁字形依赖 glyphs 服务器）
  // 必须在拓扑化之前算：锚点用全精度几何，且 topology() 可能改写入参。
  const countryLabels = {
    type: 'FeatureCollection',
    features: dedupeLabels(
      fc.features
        .filter((f) => hasCJK(f.properties.nameZh))
        // 台湾不进国家标注层：DataV 已按省级出「台湾省」标注，两者会重叠压在同一
        // 个岛上；且这一层是与各主权国家并列的国名层，台湾不该出现在其中。面要素
        // 保留（overrideIso=CN，被 china-fill 盖住），只是不再单独出国名标签。
        .filter((f) => f.properties.iso2 !== 'TW')
        .map((f) => {
          const pt = labelPoint(f.geometry);
          return pt
            ? {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: pt },
                properties: {
                  // iso2 是给首页搜索用的：它要把 guides-index（按 ISO2 索引）和
                  // 这里的锚点坐标 join 起来，才能「搜到就飞过去」。overrideIso
                  // 优先，跟面要素那边保持同一个口径。
                  iso2: f.properties.overrideIso || f.properties.iso2,
                  nameZh: f.properties.nameZh,
                  guideCount: f.properties.guideCount,
                  _area: maxRingArea(f.geometry),
                },
              }
            : null;
        })
        .filter(Boolean),
      'nameZh',
    ),
  };
  await fs.writeFile(
    path.join(ROOT, 'public/geo/countries-labels.geojson'),
    JSON.stringify(countryLabels),
  );
  console.log(`countries-labels.geojson: ${countryLabels.features.length} 个标注点`);

  // 重新拓扑化回写（共享 arc + 量化整数编码，见文件头说明）
  const outTopo = topology({ countries: fc }, QUANTIZATION);
  const outPath = path.join(ROOT, 'public/geo/countries.topo.json');
  await fs.writeFile(outPath, JSON.stringify(outTopo));
  // 迁移遗留：曾产出的 GeoJSON 已无消费方，留着会被静态导出白白打包进 out/
  await fs.rm(path.join(ROOT, 'public/geo/countries.geojson'), { force: true });

  // 按客户端真正会拿到的东西自检：对回写产物做一次 feature() 还原再统计，
  // 而不是拿拓扑化之前的 fc —— 否则量化压扁了微型国也发现不了。
  const check = feature(outTopo, outTopo.objects.countries);
  const live = check.features.filter((f) => f.geometry);
  const withIso = live.filter((f) => f.properties.iso2).length;
  const bytes = (await fs.stat(outPath)).size;
  console.log(
    `countries.topo.json: ${(bytes / 1024).toFixed(0)}KB, ${check.features.length} features ` +
      `(${withIso} 带 iso2), hasGuide=${live.filter((f) => f.properties.hasGuide).length}`,
  );
  const dropped = check.features.length - live.length;
  if (dropped) {
    console.warn(`⚠ ${dropped} 个要素在量化后几何为空——QUANTIZATION 调得过低`);
  }
  // 有攻略但在当前精度边界中无面要素的国家（多为小岛国）——提醒而非静默丢失
  const seenIso = new Set(
    live.map((f) => f.properties.overrideIso || f.properties.iso2).filter(Boolean),
  );
  const missing = Object.keys(mapping.countries || {}).filter((iso) => !seenIso.has(iso));
  if (missing.length) {
    console.warn(
      `⚠ ${missing.length} 个有攻略的国家在 50m 边界中无独立面要素（地图上不可点）: ${missing.join(', ')}\n` +
        `   预期恰好 7 个：RE/MQ 并入法国、SJ 并入挪威、CX/CC 混在无 id 的 Indian Ocean Ter. 里、GI/UM 在 50m 中不存在。\n` +
        `   多出任何一个都说明 QUANTIZATION 把微型国压扁了。`,
    );
  }

  // 两类不会报错、只会在地图上表现为"整块没了"的几何问题，各栽过一次，钉成自检：
  //  - 多边形整体落在标准世界之外：解卷偏移未归位，geojson-vt 切片时被裁掉（南极只剩描边）
  //  - 首环不是最大环：渲染器把首环当外环、其余当孔洞，真正的陆地反被挖空
  let offWorld = 0;
  let ringOrder = 0;
  for (const f of live) {
    const polys =
      f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      if (poly[0].every(([x]) => x < -190 || x > 190)) offWorld++;
      const outerArea = Math.abs(ringArea(poly[0]));
      if (poly.some((r, i) => i && Math.abs(ringArea(r)) > outerArea)) ringOrder++;
    }
  }
  if (offWorld) console.warn(`⚠ ${offWorld} 个多边形整体落在 ±190° 之外——解卷偏移未归位`);
  if (ringOrder) console.warn(`⚠ ${ringOrder} 个多边形的首环不是最大环——会被当成孔洞挖空`);

  // 标注锚点必须落在本国面内：labelPoint 算的是拓扑化之前的全精度几何，
  // 量化会挪动边界，需按客户端实际拿到的几何复验一遍。
  const geomsByName = new Map();
  for (const f of live) {
    const k = f.properties.nameZh;
    if (!geomsByName.has(k)) geomsByName.set(k, []);
    geomsByName.get(k).push(f.geometry);
  }
  const strayLabels = countryLabels.features.filter((L) => {
    const pt = L.geometry.coordinates;
    return !(geomsByName.get(L.properties.nameZh) || []).some((g) => {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      // 几何允许略微越过 ±180，锚点却已归一化回 ±180，故三个世界副本都试
      return [0, 360, -360].some((off) =>
        polys.some((poly) => pointInPolygon([pt[0] + off, pt[1]], poly)),
      );
    });
  });
  if (strayLabels.length) {
    console.warn(
      `⚠ ${strayLabels.length} 个标注锚点落到了本国面外: ` +
        strayLabels.map((L) => L.properties.nameZh).join(', '),
    );
  }

  // ── 中国省界 ──
  const china = await read('data/geo/china-provinces.json');
  for (const f of china.features) {
    const adcode = String(f.properties.adcode);
    const region = mapping.provinces?.[adcode];
    f.properties = {
      adcode,
      name: f.properties.name || '',
      isNineDash: adcode.includes('JD'),
      hasGuide: Boolean(region),
      guideCount: countGuides(region),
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

  // 省份标注点：优先用 DataV 提供的 center，缺失则回退到最大外环质心
  const chinaLabels = {
    type: 'FeatureCollection',
    features: china.features
      .filter((f) => !f.properties.isNineDash && hasCJK(f.properties.name))
      .map((f) => {
        const c = f.properties.center;
        const pt = Array.isArray(c) && c.length === 2 ? c : labelPoint(f.geometry);
        return pt
          ? {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: pt },
              properties: {
                // 同上：搜索要用 adcode 把省份的攻略数和这个锚点对上。
                // 它也正好是 china 源的 promoteId，飞过去之后设选中态直接用。
                adcode: f.properties.adcode,
                name: f.properties.name,
                guideCount: f.properties.guideCount,
              },
            }
          : null;
      })
      .filter(Boolean),
  };
  await fs.writeFile(
    path.join(ROOT, 'public/geo/china-labels.geojson'),
    JSON.stringify(chinaLabels),
  );
  console.log(`china-labels.geojson: ${chinaLabels.features.length} 个标注点`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
