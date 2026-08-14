'use client';

/**
 * 看图猜国家。题库是 public/data/quiz.json（scripts/build-features.mjs 生成），
 * 每题 = 一张已标注国别的攻略配图 + 该维度的题干 + 原文证据句与锚点。
 *
 * 三条设计上的取舍：
 *
 * 1. **随机只发生在客户端**。题库本身是确定的（同一次构建产物字节相同），
 *    出哪十题、四个选项怎么排都在点「开始」之后算。这样 CDN 缓存得住，
 *    也不需要任何后端。
 *
 * 2. **干扰项必须像样**。随机从 60 多个国家里挑三个，玩家不用看图也能排除掉
 *    ——「安提瓜 / 挪威 / 蒙古 / 智利」这种题只是在考地理常识。所以按三档挑：
 *    作者写在同一节里的「易混组」优先 → 同洲/同洋 → 同维度其他国家。
 *
 * 3. **答完给原文**。错题的价值全在这一步：证据句 + 「去看原文」直接跳到
 *    `/guide/<slug>/#<anchor>` 的那一节。锚点在构建期断言过一定跳得中
 *    （scripts/build-features.mjs），所以这条路不会是死链。
 *
 * 计分只用 localStorage，没有账号、没有排行榜。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Close } from '@/components/icons';

export interface QuizDim {
  id: string;
  name: string;
  ask: string;
  n: number;
  regions: number;
}

interface QuizImg {
  src: string;
  w: number | null;
  h: number | null;
  srcSet: string | null;
}

interface Question {
  id: string;
  dim: string;
  c: string;
  img: QuizImg;
  text: string;
  src: { slug: string; anchor: string; heading?: string };
}

interface QuizData {
  dims: QuizDim[];
  regions: Record<string, { name: string; group: string | null }>;
  groups: string[][];
  questions: Question[];
}

/** 一轮几题。十题约两三分钟，短到愿意再来一轮 */
const ROUND = 10;
const STATS_KEY = 'quiz:stats:v1';

interface Stats {
  answered: number;
  correct: number;
  rounds: number;
  best: number;
}
const ZERO: Stats = { answered: 0, correct: 0, rounds: 0, best: 0 };

/** Fisher–Yates。只在事件处理里调，不在渲染期——否则服务端与客户端对不上 */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 抽一轮题。同一个国家在一轮里只出一次——伊朗在特殊街景车里有 117 张图，
 * 题库里已经压到 4 张，但一轮十题里连着撞上三张伊朗照样很蠢。
 */
function buildRound(all: Question[], dims: Set<string>): Question[] {
  const byRegion = new Map<string, Question[]>();
  for (const q of all) {
    if (!dims.has(q.dim)) continue;
    const key = `${q.dim}|${q.c}`;
    if (!byRegion.has(key)) byRegion.set(key, []);
    byRegion.get(key)!.push(q);
  }
  return shuffle([...byRegion.values()])
    .slice(0, ROUND)
    .map((qs) => qs[Math.floor(Math.random() * qs.length)]);
}

/**
 * 四个选项。正确答案 + 三个干扰项，按「易混组 → 同洲 → 同维度 → 全库」四档补齐。
 * 最后一档是给屋顶水箱这种只有两个国家的维度兜底的：同维度凑不出三个干扰项，
 * 宁可跨维度借，也不能出一道只有两个选项的题。
 */
function buildOptions(q: Question, data: QuizData): string[] {
  const sameDim = [...new Set(data.questions.filter((x) => x.dim === q.dim).map((x) => x.c))];
  const group = data.regions[q.c]?.group ?? null;
  const partners = data.groups.filter((g) => g.includes(q.c)).flat();

  const tiers = [
    sameDim.filter((c) => partners.includes(c)),
    sameDim.filter((c) => group && data.regions[c]?.group === group),
    sameDim,
    Object.keys(data.regions),
  ];
  const picks: string[] = [];
  for (const tier of tiers) {
    for (const c of shuffle(tier)) {
      if (picks.length >= 3) break;
      if (c !== q.c && !picks.includes(c)) picks.push(c);
    }
  }
  return shuffle([q.c, ...picks]);
}

interface Answer {
  q: Question;
  picked: string;
  options: string[];
}

