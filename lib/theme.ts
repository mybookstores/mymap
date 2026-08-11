/**
 * 六套配色。纯数据，服务端（layout 里生成首屏脚本）和客户端都要 import，
 * 所以这里不能有 'use client'，也不能碰 window。
 *
 * 为什么要这一层：前三轮都在删元素，用户还是说「有 AI 味」。问题不在元素多寡，
 * 在这套视觉语言本身——深空黑 + 电光青 #5cc8ff + 磨砂玻璃 + 星野，是 2023 年
 * 起 LLM 生成 dashboard 的模板长相。要换的是底色、强调色和材质。
 *
 * 三条硬约束，六套都守：
 *   1. UI 灰阶饱和度 ≤ 8%——彩色的灰是廉价感的主要来源；
 *   2. 强调色饱和度 ≤ 55%，且全站只出现在「当前状态」上（选中区、当前投影、主攻略）；
 *   3. 热力色阶走成熟的 sequential ramp（明度单调、色相位移小），
 *      不用「暗蓝 → 电光青」那种霓虹渐变——它在 0 篇和 10 篇之间读不出中间档。
 *
 * ui / raw 里的值会被逐个 setProperty 到 <html> 的行内样式上，盖住 globals.css
 * 的 @theme 默认值。变量名沿用已有的那批，所以所有 Tailwind class 都不用动。
 */

export type ThemeMode = 'dark' | 'light';

export interface MapTheme {
  /** 海洋 = 页面底色，球外太空另由 sky 决定 */
  ocean: string;
  /** 0 篇攻略的陆地 */
  land: string;
  /** 1 / 2 / 4 / 7 / 10 篇的填充，与 MapView 的 interpolate 档位一一对应 */
  ramp: [string, string, string, string, string];
  hover: string;
  selected: string;
  /** 国界描边：0 篇 / 3 篇 / 10 篇三档，随收录数微微提亮 */
  line: string;
  lineMid: string;
  lineHi: string;
  /** 选中 / 悬停时沿边的辉光，也是九段线辉光 */
  glow: string;
  nineDash: string;
  label: string;
  labelHalo: string;
  sky: string;
  horizon: string;
  fog: string;
  /**
   * 大气层强度（zoom 0 处的 atmosphere-blend，往高缩放递减到 0）。
   * MapLibre 的大气不是简单的叠色，是一层带散射模型的着色器：它在暖色陆地上会
   * 把边缘染出一圈发绿的补色。冷色系（三套暗色 + 霜白）散射出来就是自然的蓝雾，
   * 给满值 0.75；纸白 / 赤陶这种暖底必须压到 0.3，否则球体左上缘一圈绿。
   */
  atmosphere: number;
}

export interface Theme {
  id: string;
  name: string;
  mode: ThemeMode;
  /** 切换器上的三色圆点：底 / 陆地中段 / 强调 */
  swatch: [string, string, string];
  /** → --color-<key>，Tailwind 的 bg-* text-* border-* 直接吃 */
  ui: {
    space: string;
    'space-deep': string;
    surface: string;
    'surface-hi': string;
    hairline: string;
    panel: string;
    scrim: string;
    bright: string;
    body: string;
    muted: string;
    faint: string;
    accent: string;
    mint: string;
  };
  /** → --<key>，不走 Tailwind 调色板的那几个 */
  raw: {
    backdrop: string;
    shadow: string;
    'shadow-lift': string;
  };
  map: MapTheme;
}

/** 地图背景的氛围层。暗色用极淡的主色晕染，明色几乎只是一点纸面不匀 */
const backdrop = (a: string, b: string, c: [string, string, string]) =>
  `radial-gradient(ellipse 90% 70% at 50% 12%,${a},transparent 60%),` +
  `radial-gradient(ellipse 70% 60% at 82% 88%,${b},transparent 55%),` +
  `radial-gradient(circle at 50% 40%,${c[0]} 0%,${c[1]} 55%,${c[2]} 100%)`;

