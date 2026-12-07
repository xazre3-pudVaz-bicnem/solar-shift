import { timingSafeEqual } from "node:crypto";
import matter from "gray-matter";
import { revalidatePath, revalidateTag } from "next/cache";
import { generateArticle, todayJst, unusedTopics, DEFAULT_MODEL, DEFAULT_REVIEW_MODEL, type GenerateResult } from "@/lib/blog-generator/generate";
import { auditAll, loadAuditPosts } from "@/lib/blog-generator/audit";
import { BlobStore } from "@/lib/blog-generator/store";
import { verifyPublishedPage, type PageCheck } from "@/lib/blog-generator/verify";
import { pingIndexNow } from "@/lib/blog-generator/indexnow";
import { BLOB_TAG, isBlobConfigured, runPath, vercelBlobOps, type RunStatus } from "@/lib/blog-blob";
import { MIN_POSTS_TO_INDEX_CATEGORY } from "@/lib/blog";
import { SITE_URL, IS_PUBLIC } from "@/lib/seo";

/**
 * 毎日のブログの自動投稿（Vercel Cron：vercel.json の crons）。**2026-12-07 から本番**
 * （GitHub のアカウントの制限で Actions と Vercel への push の通知が止まったため、Vercel の中で完結させる。依頼者の方針）。
 *
 *   毎朝 10:20（日本時間）GET /api/cron/generate-post              … 書く → 機械の検査・読み直し → 全記事の点検 → 通れば Vercel Blob に保存 → サイトを描き直す（ISR）
 *   予備 15:20            GET /api/cron/generate-post?slot=backup  … その日の記事が無ければ書く（朝に落ちた題材は後に回す）。
 *                                                                    あれば本番のページで公開を確かめる（出ていなければ、描き直しをもう一度指示する）
 *   ?dry=1 … 書いて検査するだけ（保存しない。記録も残さない。原稿を応答で返す）
 *
 * 中身は GitHub Actions 版（.github/workflows/daily-blog.yml → scripts/generate-blog-post.ts → npm run blog:audit）と同じ：
 *   題材の選び方・書くモデル（既定 claude-sonnet-5-5）・読み直すモデル（既定 claude-opus-5-5）・品質ゲート（lib/blog-generator）・
 *   保存前の全記事の点検（lib/blog-generator/audit.ts）。毎日1本を必ず出す仕組みではない（基準を満たした日だけ公開）。
 * 認証：Authorization: Bearer CRON_SECRET（Vercel Cron が自動で付ける）。手で動かすとき：`vercel crons run /api/cron/generate-post`
 * Cron は転送を追わない・失敗しても再試行しない → 予備の回。
 * 関数の上限：チームは Pro（Fluid compute）＝ 800 秒。書く・読み直すのは 540 秒で切り上げる（generateArticle の deadlineAt）。
 * 毎回の結果は Vercel Blob の blog/runs/<日付>/<時刻>-<回>-<結果>[-<題材>].json に残す（公開しなかった日は原稿と理由も）。
 * ログは Vercel の Logs で "blog.daily" を検索。
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 800;

/** 書く・読み直すのに使ってよい時間（この先は新しく書かない・読み直さない） */
const GENERATE_BUDGET_MS = 540_000;
/** これを過ぎたら、終わっていなくても記録を残して返す（関数の上限 800 秒より前に、鍵を消して記録を残すため） */
const HARD_STOP_MS = 740_000;
/** 書ける題材の残りがこの本数以下になったら、警告を残す（GitHub Actions 版の LOW_TOPICS と同じ。尽きる前に、足すか止めるかを決められるように） */
const LOW_TOPICS = 3;

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * 公開のサイトの URL（公開の確認・IndexNow に使う）。Vercel Cron はデプロイの URL（xxx-….vercel.app）を呼ぶ。
 * そこはチームの保護でログインの画面に転送されるので、本番のドメインへ行く
 */
function publicOrigin(url: URL): string {
  if (SITE_URL) return SITE_URL;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return prod ? `https://${prod}` : url.origin;
}

/**
 * サイトを描き直す（応答を返したあとに効く）。Blob の記事の一覧のキャッシュ（BLOB_TAG）と、全ページ。
 * 「/」の layout は全ページに付くので、トップ・一覧・記事・カテゴリ・固定ページの「関連する記事」・sitemap.xml・RSS・llms.txt がまとめて描き直される
 */
function refreshSite() {
  revalidateTag(BLOB_TAG, { expire: 0 });
  revalidatePath("/", "layout");
  // sitemap.xml（app/sitemap.ts）は、上の2つでは描き直されなかった（2026-12-07 にほかのサイトで確かめた）。
  // 記事を並べるファイルの経路は、名指しでも描き直す（RSS・llms.txt も同じ扱いにする）
  for (const p of ["/sitemap.xml", "/feed.xml", "/llms.txt"]) {
    revalidatePath(p, "layout");
    revalidatePath(p);
  }
}

