import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { BASE } from './_harness.mjs';

// 全套回归。默认打 http://127.0.0.1:8899（静态 out/），传参可改：
//   node checks/all.mjs https://mymap-sigma.vercel.app
//
// 顺序跑，不并行。这些脚本大半在量动效时序（起转等待 1s、辉光呼吸 60ms、
// 主题重绘 ~1s），几个 Chrome 一起抢 CPU 时这些数会飘，假失败比省下的时间贵。
// 全套 353 条断言，15 个脚本，本地 8～10 分钟（线上慢一倍，图和字体都走网）。
const HERE = dirname(fileURLToPath(import.meta.url));
const CHECKS = [
  ['devcheck', '页面打得开、无 console/page 错误'],
  ['hit', '点太空不开抽屉，点球面照旧命中'],
  ['lbl', '零外部字形请求 + 标注浮现策略'],
  ['search', '地区/特征（维度与取值两级）/专题搜索十条路 + 键盘'],
  ['nav', '文章页内部导航 + ?region= 深链 + 404'],
  ['quiz', '看图猜国家：题图、选项对不对、证据链接、记分'],
  ['meta', '特征反查：证据锚点、?d=/?c=/?v=、取值收窄、地图筛选态'],
  ['topics', '/topics 专题页：6 个 bucket、计数、链接、/guides 不受影响'],
  ['anim', '自转的起转等待与误触恢复'],
  ['rot', '自转三段状态机（无 __map，纯看画面）'],
  ['hint', '巡览辉光挑谁、什么时候退场'],
  ['live', '运行时切主题，地图 paint 跟着走'],
  ['look', '6 套主题刷新后的静态观感与对比度'],
  ['persist', '主题持久化 + 首屏不白闪'],
  ['lookm', '390×844：控件条不被 home indicator 压住'],
];

console.log(`基地址 ${BASE}\n`);
const results = [];
for (const [name, what] of CHECKS) {
  console.log(`\n${'═'.repeat(64)}\n▶ ${name}.mjs — ${what}\n${'═'.repeat(64)}`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [join(HERE, `${name}.mjs`), BASE], { stdio: 'inherit' });
  results.push({ name, code: r.status, sec: Math.round((Date.now() - t0) / 1000) });
}

console.log(`\n${'═'.repeat(64)}\n总结\n${'═'.repeat(64)}`);
for (const r of results)
  console.log(`  ${r.code === 0 ? '✓' : '✗'} ${r.name.padEnd(10)} ${String(r.sec).padStart(3)}s`);
const bad = results.filter((r) => r.code !== 0);
console.log(bad.length ? `\n✗ ${bad.map((r) => r.name).join(' / ')} 未通过` : '\n✓ 全部通过');
process.exit(bad.length ? 1 : 0);
