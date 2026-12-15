import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { topics as curatedTopics, type Topic } from "./topics";
import { allowedInternalPaths, buildSystemPrompt, selectableTopics, topicSeason, todayJst, cacheNote } from "./generate";
import { fitsUseWindow, windowMonths, seasonPromptLine } from "./season-guard";
import { BANNED, similarity, shingleOverlap, type ExistingPost } from "./validate";
import { buildFactIndex, type FactIndex } from "./claims";
import { loadFacts, allowedYenAmounts } from "./facts";
import { normQuote } from "./fact-subset";
import { INTENT_NEAR, numberProblems, topicProblems } from "./topic-check";
import { takeBlobLock } from "./store";
import { UsageLimitError, UsageMeter, rejectedRequest as sharedRejectedRequest, rethrowUsageLimit, usageLimitError, type ModelFallback, type Role, type RoleUsage } from "./usage";
import { SEO_MAP } from "../seo-map";
import { findPageLabel } from "../page-labels";
import { blogCategories } from "../../data/blog-categories";
import { guides } from "../../data/guides";
import { TOPICS_LOCK_PATH, TOPICS_STATE_PATH, type BlobOps } from "../blog-blob";

/**
 * 題材が尽きないようにする（2026-12-07 から。依頼者の方針「人が題材を足さなくても、すべて完全に自動で投稿されるように」）。
 *
 *   1. 考える   … 題材を考えるモデル（既定 claude-haiku-5-5。記事を書くモデルとは別。下の DEFAULT_TOPICS_MODEL）に、
 *                  記事を書くのと同じ指示（事実シートつきの buildSystemPrompt）で、題材の候補を16件、JSON で出させる。
 *                  渡すもの：事実シート・人が書いた題材と自動の題材・既存の記事（題名・slug・検索語）・最近落ちた題材・
 *                  キーワードの受け持ち表（固定ページが受け持つ検索語）・カテゴリと親ページ・リンクしてよいパス・今日の日付と季節
 *   2. 確かめる … 機械の検査（validateCandidates）。落ちた候補は理由つきで実行の記録に残す（保存しない）
 *                  形・slug（英小文字・数字・ハイフン、使われていない）・カテゴリ・links（親ページが先頭）・禁止表現（validate.ts の BANNED）・
 *                  factsUsed が事実シートに一字一句ある（施工事例・「書かないこと」の節は除く）・数値と金額は事実シートにあるものだけ（topic-check.ts）・
 *                  固定ページと取り合わない・題名・検索語・切り口が既存の記事・題材と近くない（下の基準。2026-12-07 に、人が書いた題名・切り口で測った）
 *   3. 足す     … Vercel Blob の blog/state/topics-auto.json に足す（消さない）。書き換えるのは鍵 blog/locks/topics.json を持っている間だけ
 *                  （無いときだけ作る・15分より古い鍵は ETag で引き継ぐ・どの結果でも消す。その日の鍵と同じ決まり：store.ts の takeBlobLock）
 *
 * いつ：毎朝の題材の回（/api/cron/generate-post?slot=topics）で、書ける題材が30本を切っていたら足す（呼び出しは2回まで。
 *       ほかに、出力の上限に達したときだけ、候補を半分にした呼び直しが1回ある）。
 *       30本以上なら API を呼ばずに skipped。記事の回で題材が1本も無いときも、その場で1回だけ足す（route.ts）。
 * 自動の題材も、人が書いた題材と同じ検査（機械の検査・事実の突き合わせ・読み直し・公開前の全記事の点検）を通った記事だけが公開される。
 */

/** 書ける題材がこれより少なければ足す */
export const MIN_UNUSED_TOPICS = 30;
/** 1回の呼び出しで出させる候補の数 */
export const CANDIDATES_PER_CALL = 16;
/**
 * 題名が近いとみなす基準（バイグラムの Dice。これ以上は落とす）。
 * 人が書いた題名どうし（記事 43 本＋人が書いた題材 39 本、slug が違う組）の最大が 0.480（2026-12-07 に測った）。
 * 決まり「最大＋0.05 と 0.5 の低い方」で 0.5
 */
export const TITLE_NEAR = 0.5;
/** 切り口どうしが近いとみなす基準（8文字シングル）。人が書いた題材どうしの最大が 0.391 */
export const ANGLE_NEAR = 0.45;
/** 切り口が既存の記事の本文と近いとみなす基準（8文字シングル）。人が書いた題材の切り口と、ほかの記事の本文の最大が 0.603 */
export const ANGLE_BODY_NEAR = 0.65;
/**
 * 題材を考えるモデルの既定（2026-12-07 夜から。依頼者の方針「費用が無駄にかさんでいるところは安く。なるべく質を落とさずに」）。
 * それまでは記事を書くモデル（claude-sonnet-5-5）を共用していた（本番の2回の実行で約 1.18 ドル）。候補は機械の検査（validateCandidates）で
 * 選び、記事は今までどおり書くモデルと読み直し（claude-opus-5-5）で確かめるので、題材を考える呼び出しだけを軽いモデルにする。
 * ANTHROPIC_TOPICS_MODEL で変えられる（記事を書くモデルの ANTHROPIC_MODEL とは別）
 */
