/**
 * 站内线性图标。
 *
 * 之前 UI 上散着 🌐 🗺️ 🧭 🛰️ 四个 emoji——系统字体把它们渲染成彩色位图，
 * 混在整站单色青蓝里格外扎眼，而且各平台长得都不一样。换成自绘 SVG 后描边
 * 粗细、端点、尺寸全站统一，颜色跟着 currentColor 走。
 *
 * 不引图标库：只用到 8 个，自绘的字节数远小于任何 npm 包的 tree-shake 残留，
 * 也和全站「字体走系统栈、搜索用构建产物」的零外部依赖取向一致。
 *
 * 没有 'use client'——纯函数组件，服务端页面和客户端组件都能直接引。
 * 一律 aria-hidden：图标要么旁边就是文字，要么外层按钮自带 aria-label。
 */

interface IconProps {
  size?: number;
  className?: string;
}

function Svg({
  size = 18,
  className,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** 3D 地球投影 */
export function Globe(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z" />
    </Svg>
  );
}

/** 准星：看图猜国家（/quiz） */
export function Target(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" />
    </Svg>
  );
}

/** 答对 */
export function Check(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M20 6 9 17l-5-5" />
    </Svg>
  );
}

/** 2D 平面投影 */
export function MapFlat(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7Z" />
      <path d="M9 4v13M15 7v13" />
    </Svg>
  );
}

export function ArrowLeft(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M19 12H5" />
      <path d="m11 18-6-6 6-6" />
    </Svg>
  );
}

export function ArrowRight(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </Svg>
  );
}

export function Close(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}

/** 下钻到分省 */
export function Layers(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m12 3 9 5-9 5-9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </Svg>
  );
}

/** 底部控件条里的地区搜索 */
export function Search(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.6-3.6" />
    </Svg>
  );
}

/** 空状态：这片区域还没有收录 */
export function MapPinOff(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 21s7-6.3 7-11a7 7 0 0 0-11.9-5" />
      <path d="M5.3 7.2A7 7 0 0 0 5 10c0 4.7 7 11 7 11" />
      <path d="M10.2 8.2a2.5 2.5 0 0 0 3.5 3.5" />
      <path d="m3 3 18 18" />
    </Svg>
  );
}

/** 全部攻略（/guides）——打开的书 */
export function Book(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 1 4 17.5Z" />
      <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 0 1.5-1.5Z" />
      <path d="M11 4v15" />
    </Svg>
  );
}

/** 特征反查（/meta）——堆叠的方块表示一张表 */
export function Grid(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1" />
      <rect x="13" y="3.5" width="7.5" height="7.5" rx="1" />
      <rect x="3.5" y="13" width="7.5" height="7.5" rx="1" />
      <rect x="13" y="13" width="7.5" height="7.5" rx="1" />
    </Svg>
  );
}
