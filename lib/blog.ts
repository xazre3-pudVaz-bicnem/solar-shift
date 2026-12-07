import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { blogCategories, getCategory } from "@/data/blog-categories";
import { BLOB_TAG, POSTS_PREFIX, isBlobConfigured, readBlobPostFiles, gitFileNameFor, vercelBlobOps, type BlobEntry } from "@/lib/blog-blob";

/**
 * ブログ記事は2か所にある（2026-12-07 から）。frontmatter の形式は lib/blog-generator/generate.ts の toMarkdown と共通。
 *   - content/blog/*.md … 手書きの記事と、2026-12-05 までの自動投稿（GitHub Actions が書いて push していた）
 *   - Vercel Blob の blog/posts/<日付>/<slug>.md … 2026-12-07 からの自動投稿（Vercel Cron が書く。lib/blog-blob.ts）
 * 一覧・記事・sitemap・RSS・llms.txt・固定ページの「関連する記事」は、すべて getAllPosts()（両方を合わせたもの）を使う。
 * 同じ slug・同じ検索意図の記事が両方にあれば、content/blog を優先する（Blob の記事を content/blog に移したときに二重にならないように）。
 *
 * ---
 * title: 記事タイトル
 * slug: url-slug
 * description: 120文字程度
 * category: katsushika-subsidy   # data/blog-categories.ts の slug
 * tags: [葛飾区, 補助金]
 * intent: 葛飾区 太陽光 補助金 いくら   # 狙う検索意図（重複防止の基準）
 * publishedAt: 2026-10-01
 * updatedAt: 2026-10-01
 * sources:
 *   - name: 出典名
 *     url: https://...
 * faq:
 *   - q: 質問
 *     a: 回答
 * draft: false
 * generated: false   # 自動生成記事なら true
 * ---
 */

export interface BlogSource {
  name: string;
  url: string;
}

export interface BlogFaq {
  q: string;
  a: string;
}

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  category: string;
  categoryName: string;
  tags: string[];
  intent: string;
  /** この記事の親になる固定ページ（frontmatter の pillar。無ければ、カテゴリの親ページの先頭） */
  pillar: string;
  publishedAt: string;
  updatedAt: string;
  sources: BlogSource[];
  faq: BlogFaq[];
  draft: boolean;
  generated: boolean;
  body: string;
  /** 本文の文字数（空白除く） */
  length: number;
  readingMinutes: number;
  /** どこにある記事か（git＝content/blog、blob＝Vercel Blob の自動投稿） */
  source: "git" | "blob";
}

const BLOG_DIR = path.join(process.cwd(), "content", "blog");

function toStr(v: unknown, fallback = ""): string {
  if (v === undefined || v === null) return fallback;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

function toStrArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)) : [];
}

/**
 * 前付けつきの Markdown 1本を記事の形にする（content/blog のファイルと Vercel Blob の記事で共通）。
 * file は content/blog でのファイル名（<日付>-<slug>.md）。前付けに slug が無いときだけ使う
 */
export function parsePostRaw(raw: string, file: string, source: BlogPost["source"]): BlogPost | null {
  const { data, content } = matter(raw);
  const slug = toStr(data.slug) || file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "");
  const category = toStr(data.category);
  const cat = getCategory(category);
  if (!slug || !data.title || !cat) return null;

  const body = content.trim();
  const length = body.replace(/\s/g, "").length;
  const sources = Array.isArray(data.sources)
    ? data.sources
        .filter((s: unknown) => s && typeof s === "object" && "name" in s && "url" in s)
        .map((s: { name: string; url: string }) => ({ name: String(s.name), url: String(s.url) }))
    : [];
  const faq = Array.isArray(data.faq)
    ? data.faq
        .filter((f: unknown) => f && typeof f === "object" && "q" in f && "a" in f)
        .map((f: { q: string; a: string }) => ({ q: String(f.q), a: String(f.a) }))
    : [];

  const publishedAt = toStr(data.publishedAt);
  return {
    slug,
    title: toStr(data.title),
    description: toStr(data.description),
    category,
    categoryName: cat.name,
    tags: toStrArray(data.tags),
    intent: toStr(data.intent),
    pillar: toStr(data.pillar) || cat.pillarLinks[0] || "",
    publishedAt,
    updatedAt: toStr(data.updatedAt, publishedAt),
    sources,
    faq,
    draft: Boolean(data.draft),
    generated: Boolean(data.generated),
    body,
    length,
    readingMinutes: Math.max(1, Math.round(length / 500)),
    source,
  };
}

