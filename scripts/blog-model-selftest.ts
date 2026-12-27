#!/usr/bin/env tsx
/**
 * SOLAR SHIFT｜記事を書く・読み直すモデルの自己テスト（2026-12-09 から。API も Vercel Blob も呼ばない）。
 *
 *   npm run blog:model-selftest
 *
 * 作り物の Claude（messages.stream に渡した要求を残し、決まった返答を返す）で、generateArticle の呼び出しを確かめる。
 *   - 最初の原稿：claude-haiku-5-5・考える（adaptive）・effort high・max_tokens 64,000・キャッシュの印なし・fallbacks や temperature を送らない
 *   - 読み直し：claude-sonnet-5-5・adaptive・effort high・32,000・事実シートにキャッシュの印（2回目の読み直しも同じ前半）
 *   - その記事が1回でも落ちたら（機械の検査・読み直し・出力の上限）、書き直しは claude-sonnet-5-5（2026-12-08 までとまったく同じ要求の形）
 *   - 拒否（refusal）は、その題材を公開しない
 *   - 安全網：最初の原稿の 400 invalid_request_error・404 not_found_error → Sonnet 5.5 の書き直しの形で1回。
 *     読み直しの 400・404 → claude-sonnet-5 で1回（同じ形）。429・5xx では送り直さない。Opus には行かない
 *   - API の利用上限（usage limits・credit balance・429 enforced_spend_limit_reached・402）→ 送り直さず UsageLimitError（code api-usage-limit）
 *   - 入力が 100K トークンを超える見込みなら、はじめから Sonnet 5.5 で書く（Haiku 5.5 は 100K 超で料金が5倍）
 *   - 役割（draft・rewrite・review）ごとのモデル・使った量・費用（UsageMeter）
 *   - 2026-12-10 から：事実シートは題材に関係する節だけ（fact-subset.ts）。最初の原稿・書き直し・読み直しに同じ部分集合。
 *     書き直しは、会話の最後の user の発言にもキャッシュの印（次の書き直しが前の会話を読める）。factsUsed が事実シートに無い題材は API を呼ばずに保留
 */
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import {
  buildSystemPrompt,
  draftFits,
  markLastUserTurn,
  generateArticle,
  DEFAULT_DRAFT_MODEL,
  DEFAULT_MODEL,
  DEFAULT_REVIEW_MODEL,
  DRAFT_PROMPT_TOKEN_LIMIT,
  REVIEW_FALLBACK_MODEL,
  type GenerateResult,
} from "../lib/blog-generator/generate";
import { DEFAULT_TOPICS_MODEL, TOPICS_PREVIOUS } from "../lib/blog-generator/auto-topics";
import { readExistingPosts } from "../lib/blog-generator/existing";
import { loadFacts, allowedSourceUrls } from "../lib/blog-generator/facts";
import { selectFacts } from "../lib/blog-generator/fact-subset";
import { todayFacts } from "../lib/today-facts";
import { callCost, rejectedRequest, usageLimitError, UsageLimitError, UsageMeter, type ApiUsage } from "../lib/blog-generator/usage";
import type { Topic } from "../lib/blog-generator/topics";

// 本物の API・設定に触れない（作り物のクライアントだけを使う。もし本物のクライアントが作られても、鍵が無く、宛先も手元の閉じた口）
for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_MODEL", "ANTHROPIC_DRAFT_MODEL", "ANTHROPIC_REVIEW_MODEL", "ANTHROPIC_TOPICS_MODEL"]) delete process.env[k];
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const FIX = path.join(process.cwd(), "scripts", "fixtures");
const load = (name: string) => fs.readFileSync(path.join(FIX, name), "utf8");
const GOOD = load("blog-good.json");
const BAD = load("blog-bad.json");
const REVIEW_OK = load("blog-review-ok.json");
const REVIEW_NG = load("blog-review-ng.json");
const TOPIC: Topic = {
  intent: "葛飾区 太陽光 補助金 年度末 申請 間に合う",
  slug: "katsushika-subsidy-year-end-deadline",
  title: "年度末に葛飾区の太陽光補助金を申請するときの、日付の逆算",
  angle: "",
  category: "katsushika-subsidy",
  links: ["/subsidy/katsushika", "/flow"],
};
// 既存記事のうち、同じ題材を扱うものがあれば外す（blog:selftest と同じ）
const existing = readExistingPosts().filter((p) => p.intent !== TOPIC.intent);

