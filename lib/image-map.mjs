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
 */
import fs from 'node:fs';
import path from 'node:path';

/** @type {Record<string, string> | null} */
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
 * 查表替换；未迁移/非语雀的图原样返回。
 * @param {string} src
 * @returns {string}
 */
export function resolveImage(src) {
  if (!src) return src;
  return load()[imageKey(src)] ?? src;
}
