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
 * 記事の公開済みの本数・今日の日付には左右されない（既存の記事は、人が書いた題材から作った作り物）。
 */
import { memoryBlobOps, parseRunPath, runPath, TOPICS_LOCK_PATH, TOPICS_STATE_PATH } from "../lib/blog-blob";
import { BlobStore, LOCK_STALE_MS } from "../lib/blog-generator/store";
import { allowedInternalPaths, generateArticle, pickTopic, unusedTopics } from "../lib/blog-generator/generate";
import {
  readAutoTopicsState,
  replenishTopics,
  validateCandidates,
  quotableFacts,
  parseCandidates,
  supportsEffort,
  TOPICS_EFFORT,
  MIN_UNUSED_TOPICS,
  TITLE_NEAR,
  type TopicCall,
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
  check(
    `題材の呼び出しの effort は ${TOPICS_EFFORT}（Claude 5 系だけに渡す）`,
    TOPICS_EFFORT === "medium" && supportsEffort("claude-sonnet-5-5") && supportsEffort("claude-opus-5-5") && !supportsEffort("claude-haiku-4-5") && !supportsEffort("claude-sonnet-4-5-20250929"),
  );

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

  console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
