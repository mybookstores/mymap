'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RegionPin } from './MapView';
import { Close, Search } from './icons';

/**
 * 底部控件条里的搜索：146 个有攻略的地区 + 50 篇专题攻略。
 *
 * 一开始这里刻意只搜地区，理由是「/guides 那边有 Pagefind 全文搜索，两套并列
 * 会让人猜这个框搜的是哪个」。地区部分照旧，但那 50 篇专题得进来——它们是
 * mapping 里归不到任何国家/省份的文档（比赛、电线杆Meta、语言文字、易混国家…），
 * 也就是说**地图上没有任何一条路能走到它们**，从首页出发只能先去 /guides 再翻目录。
 * 这不是跟全文搜索抢活：这里搜的是 50 个标题，Pagefind 搜的是 266 篇正文。
 *
 * 地区永远排在专题前面（点地图是主路径），但给专题留两行地板，见 TOPIC_SLOTS。
 *
 * 静息态是控件条上的一枚放大镜，点开才就地展开成输入框：首页「文字一个不留」
 * 是前提，不能塞一个常驻输入框；390 宽的屏幕上也放不下。
 */

const MAX_ROWS = 8;
/**
 * 专题的保底行数。没有它，「国」（9 个地区 + 16 篇专题）「新」「大」这类常见前缀
 * 光地区就能占满 8 行，专题一行都露不出来——加了等于没加。
 */
const TOPIC_SLOTS = 2;

export interface TopicPin {
  slug: string;
  title: string;
  group: string;
}

interface Props {
  pins: RegionPin[];
  topics: TopicPin[];
  onPick: (p: RegionPin) => void;
  onClose: () => void;
}

type Row =
  | { k: 'region'; id: string; pin: RegionPin }
  | { k: 'topic'; id: string; topic: TopicPin };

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
 * 两类各自排序再拼起来：地区按「前缀命中 → 篇数多」，专题按「前缀命中 → 名字」。
 * 地区匹配 name 和 alias（印度尼西亚 / 印尼 都能搜到），专题匹配标题和分组
 * （搜「比赛」出 9 篇娱乐赛/组队赛，它们标题里没有「比赛」二字）。
 */
function rank(pins: RegionPin[], topics: TopicPin[], query: string): Row[] {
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
  const ts = topics
    .map((t) => ({ t, at: hitAt(q, t.title, t.group) }))
    .filter((h) => h.at >= 0)
    .sort(
      (a, b) =>
        Number(b.at === 0) - Number(a.at === 0) || a.t.title.localeCompare(b.t.title, 'zh'),
    );
  const keep = Math.min(rs.length, MAX_ROWS - Math.min(ts.length, TOPIC_SLOTS));
  return [
    ...rs
      .slice(0, keep)
      .map((h): Row => ({ k: 'region', id: `${h.p.kind}-${h.p.code}`, pin: h.p })),
    ...ts.slice(0, MAX_ROWS - keep).map((h): Row => ({ k: 'topic', id: `topic-${h.t.slug}`, topic: h.t })),
  ];
}

export default function RegionSearch({ pins, topics, onPick, onClose }: Props) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const rows = useMemo(() => rank(pins, topics, q), [pins, topics, q]);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setActive(0), [q]);

  // 点专题走的是 Link 的默认跳转（中键、右键复制链接都还在），键盘回车没有
  // 默认行为可借，只能自己推一把——两边用同一个 topicHref，不会走岔
  const activate = (r: Row) => {
    if (r.k === 'region') onPick(r.pin);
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
        aria-label="搜索地区或专题"
        placeholder="搜地区或专题，如 印尼 / 电线杆"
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
          aria-label="地区与专题搜索结果"
          // 比输入框那一行宽：地区名短，专题标题动辄十几二十个全角字，跟输入框
          // 同宽时三篇「各国电线杆meta大汇总（…）」会在同一个字上被 truncate 切掉，
          // 剩下的三行一模一样。上限 22rem，窄屏收成 100vw-2.5rem；居中对齐是因为
          // 整条 pill 本来就居中，面板跟着中线走两边都不会出屏。
          className="absolute bottom-full left-1/2 mb-2 w-[min(22rem,calc(100vw-2.5rem))] -translate-x-1/2 overflow-hidden rounded-2xl bg-surface p-1 shadow-[var(--shadow-lift)]"
        >
          {rows.length === 0 ? (
            <p className="px-3 py-2 text-xs text-muted">
              没有找到相关地区或专题
              <a href="/guides/" onMouseDown={hold} className="ml-2 text-mint hover:underline">
                去全部攻略里搜正文
              </a>
            </p>
          ) : (
            rows.map((r, i) => {
              const on = i === active;
              // 专题一定排在地区之后，所以「上一行不是专题」就是这一段的开头。
              // aria-hidden：listbox 的孩子只该是 option，这行小字是给眼睛看的，
              // 读屏那边靠 aria-activedescendant + 行内文字定位，不缺信息
              const head = r.k === 'topic' && (i === 0 || rows[i - 1].k !== 'topic');
              return (
                <Fragment key={r.id}>
                  {head && (
                    <p aria-hidden className="px-3 pb-0.5 pt-1.5 text-[10px] text-faint">
                      专题攻略
                    </p>
                  )}
                  {r.k === 'region' ? (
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
