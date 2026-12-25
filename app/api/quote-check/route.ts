import { NextResponse } from "next/server";
import { siteConfig, contactEmail } from "@/lib/site";
import { clean, oneLine, entryLine, validTel, validEmail, defaultFrom, clientIp, createRateLimiter, isCrossSite } from "@/lib/form-server";
import { CONTACT_PREFS, prefProblem } from "@/lib/contact-options";
import { askBlock, receiptMail } from "@/lib/contact-mail";
import { sendReceiptLater, takeReceiptSlot } from "@/lib/receipt";
import {
  QUOTE_MAX_FILES,
  QUOTE_MAX_TOTAL_BYTES,
  QUOTE_CONCERNS,
  QUOTE_CONTRACT_STATES,
  QUOTE_KIND_EXT,
  QUOTE_KIND_LABEL,
  sniffFileType,
  pdfHasActiveContent,
  formatBytes,
  type QuoteFileKind,
} from "@/lib/quote-check";

/**
 * 他社見積もりの無料診断（/quote-check）の受け付け。見積書の写真・PDF を、担当者へのメールに添付して送る。
 *
 * - 受け取ったファイルは保存しない（ディスクにもストレージにも書かない）。Resend のメールに添付するだけ
 * - ファイルは最大5件・合計 4MB。種類は先頭のバイトで決める（JPEG・PNG・WebP・PDF だけ）。名前はこちらで付け直す
 * - PDF に開いたときに動く仕掛けが書かれていれば、受け付けない（lib/quote-check.ts の pdfHasActiveContent）
 * - ログに出すのは、件数と Resend の受付番号と、失敗したときの状態コードだけ（お名前・連絡先・ファイルの中身は出さない）
 * - 同じ IP からの送信は、10分に3件まで（お問い合わせフォームとは別に数える）
 * - 必須：お名前・連絡先（メールか電話のどちらか）・見積書のファイルか見積もりの内容（ご記入）のどちらか
 *
 * 送信先・送信元・返信先の決め方と、お客様への受付の確認のメール（lib/receipt.ts）は、お問い合わせ（app/api/contact/route.ts）と同じ。
 */

export const dynamic = "force-dynamic";

const takeSlot = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 3 });
/** 本文全体の上限（ファイルの合計＋項目と区切りの分） */
const BODY_LIMIT = QUOTE_MAX_TOTAL_BYTES + 256 * 1024;
const AREAS = new Set(["葛飾区", "足立区", "江戸川区", "墨田区", "その他の東京都内", "千葉県", "埼玉県", "その他"]);
const TOO_LARGE = "ファイルが大きすぎます。合計4MBまでです。枚数を減らすか、写真で撮り直して送ってください。";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

interface Attachment {
  filename: string;
  kind: QuoteFileKind;
  size: number;
  content: string;
}

