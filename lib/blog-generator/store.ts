import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { inFileOrder, readPostFiles, type ExistingWithMeta } from "./existing";
import { LOCKS_PREFIX, POSTS_PREFIX, RUNS_PREFIX, gitFileNameFor, lockPath, parseRunPath, postPath, readBlobPostFiles, slugFromPath, vercelBlobOps, type BlobOps } from "../blog-blob";

/** 鍵がこれより古ければ、止まった実行の残りとみなす（関数の上限 maxDuration 800 秒より長く） */
export const LOCK_STALE_MS = 15 * 60 * 1000;

export type LockResult = { ok: true; ref: string; reused: boolean } | { ok: false; reason: string };

/**
 * 自動投稿の記事の置き場所（2026-12-07 から本番：Vercel Cron → app/api/cron/generate-post → ここ）。置き方は lib/blog-blob.ts。
 * 記事の中身（前付けつきの Markdown）は、GitHub Actions 版が content/blog に書いていたものと同じ（toMarkdown）。
 *
 * 二重投稿の防止（Vercel Cron は「同じ回を2回呼ぶことがある」「失敗しても再試行しない」と公式の説明にある）：
 *   1. その日（日本時間）の記事が Blob か content/blog（自動投稿＝前付けに generated: true）にあれば、何もしない
 *   2. その日の鍵（blog/locks/<日付>.json）を「無いときだけ作る」。あれば、15分以内は実行中として何もしない。
 *      15分より古い鍵（関数の上限で止まった実行の残り）は、ETag が同じときだけ書き換えて引き継ぐ（2つが同時に引き継がない）
 *   3. 鍵を取ったあとと、保存の直前に、もう一度その日の記事を探す。記事は「無いときだけ作る」（上書きしない）
 * 検査に通らなかった記事は記事として置かない（施主の方針「基準を満たす日だけ公開」。原稿は実行の記録に残す：route.ts）。
 * 終わったら（公開・見送り・失敗のどれでも）鍵を消す → 予備の回がすぐやり直せる。
 */
export class BlobStore {
  private readonly runId = randomUUID();
  /** ops・localDir は試験用（既定は本物の Vercel Blob と content/blog） */
  constructor(
    private readonly ops: BlobOps = vercelBlobOps(),
    private readonly localDir: string = path.join(process.cwd(), "content", "blog"),
  ) {}

  /** その日の自動投稿（Blob → content/blog の順に探す）。公開の確認と二重投稿の防止に使う */
  async todaysPost(today: string): Promise<{ slug: string; title: string; source: "blob" | "git" } | null> {
    const entries = (await this.ops.list(`${POSTS_PREFIX}${today}/`)).filter((e) => e.pathname.endsWith(".md"));
    for (const e of entries) {
      const raw = await this.ops.read(e.pathname);
      let title = "";
      try {
        if (raw) title = String(matter(raw).data.title ?? "");
      } catch {
        // 読めない記事でも「その日の記事がある」には数える（二重投稿にしない）
      }
      return { slug: slugFromPath(e.pathname), title, source: "blob" };
    }
    if (fs.existsSync(this.localDir)) {
      for (const f of fs.readdirSync(this.localDir).filter((x) => x.startsWith(`${today}-`) && x.endsWith(".md"))) {
        const { data } = matter(fs.readFileSync(path.join(this.localDir, f), "utf8"));
        if (data.generated === true) return { slug: String(data.slug ?? f.slice(today.length + 1, -3)), title: String(data.title ?? ""), source: "git" };
      }
    }
    return null;
  }

