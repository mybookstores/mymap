#!/usr/bin/env node
/**
 * A2 段：把「拿两个国家对着讲」的段落抽成特征。**这是全语料里浓度最高的一段**——
 * 作者已经替我们做完了最难的判断：哪些国家容易混、混在哪个特征上。
 *
 *   node scripts/mine-compare.mjs        # 写 data/features/auto/compare/*.json
 *   node scripts/mine-compare.mjs --dry  # 只看会抽出什么
 *
 * 两种文体，两套解析：
 *
 * 【表格式】四篇「易混国家」专题的 `人文` 节是 markdown 表格：**行是特征、列是国家**，
 * 单元格里就是那国那个特征的图和描述。行标题 → 维度靠下面 ROW_DIMS 这张表（数据，
 * 不是代码）；列标题 → 国别靠 corpus 的全等匹配。一格就是一条 claim，几乎零判断。
 *
 * 【散文式】国别攻略里的「独有特征 / 共有特征 / 与X不同 / 相似之处」小节走 plonkit 体例：
 * **先一张图，紧跟一段讲这张图**，然后可选一个 `>` 引用块讲对照国。所以：
 *   · 非引用块 → 本文档的国家；
 *   · 引用块 → 对照国（前提是这块里真提到它，否则是第三国参照，留给 B 段）。
 * 不认这条的话，美加那节里加拿大的 10 张图会被记成美国的——图是对的，答案是错的。
 *
 * 三个坑，都是实测踩出来的，写在这里免得下次再踩：
 *
 * 1. **共有节的图要同时挂在两国名下。** 「爱尔兰和英国都用木质电线杆」这张图当题面
 *    没有唯一答案。挂两国正好触发 build-features 已有的「多国共用图整张排除」规则，
 *    不用为它新加开关：/meta 上两国都有图有据，题库里它自己就消失了。
 * 2. **单元格里的图不一定是本列那国的。** confused_3 塞内加尔那列的街景车图，
 *    图注写着「肯尼亚街景车但是没有涉水喉」——作者故意放张肯尼亚的来讲怎么区分。
 *    所以每格都过一遍 suspectMention()：外国国名前面没有「与/注意/区分/相比」这类
 *    对照词的，整格退回并打出来。只按「第一个提到的国家」判会误伤泰国那格
 *    （「四边形电线杆注意与斯里兰卡多边形进行区分」）。
 * 3. **认不出的行、退回的格、没维度的块，一律打出来。** 静默丢的表现是某个特征在
 *    /meta 上凭空少几个国家，没人会发现。
 */
import { dimMatcher, imagesIn, loadCorpus, loadDims, mentionMatcher, nfkc, sectionsOf, sentences, stripMd, writeJson } from './corpus.mjs';

/**
 * 表格行标题 → 维度。一行可以对多个维度：「标线」那格写的是「白色边线+黄色中间」，
 * 边线和中线各是一个维度，同一句话当两边的证据是诚实的。
 * 认不出的行会打出来——加一行在这里就收进来了，脚本不用改。
 */
const ROW_DIMS = {
  国旗: ['flag'],
  语言: ['language'],
  标线: ['line-edge', 'line-center'],
  地线: ['line-edge', 'line-center'],
  电线杆: ['pole-material'],
  路桩: ['bollard'],
  '反光导标/路桩': ['bollard'],
  街景车: ['cam-car'],
  左右行: ['drive-side'],
  车牌: ['plate'],
  诱导标志: ['sign-arrow'],
  高速护栏: ['guardrail'],
  路牌背面: ['sign-color'],
  让行标志: ['sign-color'],
  公路编号: ['sign-color'],
  gen: ['cam-gen'],
  GEN: ['cam-gen'],
  // 行标题过 NFKC 之后全角括号变半角，这里得写半角，不然这一行静静地漏掉
  '国家缩写(后缀)': ['domain'],
};

