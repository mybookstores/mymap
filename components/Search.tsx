'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Pagefind 站内搜索。
 *
 * 索引与 UI 资源（/pagefind/*）由 postbuild 在 out/ 就位后现生成，仓库里没有、
 * next dev 下也不存在（必然 404）。所以只能运行期动态加载，且必须容忍缺失——
 * 否则本地开发一打开 /guides 就会报错。加载不到时整个搜索框静默消失，
 * 页面其余部分不受影响。
 */

interface PagefindUIOptions {
  element: HTMLElement;
  showImages?: boolean;
  showSubResults?: boolean;
  pageSize?: number;
  translations?: Record<string, string>;
}
declare global {
  interface Window {
    PagefindUI?: new (opts: PagefindUIOptions) => unknown;
  }
}

// 模块级单例：StrictMode 的二次挂载、以及将来多处引用都只注入一次 script/link
let loader: Promise<boolean> | null = null;
function loadPagefindUI(): Promise<boolean> {
  if (loader) return loader;
  loader = new Promise<boolean>((resolve) => {
    if (window.PagefindUI) return resolve(true);
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/pagefind/pagefind-ui.css';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = '/pagefind/pagefind-ui.js';
    js.onload = () => resolve(Boolean(window.PagefindUI));
    js.onerror = () => resolve(false); // 未建索引（dev）：静默降级
    document.head.appendChild(js);
  });
  return loader;
}

// UI 自带文案是英文，且不会按 <html lang> 自动切换，全部覆写
const ZH = {
  placeholder: '搜索攻略：国家、地名、路牌、车牌…',
  clear_search: '清除',
  load_more: '加载更多',
  search_label: '站内搜索',
  filters_label: '筛选',
  zero_results: '没有找到与「[SEARCH_TERM]」相关的攻略',
  many_results: '「[SEARCH_TERM]」找到 [COUNT] 篇',
  one_result: '「[SEARCH_TERM]」找到 [COUNT] 篇',
  alt_search: '没有「[SEARCH_TERM]」的结果，改为显示「[DIFFERENT_TERM]」',
  search_suggestion: '没有「[SEARCH_TERM]」的结果，可以试试：',
  searching: '正在搜索「[SEARCH_TERM]」…',
};

export default function Search() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    loadPagefindUI().then((ok) => {
      if (cancelled || !ok) return;
      host.innerHTML = ''; // 二次挂载时避免叠出两套 UI
      new window.PagefindUI!({
        element: host,
        // 攻略首图全是语雀外链大图，结果列表里逐条加载既慢又白打 CDN
        showImages: false,
        showSubResults: true, // 命中正文小节时直接给出章节锚点
        pageSize: 8,
        translations: ZH,
      });
      setReady(true);
    });
    return () => {
      cancelled = true;
      host.innerHTML = '';
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className="pf-search"
      // 资源缺失时不占位、不留空白边框
      style={ready ? undefined : { display: 'none' }}
    />
  );
}