export const DEFAULT_TOPICS_MODEL = "claude-haiku-5-5";
export const topicsModel = () => (process.env.ANTHROPIC_TOPICS_MODEL ?? "").trim() || DEFAULT_TOPICS_MODEL;
/** 題材の候補の出力の上限（思考も出力に数えられる）。大きいのでストリーミングで受け取る */
export const TOPICS_MAX_TOKENS = 64000;
/**
 * 題材を考える呼び出しの effort（考える量）。2026-12-09 から medium（Haiku 5.5 の既定と同じ。それまでは high）。
 * high は、指示の重いサイトで考える分だけで 64,000 を使い切った（ほかのサイトで、Haiku 5.5・high・候補20件が 64,000 のうち 63,600 トークン）。
 * 思考も出力の上限に数えられる。上限に達したら（stop_reason: max_tokens）その回の出力は使わず、候補の数を半分にして1回だけ呼び直す。
 * 2026-12-07 の Sonnet 5.5 のときも、high のままだと考えるだけで上限 32,000 に達したので medium にしていた（下の TOPICS_PREVIOUS）
 */
export const TOPICS_EFFORT = "medium" as const;
/** thinking（adaptive）と effort を渡してよいモデル（Claude 5 系。ほかのモデルに変えたときは渡さず、モデルの既定のまま） */
export const supportsEffort = (model: string) => /^claude-(sonnet|opus|haiku)-5/.test(model);
/**
 * 安全網：新しいモデルへの要求が断られたとき（HTTP 400 invalid_request_error・404 not_found_error）に、その段を1回だけ送り直す、
 * 前のモデルと前の要求の形（2026-12-07 に本番で動いていたもの：claude-sonnet-5-5・出力の上限 32,000・effort medium・thinking の指定なし）。
 * 送り直したら、実行の記録に modelFallback を残す。429・5xx・時間切れ・拒否（refusal）・検査で落ちたときは送り直さない
 */
export const TOPICS_PREVIOUS = { model: "claude-sonnet-5-5", maxTokens: 32000, effort: "medium" } as const;
/**
 * 1回の呼び出しの上限（これを過ぎたら打ち切る。実際は、実行の残り時間とのどちらか短い方）。
 * Haiku 5.5・effort high は毎秒約225トークン（ほかのサイトの実測：3.6万トークンで160秒）なので、上限 64,000 まで出すと約290秒かかる。
 * 300秒では、上限に達する（max_tokens → 候補を半分にして呼び直す）前に打ち切ってしまうことがあるので、420秒にする（題材の回の予算は600秒）
 */
const CALL_TIMEOUT_MS = 420_000;
/** 残り時間がこれより短ければ、呼び出さない */
const MIN_CALL_MS = 90_000;
/** URL に使えない slug（/blog/category/…・/blog/page/… と重なる） */
const RESERVED_SLUGS = new Set(["category", "page"]);
/** factsUsed に使えない節（記事に書けない内容） */
const FORBIDDEN_SECTION = /施工事例|数値を書かないこと|絶対に書かないこと/;

export type RejectedTopic = { title?: string; slug?: string; reasons: string[] };

/** 使ったトークン数。input は入力の合計（キャッシュに書き込んだ分・読んだ分を含む）。費用の見当のため、キャッシュの内訳も残す */
export type TopicUsage = { input: number; output: number; cacheCreation?: number; cacheRead?: number };
/** 安全網で、前のモデル・前の要求の形で送り直したこと（実行の記録の modelFallback。usage.ts と同じ形） */
export type { ModelFallback };

export interface TopicCallResult {
  text: string;
  stopReason: string | null;
  /** 拒否（refusal）されたときの分類（stop_details.category） */
  stopCategory?: string | null;
  /** 実際に答えたモデル */
  model?: string;
  usage?: TopicUsage;
  modelFallback?: ModelFallback;
}
/** 題材を考えるモデルの呼び出し（本物は anthropicTopicCall。試験では作り物を渡す）。step は記録の modelFallback.step に入る名前 */
export type TopicCall = (req: { system: string; user: string; model: string; maxTokens: number; timeoutMs: number; step?: string }) => Promise<TopicCallResult>;

/**
 * 題材の呼び出しで送る要求の中身（試験で、送る内容をそのまま確かめるために外に出す）。
 * - 新しい形（Claude 5 系）：thinking は adaptive、effort は TOPICS_EFFORT（high）
 * - previousShape：安全網で送り直す前の形（effort だけ medium。thinking の指定なし）
 * temperature・top_p・top_k・budget_tokens・assistant の先出し（prefill）・fallbacks は送らない。messages は user の1件だけ。
 * 事実シートを含む system はキャッシュさせる（同じ実行の中の2回目の呼び出し＝候補を半分にした呼び直し・2回目の呼び出しが、読み込みで安くなる）
 */
export function topicRequest(p: { model: string; maxTokens: number; system: string; user: string; previousShape?: boolean }): Anthropic.MessageStreamParams {
  const shape = p.previousShape
    ? { output_config: { effort: TOPICS_PREVIOUS.effort } }
    : supportsEffort(p.model)
      ? { thinking: { type: "adaptive" as const }, output_config: { effort: TOPICS_EFFORT } }
      : {};
  return {
    model: p.model,
    max_tokens: p.maxTokens,
    ...shape,
    system: [{ type: "text", text: p.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: p.user }],
  };
}

/**
 * 要求そのものが断られた（400 invalid_request_error・404 not_found_error）か。安全網で送り直すのは、この2つだけ。
 * API の利用上限（「usage limits」「credit balance」）は 400 でも含めない（送り直さずに、その回を止める。usage.ts）
 */
export const rejectedRequest = sharedRejectedRequest;

