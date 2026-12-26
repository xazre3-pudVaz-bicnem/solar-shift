import { timingSafeEqual } from "node:crypto";
import matter from "gray-matter";
import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { generateArticle, pickTopic, todayJst, selectableTopics, seasonDeferredTopics, DEFAULT_DRAFT_MODEL, DEFAULT_MODEL, DEFAULT_REVIEW_MODEL, type GenerateResult } from "@/lib/blog-generator/generate";
import { auditAll, loadAuditPosts } from "@/lib/blog-generator/audit";
import { BlobStore } from "@/lib/blog-generator/store";
import { verifyPublishedPage, type PageCheck } from "@/lib/blog-generator/verify";
import { pingIndexNow } from "@/lib/blog-generator/indexnow";
import { readAutoTopics, replenishTopics, sumTopicUsage, topicsModel, topicsRoles, MIN_UNUSED_TOPICS, type ModelFallback, type ReplenishResult } from "@/lib/blog-generator/auto-topics";
import { UsageLimitError, UsageMeter, type Role, type RoleUsage } from "@/lib/blog-generator/usage";
import type { Topic } from "@/lib/blog-generator/topics";
import { BLOB_TAG, isBlobConfigured, runPath, vercelBlobOps, type RunStatus } from "@/lib/blog-blob";
import { MIN_POSTS_TO_INDEX_CATEGORY } from "@/lib/blog";
import { SITE_URL, IS_PUBLIC } from "@/lib/seo";
import { buildSitemap } from "@/lib/sitemap";
import { warmPages } from "@/lib/warm-pages";