export const THEMES: Theme[] = [
  {
    // FT / 经济学人的暗色图表：中性灰阶 + 一点琥珀。整套里唯一没有色相的底，
    // 因此热力色阶自己就是唯一的「颜色信息」
    id: 'graphite',
    name: '石墨',
    mode: 'dark',
    swatch: ['#0e0e10', '#5a5a64', '#e8a33d'],
    ui: {
      space: '#0e0e10',
      'space-deep': '#0a0a0c',
      surface: '#18181b',
      'surface-hi': '#232328',
      hairline: '#ffffff14',
      panel: '#131316f2',
      scrim: '#00000073',
      bright: '#f4f4f5',
      body: '#cfcfd4',
      muted: '#8e8e96',
      faint: '#64646c',
      accent: '#e8a33d',
      mint: '#93b0a6',
    },
    raw: {
      backdrop: backdrop('rgba(232,163,61,0.055)', 'rgba(255,255,255,0.035)', [
        '#131316',
        '#0d0d10',
        '#0a0a0c',
      ]),
      shadow: 'rgba(0,0,0,0.8)',
      'shadow-lift': '0 10px 34px rgba(0,0,0,0.55)',
    },
    map: {
      ocean: '#0e0e10',
      land: '#212124',
      ramp: ['#303036', '#43434b', '#5a5a64', '#767681', '#9a9aa6'],
      hover: '#5b5b66',
      selected: '#b8863f',
      line: '#38383f',
      lineMid: '#4d4d56',
      lineHi: '#6a6a74',
      glow: '#e8a33d',
      nineDash: '#a8a8b4',
      label: '#e4e4e8',
      labelHalo: '#0a0a0c',
      sky: '#101013',
      horizon: '#3a3a42',
      fog: '#0c0c0f',
      atmosphere: 0.75,
    },
  },
  {
    // 现有深空配色的降噪版：色相不变，饱和度砍掉一半，强调色从电光青换成近白。
    // 「当前状态」用亮度而不是颜色去标，是新闻图表的做法
    id: 'indigo',
    name: '靛蓝',
    mode: 'dark',
    swatch: ['#0f1218', '#42607f', '#dde5ef'],
    ui: {
      space: '#0f1218',
      'space-deep': '#0a0d12',
      surface: '#171c25',
      'surface-hi': '#212836',
      hairline: '#ffffff14',
      panel: '#12161ef2',
      scrim: '#00000073',
      bright: '#eef2f7',
      body: '#c3cbd6',
      muted: '#8492a3',
      faint: '#5c6a7a',
      accent: '#dde5ef',
      mint: '#8fb0c9',
    },
    raw: {
      backdrop: backdrop('rgba(108,150,187,0.10)', 'rgba(84,122,157,0.07)', [
        '#131822',
        '#0e1219',
        '#0a0d12',
      ]),
      shadow: 'rgba(0,0,0,0.8)',
      'shadow-lift': '0 10px 34px rgba(0,0,0,0.55)',
    },
    map: {
      ocean: '#0f1218',
      land: '#1c212b',
      ramp: ['#263446', '#334862', '#42607f', '#547a9d', '#6c96bb'],
      hover: '#587592',
      selected: '#b9cde0',
      line: '#2b3341',
      lineMid: '#3b4a5f',
      lineHi: '#526780',
      glow: '#dde5ef',
      nineDash: '#8fb2d6',
      label: '#d7e2ee',
      labelHalo: '#0a0d12',
      sky: '#0d1119',
      horizon: '#2b4260',
      fog: '#0b0e15',
      atmosphere: 0.75,
    },
  },
  {
    // 老海图：墨绿底 + 旧金。九段线跟着走金色，正好是海图上界线的画法
    id: 'pine',
    name: '深松',
    mode: 'dark',
    swatch: ['#0b0f0e', '#405a50', '#c9a227'],
    ui: {
      space: '#0b0f0e',
      'space-deep': '#070a09',
      surface: '#141a18',
      'surface-hi': '#1d2523',
      hairline: '#ffffff14',
      panel: '#0e1413f2',
      scrim: '#00000073',
      bright: '#eef2ee',
      body: '#c2ccc5',
      muted: '#83938a',
      faint: '#5b6a62',
      accent: '#c9a227',
      mint: '#7fa98f',
    },
    raw: {
      backdrop: backdrop('rgba(201,162,39,0.055)', 'rgba(104,139,123,0.08)', [
        '#101715',
        '#0a100e',
        '#070a09',
      ]),
      shadow: 'rgba(0,0,0,0.8)',
      'shadow-lift': '0 10px 34px rgba(0,0,0,0.55)',
    },
    map: {
      ocean: '#0b0f0e',
      land: '#1a221f',
      ramp: ['#24322d', '#31453e', '#405a50', '#527264', '#688b7b'],
      hover: '#4e6a5c',
      selected: '#a8c0b0',
      line: '#29342f',
      lineMid: '#3a4a42',
      lineHi: '#4f6659',
      glow: '#c9a227',
      nineDash: '#b99a3f',
      label: '#dbe4dc',
      labelHalo: '#070a09',
      sky: '#0a100e',
      horizon: '#2a4038',
      fog: '#080d0b',
      atmosphere: 0.75,
    },
  },
  {
    // 纸质地图册 / Stamen Toner-lite：暖白纸底，陆地是印墨的深浅，
    // 强调色取砖红——旧地图上标注国界与图例的那支笔
    id: 'paper',
    name: '纸白',
    mode: 'light',
    swatch: ['#faf8f4', '#a89881', '#9c3b28'],
    ui: {
      space: '#faf8f4',
      'space-deep': '#f2efe8',
      surface: '#fffdf9',
      'surface-hi': '#f2ece1',
      hairline: '#0000001f',
      panel: '#fbf9f5f2',
      scrim: '#3a322833',
      bright: '#201d18',
      body: '#433d34',
      muted: '#6f675a',
      faint: '#948b7c',
      accent: '#9c3b28',
      mint: '#55683f',
    },
    raw: {
      backdrop: backdrop('rgba(156,59,40,0.045)', 'rgba(111,103,90,0.05)', [
        '#fdfbf7',
        '#f7f4ee',
        '#f1ede4',
      ]),
      shadow: 'rgba(72,60,48,0.3)',
      'shadow-lift': '0 8px 26px rgba(60,50,42,0.16)',
    },
    map: {
      ocean: '#faf8f4',
      land: '#e2ddd2',
      ramp: ['#d3cabb', '#c0b39f', '#a89881', '#8d7a62', '#6f5c45'],
      hover: '#b6a68e',
      selected: '#c56a52',
      line: '#cfc6b6',
      lineMid: '#b3a794',
      lineHi: '#8f8271',
      glow: '#9c3b28',
      nineDash: '#9c3b28',
      label: '#3a342c',
      labelHalo: '#faf8f4',
      // 大气三色必须跟着底色一起偏暖。原先这里照抄了霜白那套冷灰蓝
      // (#eef1f5/#cdd6e0)，冷蓝的天光压在暖褐陆地上，球体左上缘会浮出一圈
      // 发绿的边——补色相撞，看着像渲染坏了
      sky: '#f2efe8',
      horizon: '#ddd5c8',
      fog: '#f5f2eb',
      atmosphere: 0.3,
    },
  },
  {
    // Mapbox Light 一路：冷白底 + 蓝阶陆地 + 近乎黑的深海军蓝强调。
    // 六套里对比度最高，投影仪和强光下最稳
    id: 'frost',
    name: '霜白',
    mode: 'light',
    swatch: ['#f7f8fa', '#87a5cb', '#14365e'],
    ui: {
      space: '#f7f8fa',
      'space-deep': '#eef1f5',
      surface: '#ffffff',
      'surface-hi': '#edf1f6',
      hairline: '#0000001f',
      panel: '#f8f9fbf2',
      scrim: '#1e293b33',
      bright: '#131922',
      body: '#39424f',
      muted: '#64707f',
      faint: '#8b96a4',
      accent: '#14365e',
      mint: '#2f6b5c',
    },
    raw: {
      backdrop: backdrop('rgba(20,54,94,0.05)', 'rgba(100,112,127,0.05)', [
        '#fbfcfd',
        '#f4f6f9',
        '#eaeef4',
      ]),
      shadow: 'rgba(30,41,59,0.28)',
      'shadow-lift': '0 8px 26px rgba(30,41,59,0.14)',
    },
    map: {
      ocean: '#f7f8fa',
      land: '#dde3ec',
      ramp: ['#c6d3e4', '#a9bfd9', '#87a5cb', '#6389bb', '#3f6ca6'],
      hover: '#93aecd',
      selected: '#2a5285',
      line: '#ccd4e0',
      lineMid: '#adbaca',
      lineHi: '#8496ab',
      glow: '#14365e',
      nineDash: '#14365e',
      label: '#26303c',
      labelHalo: '#ffffff',
      sky: '#eaf0f7',
      horizon: '#c3d4e6',
      fog: '#f1f4f8',
      atmosphere: 0.75,
    },
  },
  {
    // 暖底冷强调：陆地走赤陶色阶，选中与界线用深蓝绿。冷暖对冲，
    // 所以强调色不用很艳也能从满屏暖色里跳出来
    id: 'terracotta',
    name: '赤陶',
    mode: 'light',
    swatch: ['#fbf7f4', '#c8927a', '#2f4858'],
    ui: {
      space: '#fbf7f4',
      'space-deep': '#f4ede7',
      surface: '#fffdfb',
      'surface-hi': '#f4ebe4',
      hairline: '#0000001f',
      panel: '#fcf8f5f2',
      scrim: '#3a2f2733',
      bright: '#1e1a17',
      body: '#453c35',
      muted: '#74675d',
      faint: '#9c8d81',
      accent: '#2f4858',
      mint: '#3f6b63',
    },
    raw: {
      backdrop: backdrop('rgba(178,111,86,0.06)', 'rgba(47,72,88,0.045)', [
        '#fdfaf8',
        '#f8f3ef',
        '#f1e9e2',
      ]),
      shadow: 'rgba(70,55,45,0.28)',
      'shadow-lift': '0 8px 26px rgba(70,55,45,0.15)',
    },
    map: {
      ocean: '#fbf7f4',
      land: '#eee2d9',
      ramp: ['#e6cfc0', '#d9b49f', '#c8927a', '#b26f56', '#954f3a'],
      hover: '#cda992',
      selected: '#486878',
      line: '#ddd0c5',
      lineMid: '#c6b3a4',
      lineHi: '#a89383',
      glow: '#2f4858',
      nineDash: '#2f4858',
      label: '#3a2f27',
      labelHalo: '#fbf7f4',
      sky: '#f5f0ec',
      horizon: '#d8c8bc',
      fog: '#f7f2ee',
      atmosphere: 0.3,
    },
  },
];

