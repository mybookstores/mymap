import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/**
 * 之前没有 robots.txt，爬虫每次都会先吃一个 404。
 * /pagefind/ 是搜索索引的分片（几百个 .pf_fragment 二进制文件），既不是给人看的
 * 页面也不该被收录，明确挡掉。
 */
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/pagefind/', '/_next/'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    // 不写 host：只有 Yandex 认这条指令，且它要的是裸域名而非 URL；
    // 站内每页都有 canonical，镜像归一交给它即可
  };
}
