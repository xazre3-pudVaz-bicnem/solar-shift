import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { topics as curatedTopics, type Topic } from "./topics";
import { allowedInternalPaths, buildSystemPrompt, unusedTopics, todayJst, DEFAULT_MODEL } from "./generate";
import { BANNED, similarity, shingleOverlap, type ExistingPost } from "./validate";
import { buildFactIndex, type FactIndex } from "./claims";
import { loadFacts, allowedYenAmounts } from "./facts";
import { INTENT_NEAR, numberProblems, topicProblems } from "./topic-check";
import { takeBlobLock } from "./store";
import { SEO_MAP } from "../seo-map";
import { findPageLabel } from "../page-labels";
import { blogCategories } from "../../data/blog-categories";
import { guides } from "../../data/guides";
import { TOPICS_LOCK_PATH, TOPICS_STATE_PATH, type BlobOps } from "../blog-blob";

/**
 * 題材が尽きないようにする（2026-12-07 から。依頼者の方針「人が題材を足さなくても、すべて完全に自動で投稿されるように」）。
 *
 *   1. 考える   … 記事を書くのと同じモデル・同じ指示（事実シートつきの buildSystemPrompt）で、題材の候補を16件、JSON で出させる。
 *                  渡すもの：事実シート・人が書いた題材と自動の題材・既存の記事（題名・slug・検索語）・最近落ちた題材・
 *                  キーワードの受け持ち表（固定ページが受け持つ検索語）・カテゴリと親ページ・リンクしてよいパス・今日の日付と季節
 *   2. 確かめる … 機械の検査（validateCandidates）。落ちた候補は理由つきで実行の記録に残す（保存しない）
 *                  形・slug（英小文字・数字・ハイフン、使われていない）・カテゴリ・links（親ページが先頭）・禁止表現（validate.ts の BANNED）・
 *                  factsUsed が事実シートに一字一句ある（施工事例・「書かないこと」の節は除く）・数値と金額は事実シートにあるものだけ（topic-check.ts）・
 *                  固定ページと取り合わない・題名・検索語・切り口が既存の記事・題材と近くない（下の基準。2026-12-07 に、人が書いた題名・切り口で測った）
 *   3. 足す     … Vercel Blob の blog/state/topics-auto.json に足す（消さない）。書き換えるのは鍵 blog/locks/topics.json を持っている間だけ
 *                  （無いときだけ作る・15分より古い鍵は ETag で引き継ぐ・どの結果でも消す。その日の鍵と同じ決まり：store.ts の takeBlobLock）
 *
 * いつ：毎朝の題材の回（/api/cron/generate-post?slot=topics）で、書ける題材が30本を切っていたら足す（呼び出しは2回まで）。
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
/** 題材の候補の出力の上限（思考も出力に数えられる）。大きいのでストリーミングで受け取る */
const TOPICS_MAX_TOKENS = 32000;
/**
 * 題材を考える呼び出しの effort（考える量）。Claude 5 系は既定で考え、その量も出力の上限に数えられる。
 * 2026-12-07 の最初の本番の実行で、既定（Sonnet 5.5 は high）のままだと、1回目は出力 26,384 トークン（上限の8割）、
 * 2回目は考えるだけで上限 32,000 に達して候補が1件も出なかった → medium にする（候補は機械の検査で選ぶので、深く考えさせる必要が薄い）。
 * 記事を書く・読み直す呼び出しの設定は変えない
 */
export const TOPICS_EFFORT = "medium" as const;
/** effort を渡してよいモデル（Claude 5 系。ほかのモデルに変えたときは渡さず、モデルの既定のまま） */
export const supportsEffort = (model: string) => /^claude-(sonnet|opus|haiku)-5/.test(model);
/** 1回の呼び出しの上限（これを過ぎたら打ち切る） */
const CALL_TIMEOUT_MS = 300_000;
/** 残り時間がこれより短ければ、呼び出さない */
const MIN_CALL_MS = 90_000;
/** URL に使えない slug（/blog/category/…・/blog/page/… と重なる） */
const RESERVED_SLUGS = new Set(["category", "page"]);
/** factsUsed に使えない節（記事に書けない内容） */
const FORBIDDEN_SECTION = /施工事例|数値を書かないこと|絶対に書かないこと/;

