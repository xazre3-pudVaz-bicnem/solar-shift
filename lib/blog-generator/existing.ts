import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { ExistingPost } from "./validate";

export type ExistingWithMeta = ExistingPost & { category: string; publishedAt: string };

/** 記事1本（前付けつきの Markdown）を、重複チェック用の形にする。file は content/blog でのファイル名（<日付>-<slug>.md） */
export function existingFromRaw(raw: string, file: string): ExistingWithMeta {
  const { data, content } = matter(raw);
  return {
    slug: String(data.slug ?? file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "")),
    title: String(data.title ?? ""),
    intent: String(data.intent ?? ""),
    category: String(data.category ?? ""),
    publishedAt: String(data.publishedAt ?? ""),
    body: content,
  };
}

/**
 * 記事の一覧を、ファイル名（<日付>-<slug>.md）の新しい順に並べる。
 * content/blog だけのときの並び（readExistingPosts）と同じ。Vercel Blob の記事（2026-12-07 から）も、
 * content/blog に移したときのファイル名で同じ列に入れる（題材の選び方が「直近の2本のカテゴリ」を見るため）
 */
export function inFileOrder(files: { file: string; raw: string }[]): ExistingWithMeta[] {
  return [...files]
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .reverse()
    .map((f) => existingFromRaw(f.raw, f.file));
}

/** content/blog（Vercel の関数には next.config.ts の outputFileTracingIncludes で同梱する） */
const BLOG_DIR = path.join(process.cwd(), "content", "blog");

/**
 * content/blog の記事ファイル（ファイル名と中身）。
 * 本番の道のり（BLOG_DIR）は決まった道のりで読む。引数の道のりのまま fs を呼ぶと、Next.js 16.4 の Turbopack が
 * 「プロジェクト全体を関数に同梱する」と警告する（Cron の関数に public/ まで入る）。試験の別のフォルダーは同梱しない
 */
export function readPostFiles(dir = BLOG_DIR): { file: string; raw: string }[] {
  if (dir === BLOG_DIR) {
    if (!fs.existsSync(BLOG_DIR)) return [];
    return fs
      .readdirSync(BLOG_DIR)
      .filter((f) => f.endsWith(".md"))
      .map((file) => ({ file, raw: fs.readFileSync(path.join(BLOG_DIR, file), "utf8") }));
  }
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return [];
  return fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => f.endsWith(".md"))
    .map((file) => ({ file, raw: fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, file), "utf8") }));
}

/**
 * 既存記事の読み込み（generator 用の軽量版）。
 * lib/blog.ts と同じディレクトリ・同じ frontmatter を読むが、
 * draft も含めて「重複チェックの対象」にする。
 * Vercel Cron の自動投稿（2026-12-07 から）は、これに Vercel Blob の記事を足したもの（lib/blog-generator/store.ts の listExisting）を使う。
 */
export function readExistingPosts(dir = BLOG_DIR): ExistingWithMeta[] {
  return inFileOrder(readPostFiles(dir));
}
