import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildMetadata } from "@/lib/seo";
import { getPostsByCategory, categoriesWithPosts, isCategoryIndexable } from "@/lib/blog";
import { getCategory } from "@/data/blog-categories";
import { CategoryIndex, categoryPath } from "@/components/blog/CategoryIndex";

// 2026-12-07 から、毎日の自動投稿は Vercel Blob に置く（ビルドの後に増える）。ビルドの後に記事ができたカテゴリも、そのときに描く（ISR）
export const dynamicParams = true;

export async function generateStaticParams() {
  return (await categoriesWithPosts()).map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params;
  const c = getCategory(category);
  if (!c) return {};
  return buildMetadata({
    title: `${c.name}の記事一覧｜葛飾区の太陽光・蓄電池ブログ`,
    description: `${c.description}SOLAR SHIFT（株式会社サイプレス）のブログ「${c.name}」の記事一覧。一次情報を確認し、確認日と出典を明記しています。`,
    path: categoryPath(c.slug),
    // 記事が少ないうちは一覧として薄いので、検索結果には出さない（リンクはたどらせる）
    noindex: !(await isCategoryIndexable(c.slug)),
  });
}

export default async function CategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const c = getCategory(category);
  if (!c || (await getPostsByCategory(c.slug)).length === 0) notFound();
  return <CategoryIndex category={c} page={1} />;
}
