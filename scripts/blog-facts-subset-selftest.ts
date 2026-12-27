#!/usr/bin/env tsx
/**
 * SOLAR SHIFT｜事実シートの部分集合（lib/blog-generator/fact-subset.ts）の自己テスト（2026-12-10 から。API も Vercel Blob も呼ばない）。
 *
 *   npm run blog:facts-selftest
 *
 * 1. 節の組：事実シートのどの節も、どれかの組に入っている（足した節が、どの題材にも渡らないことを防ぐ）
 * 2. 回帰：公開済みの記事（content/blog）を、その記事の題材で選ぶ部分集合で点検し直す。
 *    - 機械の検査（blog:audit と同じ）の結果が、事実シートの全文で点検したときと同じ
 *    - 記事の出典（sources）と、主張（claims）の出典が、部分集合の中にある
 *    - 主張の文に一番近い節（4文字の並びで比べる）が、部分集合の中にある。無ければ、主張の数（金額・期間・日付）が
 *      すべて部分集合にあり、似た節も部分集合にある
 * 2-2. 今日の日付と、受付が終わった制度（lib/today-facts.ts）が、期限の翌日から切り替わる
 * 3. 変えていないこと（2026-12-09 の 23d4b79 と同じ）：書く指示・読み直しの指示・書き直しの依頼の文・機械の検査のコード・
 *    合格の線・試行の回数・モデル
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import matter from "gray-matter";
import {
  buildSystemPrompt,
  generateArticle,
  DEFAULT_DRAFT_MODEL,
  DEFAULT_MODEL,
  DEFAULT_REVIEW_MODEL,
  DRAFT_EFFORT,
  DRAFT_MAX_TOKENS,
  DRAFT_PROMPT_TOKEN_LIMIT,
  QUALITY_GATE_VERSION,
  REVIEW_EFFORT,
  REVIEW_FALLBACK_MODEL,
  REVIEW_MAX_TOKENS,
} from "../lib/blog-generator/generate";
import { FACT_GROUPS, factSections, groupsFor, normQuote, selectFacts, type FactTopic } from "../lib/blog-generator/fact-subset";
import { normQuote as autoTopicsNormQuote } from "../lib/blog-generator/auto-topics";
import { loadFacts, allowedSourceUrls } from "../lib/blog-generator/facts";
import { buildFactIndex, parseFacts } from "../lib/blog-generator/claims";
import { MIN_BODY_CHARS } from "../lib/blog-generator/validate";
import { auditPost, loadAuditPosts, type AuditEnv } from "../lib/blog-generator/audit";
import { readExistingPosts } from "../lib/blog-generator/existing";
import { topics, type Topic } from "../lib/blog-generator/topics";
import { blogCategories } from "../data/blog-categories";
import { guides } from "../data/guides";
import { formatDateJa } from "../lib/seo";
import { endedPrograms, endedProgramsIn, todayFacts } from "../lib/today-facts";
import { SUBSIDY_INFO_DATE } from "../data/subsidies";

// 本物の API・設定に触れない（作り物のクライアントだけを使う）
for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_MODEL", "ANTHROPIC_DRAFT_MODEL", "ANTHROPIC_REVIEW_MODEL", "ANTHROPIC_TOPICS_MODEL"]) delete process.env[k];
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failed += 1;
}
const json = (v: unknown) => JSON.stringify(v);
const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;

const facts = loadFacts();
const { preambleEnd, sections } = factSections(facts);
const base = FACT_GROUPS.find((g) => g.always)!;

// ─────────────────────────────────────────────────────────────── 1. 節の組
{
  const unassigned = sections.filter((s) => s.groups.length === 0).map((s) => s.heading);
  check(`事実シートの ${sections.length} 節は、どれもどれかの組に入っている（足した節は、組の表 FACT_GROUPS に入れる）`, sections.length > 50 && unassigned.length === 0, unassigned.join(" / "));
  const dead = FACT_GROUPS.filter((g) => !sections.some((s) => s.groups.includes(g.id))).map((g) => g.id);
  check("どの組も、事実シートの節を1つ以上含む（見出しを変えたら、組の表も直す）", dead.length === 0, dead.join(","));
  check("組の名前は重ならない・一緒に渡す組（with）は表にある", new Set(FACT_GROUPS.map((g) => g.id)).size === FACT_GROUPS.length && FACT_GROUPS.every((g) => (g.with ?? []).every((w) => FACT_GROUPS.some((x) => x.id === w))));
  const always = sections.filter((s) => s.groups.includes(base.id)).map((s) => s.heading);
  check(
    "いつも渡す節：運営者（サービス）・葛飾区のかつしかエコ助成金・区の案内（事前協議分）・施工事例・数値を書かないこと・絶対に書かないこと",
    always.length === 6 && [/^サービス/, /かつしかエコ助成金$/, /^葛飾区の案内（事前協議分）で確認したこと/, /^施工事例/, /^数値を書かないこと/, /^絶対に書かないこと/].every((re) => always.some((h) => re.test(h))),
    always.join(" / "),
  );
  const empty: FactTopic = { category: "", title: "", intent: "", angle: "", links: [] };
  const noTopic = selectFacts(facts, empty);
  check(
    `何にも当たらない題材でも、前置きといつも渡す節は渡す（${noTopic.chars.toLocaleString("en-US")} 字＝全体の ${pct(noTopic.chars, facts.length)}）`,
    noTopic.text.startsWith(facts.slice(0, preambleEnd)) && json(noTopic.headings) === json(always),
  );
  const thin = blogCategories.filter((c) => groupsFor({ ...empty, category: c.slug }).filter((g) => g !== base.id).length === 0).map((c) => c.slug);
  check(`どのカテゴリ（${blogCategories.length}）も、カテゴリだけで選ぶ組が1つ以上ある`, thin.length === 0, thin.join(","));
  // すべての組を選ぶと、事実シートの全文と1字も違わない（切り出しが文字を変えていない）
  const everything: FactTopic = { ...empty, factsUsed: sections.map((s) => s.heading) };
  check("すべての節を選ぶと、事実シートの全文と1字も違わない", selectFacts(facts, everything).text === facts);
  const t = topics[0];
  const a = selectFacts(facts, t);
  const b = selectFacts(facts, { ...t, links: [...t.links].reverse() });
  check("決定的：同じ題材からは同じ文字列（リンクの順を変えても同じ）", a.text === selectFacts(facts, t).text && a.text === b.text);
  let pos = preambleEnd;
  const ordered = a.headings.every((h) => {
    const s = sections.find((x) => x.heading === h)!;
    const ok = s.start >= pos && a.text.includes(facts.slice(s.start, s.end));
    pos = s.end;
    return ok;
  });
  check("部分集合は、前置き＋選んだ節を事実シートの順に、元の文字のまま並べたもの", a.text.startsWith(facts.slice(0, preambleEnd)) && ordered);
  check("factsUsed の比べ方は、自動の題材の検査（auto-topics.ts）と同じ関数", autoTopicsNormQuote === normQuote);
}

// ─────────────────────────────────────────────────────────────── 2. 回帰（公開済みの記事）
{
  const dir = path.join(process.cwd(), "content", "blog");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort().map((f) => ({ file: f, raw: fs.readFileSync(path.join(dir, f), "utf8") }));
  const posts = loadAuditPosts(files);
  const reservedIntents = guides.map((g) => g.intent);
  const fullEnv: AuditEnv = { factIndex: buildFactIndex(facts), sourceUrls: allowedSourceUrls(facts), reservedIntents };
  const flat = (s: string) => s.normalize("NFKC").replace(/[\s、。，,.・「」『』（）()：:／/\-*#|]/g, "");
  const grams = (s: string) => {
    const out = new Set<string>();
    for (let i = 0; i + 4 <= s.length; i += 1) out.add(s.slice(i, i + 4));
    return out;
  };
  const sectionText = sections.map((s) => flat(facts.slice(s.start, s.end)));
  let sameAudit = 0;
  let sources = 0;
  let sourcesIn = 0;
  let claims = 0;
  let claimsIn = 0;
  let near = 0;
  let nearIn = 0;
  let byNumbers = 0;
  let totalChars = 0;
  let maxRatio = 0;
  const problems: string[] = [];
  const notes: string[] = [];
  for (const p of posts) {
    const { data } = matter(files.find((f) => f.file === p.file)!.raw);
    // 題材：人が書いた題材の台帳にあれば、それ（書いたときと同じ）。無ければ記事の frontmatter から
    const topic: FactTopic = topics.find((t) => t.slug === p.slug) ?? { title: p.title, intent: p.intent, angle: String(data.description ?? ""), category: p.category, links: data.pillar ? [String(data.pillar)] : [] };
    const sub = selectFacts(facts, topic);
    totalChars += sub.chars;
    maxRatio = Math.max(maxRatio, sub.chars / facts.length);
    const env: AuditEnv = { factIndex: buildFactIndex(sub.text), sourceUrls: allowedSourceUrls(sub.text), reservedIntents };
    const full = auditPost(p, posts, fullEnv).errors;
    const part = auditPost(p, posts, env).errors;
    if (json(full) === json(part)) sameAudit += 1;
    else problems.push(`${p.slug}：機械の検査の結果が変わる（${part.filter((e) => !full.includes(e)).join(" / ").slice(0, 200)}）`);
    for (const s of (data.sources ?? []) as { url: string }[]) {
      sources += 1;
      if (env.sourceUrls.has(s.url)) sourcesIn += 1;
      else problems.push(`${p.slug}：出典が部分集合に無い ${s.url}`);
    }
    for (const c of (data.claims ?? []) as { claim: string; source: string }[]) {
      if (c.source !== "operator") {
        claims += 1;
        if (env.factIndex.sources.has(c.source)) claimsIn += 1;
        else problems.push(`${p.slug}：主張の出典が部分集合に無い ${c.source}`);
      }
      const g = grams(flat(c.claim));
      if (g.size === 0) continue;
      let best = 0;
      let bestIn = 0;
      sectionText.forEach((t, i) => {
        let hit = 0;
        for (const x of g) if (t.includes(x)) hit += 1;
        const r = hit / g.size;
        best = Math.max(best, r);
        if (sub.headings.includes(sections[i].heading)) bestIn = Math.max(bestIn, r);
      });
      if (best < 0.5) continue; // 事実シートの文と似ていない主張（言い換えが大きい）は、比べられない
      near += 1;
      if (bestIn >= Math.max(0.5, best - 0.1)) {
        nearIn += 1;
        continue;
      }
      // 一番近い節が部分集合の外でも、主張の数（金額・期間・日付）がすべて部分集合にあり、似た節も部分集合にあれば、
      // 同じ事実を部分集合から書けている（例：「事前協議は原則、着工の4週間前まで」は、いつも渡す区の助成の節にある。
      // 言い回しは、渡さない高断熱住宅の節のほうが近い）
      const nums = flat(c.claim).match(/\d+(?:\.\d+)?(?:万円|円|週間|か月|ヶ月|日|年|%)/g) ?? [];
      const subFlat = flat(sub.text);
      if (nums.length > 0 && nums.every((n) => subFlat.includes(n)) && bestIn >= 0.35) byNumbers += 1;
      else notes.push(`${p.slug}：「${c.claim.slice(0, 40)}」（部分集合の中で一番近い節 ${Math.round(bestIn * 100)}%・全体 ${Math.round(best * 100)}%・数 ${nums.join(",") || "なし"}）`);
    }
  }
  for (const m of problems.slice(0, 10)) console.log(`      ${m}`);
  check(`回帰：公開済みの ${posts.length} 本は、部分集合で点検しても機械の検査の結果が全文のときと同じ（${sameAudit}/${posts.length}）`, posts.length >= 40 && sameAudit === posts.length);
  check(`回帰：記事の出典（sources）は、すべて部分集合の中（${sourcesIn}/${sources}）`, sources > 0 && sourcesIn === sources);
  check(`回帰：主張（claims）の出典は、すべて部分集合の中（${claimsIn}/${claims}。運営者の主張を除く）`, claims > 0 && claimsIn === claims);
  for (const m of notes) console.log(`      ${m}`);
  check(
    `回帰：主張の文（事実シートの文に似ている ${near} 件）は、部分集合から書ける（一番近い節が部分集合の中 ${nearIn} 件・数と似た節が部分集合の中 ${byNumbers} 件）`,
    near >= 400 && nearIn + byNumbers === near,
  );
  const avg = totalChars / posts.length;
  check(`部分集合の大きさ：公開済みの記事の題材で平均 ${Math.round(avg).toLocaleString("en-US")} 字（全体の ${pct(avg, facts.length)}）・最大 ${Math.round(maxRatio * 100)}%`, avg / facts.length <= 0.45 && maxRatio <= 0.7);
}

// ─────────────────────────────────────────────────────────────── 人が書いた題材（まだ記事の無いものを含む）
{
  const rows = topics.map((t) => ({ t, s: selectFacts(facts, t) }));
  const missing = rows.filter((r) => r.s.missingFacts.length > 0).map((r) => r.t.slug);
  check(`人が書いた題材（${topics.length}）は、どれも根拠が見つかる（保留にならない）`, missing.length === 0, missing.join(","));
  const free = rows.filter((r) => !readExistingPosts().some((p) => p.slug === r.t.slug));
  const big = Math.max(...rows.map((r) => r.s.chars / facts.length));
  check(`人が書いた題材の部分集合は、どれも全文より小さい（最大 ${Math.round(big * 100)}%・まだ記事の無い ${free.length} 本の平均 ${free.length ? pct(free.reduce((s, r) => s + r.s.chars, 0) / free.length, facts.length) : "-"}）`, big < 0.8);
}

// ─────────────────────────────────────────────────────────────── 2-2. 今日の日付と、受付が終わった制度（2026-12-27 から）
{
  const names = (d: string) => endedPrograms(d).map((p) => p.name).join(" / ");
  check("期限の当日（2026-12-31）までは、終わった制度に入れない", !/みらいエコ/.test(names("2026-12-31")), names("2026-12-31"));
  check("期限の翌日（2027-01-01）から、みらいエコ住宅2026事業（リフォーム・新築）が終わった制度に入る", /みらいエコ住宅2026事業（リフォーム/.test(names("2027-01-01")) && /みらいエコ住宅2026事業（注文住宅の新築）/.test(names("2027-01-01")), names("2027-01-01"));
  check("戸建ZEH支援事業は、公募の最後の日（2027-01-08）の翌日から", !/ZEH支援/.test(names("2027-01-08")) && /戸建ZEH支援事業/.test(names("2027-01-09")), names("2027-01-09"));
  const jan = todayFacts(facts, "2027-01-02");
  check("今日の日付と、終わった制度の出典つきの節が入る", jan.includes("今日は2027年1月2日です") && jan.includes("### 受付が終わっている制度：みらいエコ住宅2026事業") && jan.includes("申請の受付は、2026年12月31日で終わっています"));
  check("題材の事実シートに出典が無い制度は、挙げない", !todayFacts("（関係のない事実）", "2027-01-02").includes("受付が終わっている制度"));
  const mirai = [{ url: "https://mirai-eco2026.mlit.go.jp/" }, { url: "https://www.city.katsushika.lg.jp/" }];
  check(
    "記事の冒頭の案内：期限の翌日から、出典にある制度だけを、名前ごとに1つ出す",
    endedProgramsIn(mirai, "2026-12-31").length === 0 && json(endedProgramsIn(mirai, "2027-01-01")) === json([{ programName: "みらいエコ住宅2026事業", end: "2026-12-31" }]) && endedProgramsIn([mirai[1], { url: "https://zehweb.jp/registration/battery/" }], "2027-01-10").length === 0,
    json(endedProgramsIn(mirai, "2027-01-01")),
  );
  check("今日の日付は、記事の数値の根拠にならない（出典の無い節に置く）", parseFacts(jan)[0]?.sources.length === 0 && parseFacts(jan).slice(1).every((s) => s.sources.length === 1), json(parseFacts(jan).map((s) => s.sources.length)));
}

// ─────────────────────────────────────────────────────────────── 3. 変えていないこと（2026-12-09 の 23d4b79 と同じ）
const DATE = formatDateJa(SUBSIDY_INFO_DATE);
/** 改行をそろえ、情報の時点（SUBSIDY_INFO_DATE。事実を確かめ直すと変わる）を伏せてから比べる */
const sha = (s: string) => crypto.createHash("sha256").update(s.replace(/\r\n/g, "\n").split(DATE).join("<<DATE>>"), "utf8").digest("hex").slice(0, 16);
const fileSha = (f: string) => crypto.createHash("sha256").update(fs.readFileSync(path.join(process.cwd(), f), "utf8").replace(/\r\n/g, "\n"), "utf8").digest("hex").slice(0, 16);
/**
 * 2026-12-09 の版（23d4b79）で測った値。部分集合にしたときに、指示・検査を1字も変えていないことの確かめ。
 * 検査・指示をわざと変えたときは、ここも直す（緩めていないことを確かめてから）
 */
