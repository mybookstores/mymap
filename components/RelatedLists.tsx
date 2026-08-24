/**
 * 「与 X 相似或容易混的地区」+「与 X 共同点最多的地区」两节的展示组件。
 *
 * /meta 的地区视图与文章页底部共用一份：算法在 lib/features-core.ts，
 * 同样的 RelatedRegion / SharedRegion 在两处展示。
 *
 * 之前两边各写一份，结果是「/meta 是引用列表、文章页是按钮列表」——
 * 用户嫌 AI 味的另一处就是这里。两边统一掉，今后修一处即可。
 *
 * 主题：两处用色不一致。/meta 是暗色地图那套（bright/muted/faint/hairline）；
 * 文章页是亮色纸面（ink 系 + paper 背景）。由 theme 参数决定，缺省 dark。
 *
 * 这份组件不放 'use client'：文章页是 RSC、MetaBrowser 整体是 client，
 * 两种用法都允许。组件内部不用 useState / useEffect，纯渲染。
 */

import {
  KIND_LABEL,
  type Kind,
  type RelatedRegion,
  type RelatedQuote,
  type SharedRegion,
} from '@/lib/features-core';

/**
 * mine-mentions 抽出来的「原话」分两类：一类是真正写了「在 X 也常见」、
 * 「与 X 不同」这种完整句子（带句末标点或较长），另一类是 A2 段那些
 * 「第 1.2 部分 - 与斯洛伐克不同」章节标题。判定：长度 > 20 视为句子，
 * 否则视为章节——章节标签用引号框起来就成了「「第 1.2 部分 - 与斯洛伐克
 * 不同」」，显然不像话。
 */
function isSentence(text: string) {
  return text.length > 20;
}

/**
 * 主题两套配色。dark = /meta 那套（bright/muted/faint + hairline）；
 * paper = 文章页（ink + ink/55 等透明度档）。
 *
 * 原来两边各写一份时颜色各管各——KIND_STYLE 在文章页是硬编码 hex，
 * 在 /meta 也单独一套。现在合并成一份后必须按主题切，否则亮色页面上
 * 用暗色 token 字会看不见（text-bright 在白纸上就是白字）。
 */
interface Palette {
  /** 大标题字色：/meta 是 text-bright，文章页是 text-ink */
  heading: string;
  /** 小标题与说明字色 */
  caption: string;
  /** 国家名（次级标题）字色 */
  name: string;
  /** 引文正文 */
  body: string;
  /** 国家名悬浮态 */
  nameHover: string;
  /** 章节标签（非句子）字色 */
  label: string;
  /** 出处链接色 */
  link: string;
  linkHover: string;
  /** 竖线分隔色 */
  divider: string;
  /** 计数 / 维度小字色 */
  meta: string;
  /** italic 占位字色 */
  placeholder: string;
}

const PALETTE: Record<'dark' | 'paper', Palette> = {
  dark: {
    heading: 'text-bright',
    caption: 'text-faint',
    name: 'text-bright',
    body: 'text-body',
    nameHover: 'hover:text-accent',
    label: 'text-muted',
    link: 'text-mint',
    linkHover: 'hover:text-bright',
    divider: 'border-hairline',
    meta: 'text-faint',
    placeholder: 'text-faint',
  },
  paper: {
    heading: 'text-ink',
    caption: 'text-ink/45',
    name: 'text-ink',
    body: 'text-ink/75',
    nameHover: 'hover:text-[#1f6bab]',
    label: 'text-ink/55',
    link: 'text-[#1f6bab]',
    linkHover: 'hover:text-[#155a8e]',
    divider: 'border-ink/10',
    meta: 'text-ink/45',
    placeholder: 'text-ink/40',
  },
};

interface QuoteProps {
  q: RelatedQuote;
  p: Palette;
}

/**
 * 一条作者原话块。长的当引文（带「」），短的当章节（直接给标题）。
 * 出处只要有就带上——链接是这页的核心承诺。
 */
