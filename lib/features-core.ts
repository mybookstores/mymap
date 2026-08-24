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
  /** 作者的参照原话，存进 RelatedRegion.quotes；同对地区可能有多条 */
  text?: string;
  /** 原话的出处锚点——指向 `/guide/<slug>/#<anchor>`，构建期已断言过跳得中 */
  src?: { slug: string; anchor: string; heading?: string } | null;
}

/** relatedIndex 只需要这几个字段，features.json 里其余的（claims、图）与它无关 */
export interface RelationSource {
  regions: Record<string, { name: string }>;
  dims: { id: string; name: string }[];
  /** 全 42 维的名字表。只有关系没有断言的维度（tree、vegetation…）靠它出中文名 */
  dimNames?: Record<string, string>;
  links: FeatureLink[];
}

export interface RelatedQuote {
  text: string;
  /** 出处锚点。null 时仅在极少情况下出现（links.json 里那条记录没带 src） */
  src: { slug: string; anchor: string; heading?: string } | null;
  /** 涉及的维度 id，null 表示整节级关系 */
  dim: string | null;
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
  /**
   * 作者写下的原话（含出处）。同一对地区在不同段落里被各提到一次时，
   * 两段原话都留——页面要的不是去重的几条，而是作者自己说过什么。
   * 弱化处理（去重 + 按 slug/anchor 拼）交给消费者。
   */
  quotes: RelatedQuote[];
}

/**
 * code → 相关地区（已排序）。
 *
 * 关系是无向的：`from` 与 `to` 谁写在前面取决于句子出现在哪篇文档里，
 * 所以两头都要能查到——读乌克兰那篇要看见俄罗斯，读俄罗斯那篇也要看见乌克兰。
 */
/** sharedIndex 要读到断言本身（取值 + 来源），relatedIndex 只看 links */
export interface SharedSource {
  regions: Record<string, { name: string; kind?: string }>;
  dims: {
    id: string;
    name: string;
    claims: { c: string; v?: string[] | null; source?: string }[];
  }[];
}

export interface SharedRegion {
  code: string;
  name: string;
  /** 共享的取值个数（同一维度同一取值算一个，两边各标了几句无关） */
  n: number;
  /** 共享的取值名，按维度表顺序；页面自己截前几个 */
  values: string[];
  /** 落在几个维度上——撞 5 个取值但全在护栏那一维，不如分散在 3 维可信 */
  nDims: number;
}

/**
 * code → 取值上撞得最多的地区（已排序）。
 *
 * 与 relatedIndex 是**两回事**，页面上也要分开写：那边是作者亲手写下的参照句，
 * 这边是我按标注算的共同点。所以这里只报「共享了哪几个取值、共几个」这种能自己
 * verify 的事实，不折算成「相似度 87%」——一个算出来的百分数会让人以为它比
 * 作者的原话更权威。
 *
 * 只算有原文证据的断言：`source==='fact'` 那批（129 个地区的行驶方向常识补录）
 * 几乎人人都有，算进去等于任意两个地区都「共享一个特征」，真正的共同点全被冲淡。
 */