const PINNED = {
  writerInstructions: "b58a9e92f6e59bf4",
  reviewerPreamble: "709325b7c5fed227",
  reviewPrompt: "5b51e71d46c22fa6",
  feedbackMachine: "5789cb5d0b18631d",
  feedbackReview: "e95d12de477ce61d",
  files: {
    "lib/blog-generator/validate.ts": "2ea35dd4c2b8d0b4",
    "lib/blog-generator/claims.ts": "909163ad2a1e03fb",
    "lib/blog-generator/score.ts": "438692d579b7dfc7",
    "lib/blog-generator/facts.ts": "8c879d77edb74447",
    "lib/blog-generator/topic-check.ts": "8fe565c04a175e6f",
    "lib/blog-generator/audit.ts": "0b9a28e4d6eba511",
  } as Record<string, string>,
};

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
type Sent = { model?: string; system?: { text: string }[]; messages?: { role: string; content: unknown }[] };
const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
const msg = (text: string) => (b: Sent) => ({ id: "msg_selftest", type: "message", role: "assistant", model: b.model, content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage });
const textOf = (c: unknown) => (Array.isArray(c) ? (c as { text?: string }[]).map((b) => b.text ?? "").join("") : String(c));
async function run(replies: ((b: Sent) => unknown)[]) {
  const sent: Sent[] = [];
  const client = {
    messages: {
      stream: (body: Sent) => {
        sent.push(JSON.parse(JSON.stringify(body)) as Sent);
        const reply = replies[sent.length - 1];
        return {
          abort() {},
          finalMessage: async () => {
            if (!reply) throw new Error(`想定していない ${sent.length} 回目の呼び出し`);
            return reply(body);
          },
        };
      },
    },
  } as unknown as Anthropic;
  const existing = readExistingPosts().filter((p) => p.intent !== TOPIC.intent);
  const result = await generateArticle({ existing, topic: TOPIC, client, log: () => {} });
  return { result, sent };
}

