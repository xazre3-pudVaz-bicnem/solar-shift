import Anthropic from "@anthropic-ai/sdk";
import { topics, type Topic } from "./topics";
import { loadFacts, allowedSourceUrls } from "./facts";
import { validate, similarity, countChars, MIN_BODY_CHARS, type GeneratedArticle, type ExistingPost } from "./validate";
import { buildFactIndex, compactClaims, sourceTypeOf, type Claim, type FactIndex } from "./claims";
import { selectFacts } from "./fact-subset";
import { formatQuality } from "./score";
import { findCannibalPage } from "../seo-map";
import { formatDateJa } from "../seo";
import { todayFacts } from "../today-facts";
import { findPageLabel } from "../page-labels";
import { blogCategories } from "../../data/blog-categories";
import { guides } from "../../data/guides";
import { STATIC_ROUTES } from "../routes";
import { areasWithPage } from "../../data/areas";
import { sources as sourceRegistry } from "../../data/sources";
import { seasonOf, inSeason } from "./season-guard";
import { UsageMeter, rejectedRequest, rethrowUsageLimit, supportsAdaptive, type ApiUsage, type ModelFallback } from "./usage";
import { SUBSIDY_INFO_DATE } from "../../data/subsidies";

/**
 * ブログ記事の自動生成（共通コア）。
 * - app/api/cron/generate-post/route.ts（Vercel Cron。2026-12-07 から本番。記事は Vercel Blob に置く）と
 *   scripts/generate-blog-post.ts（ローカル／GitHub Actions。2026-12-05 までの本番。いまは手で動かすときだけ）の両方から使う。
 * - モデルは ANTHROPIC_DRAFT_MODEL（最初の原稿）・ANTHROPIC_MODEL（書き直し）・ANTHROPIC_REVIEW_MODEL（読み直す）で差し替え可能。
 * - 2026-12-09 から（依頼者「opus5.5で費用がかさみすぎ　考えて」）：定時の仕事に Opus を使わない。
 *   最初の原稿は Haiku 5.5、機械の検査か読み直しで1回でも落ちたあとの書き直しは Sonnet 5.5（12/8 までと同じ要求の形）、読み直しは Sonnet 5.5。
 *   API の利用上限（usage limits・credit balance）に当たったら、送り直さずにその回を止める（usage.ts の UsageLimitError）
 * - 2026-12-10 から（依頼者「なるべくクオリティを落とさずに」安く）：事実シートは、題材に関係する節だけを渡す（fact-subset.ts）。
 *   最初の原稿・書き直し・読み直し・機械の検査は、同じ1つの部分集合を使う。部分集合の外の事実は根拠にならない（検査は緩めない）。
 *   モデル・指示・合格の線・試行の回数は変えていない
 *
 * 流れ：生成 → 品質チェック → 合格したものだけ公開
 *   1. 書く        … 事実シート（docs/VERIFIED_FACTS.md のうち、題材に関係する節）だけを根拠に、記事を JSON で書かせる
 *   2. 機械の検査  … validate.ts。数値と出典の突き合わせ、カニバリ、薄い記事、焼き直し、禁止表現
 *   3. 読み直し    … 別の呼び出しで、数値以外の主張（制度・手続き・機器の説明）が事実シートに
 *                    書かれているかを1つずつ確かめる（reviewArticle）
 *   4. 公開        … 2 と 3 の両方に通ったものだけを保存する。通らなければ、その日は公開しない
 *
 * 「毎日1本を必ず出す」仕組みではない。毎日生成を試み、基準を満たしたときだけ公開する。
 */

/**
 * 書き直すモデルの既定値（ANTHROPIC_MODEL で変えられる）。その記事が機械の検査か読み直しで1回でも落ちたあとの書き直しは、すべてこのモデル。
 * 要求の形は 2026-12-08 まで記事を書いていたときと同じ（max_tokens 32,000・thinking と effort の指定なし＝モデルの既定・事実シートにキャッシュの印。
 * 2026-12-10 から、会話の最後の user の発言にもキャッシュの印＝markLastUserTurn）。
 * 同じ題材・同じ読み直しで、実際のモデルを比べて決めた（2026-10-02）。
 *   claude-haiku-4-5  … 5回書き直しても通らなかった（3回試して3回とも）。誤字（「葛飺区」「急わせる」）と、
 *                        事実シートに無い補足が毎回入り、読み直しで8件前後の指摘が入れ替わるだけだった
 *   claude-sonnet-5-5 … 読み直しの指摘は毎回1件で、4回目に合格。記事を読んでも、根拠と出どころが揃っていた
 * そのため、最初の原稿だけを安い Haiku 5.5 にし、1回でも落ちたら通る記事を書ける Sonnet 5.5 で直す（2026-12-09 から）。
 */
export const DEFAULT_MODEL = "claude-sonnet-5-5";
/**
 * 最初の原稿（試行1）を書くモデルの既定値（ANTHROPIC_DRAFT_MODEL で変えられる。2026-12-09 から。それまでは DEFAULT_MODEL）。
 * 考える（adaptive）・effort high・max_tokens 64,000・ストリーミング。fallbacks は送らない（Haiku 5.5 には無く 400）。
 * キャッシュの印も付けない（同じ実行の中で、同じ Haiku が5分以内に同じ前半を読み直すことがほとんど無い。書き込みの 1.25 倍が無駄になる）。
 * 依頼が受け付けられなかったとき（400 invalid_request_error・404 not_found_error）は、1回だけ DEFAULT_MODEL の書き直しの形で書く（安全網）。
 * 入力が 100K トークンを超える見込みのとき（Haiku 5.5 は 5 倍の料金）は、はじめから DEFAULT_MODEL で書く（DRAFT_PROMPT_TOKEN_LIMIT）
 */
export const DEFAULT_DRAFT_MODEL = "claude-haiku-5-5";
export const DRAFT_MAX_TOKENS = 64000;
export const DRAFT_EFFORT = "high" as const;
/**
 * 最初の原稿の入力（system＋user）が、この見込みのトークン数を超えたら Haiku 5.5 を使わない（100K 超は料金が5倍）。
 * 見込みは文字数 × 1.0（2026-12-08 の実測：事実シートを含む system 61,794 字 ≒ 54,286 トークン＝1字あたり約 0.88。余裕を見て 1.0）
 */
export const DRAFT_PROMPT_TOKEN_LIMIT = 100_000;
const estimateTokens = (text: string) => Math.ceil(text.length * 1.0);
/** 最初の原稿を draftModel で書いてよいか（Haiku は、入力の見込みが DRAFT_PROMPT_TOKEN_LIMIT 以下のときだけ） */
export function draftFits(prompt: string, draftModel: string): boolean {
  return !/^claude-haiku/.test(draftModel) || estimateTokens(prompt) <= DRAFT_PROMPT_TOKEN_LIMIT;
}
/**
 * 公開前の読み直しに使うモデルの既定値（ANTHROPIC_REVIEW_MODEL で変えられる）。2026-12-09 から claude-sonnet-5-5（それまで claude-opus-5-5）。
 * 指示・合格の線・回数は Opus のときと同じ。考える（adaptive）・effort high（Opus では指定なし）・max_tokens 32,000・ストリーミング。
 * 書くモデルと同じ軽いモデル（Haiku）で読み直すと、根拠のない理由づけや、対応エリアを広げた書き方を見逃した（実際に試して分かった）。
 * 依頼が受け付けられなかったとき（400・404）だけ、REVIEW_FALLBACK_MODEL で1回読み直す（Opus には行かない）
 */
