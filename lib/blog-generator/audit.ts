import matter from "gray-matter";
import { validate, type ExistingPost, type GeneratedArticle, type ValidateResult } from "./validate";
import { buildFactIndex, type FactIndex } from "./claims";
import { loadFacts, allowedSourceUrls } from "./facts";
import { allowedInternalPaths } from "./generate";
import { guides } from "../../data/guides";
import { blogCategories } from "../../data/blog-categories";

/**
 * 公開済みの記事を、自動生成記事と同じ品質ゲートにかける（API は呼ばない）。
 * npm run blog:audit（scripts/blog-audit.ts）と、Vercel Cron の自動投稿（app/api/cron/generate-post：保存の前に、
 * 新しい記事を含めた全記事を点検する。GitHub Actions 版の「公開前の点検（npm run blog:audit）」と同じ）の両方が使う。
 * 規則は validate.ts の1か所だけ（生成時の検査と点検の規則がずれると、合格した記事が点検で落ちて止まる）。
 */
export interface AuditPost extends ExistingPost {
  /** content/blog でのファイル名（<日付>-<slug>.md）。Vercel Blob の記事は、移したときの名前 */
  file: string;
  category: string;
  draft: boolean;
  article: GeneratedArticle;
  /** 内容を直した日（無ければ公開日） */
  updatedAt: string;
}

export function parseAuditPost(file: string, raw: string): AuditPost {
  const { data, content } = matter(raw);
  const slug = String(data.slug ?? file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, ""));
  const article: GeneratedArticle = {
    title: String(data.title ?? ""),
    description: String(data.description ?? ""),
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    faq: Array.isArray(data.faq) ? data.faq.map((f: { q: string; a: string }) => ({ q: String(f.q), a: String(f.a) })) : [],
    sources: Array.isArray(data.sources) ? data.sources.map((s: { name: string; url: string }) => ({ name: String(s.name), url: String(s.url) })) : [],
    body: content.trim(),
  };
  return { file, slug, title: article.title, intent: String(data.intent ?? ""), body: article.body, category: String(data.category ?? ""), draft: Boolean(data.draft), article, updatedAt: String(data.updatedAt ?? data.publishedAt ?? "") };
}

/** ファイル名の順に読む（情報の上乗せを「先に公開した記事」と比べるため） */
export function loadAuditPosts(files: { file: string; raw: string }[]): AuditPost[] {
  return [...files].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0)).map((f) => parseAuditPost(f.file, f.raw));
}

export interface AuditEnv {
  factIndex: FactIndex;
  sourceUrls: Set<string>;
  reservedIntents: string[];
}

export function auditEnv(facts = loadFacts()): AuditEnv {
  return { factIndex: buildFactIndex(facts), sourceUrls: allowedSourceUrls(facts), reservedIntents: guides.map((g) => g.intent) };
}

/** 1本を点検する。posts は点検する全記事（自分を含む） */
export function auditPost(p: AuditPost, posts: AuditPost[], env: AuditEnv): ValidateResult {
  const others = posts.filter((x) => x.slug !== p.slug);
  // 情報の上乗せは、この記事より先に公開した記事と比べる（ファイル名の日付順）
  const earlier = posts.filter((x) => x.file < p.file);
  const pillars = blogCategories.find((c) => c.slug === p.category)?.pillarLinks ?? [];
  return validate(p.article, {
    intent: p.intent,
    existing: others,
    reservedIntents: env.reservedIntents,
    allowedPaths: allowedInternalPaths(posts),
    allowedSourceUrls: env.sourceUrls,
    factIndex: env.factIndex,
    // 記事は、そのカテゴリの親ページ（固定ページ）のどれかへリンクしていること（生成時の検査と同じ規則）
    pillarLinks: pillars,
    audit: true,
    earlier,
  });
}

/** 全記事を点検して、問題のあった記事だけを返す（空なら合格） */
export function auditAll(posts: AuditPost[], env = auditEnv()): { slug: string; errors: string[] }[] {
  const failed: { slug: string; errors: string[] }[] = [];
  for (const p of posts) {
    const { errors } = auditPost(p, posts, env);
    if (errors.length > 0) failed.push({ slug: p.slug, errors });
  }
  return failed;
}