async function main() {
  check("書く指示（事実シートの前後の文）は 12/9 と1字も同じ", sha(buildSystemPrompt("<<FACTS>>")) === PINNED.writerInstructions, sha(buildSystemPrompt("<<FACTS>>")));
  {
    const { result, sent } = await run([msg(GOOD), msg(REVIEW_OK)]);
    const rs = sent[1]?.system?.[0]?.text ?? "";
    const preamble = rs.slice(0, rs.indexOf("# 検証済み事実シート"));
    check("読み直しの system の前置き（校閲者の役目）は 12/9 と1字も同じ", result.status === "generated" && sha(preamble) === PINNED.reviewerPreamble, sha(preamble));
    check("読み直しの指示（点検すること・判定の決まり・返す形）は 12/9 と1字も同じ（同じ記事で比べる）", sha(textOf(sent[1]?.messages?.[0]?.content)) === PINNED.reviewPrompt, sha(textOf(sent[1]?.messages?.[0]?.content)));
  }
  {
    const { sent } = await run([msg(BAD), msg(GOOD), msg(REVIEW_OK)]);
    const fixed = textOf(sent[1]?.messages?.[2]?.content).split("\n- ")[0];
    check("機械の検査で落ちたあとの、書き直しの依頼の文は 12/9 と同じ", sha(fixed) === PINNED.feedbackMachine, sha(fixed));
  }
  {
    const { sent } = await run([msg(GOOD), msg(REVIEW_NG), msg(GOOD), msg(REVIEW_OK)]);
    const fixed = textOf(sent[2]?.messages?.[2]?.content).split("\n- ")[0];
    check("読み直しで落ちたあとの、書き直しの依頼の文は 12/9 と同じ", sha(fixed) === PINNED.feedbackReview, sha(fixed));
  }
  const changed = Object.entries(PINNED.files).filter(([f, h]) => fileSha(f) !== h).map(([f]) => f);
  check("機械の検査のコード（validate・claims・score・facts・topic-check・audit）は 12/9 と1字も同じ", changed.length === 0, changed.join(","));
  check(
    `合格の線と上限：品質ゲートの版 6・本文 ${MIN_BODY_CHARS.toLocaleString("en-US")} 字以上・読み直しの出力 32,000・最初の原稿 64,000・effort は原稿 high／読み直し high・100K の判定`,
    QUALITY_GATE_VERSION === 6 && MIN_BODY_CHARS === 1800 && REVIEW_MAX_TOKENS === 32000 && DRAFT_MAX_TOKENS === 64000 && DRAFT_EFFORT === "high" && REVIEW_EFFORT === "high" && DRAFT_PROMPT_TOKEN_LIMIT === 100_000,
  );
  check(
    "モデル：最初の原稿 claude-haiku-5-5・書き直し claude-sonnet-5-5・読み直し claude-sonnet-5-5（安全網 claude-sonnet-5）",
    DEFAULT_DRAFT_MODEL === "claude-haiku-5-5" && DEFAULT_MODEL === "claude-sonnet-5-5" && DEFAULT_REVIEW_MODEL === "claude-sonnet-5-5" && REVIEW_FALLBACK_MODEL === "claude-sonnet-5",
  );
  {
    const { result, sent } = await run([msg(BAD), msg(BAD), msg(BAD), msg(BAD), msg(BAD)]);
    check(
      "試行の回数：1つの題材で5回まで（Haiku の原稿1回＋Sonnet 5.5 の書き直し4回）。通らなければ公開しない",
      result.status === "skipped" && result.code === "quality" && result.attempts === 5 && sent.length === 5 && sent.map((b) => b.model).join(",") === "claude-haiku-5-5,claude-sonnet-5-5,claude-sonnet-5-5,claude-sonnet-5-5,claude-sonnet-5-5",
      `${result.status} ${result.attempts} ${sent.length}`,
    );
  }
  const route = fs.readFileSync(path.join(process.cwd(), "app", "api", "cron", "generate-post", "route.ts"), "utf8");
  check("1回の実行で試す題材は3つまで（route.ts の MAX_TOPIC_ATTEMPTS）・公開前に全記事を点検（auditAll）", /const MAX_TOPIC_ATTEMPTS = 3;/.test(route) && /auditAll\(/.test(route));

  console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