export const DEFAULT_REVIEW_MODEL = "claude-sonnet-5-5";
export const REVIEW_EFFORT = "high" as const;
/** 読み直しの安全網（同じ要求の形。Sonnet 5 は adaptive・effort を受け付ける） */
export const REVIEW_FALLBACK_MODEL = "claude-sonnet-5";
/** 品質ゲートの版。検査の内容を変えたら上げる（記事の frontmatter に残る） */
export const QUALITY_GATE_VERSION = 6;
const HISTORY_SIZE = 40;
/**
 * 書き直しの回数の上限。実際のモデルで試したところ、1回目は機械の検査、2〜3回目は読み直しで落ち、
 * 指摘の数は回を追うごとに減った。4回目で合格した回があったので、余裕を見て5回目まで認める。
 */
const MAX_ATTEMPTS = 5;

export interface GenerateResult {
  status: "generated" | "skipped";
  reason?: string;
  /**
   * 公開しなかった理由の種類（skipped のとき）。
   * no-topic は、人が手を入れる（題材を足すか、自動投稿を止める）まで毎日同じになる。呼び出し側はこれを失敗として知らせる
   */
  code?: "no-topic" | "quality" | "timeout" | "review-incomplete" | "refusal" | "facts-missing";
  topic?: Topic;
  filename?: string;
  slug?: string;
  markdown?: string;
  errors?: string[];
  attempts: number;
  /** 書き直しのモデル（最初の原稿は draftModel） */
  model: string;
  /** 最初の原稿のモデル（2026-12-09 から） */
  draftModel?: string;
  /** 公開しなかったとき：読み直しまで進んだ最後の原稿（保存はしない。試すときに、何が落とされたのかを読むため） */
  draft?: string;
  /** 依頼が受け付けられず、安全網のモデルで1回送り直した最初の記録 */
  modelFallback?: ModelFallback;
}

/**
 * 入力のうち、キャッシュに書き込んだ／キャッシュから読んだトークン数の書き方（ログ＝実行の記録に残す。費用の見当をつけるため）。
 * 事実シートを含む system は、書き直す・読み直す・題材を考える呼び出しのどれもキャッシュさせている
 * （同じ記事の2回目からは読み込みで安い。2026-12-10 から、記事を書く・読み直す呼び出しの事実シートは題材ごとの部分集合）
 */
export function cacheNote(write?: number | null, read?: number | null): string {
  const w = write ?? 0;
  const r = read ?? 0;
  return w > 0 || r > 0 ? `（うちキャッシュ 書き込み ${w.toLocaleString("en-US")}・読み込み ${r.toLocaleString("en-US")}）` : "";
}

/**
 * 会話の最後の user の発言に、キャッシュの印を付けた写しを返す（messages そのものは変えない。印は最後の1か所だけ）。
 * 書き直しは、依頼・前の原稿・指摘を毎回送り直すので、次の書き直しがその前半をキャッシュから読めるようにする（2026-12-10 から）。
 * 前の要求で付けた位置は、次の要求では印が無くても、さかのぼって読める（印は system と合わせて2か所。上限は4か所）
 */
export function markLastUserTurn(messages: readonly Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  const last = messages.length - 1;
  return messages.map((m, i) => {
    if (i !== last || m.role !== "user" || typeof m.content !== "string") return m;
    return { role: "user", content: [{ type: "text", text: m.content, cache_control: { type: "ephemeral" } }] };
  });
}

/** 日本時間の今日（YYYY-MM-DD） */
export function todayJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function slugFromIntent(intent: string, category: string): string {
  let h = 0;
  for (let i = 0; i < intent.length; i += 1) h = (h * 31 + intent.charCodeAt(i)) >>> 0;
  return `${category}-${h.toString(36)}`;
}

function escapeYaml(s: string): string {
  return String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ");
}

/**
 * まだ書いていないトピックを1つ選ぶ（日付で決定的に）。
 * - 既存記事と検索意図・タイトルが近いものは選ばない
 * - 固定ページとカニバリするものは選ばない（lib/seo-map.ts）
 * - 葛飾区に固有の題材（local: true）を先に使う
 */
/**
 * 既存の記事と検索意図・題名が近いために、新しく書かない題材（まだ同じ slug の記事は無いもの）。
 * 新しい記事を足すのではなく、当たった既存記事を直す候補として扱う。
 */
export function updateCandidates(existing: ExistingPost[]): { topic: Topic; post: ExistingPost }[] {
  const out: { topic: Topic; post: ExistingPost }[] = [];
  for (const t of topics) {
    if (existing.some((p) => p.slug === t.slug)) continue;
    const post = existing.find((p) => (p.intent && similarity(p.intent, t.intent) > 0.7) || similarity(p.title, t.title) > 0.55);
    if (post) out.push({ topic: t, post });
  }
  return out;
}

/** 既存の記事と検索意図・題名が近い、または固定ページとカニバリする題材か（＝もう書かない） */
function isUsed(t: Topic, existing: ExistingPost[], usedIntents: string[]): boolean {
  return usedIntents.some((u) => similarity(u, t.intent) > 0.7) || existing.some((p) => similarity(p.title, t.title) > 0.55) || Boolean(findCannibalPage(t.intent));
}

/** 自動の題材を、足した日時の古い順に（同じ日時なら、ファイルの中の順） */
export function oldestFirst(auto: readonly Topic[]): Topic[] {
  return auto
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (a.t.createdAt ?? "").localeCompare(b.t.createdAt ?? "") || a.i - b.i)
    .map(({ t }) => t);
}

/**
 * まだ書いていない題材（既存の記事と検索意図・題名が近いもの、固定ページとカニバリするものを除く）。
 * 人が書いた題材（topics.ts）が先、そのあとに自動の題材（auto。Vercel Blob の blog/state/topics-auto.json）を古い順に。
 * 自動の題材は、同じ slug の記事があるものも除く
 */
export function unusedTopics(existing: ExistingPost[], auto: readonly Topic[] = []): Topic[] {
  const usedIntents = existing.map((p) => p.intent).filter(Boolean);
  return [...topics.filter((t) => !isUsed(t, existing, usedIntents)), ...unusedAutoTopics(existing, auto)];
}

/** まだ書いていない自動の題材（古い順） */
function unusedAutoTopics(existing: ExistingPost[], auto: readonly Topic[]): Topic[] {
  const usedIntents = existing.map((p) => p.intent).filter(Boolean);
  const slugs = new Set([...existing.map((p) => p.slug), ...topics.map((t) => t.slug)]);
  return oldestFirst(auto).filter((t) => !slugs.has(t.slug) && !isUsed(t, existing, usedIntents));
}

/**
 * 季節の守り（2026-12-07 第4回）：題材の題名と検索語から季節を読み、その日に選んでよいかを返す。
 * 季節の言葉が無い題材はいつでも選べる。選ばない題材は「使わない」ことにはせず、季節が来たら（14日前から）選ぶ。
 * サイト固有の語：地名・店名に季節の字を含むものは SITE_SEASON_NEUTRAL に入れる。
 * このサイトに固定の語は無い（SOLAR SHIFT・葛飾区・補助金・太陽光・蓄電池は季節語でない）。季節に結びつく事業語の追加は、依頼者の判断に回す
 */
const SITE_SEASON_NEUTRAL: readonly string[] = [];
export function topicSeason(t: Pick<Topic, "title" | "intent">) {
  return seasonOf(`${t.title} ${t.intent}`, { extraNeutral: SITE_SEASON_NEUTRAL });
}
export function topicInSeason(t: Pick<Topic, "title" | "intent">, dateJst: string = todayJst()): boolean {
  return inSeason(topicSeason(t).months, dateJst, 14);
}
/** その日に選べる、まだ書いていない題材（補充するかの数え方はこれ） */
export function selectableTopics(existing: ExistingPost[], auto: readonly Topic[] = [], dateJst: string = todayJst()): Topic[] {
  return unusedTopics(existing, auto).filter((t) => topicInSeason(t, dateJst));
}
/** まだ書いていないが、季節が合わないためその日は選ばない題材（記録用） */
export function seasonDeferredTopics(existing: ExistingPost[], auto: readonly Topic[] = [], dateJst: string = todayJst()): Topic[] {
  return unusedTopics(existing, auto).filter((t) => !topicInSeason(t, dateJst));
}

