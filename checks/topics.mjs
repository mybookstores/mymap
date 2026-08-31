// /topics 专题页回归。检查：
//   1. 页面打得开，无 console / page 错误
//   2. 6 个展示组（bucket）渲染齐全、按 BUCKET_ORDER 顺序
//   3. 计数与 header / section 上「N 篇」一致
//   4. 链接 href 落在 /guide/<slug>/ 且 slug 真的存在
//   5. /guides 不受影响
//   6. h1 与 metadata 写「全部专题」不写「全部攻略」
//
// 默认打本地 out/ (BASE=127.0.0.1:8899)，传参可改线上。
import { launch, isBeaconNoise, BASE } from './_harness.mjs';

const URL = `${BASE}/topics/`;
const GUIDES_URL = `${BASE}/guides/`;

const { ok: assert, done } = (() => {
  const fails = [];
  const ok = (cond, msg) => {
    console.log((cond ? '  ok  ' : ' FAIL ') + msg);
    if (!cond) fails.push(msg);
  };
  return {
    ok,
    done: () => {
      console.log(fails.length ? `\n✗ ${fails.length} 项未通过` : '\n✓ 全部通过');
      process.exit(fails.length ? 1 : 0);
    },
  };
})();

const BUCKET_ORDER = [
  '入门与系列',
  '综合技巧',
  '电线杆 Meta',
  '易混国家',
  '自然地理',
  '语言文字',
];

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

const errors = [];
const failed404 = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  if (isBeaconNoise(m)) return; // 屏蔽 favicon / 第三方 beacon 之类的固定噪音
  errors.push(`console.error: ${m.text()}`);
});
// 「Failed to load resource」这条 console 消息只含状态码不含 URL，必须
// 在 response 事件里抓 status>=400 的资源，配合 location.url 一起过滤。
page.on('response', (r) => {
  if (r.status() < 400) return;
  const url = r.url();
  if (isBeaconNoise(url)) return;
  failed404.push(`${r.status()} ${url}`);
});

await page.goto(URL, { waitUntil: 'domcontentloaded' });

// 1) h1 与 metadata 一致
const h1 = (await page.locator('h1').first().textContent())?.trim();
assert(h1 === '全部专题', `h1 是「全部专题」`);
assert((await page.title()).startsWith('全部专题'), `<title> 起头是「全部专题」`);

// 2) 6 个展示组渲染齐全
const sections = await page.locator('section h2 > span.text-xl').allTextContents();
const cleanedSections = sections.map((s) => s.trim());
const missing = BUCKET_ORDER.filter((b) => !cleanedSections.includes(b));
assert(missing.length === 0, `6 个 bucket 全在：${cleanedSections.join(' / ')}`);

// 3) bucket 顺序与 BUCKET_ORDER 一致（去掉 6 个之外的多余分组）
const orderOk = JSON.stringify(cleanedSections) === JSON.stringify(BUCKET_ORDER);
assert(orderOk, `bucket 顺序与 BUCKET_ORDER 一致`);

// 4) 计数：header 「N 篇」= 所有 section 「N 篇」之和 = 链接数
const headerCount = await page
  .locator('header span.tabular-nums')
  .last()
  .textContent();
const sectionCounts = (
  await page.locator('section h2 > span.tabular-nums').allTextContents()
)
  .map((s) => parseInt(s.replace(/[^0-9]/g, ''), 10))
  .filter((n) => !Number.isNaN(n));
const sumSections = sectionCounts.reduce((a, b) => a + b, 0);
const headerN = parseInt(headerCount.replace(/[^0-9]/g, ''), 10);
assert(headerN === sumSections && sumSections > 0, `header ${headerN} 篇 = 6 个 section 之和 ${sumSections}`);

// 5) 链接 href 落在 /guide/<slug>/ 且 slug 真实
const hrefs = await page
  .locator('ul li a[href^="/guide/"]')
  .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href')));
const slugs = hrefs.map((h) => h.replace(/^\/guide\/+|\/+$/g, ''));
const uniq = [...new Set(slugs)];
assert(hrefs.length === uniq.length, `链接无重复（${uniq.length} 条）`);

// 6) 抽样 5 个 slug 到 guides-index.json 查存在（顶层就是 topics 数组）
const indexRes = await page.request.get(`${BASE}/data/guides-index.json`);
const indexJson = await indexRes.json();
const knownSlugs = new Set(
  Array.isArray(indexJson) ? indexJson.map((t) => t.slug) : ((indexJson.topics ?? [])).map((t) => t.slug),
);
const sample = uniq.slice(0, 5);
const missingTopics = sample.filter((s) => !knownSlugs.has(s));
assert(missingTopics.length === 0, `抽样 5 个 slug 都存在于 guides-index.topics`);

// 7) /guides 不受影响
await page.goto(GUIDES_URL, { waitUntil: 'domcontentloaded' });
const guidesH1 = (await page.locator('h1').first().textContent())?.trim();
assert(guidesH1 === '全部攻略', `/guides h1 仍是「全部攻略」`);

// 8) 无 console / page 错误（4xx 资源单独报）
assert(errors.length === 0, errors.length ? `console / page 错误：\n  ${errors.join('\n  ')}` : '无 console / page 错误');
assert(failed404.length === 0, failed404.length ? `404 资源：\n  ${failed404.join('\n  ')}` : '无 404 资源');

await browser.close();
done();