function Quote({ q, p }: QuoteProps) {
  const href = q.src ? `/guide/${q.src.slug}/#${q.src.anchor}` : null;
  const sentence = isSentence(q.text);
  return (
    <p className={`text-xs leading-relaxed ${p.body} last:mb-0`}>
      {sentence ? (
        <>
          <span className={p.caption}>「</span>
          {q.text}
          <span className={p.caption}>」</span>
        </>
      ) : (
        <span className={p.label}>{q.text}</span>
      )}
      {href && (
        <a
          href={href}
          className={`ml-1 text-[11px] ${p.link} transition-colors ${p.linkHover}`}
        >
          原文 · {q.src!.heading ?? q.src!.anchor} →
        </a>
      )}
    </p>
  );
}

interface RelatedProps {
  /** RelatedRegion[]，按 kind 已在 features-core 里分好优先级 */
  list: RelatedRegion[];
  /** 当前地区用于渲染空态文案 */
  regionName: string;
  /** 被同类节截掉的条数，写在明面上——截断了当没截过是数据不诚实 */
  more?: number;
  /** 用户在文章页只有一个出口，MetaBrowser 给一个回调实现原地跳转 */
  onPick?: (code: string) => void;
  /** 文章页就是 Link 跳到那篇攻略，没攻略的退回地图 */
  hrefOf?: (code: string) => string | null;
  theme?: 'dark' | 'paper';
  /** 外层 section 的样式（mb-8 / mt-10 等）。MetaBrowser 还要 1px hairline + pt-6，
      文章页只要下边距——不要组件里硬编码，省得将来想嵌进别处还得改 */
  className?: string;
}

/**
 * 「与 X 相似或容易混的地区」一节。分三段：需区分 > 相似 > 也有。
 * 每段独立小标题，每条左侧国名+维度，竖线分隔右侧的作者原话块+出处。
 *
 * onPick 与 hrefOf 二选一：MetaBrowser 用 onPick 切换视图，文章页用
 * hrefOf 跳到对应攻略。两者都给时 onPick 优先。
 */
