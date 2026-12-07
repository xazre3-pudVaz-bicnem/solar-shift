import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { BLOB_TAG } from "@/lib/blog-blob";
import { buildSitemap } from "@/lib/sitemap";

/**
 * sitemap.xml。中身は lib/sitemap.ts（検索結果に出すページだけ）。
 *
 * 2026-12-07 から：Vercel（Next.js 16 のビルド）は、事前に描いた /sitemap.xml をただの静的なファイルにする
 * （revalidate も revalidateTag・revalidatePath も効かず、次のデプロイまで変わらない。同じ日にほかのサイトで確かめた）。
 * Vercel Cron の自動投稿（Vercel Blob。デプロイを伴わない）が載るように、要求のたびに動かし（force-dynamic）、
 * 中身は Next.js のデータのキャッシュに持つ：タグ BLOB_TAG（公開した Cron が捨てる）・1時間。
 * 鍵にデプロイの ID を入れる（データのキャッシュはデプロイをまたいで残るので、新しいデプロイが古い中身を出さないように）。
 * ビルドの結果に sitemap.xml が無くなるので、SEO の点検（seo:check・seo:audit）は scripts/sitemap-snapshot.ts が書いた同じ中身を読む。
 */
export const dynamic = "force-dynamic";

const cachedSitemap = unstable_cache(buildSitemap, ["solar-shift-sitemap-v1", process.env.VERCEL_DEPLOYMENT_ID ?? "local"], { tags: [BLOB_TAG], revalidate: 3600 });

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return cachedSitemap();
}
