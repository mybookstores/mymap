'use client';

/**
 * 特征反查：一个特征 → 哪些地区也有；一个地区 → 它有哪些特征。
 *
 * 数据是 public/data/features.json（scripts/build-features.mjs 的产物，源头是
 * data/features/ 下的标注）。两个方向共用同一份文件，所以只拉一次：
 *   · `?d=pole-material` 维度视图：84 个地区各自的证据句、题图、出处锚点
 *   · `?d=fence&v=木栅栏` 收到一个取值上：只剩标了这个取值的地区
 *   · `?c=ZA`            地区视图：它在各维度上的断言 + 作者写下的相似/易混地区
 *
 * 三处刻意的取舍：
 *
 * 1. **导航在服务端渲染，证据在客户端拉。** 维度列表（哪些维度有多少断言）跟着
 *    HTML 一起下来，不带 JS 也看得见这站到底标了些什么；244KB 的证据本体
 *    （证据句 + 缩略图 URL）才走 fetch。这跟 /quiz 是同一笔账。
 *
 * 2. **URL 是真状态。** `?d=` / `?c=` 用 pushState 写回去，前进后退都能走，
 *    地图上的「看证据」和文章页过来的链接落地即是那一屏。静态导出没有服务端
 *    可读 query，所以不用 useSearchParams（那还要 Suspense 兜 CSR bailout），
 *    直接读 window.location.search——首页的 ?region= 也是这么办的。
 *
 * 3. **取值条只在有取值的维度上出现。** 受控取值来自 C 段的手工标注，目前 10 个
 *    维度有（另外 20 个维度的断言是 A/A2 段整节抽的，只有证据句和图，没有取值）。
 *    没取值的维度就不画那一条，而不是摆一个只有「全部」的空筛选器——页面上一个
 *    点不动的控件比没有它更让人怀疑数据。
 */

import { useEffect, useMemo, useState } from 'react';
import {
  KIND_LABEL,
  relatedIndex,
  sharedIndex,
  type Kind,
  type FeatureLink,
} from '@/lib/features-core';
import { ArrowRight, Globe } from '@/components/icons';

/** 服务端算好的维度概览：导航栏与覆盖度公示只需要这些 */
export interface MetaDim {
  id: string;
  name: string;
  family: string;
  claims: number;
  regions: number;
  links: number;
}

/** 地区选择器用。slug 只有 66 个有攻略的地区才有 */
export interface MetaRegion {
  code: string;
  name: string;
  slug?: string;
}

interface Claim {
  c: string;
  v: string[] | null;
  text: string;
  src: { slug: string; anchor: string; heading?: string } | null;
  source: 'auto' | 'manual' | 'fact';
  thumb: string | null;
  imgs: number;
}

interface FullDim {
  id: string;
  name: string;
  family: string;
  regions: string[];
  claims: Claim[];
}

interface FeaturesData {
  families: Record<string, string>;
  dimNames: Record<string, string>;
  regions: Record<string, { name: string; kind: string; group: string | null; guides: number }>;
  dims: FullDim[];
  links: FeatureLink[];
}

interface Props {
  families: Record<string, string>;
  /** dims.json 的顺序，按家族排好的 */
  dims: MetaDim[];
  regions: MetaRegion[];
  /** 全 42 维里有多少维有断言——覆盖度要写在明面上 */
  allDims: number;
}

/** 维度视图可以再收到一个取值上；v=null 就是这一维的全部断言 */
type View = { k: 'dim'; id: string; v?: string | null } | { k: 'region'; code: string };

/** 取值条一次最多列几个（curb 有 14 个取值、fence 21 个，全铺出来把证据挤下去） */
const VALUE_MAX = 12;

/** 「共同点最多」一次列几个。文章页只给 3 个（那是篇尾的一行导航），
    这页是特征本身的主场，多给几个才看得出梯度 */
const SHARED_MAX = 6;

