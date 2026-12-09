#!/usr/bin/env tsx
/**
 * SOLAR SHIFT｜ブログ記事の自動生成
 *
 * 毎日1本を必ず出す仕組みではない。毎日、生成を試み、品質基準を満たしたときだけ保存する
 * （基準を満たさなければ、その日は何も保存せずに終わる。終了コードは 0 だが、GitHub Actions の警告で理由を出す）。
 * 書ける題材が尽きたときは、終了コード 1（失敗）にする。人が手を入れる（題材を足すか、自動投稿を止める）まで毎日同じなので、
 * 緑の成功で終えると記事が止まったことに気づけない（2026-11-10〜12-01 は、題材切れのまま毎日「成功」で終わっていた）。
 * 題材の残りが少なくなったら、警告で先に知らせる。
 *
 *   npm run blog:generate            … 生成 → 品質チェック → 合格なら content/blog に保存
 *   npm run blog:dry-run             … 保存せず標準出力へ
 *   npm run blog:audit               … 公開済みの記事を、同じ品質ゲートで点検する（API は呼ばない）
 *
 * 環境変数
 *   ANTHROPIC_API_KEY        … 必須（fixture 時は不要）
 *   ANTHROPIC_DRAFT_MODEL    … 最初の原稿を書くモデル（未設定なら claude-haiku-5-5。2026-12-09 から）
 *   ANTHROPIC_MODEL          … 落ちたあとの書き直しのモデル（未設定なら claude-sonnet-5-5）
 *   ANTHROPIC_REVIEW_MODEL   … 公開前の読み直しに使うモデル（未設定なら claude-sonnet-5-5。2026-12-08 までは claude-opus-5-5。
 *                              依頼が受け付けられなければ claude-sonnet-5 で1回読み直す）
 *   DRY_RUN=1                … 保存しない
 *   DRY_RUN_FIXTURE=path     … API を呼ばず、固定の JSON（記事）で機械の検査だけ試す
 *   DRY_RUN_REVIEW_FIXTURE=path … fixture のとき、読み直しの結果として使う JSON（省略すると読み直しは行わない）
 *
 * 2026-12-07 から、毎日の投稿は Vercel Cron（app/api/cron/generate-post/route.ts。同じコアを呼び、記事は Vercel Blob に置く）。
 * このスクリプトは、手元で試すとき（dry-run・fixture）と、GitHub Actions 版に戻したとき（daily-blog.yml の legacy=yes）に使う。
 * BLOB_READ_WRITE_TOKEN があれば（手元で vercel env pull したときなど）、Vercel Blob の記事も「既存の記事」に入れて題材の重複を確かめる。
 */
import fs from "node:fs";
import path from "node:path";
import { generateArticle, unusedTopics } from "../lib/blog-generator/generate";
import { readExistingPosts } from "../lib/blog-generator/existing";
import { BlobStore } from "../lib/blog-generator/store";
import { isBlobConfigured } from "../lib/blog-blob";

const ROOT = process.cwd();
const BLOG_DIR = path.join(ROOT, "content", "blog");
const DRY_RUN = process.env.DRY_RUN === "1";
const FIXTURE = process.env.DRY_RUN_FIXTURE;
const REVIEW_FIXTURE = process.env.DRY_RUN_REVIEW_FIXTURE;
/**
 * 持ち時間。GitHub Actions のジョブの上限（daily-blog.yml の timeout-minutes: 15）より手前で、自分から終える。
 * 上限で打ち切られると実行が「失敗」になるが、時間切れは失敗ではない（その回は公開しないだけ）。
 */
const TIME_BUDGET_MS = 11 * 60_000;
/** 書ける題材の残りがこの本数以下になったら、警告で知らせる（尽きる前に、足すか止めるかを決められるように） */
const LOW_TOPICS = 3;

