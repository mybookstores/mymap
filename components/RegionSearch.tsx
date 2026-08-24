'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RegionPin } from './MapView';
import { Close, Search } from './icons';

/**
 * 底部控件条里的搜索：146 个有攻略的地区 + 30 个特征维度（含 101 个受控取值）+ 50 篇专题攻略。
 *
 * 一开始这里刻意只搜地区，理由是「/guides 那边有 Pagefind 全文搜索，两套并列
 * 会让人猜这个框搜的是哪个」。地区部分照旧，但那 50 篇专题得进来——它们是
 * mapping 里归不到任何国家/省份的文档（比赛、电线杆Meta、语言文字、易混国家…），
 * 也就是说**地图上没有任何一条路能走到它们**，从首页出发只能先去 /guides 再翻目录。
 * 这不是跟全文搜索抢活：这里搜的是 50 个标题，Pagefind 搜的是 266 篇正文。
 *
 * 特征那一段是第三种东西：它不跳页，回车就地把地图切进筛选态（谁也有这个特征）。
 * 匹配的不只是维度名，还有 dims.json 里那串候选关键词和标注出来的受控取值——
 * 搜「木杆」「靠左」要落到「电线杆材质」「行驶方向」上，搜「黑白相间」「木栅栏」
 * 要直接落到那个取值上（只亮命中它的地区），都不该逼人先记住正式名。
 *
 * 三段的顺序是 地区 → 特征 → 专题：点地图仍是主路径，而特征排在专题前面，因为它
 * 留在这一页（换的是地图的看法），专题是走人（跳文章）。都给保底行数，见下面两个常量。
 *
 * 静息态是控件条上的一枚放大镜，点开才就地展开成输入框：首页「文字一个不留」
 * 是前提，不能塞一个常驻输入框；390 宽的屏幕上也放不下。
 */

const MAX_ROWS = 8;
/**
 * 专题与特征的保底行数。没有它，「国」（9 个地区 + 1 个特征 + 16 篇专题）「新」「大」
 * 这类常见前缀光地区就能占满 8 行，后两段一行都露不出来——加了等于没加。
 * 这坑在专题那次已经踩过一遍，所以特征进来时就一起配好。
 */
const TOPIC_SLOTS = 2;
const FEAT_SLOTS = 2;

export interface TopicPin {
  slug: string;
  title: string;
  group: string;
}

/** 维度下的一个受控取值 → 命中的地区码。只有 C 段标过的维度有 */
export interface FeatValue {
  v: string;
  regions: string[];
}

/** public/data/feat-dims.json 里的一个维度（features.json 的瘦身版，只有码没有证据） */
export interface FeatPin {
  id: string;
  name: string;
  family: string;
  /** dims.json 的候选关键词，也拿来当搜索的同义词 */
  kw: string[];
  claims: number;
  regions: string[];
  values: FeatValue[];
}

interface Props {
  pins: RegionPin[];
  topics: TopicPin[];
  feats: FeatPin[];
  onPick: (p: RegionPin) => void;
  onPickFeat: (d: FeatPin, v?: string | null) => void;
  onClose: () => void;
  /**
   * 搜索面板的展开方向与对齐：
   *   bottom  底部控件条用——面板往上冒，水平居中对齐
   *   top     右上角用——面板往下掉，右对齐
   * 默认 bottom（首页原本只在底部控件条里展开，新增的「右上也展开」要走 top）
   */
  placement?: 'bottom' | 'top';
}

type Row =
  | { k: 'region'; id: string; pin: RegionPin }
  /** v 非空 = 取值行，只点亮这个取值命中的地区；v 为 null = 整个维度 */
  | { k: 'feat'; id: string; feat: FeatPin; v: string | null; regions: string[] }
  | { k: 'topic'; id: string; topic: TopicPin };

/** 分段小标题。地区不给标题——它是默认那一段，写出来只是多一行 */
const HEAD: Record<Row['k'], string | null> = {
  region: null,
  feat: '特征（在地图上点亮所有也有它的地区）',
  topic: '专题攻略',
};

const topicHref = (t: TopicPin) => `/guide/${t.slug}/`;

