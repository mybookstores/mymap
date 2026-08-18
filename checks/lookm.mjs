import { BASE as B, launch, reporter } from './_harness.mjs';

// 移动端回归。首页已经没有 header 面板了，这轮要验的是那条底部控件：
// 不被 home indicator 压住、手指点得中、点地球能开抽屉。
const VH = 844;
// iPhone 14 Pro 的 home indicator 占底部 34pt。headless Chrome 不会真的报
// env(safe-area-inset-bottom)（那是壳层的事），所以按物理值自己算：
// 控件条底边到视口底的距离必须 ≥ 34，否则真机上会被那根横条压住。
const HOME_INDICATOR = 34;

const browser = await launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: VH },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});
const p = await ctx.newPage();
const { ok, fails, done } = reporter();

await p.goto(B + '/?debug', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(12000);

// 1. 旧面板真的没了（抽屉自己也有个 header，所以只数 main 的直接子级）
ok(
  (await p.locator('main > header').count()) === 0,
  '首页无 header 面板',
);

// 2. 底部控件条：位置、尺寸、可点
const bar = await p.locator('a[href="/guides/"]').first().boundingBox();
ok(Boolean(bar), '控件条在');
// headless 里 env(safe-area-inset-bottom) 恒为 0，量到的是 max() 的另一支
// （1.25rem）。真机上那支会变成 34+8，所以这里分两步验：
//   a) 无 inset 时也留够 20px，不至于贴边；
//   b) 类名里确实写了 safe-area 那支，真机才有 34pt 可用。
const gap = VH - (bar.y + bar.height);
ok(gap >= 20, `控件条底边距视口底 ${Math.round(gap)}px（无 inset 时 ≥20）`);
ok(
  await p.evaluate(() =>
    [...document.querySelectorAll('div')].some((d) =>
      /safe-area-inset-bottom/.test(d.className) && d.className.includes('left-1/2'),
    ),
  ),
  `控件条吃 env(safe-area-inset-bottom)（真机再让出 ${HOME_INDICATOR}pt）`,
);
const swBox = await p.locator('[aria-label="地图投影"]').boundingBox();
ok(swBox.height >= 44, `开关高 ${Math.round(swBox.height)}px（HIG 最小热区 44）`);
ok(bar.height >= 44, `「全部攻略」高 ${Math.round(bar.height)}px`);
ok(bar.x >= 0 && bar.x + bar.width <= 390, '控件条未溢出屏幕');

// 配色按钮（临时件）不该和控件条打架：小屏它挪去了左上
const sw = await p.locator('button[aria-label^="切换配色"]').boundingBox();
ok(sw.y + sw.height < swBox.y, `配色按钮在控件条上方（底缘 ${Math.round(sw.y + sw.height)} < ${Math.round(swBox.y)}）`);

// 展开的列表得向下开、且整块在屏内（左上角向上展开会飞出视口）
await p.locator('button[aria-label^="切换配色"]').tap();
await p.waitForTimeout(400);
const list = await p.locator('[role="listbox"]').boundingBox();
ok(list.y > sw.y, `列表向下展开（顶边 ${Math.round(list.y)} > 按钮顶边 ${Math.round(sw.y)}）`);
ok(list.y + list.height <= VH && list.x + list.width <= 390, '列表未溢出视口');
await p.screenshot({ path: 'shots/lookm-switcher.png' });
await p.locator('button[aria-label^="切换配色"]').tap(); // 收起，别点地图（会开抽屉）
await p.waitForTimeout(400);

await p.screenshot({ path: 'shots/lookm-home.png' });

// 3. 搜索展开后那块列表也得留在屏内
// 专题行的标题最长有 34 个全角字（「西湖十景-曲院风荷 An Integrated World 题库配比」），
// 靠 truncate 收在 250px 宽的列表里；少了它，这一行的 min-content 就是整条标题宽，
// 把列表连页面一起撑宽——/guides 和文章页导航都栽过同一个坑。
await p.locator('button[aria-label="搜索地区、特征或专题"]').tap();
await p.waitForTimeout(300);
await p.locator('input[aria-label="搜索地区、特征或专题"]').fill('电线杆');
await p.waitForTimeout(400);
const sl = await p.locator('#region-search-list').boundingBox();
const slOver = await p.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
console.log(`搜索列表 x=${Math.round(sl.x)} 宽 ${Math.round(sl.width)}，横向溢出 ${slOver}px`);
ok(sl.x >= 0 && sl.x + sl.width <= 390, '搜索结果列表未溢出屏幕');
ok(slOver === 0, `搜索展开后横向溢出 ${slOver}px`);
await p.screenshot({ path: 'shots/lookm-search.png' });
await p.keyboard.press('Escape');
await p.waitForTimeout(300);

// 4. 3D/2D 开关点得动
await p.locator('button[aria-pressed]').nth(1).tap();
await p.waitForTimeout(1500);
ok(
  (await p.locator('button[aria-pressed="true"]').first().innerText()).includes('2D'),
  '点 2D 后 aria-pressed 跟着走',
);
await p.locator('button[aria-pressed]').first().tap();
await p.waitForTimeout(1500);

// 5. 点地球开抽屉（用 project 现算，别和自转赛跑）
const jp = await p.evaluate(() => {
  const { x, y } = window.__map.project([138.3, 36.2]);
  return { x, y };
});
await p.touchscreen.tap(jp.x, jp.y);
await p.waitForTimeout(2500);
const title = await p.evaluate(() => document.querySelector('aside h2')?.textContent);
ok(Boolean(title), `抽屉：${title}`);
// sheet 最高 85dvh，地球上半截得露着
const sheet = await p.locator('aside').boundingBox();
ok(sheet.y > VH * 0.14, `sheet 顶边 ${Math.round(sheet.y)}px（应 >${Math.round(VH * 0.14)}）`);
await p.screenshot({ path: 'shots/lookm-drawer.png' });

// 6. /guides 横向不溢出
await p.goto(B + '/guides/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(3000);
const over = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(over === 0, `/guides 横向溢出 ${over}px`);
await p.screenshot({ path: 'shots/lookm-guides.png' });

// 7. 文章页底部导航在 390 宽下不溢出
// 上/下一篇是两张 basis-56（224px）的卡片并排：390 的屏上必须换行而不是把页面
// 撑宽。标题最长的那篇有 20 多个全角字，靠 min-w-0 + truncate 收住——两者缺一，
// grid/flex 子项的 min-content 就等于整条标题宽（/guides 页踩过同一个坑）。
await p.goto(B + '/guide/south-africa/', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(2500);
const g = await p.evaluate(() => {
  const n = document.querySelector('article nav[data-pagefind-ignore]');
  const r = n?.getBoundingClientRect();
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    right: r ? Math.round(r.right) : -1,
    links: n?.querySelectorAll('a').length ?? 0,
  };
});
console.log(`文章页导航：${g.links} 条链接，右缘 ${g.right}，横向溢出 ${g.over}px`);
ok(g.over === 0, `文章页横向溢出 ${g.over}px`);
ok(g.links >= 4 && g.right <= 390, `导航整块在屏内（右缘 ${g.right}）`);
await p.screenshot({ path: 'shots/lookm-guide-nav.png' });

// 8. /quiz 在 390 宽下：三个阶段都不溢出，选项和图都收得住
// 选项是 grid-cols-1 sm:grid-cols-2，小屏单列——国名最长的「刚果民主共和国」
// 靠 truncate 收在一行里；题图 max-w-full object-contain，横图不许把页面撑宽。
await p.goto(B + '/quiz/', { waitUntil: 'domcontentloaded' });
const overOf = () =>
  p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
await p.locator('[data-quiz-start]').waitFor();
await p.waitForFunction(() => document.querySelector('[data-quiz-start]')?.disabled === false, null, {
  timeout: 15000,
});
const qStart = await overOf();
ok(qStart === 0, `/quiz 开始页横向溢出 ${qStart}px`);
const sb = await p.locator('[data-quiz-start]').boundingBox();
ok(sb.height >= 44, `「开始答题」高 ${Math.round(sb.height)}px（HIG 最小热区 44）`);
const chip = await p.locator('[data-quiz="start"] button[aria-pressed]').first().boundingBox();
ok(chip.x >= 0 && chip.x + chip.width <= 390, '维度胶囊未溢出屏幕');
await p.screenshot({ path: 'shots/lookm-quiz-start.png' });

await p.locator('[data-quiz-start]').tap();
await p.locator('[data-quiz="play"]').waitFor();
// 图真的解码出来再量：还在加载时 max-h 约束不生效，量到的是 0
await p.waitForFunction(() => document.querySelector('[data-quiz-img]')?.naturalWidth > 0, null, {
  timeout: 20000,
});
const play = await p.evaluate(() => {
  const img = document.querySelector('[data-quiz-img]').getBoundingClientRect();
  const opts = [...document.querySelectorAll('[data-opt]')].map((b) => b.getBoundingClientRect());
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    imgRight: Math.round(img.right),
    imgH: Math.round(img.height),
    optRight: Math.round(Math.max(...opts.map((r) => r.right))),
    optH: Math.round(Math.min(...opts.map((r) => r.height))),
  };
});
console.log(
  `答题页：图 ${play.imgH}px 高、右缘 ${play.imgRight}，选项右缘 ${play.optRight}、最矮 ${play.optH}px`,
);
ok(play.over === 0, `/quiz 答题页横向溢出 ${play.over}px`);
ok(play.imgRight <= 390 && play.optRight <= 390, '题图与四个选项都在屏内');
// 48vh 是给图的上限：手机上要留得下题干和四个选项，一屏之内答得完
ok(play.imgH <= VH * 0.48 + 1, `题图高 ${play.imgH}px（上限 ${Math.round(VH * 0.48)}）`);
ok(play.optH >= 44, `选项高 ${play.optH}px（HIG 最小热区 44）`);
await p.screenshot({ path: 'shots/lookm-quiz-play.png' });

// 答一题：反馈区展开后（证据句 + 两个出口）仍不溢出
await p.locator('[data-opt]').first().tap();
await p.locator('[data-quiz-next]').waitFor();
const qFeed = await overOf();
ok(qFeed === 0, `/quiz 反馈展开后横向溢出 ${qFeed}px`);
const nb = await p.locator('[data-quiz-next]').boundingBox();
ok(nb.height >= 44, `「下一题」高 ${Math.round(nb.height)}px`);
await p.screenshot({ path: 'shots/lookm-quiz-feedback.png' });

// 9. /meta 在 390 宽下：维度导航、证据条、地区画像都不横向溢出
// 这一页最容易撑宽的三处：lg 以下维度胶囊要换行（不做横滚——选中项会滚到看不见的
// 地方）；证据条是「112px 缩略图 + 一段证据句」的两列 flex，文字那列少了 min-w-0
// 就会按 min-content 撑开；地区画像的相似地区是两列 grid，小屏必须掉成一列。
await p.goto(B + '/meta/', { waitUntil: 'domcontentloaded' });
await p.locator('[data-meta="dim"]').waitFor();
const mNav = await overOf();
ok(mNav === 0, `/meta 导航区横向溢出 ${mNav}px`);
const mChip = await p.locator('nav button[data-dim]').first().boundingBox();
ok(mChip.x >= 0 && mChip.x + mChip.width <= 390, '维度胶囊未溢出屏幕');
const mCta = await p.locator('[data-meta-map]').boundingBox();
ok(mCta.height >= 44, `「在地图上点亮」高 ${Math.round(mCta.height)}px（HIG 最小热区 44）`);
ok(mCta.x + mCta.width <= 390, '那枚按钮整块在屏内');
const mPick = await p.locator('#meta-pick').boundingBox();
ok(mPick.height >= 44, `地区搜索框高 ${Math.round(mPick.height)}px`);
// 证据本体是客户端 fetch 的，等第一条出来再量
await p.locator('[data-region-card]').first().waitFor({ timeout: 20000 });
await p.waitForTimeout(500);
const mEv = await p.evaluate(() => {
  const rows = [...document.querySelectorAll('[data-ev]')].map((a) =>
    a.closest('div.flex-1')?.getBoundingClientRect() ?? a.getBoundingClientRect(),
  );
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    right: Math.round(Math.max(...rows.map((r) => r.right))),
    n: rows.length,
  };
});
console.log(`/meta 证据条 ${mEv.n} 条，右缘 ${mEv.right}，横向溢出 ${mEv.over}px`);
ok(mEv.over === 0, `/meta 维度视图横向溢出 ${mEv.over}px`);
ok(mEv.right <= 390, `证据条右缘 ${mEv.right}（应 ≤390）`);
await p.screenshot({ path: 'shots/lookm-meta-dim.png' });

