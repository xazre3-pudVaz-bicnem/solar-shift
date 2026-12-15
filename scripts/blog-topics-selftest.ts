#!/usr/bin/env tsx
/**
 * SOLAR SHIFT｜題材を自動で足す仕組み（2026-12-07 から。lib/blog-generator/auto-topics.ts）の自己テスト。
 * API も Vercel Blob も呼ばない（メモリーの中の Blob と、作り物の Claude の返答で確かめる）。
 *
 *   npm run blog:topics-selftest
 *
 *   - 書ける題材が少ない → 足す → Blob に保存される → 記事の回がその題材を使う（人が書いた題材を使い切ったあと、古い順）
 *   - 重複・事実シートに無い根拠・形の誤り・禁止表現・取り合い・事実シートに無い数値・使えないリンク・使われた slug は落ちる
 *   - 呼び出しの失敗 → failed、何も保存しない、鍵は消える
 *   - 書ける題材が30本以上 → API を呼ばない
 *   - 人が書いた題材が先
 *   - 鍵（実行中なら何もしない・15分より古い鍵は引き継ぐ）、ファイルの項目は消さない、壊れたファイルは上書きしない
 *   - 実行の記録の名前（topics・added）、その日に落ちた題材（記録の中の failedTopics も読む）、同じ日には選び直さない
 *   - 題材を考える呼び出し（2026-12-07 夜から claude-haiku-5-5。2026-12-09 から effort medium）：送る要求の中身（モデル・adaptive・effort medium・64,000・ストリーミング・
 *     キャッシュの印・temperature などを送らない）、思考のブロックが先の返答、出力の上限（max_tokens）と拒否（refusal）は失敗にして候補を使わない、
 *     上限に達したら候補を半分にして1回だけ呼び直す、安全網（400 invalid_request_error・404 not_found_error だけ、前のモデル・前の形で1回送り直し、
 *     modelFallback を記録に残す。429・5xx・時間切れ・拒否では送り直さない）
 * 記事の公開済みの本数・今日の日付には左右されない（既存の記事は、人が書いた題材から作った作り物）。
 */
import Anthropic from "@anthropic-ai/sdk";
import { memoryBlobOps, parseRunPath, runPath, TOPICS_LOCK_PATH, TOPICS_STATE_PATH } from "../lib/blog-blob";
import { BlobStore, LOCK_STALE_MS } from "../lib/blog-generator/store";
import { allowedInternalPaths, generateArticle, isBuyerIntentTopic, pickTopic, unusedTopics } from "../lib/blog-generator/generate";
import {
  anthropicTopicCall,
  readAutoTopicsState,
  replenishTopics,
  sumTopicUsage,
  topicsModel,
  validateCandidates,
  quotableFacts,
  parseCandidates,
  supportsEffort,
  DEFAULT_TOPICS_MODEL,
  TOPICS_EFFORT,
  TOPICS_MAX_TOKENS,
  TOPICS_PREVIOUS,
  MIN_UNUSED_TOPICS,
  TITLE_NEAR,
  type ModelFallback,
  type TopicCall,
  type TopicCallResult,
} from "../lib/blog-generator/auto-topics";
import { topics } from "../lib/blog-generator/topics";
import { loadFacts, allowedYenAmounts } from "../lib/blog-generator/facts";
import { buildFactIndex } from "../lib/blog-generator/claims";
import type { ExistingPost } from "../lib/blog-generator/validate";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const facts = loadFacts();

/** 事実シートの節から、箇条書きの1行をそのまま取る（事実シートが変わっても、そこにある文で試す） */
function lineFrom(heading: string, includes: string): string {
  const start = facts.indexOf(heading);
  if (start === -1) throw new Error(`事実シートに「${heading}」の節がありません（試験のデータを直してください）`);
  const section = facts.slice(start, facts.indexOf("\n## ", start + heading.length) === -1 ? undefined : facts.indexOf("\n## ", start + heading.length));
  const line = section.split(/\r?\n/).find((l) => l.startsWith("- ") && l.includes(includes));
  if (!line) throw new Error(`「${heading}」の節に「${includes}」を含む行がありません（試験のデータを直してください）`);
  return line.slice(2).trim();
}

const QUOTE_A = lineFrom("## 停電時の自立運転", "自立運転機能");
const QUOTE_B = lineFrom("### 自立運転で使える電力", "炊飯器");
const QUOTE_WORKS = lineFrom("## 施工事例", "K様");

// 人が書いた題材を、すべて記事にしたことにする（作り物。書ける人の題材は0本）
const allWritten: ExistingPost[] = topics.map((t) => ({ slug: t.slug, title: t.title, intent: t.intent, body: t.angle }));