/**
 * 次に書く題材。人が書いた題材（topics.ts）を先に、今までどおりの順（葛飾区に固有の題材 → 直近2本と違うカテゴリ → 日付で決定的に）で選ぶ。
 * 使い切ったら、自動の題材（auto）を古い順に選ぶ。
 * avoid … その日に検査・読み直しで落ちた題材と、同じ実行で試した題材（slug）。同じ日には選び直さない
 * （2026-12-07 の依頼者の方針「落ちた記事は出さず、別の題材で書く」。避けると何も残らなければ null → 呼び出し側が題材を足す）
 */
/**
 * 導入を考えている人の疑問（費用・見積もり・業者選び・蓄電池の後付け・補助金と申請・工事）の題材か。題名と検索語で決める。
 * 2026-12-15 の指示書 §7「顕在顧客向け記事の比率を上げる」。
 */
export function isBuyerIntentTopic(t: Pick<Topic, "title" | "intent">): boolean {
  return /費用|価格|見積|業者|相見積|後付け|増設|補助金|助成|申請|工事|設置|契約/.test(`${t.title} ${t.intent}`);
}

export function pickTopic(existing: ExistingPost[], avoid: readonly string[] = [], auto: readonly Topic[] = [], dateJst: string = todayJst()): Topic | null {
  const usedIntents = existing.map((p) => p.intent).filter(Boolean);
  const unused = topics.filter((t) => !isUsed(t, existing, usedIntents) && !avoid.includes(t.slug) && topicInSeason(t, dateJst));
  if (unused.length === 0) {
    const pool = unusedAutoTopics(existing, auto).filter((t) => !avoid.includes(t.slug) && topicInSeason(t, dateJst));
    // 自動の題材は古い順。ただし3日のうち2日は、導入を考えている人の疑問の題材を、古い順に先に選ぶ（無ければ古い順のまま）
    const seed = Number(dateJst.replace(/-/g, ""));
    if (seed % 3 !== 0) {
      const buyer = pool.find(isBuyerIntentTopic);
      if (buyer) return buyer;
    }
    return pool[0] ?? null;
  }
  const local = unused.filter((t) => t.local);
  const base = local.length > 0 ? local : unused;
  const recentCategories = existing.slice(0, 2).map((p) => (p as ExistingPost & { category?: string }).category).filter(Boolean);
  const preferred = base.filter((t) => !recentCategories.includes(t.category));
  const pool = preferred.length > 0 ? preferred : base;
  const seed = Number(dateJst.replace(/-/g, ""));
  return pool[seed % pool.length];
}

export function allowedInternalPaths(existing: ExistingPost[]): Set<string> {
  const set = new Set<string>(STATIC_ROUTES.map((r) => r.path));
  for (const g of guides) set.add(g.path);
  for (const a of areasWithPage) set.add(`/area/${a.slug}`);
  for (const c of blogCategories) set.add(`/blog/category/${c.slug}`);
  for (const p of existing) set.add(`/blog/${p.slug}`);
  return set;
}

/** 書く人への指示（事実シートつき）。題材を考える呼び出し（auto-topics.ts）も、同じ決まりを前提にするため使う */
export function buildSystemPrompt(facts: string): string {
  return `あなたは、東京都葛飾区の太陽光発電・蓄電池サービス「SOLAR SHIFT」（運営：株式会社サイプレス）の公式ブログの書き手です。
読者は、葛飾区やその周辺に住み、自宅への太陽光発電・蓄電池の導入と補助金について調べている一般の方です。

# 最優先ルール：一次情報で確認できていないことは書かない
以下の「検証済み事実シート」にある数値・制度・手続き・事実だけを、事実として書いてよいものとします。
各節の「出典：」が、その節の内容の根拠です。

- 数値（金額・容量の相場・発電量・削減額・割合・年数・日数・件数・保証年数・効率など）は、事実シートにあるものだけを書く。
- 事実シートに無い数値は、言い方を弱めても書かない。「機種によって異なる」「メーカー・製品によって異なる」「見積もりで確認する」と書く。
- 「一般的に」「多くの場合」「通常は」「〜と言われています」のように、根拠を示さずに一般化する書き方はしない。
  だれの資料に書いてあるかを主語にする（例：「葛飾区の案内では」「東京都の手引きでは」「太陽光発電協会によると」）。
- 機器の仕様（変換効率・サイクル数・寿命・保証年数・出力）は、メーカーの資料が事実シートに無いので、数値を書かない。
  例外は、事実シートの「SII の蓄電システム登録基準」にある数値だけ。使うときは「SII の登録基準では」と、出どころを同じ文に書く。
- SOLAR SHIFT 自身について書いてよいのは、事実シートの「サービス（SOLAR SHIFT）」の節にあることだけ（運営会社、対応エリア、現地調査と見積もりが無料であること）。
- 事実シートの「施工事例」の節にある内容（お客様の電気代や設備）は、記事に書かない。
- 経験談・相談の多さ・現場の話・お客様の例・施工事例・費用の例は、作らない。施工事例は、サイトの施工事例のページに載せているものだけです。記事の中では、事例の内容や金額に触れません。
- 計算例として容量（◯kW・◯kWh）を置くのは構いません。その場合の金額は、事実シートの計算ルールで求められるものだけを書く。

${facts}

# 記事の役割
- この記事は、固定ページ（制度の全体をまとめたページ）では扱いきれない「1つの細かい疑問」に答えるためのものです。
- 制度の全体説明を繰り返さない。疑問に対する答えを先に書き、全体は固定ページへのリンクで案内する。
- 葛飾区の読者に固有の事情（区の制度の決まり、区の公式の注意喚起、区の地域情報）を、事実シートの範囲で具体的に書く。

# 文章の決まり
- 敬体（です・ます）。一文は60文字以内を目安に短く。
- 冒頭に見出しを置かず、150〜250字の導入から始める。導入の最初の2文で、疑問への答え（結論）を書く。
- ## 見出しを5〜6本。### は必要なときだけ。# は使わない。見出しの下には、それぞれ350〜450字の本文を書く（短い区画を作らない）。
- 本文は2,300〜2,800字。1,800字に満たない記事は公開されない。description は90〜120文字（文字数を数えてから出す）。
- 事実シートに無い理由づけ・推測を書かない。「区がなぜそう呼びかけているのか」「業者がなぜそうするのか」を自分で作らない。
  「〜と考えられます」「〜可能性が高いです」「〜ことを示しています」「〜と判断して間違いありません」のような書き方をしない。
  事実シートにあること（だれが、何を決めている・勧めている・呼びかけている）と、読者が確かめる手順だけを書く。
- SOLAR SHIFT の対応エリアは、事実シートのとおりに書く（葛飾区が中心。周辺は足立区・江戸川区・墨田区）。「東京都内」「都内全域」のように広げない。
- 本文で事実として書いた内容は、その内容が載っている節の出典URLを、必ず sources に入れる。葛飾区のページにあることを書いたら葛飾区のページのURLを、区の案内（PDF）にあることを書いたら案内のURLを入れる。
- 公式資料の文言を「」で引用してよいのは、事実シートに「」つきで載っている文言だけ。それ以外は「」を付けず、「区は〜と呼びかけています」のように自分の言葉で書く。
- 見出しそのものをリンクにしない。リンクは本文の文章の中に置き、リンクの文言は、リンク先のページの内容に合わせる（下の一覧の、かっこの中がそのページの内容）。
- 記事の書き方そのものについての断り（「この記事では推測しません」「事実シートによると」「書かれていることだけをお伝えします」など）を本文に書かない。「事実シート」という言葉は、読者には見えない内部の資料の名前なので、使わない。
- 書き終えたら、誤字・脱字が無いかを読み返す。
- 数値を扱う箇所では Markdown の表を1つ以上使う。
- 補助金・制度の数値には「${formatDateJa(SUBSIDY_INFO_DATE)}時点の葛飾区の公式情報」のように、時点と出典元を添える。
- 制度に触れる記事では「最新情報は公式サイトでご確認ください」と必ず書く。
- 区と都の助成額は別々に示し、合計額は書かない。併用に触れるときは「葛飾区の案内では、国や都の補助制度との併用も可能。ただし、補助金の合計が助成対象経費を上回る場合は、上回る額が減額される」と書く。
- 大げさな広告表現（究極・最安・No.1・トップクラス・必ず・絶対）は禁止。
- SOLAR SHIFT の実績・件数・資格・スタッフ・電話番号・LINE・営業方法・返信の速さには触れない。
- 記事末尾に「監修」「参考資料」の見出しは作らない（サイト側で自動付与される）。
- 最後の段落で1回だけ、SOLAR SHIFT（運営：株式会社サイプレス）が現地調査・見積もりを無料で行っていることを短く書き、/contact か /simulation へリンクする。`;
}