await p.goto(B + '/meta/?c=US', { waitUntil: 'domcontentloaded' });
await p.locator('[data-meta="region"]').waitFor();
await p.locator('[data-meta-rel]').waitFor({ timeout: 20000 });
const mReg = await p.evaluate(() => {
  const li = [...document.querySelectorAll('[data-meta-rel] li')].map((e) => e.getBoundingClientRect());
  return {
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cols: new Set(li.map((r) => Math.round(r.x))).size,
    right: Math.round(Math.max(...li.map((r) => r.right))),
  };
});
console.log(`/meta 地区画像：相似地区 ${mReg.cols} 列，右缘 ${mReg.right}，横向溢出 ${mReg.over}px`);
ok(mReg.over === 0, `/meta 地区画像横向溢出 ${mReg.over}px`);
ok(mReg.cols === 1, `相似地区在 390 宽上掉成一列（实到 ${mReg.cols} 列）`);
ok(mReg.right <= 390, `相似地区右缘 ${mReg.right}`);
// 「共同点最多」那节是单列，但每行是「名字 + 徽标 + 一串取值名」的三段 flex：
// 取值那段少了 truncate 就按 min-content 撑开，美国那几行有三个取值名，必露
const mSh = await p.evaluate(() => {
  const li = [...document.querySelectorAll('[data-meta-shared] li')].map((e) =>
    e.getBoundingClientRect(),
  );
  return {
    n: li.length,
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    right: Math.round(Math.max(...li.map((r) => r.right))),
  };
});
console.log(`/meta 共同点 ${mSh.n} 行，右缘 ${mSh.right}，横向溢出 ${mSh.over}px`);
ok(mSh.n > 0 && mSh.over === 0, `「共同点最多」在场且不溢出（${mSh.n} 行 / ${mSh.over}px）`);
ok(mSh.right <= 390, `共同点各行右缘 ${mSh.right}`);
await p.screenshot({ path: 'shots/lookm-meta-region.png' });

await browser.close();
done();
