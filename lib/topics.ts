import fs from 'node:fs';
import path from 'node:path';
import { listDocSlugs } from './content';

/**
 * 「专题」列表的数据源。`data/mapping.json` 的 topics[] 是唯一权威分类：
 * - 含 16 个原 group；本函数把它们归并为 6 个展示用「专题类」（与 guides 视觉对齐）。
 * - 与 listDocSlugs() 取交集，未落 raw/ 的不进。
 * - 排序：原 group 在 mapping.json 里大致按"重要性 + 时间"自然顺序；
 *   归并后的展示组也是按"入门→自然地理"递进。
 */

export interface TopicDoc {
  slug: string;
  title: string;
  group: string;
  /** 归并后的展示组，6 个值之一。 */
  bucket: string;
}

/** 16 → 6 归并映射。`null` 表示不进 /topics（站点元信息类）。 */
const BUCKET_MAP: Record<string, string | null> = {
  '入门': '入门与系列',
  'Plonk It': '入门与系列',
  'RMRG': '入门与系列',
  '社区汉化': '入门与系列',
  '综合技巧': '综合技巧',
  '专题': '综合技巧',
  '电线杆Meta': '电线杆 Meta',
  '易混国家': '易混国家',
  '植被植物': '自然地理',
  '气候气象': '自然地理',
  '生物群系': '自然地理',
  '语言文字': '语言文字',
  // 站点元信息类不进 /topics：保留在地图页 RegionSearch 的 topic 行里。
  '说明': null,
  '服务': null,
  '比赛': null,
  '更新日志': null,
};

/** 6 个展示组的稳定顺序。 */
const BUCKET_ORDER = [
  '入门与系列',
  '综合技巧',
  '电线杆 Meta',
  '易混国家',
  '自然地理',
  '语言文字',
];

export function listTopicDocs(): TopicDoc[] {
  const mappingPath = path.join(process.cwd(), 'data/mapping.json');
  const mapping = JSON.parse(fs.readFileSync(mappingPath, 'utf8')) as {
    topics: { slug: string; title: string; group: string }[];
  };
  const available = new Set(listDocSlugs());
  const out: TopicDoc[] = [];
  for (const t of mapping.topics ?? []) {
    const bucket = BUCKET_MAP[t.group];
    if (!bucket) continue;
    if (!available.has(t.slug)) continue;
    out.push({ slug: t.slug, title: t.title, group: t.group, bucket });
  }
  return out;
}

/** 6 组聚合结果，按 BUCKET_ORDER 顺序输出。 */
export function groupTopicDocs(): { bucket: string; docs: TopicDoc[] }[] {
  const all = listTopicDocs();
  const by = new Map<string, TopicDoc[]>();
  for (const d of all) {
    if (!by.has(d.bucket)) by.set(d.bucket, []);
    by.get(d.bucket)!.push(d);
  }
  return BUCKET_ORDER.filter((b) => by.has(b)).map((bucket) => ({
    bucket,
    docs: by.get(bucket)!,
  }));
}