/** リンク先のパスに、そのページの表示名を添える（リンクの文言を、リンク先の内容に合わせてもらうため） */
function withLabel(path: string): string {
  const label = findPageLabel(path);
  return label ? `${path}（${label}）` : path;
}

function buildUserPrompt(topic: Topic, existing: ExistingPost[], allowedPaths: Set<string>, sourceUrls: Set<string>): string {
  const history = existing.slice(0, HISTORY_SIZE);
  const category = blogCategories.find((c) => c.slug === topic.category);
  return `次の記事を書いてください。

- テーマ: ${topic.title}
- 狙う検索: 「${topic.intent}」
- 切り口: ${topic.angle}
- カテゴリ: ${topic.category}（${category?.name ?? ""}）
- 本文に必ず入れる固定ページへの内部リンク（すべて入れる。かっこの中は、そのページの内容）: ${topic.links.map(withLabel).join(" , ")}
- リンクしてよいパス（これ以外へのリンクは禁止。かっこの中は、そのページの内容）: ${[...allowedPaths]
    .filter((p) => !p.startsWith("/blog/"))
    .map(withLabel)
    .join(" , ")}
- 出典に使ってよいURL（これ以外は禁止。本文で使った数値・制度の出典を、すべて sources に入れる）: ${[...sourceUrls].join(" , ")}

すでに公開している記事（内容・タイトル・検索意図・見出しの構成が重ならないようにしてください）:
${history.length ? history.map((p) => `- ${p.title}（狙い: ${p.intent || "不明"}）`).join("\n") : "（まだありません）"}

次の形式のJSONだけを返してください。前後に説明文やコードフェンスを付けないでください。

{
  "title": "35文字以内。検索意図に沿い、具体的であること",
  "description": "90〜120文字。この記事を読むと何がわかるかを説明する",
  "tags": ["3〜5個", "日本語の短い語"],
  "sources": [{ "name": "出典名", "url": "許可されたURLのみ。本文の数値・制度の根拠にしたものをすべて" }],
  "faq": [
    { "q": "この記事の内容に関する質問", "a": "事実シートの範囲で答える。60〜140文字" },
    { "q": "もう1つの質問", "a": "同上" }
  ],
  "body": "Markdown本文。2,300〜2,800字（1,800字未満は不合格）。## の見出しを使う。[表示テキスト](/パス) で内部リンク"
}`;
}

function extractJson<T>(text: string): T {
  const trimmed = text.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("JSONが見つかりませんでした");
  return JSON.parse(trimmed.slice(start, end + 1)) as T;
}

// ─────────────────────────────────────────────────────────────── 読み直し（数値以外の主張）

interface ReviewedClaim {
  claim: string;
  /** 事実シートのどの出典に書かれているか（URL）。書かれていなければ空 */
  source: string;
  supported: boolean;
}

export interface ReviewResult {
  ok: boolean;
  claims: Claim[];
  errors: string[];
  /**
   * 主張の根拠として確認できたのに、記事の sources に入っていなかった出典URL。
   * 合格した記事には、この出典を足してから保存する（本文と参考資料の対応を、機械的にそろえる）。
   */
  missingSources: string[];
  /**
   * 読み直しそのものを終えられなかった（出力の上限に達した・返答を解析できなかった など）。
   * 記事の出来とは関係が無いので、書き直しは求めずに、読み直しだけをやり直す。
   */
  incomplete?: boolean;
  /** 制限時間が来て、読み直しを途中で打ち切った */
  timedOut?: boolean;
  /** 読み直しで使ったトークン数（ログに出して、上限と費用の見当をつける。fixture のときは無い）。input は合計、キャッシュの内訳も残す */
  usage?: { input: number; output: number; cacheCreation?: number; cacheRead?: number };
}

/**
 * 読み直しの出力の上限。上位のモデルは、答えを書く前の思考も出力として数えるので、余裕を持たせる
 * （4,096 のときは、思考だけで上限に達して、結果の JSON が途中で切れた）。
 * 上限は「ここまでは使ってよい」という歯止めで、実際に使う量は記事の長さで決まる。
 * 2026-12-09：読み直しを Sonnet 5.5（effort high）に移すときに 16,000 → 32,000（読み直しの決まり：32,000 以上・ストリーミング）
 */
export const REVIEW_MAX_TOKENS = 32000;

/** 読み直しで、運営者から確認した内容（事実シートの「サービス」の節。出典URLなし）を指すときの source の値 */
export const OPERATOR_SOURCE = "operator";
/** 運営者についての説明だと言える主張か（"operator" を、関係のない主張の抜け道にさせない） */
const OPERATOR_CLAIM = /SOLAR SHIFT|ソーラーシフト|サイプレス|運営|現地調査|見積|対応エリア|お問い合わせ|ご相談|無料/;

/** 出典URLの表示名。出典の登録簿（data/sources.ts）に無ければ、事実シートの「出典：」の行から取る */
export function sourceNameFor(url: string, facts: string): string {
  const registered = Object.values(sourceRegistry).find((s) => s.url === url);
  if (registered) return registered.name;
  for (const line of facts.split(/\r?\n/)) {
    const i = line.indexOf(url);
    if (i <= 0) continue;
    const label = line
      .slice(0, i)
      .replace(/^[-\s]*出典[：:]?/, "")
      .trim();
    if (label) return label;
  }
  return url;
}

