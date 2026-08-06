/**
 * 图片 URL 映射：语雀 CDN 原链 → 自建 R2 链接。
 *
 * 全站 2.5 万张图目前直链 cdn.nlark.com，靠 referrer:no-referrer 绕过防盗链，
 * 命门捏在第三方手里。迁移到 R2 的落地方式是「构建期查表替换」：
 * content/raw/*.md 保持与语雀同步的原样不动（下次 sync 不受影响），
 * 只在渲染时把 src 换掉。
 *
 * 表里只有确认上传成功的图，查不到就原样返回 → 部分迁移即可上线，
 * 迁移失败的图自动继续走语雀，data/image-map.json 缺失时全站行为与迁移前一致。
 *
 * 这个模块只在构建期（Server Component / node 脚本）跑，映射表不会进客户端包，
 * 所以 components/ArticleRenderer.tsx 必须保持 Server Component。
 *
 * 表有三代格式，都要认：
 *   v1  "原URL": "R2 URL"
 *   v2  "原URL": ["R2 URL", 宽, 高]
 *   v3  "原URL": ["R2 URL", 宽, 高, [小档宽度…]]
 * v2 的宽高是给 <img width height> 用的；v3 多出的数组是「已确认上传的小档」，
 * 用来拼 srcset。三代并存是迁移跑到一半也能构建的前提，也是极少数读不出宽高的图
 * （损坏/异格式）的落点——它们永远以 v1 形态留在表里。
 */
import fs from 'node:fs';
import path from 'node:path';

/** @type {Record<string, string | [string, number, number] | [string, number, number, number[]]> | null} */
let cache = null;

function load() {
  if (cache) return cache;
  try {
    // 用 cwd 而非 import.meta.url：本模块会被 Next 打进 server chunk，
    // 打包后 import.meta.url 指向 chunk 而非源码位置。npm script 与
    // next build 的 cwd 都是仓库根目录。
    const p = path.join(process.cwd(), 'data/image-map.json');
    cache = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    cache = {}; // 缺失/损坏：全站回退语雀原链
  }
  return cache;
}

/**
 * 规范化成映射表的 key。渲染侧与迁移脚本共用这一个函数，避免两处规则漂移
 * （漂移的后果是静默回退或 404，且极难发现）。
 *
 *  - 去掉 `#...`：语雀导出会在 URL 尾巴挂 `#averageHue=...` 这类编辑器元数据，
 *    对取图毫无影响
 *  - 保留 `?x-oss-process=...`：这段 query 决定了裁剪/缩放/水印，换成原图会让
 *    构图和尺寸都变样，所以按「处理后的那一张」入表和查表
 *
 * @param {string} src
 * @returns {string}
 */
export function imageKey(src) {
  const hash = src.indexOf('#');
  return hash === -1 ? src : src.slice(0, hash);
}

/**
 * 查表替换，只要 URL；未迁移/非语雀的图原样返回。
 * hero 图（scripts/build-index.mjs）走这条——guides-index.json 里只存一个字符串。
 * @param {string} src
 * @returns {string}
 */
export function resolveImage(src) {
  if (!src) return src;
  const v = load()[imageKey(src)];
  if (!v) return src;
  return Array.isArray(v) ? v[0] : v;
}

/**
 * 同一张图的另一个宽度档位的 URL。档位只体现在 key 前缀 `img/w<宽>/` 上，
 * 文件名（时间戳 + uuid[+query 哈希] + 扩展名）完全一致，所以是纯路径替换。
 *
 * 这是本文件里唯一一处「派生」而非「查表」的 URL——之所以可接受：派生的输入是
 * 表里已存的 R2 URL（不是脏兮兮的语雀原链），且只对表里明确记了「该档已上传」
 * 的宽度调用。迁移脚本用同一个函数拼上传 key，两边不可能漂移。
 *
 * 对完整 URL 和裸 key（`img/w1600/xxx.webp`）都成立——迁移脚本拼上传 key 就靠后者。
 *
 * @param {string} url  master 档的 R2 URL 或 R2 key
 * @param {number} width
 * @returns {string}
 */
export function tierUrl(url, width) {
  return url.replace(/(^|\/)img\/w\d+\//, `$1img/w${width}/`);
}

/**
 * 缩略图用：有小档就取最小的那一档。抽屉里的 hero 只有 h-32 的一条带子
 * （宽度就是抽屉卡片宽 ~360px、object-cover 裁切），给它一张 1600px 的
 * master 纯属浪费——那是抽屉打开后第一个要下的字节。
 * 没有小档（留原图 / 本来就小）就还是 master，行为与之前一致。
 *
 * @param {string} src
 * @returns {string}
 */
export function resolveImageThumb(src) {
  if (!src) return src;
  const v = load()[imageKey(src)];
  if (!v) return src;
  if (typeof v === 'string') return v;
  const tiers = v[3];
  return tiers?.length ? tierUrl(v[0], Math.min(...tiers)) : v[0];
}

/**
 * 正文图的 sizes。布局见 app/guide/[slug]/page.tsx：容器 max-w-5xl(1024) + px-5(40)，
 * lg(≥1024) 起右侧挂 w-56(224) 目录 + gap-10(40) → 正文栏 1024-40-224-40 = 720px；
 * 窄屏目录隐藏，正文栏就是 100vw-40。
 * 少数只有 0-1 个标题的文章不渲染目录、正文栏实为 984px，这里按 720 报偏小，
 * 后果只是 1x 屏上取到小一档、略软，不值得为此把宽度一路传进渲染组件。
 */
export const IMG_SIZES = '(min-width: 1024px) 720px, calc(100vw - 40px)';

/**
 * 查表替换 + 内在尺寸 + srcset。正文渲染（components/ArticleRenderer.tsx）走这条。
 *
 * 宽高不是锦上添花：没有它浏览器就不知道图的宽高比，懒加载的图一到位就把下方
 * 内容顶开——实测 /guide/japan/ CLS 0.19、/guide/hubei/ 0.10，大跳全部来自 IMG。
 * 配合 globals.css 里 `.article-body img { max-width:100%; height:auto }`，
 * 属性只提供比例、不锁死实际尺寸。
 *
 * srcset 的意义：正文栏只有 720 CSS px，而 master 是 1600px 档。1x 桌面和 2x 手机
 * 拿 800 档就够，实测 /guide/hubei/ 226 张图 27.6MB → 10.8MB。没有小档时不写
 * srcset，浏览器照常只用 src。
 *
 * 未迁移的图只返回原 src（React 会跳过 undefined 属性），行为与迁移前一致。
 *
 * @param {string} src
 * @returns {{ src: string, width?: number, height?: number, srcSet?: string }}
 */
export function resolveImageMeta(src) {
  if (!src) return { src };
  const v = load()[imageKey(src)];
  if (!v) return { src };
  if (typeof v === 'string') return { src: v };
  const [url, width, height, tiers] = v;
  if (!tiers?.length) return { src: url, width, height };
  // master 的宽度描述符用它真实的内在宽（未必是 1600——原图本来就小于 1600 的没缩放）
  const srcSet = [...tiers.map((t) => `${tierUrl(url, t)} ${t}w`), `${url} ${width}w`].join(', ');
  return { src: url, width, height, srcSet };
}
