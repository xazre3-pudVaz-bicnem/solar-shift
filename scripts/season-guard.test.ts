// 季節の守り（第4回）：基準のテスト（kit/season-guard.test.ts）＋このサイトの配線のテスト。tsx --test scripts/season-guard.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { seasonOf, inSeason, windowMonths, fitsUseWindow, seasonPromptLine } from "../lib/blog-generator/season-guard";

test("季節の題名を拾う（12/7 に実際に作られた題名を含む）", () => {
  const cases: [string, number[]][] = [
    ["梅雨どきの体の重さ：湿気が続く日のだるさとのつき合い方", [6, 7]],
    ["夏の日差しと首・肩のこわばり", [5, 6, 7, 8]],
    ["春先に黄砂や花粉が墓石に積もったときの掃除", [2, 3, 4, 5]],
    ["秋の川下りで見える紅葉と季節の景色。富良野のリラックスダウンリバーの秋の魅力", [9, 10, 11]],
    ["台風のあとの車は", [8, 9, 10]],
    ["春に車へ張りつく花びらの、落とし方と注意", [3, 4, 5]],
    ["冬の厚着で肩まわりが重く感じるとき：服と体の関係を考える", [1, 2, 12]],
    ["冬場の給湯器の凍結を防ぐ", [1, 2, 12]],
    ["真夏の車内の温度", [7, 8]],
    ["冬休みの過ごし方", [1, 2, 12]],
    ["年末の大掃除で見落としやすい場所", [12]],
    ["新年度の準備", [3, 4]],
    ["夏祭りの日の駐車", [6, 7, 8]],
    ["雪の日の運転", [1, 2, 3, 12]],
    ["肌寒い秋の夜", [3, 4, 5, 9, 10, 11]],
    ["冷房・暖房の効いた室内で過ごすと体が疲れる理由", [1, 2, 3, 6, 7, 8, 9, 11, 12]],
  ];
  for (const [t, m] of cases) assert.deepEqual(seasonOf(t).months, m, t);
});

test("季節でないものは拾わない（地名・言い回し・通年の言葉）", () => {
  for (const t of [
    "秋葉原のメイド美容室で髪を整える",
    "秋田出身のスタッフ",
    "春日部から来店する方へ",
    "常夏の沖縄で犬の皮膚を守る",
    "寒暖差で疲れやすい日のほぐし",
    "乾燥が気になる肌と湿気",
    "雨の日の墓参り",
    "小春日和の散歩",
    "桜木町駅から歩く",
    "春夏秋冬いつでも楽しめる",
    "一年中読める題材",
    "雪国の暮らし",
    "秋刀魚の塩焼き",
    "立冬",
    "聖蹟桜ヶ丘駅から",
    "雪が谷大塚",
    "君津で屋外作業が続く方へ：草むしりや畑仕事のあとの体の疲れ",
  ]) assert.deepEqual(seasonOf(t).months, [], t);
});

test("長い言葉を先に（新年度は新年と数えない）・拾った言葉を返す", () => {
  assert.deepEqual(seasonOf("新年度の準備").words, ["新年度"]);
  assert.deepEqual(seasonOf("夏休みの宿題").words, ["夏休み"]);
  assert.deepEqual(seasonOf("夏休みの宿題").months, [7, 8]);
});

test("サイトの言葉（extra・extraNeutral）", () => {
  assert.deepEqual(seasonOf("スノーシューで歩く森", { extra: [["スノーシュー", [12, 1, 2, 3]]] }).months, [1, 2, 3, 12]);
  assert.deepEqual(seasonOf("桜丘店のご案内", { extraNeutral: ["桜丘"] }).months, []);
  assert.deepEqual(seasonOf("夏井さんのコラム", { extraNeutral: ["夏井"] }).months, []);
});

test("選ぶ日（inSeason：季節の 14 日前から）", () => {
  assert.equal(inSeason([6, 7], "2026-12-08"), false);
  assert.equal(inSeason([6, 7], "2027-05-17"), lt14("2027-05-17", 6));
  assert.equal(inSeason([6, 7], "2027-05-20"), true);
  assert.equal(inSeason([6, 7], "2027-07-31"), true);
  assert.equal(inSeason([6, 7], "2027-08-01"), false);
  assert.equal(inSeason([1, 2, 12], "2026-12-08"), true);
  assert.equal(inSeason([], "2026-12-08"), true);
  assert.equal(inSeason([2, 3, 4], "2027-01-10"), false);
  assert.equal(inSeason([2, 3, 4], "2027-01-20"), true);
  assert.equal(inSeason([12], "2027-01-05"), false);
  assert.equal(inSeason([12], "2026-11-20"), true);
});

function lt14(d: string, month: number) {
  const [y, m, day] = d.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, day + 14));
  return x.getUTCMonth() + 1 === month;
}