/** 四篇易混专题。表格在 `人文` 节，`自然` 节讲地形气候（档三，不进受控词表） */
const TABLES = ['confused_1', 'confused_2', 'confused_3', 'confused_4'];

/**
 * 散文式的比较小节。`c` 是本文档的国家，`vs` 是对照国。
 * `kind` 决定图怎么归：
 *   confusable = 「独有 / 区分 / 与X不同」，图各归各国，可以出题；
 *   same       = 「共有 / 相似之处」，图同时挂两国 → 题库自动排除（见上文坑 1）。
 * 这张表是**逐节看过**才写下的，不是按标题猜的：ukraine 那节标题写「相似」，
 * 正文却在讲乌克兰自己的电线杆，只有个别句子提到俄罗斯——所以它是 same。
 */
const PROSE = [
  { slug: 'united-states', anchor: '1-1-美国独有特征', c: 'US', vs: 'CA', kind: 'confusable' },
  { slug: 'united-states', anchor: '1-2-美加共有特征', c: 'US', vs: 'CA', kind: 'same' },
  { slug: 'ireland', anchor: '1-1-区分爱尔兰与英国', c: 'IE', vs: 'GB', kind: 'confusable' },
  { slug: 'ireland', anchor: '1-2-爱尔兰与英国的相似之处', c: 'IE', vs: 'GB', kind: 'same' },
  { slug: 'czechia', anchor: '第1-2部分-与斯洛伐克不同', c: 'CZ', vs: 'SK', kind: 'confusable' },
  { slug: 'slovakia', anchor: '第1-2部分-与捷克不同', c: 'SK', vs: 'CZ', kind: 'confusable' },
  { slug: 'ukraine', anchor: '第1-2步-与俄罗斯相似的判断技巧', c: 'UA', vs: 'RU', kind: 'same' },
];

/**
 * A2 本地同义词表：`dims.json` 的 kw 认不出、但这几节反复在讲的说法。
 *
 * **不往 dims.json 里加**是故意的：那张表的 kw 决定 C 段每个维度要标多少句
 * （`标志` 两个字进去，sign-color 的候选句立刻翻倍），而这里要的只是
 * 「这一块说的是哪个维度」。plonkit 体例下这几节几乎全在讲牌子，
 * 说法是「路标 / 道路标志 / 标志杆 / 让行标 / 警告标志」，一个都不在 kw 里。
 *
 * 按顺序取第一个命中，所以**具体的排在前面**：「庑殿顶」要先于「房屋」，
 * 不然「短边朝向马路，庑殿顶」会被记成外墙而不是屋顶。
 * 走这张表判出来的块，`--dry` 会逐条列出来——判错了看得见。
 */
const LOCAL_KW = [
  [/公里标|里程标|公里桩/, 'milestone'],
  [/城镇入口|入口牌|地名牌|界牌/, 'sign-place'],
  [/尖音符|变音符|拼写|字母|语支/, 'script'],
  [/双语|斜体|官方语|口音/, 'language'],
  [/连锁店|便利店|加油站|连锁餐厅|快餐/, 'shop-sign'],
  [/庑殿顶|茅草|铁皮顶|坡屋顶/, 'roof'],
  [/百叶窗|房屋|房子|民居|住宅|房车|棚车/, 'building'],
  [/树篱|篱|围栏/, 'fence'],
  [/二代|三代|代街景/, 'cam-gen'],
  [/隆起标线|减速带|路面|草地/, 'road-surface'],
  [/路标|道路标志|标志|路牌|标牌|警示牌|警告|让行|指示牌|道牌/, 'sign-color'],
];

/**
 * 维度判不出、或判错的块，在这里定死。key 是 `<slug>#<anchor>|<证据句头 10 字>`，
 * value 是维度 id，`null` = 这块不出 claim（讲的是别的事，或者是纯提醒句）。
 * 用正文开头而不是块序号：文档重新同步后序号会整体挪，正文不会。
 * 表里有 key 但语料里找不到对应块的，脚本会报出来——改文档时别让这张表悄悄失效。
 */
