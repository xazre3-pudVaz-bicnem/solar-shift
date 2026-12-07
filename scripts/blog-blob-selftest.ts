#!/usr/bin/env tsx
/**
 * SOLAR SHIFT｜Vercel Blob の自動投稿（2026-12-07 から）の自己テスト（API も Vercel Blob も呼ばない）。
 *
 *   npm run blog:blob-selftest
 *
 * メモリーの中の Blob（memoryBlobOps）と、一時フォルダの content/blog（作り物の記事2本）で確かめる。
 * 今日の日付・公開済みの記事には左右されない（日付は固定、記事は作り物）。
 *   - 二重投稿の防止：その日の記事（Blob と content/blog の自動投稿）・鍵（実行中・15分より古い鍵の引き継ぎ・送り直し）・
 *     保存の直前の確かめ・上書きしない・鍵はどの結果でも消える
 *   - 題材の重複の確かめに使う既存記事（content/blog ＋ Blob、ファイル名の新しい順）、その日に落ちた題材の読み出し
 *   - 実行の記録の名前、サイトの記事の合わせ方（同じ slug・同じ検索意図は content/blog を優先）
 *   - 予備の回の題材の選び直し（pickTopic の avoid）、IndexNow の鍵のファイル、公開の確認の題名の比べ方
 * lib/blog-blob.ts・lib/blog-generator/store.ts・lib/blog.ts の合わせ方を直したら、これを回す。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { memoryBlobOps, parseRunPath, runPath, postPath, gitFileNameFor, slugFromPath, dateFromPath, lockPath } from "../lib/blog-blob";
import { BlobStore, LOCK_STALE_MS } from "../lib/blog-generator/store";
import { inFileOrder } from "../lib/blog-generator/existing";
import { pickTopic, unusedTopics } from "../lib/blog-generator/generate";
import { INDEXNOW_KEY } from "../lib/blog-generator/indexnow";
import { normTitle } from "../lib/blog-generator/verify";
import { mergePosts, parsePostRaw } from "../lib/blog";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const DAY = "2026-10-08"; // 固定の日付（今日の日付に左右されない）
const NEXT = "2026-10-09";
const md = (fm: Record<string, string | boolean>, body = "本文です。") =>
  `---\n${Object.entries(fm)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? JSON.stringify(v) : v}`)
    .join("\n")}\n---\n\n${body}\n`;

function tempBlogDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "solar-shift-blob-selftest-"));
  // その日の自動投稿（GitHub Actions 版が書いていた形）と、手書きの記事
  fs.writeFileSync(
    path.join(dir, `${DAY}-git-auto-post.md`),
    md({ title: "自動投稿の記事", slug: "git-auto-post", category: "katsushika-subsidy", intent: "テスト 自動投稿", publishedAt: DAY, generated: true }),
  );
  fs.writeFileSync(
    path.join(dir, `${NEXT}-hand-written.md`),
    md({ title: "手書きの記事", slug: "hand-written", category: "battery", intent: "テスト 手書き", publishedAt: NEXT, generated: false }),
  );
  return dir;
}

async function main() {
  const dir = tempBlogDir();
  try {
    // --- 名前の決まり ---
    const p = postPath("2026-12-07", "abc-def");
    check("記事の置き場所", p === "blog/posts/2026-12-07/abc-def.md", p);
    check("記事の slug・日付・content/blog でのファイル名", slugFromPath(p) === "abc-def" && dateFromPath(p) === "2026-12-07" && gitFileNameFor(p) === "2026-12-07-abc-def.md");
    const rp = runPath("2026-12-07", "102003", "backup", "draft", "katsushika-topic-1");
    const parsed = parseRunPath(rp);
    check("実行の記録の名前（書いて読む）", parsed?.date === "2026-12-07" && parsed.time === "102003" && parsed.slot === "backup" && parsed.status === "draft" && parsed.topicId === "katsushika-topic-1", rp);
    check("題材の名前に使えない文字は記録の名前に入れない", runPath("2026-12-07", "102003", "main", "failed", "日本語") === "blog/runs/2026-12-07/102003-main-failed.json");
    check("形の違う名前は読まない", parseRunPath("blog/runs/2026-12-07/oops.json") === null && parseRunPath("blog/posts/2026-12-07/x.md") === null);

    // --- その日の記事（content/blog の自動投稿も数える） ---
    const ops = memoryBlobOps();
    const store = new BlobStore(ops, dir);
    const gitToday = await store.todaysPost(DAY);
    check("content/blog のその日の自動投稿（generated: true）を「その日の記事」と数える", gitToday?.source === "git" && gitToday.slug === "git-auto-post");
    check("手書きの記事（generated: false）は数えない", (await store.todaysPost(NEXT)) === null);
    const blocked = await store.acquireLock(DAY);
    check("その日の記事があれば鍵を取らない（二重投稿にしない）", !blocked.ok && ops.files.size === 0, blocked.ok ? "" : blocked.reason);

    // --- 鍵 ---
    const DATE = "2026-10-10";
    const a = new BlobStore(ops, dir);
    const b = new BlobStore(ops, dir);
    const la = await a.acquireLock(DATE);
    check("鍵を取れる", la.ok && !la.reused && ops.files.has(lockPath(DATE)));
    const lb = await b.acquireLock(DATE);
    check("ほかの実行の鍵が新しければ取らない（実行中）", !lb.ok);
    const la2 = await a.acquireLock(DATE);
    check("自分の鍵（送り直し）は取れたことにする", la2.ok);
    ops.age(lockPath(DATE), LOCK_STALE_MS + 60_000);
    const lb2 = await b.acquireLock(DATE);
    check("15分より古い鍵（止まった実行の残り）は引き継ぐ", lb2.ok && lb2.reused);
    const c = new BlobStore(ops, dir);
    const lc = await c.acquireLock(DATE);
    check("引き継いだ直後の鍵は、ほかの実行が取らない", !lc.ok);

    // --- 保存 ---
    const post = md({ title: "Blob の記事", slug: "blob-post", category: "katsushika-subsidy", intent: "テスト Blob", publishedAt: DATE, generated: true });
    const saved = await b.save(lb2.ok ? lb2.ref : "", DATE, "blob-post", post);
    check("記事を保存する", saved.pathname === postPath(DATE, "blob-post") && ops.files.get(saved.pathname)?.body === post);
    check("保存したら鍵は消える", !ops.files.has(lockPath(DATE)));
    const after = await c.acquireLock(DATE);
    check("保存した日は、ほかの実行が鍵を取らない", !after.ok && !ops.files.has(lockPath(DATE)));
    const blobToday = await c.todaysPost(DATE);
    check("Blob のその日の記事を見つける（題名も読む）", blobToday?.source === "blob" && blobToday.slug === "blob-post" && blobToday.title === "Blob の記事");

    // 保存の直前に、同じ日の記事が見つかったとき（ほかの実行が先に公開した）：保存しない・鍵は消える
    ops.files.set(lockPath(DATE), { body: "{}", etag: '"x"', uploadedAt: new Date().toISOString() });
    let threw = false;
    try {
      await c.save(lockPath(DATE), DATE, "another-post", post);
    } catch {
      threw = true;
    }
    check("同じ日の記事があれば保存しない（上書き・2本目にしない）", threw && !ops.files.has(postPath(DATE, "another-post")));
    check("保存しなかったときも鍵は消える", !ops.files.has(lockPath(DATE)));

    // 同じ名前の記事がすでにある（別の日付の鍵で保存しようとした）：上書きしない
    const DATE2 = "2026-10-11";
    const lockD = await c.acquireLock(DATE2);
    ops.files.set(postPath(DATE2, "dup"), { body: "old", etag: '"y"', uploadedAt: new Date().toISOString() });
    let threw2 = false;
    try {
      // その日の記事として見つかるので、ここで止まる（上書きしない）
      await c.save(lockD.ok ? lockD.ref : "", DATE2, "dup", post);
    } catch {
      threw2 = true;
    }
    check("同じ名前の記事は上書きしない", threw2 && ops.files.get(postPath(DATE2, "dup"))?.body === "old" && !ops.files.has(lockPath(DATE2)));
    ops.files.delete(postPath(DATE2, "dup"));

    // --- 既存記事（content/blog ＋ Blob） ---
    ops.files.set(postPath("2026-10-12", "git-auto-post"), { body: md({ title: "重複", slug: "git-auto-post", category: "battery", intent: "x", publishedAt: "2026-10-12" }), etag: '"z"', uploadedAt: new Date().toISOString() });
    const files = await store.postFiles();
    check(
      "既存記事は content/blog と Blob の両方（ファイル名は content/blog の形）",
      files.some((f) => f.source === "git" && f.file === `${DAY}-git-auto-post.md`) && files.some((f) => f.source === "blob" && f.file === `${DATE}-blob-post.md`),
      files.map((f) => `${f.source}:${f.file}`).join(", "),
    );
    check("同じ slug の記事が content/blog にあれば、Blob の方は数えない", files.filter((f) => f.file.endsWith("-git-auto-post.md")).length === 1);
    const existing = await store.listExisting();
    check(
      "既存記事の並びはファイル名の新しい順（content/blog だけのときと同じ並べ方）",
      existing.map((e) => e.slug).join(",") === "blob-post,hand-written,git-auto-post",
      existing.map((e) => e.slug).join(","),
    );
    check("inFileOrder はファイル名の新しい順", inFileOrder([{ file: "2026-01-01-a.md", raw: md({ slug: "a" }) }, { file: "2026-02-01-b.md", raw: md({ slug: "b" }) }]).map((e) => e.slug).join(",") === "b,a");
    let emptyThrew = false;
    try {
      await new BlobStore(memoryBlobOps(), path.join(dir, "missing")).postFiles();
    } catch {
      emptyThrew = true;
    }
    check("content/blog が読めない（0 本）ときは書かずに止める", emptyThrew);

    // --- その日に落ちた題材（予備の回は別の題材を選ぶ） ---
    for (const [time, slot, status, topic] of [
      ["102001", "main", "draft", "topic-a"],
      ["152001", "backup", "draft", "topic-b"],
      ["152002", "backup", "failed", "topic-c"],
      ["152003", "backup", "published", "topic-d"],
    ] as const) {
      ops.files.set(runPath(DATE, time, slot, status, topic), { body: "{}", etag: `"${time}"`, uploadedAt: new Date().toISOString() });
    }
    ops.files.set(runPath(NEXT, "102001", "main", "draft", "topic-e"), { body: "{}", etag: '"e"', uploadedAt: new Date().toISOString() });
    const drafts = await store.draftTopicsToday(DATE);
    check("その日の draft の題材だけを読む（記録の中に failedTopics が無いとき）", drafts.join(",") === "topic-a,topic-b", drafts.join(","));

    // --- 題材の選び直し ---
    const first = pickTopic([]);
    const second = first ? pickTopic([], [first.slug]) : null;
    check("落ちた題材を避けて、別の題材を選ぶ", Boolean(first && second && second.slug !== first.slug), `${first?.slug} → ${second?.slug}`);
    const all = unusedTopics([]).map((t) => t.slug);
    // 2026-12-07 から：落ちた題材は、その日はもう選ばない（依頼者の方針。避けると何も残らなければ、記事の回が題材を足す：auto-topics.ts）
    check("全部を避けたら選ばない（同じ日に、落ちた題材で書き直さない）", pickTopic([], all) === null);

    // --- サイトの記事の合わせ方 ---
    const git = [
      parsePostRaw(md({ title: "G1", slug: "same-slug", category: "katsushika-subsidy", intent: "意図 1", publishedAt: "2026-10-01" }), "2026-10-01-same-slug.md", "git")!,
      parsePostRaw(md({ title: "G2", slug: "g2", category: "katsushika-subsidy", intent: "意図 2", publishedAt: "2026-10-02" }), "2026-10-02-g2.md", "git")!,
    ];
    const blob = [
      parsePostRaw(md({ title: "B1", slug: "same-slug", category: "katsushika-subsidy", intent: "意図 9", publishedAt: "2026-10-05" }), "2026-10-05-same-slug.md", "blob")!,
      parsePostRaw(md({ title: "B2", slug: "b2", category: "katsushika-subsidy", intent: "意図 2", publishedAt: "2026-10-06" }), "2026-10-06-b2.md", "blob")!,
      parsePostRaw(md({ title: "B3", slug: "b3", category: "katsushika-subsidy", intent: "意図 3", publishedAt: "2026-10-07" }), "2026-10-07-b3.md", "blob")!,
      parsePostRaw(md({ title: "B4", slug: "b4", category: "katsushika-subsidy", intent: "意図 4", publishedAt: "2026-10-08", draft: true }), "2026-10-08-b4.md", "blob")!,
    ];
    check("作り物の記事を読める（カテゴリが台帳にある）", git.every(Boolean) && blob.every(Boolean));
    const merged = mergePosts(git, blob);
    check(
      "合わせた一覧：同じ slug・同じ検索意図は content/blog を優先、draft は出さない、新しい順",
      merged.map((x) => `${x.slug}:${x.source}`).join(",") === "b3:blob,g2:git,same-slug:git",
      merged.map((x) => `${x.slug}:${x.source}`).join(","),
    );

    // --- IndexNow の鍵・公開の確認 ---
    const keyFile = path.join(process.cwd(), "public", `${INDEXNOW_KEY}.txt`);
    check("IndexNow の鍵のファイルが public にあり、中身が同じ", fs.existsSync(keyFile) && fs.readFileSync(keyFile, "utf8").trim() === INDEXNOW_KEY);
    check("公開の確認：h1 の文節の span・文字の参照・空白を外して比べる", normTitle('<span class="ib">太陽光と</span> <span class="ib">蓄電池&amp;補助金</span>') === normTitle("太陽光と蓄電池&補助金"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
