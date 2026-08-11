'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { RegionPin } from './MapView';
import { Close, Search } from './icons';

/**
 * 底部控件条里的地区搜索。
 *
 * 只搜地区（146 个有攻略的国家/省份），不搜正文——/guides 那边已经有 Pagefind
 * 覆盖全部 266 篇，两套搜索并列只会让人猜「这个框搜的是哪个」。
 *
 * 静息态是控件条上的一枚放大镜，点开才就地展开成输入框：首页「文字一个不留」
 * 是前提，不能塞一个常驻输入框；390 宽的屏幕上也放不下。
 */

const MAX_ROWS = 8;

interface Props {
  pins: RegionPin[];
  onPick: (p: RegionPin) => void;
  onClose: () => void;
}

/** 前缀命中优先 → 篇数多的优先。子串匹配 name 和 alias（印度尼西亚 / 印尼 都能搜到） */
function rank(pins: RegionPin[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: { p: RegionPin; at: number }[] = [];
  for (const p of pins) {
    let at = -1;
    for (const n of [p.name, p.alias]) {
      if (!n) continue;
      const i = n.toLowerCase().indexOf(q);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) hits.push({ p, at });
  }
  hits.sort(
    (a, b) =>
      Number(b.at === 0) - Number(a.at === 0) ||
      b.p.count - a.p.count ||
      a.p.name.localeCompare(b.p.name, 'zh'),
  );
  return hits.slice(0, MAX_ROWS).map((h) => h.p);
}

export default function RegionSearch({ pins, onPick, onClose }: Props) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => rank(pins, q), [pins, q]);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setActive(0), [q]);

  const key = (p: RegionPin) => `${p.kind}-${p.code}`;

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
      onPick(rows[active]);
    }
  };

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
        // 点结果那一下会先让输入框失焦；列表项上 onMouseDown 已经 preventDefault
        // 把焦点摁住了，所以走到这里的 blur 都是真的点到别处去了
        onBlur={onClose}
        role="combobox"
        aria-expanded={rows.length > 0}
        aria-controls="region-search-list"
        aria-activedescendant={rows[active] ? `region-opt-${key(rows[active])}` : undefined}
        aria-label="搜索地区"
        placeholder="搜地区，如 印尼 / 北京"
        className="min-h-11 w-48 bg-transparent py-1.5 text-xs text-bright outline-none placeholder:text-muted sm:min-h-0 sm:w-64"
      />
      <button
        onMouseDown={(e) => e.preventDefault()}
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
          aria-label="地区搜索结果"
          className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-2xl bg-surface p-1 shadow-[var(--shadow-lift)]"
        >
          {rows.length === 0 ? (
            <p className="px-3 py-2 text-xs text-muted">
              没有找到相关地区
              <a
                href="/guides/"
                onMouseDown={(e) => e.preventDefault()}
                className="ml-2 text-mint hover:underline"
              >
                去全部攻略里搜正文
              </a>
            </p>
          ) : (
            rows.map((p, i) => (
              <button
                key={key(p)}
                id={`region-opt-${key(p)}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(p)}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors duration-100 ${
                  i === active ? 'bg-surface-hi text-bright' : 'text-body'
                }`}
              >
                <span className="truncate">
                  {p.name}
                  {p.alias && <span className="text-muted"> · {p.alias}</span>}
                </span>
                <span className="shrink-0 text-[11px] text-muted">{p.count} 篇</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