export default function Quiz({ dims }: { dims: QuizDim[] }) {
  const [data, setData] = useState<QuizData | null>(null);
  const [failed, setFailed] = useState(false);
  const [on, setOn] = useState<Set<string>>(() => new Set(dims.map((d) => d.id)));
  const [round, setRound] = useState<Question[] | null>(null);
  const [at, setAt] = useState(0);
  const [options, setOptions] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [log, setLog] = useState<Answer[]>([]);
  const [stats, setStats] = useState<Stats>(ZERO);

  // 题库 245KB，进页面就开始拉——玩家还在读上面那段说明，通常已经到手了
  useEffect(() => {
    fetch('/data/quiz.json')
      .then((r) => r.json())
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  // localStorage 只能在挂载后读：服务端没有它，渲染期读会 hydration 不一致
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) setStats({ ...ZERO, ...JSON.parse(raw) });
    } catch {
      /* 隐私模式下 localStorage 会抛，记不了分而已，不该拦住答题 */
    }
  }, []);
  const save = (s: Stats) => {
    setStats(s);
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(s));
    } catch {
      /* 同上 */
    }
  };

  const cur = round?.[at] ?? null;
  const done = Boolean(round) && at >= (round?.length ?? 0);
  const correct = log.filter((a) => a.picked === a.q.c).length;
  const dimOf = useMemo(() => new Map(dims.map((d) => [d.id, d])), [dims]);

  const start = useCallback(() => {
    if (!data) return;
    const qs = buildRound(data.questions, on);
    if (!qs.length) return;
    setRound(qs);
    setAt(0);
    setLog([]);
    setPicked(null);
    setOptions(buildOptions(qs[0], data));
  }, [data, on]);

  const pick = (c: string) => {
    if (!cur || picked) return;
    setPicked(c);
    setLog((l) => [...l, { q: cur, picked: c, options }]);
    save({
      ...stats,
      answered: stats.answered + 1,
      correct: stats.correct + (c === cur.c ? 1 : 0),
    });
  };

  const next = useCallback(() => {
    if (!round || !data || !picked) return;
    const to = at + 1;
    setAt(to);
    setPicked(null);
    if (to < round.length) setOptions(buildOptions(round[to], data));
    else save({ ...stats, rounds: stats.rounds + 1, best: Math.max(stats.best, correct) });
  }, [round, data, picked, at, stats, correct]);

  // 下一题的图提前拉：不预加载的话每次「下一题」都会先白一下再出图
  useEffect(() => {
    const n = round?.[at + 1];
    if (!n) return;
    const img = new Image();
    if (n.img.srcSet) img.srcset = n.img.srcSet;
    img.src = n.img.src;
  }, [round, at]);

  // 键盘：1-4 选项、Enter/空格下一题。鼠标党无感，键盘党快一倍。
  // 故意不写依赖数组：每次渲染重挂一遍，闭包里的 options/picked 才是最新的
  useEffect(() => {
    if (!cur) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '4') {
        const c = options[Number(e.key) - 1];
        if (c) pick(c);
      } else if ((e.key === 'Enter' || e.key === ' ') && picked) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const nameOf = (c: string) => data?.regions[c]?.name ?? c;
  const toggle = (id: string) =>
    setOn((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n.size ? n : s; // 一个维度都不选就没题可出，最后一个不许关
    });

  // ── 开始页 ───────────────────────────────────────────────────────────
  if (!round) {
    const total = dims.filter((d) => on.has(d.id)).reduce((n, d) => n + d.n, 0);
    return (
      // data-quiz 是给 checks/quiz.mjs 认阶段用的：三个阶段长得完全不同，
      // 靠文案匹配（「开始答题」）会在改文案的那天静默失效
      <div data-quiz="start">
        <div className="flex flex-wrap gap-2">
          {dims.map((d) => (
            <button
              key={d.id}
              onClick={() => toggle(d.id)}
              aria-pressed={on.has(d.id)}
              className={`rounded-full px-3.5 py-2 text-xs transition-colors duration-150 ${
                on.has(d.id)
                  ? 'bg-accent text-space'
                  : 'bg-surface text-muted hover:bg-surface-hi hover:text-body'
              }`}
            >
              {d.name}
              <span className="ml-1.5 tabular-nums opacity-70">{d.n}</span>
            </button>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button
            data-quiz-start
            onClick={start}
            disabled={!data}
            className="flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-space transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
          >
            {data ? `开始答题 · ${ROUND} 题` : failed ? '题库没加载出来' : '题库加载中…'}
            <ArrowRight size={15} />
          </button>
          <p className="text-xs text-faint">
            从 <span className="tabular-nums text-muted">{total}</span> 题里随机抽 {ROUND} 题
            {stats.answered > 0 && (
              <>
                {' · '}累计答过 <span className="tabular-nums text-muted">{stats.answered}</span> 题、
                对 <span className="tabular-nums text-muted">{stats.correct}</span> 题
                {stats.rounds > 0 && (
                  <>
                    {' · '}单轮最好 <span className="tabular-nums text-muted">{stats.best}</span>/{ROUND}
                  </>
                )}
              </>
            )}
          </p>
        </div>
        {failed && (
          <p className="mt-3 text-xs text-muted">
            /data/quiz.json 请求失败。刷新一次；仍不行说明这次部署的产物不完整。
          </p>
        )}
      </div>
    );
  }

  // ── 结算页 ───────────────────────────────────────────────────────────
  if (done) {
    const wrong = log.filter((a) => a.picked !== a.q.c);
    return (
      <div data-quiz="done" data-correct={correct} data-total={log.length}>
        <p className="text-sm text-muted">
          这一轮 <span className="text-3xl font-bold tabular-nums text-bright">{correct}</span>
          <span className="text-bright"> / {log.length}</span>
          {stats.best > 0 && <span className="ml-3 text-xs text-faint">最好 {stats.best}/{ROUND}</span>}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={start}
            className="flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-space transition-opacity duration-150 hover:opacity-90"
          >
            再来一轮
            <ArrowRight size={15} />
          </button>
          <button
            onClick={() => setRound(null)}
            className="flex min-h-11 items-center rounded-full px-4 text-sm text-muted transition-colors duration-150 hover:bg-surface hover:text-bright"
          >
            换维度
          </button>
        </div>

        {/* 错题才值得回看：图 + 你选的 + 正确答案 + 原文那一节 */}
        {wrong.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 border-b border-hairline pb-3 text-sm font-semibold text-bright">
              错的 {wrong.length} 题
            </h2>
            <ul className="space-y-5">
              {wrong.map((a) => (
                <li key={a.q.id} className="flex gap-4">
                  <img
                    src={a.q.img.src}
                    srcSet={a.q.img.srcSet ?? undefined}
                    sizes="112px"
                    alt=""
                    loading="lazy"
                    className="h-20 w-28 shrink-0 rounded-md bg-surface object-cover"
                  />
                  <div className="min-w-0">
                    <p className="text-sm text-body">
                      <span className="text-faint line-through">{nameOf(a.picked)}</span>
                      <span className="mx-2 text-faint">→</span>
                      <span className="font-medium text-accent">{nameOf(a.q.c)}</span>
                      <span className="ml-2 text-xs text-faint">
                        {dimOf.get(a.q.dim)?.name}
                      </span>
                    </p>
                    {a.q.text && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{a.q.text}</p>
                    )}
                    <a
                      href={`/guide/${a.q.src.slug}/#${a.q.src.anchor}`}
                      className="mt-1 inline-block text-xs text-mint transition-colors hover:text-bright"
                    >
                      去看原文 →
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  // ── 答题页 ───────────────────────────────────────────────────────────
  const q = cur!;
  const right = picked === q.c;
  return (
    <div data-quiz="play" data-at={at}>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm text-body">{dimOf.get(q.dim)?.ask ?? '这是哪个国家？'}</p>
        <p className="shrink-0 text-xs tabular-nums text-faint">
          {at + 1} / {round.length} · 对 {correct}
        </p>
      </div>

      {/* 图是题面本身，给它整块地方。object-contain：攻略截图长宽比什么都有，
          cover 会把杆顶或车顶那点关键细节裁掉，而那正是答案所在 */}
      <div className="mt-3 overflow-hidden rounded-lg bg-surface">
        <img
          key={q.id}
          data-quiz-img
          src={q.img.src}
          srcSet={q.img.srcSet ?? undefined}
          sizes="(min-width: 768px) 700px, 100vw"
          width={q.img.w ?? undefined}
          height={q.img.h ?? undefined}
          alt={dimOf.get(q.dim)?.name ?? '题图'}
          className="mx-auto max-h-[48vh] w-auto max-w-full object-contain"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((c, i) => {
          const isRight = c === q.c;
          const isPicked = c === picked;
          // 答完之后：正确答案实心点亮，选错的那个划掉。不用红绿——六套主题里
          // 只有 accent 一个高亮色是跟着主题走的，硬塞一支红会在明色主题里发灰
          const tone = !picked
            ? 'bg-surface text-body hover:bg-surface-hi hover:text-bright'
            : isRight
              ? 'bg-accent text-space'
              : isPicked
                ? 'bg-surface-hi text-faint line-through'
                : 'bg-surface text-faint';
          return (
            <button
              key={c}
              data-opt={c}
              onClick={() => pick(c)}
              disabled={Boolean(picked)}
              className={`flex min-h-12 items-center gap-2.5 rounded-lg px-4 text-left text-sm transition-colors duration-150 disabled:cursor-default ${tone}`}
            >
              <span className="w-4 shrink-0 text-center text-xs tabular-nums opacity-60">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{nameOf(c)}</span>
              {picked && isRight && <Check size={15} />}
              {picked && isPicked && !isRight && <Close size={15} />}
            </button>
          );
        })}
      </div>

      {picked && (
        <div className="mt-5 border-t border-hairline pt-4">
          <p data-quiz-verdict className="text-sm font-medium text-bright">
            {right ? '答对了' : `答错了，是${nameOf(q.c)}`}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            {q.text || '原文这一节只有配图，没有文字说明。'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              data-quiz-next
              onClick={next}
              className="flex min-h-11 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-space transition-opacity duration-150 hover:opacity-90"
            >
              {at + 1 < round.length ? '下一题' : '看结果'}
              <ArrowRight size={15} />
            </button>
            <a
              href={`/guide/${q.src.slug}/#${q.src.anchor}`}
              className="text-xs text-mint transition-colors hover:text-bright"
            >
              去看原文的这一节 →
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
