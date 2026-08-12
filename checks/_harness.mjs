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