export type RejectedTopic = { title?: string; slug?: string; reasons: string[] };

export interface TopicCallResult {
  text: string;
  stopReason: string | null;
  usage?: { input: number; output: number };
}
/** 題材を考えるモデルの呼び出し（本物は anthropicTopicCall。試験では作り物を渡す） */
export type TopicCall = (req: { system: string; user: string; model: string; maxTokens: number; timeoutMs: number }) => Promise<TopicCallResult>;

/** 記事を書くのと同じクライアント・モデル（effort だけ TOPICS_EFFORT）。ストリーミングで受け取り、時間が来たら打ち切る */
export function anthropicTopicCall(apiKey?: string): TopicCall {
  const client = new Anthropic({ apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY });
  return async ({ system, user, model, maxTokens, timeoutMs }) => {
    // 事実シートを含む system は、記事を書く呼び出しと同じ文なので、キャッシュさせる（記事の回の中で足したときに、続く執筆が安くなる）
    const stream = client.messages.stream({
      model,
      max_tokens: maxTokens,
      ...(supportsEffort(model) ? { output_config: { effort: TOPICS_EFFORT } } : {}),
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
    });
    const timer = setTimeout(() => stream.abort(), Math.max(0, timeoutMs));
    try {
      const msg = await stream.finalMessage();
      return {
        text: msg.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join(""),
        stopReason: msg.stop_reason,
        usage: {
          input: msg.usage.input_tokens + (msg.usage.cache_creation_input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0),
          output: msg.usage.output_tokens,
        },
      };
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) throw new Error(`題材を考える呼び出しが ${Math.round(timeoutMs / 1000)} 秒で終わらなかったため、打ち切りました`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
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

export function buildTopicPrompt(ctx: { existing: ExistingPost[]; auto: readonly Topic[]; recentFailed: readonly string[]; today: string; count: number; allowedPaths: Set<string> }): string {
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

/** 事実シートの文の比べ方：全角・半角をそろえ、空白・かぎかっこ・先頭の「- 」・末尾の「。」を除く */
export function normQuote(s: string): string {
  return String(s)
    .normalize("NFKC")
    .replace(/^[-・*\s]+/, "")
    .replace(/[\s「」『』"'“”]/g, "")
    .replace(/。$/, "");
}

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
  calls: { seconds: number; stopReason?: string | null; usage?: { input: number; output: number }; candidates?: number; accepted?: number; error?: string }[];
  model: string;
  /** 自動の題材の総数（足したあと） */
  autoTotal: number;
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
  model?: string;
  /** 試験用：事実シート（既定は docs/VERIFIED_FACTS.md） */
  facts?: string;
  log?: (msg: string) => void;
}

export async function replenishTopics(opts: ReplenishOptions): Promise<ReplenishResult> {
  const log = opts.log ?? (() => {});
  const model = (opts.model ?? process.env.ANTHROPIC_MODEL ?? "").trim() || DEFAULT_MODEL;
  const target = opts.target ?? MIN_UNUSED_TOPICS;
  const result: ReplenishResult = { status: "skipped", reason: "", before: 0, after: 0, added: [], rejected: [], calls: [], model, autoTotal: 0 };

  const lock = await takeBlobLock(opts.ops, TOPICS_LOCK_PATH, randomUUID(), "ほかの実行が題材を足しています");
  if (!lock.ok) return { ...result, reason: lock.reason };
  if (lock.reused) log("題材の鍵：15分より古い鍵（止まった実行の残り）を引き継ぎました");
  try {
    let state = await readAutoTopicsState(opts.ops);
    result.before = unusedTopics(opts.existing, state.topics).length;
    result.after = result.before;
    result.autoTotal = state.topics.length;
    if (result.before >= target) return { ...result, reason: `書ける題材が ${result.before} 本あるため、足しません（${target} 本を切ったら足す）` };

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

    for (let i = 0; i < opts.maxCalls; i += 1) {
      const remaining = opts.deadlineAt - Date.now();
      if (remaining < MIN_CALL_MS) {
        log(`題材：残り時間が足りないため、呼び出しません（残り ${Math.round(remaining / 1000)} 秒）`);
        break;
      }
      if (i > 0 && Date.now() + 1.3 * longest + 30_000 > opts.deadlineAt) {
        log("題材：もう1回呼び出す時間が無いため、ここで終えます");
        break;
      }
      const user = buildTopicPrompt({ existing: opts.existing, auto: [...state.topics, ...added], recentFailed: opts.recentFailed ?? [], today, count: CANDIDATES_PER_CALL, allowedPaths });
      const startedAt = Date.now();
      let res: TopicCallResult;
      try {
        res = await call({ system, user, model, maxTokens: TOPICS_MAX_TOKENS, timeoutMs: Math.min(CALL_TIMEOUT_MS, remaining - 5_000) });
      } catch (e) {
        const error = String((e as Error)?.message ?? e).slice(0, 300);
        result.calls.push({ seconds: Math.round((Date.now() - startedAt) / 1000), error });
        log(`題材：呼び出し${i + 1}が失敗しました（${error}）`);
        longest = Math.max(longest, Date.now() - startedAt);
        continue;
      }
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      longest = Math.max(longest, Date.now() - startedAt);
      if (res.stopReason === "refusal") {
        result.calls.push({ seconds, stopReason: res.stopReason, usage: res.usage, error: "モデルが題材の提案を拒否しました" });
        log("題材：モデルが提案を拒否しました");
        break;
      }
      let candidates: unknown[];
      try {
        candidates = parseCandidates(res.text);
      } catch (e) {
        const error = `JSONの解析に失敗: ${String((e as Error)?.message ?? e).slice(0, 200)}${res.stopReason === "max_tokens" ? "（出力の上限に達した）" : ""}`;
        result.calls.push({ seconds, stopReason: res.stopReason, usage: res.usage, error });
        log(`題材：呼び出し${i + 1}：${error}`);
        continue;
      }
      const v = validateCandidates(candidates, { existing: opts.existing, auto: [...state.topics, ...added], quotable, factIndex, yen, allowedPaths, now: new Date().toISOString() });
      added.push(...v.accepted);
      result.rejected.push(...v.rejected);
      result.calls.push({ seconds, stopReason: res.stopReason, usage: res.usage, candidates: candidates.length, accepted: v.accepted.length });
      log(`題材：呼び出し${i + 1}（${model}・${seconds}秒${res.usage ? `・入力 ${res.usage.input.toLocaleString("en-US")} / 出力 ${res.usage.output.toLocaleString("en-US")} トークン` : ""}）：候補 ${candidates.length} 件 → 合格 ${v.accepted.length} 件`);
      if (unusedTopics(opts.existing, [...state.topics, ...added]).length >= target) break;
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
      result.after = unusedTopics(opts.existing, all).length;
      return { ...result, status: "added", reason: `題材を ${toAdd.length} 本足しました（書ける題材 ${result.before} → ${result.after} 本）` };
    }
    const why = result.calls.length === 0 ? "呼び出す時間がありませんでした" : result.calls.every((c) => c.error) ? "呼び出しがすべて失敗しました" : "候補がすべて検査で落ちました";
    return { ...result, status: "failed", reason: `題材を足せませんでした（${why}）` };
  } finally {
    await opts.ops.remove(TOPICS_LOCK_PATH).catch((e) => console.warn("[blog] 題材の鍵を消せませんでした（15分たつと、次の実行が古い鍵として引き継ぎます）", e));
  }
}