/** 子串命中的最靠前位置，0 即前缀命中，-1 是没中 */
function hitAt(q: string, ...fields: (string | undefined)[]) {
  let at = -1;
  for (const f of fields) {
    if (!f) continue;
    const i = f.toLowerCase().indexOf(q);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  return at;
}

/**
 * 三类各自排序再拼起来：地区按「前缀命中 → 篇数多」，特征按下面那段的规矩，
 * 专题按「前缀命中 → 名字」。地区匹配 name 和 alias（印度尼西亚 / 印尼 都能搜到），
 * 特征匹配维度名、候选关键词和受控取值，专题匹配标题和分组
 * （搜「比赛」出 9 篇娱乐赛/组队赛，它们标题里没有「比赛」二字）。
 */
function rank(pins: RegionPin[], feats: FeatPin[], topics: TopicPin[], query: string): Row[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rs = pins
    .map((p) => ({ p, at: hitAt(q, p.name, p.alias) }))
    .filter((h) => h.at >= 0)
    .sort(
      (a, b) =>
        Number(b.at === 0) - Number(a.at === 0) ||
        b.p.count - a.p.count ||
        a.p.name.localeCompare(b.p.name, 'zh'),
    );
  /**
   * 特征段有两种行：**取值行**（只点亮这个取值命中的地区）和**维度行**（整维全亮）。
   * 同为前缀命中时取值行排前面——搜「靠左」要的是那 34 个左行地区，而「行驶方向」
   * 整维 129 个把右行的 92 个也点亮了，等于没筛。反过来搜「行驶」（维度名前缀）
   * 维度行仍在最前，两级粒度都留在名单里，不替人做主。
   */
  const fs = feats
    .flatMap((d) => [
      ...d.values
        .map((x) => ({ d, v: x.v as string | null, regions: x.regions, at: hitAt(q, x.v), tier: 0 }))
        .filter((h) => h.at >= 0),
      { d, v: null, regions: d.regions, at: hitAt(q, d.name, ...d.kw), tier: 1 },
    ])
    .filter((h) => h.at >= 0)
    .sort(
      (a, b) =>
        Number(b.at === 0) - Number(a.at === 0) ||
        a.tier - b.tier ||
        b.regions.length - a.regions.length ||
        (a.v ?? a.d.name).localeCompare(b.v ?? b.d.name, 'zh'),
    );
  const ts = topics
    .map((t) => ({ t, at: hitAt(q, t.title, t.group) }))
    .filter((h) => h.at >= 0)
    .sort(
      (a, b) =>
        Number(b.at === 0) - Number(a.at === 0) || a.t.title.localeCompare(b.t.title, 'zh'),
    );
  // 先给后两段扣下保底额度，剩下的全归地区；两段谁不满，额度让给排在前面的
  const nR = Math.min(
    rs.length,
    MAX_ROWS - Math.min(fs.length, FEAT_SLOTS) - Math.min(ts.length, TOPIC_SLOTS),
  );
  const nF = Math.min(fs.length, MAX_ROWS - nR - Math.min(ts.length, TOPIC_SLOTS));
  return [
    ...rs.slice(0, nR).map((h): Row => ({ k: 'region', id: `${h.p.kind}-${h.p.code}`, pin: h.p })),
    ...fs.slice(0, nF).map(
      (h): Row => ({
        k: 'feat',
        id: `feat-${h.d.id}${h.v ? `-${h.v}` : ''}`,
        feat: h.d,
        v: h.v,
        regions: h.regions,
      }),
    ),
    ...ts
      .slice(0, MAX_ROWS - nR - nF)
      .map((h): Row => ({ k: 'topic', id: `topic-${h.t.slug}`, topic: h.t })),
  ];
}

export default function RegionSearch({
  pins,
  topics,
  feats,
  onPick,
  onPickFeat,
  onClose,
  placement = 'bottom',
}: Props) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const rows = useMemo(() => rank(pins, feats, topics, q), [pins, feats, topics, q]);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setActive(0), [q]);

  // 点专题走的是 Link 的默认跳转（中键、右键复制链接都还在），键盘回车没有
  // 默认行为可借，只能自己推一把——两边用同一个 topicHref，不会走岔
  const activate = (r: Row) => {
    if (r.k === 'region') onPick(r.pin);
    else if (r.k === 'feat') onPickFeat(r.feat, r.v);
    else router.push(topicHref(r.topic));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown' && rows.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % rows.length);
    } else if (e.key === 'ArrowUp' && rows.length) {
      e.preventDefault();
      setActive((i) => (i - 1 + rows.length) % rows.length);
    } else if (e.key === 'Enter' && rows[active]) {
      e.preventDefault();
      activate(rows[active]);
    }
  };

  const rowCls = (on: boolean) =>
    `flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors duration-100 ${
      on ? 'bg-surface-hi text-bright' : 'text-body'
    }`;
  // 点结果那一下会先让输入框失焦，onBlur 就把整个列表收了。摁住焦点，
  // 于是走到 onBlur 的都是真的点到别处去了
  const hold = (e: React.MouseEvent) => e.preventDefault();

  return (
    <div className="relative flex items-center">
      <span aria-hidden className="pl-3 pr-1.5 text-muted">
        <Search size={14} />
      </span>
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={onClose}
        role="combobox"
        aria-expanded={rows.length > 0}
        aria-controls="region-search-list"
        aria-activedescendant={rows[active] ? `region-opt-${rows[active].id}` : undefined}
        aria-label="搜索地区、特征或专题"
        placeholder="搜地区、特征，如 印尼 / 木杆"
        className="min-h-11 w-48 bg-transparent py-1.5 text-xs text-bright outline-none placeholder:text-muted sm:min-h-0 sm:w-64"
      />
      <button
        onMouseDown={hold}
        onClick={onClose}
        aria-label="关闭搜索"
        className="flex min-h-11 items-center rounded-full px-3 text-muted transition-colors duration-150 hover:text-bright sm:min-h-0 sm:py-1.5"
      >
        <Close size={14} />
      </button>

      {q.trim() && (
        <div
          id="region-search-list"
          role="listbox"
          aria-label="地区、特征与专题搜索结果"
          // bottom（默认）：面板向上冒，水平居中对齐输入框——底部控件条就这一条，
          // 居中是为了左不贴搜索按钮、右不贴「猜国家」，两边都不会出屏。
          // top（右上角用）：面板向下掉，右对齐到输入框右沿——避免越出视口右缘。
          // 两种都按 w-[min(22rem,calc(100vw-2.5rem))] 卡死宽度，窄屏收成全屏留 1.25rem。
          className={`absolute z-30 w-[min(22rem,calc(100vw-2.5rem))] overflow-hidden rounded-2xl bg-surface p-1 shadow-[var(--shadow-lift)] ${
            placement === 'top'
              ? 'top-full right-0 mt-2'
              : 'bottom-full left-1/2 mb-2 -translate-x-1/2'
          }`}
        >
          {rows.length === 0 ? (
            <p className="px-3 py-2 text-xs text-muted">
              没有找到相关地区、特征或专题
              <a href="/guides/" onMouseDown={hold} className="ml-2 text-mint hover:underline">
                去全部攻略里搜正文
              </a>
            </p>
          ) : (
            rows.map((r, i) => {
              const on = i === active;
              // 三段各自连续（rank 是按段拼的），所以「上一行不是同一类」就是这一段的
              // 开头。aria-hidden：listbox 的孩子只该是 option，这行小字是给眼睛看的，
              // 读屏那边靠 aria-activedescendant + 行内文字定位，不缺信息
              const head = HEAD[r.k] && (i === 0 || rows[i - 1].k !== r.k);
              return (
                <Fragment key={r.id}>
                  {head && (
                    <p aria-hidden className="px-3 pb-0.5 pt-1.5 text-[10px] text-faint">
                      {HEAD[r.k]}
                    </p>
                  )}
                  {r.k === 'feat' ? (
                    // 特征行不跳页：就地把地图切进筛选态，所以是 button 不是链接。
                    // data-feat 给探针认段用——三段现在有两段都是 button，
                    // 光看标签名分不出「地区」和「特征」了
                    <button
                      id={`region-opt-${r.id}`}
                      data-feat={r.feat.id}
                      data-feat-v={r.v ?? undefined}
                      role="option"
                      aria-selected={on}
                      onMouseDown={hold}
                      onClick={() => onPickFeat(r.feat, r.v)}
                      onMouseEnter={() => setActive(i)}
                      className={rowCls(on)}
                    >
                      {/* 取值行把取值写在前面（那才是搜的那个词），维度名压成灰的跟在后面，
                          和地区行的「印度尼西亚 · 印尼」是同一个写法 */}
                      <span className="truncate">
                        {r.v ?? r.feat.name}
                        {r.v && <span className="text-muted"> · {r.feat.name}</span>}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted">
                        {r.regions.length} 个地区
                      </span>
                    </button>
                  ) : r.k === 'region' ? (
                    <button
                      id={`region-opt-${r.id}`}
                      role="option"
                      aria-selected={on}
                      onMouseDown={hold}
                      onClick={() => onPick(r.pin)}
                      onMouseEnter={() => setActive(i)}
                      className={rowCls(on)}
                    >
                      <span className="truncate">
                        {r.pin.name}
                        {r.pin.alias && <span className="text-muted"> · {r.pin.alias}</span>}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted">{r.pin.count} 篇</span>
                    </button>
                  ) : (
                    // prefetch={false}：攻略页的 RSC payload 单篇最高 1MB，
                    // 打个字就预取八篇，和 /guides 那 266 个 Link 是同一笔账
                    <Link
                      href={topicHref(r.topic)}
                      prefetch={false}
                      id={`region-opt-${r.id}`}
                      role="option"
                      aria-selected={on}
                      onMouseDown={hold}
                      onMouseEnter={() => setActive(i)}
                      className={rowCls(on)}
                    >
                      <span className="truncate">{r.topic.title}</span>
                      <span className="shrink-0 text-[11px] text-muted">{r.topic.group}</span>
                    </Link>
                  )}
                </Fragment>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
