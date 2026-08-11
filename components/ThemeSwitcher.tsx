'use client';

/**
 * ⚠️ 临时件：给作者比对六套配色用的。定稿后整个文件删除，
 * 选中那套的色值写死进 globals.css 的 @theme，layout 里的首屏脚本一并摘掉。
 *
 * 所以这里不追求做成正式功能：没有键盘方向键漫游、没有过渡动画、
 * 图标就是三个色点（配色本身就是最好的图标，再挂个调色板图标是多余的）。
 */

import { useEffect, useRef, useState } from 'react';
import { useTheme } from '@/components/ThemeProvider';
import { THEMES } from '@/lib/theme';

function Dots({ colors }: { colors: readonly string[] }) {
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-[3px]">
      {colors.map((c, i) => (
        <span
          key={i}
          className="h-2.5 w-2.5 rounded-full ring-1 ring-inset ring-black/10"
          style={{ background: c }}
        />
      ))}
    </span>
  );
}

export default function ThemeSwitcher({ className = '' }: { className?: string }) {
  const { theme, setThemeId } = useTheme();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // 点外面收起。展开态挡着地图左下角，不该赖着不走
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    // 列表在 DOM 里排在按钮前面，所以 flex-col 时它在上（向上展开）。
    // 小屏这枚胶囊贴在左上角，得反过来向下展开——col-reverse 一行搞定，不用 JS 测位置。
    <div ref={boxRef} className={`flex flex-col-reverse items-start gap-2 sm:flex-col ${className}`}>
      {open && (
        <div
          role="listbox"
          aria-label="配色"
          className="w-56 rounded-xl bg-surface p-1.5 shadow-[var(--shadow-lift)]"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] text-faint">
            临时预览 · 定稿后移除
          </p>
          {THEMES.map((t) => {
            const on = t.id === theme.id;
            return (
              <button
                key={t.id}
                role="option"
                aria-selected={on}
                onClick={() => setThemeId(t.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 ${
                  on ? 'bg-surface-hi' : 'hover:bg-surface-hi'
                }`}
              >
                <Dots colors={t.swatch} />
                <span className={`text-xs ${on ? 'text-bright' : 'text-body'}`}>
                  {t.name}
                </span>
                <span className="ml-auto text-[11px] text-faint">
                  {t.mode === 'dark' ? '暗' : '明'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="切换配色（临时预览）"
        className="flex items-center gap-2 rounded-full bg-surface px-3 py-2 shadow-[var(--shadow-lift)] transition-colors duration-150 hover:bg-surface-hi"
      >
        <Dots colors={theme.swatch} />
        <span className="text-xs text-muted">配色</span>
      </button>
    </div>
  );
}