export function sharedIndex(data: SharedSource): Map<string, SharedRegion[]> {
  // (维度, 取值) → 标了它的地区
  const byValue: { dim: number; label: string; codes: string[] }[] = [];
  /** 每个地区自己有多少个取值：并列时偏向「标得少却撞上同样多」的那个，
      否则美国、印尼这些标得最多的地区会霸占所有人的榜首 */
  const own = new Map<string, number>();
  data.dims.forEach((d, di) => {
    const codesOf = new Map<string, Set<string>>();
    for (const c of d.claims) {
      if (c.source === 'fact') continue;
      for (const v of c.v ?? []) {
        if (!codesOf.has(v)) codesOf.set(v, new Set());
        if (codesOf.get(v)!.add(c.c).size) own.set(c.c, 0); // 占位，下面统一数
      }
    }
    for (const [label, codes] of codesOf) {
      for (const c of codes) own.set(c, (own.get(c) ?? 0) + 1);
      if (codes.size > 1) byValue.push({ dim: di, label, codes: [...codes] });
    }
  });

  const acc = new Map<string, Map<string, { values: [number, string][]; dims: Set<number> }>>();
  const add = (a: string, b: string, dim: number, label: string) => {
    if (!acc.has(a)) acc.set(a, new Map());
    const m = acc.get(a)!;
    const cur = m.get(b) ?? { values: [], dims: new Set<number>() };
    cur.values.push([dim, label]);
    cur.dims.add(dim);
    m.set(b, cur);
  };
  /**
   * 中国 ↔ 它自己的省份不算共同点：省在国里面，撞上是必然的（四川的西南路灯
   * 当然「中国也有」）。这一节只有几个位置，让给真的能比的地区。
   * 省与省之间照算——四川和云南是兄弟，撞上有信息量。
   */
  const contained = (a: string, b: string) =>
    (a === 'CN' && data.regions[b]?.kind === 'province') ||
    (b === 'CN' && data.regions[a]?.kind === 'province');

  for (const { dim, label, codes } of byValue)
    for (let i = 0; i < codes.length; i++)
      for (let j = i + 1; j < codes.length; j++) {
        if (contained(codes[i], codes[j])) continue;
        add(codes[i], codes[j], dim, label);
        add(codes[j], codes[i], dim, label);
      }

  const byCode = new Map<string, SharedRegion[]>();
  for (const [code, m] of acc) {
    const list: SharedRegion[] = [];
    for (const [other, v] of m) {
      const name = data.regions[other]?.name;
      if (!name) continue;
      list.push({
        code: other,
        name,
        n: v.values.length,
        nDims: v.dims.size,
        values: v.values.sort((a, b) => a[0] - b[0]).map(([, label]) => label),
      });
    }
    list.sort(
      (a, b) =>
        b.n - a.n ||
        b.nDims - a.nDims ||
        (own.get(a.code) ?? 0) - (own.get(b.code) ?? 0) ||
        a.name.localeCompare(b.name, 'zh'),
    );
    byCode.set(code, list);
  }
  return byCode;
}

export function relatedIndex(data: RelationSource): Map<string, RelatedRegion[]> {
  const dimName = new Map<string, string>(
    Object.entries(data.dimNames ?? {}).concat(data.dims.map((d) => [d.id, d.name])),
  );

  // (code, other) → 累计。用 Map 而不是直接推数组：同一对地区在 pole-material、
  // sign-color 上各有一条关系时，要合成一行「电线杆材质、路牌」，不是两行重复的国名
  const acc = new Map<string, Map<string, {
    kind: Kind;
    dims: Set<string>;
    n: number;
    quotes: RelatedQuote[];
  }>>();
  const add = (a: string, b: string, kind: Kind, dim: string | null, link: FeatureLink) => {
    if (a === b) return;
    if (!acc.has(a)) acc.set(a, new Map());
    const m = acc.get(a)!;
    const cur = m.get(b) ?? { kind, dims: new Set<string>(), n: 0, quotes: [] };
    // 强度取最强的一条：同一对地区既被说「相似」又被说「要区分」，按要区分算
    if (KIND_RANK[kind] < KIND_RANK[cur.kind]) cur.kind = kind;
    if (dim) cur.dims.add(dim);
    cur.n++;
    if (link.text) {
      // 同一 (slug, anchor) 只留一条原话——A 段一条 link 出现多个 to 时，每个 to 各
      // 收到同一份 quotes，复读一段一样的「在 X 也常见」没意义
      const dup = cur.quotes.some(
        (q) => q.src?.slug === link.src?.slug && q.src?.anchor === link.src?.anchor,
      );
      if (!dup) cur.quotes.push({ text: link.text, src: link.src ?? null, dim });
    }
    m.set(b, cur);
  };

  for (const l of data.links) {
    for (const t of l.to) {
      add(l.from, t, l.kind, l.dim, l);
      add(t, l.from, l.kind, l.dim, l);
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
        quotes: v.quotes,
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
