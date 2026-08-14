import { BASE as B, isBeaconNoise, launch, reporter } from './_harness.mjs';

/**
 * /quiz 看图猜国家。
 *
 * 这一套的重点不是「页面能点」，是**答案对不对**——而答案在 DOM 里是看不见的
 * （只有 JS state 知道，答完才渲染出来），所以脚本自己去拉一份题库
 * `/data/quiz.json`，按题图的 src 反查这道题的国家，再和四个选项对。
 * 这样能抓到三类只在运行期才暴露的错：
 *   · 干扰项里混进了正确答案（两个都对，怎么选都算错）
 *   · 页面显示的图不在题库里（构建产物与页面不同步）
 *   · 「去看原文」的 href 与题库里的 slug/anchor 不一致（错题回不去原文）
 *
 * 图必须真的解码出来（naturalWidth > 0）。R2 链路断了的表现就是一张碎图配四个
 * 国家名，页面本身一切正常，探针不看这条就查不出来。
 */
const ROUND = 10;

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const p = await ctx.newPage();
const { ok, fails, done } = reporter();

const errs = [];
p.on('console', (m) => {
  if (m.type() === 'error' && !isBeaconNoise(m)) errs.push(m.text());
});
p.on('pageerror', (e) => errs.push(String(e)));

// ── 题库：脚本这边也读一份，用来核对页面上的答案 ─────────────────────────
const bank = await (await fetch(B + '/data/quiz.json')).json();
const bySrc = new Map(bank.questions.map((q) => [q.img.src, q]));
const nameOf = (c) => bank.regions[c]?.name ?? c;
console.log(
  `题库：${bank.counts.questions} 题 / ${bank.counts.regions} 个地区 / ` +
    bank.dims.map((d) => `${d.name} ${d.n}`).join('，'),
);
ok(bank.counts.questions >= 100, `题库有 ${bank.counts.questions} 题`);
ok(bySrc.size === bank.questions.length, `题图不重复（${bySrc.size} 张）`);

await p.goto(B + '/quiz/', { waitUntil: 'domcontentloaded' });

// 静态 HTML 里就写着题量：不带 JS 也说得清这套题库有多大，也是「不装作全覆盖」那条
const header = await p.locator('header span').last().innerText();
ok(header.trim() === `${bank.counts.questions} 题`, `页头题量与题库一致（${header.trim()}）`);
const intro = await p.locator('main > p').first().innerText();
ok(
  bank.dims.every((d) => intro.includes(d.name) && intro.includes(String(d.n))),
  '开头如实列出每个维度的题量',
);

// ── 开始一轮 ────────────────────────────────────────────────────────────
const startBtn = p.locator('[data-quiz-start]');
await startBtn.waitFor();
await p.waitForFunction(() => document.querySelector('[data-quiz-start]')?.disabled === false, null, { timeout: 15000 });
await startBtn.click();
await p.locator('[data-quiz="play"]').waitFor();

