/**
 * 站点的绝对地址。canonical、sitemap、og:url 都要绝对 URL，静态导出又没有运行期
 * 请求头可问，只能在构建期定死。
 *
 * 取值优先级：
 *   1. NEXT_PUBLIC_SITE_URL —— 手动指定，本地预览或换域名过渡期用
 *   2. VERCEL_PROJECT_PRODUCTION_URL —— Vercel 注入的生产域名（不含协议）。
 *      用它而不是 VERCEL_URL：后者在 preview 构建里是那次部署的临时域名，
 *      写进 canonical 会让搜索引擎把预览站当正主。绑了自定义域后它自动跟着变，
 *      到时候这里一行都不用改。
 *   3. 兜底写死当前生产域名，保证本地 `npm run build` 出来的产物也是自洽的
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'https://mymap-sigma.vercel.app')
).replace(/\/+$/, '');

export const SITE_NAME = '图寻测绘台';

/** 站内路径 → 绝对 URL。next.config 开了 trailingSlash，这里统一补上尾斜杠对齐。 */
export const absUrl = (p: string) =>
  SITE_URL + (p.startsWith('/') ? p : `/${p}`).replace(/\/*$/, '/');