test("作る日（windowMonths・fitsUseWindow・seasonPromptLine）", () => {
  assert.deepEqual(windowMonths("2026-12-07"), [12, 1, 2]);
  assert.deepEqual(windowMonths("2026-12-07", { from: 30, to: 75 }), [1, 2]);
  assert.deepEqual(windowMonths("2027-02-01"), [2, 3, 4]);
  assert.deepEqual(windowMonths("2027-05-01"), [5, 6, 7]);
  assert.equal(fitsUseWindow([6, 7], "2026-12-07"), false);
  assert.equal(fitsUseWindow([1, 2, 12], "2026-12-07"), true);
  assert.equal(fitsUseWindow([12], "2026-12-07", { from: 30, to: 75 }), false);
  assert.equal(fitsUseWindow([2, 3, 4], "2026-12-07"), true);
  assert.equal(fitsUseWindow([], "2026-12-07"), true);
  const line = seasonPromptLine("2026-12-07");
  assert.match(line, /12月〜2月ごろ/);
  assert.match(line, /（冬）に合うもの/);
  assert.match(line, /（春・梅雨・夏・秋の話題は出さない）/);
  assert.match(seasonPromptLine("2027-05-01"), /（春・梅雨・夏）に合うもの.*（秋・冬の話題は出さない）/);
});

// ───────────── このサイトの配線 ─────────────
import { pickTopic, selectableTopics, seasonDeferredTopics, unusedTopics } from "../lib/blog-generator/generate";
import { buildTopicPrompt, validateCandidates, quotableFacts } from "../lib/blog-generator/auto-topics";
import { topics, type Topic } from "../lib/blog-generator/topics";
import { loadFacts, allowedYenAmounts } from "../lib/blog-generator/facts";
import { buildFactIndex } from "../lib/blog-generator/claims";
import { allowedInternalPaths } from "../lib/blog-generator/generate";
import type { ExistingPost } from "../lib/blog-generator/validate";

const allWritten: ExistingPost[] = topics.map((t) => ({ slug: t.slug, title: t.title, intent: t.intent, body: t.angle }));
const auto = (slug: string, title: string, intent: string, createdAt: string): Topic => ({ ...topics[0], slug, title, intent, source: "auto", createdAt });
const SUMMER = auto("selftest-summer-topic", "夏の日差しの強い日の発電の見かた", "夏 日差し 発電 見かた 試験", "2026-12-01T00:00:00.000Z");
const PLAIN = auto("selftest-plain-topic", "申請の流れを順番に確かめる手引き", "申請 流れ 順番 手引き 試験", "2026-12-02T00:00:00.000Z");

test("pick：季節外の題材（古い）を飛ばして、次の通年の題材を選ぶ。飛ばした題材は残る", () => {
  assert.equal(pickTopic(allWritten, [], [SUMMER, PLAIN], "2026-12-07")?.slug, PLAIN.slug);
  assert.equal(pickTopic(allWritten, [], [SUMMER, PLAIN], "2026-07-10")?.slug, SUMMER.slug); // 季節が来たら古い順で選ぶ
  assert.equal(pickTopic(allWritten, [], [SUMMER], "2026-12-07"), null);
  // 使わないことにはしない：一覧（unused）には残り、deferred に入る
  assert.ok(unusedTopics(allWritten, [SUMMER, PLAIN]).some((t) => t.slug === SUMMER.slug));
  assert.deepEqual(seasonDeferredTopics(allWritten, [SUMMER, PLAIN], "2026-12-07").map((t) => t.slug), [SUMMER.slug]);
});

test("count：補充の数え方は今日選べる題材だけ", () => {
  assert.equal(unusedTopics(allWritten, [SUMMER, PLAIN]).length, 2);
  assert.equal(selectableTopics(allWritten, [SUMMER, PLAIN], "2026-12-07").length, 1);
  assert.equal(selectableTopics(allWritten, [SUMMER, PLAIN], "2026-07-10").length, 2);
});

test("prompt：季節の一文があり、全部の季節を並べた例は無い", () => {
  const p = buildTopicPrompt({ existing: [], auto: [], recentFailed: [], today: "2026-12-07", count: 16, allowedPaths: allowedInternalPaths([]), win: { from: 20, to: 65 } });
  assert.ok(p.includes("題材は 12月〜") || p.includes("月ごろに記事になります"));
  assert.ok(p.includes("夏の話題は出さない") || p.includes("夏"));
  assert.ok(!/梅雨・夏・秋・冬|冬の乾燥|夏の日差し/.test(p));
});

test("generate：期間に合わない候補は理由つきで落ちる", () => {
  const facts = loadFacts();
  const base = { id: 0 };
  void base;
  const cand = { title: "夏の日差しの強い日の発電の見かたを確かめる", slug: "selftest-summer-candidate", intent: "夏 日差し 発電 見かた 試験", searchIntent: "夏の日差しの日の発電について知りたい", angle: "x".repeat(80), category: "x", links: ["/a", "/b"], factsUsed: ["x"] };
  const ctx = { existing: allWritten, auto: [], quotable: quotableFacts(facts), factIndex: buildFactIndex(facts), yen: allowedYenAmounts(), allowedPaths: allowedInternalPaths(allWritten), now: "2026-12-07T00:00:00.000Z" };
  const v = validateCandidates([cand], { ...ctx, today: "2026-12-07", win: { from: 20, to: 65 } });
  assert.ok(v.rejected[0]?.reasons.some((r) => r.startsWith("季節が合わない（") && r.includes("月ごろに記事になる")), JSON.stringify(v.rejected));
  const v2 = validateCandidates([cand], { ...ctx, today: "2026-06-10", win: { from: 20, to: 65 } });
  assert.ok(!v2.rejected[0]?.reasons.some((r) => r.startsWith("季節が合わない")));
});