/**
 * 題材を考える呼び出し（題材のモデル。記事を書く呼び出しとは別の設定）。ストリーミングで受け取り、時間が来たら打ち切る。
 * 返答は、ブロックの種類で読む（思考のブロックが先に来ても、text のブロックだけをつなぐ）。
 * 安全網：新しいモデルへの要求が断られたら（rejectedRequest）、その段を1回だけ TOPICS_PREVIOUS の形で送り直し、結果に modelFallback を付ける。
 * 一度送り直したら、同じ実行の残りの呼び出しも前の形で送る（同じ 400 を繰り返さない）
 */
export function anthropicTopicCall(opts: { apiKey?: string; client?: Anthropic } = {}): TopicCall {
  const client = opts.client ?? new Anthropic({ apiKey: opts.apiKey ?? process.env.ANTHROPIC_API_KEY });
  let fellBack: ModelFallback | undefined;
  const send = async (body: Anthropic.MessageStreamParams, timeoutMs: number): Promise<Anthropic.Message> => {
    const stream = client.messages.stream(body);
    const timer = setTimeout(() => stream.abort(), Math.max(0, timeoutMs));
    try {
      return await stream.finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) throw new Error(`題材を考える呼び出しが ${Math.round(timeoutMs / 1000)} 秒で終わらなかったため、打ち切りました`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
  const previous = (system: string, user: string) => topicRequest({ model: TOPICS_PREVIOUS.model, maxTokens: TOPICS_PREVIOUS.maxTokens, system, user, previousShape: true });

  return async ({ system, user, model, maxTokens, timeoutMs, step = "topics" }) => {
    const deadline = Date.now() + timeoutMs;
    const canFallBack = model !== TOPICS_PREVIOUS.model;
    let used = model;
    let msg: Anthropic.Message;
    if (fellBack && canFallBack) {
      used = TOPICS_PREVIOUS.model;
      try {
        msg = await send(previous(system, user), deadline - Date.now());
      } catch (e) {
        rethrowUsageLimit(e, `題材（${step}）`);
      }
    } else {
      try {
        msg = await send(topicRequest({ model, maxTokens, system, user }), timeoutMs);
      } catch (e) {
        // 利用上限なら、送り直さずに止める（UsageLimitError）
        const rejected = canFallBack ? rejectedRequest(e) : null;
        if (!rejected) rethrowUsageLimit(e, `題材（${step}）`);
        fellBack = { step, from: model, to: TOPICS_PREVIOUS.model, status: rejected.status, message: rejected.message };
        used = TOPICS_PREVIOUS.model;
        try {
          msg = await send(previous(system, user), deadline - Date.now());
        } catch (e2) {
          // 送り直しも失敗した：送り直したことは記録に残す（利用上限なら、その回を止める）
          if (usageLimitError(e2)) rethrowUsageLimit(e2, `題材（${step}）`);
          throw Object.assign(e2 instanceof Error ? e2 : new Error(String(e2)), { modelFallback: fellBack });
        }
      }
    }
    const u = msg.usage;
    return {
      text: msg.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join(""),
      stopReason: msg.stop_reason,
      stopCategory: msg.stop_details?.category ?? null,
      model: used,
      usage: {
        input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
        output: u.output_tokens,
        cacheCreation: u.cache_creation_input_tokens ?? 0,
        cacheRead: u.cache_read_input_tokens ?? 0,
      },
      ...(fellBack ? { modelFallback: fellBack } : {}),
    };
  };
}

// ─────────────────────────────────────────────────────────────── 保存（Vercel Blob）

const isTopicLike = (t: unknown): t is Topic => {
  const x = t as Topic;
  return Boolean(x) && typeof x === "object" && [x.intent, x.slug, x.title, x.angle, x.category].every((v) => typeof v === "string" && v.length > 0) && Array.isArray(x.links) && x.links.every((l) => typeof l === "string");
};

export interface AutoTopicsState {
  /** ファイルの中身そのまま（書き戻すときに、読めない項目も消さない） */
  raw: unknown[];
  /** 使える題材 */
  topics: Topic[];
  etag: string | null;
}

/** blog/state/topics-auto.json を読む（キャッシュを通さない）。形が壊れていたら例外（上書きしない） */
export async function readAutoTopicsState(ops: BlobOps): Promise<AutoTopicsState> {
  const head = await ops.head(TOPICS_STATE_PATH);
  if (!head) return { raw: [], topics: [], etag: null };
  const text = await ops.read(TOPICS_STATE_PATH, { fresh: true });
  if (text === null) return { raw: [], topics: [], etag: null };
  const parsed = JSON.parse(text) as { topics?: unknown };
  if (!Array.isArray(parsed?.topics)) throw new Error(`${TOPICS_STATE_PATH} の形が違います（topics の配列がありません）`);
  return { raw: parsed.topics, topics: parsed.topics.filter(isTopicLike).map((t) => ({ ...t, source: "auto" as const })), etag: head.etag };
}

/** 自動の題材（記事の回が使う）。読めなければ空（人が書いた題材だけで続ける） */
export async function readAutoTopics(ops: BlobOps, log: (m: string) => void = () => {}): Promise<Topic[]> {
  try {
    return (await readAutoTopicsState(ops)).topics;
  } catch (e) {
    log(`自動の題材を読めませんでした（${String((e as Error)?.message ?? e).slice(0, 200)}）`);
    return [];
  }
}

async function writeState(ops: BlobOps, prev: AutoTopicsState, added: Topic[]): Promise<boolean> {
  const body = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), topics: [...prev.raw, ...added] }, null, 2);
  if (prev.etag === null) return (await ops.create(TOPICS_STATE_PATH, body, "application/json")) === "created";
  return (await ops.replace(TOPICS_STATE_PATH, body, "application/json", prev.etag)) === "replaced";
}

// ─────────────────────────────────────────────────────────────── 考えさせる