const DIM_FIX = {
  // 42 维里没有对应维度的东西。硬塞进最像的那个维度，/meta 上就会出现
  // 「路牌与标志牌：这是美国最常见的橙色施工桶」这种条目，不如明着不收
  'united-states#1-1-美国独有特征|橙白配色的光缆标记几': null, // 光缆标记桩
  'united-states#1-1-美国独有特征|这是美国最常见的橙色': null, // 施工桶（kw「建筑」误命中 building）
  'united-states#1-2-美加共有特征|北美半挂式卡车的车鼻': null, // 半挂卡车车型
  'united-states#1-2-美加共有特征|带有这种立柱的邮箱，': null, // 邮箱（kw「旗帜」误命中 flag，说的不是国旗）
  'united-states#1-2-美加共有特征|在美国和加拿大，特别': null, // 红绿灯的支撑金属条
  // dims.json 的 kw 判错的：这几句里另一个维度的词出现得更多
  'united-states#1-1-美国独有特征|美国使用美式英语拼写': 'language', // 误命中 tunnel-bridge
  'united-states#1-1-美国独有特征|这对于区分加拿大的英': 'language', // 误命中 sign-speed
  'united-states#1-1-美国独有特征|二代街景在美国本土十': 'cam-gen', // 误命中 coverage
  'ireland#1-1-区分爱尔兰与英国|在爱尔兰，道路两边的': 'line-edge', // 「两边的黄色虚线」是边线，不是中线
  'ireland#1-1-区分爱尔兰与英国|你常会在乡村小路的中': 'road-surface', // 乡村小路中间长草（boreen）
  'czechia#第1-2部分-与斯洛伐克不同|斯洛伐克通常使用红色': 'sign-color', // 街道标志，误命中 script
  'czechia#第1-2部分-与斯洛伐克不同|捷克公里标记在黑色框': 'milestone', // 「水平中线」误命中 line-center
  'czechia#第1-2部分-与斯洛伐克不同|斯洛伐克的公里标志通': 'milestone',
  'slovakia#第1-2部分-与捷克不同|斯洛伐克的骑行图标会': 'sign-color', // 「字母 C」误命中 script
  'ukraine#第1-2步-与俄罗斯相似的判断技巧|独栋住宅在乌克兰的郊': 'building', // 「植被密集」误命中 vegetation
};

/** 对照词：外国国名前面出现这些，说明是「注意别和它混」，不是「这图是它的」 */
const CONTRAST = /[与和同]|注意|区分|区别|相比|不要|弄混|混淆|除|其他|其它|类似|相似|也可|同样|vs/i;
/** 分句：对照词只在**同一小句**里算数，跨句不算 */
const CLAUSE = /[。；;！!？?（）()，,、\n]/;
/**
 * 否定/罕见句。**只在这块没有图的时候**才拿它拦——
 * 「斯洛伐克没有任何二代」说的是对照国**没有**这个特征，记成 claim 就是写反了；
 * 而「捷克铁路道口标志没有背景」配着图，没有背景本身就是那张图里看得见的特征。
 */
const NEG = /没有|不常见|不太常见|很少|少见|罕见|极少|不会|不存在|并非|不那么/;
/** 整节开头的适用范围声明，不是特征。整行丢掉（理由见下面用到它的地方） */
const PREAMBLE = /^(前排提醒|重要提示)[：:]|^以下信息/;

const DRY = process.argv.includes('--dry');
const C = loadCorpus();
const dims = loadDims();
const dimById = new Map(dims.map((d) => [d.id, d]));
const matchers = dims.map(dimMatcher);
const mention = mentionMatcher(C.isoOfName);