const VALID_A = {
  title: "停電したら太陽光の電気をどう使う？自立運転への切り替え手順",
  slug: "selftest-blackout-self-sustaining-steps",
  intent: "停電 太陽光 自立運転 切り替え 手順 コンセント",
  searchIntent: "停電のときに、自宅の太陽光発電の電気を使う手順を知りたい",
  angle:
    "資源エネルギー庁の資料にある自立運転の使い方を、順番どおりに説明する。自立運転用コンセントの位置の確認、取扱説明書での切り替え方法の確認、ブレーカーの操作、復旧したら元へ戻すこと。メーカーや機種で操作が違うので、取扱説明書を確かめる。",
  category: "blackout",
  links: ["/guide/blackout", "/area/katsushika"],
  local: false,
  factsUsed: [QUOTE_A],
};
const VALID_B = {
  title: "自立運転のコンセントで使える家電：太陽光発電協会の説明",
  slug: "selftest-self-sustaining-outlet-appliances",
  intent: "太陽光 自立運転 使える家電 テレビ 炊飯器",
  searchIntent: "停電中に自立運転のコンセントで、どの家電が使えるのかを知りたい",
  angle:
    "太陽光発電協会が説明している、自立運転機能で使える電気の範囲と、電源として使える家電の例（テレビ・炊飯器・電気ポット・携帯電話の充電器）。使える電力は日射量で変わること。資源エネルギー庁の資料には上限が書かれていないこと。",
  category: "blackout",
  links: ["/guide/blackout", "/area/katsushika"],
  local: false,
  factsUsed: [QUOTE_B],
};
// 落ちるべき候補（理由の手がかりつき）。先に並べる（合格した候補と比べられて、別の理由が混ざらないように）
const BAD: { name: string; c: Record<string, unknown>; expect: RegExp }[] = [
  { name: "人が書いた題材と同じ題名", c: { ...VALID_A, slug: "selftest-dup-title", title: topics[0].title }, expect: /題名が近い/ },
  { name: "事実シートに無い根拠", c: { ...VALID_A, slug: "selftest-unknown-fact", factsUsed: ["この文は事実シートにありません。作り物の文です。"] }, expect: /factsUsed が事実シートに無い/ },
  { name: "書けない節（施工事例）からの根拠", c: { ...VALID_A, slug: "selftest-works-fact", factsUsed: [QUOTE_WORKS] }, expect: /factsUsed が事実シートに無い/ },
  { name: "形の誤り（slug・links が無い）", c: { title: VALID_A.title, intent: VALID_A.intent, angle: VALID_A.angle, category: "blackout", factsUsed: [QUOTE_A] }, expect: /形:/ },
  { name: "禁止表現（必ずもらえる）", c: { ...VALID_A, slug: "selftest-banned", title: "停電の備えの補助金は必ずもらえる？自立運転の基本" }, expect: /title: 断定表現/ },
  { name: "固定ページと取り合う検索語", c: { ...VALID_A, slug: "selftest-cannibal", intent: "葛飾区 太陽光 補助金" }, expect: /固定ページ/ },
  { name: "事実シートに無い数値", c: { ...VALID_A, slug: "selftest-number", title: "停電に備えて蓄電池は987kWhあれば足りる？自立運転の考え方" }, expect: /事実シートに無い数値/ },
  { name: "リンクしてよいパスでない", c: { ...VALID_A, slug: "selftest-bad-link", links: ["/guide/blackout", "/no-such-page"] }, expect: /リンクしてよいパスでない/ },
  { name: "人が書いた題材の slug", c: { ...VALID_A, slug: topics[0].slug }, expect: /すでに使われている/ },
  { name: "台帳に無いカテゴリ", c: { ...VALID_A, slug: "selftest-no-category", category: "no-such-category" }, expect: /カテゴリ「no-such-category」が無い/ },
];
const CANDIDATES = [...BAD.map((b) => b.c), VALID_A, VALID_B];

/** 作り物の Claude：決まった JSON を返し、呼ばれた回数を数える */
function mockCall(text: string | (() => string) = JSON.stringify({ topics: CANDIDATES })): TopicCall & { count: number } {
  const fn = (async () => {
    fn.count += 1;
    return { text: typeof text === "function" ? text() : text, stopReason: "end_turn", usage: { input: 1000, output: 500 } };
  }) as unknown as TopicCall & { count: number };
  fn.count = 0;
  return fn;
}
const DEADLINE = () => Date.now() + 600_000;

type Sent = Record<string, unknown>;
/** 作り物の Anthropic クライアント：messages.stream に渡した要求をそのまま残し、決まった返答（Error なら失敗）を順に返す */
function fakeClient(replies: (() => unknown)[]) {
  const sent: Sent[] = [];
  const client = {
    messages: {
      stream: (body: Sent) => {
        sent.push(body);
        const reply = replies[Math.min(sent.length - 1, replies.length - 1)];
        return {
          abort() {},
          finalMessage: async () => {
            const r = reply();
            if (r instanceof Error) throw r;
            return r;
          },
        };
      },
    },
  };
  return { client: client as unknown as Anthropic, sent };
}
/** 作り物の返答。思考のブロックを先に置く（Claude 5 系は思考のブロックから始まることがある） */
const reply = (text: string, stop_reason = "end_turn", extra: Record<string, unknown> = {}) => () => ({
  content: [
    { type: "thinking", thinking: "", signature: "selftest" },
    { type: "text", text },
  ],
  stop_reason,
  stop_details: null,
  usage: { input_tokens: 9000, cache_creation_input_tokens: 57000, cache_read_input_tokens: 0, output_tokens: 30000 },
  ...extra,
});
/** 作り物の API の失敗（SDK と同じ作り方：状態コードと error.type から、BadRequestError・NotFoundError などになる） */
const apiError = (status: number, type: string) => () => Anthropic.APIError.generate(status, { type: "error", error: { type, message: `作り物の ${status} ${type}` } }, undefined, new Headers());
const REQ = { system: "事実シート（作り物）", user: "題材の候補を16件考えてください（作り物）", timeoutMs: 5_000 };
/** 送ってはいけない項目（Claude 5 系で 400 になる・使わない決まり） */
const FORBIDDEN_KEYS = ["temperature", "top_p", "top_k", "fallbacks", "tool_choice", "tools", "stop_sequences"];

/** 作り物の題材の呼び出し：決まった返答（Error なら失敗）を順に返し、受け取った要求を残す */
function scriptedCall(replies: (Partial<TopicCallResult> | Error)[]) {
  const reqs: Parameters<TopicCall>[0][] = [];
  const fn: TopicCall = async (req) => {
    reqs.push(req);
    const r = replies[Math.min(reqs.length - 1, replies.length - 1)];
    if (r instanceof Error) throw r;
    return { text: "", stopReason: "end_turn", usage: { input: 1000, output: 500 }, ...r };
  };
  return { fn, reqs };
}
/** 頼んだ候補の数（題材の呼び出しの user の文から） */
const askedIn = (user: string) => Number(user.match(/候補を、(\d+)件考えて/)?.[1] ?? NaN);