function seasonOf(date: string): string {
  const m = Number(date.slice(5, 7));
  return m >= 3 && m <= 5 ? "春" : m >= 6 && m <= 8 ? "夏" : m >= 9 && m <= 11 ? "秋" : "冬";
}

const withLabel = (p: string) => {
  const label = findPageLabel(p);
  return label ? `${p}（${label}）` : p;
};

export function buildTopicPrompt(ctx: { existing: ExistingPost[]; auto: readonly Topic[]; recentFailed: readonly string[]; today: string; count: number; allowedPaths: Set<string>; win?: { from?: number; to?: number } }): string {
  const written = new Set(ctx.existing.map((p) => p.slug));
  const pending = [...curatedTopics, ...ctx.auto].filter((t) => !written.has(t.slug));
  const failed = ctx.recentFailed.map((slug) => [...curatedTopics, ...ctx.auto].find((t) => t.slug === slug)).filter((t): t is Topic => Boolean(t));
  const maxPerCategory = Math.ceil(ctx.count / 4);
  return `今回は記事ではなく、このブログで次に書く記事の「題材」の候補を、${ctx.count}件考えてください。
書くのは、上の決まり（最優先ルール・記事の役割・文章の決まり）に従う別の執筆です。その執筆が、上の事実シートだけを根拠に書き切れる題材にしてください。

# 題材の決まり
- 1題材＝1つの細かい疑問（ロングテールの検索）。下の「キーワードの受け持ち表」にある検索語は固定ページが受け持つので、そのものを狙わない。
- 事実シートの内容だけで、2,300〜2,800字の記事が書けること。事実シートに無い一般論（効率・寿命・相場・メーカーの仕様・経験談）が要る題材は出さない。
- 季節や年に左右されにくい題材にする（キャンペーン・イベント・ニュース・「今だけ」の話は題材にしない）。
- 題名・切り口・検索語に入れてよい数値・日付・金額は、事実シートにあるものだけ。％の数値は使わない。
- 既存の記事・題材（下の一覧）と、検索意図・題名・切り口が重ならないこと。同じ制度でも、別の細かい疑問なら構いません。
- カテゴリが偏らないように、下のカテゴリに散らす（同じカテゴリは${maxPerCategory}件まで）。
- 半分以上は、導入を考えている人が、依頼や契約の前に持つ具体的な疑問にする：費用の内訳と見積書の読み方、業者の選び方と相見積もり、蓄電池の後付け、補助金の申請と工事の順番、葛飾区の住宅の条件（事実シートにある浸水の想定など）。ただし、相場の金額を書く題材や、事実シートに無い価格を要する題材は出さない。
- 大げさな広告表現・断定（必ず・絶対・確実・最安・No.1 など）、架空の事例・経験・相談の多さ、SOLAR SHIFT の実績・件数・資格・スタッフ・電話・LINE には触れない。
- 税金・法律・契約の題材は、事実シートにある範囲（国税庁・消費者庁など、出典のある決まり）に限る。個別の読者に「〜できる」「〜不要」と言い切る題材にしない。

# 項目
- title: 記事の題名（20〜38文字）。読者の疑問が具体的に分かること
- slug: URL に使う名前（英小文字・数字・ハイフン。内容が分かる英語。既存と重ねない）
- intent: 狙う検索語（スペース区切りで4〜7語）
- searchIntent: 検索する人が知りたいこと（1文・80字以内）
- angle: 切り口（120〜400字）。どの資料の、どの決まり・手順を、どの順で説明するか。資料の名前（葛飾区の案内・クール・ネット東京の手引き など）を入れる
- category: 下のカテゴリの slug のどれか
- links: 本文に必ず入れる固定ページ（2〜3本）。先頭は、そのカテゴリの親ページのどれか。ほかは「リンクしてよいパス」から
- local: 葛飾区に固有の題材なら true（ほかは false）
- factsUsed: 根拠にする事実シートの文を、事実シートから一字一句そのまま抜き出したもの（2〜4件。各20〜120字。言い換え・要約・つなぎ合わせは不可。「施工事例」「数値を書かないこと」「絶対に書かないこと」の節からは取らない）

# カテゴリ（slug：名前／親ページ）
${blogCategories.map((c) => `- ${c.slug}：${c.name}／${c.pillarLinks.map(withLabel).join(" , ")}`).join("\n")}

# リンクしてよいパス
${[...ctx.allowedPaths].filter((p) => !p.startsWith("/blog/")).map(withLabel).join(" , ")}

# キーワードの受け持ち表（固定ページが受け持つ検索語。これらと同じ検索語の題材は出さない）
${SEO_MAP.map((e) => `- ${e.path}：${[e.primary, ...e.secondary].join(" / ")}`).join("\n")}
${guides.map((g) => `- ${g.path}：${g.intent}`).join("\n")}

# 既存の記事（題名｜slug｜狙う検索語）
${ctx.existing.map((p) => `- ${p.title}｜${p.slug}｜${p.intent || "-"}`).join("\n") || "（まだありません）"}

# まだ記事になっていない題材（これから書くもの。題名｜slug｜狙う検索語）
${pending.map((t) => `- ${t.title}｜${t.slug}｜${t.intent}`).join("\n") || "（ありません）"}

# 最近、検査に通らなかった題材（同じ題材・近い題材は出さない）
${failed.map((t) => `- ${t.title}｜${t.slug}`).join("\n") || "（ありません）"}

今日は ${ctx.today}（日本時間・${seasonOf(ctx.today)}）です。
${seasonPromptLine(ctx.today, ctx.win)}

次の形式のJSONだけを返してください。前後に説明文やコードフェンスを付けないでください。
{"topics":[{"title":"","slug":"","intent":"","searchIntent":"","angle":"","category":"","links":[""],"local":false,"factsUsed":[""]}]}`;
}