const byDim = new Map();
const links = [];
const report = { rows: [], cells: [], blocks: [], prose: [], fixes: new Set() };
/**
 * 一条 claim 进桶。同一（维度, 国家, 出处, 证据句）只留一条，图并起来——
 * 表格里 `标线` 和 `地线` 两行都映射到 line-center + line-edge，同一节同一国
 * 会拿着同一句话来两次。**证据句不同的不并**：捷克那节里 sign-color 有八块，
 * 每块一句话一张图，并成一条就只剩一句话和一张缩略图，/meta 上白丢七条。
 */
const push = (dim, claim) => {
  if (!byDim.has(dim)) byDim.set(dim, []);
  const bucket = byDim.get(dim);
  const same = bucket.find(
    (x) => x.c === claim.c && x.src.slug === claim.src.slug && x.src.anchor === claim.src.anchor && x.text === claim.text,
  );
  if (!same) {
    bucket.push(claim);
    return;
  }
  for (const img of claim.imgs) if (!same.imgs.includes(img)) same.imgs.push(img);
  if (claim.text && !same.text.includes(claim.text)) same.text = `${same.text}；${claim.text}`.slice(0, 180);
};

/**
 * 一条跨国关系。同一维度下同一组国家只留第一条（`dim` 为 null 表示整体易混，不限维度）。
 * **`kind` 故意不进 key**：美加、爱英都各有「独有」和「共有」两节，两条整节关系
 * 会同时说这两国「易混」和「共有」——摆在一起像自相矛盾。PROSE 里 confusable 排在
 * same 前面，于是留下的是可操作的那条（「这两个要会分」），共有的信息在 claim 里还在。
 */
const linkKeys = new Set();
const addLink = (l) => {
  const k = `${l.dim}|${[l.from, ...l.to].sort().join('-')}`;
  if (linkKeys.has(k)) return;
  linkKeys.add(k);
  links.push(l);
};

/** 单元格/块里提到的、没有对照词打招呼的外国 —— 有就说明这段话的主角不是本列那国 */
function suspectMention(text, own) {
  const t = nfkc(text);
  for (const m of mention(t)) {
    if (m.code === own) continue;
    const at = t.indexOf(m.name);
    const clause = t.slice(0, at).split(CLAUSE).pop() ?? '';
    if (!CONTRAST.test(clause)) return m;
  }
  return null;
}

/** 证据句：攒到 40 字为止、最多两句、硬顶 180 字（和 mine-sections 同一套口径） */
const evidence = (text) => {
  const out = [];
  for (const s of sentences(stripMd(text).replace(/\*+/g, ''))) {
    out.push(s);
    if (out.join('。').length >= 40 || out.length >= 2) break;
  }
  return out.join('。').slice(0, 180);
};

/**
 * 块 → 维度。三档依次试，`how` 记下是哪一档判的：
 *   定死   DIM_FIX 里点名的（含明确不收的 null）
 *   dims   dims.json 的 kw 命中数最高的
 *   A2词表 LOCAL_KW，按顺序第一个命中
 */
function dimOf(key, text) {
  if (key in DIM_FIX) {
    report.fixes.add(key);
    return { dim: DIM_FIX[key], how: '定死' };
  }
  let best = null;
  let n = 0;
  for (const m of matchers) {
    const hits = m.hits(text).length;
    if (hits > n) {
      n = hits;
      best = m.id;
    }
  }
  if (best) return { dim: best, how: 'dims' };
  for (const [re, dim] of LOCAL_KW) if (re.test(text)) return { dim, how: 'A2词表' };
  return { dim: null, how: '认不出' };
}

