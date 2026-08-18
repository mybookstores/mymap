import type { MetadataRoute } from 'next';
import { listDocSlugs, readDoc } from '@/lib/content';
import { absUrl } from '@/lib/site';

/**
 * 站点地图。266 篇攻略此前只能靠 /guides 页面的链接被爬到，且那些 <Link> 为了省
 * 手机流量关了预取（不影响抓取，但列表本身有 266 条、层级深），给爬虫一份明确清单
 * 更稳妥。lastModified 用语雀的文档更新时间，改过的篇目才会被重新抓。
 *
 * output:'export' 下这是构建期生成的静态文件，产物为 out/sitemap.xml。
 */
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const docs = listDocSlugs()
    .map((slug) => ({ slug, meta: readDoc(slug)?.meta }))
    .filter((d) => d.meta);

  return [
    { url: absUrl('/'), changeFrequency: 'weekly', priority: 1 },
    { url: absUrl('/guides/'), changeFrequency: 'weekly', priority: 0.8 },
    { url: absUrl('/quiz/'), changeFrequency: 'weekly', priority: 0.8 },
    { url: absUrl('/meta/'), changeFrequency: 'weekly', priority: 0.8 },
    ...docs.map(({ slug, meta }) => ({
      url: absUrl(`/guide/${slug}/`),
      lastModified: meta!.updatedAt ? new Date(meta!.updatedAt) : undefined,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
