import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

/**
 * 所有 checks 共用的三样东西：浏览器、基地址、计分。
 *
 * 用 playwright-core 而不是 playwright：不下载它自带的那份 Chromium（130MB+），
 * 直接驱动机器上已有的浏览器。代价是要自己找可执行文件——原先 16 个脚本各自
 * 写死一行 macOS 的 Chrome 路径，换台机器全跑不起来，所以集中到这儿。
 */
const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

export function chromePath() {
  const hit = CANDIDATES.find((p) => p && existsSync(p));
  if (hit) return hit;
  throw new Error(
    '找不到 Chrome/Chromium。装一个，或者用 CHROME_PATH 指过去：\n' +
      '  CHROME_PATH="/path/to/chrome" node checks/all.mjs',
  );
}

/** timeout 给到 120s：冷启动 Chrome 在这台机器上偶尔要 40s 以上 */
export const launch = (opts = {}) =>
  chromium.launch({ executablePath: chromePath(), timeout: 120000, ...opts });

/**
 * 基地址。优先级：命令行第一个参数 > MYMAP_BASE > 传进来的默认值。
 * 去掉结尾斜杠是必须的：拼出 `…8899//?debug` 这种双斜杠时页面照样 200，
 * 但 __map 挂不上，看起来就像地图崩了，白查一轮。
 */
export const base = (fallback = 'http://127.0.0.1:8899') =>
  (process.argv[2] || process.env.MYMAP_BASE || fallback).replace(/\/+$/, '');

export const BASE = base();

/**
 * 访问统计的请求，两台机器上长得不一样：
 *  - 本机静态服务器 / next dev：`/_vercel/insights/script.js`，必然 404；
 *  - 线上：Vercel 把它换成一段随机 hex 目录 + `/script.js`（实测
 *    `/9386ce2823f06984/script.js`，200），躲广告屏蔽名单用的代理路径。
 * 所以两种形状都得认——只按 `/_vercel/insights` 匹配的话，线上那条既不会被
 * 当噪音放过，也不会被 nav.mjs 数进去（「统计接上了」曾因此在线上假失败）。
 */
export const isAnalytics = (u) =>
  /\/_vercel\/insights|\/[0-9a-f]{12,}\/(script\.js|view|event)\b/.test(u ?? '');

/**
 * 统计请求挂了不影响任何功能，不算错。
 *
 * 必须连 location() 一起看：资源加载失败那条 console 消息的正文只有
 * 「Failed to load resource: the server responded with a status of 404」，
 * 一个字都不提是谁 404 了，只按 text() 过滤会漏掉。
 */
export const isBeaconNoise = (m) =>
  typeof m === 'string'
    ? isAnalytics(m)
    : isAnalytics(m.text()) || isAnalytics(m.location?.()?.url);

/** 计分板。done() 负责打总结并把退出码交给 all.mjs */
export function reporter() {
  const fails = [];
  const ok = (cond, msg) => {
    console.log((cond ? '  ok  ' : ' FAIL ') + msg);
    if (!cond) fails.push(msg);
  };
  const done = () => {
    console.log(fails.length ? `\n✗ ${fails.length} 项未通过` : '\n✓ 全部通过');
    process.exit(fails.length ? 1 : 0);
  };
  return { ok, fails, done };
}