function parsePost(file: string): BlogPost | null {
  return parsePostRaw(fs.readFileSync(path.join(BLOG_DIR, file), "utf8"), file, "git");
}

/** 新しい順（同じ日は slug の順）。slug の重複は先勝ち。draft は除く */
function publishedInOrder(posts: (BlogPost | null)[]): BlogPost[] {
  const sorted = posts
    .filter((p): p is BlogPost => Boolean(p) && !p!.draft)
    .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : a.slug.localeCompare(b.slug)));
  const seen = new Set<string>();
  return sorted.filter((p) => (seen.has(p.slug) ? false : (seen.add(p.slug), true)));
}

let gitCache: BlogPost[] | null = null;

/**
 * content/blog の公開記事だけ（同期）。ビルドの時に決まるもの（SNS 共有用の画像の一覧 lib/og-pages.ts）だけが使う。
 * 画面・sitemap・RSS などは getAllPosts()（Vercel Blob の自動投稿も合わせたもの）を使う
 */
export function getGitPosts(): BlogPost[] {
  if (gitCache) return gitCache;
  const files = fs.existsSync(BLOG_DIR) ? fs.readdirSync(BLOG_DIR).filter((f) => f.endsWith(".md")) : [];
  // Vercel の関数に content/blog が同梱されていない（next.config.ts の outputFileTracingIncludes の漏れ）と 0 本に見える。
  // そのまま描くと「記事が消えた一覧」を配るので、投げる（ISR は前のページを出しつづける）
  if (files.length === 0 && process.env.VERCEL) throw new Error(`[blog] content/blog の記事が見つかりません（${BLOG_DIR}）。next.config.ts の outputFileTracingIncludes を確かめてください`);
  gitCache = publishedInOrder(files.map(parsePost));
  return gitCache;
}

/**
 * Vercel Blob の自動投稿。Next.js のキャッシュで包む：
 * - 一覧（list）はタグ BLOB_TAG・1時間。Cron が公開したら revalidateTag(BLOB_TAG) ですぐ捨てる（app/api/cron/generate-post）
 * - 本文は pathname と ETag を鍵に持ちつづける（記事は上書きしない。変われば ETag が変わる＝別の鍵）
 */
const cachedBlobList = unstable_cache(async (): Promise<BlobEntry[]> => vercelBlobOps().list(POSTS_PREFIX), ["solar-shift-blob-list-v1"], { tags: [BLOB_TAG], revalidate: 3600 });
const cachedBlobText = unstable_cache(
  async (pathname: string, etag: string): Promise<string | null> => {
    void etag; // 鍵にだけ使う
    return vercelBlobOps().read(pathname);
  },
  ["solar-shift-blob-text-v1"],
);

function parseBlobFiles(files: { entry: BlobEntry; raw: string }[]): BlogPost[] {
  const posts: BlogPost[] = [];
  for (const { entry, raw } of files) {
    try {
      const post = parsePostRaw(raw, gitFileNameFor(entry.pathname), "blob");
      if (post) posts.push(post);
      else console.error(`[blog] Blob の記事の前付けが足りません（${entry.pathname}）`);
    } catch (e) {
      // 読めない記事は、その1本だけ外して記録に残す（一覧全体は止めない）
      console.error(`[blog] Blob の記事を読めませんでした（${entry.pathname}）`, e);
    }
  }
  return posts;
}