async function main() {
  // ── 機械の検査（候補を1件ずつ）
  {
    const v = validateCandidates(CANDIDATES, {
      existing: allWritten,
      auto: [],
      quotable: quotableFacts(facts),
      factIndex: buildFactIndex(facts),
      yen: allowedYenAmounts(),
      allowedPaths: allowedInternalPaths(allWritten),
      now: "2026-12-07T00:00:00.000Z",
    });
    check(
      "正しい候補2件だけが通る",
      v.accepted.map((t) => t.slug).join(",") === `${VALID_A.slug},${VALID_B.slug}`,
      `${v.accepted.map((t) => t.slug).join(",")} / 落ちた理由: ${v.rejected
        .filter((r) => r.slug === VALID_A.slug || r.slug === VALID_B.slug)
        .flatMap((r) => r.reasons)
        .join(" / ")}`,
    );
    check("通った候補には source: auto・createdAt・factsUsed・searchIntent が付く", v.accepted.every((t) => t.source === "auto" && t.createdAt === "2026-12-07T00:00:00.000Z" && (t.factsUsed?.length ?? 0) > 0 && Boolean(t.searchIntent)));
    BAD.forEach((b, i) => {
      const r = v.rejected[i];
      check(`落とす：${b.name}`, Boolean(r && r.reasons.some((x) => b.expect.test(x))), r ? r.reasons.join(" / ") : "（落ちていない）");
    });
    check(`題名の近さの基準は 0.5（人が書いた題名どうしの最大 0.480＋0.05 と 0.5 の低い方）`, TITLE_NEAR === 0.5);
  }

  // ── 返答の読み取り
  check("返答の読み取り：{ topics: [...] }・コードフェンスつき・配列だけ", parseCandidates('```json\n{"topics":[{"a":1}]}\n```').length === 1 && parseCandidates('[{"a":1},{"b":2}]').length === 2);
  let parseThrew = false;
  try {
    parseCandidates('{"topics": [ {"title": "途中で切れた');
  } catch {
    parseThrew = true;
  }
  check("返答が途中で切れていたら（JSON でなければ）例外", parseThrew);

  // ── 題材を考えるモデルの設定（2026-12-07 夜から。記事を書くモデルとは別）
  check(
    `題材のモデルの既定は ${DEFAULT_TOPICS_MODEL}・effort ${TOPICS_EFFORT}・出力の上限 ${TOPICS_MAX_TOKENS}（thinking と effort は Claude 5 系だけに渡す）`,
    DEFAULT_TOPICS_MODEL === "claude-haiku-5-5" &&
      TOPICS_EFFORT === "medium" &&
      TOPICS_MAX_TOKENS === 64000 &&
      supportsEffort("claude-haiku-5-5") &&
      supportsEffort("claude-sonnet-5-5") &&
      supportsEffort("claude-opus-5-5") &&
      !supportsEffort("claude-haiku-4-5") &&
      !supportsEffort("claude-sonnet-4-5-20250929"),
  );
  check("安全網で送り直す前の形：claude-sonnet-5-5・32,000・effort medium（2026-12-07 に本番で動いていた形）", TOPICS_PREVIOUS.model === "claude-sonnet-5-5" && TOPICS_PREVIOUS.maxTokens === 32000 && TOPICS_PREVIOUS.effort === "medium");
  {
    const saved = { writer: process.env.ANTHROPIC_MODEL, topics: process.env.ANTHROPIC_TOPICS_MODEL };
    const restore = (k: "ANTHROPIC_MODEL" | "ANTHROPIC_TOPICS_MODEL", v: string | undefined) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    };
    process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
    delete process.env.ANTHROPIC_TOPICS_MODEL;
    const byDefault = topicsModel();
    process.env.ANTHROPIC_TOPICS_MODEL = "  claude-sonnet-5-5 ";
    const byEnv = topicsModel();
    process.env.ANTHROPIC_TOPICS_MODEL = "";
    const byEmpty = topicsModel();
    restore("ANTHROPIC_MODEL", saved.writer);
    restore("ANTHROPIC_TOPICS_MODEL", saved.topics);
    check(
      "題材のモデルは記事を書くモデル（ANTHROPIC_MODEL）に引きずられない。ANTHROPIC_TOPICS_MODEL で変えられる（空なら既定）",
      byDefault === "claude-haiku-5-5" && byEnv === "claude-sonnet-5-5" && byEmpty === "claude-haiku-5-5",
      `${byDefault} / ${byEnv} / ${byEmpty}`,
    );
  }

  // ── 題材を考える呼び出しで送る要求（作り物のクライアント。API は呼ばない）
  const NEW = { ...REQ, model: DEFAULT_TOPICS_MODEL, maxTokens: TOPICS_MAX_TOKENS };
  const ONE = JSON.stringify({ topics: [VALID_A] });
  const shown = (b: Sent | undefined) => JSON.stringify({ ...(b ?? {}), system: "…", messages: "…" });
  {
    const { client, sent } = fakeClient([reply(ONE)]);
    const r = await anthropicTopicCall({ client })({ ...NEW, step: "topics-call-1" });
    const body: Sent = sent[0] ?? {};
    const system = body.system as { type?: string; text?: string; cache_control?: { type?: string } }[] | undefined;
    const messages = body.messages as { role?: string; content?: unknown }[] | undefined;
    check(
      "送る要求：claude-haiku-5-5・max_tokens 64,000・thinking { type: adaptive }・output_config { effort: medium }・ストリーミング（messages.stream）",
      sent.length === 1 && body.model === "claude-haiku-5-5" && body.max_tokens === 64000 && JSON.stringify(body.thinking) === '{"type":"adaptive"}' && JSON.stringify(body.output_config) === '{"effort":"medium"}',
      shown(body),
    );
    check(
      "送る要求：事実シートの system にキャッシュの印（ephemeral）・messages は user の1件だけ（assistant の先出しなし）",
      system?.length === 1 && system[0].type === "text" && system[0].text === REQ.system && system[0].cache_control?.type === "ephemeral" && messages?.length === 1 && messages[0].role === "user" && messages[0].content === REQ.user,
    );
    check(
      "送る要求：temperature・top_p・top_k・fallbacks・tool_choice などを送らない・budget_tokens なし・thinking を止めない",
      FORBIDDEN_KEYS.every((k) => !(k in body)) && !JSON.stringify(body).includes("budget_tokens") && !JSON.stringify(body.thinking ?? {}).includes("disabled"),
      Object.keys(body).join(","),
    );
    check("送る要求の項目はこれだけ（max_tokens・messages・model・output_config・system・thinking）", Object.keys(body).sort().join(",") === "max_tokens,messages,model,output_config,system,thinking", Object.keys(body).sort().join(","));
    check("思考のブロックが先の返答：text のブロックだけを読む（content[0] を読まない）", r.text === ONE && r.stopReason === "end_turn" && r.model === "claude-haiku-5-5" && !r.modelFallback, r.text.slice(0, 60));
    check("使ったトークン数：入力はキャッシュの分を含めた合計・キャッシュの内訳も残す", r.usage?.input === 66000 && r.usage.output === 30000 && r.usage.cacheCreation === 57000 && r.usage.cacheRead === 0, JSON.stringify(r.usage));
  }
  {
    const { client, sent } = fakeClient([reply("", "refusal", { stop_details: { type: "refusal", category: "cyber", explanation: null } })]);
    const r = await anthropicTopicCall({ client })(NEW);
    check("拒否（refusal）は送り直さない・分類（stop_details.category）を返す", sent.length === 1 && r.stopReason === "refusal" && r.stopCategory === "cyber" && !r.modelFallback, `${r.stopReason} ${r.stopCategory}`);
  }

  // ── 安全網：新しいモデルへの要求が断られたら（400 invalid_request_error・404 not_found_error）、前のモデル・前の形で1回だけ送り直す
  for (const [status, type] of [
    [400, "invalid_request_error"],
    [404, "not_found_error"],
  ] as const) {
    const { client, sent } = fakeClient([apiError(status, type), reply(ONE)]);
    const call = anthropicTopicCall({ client });
    const r = await call({ ...NEW, step: "topics-call-1" });
    const again: Sent = sent[1] ?? {};
    check(
      `安全網（${status} ${type}）：前のモデル・前の形（claude-sonnet-5-5・32,000・effort medium・thinking の指定なし）で1回だけ送り直す`,
      sent.length === 2 &&
        again.model === "claude-sonnet-5-5" &&
        again.max_tokens === 32000 &&
        JSON.stringify(again.output_config) === '{"effort":"medium"}' &&
        Object.keys(again).sort().join(",") === "max_tokens,messages,model,output_config,system" &&
        JSON.stringify(again.system) === JSON.stringify(sent[0].system) &&
        JSON.stringify(again.messages) === JSON.stringify(sent[0].messages),
      shown(again),
    );
    const fb = r.modelFallback;
    check(
      `安全網（${status}）：結果に modelFallback（step・from・to・status・message）。答えたモデルは前のモデル`,
      fb?.step === "topics-call-1" && fb.from === "claude-haiku-5-5" && fb.to === "claude-sonnet-5-5" && fb.status === status && fb.message.includes(type) && r.model === "claude-sonnet-5-5" && r.text === ONE,
      JSON.stringify(fb),
    );
    const r2 = await call({ ...NEW, step: "topics-call-2" });
    check(`安全網（${status}）：同じ実行の次の呼び出しは、はじめから前の形で送る（同じ ${status} を繰り返さない）`, sent.length === 3 && sent[2].model === "claude-sonnet-5-5" && sent[2].max_tokens === 32000 && r2.model === "claude-sonnet-5-5" && r2.modelFallback?.step === "topics-call-1");
  }
  for (const [status, type] of [
    [429, "rate_limit_error"],
    [500, "api_error"],
    [529, "overloaded_error"],
  ] as const) {
    const { client, sent } = fakeClient([apiError(status, type), reply(ONE)]);
    let err: unknown = null;
    try {
      await anthropicTopicCall({ client })(NEW);
    } catch (e) {
      err = e;
    }
    check(`安全網は ${status}（${type}）では送り直さない（失敗のまま）`, sent.length === 1 && err instanceof Anthropic.APIError && err.status === status && !(err as { modelFallback?: unknown }).modelFallback, String(err));
  }
  {
    const { client, sent } = fakeClient([apiError(400, "invalid_request_error"), reply(ONE)]);
    let err: unknown = null;
    try {
      await anthropicTopicCall({ client })({ ...NEW, model: TOPICS_PREVIOUS.model });
    } catch (e) {
      err = e;
    }
    check("前のモデル（claude-sonnet-5-5）そのものが断られたときは送り直さない", sent.length === 1 && err instanceof Anthropic.BadRequestError);
  }
  {
    const { client, sent } = fakeClient([apiError(404, "not_found_error"), apiError(500, "api_error")]);
    let err: unknown = null;
    try {
      await anthropicTopicCall({ client })({ ...NEW, step: "topics-call-1" });
    } catch (e) {
      err = e;
    }
    const fb = (err as { modelFallback?: ModelFallback } | null)?.modelFallback;
    check("送り直しも失敗したら、その失敗のまま（3回目は送らない・送り直したことは modelFallback に残す）", sent.length === 2 && err instanceof Anthropic.InternalServerError && fb?.status === 404 && fb.to === "claude-sonnet-5-5", String(err));
  }
  {
    // 終わらない呼び出し：制限時間で打ち切る（abort → APIUserAbortError）。時間切れは安全網の対象ではない
    let streams = 0;
    const hanging = {
      messages: {
        stream: () => {
          streams += 1;
          let stop: (e: Error) => void = () => {};
          const pending = new Promise<never>((_, reject) => (stop = reject));
          return { abort: () => stop(new Anthropic.APIUserAbortError()), finalMessage: () => pending };
        },
      },
    } as unknown as Anthropic;
    let err: unknown = null;
    try {
      await anthropicTopicCall({ client: hanging })({ ...NEW, timeoutMs: 20 });
    } catch (e) {
      err = e;
    }
    check("時間切れは打ち切って失敗にする（安全網で送り直さない）", streams === 1 && /打ち切りました/.test(String((err as Error | null)?.message)) && !(err as { modelFallback?: unknown } | null)?.modelFallback, String(err));
  }

  // ── 少ない → 足す → 保存 → 記事の回が自動の題材を使う
  {
    const ops = memoryBlobOps();
    const call = mockCall();
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 2, deadlineAt: DEADLINE(), call, facts });
    check("書ける題材が少なければ足す（added）", r.status === "added" && r.added.length === 2 && r.before === 0 && r.after === 2, `${r.status} ${r.reason}`);
    check("呼び出しは2回まで（2回目は同じ候補なので、重複で全部落ちる）", call.count === 2 && r.calls.length === 2 && r.calls[1].accepted === 0, `count=${call.count}`);
    check("落ちた候補は理由つきで結果に残る", r.rejected.length === BAD.length * 2 + 2 && r.rejected.every((x) => x.reasons.length > 0));
    const state = await readAutoTopicsState(ops);
    check("Blob の blog/state/topics-auto.json に保存される", state.topics.map((t) => t.slug).join(",") === `${VALID_A.slug},${VALID_B.slug}` && ops.files.has(TOPICS_STATE_PATH));
    check("version: 1 の形", JSON.parse(ops.files.get(TOPICS_STATE_PATH)!.body).version === 1);
    check("終わったら題材の鍵は消える", !ops.files.has(TOPICS_LOCK_PATH));
    check("投稿は作らない", [...ops.files.keys()].every((p) => !p.startsWith("blog/posts/")));

    const auto = state.topics;
    const first = pickTopic(allWritten, [], auto);
    check("人が書いた題材を使い切ったら、自動の題材を古い順に選ぶ", first?.slug === VALID_A.slug && first.source === "auto", first?.slug);
    check("落ちた題材は、その日はもう選ばない（次の自動の題材へ）", pickTopic(allWritten, [VALID_A.slug], auto)?.slug === VALID_B.slug);
    check("避けると何も残らなければ null（同じ日に選び直さない → 呼び出し側が題材を足す）", pickTopic(allWritten, [VALID_A.slug, VALID_B.slug], auto) === null);
    const g = await generateArticle({
      existing: allWritten,
      autoTopics: auto,
      fixture: JSON.stringify({ title: "x", description: "x", tags: [], sources: [], faq: [], body: "x" }),
    });
    check("記事の回は、自動の題材で書く（同じ検査を通す。この作り物の記事は検査で落ちる）", g.topic?.slug === VALID_A.slug && g.topic.source === "auto" && g.status === "skipped" && g.code === "quality", `${g.topic?.slug} ${g.status} ${g.code}`);
    const g2 = await generateArticle({ existing: allWritten, topic: auto[1], fixture: JSON.stringify({ title: "x", description: "x", tags: [], sources: [], faq: [], body: "x" }) });
    check("呼び出し側が選んだ題材（別の題材での書き直し）で書ける", g2.topic?.slug === VALID_B.slug);

    // 足すときは、ファイルの項目を消さない（読めない項目も残す）
    const r2 = await replenishTopics({
      ops,
      existing: allWritten,
      maxCalls: 1,
      deadlineAt: DEADLINE(),
      call: mockCall(JSON.stringify({ topics: [{ ...VALID_A, slug: "selftest-another-blackout-guide", intent: "停電 前 確認 自立運転用コンセント 場所 取扱説明書", title: "停電の前に確かめたい：自立運転用コンセントの場所と使い方", angle: "資源エネルギー庁の資料にある、停電の前にしておく確認（自立運転用コンセントの位置・取扱説明書の切り替え方法）を説明する。操作はメーカーや機種で違うため、手元の取扱説明書を読むことを勧める。" }] })),
      facts,
    });
    const raw = JSON.parse(ops.files.get(TOPICS_STATE_PATH)!.body).topics as { slug?: string }[];
    check("2回目に足しても、前の題材は残る（足すだけ）", r2.status === "added" && r2.added.length === 1 && raw.length === 3 && raw[0].slug === VALID_A.slug && raw[1].slug === VALID_B.slug, `${r2.status} ${r2.reason} ${r2.rejected.flatMap((x) => x.reasons).join(" / ")}`);
  }

  // ── 人が書いた題材が先
  {
    const auto = [{ ...topics[0], slug: "selftest-auto-only", title: "自動の題材の作り物", intent: "作り物 題材 自動 試験", source: "auto" as const, createdAt: "2026-12-07T00:00:00.000Z" }];
    const list = unusedTopics([], auto);
    check("書ける題材の並び：人が書いた題材が先、自動の題材は後", list.length === unusedTopics([]).length + 1 && list[list.length - 1].slug === "selftest-auto-only" && list.slice(0, -1).every((t) => t.source !== "auto"));
    const picked = pickTopic([], [], auto);
    check("人が書いた題材が残っていれば、そちらを選ぶ", Boolean(picked && picked.source !== "auto" && topics.some((t) => t.slug === picked.slug)), picked?.slug);
    const older = { ...auto[0], slug: "selftest-auto-older", title: "古い自動の題材", intent: "古い 題材 自動 試験", createdAt: "2026-12-01T00:00:00.000Z" };
    check("自動の題材は、足した日時の古い順", pickTopic(allWritten, [], [...auto, older])?.slug === "selftest-auto-older");

    // 3日のうち2日は、導入を考えている人の疑問（費用・見積もり・業者・後付け・補助金・工事）の題材を先に選ぶ（2026-12-15 の指示書 §7）
    const buyer = { ...auto[0], slug: "selftest-auto-buyer", title: "見積書の工事費の内訳を確かめる", intent: "太陽光 見積書 工事費 内訳 試験", createdAt: "2026-12-05T00:00:00.000Z" };
    const pool = [older, buyer];
    check("導入を考えている人の題材の判定（見積・工事）", isBuyerIntentTopic(buyer) && !isBuyerIntentTopic(older));
    check("3で割り切れない日は、導入を考えている人の題材を先に選ぶ（新しくても）", pickTopic(allWritten, [], pool, "2026-12-16")?.slug === buyer.slug, pickTopic(allWritten, [], pool, "2026-12-16")?.slug);
    check("3で割り切れる日は、古い順のまま", pickTopic(allWritten, [], pool, "2026-12-17")?.slug === older.slug, pickTopic(allWritten, [], pool, "2026-12-17")?.slug);
    check("導入を考えている人の題材が無ければ、どの日も古い順", pickTopic(allWritten, [], [older, auto[0]], "2026-12-16")?.slug === older.slug);
  }

  // ── 30本以上あれば API を呼ばない
  {
    const ops = memoryBlobOps();
    const call = mockCall();
    const r = await replenishTopics({ ops, existing: [], maxCalls: 2, deadlineAt: DEADLINE(), call, facts });
    check(`書ける題材が ${MIN_UNUSED_TOPICS} 本以上なら skipped・API を呼ばない`, r.status === "skipped" && call.count === 0 && r.before >= MIN_UNUSED_TOPICS, `${r.status} before=${r.before}`);
    check("そのときもファイルは書かず、鍵は消える", !ops.files.has(TOPICS_STATE_PATH) && !ops.files.has(TOPICS_LOCK_PATH));
  }

  // ── 呼び出しの失敗 → failed（何も保存しない・鍵は消える）
  {
    const ops = memoryBlobOps();
    const fail = (async () => {
      throw new Error("overloaded（作り物）");
    }) as TopicCall;
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 2, deadlineAt: DEADLINE(), call: fail, facts });
    check("呼び出しが失敗したら failed（理由つき）", r.status === "failed" && r.calls.length === 2 && r.calls.every((c) => /overloaded/.test(c.error ?? "")), r.reason);
    check("失敗したら何も保存しない・鍵は消える・投稿も無い", !ops.files.has(TOPICS_STATE_PATH) && !ops.files.has(TOPICS_LOCK_PATH) && [...ops.files.keys()].every((p) => !p.startsWith("blog/posts/")));
    const bad = await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: mockCall("JSON ではない返答"), facts });
    check("返答が JSON でなければ failed（保存しない）", bad.status === "failed" && /JSON/.test(bad.calls[0]?.error ?? "") && !ops.files.has(TOPICS_STATE_PATH));
    const allBad = await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: mockCall(JSON.stringify({ topics: BAD.map((b) => b.c) })), facts });
    check("候補がすべて落ちたら failed（保存しない）", allBad.status === "failed" && /すべて検査で落ちました/.test(allBad.reason) && !ops.files.has(TOPICS_STATE_PATH));
    const noTime = await replenishTopics({ ops, existing: allWritten, maxCalls: 2, deadlineAt: Date.now() + 10_000, call: mockCall(), facts });
    check("残り時間が足りなければ呼ばない（failed）", noTime.status === "failed" && noTime.calls.length === 0);
  }

  // ── 出力の上限（max_tokens）・拒否（refusal）・途中で止まった返答は使わない。上限のときは候補を半分にして1回だけ呼び直す
  {
    const ops = memoryBlobOps();
    const good = JSON.stringify({ topics: CANDIDATES });
    const { fn, reqs } = scriptedCall([
      { text: good, stopReason: "max_tokens", usage: { input: 66000, output: 64000, cacheCreation: 57000, cacheRead: 0 } },
      { text: good, stopReason: "end_turn", usage: { input: 66000, output: 30000, cacheCreation: 0, cacheRead: 57000 } },
    ]);
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: fn, facts, model: DEFAULT_TOPICS_MODEL });
    const c0 = r.calls[0];
    check(
      "出力の上限（max_tokens）に達した返答の候補は使わない（JSON として読めても）",
      c0?.stopReason === "max_tokens" && /出力の上限/.test(c0.error ?? "") && c0.candidates === undefined && c0.accepted === undefined,
      JSON.stringify(c0),
    );
    check(
      "上限に達したら、候補を半分（16件 → 8件）にして1回だけ呼び直す（maxCalls 1 でも。題材のモデル・64,000 のまま）",
      reqs.length === 2 && askedIn(reqs[0].user) === 16 && askedIn(reqs[1].user) === 8 && r.calls[1]?.asked === 8 && reqs.every((q) => q.model === "claude-haiku-5-5" && q.maxTokens === 64000),
      `${reqs.map((q) => askedIn(q.user)).join(" → ")}`,
    );
    check("呼び直しの返答（end_turn）の候補は使う → added", r.status === "added" && r.added.length === 2 && ops.files.has(TOPICS_STATE_PATH), `${r.status} ${r.reason}`);
    const total = sumTopicUsage(r.calls);
    check("使ったトークン数の合計（usageTotal。キャッシュの書き込み・読み込みの内訳も）", total.input === 132000 && total.output === 94000 && total.cacheCreation === 57000 && total.cacheRead === 57000, JSON.stringify(total));
  }
  for (const maxCalls of [1, 2]) {
    const ops = memoryBlobOps();
    const { fn, reqs } = scriptedCall([{ text: JSON.stringify({ topics: CANDIDATES }), stopReason: "max_tokens" }]);
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls, deadlineAt: DEADLINE(), call: fn, facts });
    const asked = reqs.map((q) => askedIn(q.user)).join(",");
    check(
      `半分にする呼び直しは1回の実行で1回だけ（maxCalls ${maxCalls}：候補 ${maxCalls === 1 ? "16,8" : "16,8,8"}）。上限に達し続けたら failed・保存しない・鍵は消える`,
      r.status === "failed" && asked === (maxCalls === 1 ? "16,8" : "16,8,8") && r.calls.every((c) => c.stopReason === "max_tokens") && !ops.files.has(TOPICS_STATE_PATH) && !ops.files.has(TOPICS_LOCK_PATH),
      `${r.status} ${asked}`,
    );
  }
  {
    const ops = memoryBlobOps();
    const { fn, reqs } = scriptedCall([{ text: JSON.stringify({ topics: CANDIDATES }), stopReason: "refusal", stopCategory: "cyber" }]);
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 2, deadlineAt: DEADLINE(), call: fn, facts });
    check(
      "拒否（refusal）→ failed・候補を使わない・それ以上呼ばない・分類を記録に残す",
      r.status === "failed" && reqs.length === 1 && r.calls[0]?.stopCategory === "cyber" && /拒否/.test(r.calls[0]?.error ?? "") && r.calls[0]?.candidates === undefined,
      `${r.status} ${JSON.stringify(r.calls[0])}`,
    );
    check("拒否のときも何も保存しない・鍵は消える・投稿も無い", !ops.files.has(TOPICS_STATE_PATH) && !ops.files.has(TOPICS_LOCK_PATH) && [...ops.files.keys()].every((p) => !p.startsWith("blog/posts/")));
    const ops2 = memoryBlobOps();
    const paused = await replenishTopics({ ops: ops2, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: scriptedCall([{ text: JSON.stringify({ topics: CANDIDATES }), stopReason: "pause_turn" }]).fn, facts });
    check("end_turn 以外で止まった返答も使わない（failed・保存しない）", paused.status === "failed" && /途中で止まりました/.test(paused.calls[0]?.error ?? "") && !ops2.files.has(TOPICS_STATE_PATH), paused.reason);
  }

  // ── 安全網の記録：送り直したら、題材の回の結果（＝実行の記録）に modelFallback
  {
    const fb: ModelFallback = { step: "topics-call-1", from: "claude-haiku-5-5", to: "claude-sonnet-5-5", status: 400, message: "作り物の 400" };
    const ops = memoryBlobOps();
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: scriptedCall([{ text: JSON.stringify({ topics: CANDIDATES }), model: "claude-sonnet-5-5", modelFallback: fb }]).fn, facts });
    check("送り直したら結果に modelFallback（答えたモデルも呼び出しごとに残る）", r.status === "added" && r.modelFallback?.status === 400 && r.modelFallback.step === "topics-call-1" && r.calls[0]?.model === "claude-sonnet-5-5", JSON.stringify(r.modelFallback));
    const ops2 = memoryBlobOps();
    const thrown = Object.assign(new Error("作り物の 500（送り直しも失敗）"), { modelFallback: { ...fb, status: 404 } });
    const r2 = await replenishTopics({ ops: ops2, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: scriptedCall([thrown]).fn, facts });
    check("送り直しも失敗したときも modelFallback は結果に残る（failed・保存しない）", r2.status === "failed" && r2.modelFallback?.status === 404 && r2.calls[0]?.model === "claude-sonnet-5-5" && !ops2.files.has(TOPICS_STATE_PATH), JSON.stringify(r2.modelFallback));
  }

  // ── つないで：本物の呼び出し（anthropicTopicCall）＋作り物のクライアントで、上限 → 半分で呼び直し → 思考のブロックが先の返答から足す
  {
    const ops = memoryBlobOps();
    const good = JSON.stringify({ topics: CANDIDATES });
    const { client, sent } = fakeClient([
      reply(good, "max_tokens", { usage: { input_tokens: 9000, cache_creation_input_tokens: 57000, cache_read_input_tokens: 0, output_tokens: 64000 } }),
      reply(good, "end_turn", { usage: { input_tokens: 8000, cache_creation_input_tokens: 0, cache_read_input_tokens: 57000, output_tokens: 31000 } }),
    ]);
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: anthropicTopicCall({ client }), facts, model: DEFAULT_TOPICS_MODEL });
    check(
      "つないで：送るのは2回とも claude-haiku-5-5・64,000・adaptive・medium、2回目の候補は8件",
      sent.length === 2 &&
        sent.every((b) => b.model === "claude-haiku-5-5" && b.max_tokens === 64000 && JSON.stringify(b.thinking) === '{"type":"adaptive"}' && JSON.stringify(b.output_config) === '{"effort":"medium"}') &&
        askedIn(String((sent[1].messages as { content?: unknown }[])[0]?.content)) === 8,
      sent.map(shown).join(" | ").slice(0, 300),
    );
    check("つないで：上限の回は使わず、呼び直しの回から足す（added・modelFallback なし・キャッシュの読み込みが記録に残る）", r.status === "added" && r.added.length === 2 && !r.modelFallback && r.calls[1]?.usage?.cacheRead === 57000 && r.calls[1]?.usage?.input === 65000, `${r.status} ${JSON.stringify(r.calls.map((c) => c.usage))}`);
  }

  // ── 鍵
  {
    const ops = memoryBlobOps();
    ops.files.set(TOPICS_LOCK_PATH, { body: JSON.stringify({ runId: "other" }), etag: '"other"', uploadedAt: new Date().toISOString() });
    const call = mockCall();
    const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 2, deadlineAt: DEADLINE(), call, facts });
    check("ほかの実行が題材を足していれば skipped（API を呼ばない・ほかの鍵は消さない）", r.status === "skipped" && call.count === 0 && ops.files.has(TOPICS_LOCK_PATH), r.reason);
    ops.age(TOPICS_LOCK_PATH, LOCK_STALE_MS + 60_000);
    const r2 = await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: mockCall(), facts });
    check("15分より古い鍵は引き継いで足し、終わったら消す", r2.status === "added" && !ops.files.has(TOPICS_LOCK_PATH), r2.reason);
  }

  // ── 壊れたファイルは上書きしない
  {
    const ops = memoryBlobOps();
    ops.files.set(TOPICS_STATE_PATH, { body: "{ 壊れた", etag: '"broken"', uploadedAt: new Date().toISOString() });
    let threw = false;
    try {
      await replenishTopics({ ops, existing: allWritten, maxCalls: 1, deadlineAt: DEADLINE(), call: mockCall(), facts });
    } catch {
      threw = true;
    }
    check("題材のファイルが壊れていたら、上書きせずに失敗する（鍵は消える）", threw && ops.files.get(TOPICS_STATE_PATH)?.body === "{ 壊れた" && !ops.files.has(TOPICS_LOCK_PATH));
  }

  // ── 実行の記録の名前・その日に落ちた題材
  {
    const p = runPath("2026-12-07", "084001", "topics", "added");
    const parsed = parseRunPath(p);
    check("題材の回の記録の名前（topics・added）", p === "blog/runs/2026-12-07/084001-topics-added.json" && parsed?.slot === "topics" && parsed.status === "added", p);
    const ops = memoryBlobOps();
    const DAY = "2026-10-08";
    const set = (path: string, body: unknown) => ops.files.set(path, { body: JSON.stringify(body), etag: `"${path}"`, uploadedAt: new Date().toISOString() });
    set(runPath(DAY, "102001", "main", "draft", "topic-a"), { failedTopics: ["topic-a", "topic-b", "topic-c"] });
    set(runPath(DAY, "152001", "backup", "published", "topic-d"), { failedTopics: ["topic-e"] });
    set(runPath(DAY, "084001", "topics", "added"), { failedTopics: ["not-a-post-topic"] });
    const drafts = await new BlobStore(ops, process.cwd()).draftTopicsToday(DAY);
    check("その日に落ちた題材：名前の題材と、記録の中の failedTopics（公開した回の、前に落ちた題材も）", drafts.join(",") === "topic-a,topic-b,topic-c,topic-e", drafts.join(","));
  }

  // ── API の利用上限（2026-12-09 の朝の 400）：送り直さず・次の呼び出しもせず・題材のファイルを書かない
  {
    const LIMIT = "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.";
    const limitError = (status = 400, type = "invalid_request_error", message = LIMIT, details?: Record<string, unknown>) => () =>
      Anthropic.APIError.generate(status, { type: "error", error: { type, message, ...(details ? { details } : {}) } }, undefined, new Headers());
    for (const [name, err] of [
      ["400 usage limits", limitError()],
      ["400 credit balance", limitError(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API.")],
      ["429 enforced_spend_limit_reached", limitError(429, "rate_limit_error", "作り物の上限", { error_code: "enforced_spend_limit_reached" })],
      ["402 billing_error", limitError(402, "billing_error", "作り物の支払い")],
    ] as const) {
      const { client, sent } = fakeClient([err, reply(ONE)]);
      const ops = memoryBlobOps();
      const r = await replenishTopics({ ops, existing: allWritten, maxCalls: 2, deadlineAt: DEADLINE(), call: anthropicTopicCall({ client }), facts, model: DEFAULT_TOPICS_MODEL });
      check(
        `利用上限（${name}）：Sonnet に送り直さず、2回目の呼び出しもしない（要求は1回）・failed・理由は api-usage-limit・題材のファイルを書かない・鍵は消える`,
        sent.length === 1 && r.status === "failed" && r.usageLimit === true && /^api-usage-limit/.test(r.reason) && !r.modelFallback && !ops.files.has(TOPICS_STATE_PATH) && !ops.files.has(TOPICS_LOCK_PATH),
        `${sent.length} ${r.status} ${r.reason}`,
      );
    }
    // 安全網の Sonnet への送り直しで利用上限に当たっても、そこで止める（3回目は送らない）
    const { client, sent } = fakeClient([apiError(400, "invalid_request_error"), limitError()]);
    const r = await replenishTopics({ ops: memoryBlobOps(), existing: allWritten, maxCalls: 2, deadlineAt: DEADLINE(), call: anthropicTopicCall({ client }), facts, model: DEFAULT_TOPICS_MODEL });
    check("安全網の送り直しで利用上限なら、そこで止める（要求は2回・api-usage-limit）", sent.length === 2 && sent[1].model === "claude-sonnet-5-5" && r.usageLimit === true && /^api-usage-limit/.test(r.reason), `${sent.length} ${r.reason}`);
    check("どの要求も Opus に行っていない（題材）", sent.every((b) => !/opus/i.test(String(b.model))));
  }

  console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
