/**
 * IndexNow（Bing など）に、新しい記事の URL を知らせる（Vercel Cron の自動投稿が、公開したときに送る）。
 *
 * 2026-12-05 までは、bot の push → Vercel の本番デプロイ → .github/workflows/indexnow.yml（scripts/indexnow.mjs）が、
 * 変わった記事・/blog・記事のカテゴリを送っていた。Vercel Blob の記事はデプロイを伴わないので、ここで同じ URL を送る。
 * 鍵は公開の文字列（public/<鍵>.txt に置いてあるもの。秘密ではない）。ファイルとの一致は npm run blog:blob-selftest が確かめる。
 */
export const INDEXNOW_KEY = "19065891757ebf0ce0ff4633cc0c34b7";

export async function pingIndexNow(site: string, paths: string[]): Promise<{ ok: boolean; status?: number; detail: string }> {
  const base = site.replace(/\/+$/, "");
  const urlList = [...new Set(paths)].map((p) => `${base}${p}`);
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(base).host, key: INDEXNOW_KEY, keyLocation: `${base}/${INDEXNOW_KEY}.txt`, urlList }),
      signal: AbortSignal.timeout(10_000),
    });
    // 200 = 受け付けた、202 = 受け付けた（鍵の確認待ち）
    return { ok: res.status === 200 || res.status === 202, status: res.status, detail: `${urlList.length} 件` };
  } catch (e) {
    return { ok: false, detail: String(e).slice(0, 200) };
  }
}