/** 关系标签的 aria 提示：标签单凭文字读不出权重（需区分 / 相似 / 也有
    只是不同的等级，不上色块、不加粗——区分度留给句子的位置） */
const KIND_HEAD: Record<Kind, string> = {
  confusable: '需区分——作者说这两国容易混',
  similar: '相似——作者说像但有别',
  same: '也有——同一个特征两边都有',
};

/** 地区选择器里一次最多列几个。174 个全铺出来会把详情挤到屏幕外 */
const PICK_MAX = 18;

export default function MetaBrowser({ families, dims, regions, allDims }: Props) {
  const [data, setData] = useState<FeaturesData | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');

  const dimById = useMemo(() => new Map(dims.map((d) => [d.id, d])), [dims]);
  const regionByCode = useMemo(() => new Map(regions.map((r) => [r.code, r])), [regions]);
  // 落地默认给覆盖最广的那个维度（电线杆材质 84 个地区）：dims.json 顺序里的第一个
  // 是路面材质，只有 2 条断言，开屏就是一片空白，看不出这页是干什么的
  const defaultView = useMemo<View>(
    () => ({ k: 'dim', id: dims.reduce((a, b) => (b.regions > a.regions ? b : a)).id }),
    [dims],
  );
  const [view, setView] = useState<View>(defaultView);

  useEffect(() => {
    fetch('/data/features.json')
      .then((r) => r.json())
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  // URL → 视图。挂载时读一次，前进后退再读一次（pushState 的另一半）
  useEffect(() => {
    const apply = () => {
      const s = new URLSearchParams(window.location.search);
      const c = s.get('c');
      const d = s.get('d');
      if (c && regionByCode.has(c)) setView({ k: 'region', code: c });
      // ?v= 认不认得出要等证据到手（取值在 features.json 里），所以这儿照收，
      // 下面 DimView 拿不到对应取值时会退回整维——URL 是别人发来的，不能白屏
      else if (d && dimById.has(d)) setView({ k: 'dim', id: d, v: s.get('v') });
      else setView(defaultView);
    };
    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, [dimById, regionByCode, defaultView]);

  const go = (v: View) => {
    setView(v);
    window.history.pushState(
      null,
      '',
      v.k === 'dim'
        ? `?d=${v.id}${v.v ? `&v=${encodeURIComponent(v.v)}` : ''}`
        : `?c=${v.code}`,
    );
    // 详情整块换了内容，停在原来的滚动位置会让人以为点了没反应
    window.scrollTo({ top: 0 });
  };

  const related = useMemo(() => (data ? relatedIndex(data) : null), [data]);
  // 取值上撞得最多的地区。全表算一次（174 个地区两两配对也就毫秒级），
  // 与 relatedIndex 同待遇：算法在 features-core 里，与文章页共用一份
  const shared = useMemo(() => (data ? sharedIndex(data) : null), [data]);
  const nameOf = (code: string) => data?.regions[code]?.name ?? regionByCode.get(code)?.name ?? code;
  const fullDim = (id: string) => data?.dims.find((d) => d.id === id) ?? null;

  const hits = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return [];
    return regions.filter((r) => r.name.toLowerCase().includes(k) || r.code.toLowerCase() === k);
  }, [q, regions]);

  // ── 一条证据 ────────────────────────────────────────────────────────
  const Evidence = ({ c, label, dim }: { c: Claim; label: string; dim: string }) => (
    <div className="flex gap-3">
      {c.thumb && (
        // 缩略图只作旁证，不是主角：一屏几十条，每条一张 112px 的带子够了。
        // 点「原文」进去才是那张 1600px 的图和它的上下文。
        <img
          src={c.thumb}
          alt=""
          loading="lazy"
          className="h-16 w-24 shrink-0 rounded-md bg-surface object-cover"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm text-body">{label}</span>
          {/* 取值本身就是入口：在地区视图里看见「木栅栏」，点一下就是「还有谁也有」 */}
          {(c.v ?? []).map((v) => (
            <button
              key={v}
              data-ev-value={v}
              onClick={() => go({ k: 'dim', id: dim, v })}
              className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] text-accent transition-colors hover:bg-accent/25"
            >
              {v}
            </button>
          ))}
          {c.source === 'fact' && (
            // 外部常识（行驶方向这类）没有证据句也没有出处，可信度不能被 UI 抹平
            <span className="rounded bg-surface-hi px-1.5 py-0.5 text-[11px] text-faint">
              常识补录
            </span>
          )}
        </p>
        {c.text ? (
          <p className="mt-1 text-xs leading-relaxed text-muted">{c.text}</p>
        ) : (
          <p className="mt-1 text-xs text-faint">原文这一节只有配图，没有文字说明。</p>
        )}
        {c.src && (
          <a
            data-ev
            href={`/guide/${c.src.slug}/#${c.src.anchor}`}
            className="mt-1 inline-block text-xs text-mint transition-colors hover:text-bright"
          >
            原文 · {c.src.heading ?? c.src.anchor} →
          </a>
        )}
      </div>
    </div>
  );

  // ── 维度视图：这个特征还有谁也有 ────────────────────────────────────
  const DimView = ({ d, pickedV }: { d: MetaDim; pickedV?: string | null }) => {
    const full = fullDim(d.id);

    // 取值 → 地区数。按覆盖广的排前面，与 feat-dims.json 里那份索引同一个口径
    const valueCount = new Map<string, Set<string>>();
    for (const c of full?.claims ?? [])
      for (const v of c.v ?? []) {
        if (!valueCount.has(v)) valueCount.set(v, new Set());
        valueCount.get(v)!.add(c.c);
      }
    const values = [...valueCount]
      .map(([v, codes]) => ({ v, n: codes.size }))
      .sort((a, b) => b.n - a.n || a.v.localeCompare(b.v, 'zh'));
    // 认不出的取值（改过词表的旧链接、或者证据还没到手）当没写，不让页面空着
    const picked = pickedV && valueCount.has(pickedV) ? pickedV : null;

    const shownClaims = (full?.claims ?? []).filter((c) => !picked || c.v?.includes(picked));
    const byRegion = new Map<string, Claim[]>();
    for (const c of shownClaims) {
      if (!byRegion.has(c.c)) byRegion.set(c.c, []);
      byRegion.get(c.c)!.push(c);
    }
    // 收到取值上时数的是筛出来的地区；没收就用服务端那个数（证据还在路上也有数可显）
    const nRegions = picked ? byRegion.size : d.regions;
    const groupOf = (code: string) => data?.regions[code]?.group ?? '';
    const order = [...byRegion.keys()].sort(
      (a, b) =>
        groupOf(a).localeCompare(groupOf(b), 'zh') || nameOf(a).localeCompare(nameOf(b), 'zh'),
    );

    return (
      <section
        data-meta="dim"
        data-meta-dim={d.id}
        data-regions={nRegions}
        data-meta-v={picked ?? undefined}
      >
        <p className="text-xs text-faint">{families[d.family] ?? d.family}</p>
        <h2 className="mt-1 text-2xl font-bold text-bright">
          {d.name}
          {picked && <span className="text-muted"> · {picked}</span>}
        </h2>
        <p className="mt-2 text-sm text-muted">
          <span data-meta-n className="tabular-nums text-body">{nRegions}</span> 个地区 ·{' '}
          <span className="tabular-nums">{picked ? shownClaims.length : d.claims}</span> 条断言
          {!picked && d.links > 0 && (
            <>
              {' · '}
              <span className="tabular-nums">{d.links}</span> 条作者写下的跨国参照
            </>
          )}
        </p>

        {/* 取值条。「一个特征 → 哪些地区也有」问到底就是这一层：整维的「围墙与栅栏」
            23 个地区说明不了什么，收到「木栅栏」上才是 12 个国家的候选名单。 */}
        {/* 没有取值条的维度不是坏了：句子和图都在，只是还没归受控取值，所以「哪些
            地区也有」这一层暂时问不出来。说出来比让人对着一堆断言猜哪里少了东西好。
            这行随标注推进自己消失，不用记着回来删。

            条件里的 `full` 不是多余的：完整断言是按需拉的（线上有 RTT，本地秒回），
            没到手时 values 也是空的——那一刻说「还没归取值」就是在说错话，有取值的
            维度会先闪一行假话再变成取值条。数目用服务端就有的 d.claims，不等 full，
            所以这行一出现就是准的（探针在线上抓到过「下面是 0 条」那一帧）。 */}
        {full && values.length === 0 && (
          <p data-meta-novalues className="mt-3 text-xs text-faint">
            这一维还没归受控取值，暂时不能按取值反查——下面是{' '}
            <span className="tabular-nums">{d.claims}</span> 条原文断言
          </p>
        )}

        {values.length > 0 && (
          <div data-meta-values className="mt-4 flex flex-wrap gap-1.5">
            <button
              data-meta-value=""
              onClick={() => go({ k: 'dim', id: d.id })}
              aria-pressed={!picked}
              className={`rounded-full px-2.5 py-1.5 text-xs transition-colors duration-150 ${
                picked ? 'bg-surface text-muted hover:bg-surface-hi hover:text-body' : 'bg-accent text-space'
              }`}
            >
              全部
            </button>
            {values.slice(0, VALUE_MAX).map(({ v, n }) => (
              <button
                key={v}
                data-meta-value={v}
                onClick={() => go({ k: 'dim', id: d.id, v: picked === v ? null : v })}
                aria-pressed={picked === v}
                className={`rounded-full px-2.5 py-1.5 text-xs transition-colors duration-150 ${
                  picked === v
                    ? 'bg-accent text-space'
                    : 'bg-surface text-muted hover:bg-surface-hi hover:text-body'
                }`}
              >
                {v}
                <span className="ml-1 tabular-nums opacity-70">{n}</span>
              </button>
            ))}
            {values.length > VALUE_MAX && (
              // 截断了就说截断了几个。默默少列几个取值，看起来就像那些取值不存在
              <span className="self-center text-xs text-faint">
                还有 {values.length - VALUE_MAX} 个取值只在 1 个地区出现
              </span>
            )}
          </div>
        )}

        {/* 这一页最要紧的一个动作：把这些地区同时点亮在地图上。
            写成 <a> 而不是按钮：可以中键开新页、可以复制链接发给人 */}
        <a
          data-meta-map
          href={`/?feat=${d.id}${picked ? `:${encodeURIComponent(picked)}` : ''}`}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-space transition-opacity duration-150 hover:opacity-90"
        >
          <Globe size={15} />
          在地图上点亮这 {nRegions} 个地区
        </a>

        {!data && !failed && <p className="mt-8 text-sm text-faint">证据加载中…</p>}
        {failed && (
          <p className="mt-8 text-sm text-muted">
            /data/features.json 请求失败。刷新一次；仍不行说明这次部署的产物不完整。
          </p>
        )}

        <ul className="mt-8 space-y-6">
          {order.map((code) => (
            <li key={code} className="border-t border-hairline pt-5">
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <button
                  data-region-card
                  data-code={code}
                  onClick={() => go({ k: 'region', code })}
                  className="text-sm font-semibold text-bright transition-colors hover:text-accent"
                >
                  {nameOf(code)}
                </button>
                {data?.regions[code]?.group && (
                  <span className="text-xs text-faint">{data.regions[code].group}</span>
                )}
                <a
                  href={`/?region=${code}`}
                  className="text-xs text-muted transition-colors hover:text-bright"
                >
                  在地图上看
                </a>
              </div>
              <div className="space-y-4">
                {byRegion.get(code)!.map((c, i) => (
                  <Evidence key={i} c={c} label={nameOf(code)} dim={d.id} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  // ── 地区视图：这个地区有哪些特征 ────────────────────────────────────
  const RegionView = ({ code }: { code: string }) => {
    const meta = regionByCode.get(code);
    const mine = (data?.dims ?? [])
      .map((d) => ({ d, claims: d.claims.filter((c) => c.c === code) }))
      .filter((x) => x.claims.length > 0);
    const rel = related?.get(code) ?? [];
    // 上面那节列过的排除掉，两节各说各的；只撞一个取值的不算「共同点最多」
    const relCodes = new Set(rel.map((r) => r.code));
    const shAll = (shared?.get(code) ?? []).filter((r) => r.n >= 2 && !relCodes.has(r.code));
    const sh = shAll.slice(0, SHARED_MAX);

    return (
      <section data-meta="region" data-meta-region={code}>
        <p className="text-xs text-faint">
          {data?.regions[code]?.kind === 'province' ? '省级行政区' : '国家或地区'} · {code}
        </p>
        <h2 className="mt-1 text-2xl font-bold text-bright">{nameOf(code)}</h2>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span>
            <span data-meta-n className="tabular-nums text-body">{mine.length}</span> 个维度有断言
          </span>
          {meta?.slug && (
            <a
              href={`/guide/${meta.slug}/`}
              className="text-mint transition-colors hover:text-bright"
            >
              读它的攻略 →
            </a>
          )}
          <a href={`/?region=${code}`} className="transition-colors hover:text-bright">
            在地图上看 →
          </a>
        </p>

        {!data && !failed && <p className="mt-8 text-sm text-faint">证据加载中…</p>}
        {data && mine.length === 0 && (
          // 174 个地区里有一批只被别人参照过（「与也门相同」），自己一条断言都没有。
          // 说清楚是「还没标」，不是「没有特征」
          <p className="mt-8 text-sm text-muted">
            这个地区还没有标注过的特征——它是被别处的攻略参照到才出现在这里的。
          </p>
        )}

        <ul className="mt-8 space-y-6">
          {mine.map(({ d, claims }) => (
            <li key={d.id} className="border-t border-hairline pt-5">
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
                <button
                  data-dim-link
                  data-code={d.id}
                  onClick={() => go({ k: 'dim', id: d.id })}
                  className="text-sm font-semibold text-bright transition-colors hover:text-accent"
                >
                  {d.name}
                </button>
                <span className="text-xs text-faint">
                  另有 {Math.max(0, (dimById.get(d.id)?.regions ?? 1) - 1)} 个地区也标了这一维
                </span>
              </div>
              <div className="space-y-4">
                {claims.map((c, i) => (
                  <Evidence key={i} c={c} label={d.name} dim={d.id} />
                ))}
              </div>
            </li>
          ))}
        </ul>

        {rel.length > 0 && (
          // 按 kind 分三段：需区分排在最前（那是读一篇攻略最常想问的下一句），
          // 相似其次，也有垫底。同一种关系里按命中条数再排。
          //
          // 以前是「国名 + 彩色徽章 + 截断的维度列表」一行按钮——读起来像 SaaS
          // dashboard，把作者原话挤没了。改成引用列表：每段标题说清关系类型，
          // 每条以一段作者原话（带出处链接）为主，国名作为锚点放在最前。整页
          // 信息密度其实差不多，但「这是攻略里写的」这件事能直接看出来。
          <section data-meta-rel className="mt-10 border-t border-hairline pt-6">
            <h3 className="text-sm font-semibold text-bright">相似或容易混的地区</h3>
            <p className="mt-1 text-xs text-faint">
              来自攻略正文里作者写下的跨国参照，不是算出来的相似度
            </p>
            {(['confusable', 'similar', 'same'] as const).map((k) => {
              const list = rel.filter((r) => r.kind === k);
              if (!list.length) return null;
              return (
                <div key={k} data-meta-rel-group={k} data-meta-rel-count={list.length} className="mt-5">
                  <p className="text-[11px] uppercase tracking-wider text-faint" title={KIND_HEAD[k]}>
                    {KIND_LABEL[k]} <span className="tabular-nums">· {list.length}</span>
                  </p>
                  <ul className="mt-2 space-y-4">
                    {list.map((r) => (
                      <li key={r.code} data-meta-rel-item={r.code} className="flex gap-3">
                        <button
                          onClick={() => go({ k: 'region', code: r.code })}
                          className="shrink-0 text-left"
                        >
                          <span className="block text-sm font-semibold text-bright transition-colors hover:text-accent">
                            {r.name}
                          </span>
                          {r.dims.length > 0 && (
                            <span className="mt-0.5 block text-[11px] text-faint">
                              {r.dims.join(' · ')}
                            </span>
                          )}
                        </button>
                        <div className="min-w-0 flex-1 border-l border-hairline pl-3">
                          {r.quotes.length === 0 && (
                            <p className="text-xs italic text-faint">
                              这条关系没有原文出处——只有自动从「与 X 相似」式标题抽出
                            </p>
                          )}
                          {r.quotes.map((q, qi) => {
                            // mine-mentions 抽出来的「原话」分两类：一类是真正写了
                            // 「在 X 也常见」「与 X 不同」这种句子（带句末标点或
                            // 较长，没有句号也按句读）；另一类是 A2 段那些「第 1.2
                            // 部分 - 与斯洛伐克不同」章节标题——短句，包引号就成了
                            // 「「第 1.2 部分 - 与斯洛伐克不同」」。判定：长度 > 20
                            // 视为句子（标题都很短），否则视为章节标签。
                            const isSentence = q.text.length > 20;
                            const href = q.src ? `/guide/${q.src.slug}/#${q.src.anchor}` : null;
                            return (
                              <blockquote
                                key={qi}
                                className="text-xs leading-relaxed text-body last:mb-0"
                              >
                                {isSentence ? (
                                  <>
                                    <span className="text-faint">「</span>
                                    {q.text}
                                    <span className="text-faint">」</span>
                                  </>
                                ) : (
                                  <span className="text-muted">{q.text}</span>
                                )}
                                {href && (
                                  <a
                                    href={href}
                                    className="ml-1 text-[11px] text-mint transition-colors hover:text-bright"
                                  >
                                    原文 · {q.src!.heading ?? q.src!.anchor} →
                                  </a>
                                )}
                              </blockquote>
                            );
                          })}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        )}

        {sh.length > 0 && (
          // 与上一节分开写是要紧的：那边是作者的原话，这边是我按标注算的。
          // 所以这里报的是「撞上了哪几个取值、共几个、落在几维」——每一条都能
          // 自己点进去核对，而不是一个「相似度 87%」那样没法验的数字
          //
          // 之前是「国名 + n 个取值 · n 维 + truncate 的取值列表」一行按钮——
          // truncate 把 5 个取值藏到只剩 3 个。现在改成两行：第一行国名 + 命中计数，
          // 第二行把所有撞上的取值铺出来 wrap 而不是截断，长就换行，不要再藏。
          <section data-meta-shared className="mt-10 border-t border-hairline pt-6">
            <h3 className="text-sm font-semibold text-bright">共同点最多的地区</h3>
            <p className="mt-1 text-xs text-faint">
              按手工标注的特征取值算的（不含行驶方向那批常识补录，人人都有，算它等于没算）
              {shAll.length > sh.length && (
                // 截断要说出来，与上一节同一条规矩
                <span data-shared-more={shAll.length - sh.length}>
                  ，另有 {shAll.length - sh.length} 个也撞上两个以上
                </span>
              )}
            </p>
            <ul className="mt-4 space-y-4">
              {sh.map((r) => (
                <li key={r.code} className="flex gap-3">
                  <button
                    onClick={() => go({ k: 'region', code: r.code })}
                    data-shared-code={r.code}
                    data-shared-n={r.n}
                    data-shared-label={`${r.n} 个取值 · ${r.nDims} 维`}
                    className="shrink-0 text-left"
                  >
                    <span className="block text-sm font-semibold text-bright transition-colors hover:text-accent">
                      {r.name}
                    </span>
                    <span className="mt-0.5 block text-[11px] tabular-nums text-faint">
                      {r.n} 个取值 · {r.nDims} 维
                    </span>
                  </button>
                  <p className="min-w-0 flex-1 border-l border-hairline pl-3 text-xs leading-relaxed text-body">
                    {r.values.join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    );
  };

  const byFamily = Object.entries(families)
    .map(([id, name]) => ({ id, name, list: dims.filter((d) => d.family === id) }))
    .filter((f) => f.list.length > 0);

  return (
    <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      {/* 导航。lg 以下就是页面顶部的一片胶囊，不做横向滚动条——390 宽上
          横滚容器里的选中项会滚到看不见的地方，比换行更难用 */}
      <nav className="mb-10 lg:sticky lg:top-20 lg:mb-0 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto">
        {byFamily.map((f) => (
          <div key={f.id} className="mb-4">
            <p className="mb-1.5 text-[11px] text-faint">{f.name}</p>
            <div className="flex flex-wrap gap-1.5">
              {f.list.map((d) => {
                const on = view.k === 'dim' && view.id === d.id;
                return (
                  <button
                    key={d.id}
                    data-dim={d.id}
                    onClick={() => go({ k: 'dim', id: d.id })}
                    aria-pressed={on}
                    className={`rounded-full px-2.5 py-1.5 text-xs transition-colors duration-150 ${
                      on ? 'bg-accent text-space' : 'bg-surface text-muted hover:bg-surface-hi hover:text-body'
                    }`}
                  >
                    {d.name}
                    <span className="ml-1 tabular-nums opacity-70">{d.regions}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div className="mt-6 border-t border-hairline pt-4">
          <label htmlFor="meta-pick" className="text-[11px] text-faint">
            按地区看
          </label>
          <input
            id="meta-pick"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="如 南非 / 越南"
            className="mt-1.5 min-h-11 w-full rounded-lg bg-surface px-3 text-xs text-bright outline-none placeholder:text-faint focus:bg-surface-hi lg:min-h-0 lg:py-2"
          />
          {q.trim() && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {hits.slice(0, PICK_MAX).map((r) => (
                <button
                  key={r.code}
                  data-pick={r.code}
                  onClick={() => go({ k: 'region', code: r.code })}
                  className="rounded-full bg-surface px-2.5 py-1.5 text-xs text-muted transition-colors hover:bg-surface-hi hover:text-body"
                >
                  {r.name}
                </button>
              ))}
              {hits.length === 0 && (
                <p className="text-xs text-muted">
                  这 {regions.length} 个有特征数据的地区里没有它
                </p>
              )}
              {hits.length > PICK_MAX && (
                <span className="self-center text-xs text-faint">
                  还有 {hits.length - PICK_MAX} 个
                </span>
              )}
            </div>
          )}
        </div>

        <p className="mt-6 text-[11px] leading-relaxed text-faint">
          词表里 {allDims} 个维度，其中 {dims.length} 个已有断言。没标的维度不出现在这儿，
          不用「暂无数据」占一格。
        </p>
      </nav>

      <div className="min-w-0">
        {view.k === 'dim' ? (
          <DimView d={dimById.get(view.id) ?? dims[0]} pickedV={view.v} />
        ) : (
          <RegionView code={view.code} />
        )}

        <p className="mt-12 border-t border-hairline pt-5 text-xs leading-relaxed text-faint">
          取值级的筛选（把「木杆」和「水泥杆」分开列）要等受控取值表建起来，
          现在每个维度直接把全部证据按地区列出来。想继续读原文就点每条证据下面的链接，
          锚点在构建期断言过一定跳得中。
          <a href="/quiz/" className="ml-2 inline-flex items-center gap-1 text-mint hover:text-bright">
            拿这些图去做题 <ArrowRight size={12} />
          </a>
        </p>
      </div>
    </div>
  );
}
