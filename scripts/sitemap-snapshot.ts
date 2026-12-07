#!/usr/bin/env tsx
/**
 * SEO の点検（seo:check・seo:audit）の前に、sitemap.xml の中身を .next/sitemap.generated.xml に書く（API は呼ばない）。
 *
 * 2026-12-07 から /sitemap.xml は要求のたびに作る（app/sitemap.ts の force-dynamic。Vercel が事前に描いた sitemap.xml を
 * 静的なファイルにしてしまい、Vercel Cron の自動投稿の記事が次のデプロイまで載らなかったため）。
 * そのためビルドの結果に sitemap.xml が無い。点検は、同じ中身（lib/sitemap.ts の buildSitemap を、Next.js と同じ書き方で XML にしたもの）を読む。
 * 本番 URL の決め方は next.config.ts と同じ（VERCEL_ENV=production のビルドと同じ URL になる）。
 * Vercel Blob の自動投稿は、BLOB_READ_WRITE_TOKEN があるときだけ入る（無ければ content/blog の記事だけ）。
 */
import fs from "node:fs";
import path from "node:path";
import { siteConfig } from "../lib/site";

async function main() {
  const url = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || (process.env.VERCEL_ENV === "production" ? siteConfig.productionUrl : "")).replace(/\/+$/, "");
  // lib/seo.ts は読み込んだときに NEXT_PUBLIC_SITE_URL を読む → 先に決めてから読み込む
  if (url) process.env.NEXT_PUBLIC_SITE_URL = url;
  const { buildSitemap } = await import("../lib/sitemap");
  const { resolveSitemap } = await import("next/dist/build/webpack/loaders/metadata/resolve-route-data");
  const xml = resolveSitemap(await buildSitemap());
  const out = path.join(process.cwd(), ".next", "sitemap.generated.xml");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, xml);
  console.log(`sitemap.xml の中身を書きました：${path.relative(process.cwd(), out)}（${(xml.match(/<loc>/g) ?? []).length} 件${url ? "" : "。本番 URL なし＝空"}）`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