let badOptions = 0;
let badImg = 0;
let badLink = 0;
let deadEnd = 0;
let picked = 0;
let hits = 0;
/** 第 1 题故意答对、第 2 题故意答错，两条反馈分支都要走一遍 */
for (let i = 0; i < ROUND; i++) {
  await p.waitForSelector(`[data-quiz="play"][data-at="${i}"]`);
  const img = p.locator('[data-quiz-img]');
  const src = await img.getAttribute('src');
  const q = bySrc.get(src);
  if (!q) { badImg++; console.log(` 题 ${i + 1} 的图不在题库里：${src}`); break; }

  // 图真的解码出来了吗（R2 挂了就是这条先红）。
  // 必须等：r2.dev 是限速的公开域，一张 50KB 的 webp 也要 ~1s，选择器一出现就量
  // naturalWidth 恒为 0——第一次跑这条 10 题全红，而 curl 那十个 URL 全是 200。
  const decoded = await img
    .evaluate(
      (el) =>
        el.naturalWidth > 0 ||
        new Promise((res) => {
          el.addEventListener('load', () => res(true), { once: true });
          el.addEventListener('error', () => res(false), { once: true });
          setTimeout(() => res(el.naturalWidth > 0), 20000);
        }),
    )
    .catch(() => false);
  if (!decoded) { badImg++; console.log(` 题 ${i + 1} 图没加载：${src}`); }

  const opts = await p.locator('[data-opt]').evaluateAll((els) =>
    els.map((e) => ({ code: e.dataset.opt, text: e.innerText.trim() })),
  );
  const right = opts.filter((o) => o.code === q.c);
  const uniq = new Set(opts.map((o) => o.code));
  if (opts.length !== 4 || right.length !== 1 || uniq.size !== 4) {
    badOptions++;
    console.log(` 题 ${i + 1} 选项异常：${opts.map((o) => o.code).join('/')} 答案 ${q.c}`);
  }
  // 选项上写的名字得是题库里那个地区的名字，不能是码
  if (right.length === 1 && !right[0].text.includes(nameOf(q.c))) {
    badOptions++;
    console.log(` 题 ${i + 1} 选项文案对不上：${right[0].text} ≠ ${nameOf(q.c)}`);
  }

  const wrongOpt = opts.find((o) => o.code !== q.c);
  const choose = i === 1 ? wrongOpt.code : q.c;
  await p.locator(`[data-opt="${choose}"]`).click();
  picked++;
  if (choose === q.c) hits++;

  // 反馈区：答错必须直说正确答案是谁，且给出回原文的路
  const verdict = await p.locator('[data-quiz-verdict]').innerText();
  const wantVerdict = choose === q.c ? '答对了' : `答错了，是${nameOf(q.c)}`;
  if (verdict.trim() !== wantVerdict) {
    badOptions++;
    console.log(` 题 ${i + 1} 反馈「${verdict.trim()}」≠「${wantVerdict}」`);
  }
  const href = await p.locator('[data-quiz="play"] a[href^="/guide/"]').getAttribute('href');
  if (href !== `/guide/${q.src.slug}/#${q.src.anchor}`) {
    badLink++;
    console.log(` 题 ${i + 1} 原文链接 ${href} ≠ /guide/${q.src.slug}/#${q.src.anchor}`);
  }

  const nextBtn = p.locator('[data-quiz-next]');
  if (!(await nextBtn.count())) { deadEnd++; break; }
  await nextBtn.click();
}

ok(picked === ROUND, `答完 ${picked}/${ROUND} 题`);
ok(badImg === 0, `每题的图都在题库里且真的加载了（${badImg} 处异常）`);
ok(badOptions === 0, `每题四个不重复的选项、含且仅含一个正确答案（${badOptions} 处异常）`);
ok(badLink === 0, `「去看原文」的 href 与题库的 slug/anchor 一致（${badLink} 处不符）`);
ok(deadEnd === 0, '每题都有下一步按钮，中途不会走进死路');

// ── 结算页 ──────────────────────────────────────────────────────────────
const doneBox = p.locator('[data-quiz="done"]');
await doneBox.waitFor();
const got = Number(await doneBox.getAttribute('data-correct'));
const tot = Number(await doneBox.getAttribute('data-total'));
ok(tot === ROUND && got === hits, `结算 ${got}/${tot}（脚本自己数的是 ${hits}）`);
// 第 2 题是故意答错的，错题回看必须有它，且带着回原文的链接
const wrongItems = await doneBox.locator('li a[href^="/guide/"]').count();
ok(wrongItems === ROUND - hits, `错题回看列出 ${wrongItems} 条，每条都带原文链接`);
await p.screenshot({ path: 'shots/quiz-done.png' });

// ── 记分：localStorage 刷新后还在 ────────────────────────────────────────
const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('quiz:stats:v1') ?? 'null'));
ok(saved?.answered === ROUND && saved?.correct === hits, `localStorage 记下 ${saved?.answered} 答 / ${saved?.correct} 对`);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.locator('[data-quiz="start"]').waitFor();
// 累计那句得等：起始屏是静态 HTML 的一部分（选择器立刻就有），但 localStorage 只能在挂载后读，
// 所以这句是 hydration 之后才补上去的。本地 chunk 秒到、看不出来；线上就是这条红的
await p
  .waitForFunction(() => document.querySelector('[data-quiz="start"] p')?.innerText.includes('累计答过'), null, {
    timeout: 15000,
  })
  .catch(() => {});
const again = await p.locator('[data-quiz="start"] p').first().innerText();
ok(again.includes(`${ROUND}`) && again.includes('累计答过'), `刷新后仍显示累计：${again.replace(/\s+/g, ' ').slice(0, 60)}`);

// ── 一个维度都不许关掉（关光了就没题可出） ─────────────────────────────
const chips = p.locator('[data-quiz="start"] button[aria-pressed]');
const n = await chips.count();
for (let i = 0; i < n; i++) await chips.nth(i).click();
ok(
  (await p.locator('[data-quiz="start"] button[aria-pressed="true"]').count()) >= 1,
  '把所有维度都点一遍，最后一个不会被关掉',
);

ok(errs.length === 0, errs.length ? `console 报错：${errs.slice(0, 3).join(' | ')}` : '无 console/page 错误');

await browser.close();
done();