function buildReviewPrompt(article: GeneratedArticle): string {
  return `次のブログ記事を、公開前に点検してください。

点検すること：記事の中の「制度・手続き・要件・日付・機器や技術の説明・SOLAR SHIFT についての説明」にあたる主張を1つずつ取り出し、
システムプロンプトの「検証済み事実シート」に書かれているかどうかを判定する。

- 事実シートに書かれている主張 … supported を true にし、source にその節の出典URLを入れる
- 事実シートに書かれていない主張 … supported を false にし、source は空文字にする
  （数値が無くても、制度の条件・手続きの順番・機器の性質を事実として述べていれば対象）
- SOLAR SHIFT 自身についての説明（運営会社、対応エリア、現地調査と見積もりが無料であること）で、
  事実シートの「サービス（SOLAR SHIFT）」の節に書かれているもの … supported を true にし、source に "operator" と入れる
  （この節は運営者から確認した内容で、出典URLが無い）
- 事実シートの「施工事例」の節にある内容（お客様の電気代・設備）を記事が書いていたら … supported を false にする（記事には書けない決まり）
- SOLAR SHIFT の対応エリアを、事実シートより広く書いていたら（例：「東京都内で対応」）… supported を false にする
- 事実シートに無い理由づけ・推測を、事実のように書いている文 … supported を false にする
  （例：「区がこう呼びかけているのは〜だからです」「〜という営業手法が存在することを示しています」「〜する業者は、〜している可能性が高いです」。
   区や協会が何を言っているかは事実シートで確かめられるが、その理由や、業者の意図は、事実シートに書かれていない）
- 税金（確定申告・所得の区分・課税）と法律・契約（特定商取引法・クーリング・オフ・取消し・電気事業法・品確法・保険）の主張は、
  事実シートの該当の節に書かれている範囲だけを supported にする。条件を省いて広げた文や、読者の個別の事情に当てはめて
  「あなたは申告しなくてよい」「この契約はクーリング・オフできます」のように言い切る文は、supported を false にする
  （2026-12-07 から、人が題材を選ばずに公開するため、税・法律の記事も、ほかの記事と同じく、ここで確かめる）
- 「${formatDateJa(SUBSIDY_INFO_DATE)}時点の公式情報」のように、情報の時点と出どころを示すだけの言い回しは、主張として取り出さない
- 判定しなくてよいもの：読者への呼びかけ、「見積もりで確認しましょう」のような助言、
  「機種によって異なる」という書き方、屋根や電気の使い方によって変わるという一般的な注意

あわせて、文章の誤りを wording に挙げてください（無ければ空の配列）。
- 誤字・脱字、日本語として存在しない語や活用（例：「急わせる」）
- リンクの文言と、リンク先のページの内容が合っていない箇所（例：補助金の話なのに、業者選びのページへリンクしている）

claims には、supported が false のものをすべて入れる。supported が true のものは、記事の要になる主張を20件まで（細かい言い換えを1つずつ挙げなくてよい）。

次の形式のJSONだけを返してください。前後に説明文やコードフェンスを付けないでください。

{
  "claims": [
    { "claim": "記事中の主張（1文・80字以内に要約）", "source": "出典URLまたは空文字", "supported": true }
  ],
  "wording": ["誤りのある箇所と、その理由（1件40字以内）"]
}

# 記事
タイトル: ${article.title}
説明: ${article.description}

${article.body}

# FAQ
${article.faq.map((f) => `Q. ${f.q}\nA. ${f.a}`).join("\n")}`;
}

/**
 * 数値以外の主張を、別の呼び出しで事実シートと照らし合わせる。
 * 判定できなかった場合（呼び出しの失敗・JSON の解析失敗）は「不合格」として扱う（疑わしきは公開しない）。
 */
export async function reviewArticle(opts: {
  client: Anthropic;
  model: string;
  facts: string;
  index: FactIndex;
  article: GeneratedArticle;
  fixture?: string;
  /** この時間（ミリ秒）が過ぎたら、読み直しを打ち切る。実行時間に上限のある場所から呼ぶときに渡す */
  timeoutMs?: number;
  /** 呼び出し1回ごとの使った量（答えたモデルと usage。費用の記録に使う） */
  onUsage?: (model: string, usage: ApiUsage) => void;
}): Promise<ReviewResult> {
  let text = opts.fixture;
  let usage: ReviewResult["usage"];
  // 読み直しを終えられなかったときの結果（記事の出来とは関係が無い。呼び出し側が、読み直しだけをやり直す）
  const unfinished = (message: string, timedOut = false): ReviewResult => ({ ok: false, claims: [], errors: [message], missingSources: [], incomplete: true, timedOut, usage });

  if (text === undefined) {
    // 出力の上限を大きく取るので、ストリーミングで受け取る（長い応答で接続が切れるのを避ける）。結果は finalMessage() でまとめて受け取る。
    // 事実シートを含む system は読み直しのたびに同じなので、キャッシュさせる（同じ回の2度目からの読み直しが安く・速くなる。記事は印のあと＝user）。
    // Claude 5 系には、考える（adaptive）と effort high を明示する（2026-12-09 に Opus 5.5 → Sonnet 5.5。指示と合格の線は同じ）
    const stream = opts.client.messages.stream({
      model: opts.model,
      max_tokens: REVIEW_MAX_TOKENS,
      ...(supportsAdaptive(opts.model) ? { thinking: { type: "adaptive" as const }, output_config: { effort: REVIEW_EFFORT } } : {}),
      system: [
        {
          type: "text",
          text: `あなたは、公開前の記事を事実と照らし合わせる校閲者です。記事を良く見せる必要はありません。事実シートに書かれていない主張を、見逃さずに挙げてください。\n\n${opts.facts}`,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: buildReviewPrompt(opts.article) }],
    });
    const timer = opts.timeoutMs === undefined ? undefined : setTimeout(() => stream.abort(), Math.max(0, opts.timeoutMs));
    let response: Anthropic.Message;
    try {
      response = await stream.finalMessage();
    } catch (e) {
      // 自分で打ち切ったとき。それ以外の失敗（権限・通信など）は、呼び出し側へそのまま伝える
      if (e instanceof Anthropic.APIUserAbortError) return unfinished("読み直しが制限時間内に終わりませんでした", true);
      throw e;
    } finally {
      clearTimeout(timer);
    }
    opts.onUsage?.(response.model || opts.model, response.usage);
    usage = {
      input: response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0),
      output: response.usage.output_tokens,
      cacheCreation: response.usage.cache_creation_input_tokens ?? 0,
      cacheRead: response.usage.cache_read_input_tokens ?? 0,
    };
    // 最後まで書き終えた返答（end_turn）だけを読む。拒否・出力の上限・途中で止まった返答は「読み直しを終えられなかった」
    if (response.stop_reason !== "end_turn") {
      return unfinished(`読み直しを完了できませんでした（${response.stop_reason}）`);
    }
    text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
  }

  let parsed: { claims?: ReviewedClaim[]; wording?: unknown };
  try {
    parsed = extractJson<{ claims?: ReviewedClaim[]; wording?: unknown }>(text);
  } catch (e) {
    return unfinished(`読み直しの結果を解析できませんでした: ${(e as Error).message}`);
  }
  if (!Array.isArray(parsed.claims)) return unfinished("読み直しの結果に claims がありません");

  const errors: string[] = [];
  const claims: Claim[] = [];
  const listed = new Set(opts.article.sources.map((s) => s.url));
  const missing = new Set<string>();
  for (const c of parsed.claims) {
    if (!c || typeof c.claim !== "string") continue;
    if (!c.supported) {
      errors.push(`事実シートで確認できない主張: 「${c.claim.slice(0, 60)}」`);
      continue;
    }
    // 運営者から確認した内容（事実シートの「サービス」の節）。出典URLは無いので、sources との突き合わせはしない。
    // 運営者についての説明だと言えない主張に "operator" が付いていたら、根拠なしとして落とす
    if (c.source === OPERATOR_SOURCE) {
      if (!OPERATOR_CLAIM.test(c.claim)) errors.push(`出典を特定できない主張: 「${c.claim.slice(0, 60)}」`);
      continue;
    }
    const type = c.source ? opts.index.sources.get(c.source) ?? null : null;
    if (!c.source || !type) {
      errors.push(`出典を特定できない主張: 「${c.claim.slice(0, 60)}」`);
      continue;
    }
    // 根拠は事実シートで確認できたが、記事の sources に入っていない。記事が合格したときに、この出典を足す
    if (!listed.has(c.source)) missing.add(c.source);
    claims.push({ claim: c.claim.slice(0, 160), source: c.source, sourceType: type, verified: true });
  }
  // 誤字・不自然な語・リンクの文言とリンク先の食い違い
  if (Array.isArray(parsed.wording)) {
    for (const w of parsed.wording) {
      if (typeof w === "string" && w.trim()) errors.push(`文章の誤りがあります: ${w.trim().slice(0, 80)}`);
    }
  }
  return { ok: errors.length === 0, claims, errors: errors.slice(0, 8), missingSources: [...missing], usage };
}

// ─────────────────────────────────────────────────────────────── 出力

export interface QualityMeta {
  gate: number;
  checkedAt: string;
  chars: number;
  /** 品質スコア（7項目・各1〜5点と100点満点の合計）を1行にしたもの（score.ts の formatQuality） */
  scores?: string;
  /** 読み直しに使ったモデル。読み直しを行っていなければ "none" */
  reviewer: string;
}

