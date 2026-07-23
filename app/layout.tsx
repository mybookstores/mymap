import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: '图寻测绘台 · 全球街景识别攻略地图',
    template: '%s · 图寻测绘台',
  },
  description:
    '点击地球上的任意国家或中国省份，查看该地区的街景识别技巧与图寻攻略。内容来自图寻社区《图寻文档》。',
  // 全站不发送 Referer：语雀图床（cdn.nlark.com）对空 Referer 放行，
  // 图片迁移到自有存储前的过渡方案，迁移后此设置依然无害。
  referrer: 'no-referrer',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
