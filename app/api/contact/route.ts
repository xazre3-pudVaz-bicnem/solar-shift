import { NextResponse } from "next/server";
import { siteConfig, contactEmail } from "@/lib/site";
import { clean, oneLine, entryLine, validTel, validEmail, defaultFrom, clientIp, createRateLimiter, isCrossSite } from "@/lib/form-server";
import { CONTACT_PREFS, SURVEY_DAYS, prefProblem } from "@/lib/contact-options";
import { askBlock, receiptMail } from "@/lib/contact-mail";
import { sendReceiptLater, takeReceiptSlot } from "@/lib/receipt";

/**
 * お問い合わせフォームの送信先。
 * RESEND_API_KEY が設定されていれば、Resend でメールを送る。
 * 未設定なら 503 を返し、フロント側でメールアドレスを案内する（送信したふりをしない）。
 *
 * 送信先 … CONTACT_EMAIL_TO。無ければ lib/site.ts の連絡先メール
 * 送信元 … CONTACT_EMAIL_FROM。無ければ「サイト名 <form@本番ドメイン>」（Resend で確認済みのドメイン solarshift.jp）。
 *          「noreply」は、Resend の届きやすさの点検で「信頼を下げる」と指摘されるので使わない
 * 返信先 … お客様がメールアドレスを書いたときは、そのアドレス（届いたメールにそのまま返信できる）
 *
 * 必須：お名前・連絡先（メールアドレスか電話番号のどちらか）
 * 任意：ご相談内容（2026-12-14 から任意。書かれていなければ本文に「（記入なし）」。相談の種類は選択肢で届く）・町名・月の電気代・太陽光の有無・蓄電池の有無
 *       ご連絡の方法・時間帯、現地調査の希望（2026-12-25 から。決まった選択肢だけを受け取る）
 * 自動：入口のページ（entryPage・entryLocation。フォームが付ける。2026-12-15 から、本文の最後に書くだけ）
 *
 * 担当者へのお知らせが送れたら、メールアドレスを書いたお客様に、受付の確認のメールを送る（2026-12-25 から。歯止めは lib/receipt.ts）
 */

export const dynamic = "force-dynamic";

interface Payload {
  name?: string;
  email?: string;
  tel?: string;
  area?: string;
  town?: string;
  topic?: string;
  message?: string;
  bill?: string;
  hasSolar?: string;
  hasBattery?: string;
  pref?: string;
  surveyDays?: unknown;
  website?: string; // ハニーポット
  entryPage?: string; // 入口：お問い合わせページへのリンクを押したページのパス（GA4 の link_page と同じ値）
  entryLocation?: string; // 入口：そのページのどこで押したか（GA4 の link_location と同じ値）
}

/**
 * 同じ IP からの続けての送信を止める（10分に5件まで）。点検の中身は lib/form-server.ts の createRateLimiter。
 * 見積もりの診断（app/api/quote-check）とは別に数える。
 */
const takeSlot = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 5 });

