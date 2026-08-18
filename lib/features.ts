import fs from 'node:fs';
import path from 'node:path';
import { relatedIndex, type RelatedRegion, type RelationSource } from './features-core';

/**
 * 文章页底部「相似与易混的地区」用的关系数据。
 *
 * 读的是 `public/data/features.json` 里的 `links`（构建产物，源头是
 * `data/features/auto/{sections,compare,mentions}/links.json` 与手写的
 * `data/features/links.json`）。三类关系合在一起：
 *   · same       「在意大利也有同样的护栏末端」
 *   · similar    「与俄罗斯类似，但…」
 *   · confusable 「用来区分老挝和泰国」
 *
 * 算法在 lib/features-core.ts 里，与 /meta 的客户端共用一份（那边 fetch 同一个
 * 文件）。这里只负责构建期读文件 + 缓存：静态导出后没有运行时开销（与
 * lib/regions.ts 同待遇）。
 */

export type { RelatedRegion };

let cache: { byCode: Map<string, RelatedRegion[]>; total: number } | null = null;

function build() {
  const file = path.join(process.cwd(), 'public/data/features.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as RelationSource;
  return { byCode: relatedIndex(data), total: data.links.length };
}

/**
 * 某个地区的相似/易混地区。`limit` 是给版面的上限——乌克兰这类被反复参照的
 * 国家能出十几个，一屏铺满了反而没人看。返回的 `more` 是被截掉的个数，
 * 页面要如实写出来，不能截了当没截过。
 */
export function relatedRegions(code: string, limit = 10): { list: RelatedRegion[]; more: number } {
  cache ??= build();
  const all = cache.byCode.get(code) ?? [];
  return { list: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}
