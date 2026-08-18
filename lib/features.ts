import fs from 'node:fs';
import path from 'node:path';
import {
  relatedIndex,
  sharedIndex,
  type RelatedRegion,
  type RelationSource,
  type SharedRegion,
  type SharedSource,
} from './features-core';

/**
 * 文章页底部两节「跟谁像」用的数据。两节是两回事，不能混着算：
 *   · relatedRegions 作者亲手写下的参照句（下面这段说的就是它）
 *   · sharedRegions  C 段手工标注的取值两两对上，算出来的共同点
 *
 * 「相似与易混」那节读的是 `public/data/features.json` 里的 `links`（构建产物，源头是
 * `data/features/auto/{sections,compare,mentions}/links.json` 与手写的
 * `data/features/links.json`）。三类关系合在一起：
 *   · same       「在意大利也有同样的护栏末端」
 *   · similar    「与俄罗斯类似，但…」
 *   · confusable 「用来区分老挝和泰国」
 *
 * 「共同点最多」那节读的是同一份文件里的 `dims[].claims[].v`（受控取值）。
 *
 * 两个算法都在 lib/features-core.ts 里，与 /meta 的客户端共用一份（那边 fetch 同一个
 * 文件）。这里只负责构建期读文件 + 缓存：静态导出后没有运行时开销（与
 * lib/regions.ts 同待遇）。
 */

export type { RelatedRegion, SharedRegion };

let cache: {
  byCode: Map<string, RelatedRegion[]>;
  shared: Map<string, SharedRegion[]>;
  total: number;
} | null = null;

function build() {
  const file = path.join(process.cwd(), 'public/data/features.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as RelationSource & SharedSource;
  return { byCode: relatedIndex(data), shared: sharedIndex(data), total: data.links.length };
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

/**
 * 标注取值上共同点最多的地区。与 relatedRegions 并排放在文章页底部，两件事：
 * 那边是作者写下的参照句，这边是按 C 段标注算出来的。
 *
 * `exclude` 传上面那份名单的地区码——同一个地区在两节里各出现一次是纯噪声，
 * 而这一节只有三个位置。`min` 卡两个取值起：只撞一个的话「共同点最多」这句话
 * 本身就不成立，宁可整节不出现（有些地区标注还很薄，那就是真的没得比）。
 */
export function sharedRegions(
  code: string,
  { limit = 3, exclude, min = 2 }: { limit?: number; exclude?: Iterable<string>; min?: number } = {},
): { list: SharedRegion[]; more: number } {
  cache ??= build();
  const skip = new Set(exclude ?? []);
  const all = (cache.shared.get(code) ?? []).filter((r) => r.n >= min && !skip.has(r.code));
  // 截掉几个要如实写出来，与 relatedRegions 同一条规矩
  return { list: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}
