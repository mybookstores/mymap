import fs from 'node:fs';
import path from 'node:path';

/**
 * 文章页底部「相似与易混的地区」用的关系数据。
 *
 * 读的是 `public/data/features.json` 里的 `links`（构建产物，源头是
 * `data/features/auto/{sections,compare,mentions}/links.json` 与手写的
 * `data/features/links.json`）。三类关系合在一起：
 *   · same       「在意大利也有同样的护栏末端」
 *   · similar    「与俄罗斯类似，但…」
 *   · confusable 「用来区分老挝和泰国」
 *
 * 关系是无向的：`from` 与 `to` 谁写在前面取决于句子出现在哪篇文档里，
 * 所以两头都要能查到——读乌克兰那篇要看见俄罗斯，读俄罗斯那篇也要看见乌克兰。
 *
 * 构建期读一次进缓存，静态导出后没有运行时开销（与 lib/regions.ts 同待遇）。
 */

type Kind = 'same' | 'similar' | 'confusable';

interface FeaturesFile {
  regions: Record<string, { name: string }>;
  dims: { id: string; name: string }[];
  links: { from: string; to: string[]; dim: string | null; kind: Kind }[];
}

export interface RelatedRegion {
  code: string;
  name: string;
  /** 最强的那种关系：需区分 > 相似 > 也有（一对地区可能同时有好几条） */
  kind: Kind;
  /** 涉及的维度中文名，按维度表顺序 */
  dims: string[];
  /** 关系条数——同一对地区在几个维度上都被作者提到过，说明关系更硬 */
  n: number;
}

/** 需区分排在最前：读一篇攻略时，「这个跟谁容易搞混」比「谁也有」更急用 */
const RANK: Record<Kind, number> = { confusable: 0, similar: 1, same: 2 };

interface Cache {
  /** code → 相关地区（已排序） */
  byCode: Map<string, RelatedRegion[]>;
  total: number;
}

let cache: Cache | null = null;

function build(): Cache {
  const file = path.join(process.cwd(), 'public/data/features.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as FeaturesFile;
  const dimName = new Map(data.dims.map((d) => [d.id, d.name]));

  // (code, other) → 累计。用 Map 而不是直接推数组：同一对地区在 pole-material、
  // sign-color 上各有一条关系时，要合成一行「电线杆材质、路牌」，不是两行重复的国名
  const acc = new Map<string, Map<string, { kind: Kind; dims: Set<string>; n: number }>>();
  const add = (a: string, b: string, kind: Kind, dim: string | null) => {
    if (a === b) return;
    if (!acc.has(a)) acc.set(a, new Map());
    const m = acc.get(a)!;
    const cur = m.get(b) ?? { kind, dims: new Set<string>(), n: 0 };
    // 强度取最强的一条：同一对地区既被说「相似」又被说「要区分」，按要区分算
    if (RANK[kind] < RANK[cur.kind]) cur.kind = kind;
    // dim 为 null = 整节级别的关系（作者拿一整节讲这两国怎么分，不限某个维度）
    if (dim) cur.dims.add(dim);
    cur.n++;
    m.set(b, cur);
  };

  for (const l of data.links) {
    for (const t of l.to) {
      add(l.from, t, l.kind, l.dim);
      add(t, l.from, l.kind, l.dim);
    }
    // 一条关系里有多个 to（「意大利、希腊和西班牙也有」）时，那几个地区之间
    // **不**互相连——作者说的是它们各自与本国相同，没说它们彼此像
  }

  const order = new Map(data.dims.map((d, i) => [d.id, i]));
  const byCode = new Map<string, RelatedRegion[]>();
  for (const [code, m] of acc) {
    const list: RelatedRegion[] = [];
    for (const [other, v] of m) {
      const name = data.regions[other]?.name;
      if (!name) continue; // 构建期已断言过地区码有效，这里只是不让 undefined 上页面
      list.push({
        code: other,
        name,
        kind: v.kind,
        dims: [...v.dims]
          .sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
          .map((d) => dimName.get(d) ?? d),
        n: v.n,
      });
    }
    list.sort(
      (a, b) => RANK[a.kind] - RANK[b.kind] || b.n - a.n || a.name.localeCompare(b.name, 'zh'),
    );
    byCode.set(code, list);
  }

  return { byCode, total: data.links.length };
}

/**
 * 某个地区的相似/易混地区。`limit` 是给版面的上限——乌克兰这类被反复参照的
 * 国家能出十几个，一屏铺满了反而没人看。返回的 `more` 是被截掉的个数，
 * 页面要如实写出来，不能截了当没截过。
 */
export function relatedRegions(code: string, limit = 10): { list: RelatedRegion[]; more: number } {
  cache ??= build();
  const all = cache.byCode.get(code) ?? [];
  return { list: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}
