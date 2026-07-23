#!/usr/bin/env node
/**
 * maplibre-gl v6 的 worker 地址来自 import.meta.url，被打包器处理后失效
 * （不以 http 开头则返回空 → worker 静默创建失败，地图样式永远加载不完）。
 * 解决：把 worker 及其依赖的 shared chunk 拷贝到 public/vendor/，
 * 前端用 setWorkerUrl('/vendor/maplibre-gl-worker.mjs') 显式指定。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// .pathname 不解码百分号转义，项目路径含空格/中文时会失败，须用 fileURLToPath
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = path.join(ROOT, 'node_modules/maplibre-gl/dist');
const DEST = path.join(ROOT, 'public/vendor');

await fs.mkdir(DEST, { recursive: true });
for (const f of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
  await fs.copyFile(path.join(SRC, f), path.join(DEST, f));
}
console.log('copied maplibre worker -> public/vendor/');
