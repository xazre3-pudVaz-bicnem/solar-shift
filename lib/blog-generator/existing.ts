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

/** content/blog の記事ファイル（ファイル名と中身） */
export function readPostFiles(dir = path.join(process.cwd(), "content", "blog")): { file: string; raw: string }[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((file) => ({ file, raw: fs.readFileSync(path.join(dir, file), "utf8") }));
}

/**
 * 既存記事の読み込み（generator 用の軽量版）。
 * lib/blog.ts と同じディレクトリ・同じ frontmatter を読むが、
 * draft も含めて「重複チェックの対象」にする。
 * Vercel Cron の自動投稿（2026-12-07 から）は、これに Vercel Blob の記事を足したもの（lib/blog-generator/store.ts の listExisting）を使う。
 */
export function readExistingPosts(dir = path.join(process.cwd(), "content", "blog")): ExistingWithMeta[] {
  return inFileOrder(readPostFiles(dir));
}
