import { BASE as B, launch, reporter } from './_harness.mjs';

// 主题持久化 + 首屏不白闪。
// 白闪的风险方向只有一个：globals.css 的 @theme 默认值是石墨（暗），所以存了
// 明色主题再刷新时，如果那段 boot script 没在 body 之前跑，就会先黑一帧。
// 反过来（存暗色）由默认值兜底，构造上不可能闪。
const PAPER_SPACE = '#faf8f4';

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const p = await ctx.newPage();
const { ok, fails, done } = reporter();

// 1. 真的从 UI 上点一次，而不是直接写 localStorage——要连切换器一起验
await p.goto(B + '/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(6000);
await p.locator('button[aria-label^="切换配色"]').click();
await p.waitForTimeout(300);
await p.locator('button[role="option"]', { hasText: '纸白' }).click();
await p.waitForTimeout(600);
ok(
  (await p.evaluate(() => localStorage.getItem('mymap-theme'))) === 'paper',
  'localStorage 写入 paper',
);
ok(
  (await p.evaluate(() => document.documentElement.dataset.theme)) === 'paper',
  '切换后 html[data-theme]=paper',
);

// 2. 刷新：从 commit 起连拍，任何一帧都不许是暗的
await p.goto(B + '/', { waitUntil: 'commit' });
// 读的是 body 的计算背景色而不是截图像素：它就是浏览器这一刻要画的颜色，
// 且在首帧尚未合成时也已经有值，比等截图更早、更准
const lums = [];
for (let i = 0; i < 14; i++) {
  lums.push(await p.evaluate(() => getComputedStyle(document.body).backgroundColor));
  await p.waitForTimeout(45);
}
const dark = lums.filter((c) => {
  const [r, g, b] = (c.match(/\d+/g) ?? ['255', '255', '255']).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5;
});
ok(dark.length === 0, `刷新后 ${lums.length} 次采样无暗帧（暗帧 ${dark.length}：${[...new Set(dark)].join(',')}）`);

await p.waitForTimeout(4000);
ok(
  (await p.evaluate(() => document.documentElement.dataset.theme)) === 'paper',
  '刷新后仍是 paper',
);
ok(
  (await p.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-space').trim(),
  )) === PAPER_SPACE,
  `--color-space = ${PAPER_SPACE}`,
);
// 切换器自己也要显示成 paper（useLayoutEffect 校准那一步）
ok(
  await p.evaluate(() => {
    const btn = document.querySelector('button[aria-label^="切换配色"]');
    return getComputedStyle(btn).backgroundColor === 'rgb(255, 253, 249)';
  }),
  '切换器按钮用的是 paper 的 surface',
);
await p.screenshot({ path: 'shots/persist-paper.png' });

await browser.close();
done();