// ── 表格式：行=维度、列=国家 ──────────────────────────────────────────────
for (const slug of TABLES) {
  const doc = C.bySlug(slug);
  if (!doc) { console.error(`✗ 语料里没有 ${slug}`); process.exit(1); }
  for (const sec of sectionsOf(doc.md)) {
    const lines = sec.raw.split('\n').filter((l) => /^\s*\|/.test(l));
    if (lines.length < 3) continue;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|');
    const head = cells(lines[0]);
    if (!/^\s*\|?[\s:|-]+$/.test(lines[1])) continue; // 第二行不是分隔行，就不是表

    // 列 → 国别。表头第一格是空的（行标题那一列）
    const cols = head.map((h, i) => {
      if (i === 0) return null;
      const name = nfkc(stripMd(h).replace(/\*+/g, ''));
      const hit = C.resolve(name);
      if (!hit) report.rows.push({ slug, what: `表头认不出国名「${name}」` });
      return hit && C.hasCode(hit.code) ? hit.code : null;
    });

    for (const line of lines.slice(2)) {
      const row = cells(line);
      const label = nfkc(stripMd(row[0]).replace(/\*+/g, ''));
      const dimIds = ROW_DIMS[label];
      if (!dimIds) {
        report.rows.push({ slug, what: `没映射的行「${label}」` });
        continue;
      }
      for (const d of dimIds) if (!dimById.has(d)) { console.error(`✗ dims.json 里没有 ${d}`); process.exit(1); }

      const owners = [];
      for (let i = 1; i < row.length; i++) {
        const code = cols[i];
        if (!code) continue;
        const raw = row[i].replace(/<br\s*\/?>/gi, '\n');
        const imgs = imagesIn(raw);
        const text = evidence(raw);
        if (!text && !imgs.length) continue;
        owners.push(code);

        const bad = suspectMention(text, code);
        if (bad) {
          report.cells.push({ slug, label, code, name: bad.name, text: text.slice(0, 46) });
          continue; // 整格退回：图很可能是 bad 那国的
        }
        for (const dim of dimIds) {
          push(dim, {
            c: code,
            text,
            src: { slug, anchor: sec.id, heading: sec.heading },
            imgs,
          });
        }
      }
      // 一行里并排列出来的国家，本身就是「这几个在这个特征上容易混」的答案
      if (owners.length >= 2) {
        for (const dim of dimIds) {
          addLink({
            from: owners[0],
            to: owners.slice(1),
            dim,
            kind: 'confusable',
            text: `作者把它们并排放在同一张对比表里：${doc.title}`,
            src: { slug, anchor: sec.id, heading: sec.heading },
          });
        }
      }
    }
  }
}

