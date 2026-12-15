/**
 * 他社見積もりの無料診断（/quote-check）の、フォームとサーバーが共有する決まり。
 * ブラウザ側の部品からも読むので、ほかのモジュールを import しない（配信する JS を増やさない）。
 *
 * ファイルの扱い（2026-12-15 の指示書「見積書の画像・PDFを安全にアップロード」）
 * - 受け付けるのは、写真（JPEG・PNG・WebP）と PDF だけ。種類はファイルの先頭のバイトで決める（名前や申告された種類を信じない）
 * - 写真はブラウザの中で JPEG に描き直してから送る（長い辺 2000px まで。撮影の位置などの付帯情報 = Exif は描き直しで消える）
 * - サーバーは受け取ったファイルを保存しない。担当者へのメール（Resend）に添付するだけ
 * - 合計の大きさは 4MB まで（Vercel の関数が受け取れる本文は 4.5MB まで。項目の分を残す）
 */

export const QUOTE_MAX_FILES = 5;
/** 送るファイルの合計（描き直したあとの大きさ） */
export const QUOTE_MAX_TOTAL_BYTES = 4 * 1024 * 1024;
/** 描き直す前の写真の大きさの上限（大きすぎる写真で、端末の動作が止まらないように） */
export const QUOTE_MAX_SOURCE_IMAGE_BYTES = 30 * 1024 * 1024;

/** 特に見てほしい点（任意・複数）。値はこの一覧のものだけを受け付ける */
export const QUOTE_CONCERNS = ["価格・内訳", "容量（kW・kWh）", "メーカー・型番", "保証", "補助金の条件", "工事の内容"] as const;

/** 契約の状況（任意）。クーリング・オフの期間に関わるので、急ぎかどうかを担当者が判断するのに使う */
export const QUOTE_CONTRACT_STATES = ["まだ契約していない", "契約した・申し込んだ", "わからない"] as const;

export type QuoteFileKind = "jpeg" | "png" | "webp" | "pdf";

/** ファイルの先頭のバイトで種類を決める。当てはまらなければ null */
export function sniffFileType(bytes: Uint8Array): QuoteFileKind | null {
  const at = (i: number, ...values: number[]) => values.every((v, k) => bytes[i + k] === v);
  if (bytes.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "jpeg";
  if (bytes.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (bytes.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  if (bytes.length >= 5 && at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "pdf";
  return null;
}

/**
 * PDF に、開いたときに動く仕掛け（JavaScript・外部の起動・埋め込みファイル・動画など）が書かれているか。
 * 見積書の PDF には、ふつう要らないもの。見つかったら受け付けず、写真で送ってもらう（担当者の端末を守るため）。
 *
 * - 見るのは、辞書（<< … >>）などの地の部分だけ。stream 〜 endstream の中身（画像・圧縮されたデータ）は除いてから探す。
 *   中身まで探すと、スキャンした PDF の画像のデータに、偶然「/JS」の並びが出て断ってしまう（4MB で2割近く）。
 * - 名前の「#xx」（16進の書き方。/J#53 = /JS）は、戻してから照らす。
 * - 圧縮されたオブジェクトの中（/ObjStm）までは見ない（簡易な点検）。
 */
export function pdfHasActiveContent(bytes: Uint8Array): boolean {
  // 名前の部分は ASCII なので、1バイト＝1文字として読む
  let text = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) text += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  const outside = text
    // 「endstream」の中の「stream」から始めない（間の辞書を消してしまうため）
    .replace(/(?<!end)stream\r?\n[\s\S]*?endstream/g, "stream endstream")
    .replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  return /\/(?:JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)(?![A-Za-z0-9])/.test(outside);
}

export const QUOTE_KIND_LABEL: Record<QuoteFileKind, string> = { jpeg: "JPEG", png: "PNG", webp: "WebP", pdf: "PDF" };
export const QUOTE_KIND_EXT: Record<QuoteFileKind, string> = { jpeg: "jpg", png: "png", webp: "webp", pdf: "pdf" };

/** 大きさの表示（KB・MB） */
export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))}KB`;
  const mb = n / 1024 / 1024;
  return Number.isInteger(mb) ? `${mb}MB` : `${mb.toFixed(1)}MB`;
}