/** GitHub Actions の注釈（実行の画面に出る）。手元ではふつうの1行として出す */
function annotate(kind: "error" | "warning", title: string, message: string) {
  if (process.env.GITHUB_ACTIONS === "true") {
    console.log(`::${kind} title=${title}::${message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
  } else {
    console.log(`[${kind}] ${title}: ${message}`);
  }
}

/** 実行の概要（GitHub Actions の Summary）に書く */
function summary(markdown: string) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) fs.appendFileSync(file, `${markdown}\n\n`, "utf8");
}

function warnIfFewTopics(left: number) {
  if (left > LOW_TOPICS) return;
  annotate(
    "warning",
    "ブログの題材が残り少なくなりました",
    `書ける題材の残りは ${left} 本です。尽きると、自動投稿は失敗で知らせます。lib/blog-generator/topics.ts に題材を足す（先に docs/VERIFIED_FACTS.md へ出典つきの根拠を足す）か、自動投稿を止めるかを決めてください。`,
  );
}

async function main() {
  const existing = isBlobConfigured() ? await new BlobStore().listExisting() : readExistingPosts(BLOG_DIR);
  const left = unusedTopics(existing).length;
  console.log(`既存記事: ${existing.length}本／書ける題材の残り: ${left}本`);

  const fixture = FIXTURE ? fs.readFileSync(path.resolve(ROOT, FIXTURE), "utf8") : undefined;
  const reviewFixture = REVIEW_FIXTURE ? fs.readFileSync(path.resolve(ROOT, REVIEW_FIXTURE), "utf8") : undefined;
  if (!fixture && !process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY が設定されていません。");
    process.exitCode = 1;
    return;
  }

  const result = await generateArticle({ existing, fixture, reviewFixture, deadlineAt: Date.now() + TIME_BUDGET_MS, log: (m) => console.log(m) });

  if (result.status === "skipped") {
    console.log(`公開しません: ${result.reason}`);
    if (result.errors) for (const e of result.errors) console.log(`  - ${e}`);
    // 試すとき（保存しない実行）は、読み直しで落ちた最後の原稿も出す（何が落とされたのかを、読んで確かめるため）
    if ((DRY_RUN || fixture) && result.draft) console.log(`\n--- 公開しなかった原稿（読み直しで不合格） ---\n${result.draft}`);

    if (result.code === "no-topic") {
      // 題材切れは、人が手を入れるまで毎日続く。失敗にして、GitHub からのメールで知らせる
      annotate(
        "error",
        "ブログの題材が尽きました",
        `書ける題材が残っていないため、記事を書いていません（既存の記事 ${existing.length} 本）。lib/blog-generator/topics.ts に題材を足す（先に docs/VERIFIED_FACTS.md へ出典つきの根拠を足す）か、自動投稿（.github/workflows/daily-blog.yml）を止めるかを決めてください。`,
      );
      summary(`### 毎日のブログ：題材が尽きたため、書いていません（失敗）\n\n- 既存の記事：${existing.length} 本／書ける題材の残り：0 本\n- 題材を足すか、自動投稿を止めるまで、毎日この失敗になります`);
      process.exitCode = 1;
      return;
    }

    // 品質ゲート・読み直し・時間切れで公開しない日は失敗にしない（基準を満たさない記事を出さないのが、この仕組みの役目）。
    // ただし緑の成功だけに見えないよう、警告と概要に理由を残す
    const topic = result.topic ? `（題材：${result.topic.title}）` : "";
    annotate("warning", "今日のブログは公開していません", `${result.reason}${topic}`);
    summary(
      [`### 毎日のブログ：今日は公開していません`, "", `- 理由：${result.reason}${topic}`, `- 試行：${result.attempts} 回`, ...(result.errors ?? []).slice(0, 10).map((e) => `  - ${e}`)].join("\n"),
    );
    warnIfFewTopics(left);
    return;
  }

  if (DRY_RUN || fixture) {
    console.log(`\n--- ${result.filename} ---\n${result.markdown}`);
    return;
  }

  fs.mkdirSync(BLOG_DIR, { recursive: true });
  const file = path.join(BLOG_DIR, result.filename!);
  if (fs.existsSync(file)) {
    console.log(`同名のファイルが既にあります: ${file}（スキップ）`);
    annotate("warning", "今日のブログは公開していません", `同名のファイルが既にあります: ${path.relative(ROOT, file)}`);
    return;
  }
  fs.writeFileSync(file, result.markdown!, "utf8");
  console.log(`保存しました: ${path.relative(ROOT, file)}（モデル: ${result.model}、試行: ${result.attempts}）`);
  summary(`### 毎日のブログ：記事を保存しました\n\n- \`${path.relative(ROOT, file).replace(/\\/g, "/")}\`（試行 ${result.attempts} 回）\n- このあと公開前の点検を通してから push します`);
  warnIfFewTopics(left - 1);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