export function toMarkdown(article: GeneratedArticle, topic: Topic, slug: string, date: string, claims: Claim[] = [], quality?: QualityMeta): string {
  const fm = [
    "---",
    `title: "${escapeYaml(article.title)}"`,
    `slug: "${slug}"`,
    `description: "${escapeYaml(article.description)}"`,
    `category: "${topic.category}"`,
    `tags: [${article.tags.map((t) => `"${escapeYaml(t)}"`).join(", ")}]`,
    `intent: "${escapeYaml(topic.intent)}"`,
    `pillar: "${topic.links[0]}"`,
    `publishedAt: "${date}"`,
    `updatedAt: "${date}"`,
    "sources:",
    ...article.sources.flatMap((s) => [`  - name: "${escapeYaml(s.name)}"`, `    url: "${s.url}"`, `    sourceType: "${sourceTypeOf(s.url) ?? ""}"`]),
    "faq:",
    ...article.faq.flatMap((f) => [`  - q: "${escapeYaml(f.q)}"`, `    a: "${escapeYaml(f.a)}"`]),
    // 内部の管理用（画面には出さない）：数値・制度の主張と、その出典
    ...(claims.length > 0 ? ["claims:", ...claims.flatMap((c) => [`  - claim: "${escapeYaml(c.claim)}"`, `    source: "${c.source}"`, `    sourceType: "${c.sourceType}"`, `    verified: ${c.verified}`])] : []),
    ...(quality ? ["quality:", `  gate: ${quality.gate}`, `  checkedAt: "${quality.checkedAt}"`, `  chars: ${quality.chars}`, ...(quality.scores ? [`  scores: "${escapeYaml(quality.scores)}"`] : []), `  reviewer: "${escapeYaml(quality.reviewer)}"`] : []),
    "draft: false",
    "generated: true",
    "---",
    "",
  ].join("\n");
  return `${fm}${article.body.trim()}\n`;
}

export interface GenerateOptions {
  existing: ExistingPost[];
  apiKey?: string;
  /** 書き直しのモデル（未指定なら ANTHROPIC_MODEL、それも無ければ DEFAULT_MODEL） */
  model?: string;
  /** 最初の原稿のモデル（未指定なら ANTHROPIC_DRAFT_MODEL、それも無ければ DEFAULT_DRAFT_MODEL） */
  draftModel?: string;
  /** 読み直しに使うモデル（未指定なら ANTHROPIC_REVIEW_MODEL、それも無ければ DEFAULT_REVIEW_MODEL） */
  reviewModel?: string;
  /** 試験用：API の代わり（作り物のクライアント）。既定は本物 */
  client?: Anthropic;
  /** 役割ごとの使った量と費用を足していく先（Cron の1回の実行で1つ） */
  meter?: UsageMeter;
  /** API を呼ばずに固定レスポンスで検証だけ行う（テスト用） */
  fixture?: string;
  /** fixture のとき、読み直しの結果として使う JSON（省略すると、読み直しは行わず機械の検査だけ） */
  reviewFixture?: string;
  /**
   * この時刻（Date.now() と同じ単位）までに終える。実行時間に上限のある場所（Vercel の関数）から呼ぶときに渡す。
   * 残り時間が足りなければ、書き直しや読み直しを始めずに「この回は公開しない」で終える（途中で打ち切られて中途半端な状態を残さない）。
   */
  deadlineAt?: number;
  /** その日に検査・読み直しで落ちた題材（slug）。ほかに書ける題材があれば選ばない（pickTopic） */
  avoidTopics?: readonly string[];
  /** 書く題材（呼び出し側が選んだもの。Vercel Cron の実行は、落ちたら別の題材で書き直すので、題材を自分で選んで渡す）。無ければ pickTopic で選ぶ */
  topic?: Topic;
  /** 自動の題材（Vercel Blob の blog/state/topics-auto.json）。人が書いた題材を使い切ったあとに選ぶ */
  autoTopics?: readonly Topic[];
  log?: (msg: string) => void;
}

/**
 * 1回の執筆に見ておく時間・読み直しに見ておく時間（ミリ秒）。残りがこれより短ければ始めない。
 * 読み直しは、上位のモデルだと1分前後かかる（実測：出力 4,096 トークンで約35秒）。
 * 始めたあとに制限時間が来たら、読み直しを打ち切って「この回は公開しない」で終える。
 */
const WRITE_BUDGET_MS = 80_000;
const REVIEW_BUDGET_MS = 60_000;
/**
 * 記事を書くときの出力の上限。記事そのものは 4,000 トークン前後だが、思考を行うモデルは、思考も出力として数えられる
 * （実測：既定のモデルの1回目は 10,837 トークン、書き直しは 3,600〜4,900 トークン）。途中で切れないように余裕を持たせる。
 * 2026-12-07：16,000 では1回目が上限に達して JSON が切れ、1回分を無駄にした（本番の記録）→ 32,000 に上げ、ストリーミングで受け取る
 * （SDK は、長くかかりうる非ストリーミングの要求を受け付けない）。実際に使う量は記事の長さで決まる（上限は歯止め）。
 */
const WRITE_MAX_TOKENS = 32000;

