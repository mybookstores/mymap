import type { Metadata } from 'next';
import Link from 'next/link';
import fs from 'node:fs';
import path from 'node:path';
import { absUrl } from '@/lib/site';
import Quiz, { type QuizDim } from '@/components/Quiz';
import { ArrowLeft } from '@/components/icons';

const DESC =
  '看图猜国家：题图全部来自《图寻文档》攻略里已标注国别的实拍照片，答完给出原文证据与出处。';

export const metadata: Metadata = {
  title: '看图猜国家',
  description: DESC,
  alternates: { canonical: absUrl('/quiz/') },
  openGraph: {
    type: 'website',
    url: absUrl('/quiz/'),
    title: '看图猜国家 · 图寻测绘台',
    description: DESC,
  },
};

interface QuizFile {
  counts: { questions: number; dims: number; regions: number };
  dims: QuizDim[];
}

export default function QuizPage() {
  // 题干与题量在构建期读进 HTML：不带 JS 也能看清「这套题库到底有多大」，
  // 而 245KB 的题目本体由客户端按需拉。文件由 prebuild 的 build-features.mjs 生成，
  // 读不到就该让构建失败——静态导出的页面不该带着空题库上线。
  const quiz: QuizFile = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'public/data/quiz.json'), 'utf8'),
  );

  return (
    <div className="relative min-h-dvh bg-space text-body">
      <div className="space-backdrop pointer-events-none fixed inset-0 z-0" />

      <header className="sticky top-0 z-40 border-b border-hairline bg-space/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-medium text-body transition-colors hover:text-accent"
          >
            <ArrowLeft size={16} />
            返回地图
          </Link>
          <p className="text-sm font-bold tracking-wide text-bright">图寻测绘台</p>
          <span className="text-xs tabular-nums text-muted">{quiz.counts.questions} 题</span>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-4xl font-bold tracking-tight text-bright">看图猜国家</h1>
        {/* 题库边界写在明面上，而且是从 quiz.json 里读的、不是写死的文案：眼下只有
            几个维度、100 多个国家。「全球街景识别训练」听起来更响，但含糊过去，
            玩家第五题就会发现，然后不信这个站了 */}
        <p className="mt-3 text-sm leading-relaxed text-muted">
          题图全部来自攻略原文里已标注国别的实拍照片，答完给证据句和出处。当前题库：
          {quiz.dims.map((d, i) => (
            <span key={d.id}>
              {i > 0 && '、'}
              <span className="text-body">{d.name}</span>
              <span className="tabular-nums"> {d.n} 题 / {d.regions} 个地区</span>
            </span>
          ))}
          。还不是全部 237 个国家和地区——其余维度的标注还在做。
        </p>

        <div className="mt-10">
          <Quiz dims={quiz.dims} />
        </div>

        <p className="mt-14 border-t border-hairline pt-5 text-xs leading-relaxed text-faint">
          图片版权属原作者，内容来自图寻社区《图寻文档》。答错的题会列出原文那一节的链接，
          点进去就是这张图在攻略里的上下文。
        </p>
      </main>
    </div>
  );
}
