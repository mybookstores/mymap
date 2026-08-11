import type { Metadata } from 'next';
import './globals.css';
import { absUrl, SITE_NAME, SITE_URL } from '@/lib/site';
import { themeBootScript } from '@/lib/theme';
import ThemeProvider from '@/components/ThemeProvider';

const DESC =
  '点击地球上的任意国家或中国省份，查看该地区的街景识别技巧与图寻攻略。收录 266 篇，内容来自图寻社区《图寻文档》。';

export const metadata: Metadata = {
  // 有了它，各页 metadata 里的相对路径才能被 Next 补成绝对 URL；
  // canonical / og:url / og:image 都要求绝对地址
  metadataBase: new URL(SITE_URL),
  title: {
    default: '图寻测绘台 · 全球街景识别攻略地图',
    template: '%s · 图寻测绘台',
  },
  description: DESC,
  applicationName: SITE_NAME,
  alternates: { canonical: absUrl('/') },
  // 分享到微信/QQ/Discord/Twitter 时的卡片。之前什么都没有，链接发出去是光秃秃
  // 一条 URL；og:image 用地图首屏的截图（public/og.png，1200×630 是各家通吃的尺寸）
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'zh_CN',
    url: absUrl('/'),
    title: '图寻测绘台 · 全球街景识别攻略地图',
    description: DESC,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: '图寻测绘台 · 攻略地图' }],
  },
  twitter: { card: 'summary_large_image' },
  // 全站不发送 Referer：语雀图床（cdn.nlark.com）对空 Referer 放行，
  // 图片迁移到自有存储前的过渡方案，迁移后此设置依然无害。
  referrer: 'no-referrer',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // 首屏脚本会在 hydration 之前往 <html> 上写 data-theme 和一整排 --color-*
    // 内联变量，服务端渲染的 HTML 里没有这些——React 一比对就报 attribute 不匹配，
    // dev 下直接弹红屏。suppressHydrationWarning 只作用于这一个元素的属性比对，
    // 不影响子树；这也是 next-themes 一类库处理防闪脚本的标准做法。
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        {/* 必须在 body 之前同步执行：主题变量套晚了，暗↔明之间会闪一帧默认色。
            Next 会原样保留这段 inline script（无 src，不参与打包）。 */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