async function blobPosts(): Promise<BlogPost[]> {
  if (!isBlobConfigured()) return [];
  try {
    return parseBlobFiles(await readBlobPostFiles(await cachedBlobList(), (e) => cachedBlobText(e.pathname, e.etag)));
  } catch (e) {
    // Next.js の外（tsx の試験・スクリプト）では unstable_cache が使えない → そのまま読む
    if (String(e).includes("incrementalCache missing")) {
      const ops = vercelBlobOps();
      return parseBlobFiles(await readBlobPostFiles(await ops.list(POSTS_PREFIX), (x) => ops.read(x.pathname)));
    }
    // 読めないときは投げる：実行時は ISR が前のページを出しつづけ、ビルド時は公開が止まる（前の本番がそのまま）。
    // 「記事が消えた一覧」を作って配らないため
    console.error("[blog] Vercel Blob の記事を読めませんでした", e);
    throw e;
  }
}

/** content/blog と Blob の記事を合わせる。同じ slug・同じ検索意図は content/blog を優先 */
export function mergePosts(git: BlogPost[], blob: BlogPost[]): BlogPost[] {
  const slugs = new Set(git.map((p) => p.slug));
  const intents = new Set(git.map((p) => p.intent).filter(Boolean));
  return publishedInOrder([...git, ...blob.filter((p) => !slugs.has(p.slug) && !(p.intent && intents.has(p.intent)))]);
}

/** 公開記事を新しい順で返す（draft は除外）。content/blog ＋ Vercel Blob。1回の描画の中では1回だけ読む */
export const getAllPosts = cache(async (): Promise<BlogPost[]> => mergePosts(getGitPosts(), await blobPosts()));

export async function getPost(slug: string): Promise<BlogPost | undefined> {
  return (await getAllPosts()).find((p) => p.slug === slug);
}

export async function getPostsByCategory(category: string): Promise<BlogPost[]> {
  return (await getAllPosts()).filter((p) => p.category === category);
}

export async function getLatestPosts(n = 3): Promise<BlogPost[]> {
  return (await getAllPosts()).slice(0, n);
}

/** 記事が1本以上あるカテゴリだけ（posts の中で数える） */
export function categoriesIn(posts: BlogPost[]) {
  return blogCategories.map((c) => ({ ...c, count: posts.filter((p) => p.category === c.slug).length })).filter((c) => c.count > 0);
}

/** 記事が1本以上あるカテゴリだけ */
export async function categoriesWithPosts() {
  return categoriesIn(await getAllPosts());
}

/** どの記事にも出てくる語（これだけが一致しても「近い記事」とは言えないので、点を小さくする） */
const COMMON_TERMS = new Set(["葛飾区", "東京都", "太陽光", "太陽光発電", "蓄電池", "補助金", "助成", "助成金", "かつしかエコ助成金", "2026"]);

/**
 * 2つの記事の近さ（関連記事を選ぶための点数）。
 *   同じ親ページ（pillar）            +3
 *   検索意図（intent）の語の一致      +2/語（どの記事にも出る語は +0.5）
 *   同じカテゴリ                      +2
 *   タグ（制度名・機器名などの固有の語）の一致  +1/個（3個まで）
 *   タイトルのバイグラム類似          +0〜2
 * タグだけが同じ記事ではなく、同じ柱のページの下で、近い疑問に答えている記事が上に来る。
 */
export function relatedScore(a: BlogPost, b: BlogPost): number {
  const grams = (s: string) => {
    const t = s.replace(/[\s　「」『』（）()・、。！？!?｜|]/g, "");
    const out = new Set<string>();
    for (let i = 0; i < t.length - 1; i += 1) out.add(t.slice(i, i + 2));
    return out;
  };
  const terms = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
  let score = 0;
  if (a.pillar && a.pillar === b.pillar) score += 3;
  const ta = terms(a.intent);
  for (const t of terms(b.intent)) if (ta.has(t)) score += COMMON_TERMS.has(t) ? 0.5 : 2;
  if (a.category === b.category) score += 2;
  score += Math.min(3, b.tags.filter((t) => a.tags.includes(t) && !COMMON_TERMS.has(t)).length);
  const ga = grams(a.title);
  const gb = grams(b.title);
  let hit = 0;
  for (const x of gb) if (ga.has(x)) hit += 1;
  score += (hit / Math.max(1, Math.min(ga.size, gb.size))) * 2;
  return score;
}