  /** content/blog と Blob の記事ファイル（ファイル名は content/blog に移したときの名前）。同じ名前は content/blog を優先 */
  async postFiles(): Promise<{ file: string; raw: string; source: "git" | "blob" }[]> {
    const git = readPostFiles(this.localDir).map((f) => ({ ...f, source: "git" as const }));
    // content/blog が関数に同梱されていないと 0 本に見え、既存の記事と同じ題材・slug を書いてしまう → 書かずに止める
    if (git.length === 0) throw new Error(`content/blog の記事が見つかりません（${this.localDir}）。next.config.ts の outputFileTracingIncludes を確かめてください`);
    const names = new Set(git.map((f) => f.file));
    const slugs = new Set(git.map((f) => String(matter(f.raw).data.slug ?? f.file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, ""))));
    const blob = (await readBlobPostFiles(await this.ops.list(POSTS_PREFIX), (e) => this.ops.read(e.pathname)))
      .filter(({ entry }) => !names.has(gitFileNameFor(entry.pathname)) && !slugs.has(slugFromPath(entry.pathname)))
      .map(({ entry, raw }) => ({ file: gitFileNameFor(entry.pathname), raw, source: "blob" as const }));
    return [...git, ...blob];
  }

  /** 題材の重複・検査に使う既存記事（content/blog ＋ Blob。ファイル名の新しい順＝content/blog だけのときと同じ並び） */
  async listExisting(): Promise<ExistingWithMeta[]> {
    return inFileOrder(await this.postFiles());
  }

  /**
   * その日に、検査・読み直しに通らなかった題材（予備の回は、ほかの題材を選ぶ。同じ日には選び直さない）。
   * 実行の記録の名前の draft の題材と、記録の中の failedTopics（1回の実行で、落ちたら別の題材で書き直す：2026-12-07 から）
   */
  async draftTopicsToday(today: string): Promise<string[]> {
    const out: string[] = [];
    const add = (slug: unknown) => {
      if (typeof slug === "string" && slug && !out.includes(slug)) out.push(slug);
    };
    for (const e of await this.ops.list(`${RUNS_PREFIX}${today}/`)) {
      const run = parseRunPath(e.pathname);
      if (!run || run.slot === "topics") continue;
      if (run.status === "draft") add(run.topicId);
      const raw = await this.ops.read(e.pathname).catch(() => null);
      try {
        const body = raw ? (JSON.parse(raw) as { failedTopics?: unknown }) : null;
        if (Array.isArray(body?.failedTopics)) body.failedTopics.forEach(add);
      } catch {
        // 読めない記録は、名前の題材だけを使う
      }
    }
    return out;
  }

  async acquireLock(today: string): Promise<LockResult> {
    const done = await this.todaysPost(today);
    if (done) return { ok: false, reason: `今日の自動投稿は公開済みです（${done.slug}）` };
    const lock = await this.takeLock(today);
    if (!lock.ok) return lock;
    // 鍵を取る間に、ほかの実行が公開を終えて鍵を消していた場合
    const again = await this.todaysPost(today);
    if (again) {
      await this.release(lock.ref);
      return { ok: false, reason: `今日の自動投稿は公開済みです（${again.slug}）` };
    }
    return lock;
  }

  private async takeLock(today: string): Promise<LockResult> {
    return takeBlobLock(this.ops, lockPath(today), this.runId, "今日の自動投稿が実行中です");
  }

  /**
   * 記事を置く（blog/posts/<日付>/<slug>.md。上書きしない）。保存の直前にもう一度その日の記事を探す。
   * 鍵は、保存できてもできなくても消す
   */
  async save(lockRef: string, date: string, slug: string, markdown: string): Promise<{ pathname: string }> {
    try {
      const done = await this.todaysPost(date);
      if (done) throw new Error(`保存の直前に、同じ日の記事が見つかりました（${done.slug}）。ほかの実行が先に公開したため、こちらは保存しません`);
      const pathname = postPath(date, slug);
      if ((await this.ops.create(pathname, markdown, "text/markdown; charset=utf-8")) === "exists") {
        throw new Error(`同じ名前の記事がすでにあります（${pathname}）`);
      }
      return { pathname };
    } finally {
      await this.release(lockRef);
    }
  }

  async release(ref: string) {
    if (!ref.startsWith(LOCKS_PREFIX)) return;
    await this.ops.remove(ref).catch((e) => console.warn("[blog] 鍵を消せませんでした（15分たつと、次の実行が古い鍵として引き継ぎます）", e));
  }
}

/**
 * Blob の鍵（無いときだけ作る）。15分より古い鍵（関数の上限で止まった実行の残り）は、ETag が同じときだけ書き換えて引き継ぐ
 * （2つが同時に引き継がない）。その日の鍵（blog/locks/<日付>.json）と、題材の鍵（blog/locks/topics.json）で使う。
 * 終わったら（どの結果でも）呼び出し側が消す
 */
export async function takeBlobLock(ops: BlobOps, p: string, runId: string, busyReason: string): Promise<LockResult> {
  const body = JSON.stringify({ runId, startedAt: new Date().toISOString() });
  if ((await ops.create(p, body, "application/json")) === "created") return { ok: true, ref: p, reused: false };
  const held = await ops.head(p);
  if (!held) {
    // ちょうど前の実行が終わって消した
    if ((await ops.create(p, body, "application/json")) === "created") return { ok: true, ref: p, reused: false };
    return { ok: false, reason: "同じ時刻に別の実行が始まったため、こちらは止めました" };
  }
  if (Date.now() - Date.parse(held.uploadedAt) < LOCK_STALE_MS) {
    // 自分が置いた鍵が、送り直しで「すでにある」と返った場合は、自分の鍵
    const raw = await ops.read(p, { fresh: true }).catch(() => null);
    if (raw?.includes(runId)) return { ok: true, ref: p, reused: false };
    return { ok: false, reason: busyReason };
  }
  if ((await ops.replace(p, body, "application/json", held.etag)) === "replaced") return { ok: true, ref: p, reused: true };
  return { ok: false, reason: "同じ時刻に別の実行が始まったため、こちらは止めました" };
}