/**
 * 毎日のブログの自動投稿（Vercel Cron：vercel.json の crons）。**2026-12-07 から本番**
 * （GitHub のアカウントの制限で Actions と Vercel への push の通知が止まったため、Vercel の中で完結させる。依頼者の方針）。
 *
 *   題材 08:40（日本時間）GET /api/cron/generate-post?slot=topics  … 書ける題材が30本を切っていたら、Claude（題材のモデル。既定 claude-haiku-5-5）に
 *                                                                    題材を考えさせ、機械の検査に通ったものを足す（lib/blog-generator/auto-topics.ts。呼び出しは2回まで）。
 *                                                                    30本以上なら API を呼ばずに skipped
 *   毎朝 10:20            GET /api/cron/generate-post              … 書く → 機械の検査・読み直し → 全記事の点検 → 通れば Vercel Blob に保存 → サイトを描き直す（ISR）
 *   予備 15:20            GET /api/cron/generate-post?slot=backup  … その日の記事が無ければ書く（その日に落ちた題材は選ばない）。
 *                                                                    あれば本番のページで公開を確かめる（出ていなければ、描き直しをもう一度指示する）
 *   ?dry=1 … 書いて検査するだけ（保存しない。記録も残さない。原稿を応答で返す）
 *
 * 2026-12-07 から（依頼者の方針「下書きにせず、そのまま反映」「題材は人が足さなくても、ずっと自動で」）：
 *   - 検査（機械の検査・事実の突き合わせ・読み直し・公開前の全記事の点検）にすべて通った記事は、そのまま公開する（これまでどおり）。
 *     落ちた記事は公開しない・下書きにも置かない（原稿と理由は実行の記録にだけ残す）。
 *   - 落ちたら、同じ実行の中で別の題材で書き直す（題材は3つまで。経過時間＋1.3×最長の試行＋60秒が、540秒に収まるときだけ次を始める）。
 *     落ちた題材は、その日はもう選ばない（予備の回も）。
 *   - 題材を使い切っていたら、その場で1回だけ題材を足してから書く。
 *
 * 中身は GitHub Actions 版（.github/workflows/daily-blog.yml → scripts/generate-blog-post.ts → npm run blog:audit）と同じ：
 *   題材の選び方・品質ゲート（lib/blog-generator）・
 *   保存前の全記事の点検（lib/blog-generator/audit.ts）。毎日1本を必ず出す仕組みではない（基準を満たした日だけ公開）。
 * 認証：Authorization: Bearer CRON_SECRET（Vercel Cron が自動で付ける）。手で動かすとき：`vercel crons run /api/cron/generate-post`
 * Cron は転送を追わない・失敗しても再試行しない → 予備の回。
 * 関数の上限：チームは Pro（Fluid compute）＝ 800 秒。書く・読み直すのは 540 秒で切り上げる（generateArticle の deadlineAt）。
 * 毎回の結果は Vercel Blob の blog/runs/<日付>/<時刻>-<回>-<結果>[-<題材>].json に残す（公開しなかった日は原稿と理由も）。
 * ログは Vercel の Logs で "blog.daily" を検索（描き直したページを先に開いた結果は "site.warm"）。
 * モデル（2026-12-09 から。定時の仕事に Opus を使わない）：最初の原稿 claude-haiku-5-5・落ちたあとの書き直し claude-sonnet-5-5・
 * 読み直し claude-sonnet-5-5・題材 claude-haiku-5-5（effort medium）。blog.daily.result／blog.topics.result の行に、
 * 役割（draft・rewrite・review・topics）ごとのモデル・使った量（input・output・cacheRead・cacheWrite）・費用（USD）を roles として出す。
 * API の利用上限（usage limits・credit balance）に当たったら、送り直さず・別の題材も試さず・どの題材も「落ちた」にせず止める（code: api-usage-limit）
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 800;

/** 書く・読み直すのに使ってよい時間（この先は新しく書かない・読み直さない）。実行の時間の予算（題材を替えて書き直すかの判断にも使う） */
const GENERATE_BUDGET_MS = 540_000;
/** これを過ぎたら、終わっていなくても記録を残して返す（関数の上限 800 秒より前に、鍵を消して記録を残すため） */
const HARD_STOP_MS = 740_000;
/** 1回の実行で試す題材の数の上限（落ちたら別の題材で書き直す） */
const MAX_TOPIC_ATTEMPTS = 3;
/** 次の題材を始めてよいか：経過時間 ＋ 1.3 × 最長の試行 ＋ 60 秒 が予算に収まるとき */
const NEXT_ATTEMPT_MARGIN_MS = 60_000;
/** 題材の回で、題材を考えるのに使ってよい時間 */
const TOPICS_BUDGET_MS = 600_000;
/** 記事の回の中で題材を足すときに使ってよい時間（残りで記事を書く） */
const INLINE_TOPICS_BUDGET_MS = 240_000;
/** 書ける題材の残りがこの本数以下になったら、警告を残す（題材を足す回が働いていない合図） */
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

/**
 * 描き直したページを、応答を返したあとに1度ずつ開いておく（2026-12-26 から。その日に最初に開いた方を、描き直しで待たせない。lib/warm-pages.ts）。
 * sitemap に載せているページを、優先度の高い順に。本番の実行だけ。結果はログの "site.warm"
 */
function warmSite(origin: string) {
  if (process.env.VERCEL_ENV !== "production") return;
  after(async () => {
    try {
      const entries = await buildSitemap();
      const paths = [...entries].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)).map((e) => new URL(e.url).pathname);
      const r = await warmPages(origin, paths);
      console.log(JSON.stringify({ evt: "site.warm", ...r }));
    } catch (e) {
      console.warn("[blog.daily] 描き直したページを先に開いておけませんでした", e);
    }
  });
}

/** 落ちた試行（記事は公開しない。原稿と理由を実行の記録にだけ残す） */
type FailedAttempt = {
  topic: { slug: string; title: string; source: "auto" | "curated" };
  code?: string;
  reason: string;
  errors?: string[];
  /** その題材での書き直しの回数 */
  attempts?: number;
  seconds: number;
  draft?: string;
};

