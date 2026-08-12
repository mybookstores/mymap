import { BASE as B, launch, reporter } from './_harness.mjs';

// 「为啥有时候有动画有时候没有」查出来的三件事，各留一条断言看住：
//
//  1. 首次起转的等待要从「地图挂载」算，不是从页面时间原点算。
//     原先 lastInteractRef = useRef(0)，等待 = IDLE_RESUME_MS - 加载耗时，
//     加载一慢过这个数，地图一出来就转，看着就是「有时候有有时候没有」。
//  2. 误触后 1 秒就该回来（原先 8 秒，一次触控板轻扫黑一大段）。
//  3. 1 秒这么短，按住不动必须还是停的——mousedown 只响一次、手停着 drag 也不来，
//     这是唯一会让自转在按键没松时接管的口子。
const RESUME_MS = 1000;

const browser = await launch();
const { ok, fails, done } = reporter();

const newPage = async () =>
  (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();

// ── 1. 首转等待：从挂载算，且两次加载要一致 ─────────────────────
const waits = [];
for (let i = 0; i < 2; i++) {
  const p = await newPage();
  await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
  const r = await p.evaluate(async () => {
    const t = () => performance.now();
    while (!window.__map) await new Promise((r) => setTimeout(r, 20));
    const mounted = t();
    const lng0 = window.__map.getCenter().lng;
    const until = t() + 15000;
    while (t() < until) {
      if (Math.abs(window.__map.getCenter().lng - lng0) > 1e-6)
        return { mounted: Math.round(mounted), wait: Math.round(t() - mounted) };
      await new Promise((r) => setTimeout(r, 30));
    }
    return { mounted: Math.round(mounted), wait: null };
  });
  console.log(`第 ${i + 1} 次：地图挂载于 ${r.mounted}ms，挂载后 ${r.wait}ms 起转`);
  waits.push(r.wait);
  await p.close();
}
ok(
  waits.every((w) => w !== null && w > RESUME_MS * 0.7 && w < RESUME_MS + 1200),
  `起转等待 ≈${RESUME_MS}ms 且从挂载算起（实到 ${waits.join(' / ')}）`,
);
ok(
  waits[0] !== null && waits[1] !== null && Math.abs(waits[0] - waits[1]) < 600,
  `两次加载等一样久（差 ${Math.abs(waits[0] - waits[1])}ms）`,
);

// ── 2、3. 按住不动 / 松手恢复 / 滚轮恢复 ─────────────────────────
const p = await newPage();
await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(4000);

// 采样窗口内地球有没有在动
const spinning = (ms = 300) =>
  p.evaluate(
    (ms) =>
      new Promise((r) => {
        const a = window.__map.getCenter().lng;
        setTimeout(() => r(Math.abs(window.__map.getCenter().lng - a) > 1e-6), ms);
      }),
    ms,
  );

ok(await spinning(), '闲置 4s 后在转（基线）');

// 按下的地方必须是空处。原先写死 (720,450)——那是视口正中，按下再松开就是
// 「点了中国」，抽屉一开自转本来就不该恢复，后面两条断言全测错了东西。
// zoom 1.6 下地球直径约 494px，四角是太空。
// 判据用往返投影而不是 queryRenderedFeatures==0：太空像素也 unproject 出真经纬度，
// 那儿查得到国家（详见 hit.mjs）。球面上往返 0px，四角 500+px。
const empty = await p.evaluate(() => {
  const m = window.__map;
  for (const [x, y] of [[60, 60], [1380, 60], [60, 840], [1380, 840]]) {
    const b = m.project(m.unproject([x, y]));
    if (Math.hypot(b.x - x, b.y - y) > 8) return { x, y };
  }
  return null;
});
ok(Boolean(empty), `找到一个空处可按（${JSON.stringify(empty)}）`);

// 按住不动 2.5s：远超 1s 的恢复延迟，全程都该是停的
await p.mouse.move(empty.x, empty.y);
await p.mouse.down();
const held = [await spinning(400), await spinning(400), await spinning(1200)];
console.log(`按住不动 2.5s 三次采样：${held.join(' / ')}`);
ok(
  held.every((x) => x === false),
  '按住不动期间不转（自转不从光标底下抽走地球）',
);
await p.mouse.up();
const opened = await p.evaluate(
  () => document.querySelector('aside')?.getAttribute('aria-hidden') !== 'true',
);
ok(!opened, '按的确实是空处（没开抽屉）');
await p.waitForTimeout(RESUME_MS + 400);
ok(await spinning(), `松手 ${RESUME_MS + 400}ms 后恢复`);

// 滚轮（触控板两指）：maplibre 自己的缩放动画会先动 ~300ms，
// 等它停稳再计时，量的才是「恢复延迟」而不是缩放余波
const wheelBack = await p.evaluate(async () => {
  const m = window.__map;
  const t = () => performance.now();
  const still = () =>
    new Promise((r) => {
      const a = m.getCenter().lng;
      setTimeout(() => r(Math.abs(m.getCenter().lng - a) <= 1e-6), 200);
    });
  m.getCanvas().dispatchEvent(
    new WheelEvent('wheel', { deltaY: 1, clientX: 720, clientY: 450, bubbles: true }),
  );
  while (!(await still())) if (t() > 1e9) break; // 等缩放动画停
  const t0 = t();
  const until = t() + 10000;
  while (t() < until) if (!(await still())) return Math.round(t() - t0);
  return null;
});
console.log(`滚轮后：缩放动画停稳再过 ${wheelBack}ms 恢复自转`);
ok(wheelBack !== null && wheelBack < RESUME_MS + 900, `滚轮误触不再黑一大段（实到 ${wheelBack}ms）`);

await p.close();
await browser.close();
done();