/** 関連記事として出す最低の点数（これより遠い記事は、枠が余っていても出さない） */
const RELATED_MIN_SCORE = 3;

/**
 * 関連記事の自動抽出。relatedScore の高い順に n 本。
 * 同じ点なら、新しい記事を先にする。
 */
export async function getRelatedPosts(post: BlogPost, n = 3): Promise<BlogPost[]> {
  return (await getAllPosts())
    .filter((p) => p.slug !== post.slug)
    .map((p) => ({ p, score: relatedScore(post, p) }))
    .filter((x) => x.score >= RELATED_MIN_SCORE)
    .sort((a, b) => b.score - a.score || (a.p.publishedAt < b.p.publishedAt ? 1 : -1))
    .slice(0, n)
    .map((x) => x.p);
}

/**
 * 固定ページから「このテーマの記事」を出すとき用。
 *
 * 以前は、指定したカテゴリを混ぜて新しい順に n 本取っていた。そのため、記事の多いカテゴリ（葛飾区の補助金）で
 * 枠が埋まり、/v2h に V2H の記事が出ない、/guide/blackout に水害の記事が出ない、ということが起きていた。
 * どの固定ページからもリンクされない記事ができ、検索エンジンにも読者にも見つけにくくなる。
 *
 * 選ぶ順番
 *   1. prefer … ページ側が名指しした記事（slug）
 *   2. そのページを「親」にしているカテゴリ（data/blog-categories.ts の pillarLinks に path がある）
 *   3. 指定したカテゴリ（書いた順）
 * 2 と 3 は、カテゴリごとに新しい順で1本ずつ回して取る（1つのカテゴリで枠を埋めない）。
 */
export async function getPostsForPillar(categories: string[], n = 3, opts: { path?: string; prefer?: string[] } = {}): Promise<BlogPost[]> {
  const all = await getAllPosts();
  const out: BlogPost[] = [];
  const push = (p?: BlogPost) => {
    if (p && out.length < n && !out.some((x) => x.slug === p.slug)) out.push(p);
  };
  for (const slug of opts.prefer ?? []) push(all.find((p) => p.slug === slug));
  const own = opts.path ? blogCategories.filter((c) => c.pillarLinks.includes(opts.path as string)).map((c) => c.slug) : [];
  const order = [...new Set([...own, ...categories])];
  const buckets = order.map((c) => all.filter((p) => p.category === c));
  for (let round = 0; out.length < n && buckets.some((b) => b.length > round); round += 1) {
    for (const b of buckets) push(b[round]);
  }
  return out;
}

/** 一覧1ページあたりの記事数（毎日1本増えるので、一覧は必ずページを分ける） */
export const POSTS_PER_PAGE = 12;

/**
 * カテゴリページを検索結果に出す最小の記事数。
 * 記事が1〜2本しかないカテゴリページは内容が薄いので、3本たまるまで noindex・sitemap 対象外にする。
 */
export const MIN_POSTS_TO_INDEX_CATEGORY = 3;

export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / POSTS_PER_PAGE));
}

/** page は 1 始まり */
export function pageSlice<T>(items: T[], page: number): T[] {
  return items.slice((page - 1) * POSTS_PER_PAGE, page * POSTS_PER_PAGE);
}

export async function isCategoryIndexable(slug: string): Promise<boolean> {
  return (await getPostsByCategory(slug)).length >= MIN_POSTS_TO_INDEX_CATEGORY;
}

/** 一覧での前後の記事（newer = 1つ新しい記事、older = 1つ古い記事） */
export async function getAdjacentPosts(slug: string): Promise<{ newer?: BlogPost; older?: BlogPost }> {
  const posts = await getAllPosts();
  const i = posts.findIndex((p) => p.slug === slug);
  if (i === -1) return {};
  return { newer: posts[i - 1], older: posts[i + 1] };
}

/** その一覧でいちばん新しい更新日（sitemap の lastModified 用） */
export function latestUpdate(posts: BlogPost[]): string | undefined {
  return posts.reduce<string | undefined>((max, p) => (!max || p.updatedAt > max ? p.updatedAt : max), undefined);
}