/** モデルの返答から候補の配列を取り出す（JSON でなければ例外） */
export function parseCandidates(text: string): unknown[] {
  const t = text.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
  if (t.startsWith("[")) {
    const arr = JSON.parse(t) as unknown;
    if (Array.isArray(arr)) return arr;
  }
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("JSONが見つかりませんでした");
  const parsed = JSON.parse(t.slice(start, end + 1)) as { topics?: unknown };
  if (!Array.isArray(parsed.topics)) throw new Error("topics の配列がありません");
  return parsed.topics;
}

// ─────────────────────────────────────────────────────────────── 機械の検査

/**
 * 事実シートの文の比べ方：全角・半角をそろえ、空白・かぎかっこ・先頭の「- 」・末尾の「。」を除く。
 * 記事を書くときに factsUsed の載っている節を選ぶ処理（fact-subset.ts）と同じ関数を使う（2026-12-10 にそちらへ移した。中身は同じ）
 */
export { normQuote };

/** factsUsed に使ってよい事実シートの本文（記事に書けない節を除き、行ごとにそろえて ¶ でつなぐ） */
export function quotableFacts(facts: string): string {
  const lines: string[] = [];
  let skip = false;
  for (const line of facts.split(/\r?\n/)) {
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h && h[1].length <= 2) skip = FORBIDDEN_SECTION.test(h[2]);
    if (!skip) lines.push(normQuote(line));
  }
  return `¶${lines.join("¶")}¶`;
}