type RunResult = {
  status: RunStatus | "dry-run";
  reason: string;
  code?: string;
  topic?: { slug: string; title: string; source?: "auto" | "curated" };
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
  /** 季節が合わないため、この日は選ばなかった題材（数と、先頭5本の題名）。使わないことにはせず、季節が来たら選ぶ */
  seasonDeferred?: { count: number; titles: string[] };
  /** この実行で落ちた題材（slug）。その日の次の回は選ばない（store.draftTopicsToday） */
  failedTopics?: string[];
  /** この実行で落ちた試行（題材ごと） */
  failedAttempts?: FailedAttempt[];
  /** この実行の中で題材を足したとき（安全網で前のモデルに送り直したときは modelFallback も） */
  topicsAdded?: { status: string; reason: string; added: number; modelFallback?: ModelFallback };
  /** 役割ごとのモデル・使った量・費用（この実行のすべての呼び出し） */
  roles?: Partial<Record<Role, RoleUsage>>;
  /** この実行の費用の合計（USD） */
  cost?: number;
  /** 依頼が受け付けられず、安全網のモデルで1回送り直した最初の記録 */
  modelFallback?: ModelFallback;
};

/** 1回の実行の、呼び出しの記録（役割ごとの量と費用・安全網） */
type RunInfo = { meter: UsageMeter; modelFallback?: ModelFallback };

/** この実行のモデル（設定。無ければ既定） */
const runModels = () => ({
  draft: (process.env.ANTHROPIC_DRAFT_MODEL ?? "").trim() || DEFAULT_DRAFT_MODEL,
  rewrite: (process.env.ANTHROPIC_MODEL ?? "").trim() || DEFAULT_MODEL,
  review: (process.env.ANTHROPIC_REVIEW_MODEL ?? "").trim() || DEFAULT_REVIEW_MODEL,
});

const jstTime = (d: Date) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(11, 19).replaceAll(":", "");

/** 実行の記録を Blob に残す（失敗しても本体は止めない） */
async function recordRun(slot: string, startedAt: number, result: RunResult, logs: string[], check?: PageCheck) {
  if (!isBlobConfigured() || result.status === "dry-run") return;
  const now = new Date();
  const { markdown, ...rest } = result;
  void markdown;
  const body = {
    at: now.toISOString(),
    slot,
    seconds: Math.round((Date.now() - startedAt) / 1000),
    model: runModels().rewrite,
    draftModel: runModels().draft,
    reviewModel: runModels().review,
    ...rest,
    check,
    logs,
  };
  await vercelBlobOps()
    .create(runPath(todayJst(), jstTime(now), slot, result.status, result.topic?.slug), JSON.stringify(body, null, 2), "application/json")
    .catch((e) => console.warn("[blog] 実行の記録を残せませんでした", e));
}

/** 題材を足した記録（blog/runs/<日付>/<時刻>-topics-<added|skipped|failed>.json）。trigger は、題材の回か、記事の回の中か */
async function recordTopicsRun(trigger: string, startedAt: number, result: ReplenishResult, logs: string[]) {
  if (!isBlobConfigured()) return;
  const now = new Date();
  // input は入力の合計（キャッシュの書き込み cacheCreation・読み込み cacheRead を含む）。roles は役割ごとのモデル・量・費用（input はキャッシュを除く）
  const usage = sumTopicUsage(result.calls);
  const { roles, cost } = topicsRoles(result);
  const body = { at: now.toISOString(), slot: "topics", trigger, seconds: Math.round((Date.now() - startedAt) / 1000), ...result, usageTotal: usage, roles, cost, logs };
  await vercelBlobOps()
    .create(runPath(todayJst(), jstTime(now), "topics", result.status), JSON.stringify(body, null, 2), "application/json")
    .catch((e) => console.warn("[blog] 題材の記録を残せませんでした", e));
}

/** 公開しなかった理由の種類 → 記録の結果。題材切れは失敗（failed） */
function statusOf(code: GenerateResult["code"]): RunStatus {
  return code === "no-topic" ? "failed" : "draft";
}

const topicRef = (t: Topic) => ({ slug: t.slug, title: t.title, source: t.source === "auto" ? ("auto" as const) : ("curated" as const) });

