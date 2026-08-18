/**
 * 特征挖掘的公共底座：mine-vocab / mine-sections / mine-candidates / build-features
 * 四个脚本共用这一份「怎么读语料、怎么切句、怎么把一个中文名认成 ISO2」。
 *
 * 分出来的理由很实在：这四件事只要有两份实现就会漂移，而漂移的表现是**数据静静地错**——
 * 锚点跳不动、同一个国家在两个文件里两个码、句子在这个脚本里是一句在那个脚本里是两句。
 * 探针查得出页面白屏，查不出这些。
 *
 * 三条不打算让调用方重写的规则：
 *   1. 锚点 id 一律走 lib/headings.mjs（渲染端同一份），保证 `/guide/<slug>/#<anchor>` 跳得中。
 *   2. 国名 → 码只做**全等**匹配，绝不子串：「刚果」和「刚果民主共和国」、
 *      「几内亚」和「赤道几内亚」子串匹配会互相吞。名字对不上就返回 null，让调用方报出来。
 *   3. 中文名先过 NFKC。语雀里有一批标题用的是康熙部首：`⿊⼭`（U+2FCA U+2F2D）
 *      看着就是「黑山」，字节完全不同，NFKC 之后才相等。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractHeadings } from '../lib/headings.mjs';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
export const readJson = (p) => JSON.parse(read(p));
export const exists = (p) => fs.existsSync(path.join(ROOT, p));

/** 生成物统一 2 空格缩进 + 尾换行：这些文件要靠 git diff 审阅（claims 尤其） */
export function writeJson(p, value, { pretty = true } = {}) {
  const full = path.join(ROOT, p);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(value, null, pretty ? 2 : 0) + (pretty ? '\n' : ''));
  return full;
}

export const nfkc = (s) => String(s).normalize('NFKC').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── 文本 ────────────────────────────────────────────────────────────────

/** 去掉 frontmatter，拿到渲染端看到的那份正文 */
export const docBody = (md) => md.replace(/^---\n[\s\S]*?\n---\n/, '');

/**
 * 正文 → 适合切句的纯文本。
 *
 * `keepBold` 默认留着 `**`：攻略里写特征值就靠加粗（「**木杆**」「**红白相间**」），
 * 受控取值词表就是从这些加粗短语里挖出来的，剥了就没了。
 *
 * `:::` 块整段丢掉——本库里它几乎全是版权声明和免责条款，一句特征都没有，
 * 留着只会让每个维度都多出一批「本文档禁止转载」式的候选句。
 */
export function stripMd(md, { keepBold = true } = {}) {
  const out = [];
  let inCode = false;
  let inFence = false;
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (/^```/.test(line)) { inCode = !inCode; continue; }
    if (/^:::/.test(line)) { inFence = !/^:::\s*$/.test(line); continue; }
    if (inCode || inFence) continue;
    if (!line) { out.push(''); continue; }
    if (/^([-*_])\s*(\1\s*){2,}$/.test(line)) continue; // 分割线
    if (/^\|?\s*:?-{2,}/.test(line)) continue; // 表格分隔行

    let text = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[>\s]+/, '')
      .replace(/^(?:[-+*]|\d+[.)])\s+/, '')
      .replace(/!\[(?:[^[\]]|\[[^\]]*\])*\]\([^)]*\)/g, '') // 图片整体丢弃
      .replace(/\[((?:[^[\]]|\[[^\]]*\])*)\]\([^)]*\)/g, '$1') // 链接只留文字
      .replace(/<\/?[A-Za-z][^>]*>/g, '') // <font>/<u>/<br>/<a name=…>
      .replace(/`/g, '');
    // 表格：单元格之间补个顿号，不然「木杆|水泥杆」会连成一个词
    if (/^\|/.test(text)) text = text.replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, '、');
    if (!keepBold) text = text.replace(/\*+/g, '');
    text = text.replace(/[ \t]+/g, ' ').trim();
    if (text) out.push(text);
  }
  return out.join('\n');
}

/**
 * 切句。中文标点为主，换行也算断句（语雀正文大量用换行代替句号）。
 * 短于 6 字的丢掉：那些是「如下：」「见图」这种，命中关键词也不能当证据句。
 */
export function sentences(text, { min = 6 } = {}) {
  return text
    .split(/[。！？；!?\n]+|(?<=[”」])\s*/)
    .map((s) => s.replace(/^[，、,\s]+|[，、,\s]+$/g, ''))
    .filter((s) => s.replace(/\*/g, '').length >= min);
}

/** 正文里的图片 URL，按出现顺序 */
export function imagesIn(md) {
  return [...md.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)/g)].map((m) => m[1]);
}