export interface CandidateContext {
  /** 公開済みの記事（content/blog ＋ Vercel Blob） */
  existing: ExistingPost[];
  /** すでにある自動の題材 */
  auto: readonly Topic[];
  /** quotableFacts(事実シート) */
  quotable: string;
  factIndex: FactIndex;
  yen: Set<number>;
  allowedPaths: Set<string>;
  /** 足す日時（ISO） */
  now: string;
  /** 今日（日本時間）と、題材が記事になりそうな期間（日数）。渡すと、季節が合わない候補を落とす（季節の守り） */
  today?: string;
  win?: { from?: number; to?: number };
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const META_RULE = /事実シート/;

function bannedProblems(field: string, text: string, skipMeta = false): string[] {
  const unquoted = text.replace(/「[^」]*」/g, "「」");
  return BANNED.filter((b) => !(skipMeta && META_RULE.test(b.re.source)) && b.re.test(b.quoted ? unquoted : text)).map((b) => `${field}: ${b.msg}`);
}

/**
 * 候補を1件ずつ検査する。通ったものは source: "auto"・createdAt を付けて返す。
 * 同じ回の候補どうしも比べる（先に通った候補と近ければ落とす）
 */
export function validateCandidates(candidates: unknown[], ctx: CandidateContext): { accepted: Topic[]; rejected: RejectedTopic[] } {
  const accepted: Topic[] = [];
  const rejected: RejectedTopic[] = [];
  const postSlugs = new Set(ctx.existing.map((p) => p.slug));
  const linkable = new Set([...ctx.allowedPaths].filter((p) => !p.startsWith("/blog/")));

  for (const c of candidates) {
    const x = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const str = (k: string) => (typeof x[k] === "string" ? (x[k] as string).trim() : "");
    const title = str("title");
    const slug = str("slug");
    const intent = str("intent").replace(/　/g, " ").replace(/\s+/g, " ");
    const searchIntent = str("searchIntent");
    const angle = str("angle");
    const category = str("category");
    const links = Array.isArray(x.links) ? x.links.filter((l): l is string => typeof l === "string").map((l) => l.trim()) : null;
    const factsUsed = Array.isArray(x.factsUsed) ? x.factsUsed.filter((f): f is string => typeof f === "string").map((f) => f.trim()) : null;
    const reasons: string[] = [];

    // ── 形
    if (title.length < 12 || title.length > 40) reasons.push(`形: title は12〜40文字（${title.length}文字）`);
    if (!SLUG.test(slug) || slug.length < 8 || slug.length > 80) reasons.push("形: slug は英小文字・数字・ハイフンで8〜80文字");
    const terms = intent.split(" ").filter(Boolean);
    if (terms.length < 3 || terms.length > 8) reasons.push(`形: intent はスペース区切りで3〜8語（${terms.length}語）`);
    if (searchIntent.length < 10 || searchIntent.length > 120) reasons.push("形: searchIntent は10〜120文字");
    if (angle.length < 60 || angle.length > 600) reasons.push(`形: angle は60〜600文字（${angle.length}文字）`);
    if (!links || links.length < 2 || links.length > 3 || new Set(links).size !== links.length) reasons.push("形: links は重ならない2〜3本");
    if (!factsUsed || factsUsed.length < 1 || factsUsed.length > 6) reasons.push("形: factsUsed は1〜6件");
    if (x.local !== undefined && typeof x.local !== "boolean") reasons.push("形: local は true / false");
    if (reasons.length > 0) {
      rejected.push({ title: title || undefined, slug: slug || undefined, reasons });
      continue;
    }

    // ── slug・カテゴリ・リンク
    if (RESERVED_SLUGS.has(slug)) reasons.push(`slug「${slug}」は URL の決まりで使えない`);
    if (postSlugs.has(slug) || curatedTopics.some((t) => t.slug === slug) || ctx.auto.some((t) => t.slug === slug) || accepted.some((t) => t.slug === slug)) reasons.push(`slug「${slug}」はすでに使われている`);
    const cat = blogCategories.find((b) => b.slug === category);
    if (!cat) reasons.push(`カテゴリ「${category}」が無い`);
    else if (!cat.pillarLinks.includes(links![0])) reasons.push(`links の先頭がカテゴリの親ページ（${cat.pillarLinks.join(" / ")}）でない`);
    for (const l of links!) if (!linkable.has(l)) reasons.push(`リンクしてよいパスでない「${l}」`);

    // ── 禁止表現（validate.ts の BANNED。切り口は書く人への指示なので「事実シート」という語だけは許す）
    reasons.push(...bannedProblems("title", title), ...bannedProblems("intent", intent), ...bannedProblems("searchIntent", searchIntent), ...bannedProblems("angle", angle, true));

    // ── 根拠：事実シートに一字一句ある文か
    for (const f of factsUsed!) {
      const q = normQuote(f);
      if (q.length < 10) reasons.push(`factsUsed が短すぎる「${f.slice(0, 30)}」`);
      else if (!ctx.quotable.includes(q)) reasons.push(`factsUsed が事実シートに無い「${f.slice(0, 40)}」`);
    }

    const topic: Topic = {
      intent,
      slug,
      title,
      angle,
      category,
      links: links!,
      ...(x.local === true ? { local: true } : {}),
      source: "auto",
      createdAt: ctx.now,
      factsUsed: factsUsed!,
      searchIntent,
    };

    // ── 数値・金額・取り合い・検索意図（人が書いた題材と同じ決まり：topic-check.ts）
    reasons.push(...topicProblems(topic, { published: ctx.existing, factIndex: ctx.factIndex, yen: ctx.yen }));
    reasons.push(...numberProblems(intent, ctx).map((p) => `intent: ${p}`));

    // ── 近さ：題名（Dice）・検索語（Dice）・切り口（8文字シングル）を、既存の記事・人が書いた題材・自動の題材・同じ回の候補と比べる
    const others: Topic[] = [...curatedTopics, ...ctx.auto, ...accepted];
    const titleHit = [...ctx.existing.map((p) => p.title), ...others.map((t) => t.title)].map((t) => ({ t, s: similarity(title, t) })).sort((a, b) => b.s - a.s)[0];
    if (titleHit && titleHit.s >= TITLE_NEAR) reasons.push(`題名が近い（${titleHit.s.toFixed(2)}）「${titleHit.t}」`);
    const intentHit = others.map((t) => ({ t: t.intent, s: similarity(intent, t.intent) })).sort((a, b) => b.s - a.s)[0];
    if (intentHit && intentHit.s >= INTENT_NEAR) reasons.push(`検索語が題材と近い（${intentHit.s.toFixed(2)}）「${intentHit.t}」`);
    const angleHit = others.map((t) => ({ t: t.slug, s: shingleOverlap(angle, t.angle) })).sort((a, b) => b.s - a.s)[0];
    if (angleHit && angleHit.s >= ANGLE_NEAR) reasons.push(`切り口が題材「${angleHit.t}」と近い（${angleHit.s.toFixed(2)}）`);
    const bodyHit = ctx.existing.map((p) => ({ t: p.slug, s: shingleOverlap(angle, p.body) })).sort((a, b) => b.s - a.s)[0];
    if (bodyHit && bodyHit.s >= ANGLE_BODY_NEAR) reasons.push(`切り口が記事「${bodyHit.t}」の本文と近い（${bodyHit.s.toFixed(2)}）`);

    // 季節の守り：題名と検索語の季節が、この題材が記事になりそうな月に合わなければ落とす
    if (ctx.today) {
      const s = topicSeason({ title, intent });
      if (!fitsUseWindow(s.months, ctx.today, ctx.win)) {
        const w = windowMonths(ctx.today, ctx.win);
        reasons.push(`季節が合わない（${s.words.join("・")}：${s.months.join("・")}月。この題材は${w[0]}月〜${w[w.length - 1]}月ごろに記事になる）`);
      }
    }

    if (reasons.length > 0) rejected.push({ title, slug, reasons: [...new Set(reasons)] });
    else accepted.push(topic);
  }
  return { accepted, rejected };
}

// ─────────────────────────────────────────────────────────────── 足す（鍵・呼び出し・検査・保存）

export interface ReplenishResult {
  status: "added" | "skipped" | "failed";
  reason: string;
  /** 書ける題材の数（足す前・足したあと。人が書いた題材＋自動の題材） */
  before: number;
  after: number;
  added: { slug: string; title: string; category: string }[];
  rejected: RejectedTopic[];
  /** 呼び出しごと：実際に答えたモデル・頼んだ候補の数（asked）・止まった理由・トークン数・返ってきた候補の数・合格の数・失敗の理由 */
  calls: { seconds: number; model?: string; asked?: number; stopReason?: string | null; stopCategory?: string | null; usage?: TopicUsage; candidates?: number; accepted?: number; error?: string }[];
  /** 題材を考えるモデル（設定。安全網で送り直したときは modelFallback.to が答えた） */
  model: string;
  /** 自動の題材の総数（足したあと） */
  autoTotal: number;
  /** 安全網：新しいモデルへの要求が断られ、前のモデル・前の要求の形で送り直したとき */
  modelFallback?: ModelFallback;
  /** API の利用上限で止めた（送り直さず、次の呼び出しもしない。理由は「api-usage-limit：…」） */
  usageLimit?: boolean;
}

/**
 * 題材の呼び出しの、役割ごとの使った量と費用（Logs の blog.topics.result・記録の roles）。
 * calls[].usage の input はキャッシュを含む合計なので、キャッシュの分を引いて数える
 */
export function topicsRoles(result: Pick<ReplenishResult, "calls" | "model">, meter = new UsageMeter()): { roles: Partial<Record<Role, RoleUsage>>; cost: number } {
  for (const c of result.calls) {
    if (!c.usage) continue;
    const cc = c.usage.cacheCreation ?? 0;
    const cr = c.usage.cacheRead ?? 0;
    meter.add("topics", c.model ?? result.model, { input_tokens: Math.max(0, c.usage.input - cc - cr), output_tokens: c.usage.output, cache_creation_input_tokens: cc, cache_read_input_tokens: cr });
  }
  return { roles: meter.roles, cost: meter.total };
}

/** 呼び出しごとのトークン数の合計（実行の記録の usageTotal。キャッシュの書き込み・読み込みの内訳も） */
export function sumTopicUsage(calls: ReplenishResult["calls"]): Required<TopicUsage> {
  return calls.reduce(
    (s, c) => ({
      input: s.input + (c.usage?.input ?? 0),
      output: s.output + (c.usage?.output ?? 0),
      cacheCreation: s.cacheCreation + (c.usage?.cacheCreation ?? 0),
      cacheRead: s.cacheRead + (c.usage?.cacheRead ?? 0),
    }),
    { input: 0, output: 0, cacheCreation: 0, cacheRead: 0 },
  );
}

export interface ReplenishOptions {
  ops: BlobOps;
  /** 公開済みの記事（content/blog ＋ Vercel Blob） */
  existing: ExistingPost[];
  /** 最近、検査に通らなかった題材（slug）。同じ題材を出させない */
  recentFailed?: readonly string[];
  /** 呼び出しの回数の上限（題材の回は2、記事の回の中では1） */
  maxCalls: number;
  /** 書ける題材がこの数になるまで足す */
  target?: number;
  /** この時刻（Date.now() と同じ単位）までに終える */
  deadlineAt: number;
  /** 試験用：作り物の呼び出し */
  call?: TopicCall;
  /** 題材を考えるモデル（既定は topicsModel()＝ANTHROPIC_TOPICS_MODEL、無ければ claude-haiku-5-5） */
  model?: string;
  /** 試験用：事実シート（既定は docs/VERIFIED_FACTS.md） */
  facts?: string;
  log?: (msg: string) => void;
}

export async function replenishTopics(opts: ReplenishOptions): Promise<ReplenishResult> {
  const log = opts.log ?? (() => {});
  const model = (opts.model ?? "").trim() || topicsModel();
  const target = opts.target ?? MIN_UNUSED_TOPICS;
  const result: ReplenishResult = { status: "skipped", reason: "", before: 0, after: 0, added: [], rejected: [], calls: [], model, autoTotal: 0 };

  const lock = await takeBlobLock(opts.ops, TOPICS_LOCK_PATH, randomUUID(), "ほかの実行が題材を足しています");
  if (!lock.ok) return { ...result, reason: lock.reason };
  if (lock.reused) log("題材の鍵：15分より古い鍵（止まった実行の残り）を引き継ぎました");
  try {
    let state = await readAutoTopicsState(opts.ops);
    result.before = selectableTopics(opts.existing, state.topics).length;
    result.after = result.before;
    result.autoTotal = state.topics.length;
    if (result.before >= target) return { ...result, reason: `書ける題材が ${result.before} 本あるため、足しません（${target} 本を切ったら足す）` };

    /** 題材が記事になりそうな期間：今日選べる題材の数（1日1本）日後から、さらに45日 */
    const win = { from: result.before, to: result.before + 45 };
    const facts = opts.facts ?? loadFacts();
    const quotable = quotableFacts(facts);
    const factIndex = buildFactIndex(facts);
    const yen = allowedYenAmounts();
    const allowedPaths = allowedInternalPaths(opts.existing);
    const system = buildSystemPrompt(facts);
    const call = opts.call ?? anthropicTopicCall();
    const today = todayJst();
    const added: Topic[] = [];
    let longest = 0;
    /** 1回の呼び出しで頼む候補の数（出力の上限に達したら半分にする） */
    let count = CANDIDATES_PER_CALL;
    /** 通常の呼び出しの回数（maxCalls まで） */
    let regular = 0;
    /** 出力の上限に達したときの、候補を半分にした呼び直し（1回だけ。maxCalls には数えない） */
    let halved = false;
    let retryNow = false;

    while (retryNow || regular < opts.maxCalls) {
      const isRetry = retryNow;
      retryNow = false;
      const remaining = opts.deadlineAt - Date.now();
      if (remaining < MIN_CALL_MS) {
        log(`題材：残り時間が足りないため、呼び出しません（残り ${Math.round(remaining / 1000)} 秒）`);
        break;
      }
      if (!isRetry && regular > 0 && Date.now() + 1.3 * longest + 30_000 > opts.deadlineAt) {
        log("題材：もう1回呼び出す時間が無いため、ここで終えます");
        break;
      }
      if (!isRetry) regular += 1;
      const n = result.calls.length + 1;
      const user = buildTopicPrompt({ existing: opts.existing, auto: [...state.topics, ...added], recentFailed: opts.recentFailed ?? [], today, count, allowedPaths, win });
      const startedAt = Date.now();
      let res: TopicCallResult;
      try {
        res = await call({ system, user, model, maxTokens: TOPICS_MAX_TOKENS, timeoutMs: Math.min(CALL_TIMEOUT_MS, remaining - 5_000), step: `topics-call-${n}` });
      } catch (e) {
        const fallback = (e as { modelFallback?: ModelFallback } | null)?.modelFallback;
        if (fallback) result.modelFallback ??= fallback;
        const error = String((e as Error)?.message ?? e).slice(0, 300);
        result.calls.push({ seconds: Math.round((Date.now() - startedAt) / 1000), ...(fallback ? { model: fallback.to } : {}), asked: count, error });
        log(`題材：呼び出し${n}が失敗しました（${error}）`);
        longest = Math.max(longest, Date.now() - startedAt);
        // API の利用上限：次の呼び出しもしない（その回を止める）
        if (e instanceof UsageLimitError) {
          result.usageLimit = true;
          break;
        }
        continue;
      }
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      longest = Math.max(longest, Date.now() - startedAt);
      if (res.modelFallback && !result.modelFallback) {
        result.modelFallback = res.modelFallback;
        log(`題材：${res.modelFallback.from} が要求を受け付けなかったため（${res.modelFallback.status}）、前の ${res.modelFallback.to} で送り直しました（${res.modelFallback.message.slice(0, 160)}）`);
      }
      const entry = { seconds, model: res.model ?? model, asked: count, stopReason: res.stopReason, usage: res.usage };
      const spent = res.usage ? `・入力 ${res.usage.input.toLocaleString("en-US")}${cacheNote(res.usage.cacheCreation, res.usage.cacheRead)} / 出力 ${res.usage.output.toLocaleString("en-US")} トークン` : "";
      // 答えを最後まで書き終えた返答（end_turn）だけを使う。拒否・出力の上限・途中で止まった返答は、その呼び出しを失敗にする（候補を読まない・保存しない）
      if (res.stopReason === "refusal") {
        result.calls.push({ ...entry, stopCategory: res.stopCategory ?? null, error: `モデルが題材の提案を拒否しました（${res.stopCategory ?? "分類なし"}）` });
        log(`題材：呼び出し${n}：モデルが提案を拒否しました（${res.stopCategory ?? "分類なし"}${spent}）`);
        break;
      }
      if (res.stopReason === "max_tokens") {
        result.calls.push({ ...entry, error: `出力の上限に達したため、この呼び出しの候補は使いません（候補 ${count} 件を頼んだ）` });
        log(`題材：呼び出し${n}（${entry.model}・${seconds}秒${spent}）：出力の上限に達しました（候補 ${count} 件）`);
        if (!halved) {
          halved = true;
          count = Math.max(1, Math.ceil(count / 2));
          retryNow = true;
          log(`題材：候補を ${count} 件にして、1回だけ呼び直します`);
        }
        continue;
      }
      if (res.stopReason !== "end_turn") {
        result.calls.push({ ...entry, error: `返答が途中で止まりました（${res.stopReason ?? "理由なし"}）` });
        log(`題材：呼び出し${n}：返答が途中で止まりました（${res.stopReason ?? "理由なし"}）`);
        continue;
      }
      let candidates: unknown[];
      try {
        candidates = parseCandidates(res.text);
      } catch (e) {
        const error = `JSONの解析に失敗: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
        result.calls.push({ ...entry, error });
        log(`題材：呼び出し${n}：${error}`);
        continue;
      }
      const v = validateCandidates(candidates, { existing: opts.existing, auto: [...state.topics, ...added], quotable, factIndex, yen, allowedPaths, now: new Date().toISOString(), today, win });
      added.push(...v.accepted);
      result.rejected.push(...v.rejected);
      result.calls.push({ ...entry, candidates: candidates.length, accepted: v.accepted.length });
      log(`題材：呼び出し${n}（${entry.model}・${seconds}秒${spent}）：候補 ${candidates.length} 件 → 合格 ${v.accepted.length} 件`);
      if (selectableTopics(opts.existing, [...state.topics, ...added]).length >= target) break;
    }

    if (added.length > 0) {
      // 鍵を持っている間だけ書く。ほかが鍵なしで書き換えていた（ETag が違う）ときは、読み直して合わせ、もう一度だけ書く
      let toAdd = added;
      let ok = await writeState(opts.ops, state, toAdd);
      if (!ok) {
        state = await readAutoTopicsState(opts.ops);
        toAdd = added.filter((t) => !state.topics.some((s) => s.slug === t.slug));
        ok = await writeState(opts.ops, state, toAdd);
        if (!ok) throw new Error(`${TOPICS_STATE_PATH} を書き換えられませんでした（ほかの書き換えと重なった）`);
      }
      const all = [...state.topics, ...toAdd];
      result.added = toAdd.map((t) => ({ slug: t.slug, title: t.title, category: t.category }));
      result.autoTotal = all.length;
      result.after = selectableTopics(opts.existing, all).length;
      return { ...result, status: "added", reason: `題材を ${toAdd.length} 本足しました（書ける題材 ${result.before} → ${result.after} 本）` };
    }
    if (result.usageLimit) return { ...result, status: "failed", reason: `api-usage-limit：API の利用上限に達したため、題材を足せませんでした（送り直さず、次の呼び出しもしていません）` };
    const why = result.calls.length === 0 ? "呼び出す時間がありませんでした" : result.calls.every((c) => c.error) ? "呼び出しがすべて失敗しました" : "候補がすべて検査で落ちました";
    return { ...result, status: "failed", reason: `題材を足せませんでした（${why}）` };
  } finally {
    await opts.ops.remove(TOPICS_LOCK_PATH).catch((e) => console.warn("[blog] 題材の鍵を消せませんでした（15分たつと、次の実行が古い鍵として引き継ぎます）", e));
  }
}