export function RelatedSection({
  list,
  regionName,
  more,
  onPick,
  hrefOf,
  theme = 'dark',
  className,
}: RelatedProps) {
  if (list.length === 0) return null;
  const p = PALETTE[theme];
  // 按关系类型分组。原文引文缺一条也没有的（比如自动从章节标题抽出的
  // 「第 1.2 部分 - 与斯洛伐克不同」式 link）也保留——它说明这段关系存在，
  // 只是没拿到原话。quotes 为空时单独写一行说明。
  const groups: { kind: Kind; items: RelatedRegion[] }[] = (
    ['confusable', 'similar', 'same'] as const
  )
    .map((k) => ({ kind: k, items: list.filter((r) => r.kind === k) }))
    .filter((g) => g.items.length > 0);

  return (
    <section data-guide-related data-meta-rel className={className}>
      <h2 className={`mb-1 text-sm font-semibold ${p.heading}`}>
        与{regionName}相似或容易混的地区
      </h2>
      <p className={`mb-3 text-xs ${p.caption}`}>
        来自攻略正文里作者写下的跨国参照
        {more && more > 0 ? (
          <span data-guide-rel-more={more}>，另有 {more} 个未列出</span>
        ) : null}
      </p>
      {groups.map((g) => (
        <div
          key={g.kind}
          data-guide-rel-group={g.kind}
          data-meta-rel-group={g.kind}
          data-guide-rel-count={g.items.length}
          className="mb-5 last:mb-0"
        >
          <p
            className={`text-[11px] uppercase tracking-wider ${p.caption}`}
            title={KIND_HEAD[g.kind]}
          >
            {KIND_LABEL[g.kind]} <span className="tabular-nums">· {g.items.length}</span>
          </p>
          <ul className="mt-2 space-y-4">
            {g.items.map((r) => {
              const href = hrefOf?.(r.code);
              const name = (
                <span
                  className={`block text-sm font-semibold ${p.name} transition-colors ${p.nameHover}`}
                >
                  {r.name}
                </span>
              );
              return (
                <li key={r.code} className="flex gap-3">
                  <div className="shrink-0 text-left">
                    {onPick ? (
                      <button onClick={() => onPick(r.code)}>{name}</button>
                    ) : href ? (
                      <a href={href}>{name}</a>
                    ) : (
                      name
                    )}
                    {r.dims.length > 0 && (
                      <span className={`mt-0.5 block text-[11px] ${p.meta}`}>
                        {r.dims.join(' · ')}
                      </span>
                    )}
                  </div>
                  <div className={`min-w-0 flex-1 border-l ${p.divider} pl-3`}>
                    {r.quotes.length === 0 ? (
                      <p className={`text-xs italic ${p.placeholder}`}>
                        这条关系没有原文出处——只有自动从「与 X 相似」式标题抽出
                      </p>
                    ) : (
                      r.quotes.map((q, qi) => <Quote key={qi} q={q} p={p} />)
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

interface SharedProps {
  list: SharedRegion[];
  regionName: string;
  more: number;
  onPick?: (code: string) => void;
  hrefOf?: (code: string) => string | null;
  theme?: 'dark' | 'paper';
  className?: string;
}

/**
 * 「与 X 共同点最多的地区」一节。每条左侧国名+计数，右侧竖线分隔的撞上
 * 取值列表——之前是 truncate 到前三个；现在 wrap 全显示，长就换行。
 *
 * list 应已被 features-core 按 (n, nDims, own) 排序；more 是被截掉的数。
 */
export function SharedSection({
  list,
  regionName,
  more,
  onPick,
  hrefOf,
  theme = 'dark',
  className,
}: SharedProps) {
  if (list.length === 0) return null;
  const p = PALETTE[theme];
  return (
    <section data-guide-shared data-meta-shared className={className}>
      <h2 className={`mb-1 text-sm font-semibold ${p.heading}`}>
        与{regionName}共同点最多的地区
      </h2>
      <p className={`mb-3 text-xs ${p.caption}`}>
        按手工标注的特征取值算的，不是作者原话
        {more > 0 && (
          <span data-guide-shared-more={more} data-shared-more={more}>
            ，另有 {more} 个也撞上两个以上
          </span>
        )}
      </p>
      <ul className="space-y-4">
        {list.map((r) => {
          const label = `${r.n} 个取值 · ${r.nDims} 维`;
          const name = (
            <span
              className={`block text-sm font-semibold ${p.name} transition-colors ${p.nameHover}`}
            >
              {r.name}
            </span>
          );
          const inner = (
            <>
              {name}
              <span className={`mt-0.5 block text-[11px] tabular-nums ${p.meta}`}>
                {label}
              </span>
            </>
          );
          const href = hrefOf?.(r.code);
          return (
            <li key={r.code} className="flex gap-3">
              <div className="shrink-0 text-left">
                {onPick ? (
                  <button
                    onClick={() => onPick(r.code)}
                    data-shared-code={r.code}
                    data-shared-n={r.n}
                    data-shared-label={label}
                  >
                    {inner}
                  </button>
                ) : href ? (
                  <a
                    href={href}
                    data-shared-code={r.code}
                    data-shared-n={r.n}
                    data-shared-label={label}
                  >
                    {inner}
                  </a>
                ) : (
                  inner
                )}
              </div>
              <p
                className={`min-w-0 flex-1 border-l ${p.divider} pl-3 text-xs leading-relaxed ${p.body}`}
              >
                {r.values.join(' · ')}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 段标题 aria 提示——标签单凭文字读不出权重，写在 title 里 */
const KIND_HEAD: Record<Kind, string> = {
  confusable: '需区分——作者说这两国容易混',
  similar: '相似——作者说像但有别',
  same: '也有——同一个特征两边都有',
};