export const DEFAULT_THEME_ID = 'graphite';
export const THEME_STORAGE_KEY = 'mymap-theme';

export const themeById = (id: string | null | undefined): Theme =>
  THEMES.find((t) => t.id === id) ?? THEMES[0];

/** 一套主题摊平成 <html> 行内样式要写的那批自定义属性 */
export function cssVars(t: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(t.ui)) out[`--color-${k}`] = v;
  for (const [k, v] of Object.entries(t.raw)) out[`--${k}`] = v;
  return out;
}

export function applyTheme(t: Theme) {
  const d = document.documentElement;
  const vars = cssVars(t);
  for (const k in vars) d.style.setProperty(k, vars[k]);
  d.dataset.theme = t.id;
  d.style.colorScheme = t.mode;
}

/**
 * 首屏内联脚本：在 body 渲染前把变量套上，否则暗↔明切换会闪一帧默认色。
 * 变量表直接烘进脚本（约 4KB），避免和 lib/theme.ts 两处维护同一批色值。
 * 主题定稿后这个切换器会摘掉，届时只留一套变量写进 CSS，这段脚本一并删除。
 */
export function themeBootScript(): string {
  const table: Record<string, Record<string, string>> = {};
  const modes: Record<string, ThemeMode> = {};
  for (const t of THEMES) {
    table[t.id] = cssVars(t);
    modes[t.id] = t.mode;
  }
  return (
    `(function(){try{var M=${JSON.stringify(table)},S=${JSON.stringify(modes)},` +
    `d=document.documentElement,i=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});` +
    `if(!M[i])i=${JSON.stringify(DEFAULT_THEME_ID)};var v=M[i];` +
    `for(var k in v)d.style.setProperty(k,v[k]);d.dataset.theme=i;d.style.colorScheme=S[i];}catch(e){}})()`
  );
}