// ── 散文式：图在前、正文紧跟、`>` 引用块讲对照国 ──────────────────────────
for (const { slug, anchor, c, vs, kind } of PROSE) {
  const doc = C.bySlug(slug);
  if (!doc) { console.error(`✗ 语料里没有 ${slug}`); process.exit(1); }
  const sec = sectionsOf(doc.md).find((s) => s.id === anchor);
  if (!sec) { console.error(`✗ ${slug} 里没有锚点 ${anchor}（文档改了？）`); process.exit(1); }

  /** 块：一组图 + 紧跟它的正文。引用级别变化也断块 */
  const blocks = [];
  let cur = null;
  for (const raw of sec.raw.split('\n')) {
    const quoted = /^\s*>/.test(raw);
    const line = raw.replace(/^\s*>\s?/, '').trim();
    if (!line) continue;
    const imgs = imagesIn(line);
    const text = stripMd(line).replace(/\*+/g, '').trim();
    // 整节开头的适用范围声明（「前排提醒：…」「以下信息适用于美国和加拿大」）。
    // 不能只在取证据句时躲开它：它后面紧跟的图会算进这一块，于是第一条 claim 的
    // 证据句是「前排提醒…」、配的却是车牌图——图对，话不对。
    // 判的是剥掉 markdown 之后的文本：原文里这行是 `**前排提醒**：`，带着星号匹配不上
    if (text && PREAMBLE.test(text)) continue;
    // 图和正文的先后在两种文体里是反的：本国块是「图在前、正文紧跟」，
    // 引用块是「先说加拿大怎样、再贴加拿大的图」。所以只有「图—正文—图」
    // 这种真正的下一张才断块；正文后面第一次出现的图仍算这一块的
    const startNew = !cur || cur.quoted !== quoted || (imgs.length && cur.text && cur.imgs.length);
    if (startNew) {
      cur = { quoted, imgs: [], text: '' };
      blocks.push(cur);
    }
    cur.imgs.push(...imgs);
    if (text) cur.text += (cur.text ? '\n' : '') + text;
  }
  // 只有图、一句话都没有的块，是上一块那段话的第二、第三张图（节末尾常有）。
  // 单独留着就是一条没有证据句的 claim，并回去才对
  for (let i = blocks.length - 1; i > 0; i--) {
    if (blocks[i].text || blocks[i].quoted !== blocks[i - 1].quoted) continue;
    blocks[i - 1].imgs.push(...blocks[i].imgs);
    blocks.splice(i, 1);
  }

  for (const b of blocks) {
    if (!b.text && !b.imgs.length) continue;
    const text = evidence(b.text);
    const key = `${slug}#${anchor}|${(text || '').replace(/\s/g, '').slice(0, 10)}`;
    const at = { key, quoted: b.quoted, text: text.slice(0, 34), imgs: b.imgs.length };

    // 先判这块是谁的，再判维度。引用块讲第三国的（捷克那节里的「这在德国也很常见」）
    // 是 B 段的活，维度判得再准也不该在这里出 claim
    let codes;
    if (b.quoted) {
      // 只有图、一句话都没有的引用块（节末尾那种「再补一张」）。上一块讲的是本国，
      // 拿它的话当证据就是把捷克的描述配上斯洛伐克的图，归谁都是猜，不如不收
      if (!b.text) {
        report.blocks.push({ ...at, why: '引用块只有图没有话，归谁都是猜' });
        continue;
      }
      if (!mention(b.text).some((m) => m.code === vs)) {
        report.blocks.push({ ...at, why: '引用块没提对照国，留给 B 段' });
        continue;
      }
      codes = [vs];
    } else {
      // 共有节：图同时挂两国 → build-features 的「多国共用图」规则把它从题库排除
      codes = kind === 'same' ? [c, vs] : [c];
    }

    if (!b.imgs.length && NEG.test(text)) {
      report.blocks.push({ ...at, why: '没有图的否定句（说的是「没有 / 很少」）' });
      continue;
    }

    const { dim, how } = dimOf(key, b.text || text);
    if (!dim) {
      report.blocks.push({ ...at, why: how === '定死' ? '定死为不出' : '认不出维度' });
      continue;
    }
    report.prose.push({ ...at, dim, how, codes: codes.join('+') });
    for (const code of codes) {
      // 共有节里，句子的主语几乎总是本文档那个国家（「爱尔兰的大部分地区都用树篱」），
      // 原样挂到对照国名下，/meta 上就是「英国 · 围墙与栅栏：爱尔兰的大部分地区…」——
      // 归属是对的（作者在节首明说这节共通），读起来却像错。所以对照国那份标出来源：
      // 它的证据不是这句话本身，是作者把这句话写在了「共有」那一节里。
      const borrowed = !b.quoted && kind === 'same' && code !== c;
      push(dim, {
        c: code,
        text: borrowed ? `〔作者列在「${sec.heading}」一节〕${text}`.slice(0, 180) : text,
        src: { slug, anchor: sec.id, heading: sec.heading },
        imgs: [...b.imgs],
      });
    }
  }

  // 整节级别的关系：`dim: null` = 不限某个维度，作者是拿整节在讲这两国怎么分。
  // 硬挂到某个维度上（比如「街景覆盖」）会在 /meta 那个维度下凭空多出一条关系
  addLink({
    from: c,
    to: [vs],
    dim: null,
    kind,
    text: sec.heading,
    src: { slug, anchor: sec.id, heading: sec.heading },
  });
}