type RunResult = {
  status: RunStatus | "dry-run";
  reason: string;
  code?: string;
  topic?: { slug: string; title: string };
  slug?: string;
  title?: string;
  pathname?: string;
  attempts?: number;
  errors?: string[];
  /** 公開しなかった日の原稿（記録にだけ残す） */
  draft?: string;
  markdown?: string;
  indexNow?: string;
  /** 書ける題材の残り（この回のあと） */
  topicsLeft?: number;
};

/** 実行の記録を Blob に残す（失敗しても本体は止めない） */
async function recordRun(slot: string, startedAt: number, result: RunResult, logs: string[], check?: PageCheck) {
  if (!isBlobConfigured() || result.status === "dry-run") return;
  const now = new Date();
  const time = new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(11, 19).replaceAll(":", "");
  const { markdown, ...rest } = result;
  void markdown;
  const body = {
    at: now.toISOString(),
    slot,
    seconds: Math.round((Date.now() - startedAt) / 1000),
    model: (process.env.ANTHROPIC_MODEL ?? "").trim() || DEFAULT_MODEL,
    reviewModel: (process.env.ANTHROPIC_REVIEW_MODEL ?? "").trim() || DEFAULT_REVIEW_MODEL,
    ...rest,
    check,
    logs,
  };
  await vercelBlobOps()
    .create(runPath(todayJst(), time, slot, result.status, result.topic?.slug), JSON.stringify(body, null, 2), "application/json")
    .catch((e) => console.warn("[blog] 実行の記録を残せませんでした", e));
}

/** 公開しなかった理由の種類 → 記録の結果。題材切れは人が手を入れるまで続くので failed（GitHub Actions 版も失敗にしていた） */
function statusOf(code: GenerateResult["code"]): RunStatus {
  return code === "no-topic" ? "failed" : "draft";
}