type Sent = Record<string, unknown> & { model?: string; max_tokens?: number; system?: { type: string; text: string; cache_control?: unknown }[]; messages?: { role: string; content: unknown }[] };
/** すべての試験で送った要求（最後に、Opus に行っていないことを確かめる） */
const allSent: Sent[] = [];
/** 作り物の Anthropic クライアント：送った要求を、送った時点の中身で残す（messages はあとで足されるため写しを取る）。返答は順に返す */
function fakeClient(replies: ((body: Sent) => unknown)[]) {
  const sent: Sent[] = [];
  const client = {
    messages: {
      stream: (body: Sent) => {
        const copy = JSON.parse(JSON.stringify(body)) as Sent;
        sent.push(copy);
        allSent.push(copy);
        const reply = replies[sent.length - 1];
        return {
          abort() {},
          finalMessage: async () => {
            if (!reply) throw new Error(`想定していない ${sent.length} 回目の呼び出し（${String(body.model)}）`);
            const r = reply(body);
            if (r instanceof Error) throw r;
            return r;
          },
        };
      },
    },
  };
  return { client: client as unknown as Anthropic, sent };
}

const U = {
  draft: { input_tokens: 62_000, output_tokens: 17_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  rewrite: { input_tokens: 9_000, output_tokens: 12_000, cache_creation_input_tokens: 54_000, cache_read_input_tokens: 0 },
  review: { input_tokens: 4_400, output_tokens: 6_000, cache_creation_input_tokens: 52_000, cache_read_input_tokens: 0 },
  review2: { input_tokens: 4_400, output_tokens: 5_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 52_000 },
} satisfies Record<string, ApiUsage>;
/** 作り物の返答（答えたモデルは、送ったモデル）。Claude 5 系は思考のブロックから始まることがあるので、先に置く */
const msg =
  (text: string, usage: ApiUsage, stop_reason = "end_turn", extra: Record<string, unknown> = {}) =>
  (body: Sent) => ({
    id: "msg_selftest",
    type: "message",
    role: "assistant",
    model: body.model,
    content: [
      { type: "thinking", thinking: "", signature: "selftest" },
      { type: "text", text },
    ],
    stop_reason,
    stop_sequence: null,
    stop_details: null,
    usage,
    ...extra,
  });
/** 作り物の API の失敗（SDK と同じ作り方：状態コードと error.type から BadRequestError などになる） */
const apiError =
  (status: number, type: string, message = `作り物の ${status} ${type}`, details?: Record<string, unknown>) =>
  () =>
    Anthropic.APIError.generate(status, { type: "error", error: { type, message, ...(details ? { details } : {}) } }, undefined, new Headers());
/** 2026-12-09 の朝に実際に返った、組織の月の上限の 400 */
const LIMIT_MESSAGE = "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.";
const LIMITS = [
  ["400 usage limits（12/9 の朝の文面）", apiError(400, "invalid_request_error", LIMIT_MESSAGE)],
  ["400 credit balance", apiError(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.")],
  ["429 enforced_spend_limit_reached", apiError(429, "rate_limit_error", "作り物の上限", { error_code: "enforced_spend_limit_reached" })],
  ["402 billing_error", apiError(402, "billing_error", "作り物の支払いの失敗")],
] as const;

const keys = (b: Sent | undefined) => Object.keys(b ?? {}).sort().join(",");
const json = (v: unknown) => JSON.stringify(v);
/** Claude 5 系で 400 になる・使わない決まりの項目 */
const FORBIDDEN = ["temperature", "top_p", "top_k", "fallbacks", "stop_sequences", "tools", "tool_choice", "budget_tokens"];
const clean = (b: Sent | undefined) => FORBIDDEN.every((k) => !(k in (b ?? {}))) && !json(b?.thinking ?? null).includes("budget_tokens");
const roles = (m: Sent["messages"]) => (m ?? []).map((x) => x.role).join(",");
/** 発言の文字（キャッシュの印を付けた発言は、文字のブロックの配列になっている） */
const textOf = (c: unknown) => (Array.isArray(c) ? (c as { text?: string }[]).map((b) => b.text ?? "").join("") : String(c));
/** 印を外した会話（比べるため。文字列にそろえる） */
const plain = (m: Sent["messages"]) => (m ?? []).map((x) => ({ role: x.role, content: textOf(x.content) }));
/** キャッシュの印は、会話の最後の user の発言（1つの文字のブロック）だけに付いている（2026-12-10 から） */
function lastUserMarked(m: Sent["messages"]): boolean {
  const list = m ?? [];
  return (
    list.length > 0 &&
    list.every((x, i) =>
      i === list.length - 1
        ? x.role === "user" && Array.isArray(x.content) && x.content.length === 1 && json((x.content[0] as { cache_control?: unknown }).cache_control) === '{"type":"ephemeral"}'
        : !json(x.content).includes("cache_control"),
    )
  );
}

/**
 * 2026-12-08 まで記事を書いていたときと同じ形（書き直し）：max_tokens 32,000・thinking と effort の指定なし・事実シートにキャッシュの印。
 * 2026-12-10 から、会話の最後の user の発言にもキャッシュの印（ほかの発言には付けない）
 */
function isRewriteShape(b: Sent | undefined, systemText: string): boolean {
  return (
    b?.model === "claude-sonnet-5-5" &&
    keys(b) === "max_tokens,messages,model,system" &&
    b.max_tokens === 32000 &&
    json(b.system) === json([{ type: "text", text: systemText, cache_control: { type: "ephemeral" } }]) &&
    lastUserMarked(b.messages)
  );
}
/** 読み直しの形：max_tokens 32,000・adaptive・effort high・事実シートにキャッシュの印・user の1件 */
function isReviewShape(b: Sent | undefined, model = "claude-sonnet-5-5"): boolean {
  return (
    b?.model === model &&
    keys(b) === "max_tokens,messages,model,output_config,system,thinking" &&
    b.max_tokens === 32000 &&
    json(b.thinking) === '{"type":"adaptive"}' &&
    json(b.output_config) === '{"effort":"high"}' &&
    json((b.system ?? [])[0]?.cache_control) === '{"type":"ephemeral"}' &&
    roles(b.messages) === "user" &&
    clean(b)
  );
}

async function run(replies: ((body: Sent) => unknown)[], extra: Partial<Parameters<typeof generateArticle>[0]> = {}) {
  const { client, sent } = fakeClient(replies);
  const meter = new UsageMeter();
  const logs: string[] = [];
  let result: GenerateResult | undefined;
  let error: unknown;
  try {
    result = await generateArticle({ existing, topic: TOPIC, client, meter, log: (m) => logs.push(m), ...extra });
  } catch (e) {
    error = e;
  }
  return { result, error, sent, meter, logs };
}

async function main() {
  // 事実シートは、題材に関係する節だけ（2026-12-10 から）。最初の原稿・書き直し・読み直しは、この同じ部分集合
  const fullFacts = loadFacts();
  const subset = selectFacts(fullFacts, TOPIC);
  // 今日の日付と、受付が終わった制度（lib/today-facts.ts）が、事実シートの続きに付く（2026-12-27）
  const facts = subset.text + todayFacts(subset.text);
  const system = buildSystemPrompt(facts);
  const fullSystem = buildSystemPrompt(fullFacts);

  // ── 既定のモデル
  check(
    "既定のモデル：最初の原稿 claude-haiku-5-5・書き直し claude-sonnet-5-5・読み直し claude-sonnet-5-5（安全網 claude-sonnet-5）・題材 claude-haiku-5-5（安全網 claude-sonnet-5-5）",
    DEFAULT_DRAFT_MODEL === "claude-haiku-5-5" &&
      DEFAULT_MODEL === "claude-sonnet-5-5" &&
      DEFAULT_REVIEW_MODEL === "claude-sonnet-5-5" &&
      REVIEW_FALLBACK_MODEL === "claude-sonnet-5" &&
      DEFAULT_TOPICS_MODEL === "claude-haiku-5-5" &&
      TOPICS_PREVIOUS.model === "claude-sonnet-5-5",
  );

  // ── 1回で合格：Haiku の原稿 → Sonnet の読み直し
  {
    const { result, error, sent, meter } = await run([msg(GOOD, U.draft), msg(REVIEW_OK, U.review)]);
    const d = sent[0];
    check("1回で合格：公開（generated・試行1）。書き直しのモデル・最初の原稿のモデルが結果に残る", result?.status === "generated" && result.attempts === 1 && result.model === "claude-sonnet-5-5" && result.draftModel === "claude-haiku-5-5" && !result.modelFallback, String(error ?? result?.reason ?? ""));
    check(
      "最初の原稿の要求：claude-haiku-5-5・max_tokens 64,000・thinking { type: adaptive }・output_config { effort: high }・ストリーミング",
      d?.model === "claude-haiku-5-5" && keys(d) === "max_tokens,messages,model,output_config,system,thinking" && d.max_tokens === 64000 && json(d.thinking) === '{"type":"adaptive"}' && json(d.output_config) === '{"effort":"high"}',
      keys(d),
    );
    check("最初の原稿：キャッシュの印を付けない（同じ Haiku が5分以内に読み直さない）・fallbacks・temperature などを送らない・user の1件", json(d?.system) === json([{ type: "text", text: system }]) && clean(d) && roles(d?.messages) === "user", json(d?.system).slice(0, 80));
    check("読み直しの要求：claude-sonnet-5-5・32,000・adaptive・effort high・事実シートにキャッシュの印", isReviewShape(sent[1]), keys(sent[1]));
    check("呼び出しは2回だけ", sent.length === 2, String(sent.length));
    check("公開する記事の読み直しの欄は claude-sonnet-5-5", /reviewer: "claude-sonnet-5-5"/.test(result?.markdown ?? ""));
    const r = meter.roles;
    check(
      "役割ごとの記録：draft＝claude-haiku-5-5（1回）・review＝claude-sonnet-5-5（1回）・rewrite なし。量と費用",
      r.draft?.model === "claude-haiku-5-5" &&
        r.draft.calls === 1 &&
        r.draft.input === 62_000 &&
        r.draft.output === 17_000 &&
        r.review?.model === "claude-sonnet-5-5" &&
        r.review.calls === 1 &&
        r.review.cacheWrite === 52_000 &&
        !r.rewrite &&
        Math.abs(r.draft.cost - callCost("claude-haiku-5-5", U.draft)) < 1e-6 &&
        Math.abs(meter.total - (callCost("claude-haiku-5-5", U.draft) + callCost("claude-sonnet-5-5", U.review))) < 1e-6,
      json(r),
    );
    check("費用の見当：Haiku の原稿 ≒ $0.0147・Sonnet の読み直し ≒ $0.1988", Math.abs(callCost("claude-haiku-5-5", U.draft) - 0.0147) < 1e-6 && Math.abs(callCost("claude-sonnet-5-5", U.review) - 0.1988) < 1e-6, `${callCost("claude-haiku-5-5", U.draft)} ${callCost("claude-sonnet-5-5", U.review)}`);
  }

  // ── 読み直しで落ちた → 書き直しは Sonnet 5.5（12/8 までと同じ形）→ 2回目の読み直しは同じ前半（キャッシュの読み込み）
  {
    const { result, sent, meter } = await run([msg(GOOD, U.draft), msg(REVIEW_NG, U.review), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review2)]);
    const w = sent[2];
    check("読み直しで落ちたら書き直して公開（試行2・呼び出し4回）", result?.status === "generated" && result.attempts === 2 && sent.length === 4, `${result?.status} ${result?.attempts} ${sent.length}`);
    check("書き直しの要求：claude-sonnet-5-5・2026-12-08 までと同じ形（max_tokens 32,000・thinking と effort なし・事実シートにキャッシュの印）", isRewriteShape(w, system), keys(w));
    check(
      "書き直しの会話：最初の依頼・Haiku の原稿・指摘された文だけを直す依頼（user・assistant・user）",
      roles(w?.messages) === "user,assistant,user" && json(w?.messages?.[0]) === json(sent[0].messages?.[0]) && w?.messages?.[1]?.content === GOOD && /読み直し/.test(textOf(w?.messages?.[2]?.content)),
      roles(w?.messages),
    );
    check("2回目の読み直し：同じモデル・同じ形・同じ前半（system が1字も変わらない＝キャッシュを読める）", isReviewShape(sent[3]) && json(sent[3].system) === json(sent[1].system));
    const r = meter.roles;
    check(
      "役割ごとの記録：draft＝Haiku 1回・rewrite＝Sonnet 5.5 1回・review＝Sonnet 5.5 2回（2回目はキャッシュの読み込み）",
      r.draft?.model === "claude-haiku-5-5" && r.draft.calls === 1 && r.rewrite?.model === "claude-sonnet-5-5" && r.rewrite.calls === 1 && r.review?.model === "claude-sonnet-5-5" && r.review.calls === 2 && r.review.cacheRead === 52_000,
      json(r),
    );
    const expected = callCost("claude-haiku-5-5", U.draft) + callCost("claude-sonnet-5-5", U.rewrite) + callCost("claude-sonnet-5-5", U.review) + callCost("claude-sonnet-5-5", U.review2);
    check("費用の合計は、役割ごとの費用の和", Math.abs(meter.total - expected) < 1e-6, `${meter.total} ${expected}`);
  }

  // ── 機械の検査で落ちた → 書き直しは Sonnet 5.5
  {
    const { result, sent } = await run([msg(BAD, U.draft), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    check("機械の検査で落ちた原稿は読み直さずに書き直す（Haiku → Sonnet 5.5 → 読み直し・呼び出し3回）", result?.status === "generated" && result.attempts === 2 && sent.length === 3 && isReviewShape(sent[2]), `${result?.status} ${sent.length}`);
    check(
      "機械の検査のあとの書き直し：12/8 までと同じ形・会話は user・assistant（Haiku の原稿）・user（問題の一覧）",
      isRewriteShape(sent[1], system) && roles(sent[1]?.messages) === "user,assistant,user" && sent[1]?.messages?.[1]?.content === BAD && /前回の記事には次の問題がありました/.test(textOf(sent[1]?.messages?.[2]?.content)),
      keys(sent[1]),
    );
  }

  // ── JSON として読めない原稿 → 書き直しは Sonnet 5.5
  {
    const { result, sent } = await run([msg("記事を書きました（JSON ではない）", U.draft), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    check("JSON として読めない原稿のあとも Sonnet 5.5 で書き直す", result?.status === "generated" && isRewriteShape(sent[1], system) && roles(sent[1]?.messages) === "user,assistant,user", `${result?.status}`);
  }

  // ── 出力の上限（max_tokens）で止まった原稿 → 使わない（検査にも会話にも回さない）→ Sonnet 5.5 が最初の依頼から書く
  {
    const { result, sent, meter, logs } = await run([msg(GOOD, U.draft, "max_tokens"), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    check("max_tokens の原稿は、JSON として読めても使わない → 試行2で Sonnet 5.5 が書いて公開", result?.status === "generated" && result.attempts === 2 && sent.length === 3, `${result?.status} ${result?.attempts}`);
    check("max_tokens のあとの書き直し：12/8 までと同じ形・切れた原稿は会話に入れない（user の1件＝最初の依頼のまま）", isRewriteShape(sent[1], system) && roles(sent[1]?.messages) === "user" && json(plain(sent[1]?.messages)) === json(plain(sent[0]?.messages)), roles(sent[1]?.messages));
    check("max_tokens の呼び出しも費用に数える（draft 1回）・ログに stop_reason", meter.roles.draft?.calls === 1 && logs.some((l) => /stop_reason=max_tokens/.test(l)));
  }

  // ── 拒否（refusal）→ その題材は公開しない（送り直さない）
  {
    const { result, sent } = await run([msg("", U.draft, "refusal", { stop_details: { type: "refusal", category: "cyber", explanation: null } })]);
    check("拒否（refusal）：skipped・code refusal・呼び出し1回（送り直さない）", result?.status === "skipped" && result.code === "refusal" && result.attempts === 1 && sent.length === 1, `${result?.status} ${result?.code} ${sent.length}`);
  }

  // ── 読み直しが max_tokens で止まった → 読み直しだけをやり直す（記事の書き直しは求めない）
  {
    const { result, sent } = await run([msg(GOOD, U.draft), msg("", U.review, "max_tokens"), msg(REVIEW_OK, U.review2)]);
    check("読み直しが max_tokens で止まったら、読み直しだけを1回やり直す（同じ Sonnet 5.5・同じ形）", result?.status === "generated" && result.attempts === 1 && sent.length === 3 && isReviewShape(sent[2]) && json(sent[2].messages) === json(sent[1].messages), `${result?.status} ${sent.length}`);
  }

  // ── 安全網（最初の原稿）：400 invalid_request_error・404 not_found_error → Sonnet 5.5 の書き直しの形で1回
  for (const [status, type] of [
    [400, "invalid_request_error"],
    [404, "not_found_error"],
  ] as const) {
    const { result, sent, meter } = await run([apiError(status, type), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    const fb = result?.modelFallback;
    check(
      `安全網（最初の原稿 ${status} ${type}）：Sonnet 5.5 の書き直しの形（12/8 までと同じ）で1回だけ書き、公開まで進む`,
      result?.status === "generated" && sent.length === 3 && sent[0].model === "claude-haiku-5-5" && isRewriteShape(sent[1], system) && json(plain(sent[1].messages)) === json(plain(sent[0].messages)),
      `${result?.status} ${sent.map((b) => b.model).join(",")}`,
    );
    check(
      `安全網（${status}）：modelFallback（step・from・to・status・message）が結果に残る。役割 draft は Sonnet 5.5 が答えた`,
      fb?.step === "試行1（最初の原稿）" && fb.from === "claude-haiku-5-5" && fb.to === "claude-sonnet-5-5" && fb.status === status && fb.message.includes(type) && result?.draftModel === "claude-sonnet-5-5" && meter.roles.draft?.model === "claude-sonnet-5-5",
      json(fb),
    );
  }
  {
    const { error, sent } = await run([apiError(400, "invalid_request_error"), apiError(400, "invalid_request_error")]);
    check("安全網の送り直しも 400 なら、それ以上は送らない（失敗のまま・呼び出し2回）", error instanceof Anthropic.BadRequestError && !(error instanceof UsageLimitError) && sent.length === 2, String(error));
  }

  // ── 安全網（読み直し）：400・404 → claude-sonnet-5 で1回（同じ形）。その記事の残りの読み直しも claude-sonnet-5
  {
    const { result, sent } = await run([msg(GOOD, U.draft), apiError(400, "invalid_request_error"), msg(REVIEW_OK, U.review)]);
    const fb = result?.modelFallback;
    const same = (k: string) => json(sent[2]?.[k]) === json(sent[1]?.[k]);
    check(
      "安全網（読み直し 400）：claude-sonnet-5 で1回読み直す（max_tokens・thinking・effort・system・messages は同じ）",
      result?.status === "generated" && sent.length === 3 && isReviewShape(sent[2], "claude-sonnet-5") && ["max_tokens", "thinking", "output_config", "system", "messages"].every(same),
      `${result?.status} ${sent.map((b) => b.model).join(",")}`,
    );
    check(
      "安全網（読み直し 400）：modelFallback が残る・公開する記事の読み直しの欄は claude-sonnet-5",
      fb?.step === "試行1（読み直し）" && fb.from === "claude-sonnet-5-5" && fb.to === "claude-sonnet-5" && fb.status === 400 && /reviewer: "claude-sonnet-5"/.test(result?.markdown ?? ""),
      json(fb),
    );
  }
  {
    const { result, sent, meter } = await run([msg(GOOD, U.draft), apiError(404, "not_found_error"), msg(REVIEW_NG, U.review), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review2)]);
    check(
      "安全網（読み直し 404）のあと：書き直しは Sonnet 5.5、2回目の読み直しははじめから claude-sonnet-5（同じ 404 を繰り返さない）",
      result?.status === "generated" && sent.length === 5 && isRewriteShape(sent[3], system) && isReviewShape(sent[4], "claude-sonnet-5"),
      sent.map((b) => b.model).join(","),
    );
    check("役割 review のモデルは「claude-sonnet-5」（404 の呼び出しは答えが無いので数えない）", meter.roles.review?.model === "claude-sonnet-5" && meter.roles.review.calls === 2, json(meter.roles.review));
  }
  {
    const { error, sent } = await run([msg(GOOD, U.draft), apiError(400, "invalid_request_error"), apiError(400, "invalid_request_error")]);
    check("読み直しの安全網（claude-sonnet-5）も 400 なら、それ以上は送らない（Opus には行かない・呼び出し3回）", error instanceof Anthropic.BadRequestError && sent.length === 3 && sent[2].model === "claude-sonnet-5", String(error));
  }

  // ── 429・5xx では送り直さない（SDK の再試行に任せる。ほかのモデルに替えない）
  for (const [status, type] of [
    [429, "rate_limit_error"],
    [500, "api_error"],
    [529, "overloaded_error"],
  ] as const) {
    const a = await run([apiError(status, type), msg(GOOD, U.rewrite)]);
    check(`最初の原稿の ${status}（${type}）：ほかのモデルに送り直さない（失敗のまま・呼び出し1回）`, a.error instanceof Anthropic.APIError && a.error.status === status && !(a.error instanceof UsageLimitError) && a.sent.length === 1, String(a.error));
    const b = await run([msg(GOOD, U.draft), apiError(status, type), msg(REVIEW_OK, U.review)]);
    check(`読み直しの ${status}（${type}）：ほかのモデルに送り直さない（呼び出し2回）`, b.error instanceof Anthropic.APIError && b.error.status === status && b.sent.length === 2, String(b.error));
  }

  // ── API の利用上限：送り直さず、ほかのモデルにも替えず、UsageLimitError（code api-usage-limit）で止める
  for (const [name, limit] of LIMITS) {
    const e = limit();
    check(`利用上限の見分け（${name}）：usageLimitError は true・安全網の対象（rejectedRequest）にはしない`, usageLimitError(e) && rejectedRequest(e) === null);
    const a = await run([limit, msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    check(
      `利用上限（${name}・最初の原稿）：Sonnet に送り直さない（呼び出し1回）・UsageLimitError・理由は api-usage-limit`,
      a.error instanceof UsageLimitError && a.error.code === "api-usage-limit" && /^api-usage-limit/.test(a.error.message) && a.error.step === "試行1（最初の原稿）" && a.sent.length === 1,
      String(a.error),
    );
    const b = await run([msg(GOOD, U.draft), limit, msg(REVIEW_OK, U.review)]);
    check(`利用上限（${name}・読み直し）：claude-sonnet-5 に送り直さない（呼び出し2回）`, b.error instanceof UsageLimitError && b.error.step === "試行1（読み直し）" && b.sent.length === 2, String(b.error));
  }
  {
    const limit = LIMITS[0][1];
    const a = await run([apiError(400, "invalid_request_error"), limit]);
    check("利用上限（最初の原稿の安全網の送り直しで）：そこで止める（呼び出し2回・UsageLimitError）", a.error instanceof UsageLimitError && a.sent.length === 2, String(a.error));
    const b = await run([msg(GOOD, U.draft), apiError(400, "invalid_request_error"), limit]);
    check("利用上限（読み直しの安全網 claude-sonnet-5 で）：そこで止める（呼び出し3回・UsageLimitError）", b.error instanceof UsageLimitError && b.sent.length === 3, String(b.error));
    const c = await run([msg(GOOD, U.draft), msg(REVIEW_NG, U.review), limit]);
    check("利用上限（Sonnet 5.5 の書き直しで）：そこで止める（呼び出し3回・UsageLimitError・step は試行2）", c.error instanceof UsageLimitError && c.error.step === "試行2（書き直し）" && c.sent.length === 3, String(c.error));
    check("利用上限で止まるまでに使った量は記録に残る（draft 1回・review 1回）", c.meter.roles.draft?.calls === 1 && c.meter.roles.review?.calls === 1 && !c.meter.roles.rewrite, json(c.meter.roles));
  }

  // ── 入力が 100K トークンを超える見込み → はじめから Sonnet 5.5（Haiku 5.5 は 100K 超で料金が5倍）
  check(
    "draftFits：Haiku は見込み 100K トークン（文字数 × 1.0）まで。超えたら使わない。Haiku 以外は制限しない",
    draftFits("字".repeat(DRAFT_PROMPT_TOKEN_LIMIT), "claude-haiku-5-5") && !draftFits("字".repeat(DRAFT_PROMPT_TOKEN_LIMIT + 1), "claude-haiku-5-5") && draftFits("字".repeat(300_000), "claude-sonnet-5-5"),
  );
  check(
    `いまの system（この題材の部分集合 ${system.length.toLocaleString("en-US")} 字・事実シートの全文なら ${fullSystem.length.toLocaleString("en-US")} 字）は、どちらも Haiku で書ける（100K の見込みより小さい）`,
    draftFits(system, "claude-haiku-5-5") && draftFits(fullSystem, "claude-haiku-5-5") && fullSystem.length < 90_000 && system.length < fullSystem.length,
    `${system.length} ${fullSystem.length}`,
  );
  {
    // 部分集合で system が小さくなったので、切り口を長くして 100K を超えさせる
    const { result, sent, logs } = await run([msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)], { topic: { ...TOPIC, angle: "長い切り口。".repeat(16_000) } });
    check(
      "入力の見込みが 100K を超えたら、最初の原稿から Sonnet 5.5（12/8 までと同じ形）で書き、理由をログに残す",
      result?.status === "generated" && isRewriteShape(sent[0], system) && result.draftModel === "claude-sonnet-5-5" && logs.some((l) => /100K を超える/.test(l)),
      `${result?.status} ${sent[0]?.model}`,
    );
  }
  {
    const { result, sent } = await run([msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)], { draftModel: "claude-sonnet-5-5" });
    check("最初の原稿のモデルを書き直しと同じにしたら（ANTHROPIC_DRAFT_MODEL）、はじめから 12/8 までと同じ形", result?.status === "generated" && isRewriteShape(sent[0], system), keys(sent[0]));
  }

  // ── 事実シートの部分集合（2026-12-10 から）：3つの役割に同じもの・出典の一覧も同じ部分集合から
  {
    const { result, sent } = await run([msg(BAD, U.draft), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    const reviewSystem = sent[2]?.system?.[0]?.text ?? "";
    check(
      `事実シートの部分集合：この題材では ${subset.headings.length} 節・${facts.length.toLocaleString("en-US")} 字（全文 ${fullFacts.length.toLocaleString("en-US")} 字の ${Math.round((facts.length / fullFacts.length) * 100)}%）`,
      result?.status === "generated" && facts.length < fullFacts.length * 0.5 && subset.missingFacts.length === 0,
      `${facts.length}`,
    );
    check(
      "最初の原稿・書き直し・読み直しに、まったく同じ部分集合を渡す（原稿と書き直しの system は同じ文字列・読み直しは校閲者の前置き＋同じ部分集合）",
      sent[0]?.system?.[0]?.text === system && sent[1]?.system?.[0]?.text === system && reviewSystem.endsWith(`\n\n${facts}`) && !reviewSystem.includes(fullFacts),
    );
    const urls = (textOf(sent[0]?.messages?.[0]?.content).match(/^- 出典に使ってよいURL（[^）]*）: (.*)$/m)?.[1] ?? "").split(" , ");
    check(
      "依頼の「出典に使ってよいURL」は、部分集合にある URL だけ（全文の URL は渡さない）",
      json(urls) === json([...allowedSourceUrls(facts)]) && urls.length < allowedSourceUrls(fullFacts).size,
      `${urls.length} / ${allowedSourceUrls(fullFacts).size}`,
    );
  }
  // ── 2回書き直す：前の書き直しの会話が、次の書き直しの前半にそのまま入る（キャッシュを読める）。印は最後の user の発言だけ
  {
    const { result, sent } = await run([msg(BAD, U.draft), msg(BAD, U.rewrite), msg(GOOD, U.rewrite), msg(REVIEW_OK, U.review)]);
    check(
      "2回書き直す：どちらも 12/8 までと同じ形＋最後の user の発言だけに印（system と合わせて2か所）",
      result?.status === "generated" && result.attempts === 3 && sent.length === 4 && isRewriteShape(sent[1], system) && isRewriteShape(sent[2], system),
      `${result?.status} ${sent.length}`,
    );
    check(
      "2回目の書き直しの会話は、1回目の書き直しの会話（印を外したもの）＋前の書き直しの原稿＋指摘（前半が1字も変わらない）",
      roles(sent[2]?.messages) === "user,assistant,user,assistant,user" && json(plain(sent[2]?.messages).slice(0, 3)) === json(plain(sent[1]?.messages)) && sent[2]?.messages?.[3]?.content === BAD,
      roles(sent[2]?.messages),
    );
    const original: Anthropic.MessageParam[] = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }];
    const marked = markLastUserTurn(original);
    check("markLastUserTurn は写しに印を付け、元の会話は変えない", json(original) === '[{"role":"user","content":"a"},{"role":"assistant","content":"b"},{"role":"user","content":"c"}]' && lastUserMarked(marked as Sent["messages"]));
  }
  // ── 自動の題材の factsUsed：その文が載っている節を渡す。事実シートに無ければ、API を呼ばずに保留（facts-missing）
  {
    const fireLine = fullFacts.split(/\r?\n/).find((l) => /^- /.test(l) && l.includes("kWh") && fullFacts.indexOf(l) > fullFacts.indexOf("火災予防条例")) ?? "";
    const auto = { ...TOPIC, slug: "selftest-auto-topic", source: "auto" as const, factsUsed: [fireLine.replace(/^- /, "")] };
    const a = await run([msg(GOOD, U.draft), msg(REVIEW_OK, U.review)], { topic: auto });
    check(
      "factsUsed の文が載っている節（ここでは火災予防条例の節）を、題材のカテゴリに無くても渡す",
      fireLine.length > 20 && !subset.text.includes(fireLine) && (a.sent[0]?.system?.[0]?.text ?? "").includes(fireLine),
      fireLine.slice(0, 40),
    );
    const b = await run([], { topic: { ...auto, factsUsed: ["この文は事実シートに無い、試験のための文です。"] } });
    check(
      "factsUsed が事実シートに無い題材は書かない（skipped・code facts-missing・API の呼び出し0回）",
      b.result?.status === "skipped" && b.result.code === "facts-missing" && b.result.attempts === 0 && b.sent.length === 0 && (b.result.errors ?? []).length === 1,
      `${b.result?.status} ${b.result?.code} ${b.sent.length}`,
    );
  }

  // ── 料金表
  check(
    "料金：Haiku 5.5 は 100K 以下 $0.10/$0.50、超えたら $0.50/$2.50。Sonnet 5.5 のキャッシュの書き込みは入力の 1.25 倍・読み込み $0.10。Sonnet 5 の読み込み $0.20",
    Math.abs(callCost("claude-haiku-5-5", { input_tokens: 100_000, output_tokens: 1_000 }) - 0.0105) < 1e-9 &&
      Math.abs(callCost("claude-haiku-5-5", { input_tokens: 120_000, output_tokens: 1_000 }) - 0.0625) < 1e-9 &&
      Math.abs(callCost("claude-sonnet-5-5", { input_tokens: 1_000, output_tokens: 1_000, cache_creation_input_tokens: 10_000, cache_read_input_tokens: 20_000 }) - 0.039) < 1e-9 &&
      Math.abs(callCost("claude-sonnet-5", { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 }) - 0.2) < 1e-9,
  );
  {
    const m = new UsageMeter();
    m.add("review", "claude-sonnet-5-5", U.review);
    m.add("review", "claude-sonnet-5", U.review2);
    check("同じ役割で安全網のモデルに替わったら、モデルを「+」でつなぐ", m.roles.review?.model === "claude-sonnet-5-5+claude-sonnet-5" && m.roles.review.calls === 2, json(m.roles.review));
  }

  // ── Opus に行かない
  check(`どの要求も Opus に行っていない（この試験で送った ${allSent.length} 件）`, allSent.length > 0 && allSent.every((b) => !/opus/i.test(String(b.model))), [...new Set(allSent.map((b) => b.model))].join(","));
  const code = ["lib/blog-generator/generate.ts", "lib/blog-generator/auto-topics.ts", "app/api/cron/generate-post/route.ts", "scripts/generate-blog-post.ts"].map((f) => [f, fs.readFileSync(path.join(process.cwd(), f), "utf8")] as const);
  const withOpus = code.filter(([, s]) => /["'`]claude-opus/.test(s)).map(([f]) => f);
  check("書く・読み直す・題材の仕組みのコードに Opus のモデル名が無い（料金表 usage.ts を除く）", withOpus.length === 0, withOpus.join(","));

  console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