export async function POST(req: Request) {
  // ほかのサイトのページから送らせたものは受け付けない（IP ごとの制限をすり抜けられるため。lib/form-server.ts）
  if (isCrossSite(req)) return bad("このページからは送信できません。", 403);
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) return bad("不正なリクエストです。");
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > BODY_LIMIT) return bad(TOO_LARGE, 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return bad("不正なリクエストです。");
  }

  // ハニーポットに値があればスパム扱い（成功を装って終了）
  if (clean(form.get("website"))) return NextResponse.json({ ok: true });

  const name = clean(form.get("name"), 100);
  const email = clean(form.get("email"), 200);
  const tel = clean(form.get("tel"), 40);
  const areaRaw = clean(form.get("area"), 50);
  const area = AREAS.has(areaRaw) ? areaRaw : "";
  const contractRaw = clean(form.get("contract"), 30);
  const contract = (QUOTE_CONTRACT_STATES as readonly string[]).includes(contractRaw) ? contractRaw : "";
  const concerns = [...new Set(form.getAll("concerns").map((v) => clean(v, 30)))].filter((v) => (QUOTE_CONCERNS as readonly string[]).includes(v));
  const message = clean(form.get("message"), 4000);
  const prefRaw = clean(form.get("pref"), 40);
  const pref = CONTACT_PREFS.includes(prefRaw) ? prefRaw : "";

  if (!name) return bad("お名前をご記入ください。");
  if (!email && !tel) return bad("ご連絡先として、メールアドレスか電話番号のどちらかをご記入ください。");
  if (email && !validEmail(email)) return bad("メールアドレスの形式が正しくありません。");
  if (tel && !validTel(tel)) return bad("電話番号の形式が正しくありません。");
  const prefError = prefProblem(pref, email, tel);
  if (prefError) return bad(prefError);

  // ── ファイル
  const entries = form.getAll("files");
  if (entries.some((v) => typeof v === "string")) return bad("不正なリクエストです。");
  const files = entries as File[];
  if (files.length > QUOTE_MAX_FILES) return bad(`ファイルは${QUOTE_MAX_FILES}件までです。`);
  if (files.reduce((sum, f) => sum + f.size, 0) > QUOTE_MAX_TOTAL_BYTES) return bad(TOO_LARGE, 413);
  const attachments: Attachment[] = [];
  for (const [i, file] of files.entries()) {
    if (file.size === 0) return bad("空のファイルが含まれています。選び直してください。");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffFileType(bytes);
    if (!kind) return bad("受け付けられない種類のファイルが含まれています。写真（JPEG・PNG）か PDF で送ってください。", 415);
    if (kind === "pdf" && pdfHasActiveContent(bytes)) {
      return bad("この PDF は、安全のため受け付けられませんでした。お手数ですが、見積書を写真で撮って送ってください。", 415);
    }
    attachments.push({ filename: `quote-${i + 1}.${QUOTE_KIND_EXT[kind]}`, kind, size: bytes.length, content: Buffer.from(bytes).toString("base64") });
  }
  if (attachments.length === 0 && !message) {
    return bad("見積書のファイルを選ぶか、見積もりの内容（総額・容量・機器など）をご記入ください。");
  }

  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_EMAIL_TO || contactEmail();
  const from = process.env.CONTACT_EMAIL_FROM || defaultFrom();
  if (!apiKey || !to) return bad("フォーム送信は準備中です。", 503);

  const ip = clientIp(req);
  const slot = ip ? takeSlot(ip) : null;
  if (slot && !slot.ok) {
    return NextResponse.json(
      { error: "短い時間に続けて送信されました。お手数ですが、メールでお送りください。" },
      { status: 429, headers: { "Retry-After": String(slot.retryAfter) } },
    );
  }
  const releaseSlot = () => {
    if (slot?.ok) slot.release();
  };

  const text = [
    `${siteConfig.name} サイトの「他社見積もりの無料診断」から依頼がありました。`,
    "",
    `お名前: ${name}`,
    `メール: ${email || "（未入力）"}`,
    `電話: ${tel || "（未入力）"}`,
    `ご連絡の方法: ${pref || "（選択なし）"}`,
    `エリア: ${area || "（未選択）"}`,
    `契約の状況: ${contract || "（未選択）"}`,
    `特に見てほしい点: ${concerns.length ? concerns.join("、") : "（選択なし）"}`,
    "",
    "見積もりについて（ご記入）:",
    message || "（記入なし）",
    "",
    `添付ファイル: ${attachments.length}件`,
    ...attachments.map((a) => `  ${a.filename}（${QUOTE_KIND_LABEL[a.kind]}・${formatBytes(a.size)}）`),
    ...(attachments.length
      ? [
          "添付ファイルは、サイトのサーバーには保存していません（このメールにだけ付いています）。",
          "診断が終わったら、社内で決めた保存期間に沿って削除してください。",
        ]
      : []),
    "",
    ...askBlock("quote_check", "", pref),
    "",
    "――",
    `入口のページ: ${entryLine(form.get("entryPage"), form.get("entryLocation"))}`,
    "（このサイトの中で、診断のページへのリンクを押したページ。かっこの中は、そのページのどこで押したか）",
  ].join("\n");

  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        ...(email ? { reply_to: email } : {}),
        subject: `【${siteConfig.name}】他社見積もりの無料診断（${oneLine(name)} 様・ファイル${attachments.length}件）`,
        text,
        ...(attachments.length
          ? // 種類は、Resend がファイル名の拡張子から決める
            { attachments: attachments.map((a) => ({ filename: a.filename, content: a.content })) }
          : {}),
      }),
    });
  } catch (e) {
    releaseSlot();
    console.error("[quote-check] Resend に接続できない", e instanceof Error ? e.name : "unknown");
    return bad("送信に失敗しました。時間をおいて再度お試しください。", 502);
  }

  if (!res.ok) {
    releaseSlot();
    // 出すのは状態コードとエラーの種類だけ（Resend のメッセージ本文には、入力したアドレスが入ることがあるので出さない）
    const detail = (await res.json().catch(() => null)) as { name?: string } | null;
    console.error("[quote-check] Resend での送信に失敗", res.status, detail?.name ?? "");
    return bad("送信に失敗しました。時間をおいて再度お試しください。", 502);
  }
  const sent = (await res.json().catch(() => null)) as { id?: string } | null;
  console.info("[quote-check] Resend が受け付けた", sent?.id ?? "(番号なし)", `添付${attachments.length}件`);

  // ここから先は、ご依頼が担当者に届いたあと。確認のメールが送れなくても、成功として返す
  const receipt = takeReceiptSlot(email, ip);
  if (receipt) sendReceiptLater("quote-check", receiptMail({ kind: "quote_check", topic: "", pref, fileCount: attachments.length, now: new Date() }), email, { apiKey, from });
  return NextResponse.json({ ok: true, receipt });
}
