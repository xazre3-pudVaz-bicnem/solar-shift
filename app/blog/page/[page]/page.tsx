import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildMetadata } from "@/lib/seo";
import { getAllPosts, pageCount } from "@/lib/blog";
import { BlogIndex, BLOG_PATH, BLOG_TITLE, blogPagePath } from "@/components/blog/BlogIndex";

/**
 * ブログ一覧の2ページ目以降（1ページ目は /blog）。
 * 記事が12本以下の間はページが無いので、存在しないページ番号は 404 にする。
 */
// 2026-12-07 から、毎日の自動投稿は Vercel Blob に置く（ビルドの後に増える）。ビルドの後にできたページ番号も、そのときに描く（ISR）
export const dynamicParams = true;

export async function generateStaticParams() {
  const total = pageCount((await getAllPosts()).length);
  return Array.from({ length: Math.max(0, total - 1) }, (_, i) => ({ page: String(i + 2) }));
}

async function parsePage(value: string): Promise<number | null> {
  const n = Number(value);
  return Number.isInteger(n) && n >= 2 && n <= pageCount((await getAllPosts()).length) ? n : null;
}

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  const n = await parsePage(page);
  if (!n) return {};
  return buildMetadata({
    title: `ブログ（${n}ページ目）｜${BLOG_TITLE}`,
    description: `SOLAR SHIFT のブログ記事一覧（${n}ページ目）。葛飾区・東京都の補助金、太陽光発電・蓄電池・V2Hの選び方、停電・防災、FIT・売電の記事を新しい順に掲載しています。`,
    path: blogPagePath(n),
    ogFrom: BLOG_PATH,
    // 2ページ目以降は検索結果に出さない（noindex,follow。2026-12-14 の改善指示書 P2）。
    // sitemap にはもともと載せていない。記事は sitemap・カテゴリ・関連記事からたどれるので、ここを noindex にしても記事は見つかる
    noindex: true,
  });
}

export default async function BlogIndexPagedPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const n = await parsePage(page);
  if (!n) notFound();
  return <BlogIndex page={n} />;
}