export async function POST(req: Request) {
  // ほかのサイトのページから送らせたものは受け付けない（IP ごとの制限をすり抜けられるため。lib/form-server.ts）
  if (isCrossSite(req)) return NextResponse.json({ error: "このページからは送信できません。" }, { status: 403 });
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "不正なリクエストです。" }, { status: 400 });
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return NextResponse.json({ error: "不正なリクエストです。" }, { status: 400 });
  }
  const data = raw as Payload;

  // ハニーポットに値があればスパム扱い（成功を装って終了）
  if (clean(data.website)) return NextResponse.json({ ok: true });

  const name = clean(data.name, 100);
  const email = clean(data.email, 200);
  const tel = clean(data.tel, 40);
  const area = clean(data.area, 50);
  const town = clean(data.town, 50);
  const topic = clean(data.topic, 100);
  const message = clean(data.message, 4000);
  const bill = clean(data.bill, 40);
  const hasSolar = clean(data.hasSolar, 20);
  const hasBattery = clean(data.hasBattery, 20);
  const prefRaw = clean(data.pref, 40);
  const pref = CONTACT_PREFS.includes(prefRaw) ? prefRaw : "";
  const days = Array.isArray(data.surveyDays) ? (data.surveyDays as unknown[]) : [];
  const surveyDays = SURVEY_DAYS.filter((d) => days.includes(d));

  if (!name) {
    return NextResponse.json({ error: "お名前をご記入ください。" }, { status: 400 });
  }
  if (!email && !tel) {
    return NextResponse.json({ error: "ご連絡先として、メールアドレスか電話番号のどちらかをご記入ください。" }, { status: 400 });
  }
  if (email && !validEmail(email)) {
    return NextResponse.json({ error: "メールアドレスの形式が正しくありません。" }, { status: 400 });
  }
  if (tel && !validTel(tel)) {
    return NextResponse.json({ error: "電話番号の形式が正しくありません。" }, { status: 400 });
  }
  const prefError = prefProblem(pref, email, tel);
  if (prefError) return NextResponse.json({ error: prefError }, { status: 400 });

  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_EMAIL_TO || contactEmail();
  const from = process.env.CONTACT_EMAIL_FROM || defaultFrom();
  if (!apiKey || !to) {
    return NextResponse.json({ error: "フォーム送信は準備中です。" }, { status: 503 });
  }

  const ip = clientIp(req);
  const slot = ip ? takeSlot(ip) : null;
  if (slot && !slot.ok) {
    return NextResponse.json(
      { error: "短い時間に続けて送信されました。お手数ですが、メールかお電話でご連絡ください。" },
      { status: 429, headers: { "Retry-After": String(slot.retryAfter) } },
    );
  }
  const releaseSlot = () => {
    if (slot?.ok) slot.release();
  };

  const text = [
    `${siteConfig.name} サイトからお問い合わせがありました。`,
    "",
    `お名前: ${name}`,
    `メール: ${email || "（未入力）"}`,
    `電話: ${tel || "（未入力）"}`,
    `ご連絡の方法: ${pref || "（選択なし）"}`,
    `エリア: ${area}${town ? `（${town}）` : ""}`,
    `種類: ${topic}`,
    ...(surveyDays.length ? [`現地調査の希望: ${surveyDays.join("、")}`] : []),
    `月の電気代: ${bill || "（未選択）"}`,
    `太陽光発電: ${hasSolar || "（未選択）"}`,
    `蓄電池: ${hasBattery || "（未選択）"}`,
    "",
    "ご相談内容:",
    message || "（記入なし）",
    "",
    ...askBlock("contact", topic, pref),
    "",
    "――",
    `入口のページ: ${entryLine(data.entryPage, data.entryLocation)}`,
    "（このサイトの中で、お問い合わせページへのリンクを押したページ。かっこの中は、そのページのどこで押したか）",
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
        subject: `【${siteConfig.name}】お問い合わせ：${oneLine(topic)}（${oneLine(name)} 様）`,
        text,
      }),
    });
  } catch (e) {
    // 通信そのものの失敗（Resend に届かない）。エラーの種類だけを残す
    releaseSlot();
    console.error("[contact] Resend に接続できない", e instanceof Error ? e.name : "unknown");
    return NextResponse.json({ error: "送信に失敗しました。時間をおいて再度お試しください。" }, { status: 502 });
  }

  if (!res.ok) {
    releaseSlot();
    // 原因を Vercel のログで追えるようにする。出すのは状態コードとエラーの種類だけ
    // （Resend のメッセージ本文には、入力したアドレスが入ることがあるので出さない。詳細は Resend の画面で見る）
    const detail = (await res.json().catch(() => null)) as { name?: string } | null;
    console.error("[contact] Resend での送信に失敗", res.status, detail?.name ?? "");
    return NextResponse.json({ error: "送信に失敗しました。時間をおいて再度お試しください。" }, { status: 502 });
  }
  // Resend が受け付けたメールの番号を残す。届かないときは、Resend の画面（Emails）でこの番号の配送状況を見る
  // （受け付けた＝届いた、ではない。送り先のサーバーが断ったり、迷惑メールに分けたりすることがある）
  const sent = (await res.json().catch(() => null)) as { id?: string } | null;
  console.info("[contact] Resend が受け付けた", sent?.id ?? "(番号なし)");

  // ここから先は、お問い合わせが担当者に届いたあと。確認のメールが送れなくても、成功として返す
  const receipt = takeReceiptSlot(email, ip);
  if (receipt) sendReceiptLater("contact", receiptMail({ kind: "contact", topic, pref, now: new Date() }), email, { apiKey, from });
  return NextResponse.json({ ok: true, receipt });
}
