/**
 * 特征关系的纯计算部分。两边共用一份：
 *   · 服务端 lib/features.ts（构建期读 public/data/features.json，给文章页底部用）
 *   · 客户端 components/MetaBrowser.tsx（/meta 页 fetch 同一份文件，给地区画像用）
 *
 * 所以这里不许 import node:fs——一进客户端 bundle 就是构建失败。同一份算法只写一次
 * 的理由很实在：「需区分优先」「两头都要能查到」这两条规则改一处漏一处的话，
 * 文章页和 /meta 会对同一对国家给出不同的关系强弱，而两边都看起来很像对的。
 */

export type Kind = 'same' | 'similar' | 'confusable';

/**
 * 三种关系的说法要能一眼分开：「需区分」是作者明说容易混（最该点进去看），
 * 「相似」是像但有别，「也有」是同一个特征两边都有。用词照作者的原话来，
 * 不自己发明「相关度 87%」这种算出来的数字——这些关系是人写的，不是算的。
 */
export const KIND_LABEL: Record<Kind, string> = {
  confusable: '需区分',
  similar: '相似',
  same: '也有',
};

/** 需区分排在最前：读一篇攻略时，「这个跟谁容易搞混」比「谁也有」更急用 */
export const KIND_RANK: Record<Kind, number> = { confusable: 0, similar: 1, same: 2 };

export interface FeatureLink {
  from: string;
  to: string[];
  /** null = 整节级别的关系（作者拿一整节讲这两国怎么分，不限某个维度） */
  dim: string | null;
  kind: Kind;
}

/** relatedIndex 只需要这几个字段，features.json 里其余的（claims、图）与它无关 */
export interface RelationSource {
  regions: Record<string, { name: string }>;
  dims: { id: string; name: string }[];
  /** 全 42 维的名字表。只有关系没有断言的维度（tree、vegetation…）靠它出中文名 */
  dimNames?: Record<string, string>;
  links: FeatureLink[];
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

/**
 * code → 相关地区（已排序）。
 *
 * 关系是无向的：`from` 与 `to` 谁写在前面取决于句子出现在哪篇文档里，
 * 所以两头都要能查到——读乌克兰那篇要看见俄罗斯，读俄罗斯那篇也要看见乌克兰。
 */
export function relatedIndex(data: RelationSource): Map<string, RelatedRegion[]> {
  const dimName = new Map<string, string>(
    Object.entries(data.dimNames ?? {}).concat(data.dims.map((d) => [d.id, d.name])),
  );

  // (code, other) → 累计。用 Map 而不是直接推数组：同一对地区在 pole-material、
  // sign-color 上各有一条关系时，要合成一行「电线杆材质、路牌」，不是两行重复的国名
  const acc = new Map<string, Map<string, { kind: Kind; dims: Set<string>; n: number }>>();
  const add = (a: string, b: string, kind: Kind, dim: string | null) => {
    if (a === b) return;
    if (!acc.has(a)) acc.set(a, new Map());
    const m = acc.get(a)!;
    const cur = m.get(b) ?? { kind, dims: new Set<string>(), n: 0 };
    // 强度取最强的一条：同一对地区既被说「相似」又被说「要区分」，按要区分算
    if (KIND_RANK[kind] < KIND_RANK[cur.kind]) cur.kind = kind;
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
      (a, b) =>
        KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.n - a.n || a.name.localeCompare(b.name, 'zh'),
    );
    byCode.set(code, list);
  }
  return byCode;
}