/** 題材の回：書ける題材が30本を切っていたら足す（30本以上なら API を呼ばない） */
async function runTopics(startedAt: number, logs: string[]): Promise<ReplenishResult> {
  const log = (m: string) => {
    logs.push(m);
    console.log(JSON.stringify({ evt: "blog.topics", msg: m }));
  };
  const model = topicsModel();
  const empty: ReplenishResult = { status: "failed", reason: "", before: 0, after: 0, added: [], rejected: [], calls: [], model, autoTotal: 0 };
  if (!isBlobConfigured()) return { ...empty, reason: "BLOB_READ_WRITE_TOKEN が未設定です（Vercel Blob のストアをプロジェクトにつなぐ）" };
  const ops = vercelBlobOps();
  const store = new BlobStore(ops);
  try {
    const existing = await store.listExisting();
    const auto = await readAutoTopics(ops, log);
    const before = selectableTopics(existing, auto).length;
    log(`既存記事: ${existing.length}本／書ける題材（今日選べるもの）: ${before}本（自動の題材 ${auto.length}本を含む）`);
    // 30本以上あれば、鍵も API も使わずに終える
    if (before >= MIN_UNUSED_TOPICS) return { ...empty, status: "skipped", reason: `書ける題材が ${before} 本あるため、足しません（${MIN_UNUSED_TOPICS} 本を切ったら足す）`, before, after: before, autoTotal: auto.length };
    if (!process.env.ANTHROPIC_API_KEY) return { ...empty, reason: "ANTHROPIC_API_KEY が未設定です（Vercel の環境変数）", before, after: before, autoTotal: auto.length };
    // 最近（7日）検査に通らなかった題材は、同じ題材を出させないために渡す
    const recentFailed: string[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = new Date(Date.now() + 9 * 3600 * 1000 - d * 86_400_000).toISOString().slice(0, 10);
      for (const s of await store.draftTopicsToday(date)) if (!recentFailed.includes(s)) recentFailed.push(s);
    }
    return await replenishTopics({ ops, existing, recentFailed, maxCalls: 2, deadlineAt: startedAt + TOPICS_BUDGET_MS, log });
  } catch (e) {
    console.error(JSON.stringify({ evt: "blog.topics.error", error: String(e).slice(0, 500) }));
    return { ...empty, reason: `エラー：${String((e as Error)?.message ?? e).slice(0, 300)}` };
  }
}