/** 加粗短语（受控取值的候选来源）。剥掉标点残渣，太长的是整句加粗不算取值。 */
export function boldPhrases(text, { max = 14 } = {}) {
  return [...text.matchAll(/\*\*([^*\n]{2,40})\*\*/g)]
    .map((m) => m[1].replace(/^[（(【\s]+|[）)】：:，。、\s]+$/g, '').trim())
    .filter((s) => s.length >= 2 && s.length <= max && !/^[\d.]+$/.test(s));
}

/**
 * 正文 → 分节。A 段（按国家分节的汇总文档）和 C 段（候选句要带出处锚点）都靠它。
 *
 * 锚点 id 不在这里算：调用 lib/headings.mjs 的 extractHeadings 拿到全篇 h1-h3 的 id
 * 序列，再按文档顺序一一对上。重名标题的 `-1` `-2` 后缀是全篇累计的，
 * 自己数一遍迟早数歪，跳不动的深链没人会发现。
 */
export function sectionsOf(md) {
  const body = docBody(md);
  const ids = extractHeadings(body).map((h) => h.id);
  const out = [];
  /** @type {{depth:number,text:string}[]} */
  const stack = [];
  let cur = { depth: 0, heading: '', id: '', path: [], lines: [] };
  let inCode = false;
  let n = 0;
  for (const line of body.split('\n')) {
    if (/^```/.test(line)) inCode = !inCode;
    const m = inCode ? null : /^(#{1,3})\s+(.+)/.exec(line);
    if (!m) { cur.lines.push(line); continue; }
    if (cur.lines.length || cur.heading) out.push(cur);
    const depth = m[1].length;
    const { text, id } = { text: nfkc(stripMd(m[2]).replace(/\*+/g, '')), id: ids[n++] ?? '' };
    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    stack.push({ depth, text });
    cur = { depth, heading: text, id, path: stack.map((s) => s.text), lines: [] };
  }
  out.push(cur);
  return out.map((s) => ({
    ...s,
    raw: s.lines.join('\n'),
    text: stripMd(s.lines.join('\n')),
    images: imagesIn(s.lines.join('\n')),
  }));
}

// ── 语料 ────────────────────────────────────────────────────────────────

/**
 * 国名别名。**每一条都对应一个实测认不出的标题**，不预防性堆表——
 * 表越大，「乌兹别克斯坦」被认成「巴基斯坦」这类事就越难查。
 * mine-sections 会把认不出的标题全打出来，缺哪条到时候再加。
 *
 * 前两组是写法差异，第三组是「行政上属于某国的岛」——街景车题问的是国家，
 * 复活节岛的车就是智利的车。
 */
const ALIAS = {
  中华人民共和国: 'CN',
  中国台湾: 'CN', // 跟 data/mapping.json 保持一致
  留尼旺: 'RE', // 语料写「旺」，mapping 写「汪」
  刚果共和国: 'CG', // 地图上写「刚果（布）」，括号里的字不一样

  菲侓宾: 'PH', // confused_2 的表头笔误（侓/律），整列国别就靠这一格

  阿留申群岛: 'US',
  查塔姆群岛: 'NZ',
  复活节岛: 'CL',
  马里亚纳群岛: 'MP',
  圣赫勒拿岛: 'SH',
  圣皮埃尔和密克隆群岛: 'PM',
  // 这三个认得出，但 Natural Earth 50m 里没有对应面要素、也没有攻略，
  // 于是过不了 CODES 那道关，会被 mine-sections 明着跳过并打出来。
  // 留在这里是为了「知道它是什么」和「地图上画不出来」分开记账。
  博奈尔: 'BQ',
  瓜德罗普: 'GP',
  马约特: 'YT',
};

/**
 * 标题 → 可能的国名，从最原样到最激进依次试。
 * `1.墨西哥` `•水箱…` `刚果共和国(布)` 都是语料里真有的写法。
 */
export function headingCandidates(heading) {
  const s = nfkc(heading);
  const bare = s.replace(/^[•·\s]+/, '').replace(/^\d+[.、)]\s*/, '').trim();
  return [...new Set([s, bare, bare.replace(/[（(][^）)]*[）)]/g, '').trim()])].filter(Boolean);
}

let cache = null;

/**
 * 读全部语料，建两张索引：
 *   docs        每篇 {slug,title,kind,code,group,md}
 *   isoOfName   中文名 → ISO2（mapping 正式名 129 + geojson 短名 237 + ALIAS）
 *
 * geojson 那 237 个短名是白送的：地图标注层本来就写着「印尼」「美国」这种短名，
 * 而 mapping 里是正式名「印度尼西亚」。两张表都进索引，汇总文档写哪种都认得。
 */
export function loadCorpus() {
  if (cache) return cache;
  const mapping = readJson('data/mapping.json');
  const manifest = readJson('data/manifest.json');

  const isoOfName = new Map();
  const put = (name, code, kind) => {
    const k = nfkc(name);
    if (!k) return;
    const hit = isoOfName.get(k);
    if (hit && hit.code !== code) return; // 撞名了就谁都不给，宁可 null
    isoOfName.set(k, { code, kind });
  };
  for (const [code, r] of Object.entries(mapping.countries || {})) put(r.name, code, 'country');
  for (const [code, r] of Object.entries(mapping.provinces || {})) put(r.name, code, 'province');
  for (const f of JSON.parse(read('public/geo/countries-labels.geojson')).features) {
    put(f.properties.nameZh, f.properties.iso2, 'country');
  }
  for (const f of JSON.parse(read('public/geo/china-labels.geojson')).features) {
    put(f.properties.name, String(f.properties.adcode), 'province');
  }
  for (const [name, code] of Object.entries(ALIAS)) put(name, code, 'country');
  // 省份还写「四川」不写「四川省」的多，两种都收
  for (const [k, v] of [...isoOfName]) {
    if (v.kind === 'province') put(k.replace(/(省|市|自治区|特别行政区|回族|维吾尔|壮族)/g, ''), v.code, 'province');
  }

  const regionOfSlug = new Map();
  for (const [kind, src] of [
    ['country', mapping.countries || {}],
    ['province', mapping.provinces || {}],
  ]) {
    for (const [code, r] of Object.entries(src)) {
      for (const slug of [r.primary, ...(r.extra || [])].filter(Boolean)) {
        regionOfSlug.set(slug, { kind, code, name: r.name });
      }
    }
  }
  const groupOfTopic = new Map((mapping.topics || []).map((t) => [t.slug, t.group]));

  const docs = [];
  for (const file of fs.readdirSync(path.join(ROOT, 'content/raw'))) {
    if (!file.endsWith('.md')) continue;
    const slug = file.replace(/\.md$/, '');
    const region = regionOfSlug.get(slug) ?? null;
    docs.push({
      slug,
      title: manifest[slug]?.title ?? slug,
      kind: region ? region.kind : 'topic',
      code: region ? region.code : null,
      name: region ? region.name : null,
      group: groupOfTopic.get(slug) ?? null,
      md: read(`content/raw/${file}`),
    });
  }
  docs.sort((a, b) => a.slug.localeCompare(b.slug));

  // 允许出现在 claims 里的码：地图上画得出来的 237 国 + 有攻略但没面要素的
  // 那 7 个（RE/GI/SJ/MQ/UM/CX/CC，搜索是它们唯一入口）+ 17 个省。
  // 不在这个集合里的地区，/meta 亮不了、地图上点不到，宁可不收。
  const codes = {
    countries: new Set([
      ...JSON.parse(read('public/geo/countries-labels.geojson')).features.map(
        (f) => f.properties.iso2,
      ),
      ...Object.keys(mapping.countries || {}),
    ]),
    provinces: new Set(Object.keys(mapping.provinces || {})),
  };

  cache = {
    mapping,
    docs,
    isoOfName,
    codes,
    hasCode: (c) => codes.countries.has(c) || codes.provinces.has(c),
    bySlug: (slug) => docs.find((d) => d.slug === slug) ?? null,
    /** 全等匹配，认不出返回 null——绝不子串猜 */
    resolve: (name) => isoOfName.get(nfkc(name)) ?? null,
    /** 标题版：把 `1.` `•` `(布)` 这些壳依次剥掉再试 */
    resolveHeading(heading) {
      for (const c of headingCandidates(heading)) {
        const hit = isoOfName.get(c);
        if (hit) return { ...hit, matched: c };
      }
      return null;
    },
    byKind: (k) => docs.filter((d) => d.kind === k),
  };
  return cache;
}

/**
 * 句子里提到的其他国家（B 段跨国参照要用）。
 * 长名优先排在前面：正则在同一起点上取更早的那支，
 * 「赤道几内亚」才不会被「几内亚」切一半。
 */
export function mentionMatcher(isoOfName) {
  const names = [...isoOfName.keys()].filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
  const re = new RegExp(names.map(escapeRe).join('|'), 'g');
  return (text) => {
    const out = new Map();
    for (const m of nfkc(text).matchAll(re)) {
      const hit = isoOfName.get(m[0]);
      if (hit) out.set(hit.code, { name: m[0], ...hit });
    }
    return [...out.values()];
  };
}

// ── 维度 ────────────────────────────────────────────────────────────────

/** dims.json 的一条 → 匹配器。`re:` 前缀按正则，其余按字面子串。 */
export function dimMatcher(dim) {
  const src = dim.kw.map((k) => (k.startsWith('re:') ? k.slice(3) : escapeRe(k))).join('|');
  const re = new RegExp(src, 'i');
  const all = new RegExp(src, 'gi');
  return {
    id: dim.id,
    test: (s) => re.test(s),
    hits: (s) => [...new Set([...s.matchAll(all)].map((m) => m[0]))],
  };
}

/** 整份维度表（含 families 中文名）。家族名也是数据，前端从产物里读 */
export const loadDimsFile = () => readJson('data/features/dims.json');
export const loadDims = () => loadDimsFile().dims;
