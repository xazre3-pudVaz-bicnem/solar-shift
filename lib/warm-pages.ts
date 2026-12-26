/**
 * サイトを描き直したあと（revalidate）に、公開しているページを一度ずつ開いておく。
 *
 * ブログの自動投稿は、公開したあとに全ページのキャッシュを捨てる。捨てたままだと、その日に最初に開いた方が、
 * ページごとに描き直しを待つことになる（2026-12-26 に、同じ作りのほかのサイトの本番で 1.0〜1.5 秒。温まっているページは 0.1 秒前後）。
 * 訪問の少ないページほど「最初の1人」が多いので、Cron の応答を返したあとに、こちらで先に開く。
 *
 * - 開くだけ（GET）。失敗しても公開には影響しない。結果は Logs の "site.warm"
 * - 同時に開く数と終わりの時刻を決めておく（関数の上限 800 秒を超えない・本番に負荷をかけない）
 */
export type WarmResult = { total: number; ok: number; failed: number; skipped: number; ms: number; slowestMs: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function warmPages(
  origin: string,
  paths: string[],
  { concurrency = 6, delayMs = 8_000, budgetMs = 150_000, timeoutMs = 20_000 }: { concurrency?: number; delayMs?: number; budgetMs?: number; timeoutMs?: number } = {},
): Promise<WarmResult> {
  const started = Date.now();
  const base = origin.replace(/\/+$/, "");
  const queue = [...new Set(paths)];
  const result: WarmResult = { total: queue.length, ok: 0, failed: 0, skipped: 0, ms: 0, slowestMs: 0 };
  // キャッシュを捨てる指示は、応答を返したあとに効く。効く前に開くと古いページを温めてしまうので、少し待つ
  await sleep(delayMs);
  const worker = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      if (Date.now() - started > budgetMs) {
        result.skipped++;
        continue;
      }
      const t = Date.now();
      try {
        const res = await fetch(`${base}${path}`, { cache: "no-store", headers: { "user-agent": "site-warmup" }, signal: AbortSignal.timeout(timeoutMs) });
        await res.arrayBuffer();
        if (res.ok) result.ok++;
        else result.failed++;
      } catch {
        result.failed++;
      }
      result.slowestMs = Math.max(result.slowestMs, Date.now() - t);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  result.ms = Date.now() - started;
  return result;
}