async function run(url: URL, slot: string, startedAt: number, logs: string[], info: RunInfo): Promise<{ result: RunResult; check?: PageCheck }> {
  const log = (m: string) => {
    logs.push(m);
    console.log(JSON.stringify({ evt: "blog.daily", slot, msg: m }));
  };
  const dryRun = url.searchParams.get("dry") === "1";
  if (!process.env.ANTHROPIC_API_KEY) return { result: { status: "failed", reason: "ANTHROPIC_API_KEY が未設定です（Vercel の環境変数）" } };
  if (!isBlobConfigured()) return { result: { status: "failed", reason: "BLOB_READ_WRITE_TOKEN が未設定です（Vercel Blob のストアをプロジェクトにつなぐ）" } };

  const ops = vercelBlobOps();
  const store = new BlobStore(ops);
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
          warmSite(publicOrigin(url));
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
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const existing = await store.listExisting();
    let auto = await readAutoTopics(ops, log);
    let left = selectableTopics(existing, auto).length;
    log(`既存記事: ${existing.length}本／書ける題材の残り: ${left}本（自動の題材 ${auto.length}本を含む）`);
    const deferredList = seasonDeferredTopics(existing, auto);
    const seasonDeferred = { count: deferredList.length, titles: deferredList.slice(0, 5).map((t) => t.title) };
    if (seasonDeferred.count > 0) log(`季節が合わないため今日は選ばない題材: ${seasonDeferred.count}本（${seasonDeferred.titles.join(" / ")}）`);
    const warnIfFewTopics = (n: number) => {
      if (n > LOW_TOPICS) return;
      const msg = `ブログの書ける題材が残り ${n} 本です。題材を足す回（/api/cron/generate-post?slot=topics）の記録（blog/runs/…-topics-…json）を確かめてください`;
      log(`[警告] ${msg}`);
      console.warn(JSON.stringify({ evt: "blog.topics.low", left: n }));
    };
    // その日に落ちた題材は選ばない（予備の回も）。同じ実行で落ちた題材も足していく
    const avoid = await store.draftTopicsToday(today);
    if (avoid.length > 0) log(`今日すでに検査・読み直しで落ちた題材は選びません：${avoid.join(", ")}`);

    // 最後の歯止め：書く・読み直すが関数の上限より前に終わらなければ、記録を残して返す（鍵は finally で消す）
    const hardStop = new Promise<"hard-stop">((resolve) => {
      timer = setTimeout(() => resolve("hard-stop"), Math.max(0, HARD_STOP_MS - (Date.now() - startedAt)));
    });

    const failedAttempts: FailedAttempt[] = [];
    let longest = 0;
    let topicsAdded: RunResult["topicsAdded"];
    const notPublished = (reason: string, code?: string): RunResult => {
      const last = failedAttempts[failedAttempts.length - 1];
      return {
        status: failedAttempts.length > 0 ? statusOf(last?.code as GenerateResult["code"]) : "failed",
        code: code ?? last?.code,
        reason,
        topic: failedAttempts[0]?.topic,
        attempts: failedAttempts.reduce((s, a) => s + (a.attempts ?? 0), 0),
        errors: last?.errors,
        failedTopics: failedAttempts.map((a) => a.topic.slug),
        failedAttempts,
        topicsLeft: left,
        seasonDeferred,
        topicsAdded,
      };
    };

    for (let n = 1; n <= MAX_TOPIC_ATTEMPTS; n += 1) {
      const elapsed = Date.now() - startedAt;
      if (n > 1 && elapsed + 1.3 * longest + NEXT_ATTEMPT_MARGIN_MS >= GENERATE_BUDGET_MS) {
        log(`題材${n}: 時間が足りないため、別の題材での書き直しはしません（経過 ${Math.round(elapsed / 1000)} 秒・最長の試行 ${Math.round(longest / 1000)} 秒）`);
        break;
      }
      let topic = pickTopic(existing, avoid, auto);
      if (!topic && !topicsAdded && !dryRun) {
        // 書ける題材が無い：この実行の中で1回だけ足してから書く
        log("書ける題材が無いため、題材を足します（この実行の中で1回だけ）");
        const topicLogs: string[] = [];
        const topicsStartedAt = Date.now();
        const added = await replenishTopics({
          ops,
          existing,
          recentFailed: avoid,
          maxCalls: 1,
          deadlineAt: Math.min(Date.now() + INLINE_TOPICS_BUDGET_MS, startedAt + GENERATE_BUDGET_MS),
          log: (m) => {
            topicLogs.push(m);
            log(m);
          },
        }).catch((e): ReplenishResult => ({ status: "failed", reason: `エラー：${String((e as Error)?.message ?? e).slice(0, 300)}`, before: left, after: left, added: [], rejected: [], calls: [], model: topicsModel(), autoTotal: auto.length }));
        await recordTopicsRun(`inline:${slot}`, topicsStartedAt, added, topicLogs);
        topicsRoles(added, info.meter);
        info.modelFallback ??= added.modelFallback;
        topicsAdded = { status: added.status, reason: added.reason, added: added.added.length, ...(added.modelFallback ? { modelFallback: added.modelFallback } : {}) };
        // API の利用上限：書く呼び出しもせずに、この回を止める（どの題材も「落ちた」にしない）
        if (added.usageLimit) return { result: { ...notPublished(added.reason, "api-usage-limit"), status: "failed" } };
        auto = await readAutoTopics(ops, log);
        left = selectableTopics(existing, auto).length;
        topic = pickTopic(existing, avoid, auto);
      }
      if (!topic) {
        if (failedAttempts.length === 0) return { result: { ...notPublished("未使用のトピックがありません（題材を足せませんでした。題材の記録 blog/runs/…-topics-…json を確かめてください）", "no-topic"), status: "failed" } };
        log(`題材${n}: ほかに書ける題材がありません`);
        break;
      }
      if (n > 1) log(`題材${n}: 別の題材で書き直します`);

      const attemptStartedAt = Date.now();
      let generated: GenerateResult | "hard-stop";
      try {
        generated = await Promise.race([generateArticle({ existing, topic, deadlineAt: startedAt + GENERATE_BUDGET_MS, log, meter: info.meter }), hardStop]);
      } catch (e) {
        // API の利用上限：送り直さず・別の題材も試さず、この回を止める。この題材は「落ちた」にしない（failedTopics・avoid に入れない）
        if (!(e instanceof UsageLimitError)) throw e;
        log(e.message);
        return { result: { ...notPublished(e.message, "api-usage-limit"), status: "failed" } };
      }
      if (generated !== "hard-stop") info.modelFallback ??= generated.modelFallback;
      const seconds = Math.round((Date.now() - attemptStartedAt) / 1000);
      longest = Math.max(longest, Date.now() - attemptStartedAt);
      if (generated === "hard-stop") return { result: { ...notPublished("関数の上限の手前で打ち切りました（この回は公開しません）", "hard-stop"), status: "failed" } };

      if (generated.status === "skipped") {
        if (generated.code === "no-topic") return { result: notPublished(generated.reason ?? "未使用のトピックがありません", "no-topic") };
        failedAttempts.push({ topic: topicRef(topic), code: generated.code, reason: generated.reason ?? "公開しません", errors: generated.errors, attempts: generated.attempts, seconds, draft: generated.draft });
        avoid.push(topic.slug);
        continue;
      }

      // GitHub Actions 版の「公開前の点検（npm run blog:audit）」と同じ：新しい記事を含めた全記事を、同じ品質ゲートで点検する。
      // 1本でも問題があれば公開しない（規則がずれて、合格した記事が点検で落ちるのを見逃さない）
      const files = (await store.postFiles()).map(({ file, raw }) => ({ file, raw }));
      const failures = auditAll(loadAuditPosts([...files, { file: generated.filename!, raw: generated.markdown! }]));
      if (failures.length > 0) {
        const errors = failures.slice(0, 5).flatMap((f) => f.errors.slice(0, 3).map((e) => `${f.slug}: ${e}`));
        log(`公開前の点検で不合格：${failures.map((f) => f.slug).join(", ")}`);
        failedAttempts.push({ topic: topicRef(topic), code: "audit", reason: "公開前の点検（blog:audit と同じ）で不合格のため、公開しません", errors, attempts: generated.attempts, seconds, draft: generated.markdown });
        avoid.push(topic.slug);
        continue;
      }

      if (dryRun) {
        return { result: { status: "dry-run", reason: "dry=1 のため保存していません", topic: topicRef(topic), slug: generated.slug, attempts: generated.attempts, markdown: generated.markdown, failedAttempts } };
      }

      const { pathname } = await store.save(lock.ref, today, generated.slug!, generated.markdown!);
      saved = true;
      log(`保存しました：${pathname}（題材${n}・試行 ${generated.attempts} 回）`);
      refreshSite();
      warmSite(publicOrigin(url));
      warnIfFewTopics(left - 1);

      // IndexNow（本番の公開ドメインがあるときだけ）。GitHub Actions 版（デプロイのたびの indexnow.yml → scripts/indexnow.mjs）と同じ URL を送る：
      // 記事・/blog・記事のカテゴリ（sitemap に載る＝3本以上のときだけ）・親の固定ページ（前付けの pillar）
      const front = matter(generated.markdown!).data;
      let indexNow: string | undefined;
      if (IS_PUBLIC && SITE_URL && process.env.VERCEL_ENV === "production") {
        const category = topic.category;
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
      return {
        result: {
          status: "published",
          reason: n > 1 ? `公開しました（${n} つ目の題材）` : "公開しました",
          topic: topicRef(topic),
          slug: generated.slug,
          title: String(front.title ?? ""),
          pathname,
          attempts: generated.attempts,
          indexNow,
          topicsLeft: left - 1,
          seasonDeferred,
          ...(failedAttempts.length > 0 ? { failedTopics: failedAttempts.map((a) => a.topic.slug), failedAttempts } : {}),
          topicsAdded,
        },
      };
    }

    warnIfFewTopics(left);
    return { result: notPublished(`${failedAttempts.length} つの題材を試しましたが、どれも品質ゲートを通りませんでした（この回は公開しません。落ちた原稿は記録にだけ残します）`) };
  } catch (e) {
    console.error(JSON.stringify({ evt: "blog.daily.error", slot, error: String(e).slice(0, 500) }));
    return { result: { status: "failed", reason: `エラー：${String((e as Error)?.message ?? e).slice(0, 300)}` } };
  } finally {
    clearTimeout(timer);
    // save は自分で鍵を消す。それ以外（公開しなかった・失敗した・試すだけ）は、ここで消す
    if (!saved && lock.ref) await store.release(lock.ref);
  }
}

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const startedAt = Date.now();
  const url = new URL(req.url);
  const slotParam = url.searchParams.get("slot");
  const logs: string[] = [];

  if (slotParam === "topics") {
    const result = await runTopics(startedAt, logs);
    await recordTopicsRun("cron", startedAt, result, logs);
    const { roles, cost } = topicsRoles(result);
    console.log(
      JSON.stringify({
        evt: "blog.topics.result",
        status: result.status,
        reason: result.reason,
        before: result.before,
        after: result.after,
        added: result.added.length,
        rejected: result.rejected.length,
        roles,
        cost,
        ...(result.usageLimit ? { code: "api-usage-limit" } : {}),
        ...(result.modelFallback ? { modelFallback: result.modelFallback } : {}),
        seconds: Math.round((Date.now() - startedAt) / 1000),
      }),
    );
    return Response.json(
      { ok: result.status !== "failed", slot: "topics", status: result.status, reason: result.reason, before: result.before, after: result.after, added: result.added, rejected: result.rejected.length, calls: result.calls.length },
      { status: result.status === "failed" ? 500 : 200 },
    );
  }

  const slot = slotParam === "backup" ? "backup" : "main";
  const info: RunInfo = { meter: new UsageMeter() };
  const { result, check } = await run(url, slot, startedAt, logs, info);
  // 役割ごとのモデル・使った量・費用（呼び出しが無かった回は空）
  result.roles = info.meter.roles;
  result.cost = info.meter.total;
  if (info.modelFallback) result.modelFallback = info.modelFallback;
  await recordRun(slot, startedAt, result, logs, check);
  console.log(
    JSON.stringify({
      evt: "blog.daily.result",
      slot,
      status: result.status,
      code: result.code,
      reason: result.reason,
      topic: result.topic?.slug,
      slug: result.slug,
      topicsLeft: result.topicsLeft,
      failedTopics: result.failedTopics,
      models: runModels(),
      roles: result.roles,
      cost: result.cost,
      ...(result.modelFallback ? { modelFallback: result.modelFallback } : {}),
      seconds: Math.round((Date.now() - startedAt) / 1000),
    }),
  );

  // 原稿は、書いて検査するだけの回（dry）だけ応答に出す（ほかの回は Blob の記録に残す）
  const { draft, markdown, failedAttempts, ...rest } = result;
  void draft;
  return Response.json(
    {
      ok: result.status !== "failed" && (check?.ok ?? true),
      slot,
      ...rest,
      ...(failedAttempts ? { failedAttempts: failedAttempts.map((a) => ({ topic: a.topic, code: a.code, reason: a.reason, errors: a.errors, attempts: a.attempts, seconds: a.seconds })) } : {}),
      check,
      ...(result.status === "dry-run" ? { markdown } : {}),
    },
    { status: result.status === "failed" ? 500 : 200 },
  );
}