export async function generateArticle(opts: GenerateOptions): Promise<GenerateResult> {
  const log = opts.log ?? (() => {});
  // 書き直し（1回でも落ちたあと）のモデル
  const model = (opts.model ?? process.env.ANTHROPIC_MODEL ?? "").trim() || DEFAULT_MODEL;
  // 最初の原稿のモデル
  const draftModel = (opts.draftModel ?? process.env.ANTHROPIC_DRAFT_MODEL ?? "").trim() || DEFAULT_DRAFT_MODEL;
  // 読み直しに使うモデル。依頼が受け付けられなかったときは、REVIEW_FALLBACK_MODEL に切り替える（その記事のあいだ）
  let reviewModel = (opts.reviewModel ?? process.env.ANTHROPIC_REVIEW_MODEL ?? "").trim() || DEFAULT_REVIEW_MODEL;
  const meter = opts.meter ?? new UsageMeter();
  let modelFallback: ModelFallback | undefined;
  const existing = opts.existing;

  // 既存の記事と検索意図が近い題材は、新しく書かない（その記事の更新で受ける）。どれが当たったかをログに残す
  for (const c of updateCandidates(existing)) log(`題材「${c.topic.title}」は、既存記事「${c.post.title}」と検索意図が近いため書きません（既存記事の更新候補）`);

  const topic = opts.topic ?? pickTopic(existing, opts.avoidTopics, opts.autoTopics);
  if (!topic) return { status: "skipped", code: "no-topic", reason: "未使用のトピックがありません（題材を足す回 ?slot=topics が足します）", attempts: 0, model };
  log(`トピック: ${topic.title}（${topic.intent}）${topic.source === "auto" ? "［自動の題材］" : ""}`);

  // 事実シートは、題材に関係する節だけを渡す（2026-12-10 から。fact-subset.ts）。最初の原稿・書き直し・読み直し・機械の検査は、
  // すべてこの1つの部分集合を使う（部分集合の外の事実は「渡していない」＝根拠にならない。検査は緩めない）
  const subset = selectFacts(loadFacts(), topic);
  if (subset.missingFacts.length > 0) {
    // 自動の題材が根拠にした文（factsUsed）が、いまの事実シートに無い（事実シートを直したあと）。API は呼ばずに、この題材を保留にする
    const errors = subset.missingFacts.map((f) => `題材の根拠の文（factsUsed）が事実シートに見つかりません: 「${f.slice(0, 60)}」`);
    log(`題材「${topic.title}」は書きません（${errors.join(" / ")}）`);
    return { status: "skipped", code: "facts-missing", reason: "題材の根拠にした事実が、いまの事実シートに見つかりません（この題材は書きません）", topic, errors, attempts: 0, model };
  }
  // 今日の日付と、期限が過ぎて受付が終わった制度も、事実シートの続きとして渡す（期限のあとに「申請できます」と書かせない。2026-12-27）
  const facts = subset.text + todayFacts(subset.text);
  log(`事実シート：${subset.headings.length} 節・${subset.chars.toLocaleString("en-US")} 字を渡します（全体 ${subset.totalChars.toLocaleString("en-US")} 字の ${Math.round((subset.chars / subset.totalChars) * 100)}%。${subset.groups.join("・")}）`);
  const factIndex = buildFactIndex(facts);
  const sourceUrls = allowedSourceUrls(facts);
  const allowedPaths = allowedInternalPaths(existing);
  const reservedIntents = guides.map((g) => g.intent);
  const pillarLinks = blogCategories.find((c) => c.slug === topic.category)?.pillarLinks ?? [];
  const ctx = { intent: topic.intent, existing, reservedIntents, allowedPaths, allowedSourceUrls: sourceUrls, factIndex, requiredLinks: topic.links, pillarLinks };

  const client = opts.fixture ? null : (opts.client ?? new Anthropic({ apiKey: opts.apiKey ?? process.env.ANTHROPIC_API_KEY }));
  const system = buildSystemPrompt(facts);
  const userPrompt = buildUserPrompt(topic, existing, allowedPaths, sourceUrls);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt }];
  // 最初の原稿を draftModel（Haiku 5.5）で書くか。入力が 100K トークンを超える見込みなら（Haiku は料金が5倍）、はじめから書き直しのモデルで書く
  let useDraftModel = draftModel !== model;
  if (useDraftModel && !draftFits(system + userPrompt, draftModel)) {
    useDraftModel = false;
    log(`最初の原稿の入力が約 ${estimateTokens(system + userPrompt).toLocaleString("en-US")} トークンの見込みで 100K を超えるため、${draftModel} ではなく ${model} で書きます（100K 超は料金が5倍）`);
  }

  let lastErrors: string[] = [];
  let lastDraft: string | undefined;
  const remaining = () => (opts.deadlineAt === undefined ? Number.POSITIVE_INFINITY : opts.deadlineAt - Date.now());
  /** 結果に共通の項目（モデルと安全網の記録） */
  const info = () => ({ model, draftModel: useDraftModel ? draftModel : model, ...(modelFallback ? { modelFallback } : {}) });
  const outOfTime = (attempts: number): GenerateResult => ({
    status: "skipped",
    code: "timeout",
    reason: "制限時間内に品質チェックを終えられませんでした（この回は公開しません）",
    topic,
    errors: lastErrors,
    attempts,
    ...info(),
    draft: lastDraft,
  });
  /** 1回の呼び出し（ストリーミング）。制限時間があるときは、残り時間が尽きたところで打ち切る（"timeout"。関数の上限で止まって、記録が残らないのを避ける） */
  const send = async (body: Anthropic.MessageStreamParams): Promise<Anthropic.Message | "timeout"> => {
    const stream = client!.messages.stream(body);
    const timer = opts.deadlineAt === undefined ? undefined : setTimeout(() => stream.abort(), Math.max(0, remaining()));
    try {
      return await stream.finalMessage();
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError) return "timeout";
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
  /**
   * 書き直し（と、最初の原稿の安全網）の要求：2026-12-08 まで記事を書いていたときと同じ形（max_tokens・thinking と effort の指定なし）。
   * 事実シートを含む system は試行のたびに同じなので、キャッシュさせる（2回目からの書き直しが読み込みで安く・速くなる）。
   * 2026-12-10 から、会話の最後の user の発言にもキャッシュの印を付ける（次の書き直しが、依頼・前の原稿・指摘をキャッシュから読む）
   */
  const rewriteRequest = (): Anthropic.MessageStreamParams => ({ model, max_tokens: WRITE_MAX_TOKENS, system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], messages: markLastUserTurn(messages) });
  /** 最初の原稿の要求（Haiku 5.5）：考える（adaptive）・effort high・64,000。fallbacks・キャッシュの印・temperature などは送らない */
  const draftRequest = (): Anthropic.MessageStreamParams => ({
    model: draftModel,
    max_tokens: DRAFT_MAX_TOKENS,
    ...(supportsAdaptive(draftModel) ? { thinking: { type: "adaptive" as const }, output_config: { effort: DRAFT_EFFORT } } : {}),
    system: [{ type: "text", text: system }],
    messages,
  });

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let text: string;
    if (opts.fixture) {
      text = opts.fixture;
    } else {
      if (remaining() < WRITE_BUDGET_MS) {
        log(`試行${attempt}: 残り時間が足りないため、ここで終えます`);
        return outOfTime(attempt - 1);
      }
      // 試行1（最初の原稿）は Haiku 5.5。機械の検査か読み直しで落ちたあと（試行2〜）は、すべて Sonnet 5.5 の書き直し（12/8 までと同じ形）
      const writeStartedAt = Date.now();
      const draftCall = attempt === 1 && useDraftModel;
      const role = attempt === 1 ? ("draft" as const) : ("rewrite" as const);
      const step = `試行${attempt}（${role === "draft" ? "最初の原稿" : "書き直し"}）`;
      let usedModel = draftCall ? draftModel : model;
      let response: Anthropic.Message | "timeout";
      try {
        response = await send(draftCall ? draftRequest() : rewriteRequest());
      } catch (e) {
        // 安全網：最初の原稿の依頼が受け付けられなかったとき（400・404）だけ、書き直しのモデル・形で1回書く。利用上限ならその回を止める
        const rejected = draftCall ? rejectedRequest(e) : null;
        if (!rejected) rethrowUsageLimit(e, step);
        modelFallback ??= { step, from: draftModel, to: model, status: rejected.status, message: rejected.message };
        log(`${step}: ${draftModel} が依頼を受け付けなかったため（${rejected.status}）、${model} の書き直しの形で1回書きます（${rejected.message.slice(0, 160)}）`);
        console.error(JSON.stringify({ evt: "blog.modelFallback", ...modelFallback }));
        useDraftModel = false;
        usedModel = model;
        try {
          response = await send(rewriteRequest());
        } catch (e2) {
          rethrowUsageLimit(e2, step);
        }
      }
      if (response === "timeout") {
        log(`試行${attempt}: 制限時間内に書き終わらなかったため、打ち切りました`);
        return outOfTime(attempt - 1);
      }
      const answered = response.model || usedModel;
      const cost = meter.add(role, answered, response.usage);
      const writeInput = response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0);
      log(`試行${attempt}（${answered}）: 入力 ${writeInput.toLocaleString("en-US")}${cacheNote(response.usage.cache_creation_input_tokens, response.usage.cache_read_input_tokens)} / 出力 ${response.usage.output_tokens.toLocaleString("en-US")} トークン・${Math.round((Date.now() - writeStartedAt) / 1000)}秒・$${cost.toFixed(4)}`);
      if (response.stop_reason === "refusal") {
        return { status: "skipped", code: "refusal", reason: "モデルが生成を拒否しました", topic, attempts: attempt, ...info() };
      }
      // 最後まで書き終えた返答（end_turn）だけを使う。出力の上限（max_tokens）などで止まった原稿は、検査にも保存にも回さない。
      // その試行は落ちたものとして、次の試行（書き直しのモデル）が同じ依頼から書き直す（切れた原稿は会話に残さない）
      if (response.stop_reason !== "end_turn") {
        lastErrors = [`出力が最後まで書かれていません（stop_reason=${response.stop_reason}）`];
        log(`試行${attempt}: ${lastErrors[0]}。この原稿は使いません`);
        continue;
      }
      text = response.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
    }

    let article: GeneratedArticle;
    try {
      article = extractJson<GeneratedArticle>(text);
    } catch (e) {
      lastErrors = [`JSONの解析に失敗: ${(e as Error).message}`];
      log(`試行${attempt}: ${lastErrors[0]}`);
      if (opts.fixture) break;
      messages.push({ role: "assistant", content: text }, { role: "user", content: "JSONとして解析できませんでした。同じ内容を、前後に説明を付けずJSONだけで返してください。" });
      continue;
    }

    // ── 機械の検査
    const checked = validate(article, ctx);
    log(`試行${attempt}: 品質スコア ${formatQuality(checked.scores)}`);
    let errors = checked.errors;
    let claims = checked.claims;
    let reviewer = "none";
    /** この試行の不合格が、読み直しによるものか（機械の検査には通っている） */
    let reviewed = false;

    // ── 読み直し（機械の検査に通ったものだけ）。読み直す時間が残っていなければ、公開しない
    if (errors.length === 0 && client && remaining() < REVIEW_BUDGET_MS) {
      log("読み直し: 残り時間が足りないため、行えませんでした");
      return outOfTime(attempt);
    }
    if (errors.length === 0 && (client || opts.reviewFixture !== undefined)) {
      const reviewing = article;
      const startedAt = Date.now();
      // 制限時間があるときは、残り時間が尽きたところで読み直しを打ち切る
      const reviewStep = `試行${attempt}（読み直し）`;
      // 利用上限なら、送り直さずにその回を止める（UsageLimitError）
      const runReview = async (reviewWith: string): Promise<ReviewResult> => {
        try {
          return await reviewArticle({
            client: client as Anthropic,
            model: reviewWith,
            facts,
            index: factIndex,
            article: reviewing,
            fixture: opts.reviewFixture,
            timeoutMs: opts.deadlineAt === undefined ? undefined : remaining(),
            onUsage: (m, u) => void meter.add("review", m, u),
          });
        } catch (e) {
          rethrowUsageLimit(e, reviewStep);
        }
      };
      let review: ReviewResult;
      try {
        review = await runReview(reviewModel);
      } catch (e) {
        // 安全網：読み直しの依頼が受け付けられなかったとき（400 invalid_request_error・404 not_found_error）だけ、
        // REVIEW_FALLBACK_MODEL（claude-sonnet-5。同じ形）で1回読み直す。Opus には行かない。この記事の残りの読み直しも同じモデル
        const rejected = rejectedRequest(e);
        if (!rejected || reviewModel === REVIEW_FALLBACK_MODEL) throw e;
        modelFallback ??= { step: reviewStep, from: reviewModel, to: REVIEW_FALLBACK_MODEL, status: rejected.status, message: rejected.message };
        log(`読み直し: ${reviewModel} が依頼を受け付けなかったため（${rejected.status}）、${REVIEW_FALLBACK_MODEL} で1回読み直します（${rejected.message.slice(0, 120)}）`);
        console.error(JSON.stringify({ evt: "blog.modelFallback", step: reviewStep, from: reviewModel, to: REVIEW_FALLBACK_MODEL, status: rejected.status, message: rejected.message }));
        reviewModel = REVIEW_FALLBACK_MODEL;
        review = await runReview(reviewModel);
      }
      // 読み直しを最後まで終えられなかった（出力が上限に達した・結果を解析できなかった）。記事の出来とは関係が無いので、
      // 書き直しは求めずに、読み直しだけをもう一度行う
      const live = opts.reviewFixture === undefined;
      if (live && review.incomplete && !review.timedOut && remaining() >= REVIEW_BUDGET_MS) {
        log(`読み直し: 最後まで終えられなかったため、やり直します（${review.errors[0]}）`);
        review = await runReview(reviewModel);
      }
      reviewer = live ? reviewModel : "fixture";
      const spent = review.usage
        ? `・入力 ${review.usage.input.toLocaleString("en-US")}${cacheNote(review.usage.cacheCreation, review.usage.cacheRead)} / 出力 ${review.usage.output.toLocaleString("en-US")} トークン・${Math.round((Date.now() - startedAt) / 1000)}秒`
        : "";
      // それでも終えられなければ、この回は公開しない（下位のモデルの読み直しで代えることはしない。読み直せていない記事は出さない）
      if (live && review.incomplete) {
        log(`読み直し: 終えられませんでした（${review.errors[0]}${spent}）`);
        lastErrors = review.errors;
        if (review.timedOut) return outOfTime(attempt);
        return { status: "skipped", code: "review-incomplete", reason: "公開前の読み直しを終えられませんでした（この回は公開しません）", topic, errors: review.errors, attempts: attempt, ...info() };
      }
      if (!review.ok) {
        errors = review.errors;
        reviewed = true;
        lastDraft = toMarkdown(article, topic, topic.slug || slugFromIntent(topic.intent, topic.category), todayJst());
      } else {
        claims = [...claims, ...review.claims];
        // 本文の根拠になっているのに sources に無かった出典を足す（参考資料と本文の対応をそろえる）
        for (const url of review.missingSources) article.sources.push({ name: sourceNameFor(url, facts), url });
        if (review.missingSources.length > 0) log(`読み直し: 本文の根拠になっている出典を sources に追加（${review.missingSources.length} 件）`);
      }
      log(`読み直し（${reviewer}）: ${review.ok ? `合格（主張 ${review.claims.length} 件を確認${spent}）` : `不合格 ${review.errors.length} 件${spent ? `（${spent.slice(1)}）` : ""}`}`);
    }

    if (errors.length === 0) {
      const date = todayJst();
      const slug = topic.slug || slugFromIntent(topic.intent, topic.category);
      const chars = countChars(article.body);
      const markdown = toMarkdown(article, topic, slug, date, compactClaims(claims), { gate: QUALITY_GATE_VERSION, checkedAt: date, chars, scores: formatQuality(checked.scores), reviewer });
      log(`合格（${chars}字・主張 ${claims.length} 件）: ${article.title}`);
      return { status: "generated", topic, slug, filename: `${date}-${slug}.md`, markdown, attempts: attempt, ...info() };
    }
    lastErrors = errors;
    // 落ちた原稿（機械の検査・読み直しのどちらでも）。保存はせず、実行の記録にだけ残す
    lastDraft = toMarkdown(article, topic, topic.slug || slugFromIntent(topic.intent, topic.category), todayJst());
    log(`試行${attempt}: 品質ゲートで${errors.length}件 → ${errors.join(" / ")}`);
    if (opts.fixture) break;
    const minChars = MIN_BODY_CHARS.toLocaleString("ja-JP");
    // 読み直しで落ちた記事は、機械の検査には通っている。全体を書き直させると、直した分だけ新しい説明が足されて、また落ちる
    // （実際のモデルで試すと、指摘が 8件 → 8件 → 3件 と入れ替わるだけで、5回とも通らなかった）。指摘された文だけを直させる
    const request = reviewed
      ? `前回の記事を、公開前の読み直しにかけたところ、次の箇所が事実シートで確認できませんでした。
指摘された文だけを、削るか、事実シートに書いてある内容に直してください。指摘されていない文は、一字も変えないでください（新しい説明・理由づけ・一般論を足さない）。
削って本文が${minChars}字を下回るときは、事実シートの関連する節にある内容（条件・書類・日付・手順）を、出どころを添えて足してください。
同じJSON形式で、記事の全体を返してください。`
      : `前回の記事には次の問題がありました。修正して、同じJSON形式で書き直してください。事実シートに無い内容は、言い換えるのではなく削ってください（本文は${minChars}字以上を保つこと）。`;
    messages.push({ role: "assistant", content: text }, { role: "user", content: `${request}\n${errors.map((e) => `- ${e}`).join("\n")}` });
  }

  return { status: "skipped", code: "quality", reason: "品質ゲートを通過できませんでした（この回は公開しません）", topic, errors: lastErrors, attempts: MAX_ATTEMPTS, ...info(), draft: lastDraft };
}
