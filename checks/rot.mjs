import { createHash } from 'node:crypto';
import { BASE as B, launch, reporter } from './_harness.mjs';

// 自转的三段状态机：闲着转 → 抽屉开着不转 → 关掉抽屉再转。
// 外加 reduced-motion 下全程不转。
//
// 这个脚本刻意**不加 ?debug**，也就拿不到 window.__map——它验的是生产包在没有
// 任何测试钩子时的真实行为，只能从画面观察：截一小块地球比 sha1，转就变、停就不变。
// （抽屉开着时选中国边界会呼吸，会污染这个判定；所以「抽屉开着不转」这条在
//  1280×800 下截的是地球左上角那块，离中国的选中辉光远。）
//
// 计时细节都在 anim.mjs 里量过，这里只看状态对不对。
const browser = await launch();
const { ok, done } = reporter();

const CLIP = { x: 520, y: 330, width: 240, height: 140 };
const shot = async (p) =>
  createHash('sha1').update(await p.screenshot({ clip: CLIP })).digest('hex').slice(0, 12);

async function moved(p, ms) {
  const a = await shot(p);
  await p.waitForTimeout(ms);
  return a !== (await shot(p));
}

const drawer = (p) =>
  p.evaluate(() => {
    const el = document.querySelector('aside');
    return el && !el.hasAttribute('inert') ? el.querySelector('h2')?.textContent : null;
  });

const run = async (label, reducedMotion) => {
  const spins = !reducedMotion; // reduced-motion 下三段都该是静止的
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion });
  const p = await ctx.newPage();
  await p.goto(B + '/', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(9000);

  console.log(`\n── ${label} ──`);
  ok((await moved(p, 3000)) === spins, `加载后闲置${spins ? '在转' : '不转'}`);

  // 真实路径：点一个国家看攻略 → 关掉抽屉 → 地球应该重新转起来。
  // 1280×800 的正中就是地球中心，默认 center [105,25] 落在中国境内；
  // 这里不用 project() 现算，正是因为拿不到 __map（见文件头）。
  await p.mouse.click(640, 400);
  await p.waitForTimeout(800);
  const title = await drawer(p);
  ok(title === '中国', `点中了中国（实到「${title}」，否则下面两条测的不是这件事）`);
  ok((await moved(p, 2000)) === false, '抽屉开着不转');

  await p.keyboard.press('Escape');
  await p.waitForTimeout(800);
  ok((await drawer(p)) === null, '抽屉关掉了');
  await p.waitForTimeout(2000); // 越过 1s 的闲置窗口（原先是 8s）
  ok((await moved(p, 3000)) === spins, `关抽屉后闲置${spins ? '恢复自转' : '仍然不转'}`);

  await ctx.close();
};

await run('正常', null);
await run('reduce', 'reduce');

await browser.close();
done();