// ── 落盘 ────────────────────────────────────────────────────────────────
const stamp = (dim, claims) => ({
  _doc: [
    'scripts/mine-compare.mjs 的产物（A2 段），**别手改**：每次重跑整体覆盖。',
    '来源是「拿两个国家对着讲」的段落：四篇易混国家专题的对比表 + 国别攻略里的',
    '「独有 / 共有 / 与X不同 / 相似之处」小节。共有节的图同时挂在两国名下，',
    '于是 build-features 的「多国共用图不出题」那条规则会把它从题库排除——这是故意的。',
  ],
  dim,
  source: 'auto:compare',
  claims: claims.sort((a, b) => a.c.localeCompare(b.c) || a.src.slug.localeCompare(b.src.slug)),
});

console.log(`表格 ${TABLES.length} 篇、散文小节 ${PROSE.length} 个\n`);
let total = 0;
let imgTotal = 0;
for (const [dim, claims] of [...byDim].sort()) {
  const cs = new Set(claims.map((c) => c.c));
  const imgs = claims.reduce((n, c) => n + c.imgs.length, 0);
  total += claims.length;
  imgTotal += imgs;
  console.log(
    `  ${dim.padEnd(16)} ${String(claims.length).padStart(3)} 条 / ${String(cs.size).padStart(2)} 个地区 / ${imgs} 张图`,
  );
  if (!DRY) writeJson(`data/features/auto/compare/${dim}.json`, stamp(dim, claims));
}
console.log(`  合计 ${total} 条 claim、${imgTotal} 张图、${links.length} 条跨国关系`);
if (!DRY) {
  writeJson('data/features/auto/compare/links.json', {
    _doc: [
      'A2 段自动抽出的跨国关系（生成物，别手改）。',
      'confusable = 作者并排放在同一张对比表里 / 写在「与X不同」节里；',
      'same = 「共有特征」「相似之处」节，作者明说这条两国共通。',
    ],
    source: 'auto:compare',
    // 整节关系的 dim 是 null（作者拿整节讲这两国怎么分，不限维度），排序得容得下它
    links: links.sort((a, b) => (a.dim ?? '').localeCompare(b.dim ?? '') || a.from.localeCompare(b.from)),
  });
}

if (report.rows.length) {
  console.log(`\n表格里没收进来的 ${report.rows.length} 处（加一行 ROW_DIMS 就能收）：`);
  for (const r of report.rows) console.log(`  ${r.slug}  ${r.what}`);
}
if (report.cells.length) {
  console.log(`\n整格退回 ${report.cells.length} 处（格子里的图很可能是别国的）：`);
  for (const c of report.cells) console.log(`  ${c.slug} ${c.label} ${c.code} 列里没打招呼就提到「${c.name}」：${c.text}`);
}
if (DRY && report.prose.length) {
  console.log(`\n散文块判到的维度 ${report.prose.length} 处（--dry 才列，用来核对判得对不对）：`);
  for (const b of report.prose)
    console.log(`  ${b.dim.padEnd(13)} ${b.how.padEnd(6)} ${b.codes.padEnd(5)} ${String(b.imgs).padStart(2)}图  ${b.text}`);
}
if (report.blocks.length) {
  console.log(`\n散文块没出 claim 的 ${report.blocks.length} 处：`);
  for (const b of report.blocks)
    console.log(`  ${String(b.imgs).padStart(2)}图 ${b.quoted ? '引用' : '正文'} ${b.why}  ${b.key}\n        ${b.text}`);
}
const stale = Object.keys(DIM_FIX).filter((k) => !report.fixes.has(k));
if (stale.length) {
  console.log(`\n⚠ DIM_FIX 里 ${stale.length} 条对不上语料（文档改过？这几条已经不起作用了）：`);
  for (const k of stale) console.log(`  ${k}`);
}
