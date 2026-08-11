'use client';

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
} from 'react';
import {
  applyTheme,
  themeById,
  THEMES,
  THEME_STORAGE_KEY,
  type Theme,
} from '@/lib/theme';

interface Ctx {
  theme: Theme;
  setThemeId: (id: string) => void;
}

const ThemeCtx = createContext<Ctx>({ theme: THEMES[0], setThemeId: () => {} });

export const useTheme = () => useContext(ThemeCtx);

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  // 初值必须是常量：服务端渲染不到 localStorage，用 state 初始化器去读会导致
  // 水合不一致。CSS 变量此时早已由 layout 里的内联脚本套好，所以这里晚一帧
  // 对齐 id 不会有任何视觉变化——只影响切换器上「当前是哪套」那个勾。
  const [id, setId] = useState(THEMES[0].id);

  useLayoutEffect(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved && saved !== id) setId(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setThemeId = useCallback((next: string) => {
    const t = themeById(next);
    applyTheme(t);
    setId(t.id);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, t.id);
    } catch {
      // 隐私模式下 localStorage 会抛，主题照样生效，只是不记住
    }
  }, []);

  return (
    <ThemeCtx.Provider value={{ theme: themeById(id), setThemeId }}>
      {children}
    </ThemeCtx.Provider>
  );
}
