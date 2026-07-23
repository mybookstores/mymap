import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'export',
  // 站内链接统一为带尾斜杠形式，导出为 guide/<slug>/index.html，
  // 纯静态托管（GitHub Pages / nginx / S3）可直接按目录命中，否则会 404
  trailingSlash: true,
  // build 与 dev 分目录，避免 dev 运行期间跑 build 摧毁 dev 的增量缓存（曾导致全站 500）。
  // 注意 output:'export' 下 distDir 即最终导出目录，postbuild 会把它挪回约定的 out/
  distDir: process.env.NODE_ENV === 'production' ? '.next-build' : '.next',
  images: { unoptimized: true },
};

export default nextConfig;