async function run(url: URL, slot: string, startedAt: number, logs: string[]): Promise<{ result: RunResult; check?: PageCheck }> {
  const log = (m: string) => {
    logs.push(m);
    console.log(JSON.stringify({ evt: "blog.daily", slot, msg: m }));
  };
  const dryRun = url.searchParams.get("dry") === "1";
  if (!process.env.ANTHROPIC_API_KEY) return { result: { status: "failed", reason: "ANTHROPIC_API_KEY が未設定です（Vercel の環境変数）" } };
  if (!isBlobConfigured()) return { result: { status: "failed", reason: "BLOB_READ_WRITE_TOKEN が未設定です（Vercel Blob のストアをプロジェクトにつなぐ）" } };

  const store = new BlobStore();
  const today = todayJst();

  // その日の記事がすでにある回（予備の回・手で動かしたとき）：本番のページで公開を確かめる
  if (!dryRun) {
    const done = await store.todaysPost(today);
    if (done) {
      let check: PageCheck | undefined;
      if (done.title) {
        check = await verifyPublishedPage(publicOrigin(url), done.slug, done.title);
        if (!check.ok) {
          refreshSite();
          console.error(JSON.stringify({ evt: "blog.verify", ...check }));
        }
      }
      return { result: { status: "skipped", reason: `今日の自動投稿は公開済みです（${done.slug}）`, slug: done.slug, title: done.title }, check };
    }
  }

  const lock = dryRun ? ({ ok: true, ref: "", reused: false } as const) : await store.acquireLock(today);
  if (!lock.ok) return { result: { status: "skipped", reason: lock.reason } };
  if (lock.reused) log("15分より古い鍵（止まった実行の残り）を引き継ぎました");

  let saved = false;
  try {
    const existing = await store.listExisting();
    const left = unusedTopics(existing).length;
    log(`既存記事: ${existing.length}本／書ける題材の残り: ${left}本`);
    const warnIfFewTopics = (n: number) => {
      if (n > LOW_TOPICS) return;
      const msg = `ブログの題材が残り少なくなりました（残り ${n} 本）。尽きると、自動投稿は失敗（failed）になります。lib/blog-generator/topics.ts に題材を足す（先に docs/VERIFIED_FACTS.md へ出典つきの根拠を足す）か、自動投稿を止めるかを決めてください`;
      log(`[警告] ${msg}`);
      console.warn(JSON.stringify({ evt: "blog.topics.low", left: n }));
    };
    const avoidTopics = await store.draftTopicsToday(today);
    if (avoidTopics.length > 0) log(`今日すでに検査・読み直しで落ちた題材を後に回します：${avoidTopics.join(", ")}`);

    // 最後の歯止め：書く・読み直すが関数の上限より前に終わらなければ、記録を残して返す（鍵は finally で消す）
    let timer: ReturnType<typeof setTimeout> | undefined;
    const hardStop = new Promise<"hard-stop">((resolve) => {
      timer = setTimeout(() => resolve("hard-stop"), Math.max(0, HARD_STOP_MS - (Date.now() - startedAt)));
    });
    const generated = await Promise.race([
      generateArticle({ existing, deadlineAt: startedAt + GENERATE_BUDGET_MS, avoidTopics, log }),
      hardStop,
    ]).finally(() => clearTimeout(timer));
    if (generated === "hard-stop") return { result: { status: "failed", reason: "関数の上限の手前で打ち切りました（この回は公開しません）" } };

    const topic = generated.topic ? { slug: generated.topic.slug, title: generated.topic.title } : undefined;
    if (generated.status === "skipped") {
      if (generated.code !== "no-topic") warnIfFewTopics(left);
      return { result: { status: statusOf(generated.code), code: generated.code, reason: generated.reason ?? "公開しません", topic, attempts: generated.attempts, errors: generated.errors, draft: generated.draft, topicsLeft: left } };
    }

    // GitHub Actions 版の「公開前の点検（npm run blog:audit）」と同じ：新しい記事を含めた全記事を、同じ品質ゲートで点検する。
    // 1本でも問題があれば公開しない（規則がずれて、合格した記事が点検で落ちるのを見逃さない）
    const files = (await store.postFiles()).map(({ file, raw }) => ({ file, raw }));
    const failures = auditAll(loadAuditPosts([...files, { file: generated.filename!, raw: generated.markdown! }]));
    if (failures.length > 0) {
      const errors = failures.slice(0, 5).flatMap((f) => f.errors.slice(0, 3).map((e) => `${f.slug}: ${e}`));
      log(`公開前の点検で不合格：${failures.map((f) => f.slug).join(", ")}`);
      return { result: { status: "draft", code: "audit", reason: "公開前の点検（blog:audit と同じ）で不合格のため、公開しません", topic, attempts: generated.attempts, errors, draft: generated.markdown, topicsLeft: left } };
    }

    if (dryRun) {
      return { result: { status: "dry-run", reason: "dry=1 のため保存していません", topic, slug: generated.slug, attempts: generated.attempts, markdown: generated.markdown } };
    }

    const { pathname } = await store.save(lock.ref, today, generated.slug!, generated.markdown!);
    saved = true;
    log(`保存しました：${pathname}（試行 ${generated.attempts} 回）`);
    refreshSite();
    warnIfFewTopics(left - 1);

    // IndexNow（本番の公開ドメインがあるときだけ）。GitHub Actions 版（デプロイのたびの indexnow.yml → scripts/indexnow.mjs）と同じ URL を送る：
    // 記事・/blog・記事のカテゴリ（sitemap に載る＝3本以上のときだけ）・親の固定ページ（前付けの pillar）
    const front = matter(generated.markdown!).data;
    let indexNow: string | undefined;
    if (IS_PUBLIC && SITE_URL && process.env.VERCEL_ENV === "production") {
      const category = generated.topic!.category;
      const sameCategory = existing.filter((p) => p.category === category).length + 1;
      const pillar = String(front.pillar ?? "");
      const paths = [
        `/blog/${generated.slug}`,
        "/blog",
        ...(sameCategory >= MIN_POSTS_TO_INDEX_CATEGORY ? [`/blog/category/${category}`] : []),
        ...(pillar.startsWith("/") ? [pillar] : []),
      ];
      const r = await pingIndexNow(SITE_URL, paths);
      indexNow = `${r.ok ? "送信" : "送れませんでした"}（${r.status ?? "-"}・${r.detail}）`;
      if (!r.ok) console.warn(JSON.stringify({ evt: "blog.indexnow", ...r }));
    }
    return { result: { status: "published", reason: "公開しました", topic, slug: generated.slug, title: String(front.title ?? ""), pathname, attempts: generated.attempts, indexNow, topicsLeft: left - 1 } };
  } catch (e) {
    console.error(JSON.stringify({ evt: "blog.daily.error", slot, error: String(e).slice(0, 500) }));
    return { result: { status: "failed", reason: `エラー：${String((e as Error)?.message ?? e).slice(0, 300)}` } };
  } finally {
    // save は自分で鍵を消す。それ以外（公開しなかった・失敗した・試すだけ）は、ここで消す
    if (!saved && lock.ref) await store.release(lock.ref);
  }
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const startedAt = Date.now();
  const url = new URL(req.url);
  const slot = url.searchParams.get("slot") === "backup" ? "backup" : "main";
  const logs: string[] = [];
  const { result, check } = await run(url, slot, startedAt, logs);
  await recordRun(slot, startedAt, result, logs, check);
  console.log(JSON.stringify({ evt: "blog.daily.result", slot, status: result.status, reason: result.reason, topic: result.topic?.slug, slug: result.slug, topicsLeft: result.topicsLeft, seconds: Math.round((Date.now() - startedAt) / 1000) }));

  // 原稿は、書いて検査するだけの回（dry）だけ応答に出す（ほかの回は Blob の記録に残す）
  const { draft, markdown, ...rest } = result;
  void draft;
  return Response.json(
    { ok: result.status !== "failed" && (check?.ok ?? true), slot, ...rest, check, ...(result.status === "dry-run" ? { markdown } : {}) },
    { status: result.status === "failed" ? 500 : 200 },
  );
}
