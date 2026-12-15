import { NextResponse } from "next/server";
import { siteConfig, contactEmail } from "@/lib/site";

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
 * 自動：入口のページ（entryPage・entryLocation。フォームが付ける。2026-12-15 から、本文の最後に書くだけ）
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
  website?: string; // ハニーポット
  entryPage?: string; // 入口：お問い合わせページへのリンクを押したページのパス（GA4 の link_page と同じ値）
  entryLocation?: string; // 入口：そのページのどこで押したか（GA4 の link_location と同じ値）
}

/** 送信元の既定値。本番ドメインから www. を除いたもの（Resend で確認済みのドメイン）のアドレスにする */
function defaultFrom(): string {
  const domain = new URL(siteConfig.productionUrl).hostname.replace(/^www\./, "");
  return `${siteConfig.name} <form@${domain}>`;
}

/** 文字列だけを受け取る（オブジェクトや数値は空として扱う） */
function clean(v: unknown, max = 2000): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** 件名に入れる値：改行・制御文字を空白にする */
function oneLine(v: string): string {
  return v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

/**
 * 入口（お問い合わせページへのリンクを押したページと、そのページのどこで押したか）。メールの本文の最後に書く。
 * 問い合わせのあと（有効だったか・現地調査・成約）を、入口のページごとに数えるため（docs/seo-growth/13-tracking.md）。
 * サイトの中のパスと場所の名前だけを受け取る。形が合わないときは「不明」にする（これを理由に送信を止めない）。
 */
function entryLine(page: unknown, location: unknown): string {
  const p = clean(page, 200);
  const l = clean(location, 30);
  if (l === "direct") return "直接（お問い合わせページを直接開いた、またはリンクを押してから30分より後）";
  if (!/^\/[A-Za-z0-9\-_/.]*$/.test(p) || p.includes("..") || p.startsWith("//")) return "不明";
  return /^[a-z_]{1,30}$/.test(l) ? `${p}（${l}）` : p;
}

/**
 * 電話番号の点検：使える文字だけで、国内の番号として10〜11桁（0 から始まる）。
 * 「+81」で始まるときは、0 に置き換えて数える（+81 90-…、+81 (0)90-… のどちらも通す）。
 */
function validTel(tel: string): boolean {
  if (!/^[0-9+\-()\s]{9,20}$/.test(tel)) return false;
  const digits = tel.replace(/\D/g, "");
  const domestic = /^\s*\+81/.test(tel) ? `0${digits.slice(2).replace(/^0/, "")}` : digits;
  return /^0\d{9,10}$/.test(domestic);
}

/**
 * 同じ IP からの続けての送信を止める（10分に5件まで）。サーバーのインスタンスごとの記憶なので、
 * 完全な対策ではない（強い対策は Vercel の Firewall のレート制限。docs/seo-growth/16-open-issues.md）。
 * - 数えるのは、入力の点検を通って送ろうとした回だけ（打ち間違いで締め出さない）
 * - 送る前に枠を取り（同時に何件来ても数えられる）、送信に失敗したら枠を返す（障害のあとに締め出さない）
 * - 覚えておく IP の数には上限がある。超えたら、期限の切れたものと、いちばん前に使われたものから消す
 *   （全部を消すと、締め出したばかりの IP まで送れるようになるため）
 */
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const RATE_KEYS_MAX = 5000;
const recent = new Map<string, number[]>();

function prune(now: number): void {
  if (recent.size <= RATE_KEYS_MAX) return;
  for (const [key, list] of recent) if (list.length === 0 || now - list[list.length - 1] >= RATE_WINDOW_MS) recent.delete(key);
  // Map は入れた順に並ぶ。使うたびに入れ直しているので、前にあるものほど長く使われていない
  for (const key of recent.keys()) {
    if (recent.size <= RATE_KEYS_MAX) break;
    recent.delete(key);
  }
}

/** 枠を1つ取る。取れないときは、あと何秒で送れるか（Retry-After）を返す */
function takeSlot(ip: string, now = Date.now()): { ok: true; release: () => void } | { ok: false; retryAfter: number } {
  const list = (recent.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.delete(ip);
  recent.set(ip, list);
  if (list.length >= RATE_MAX) return { ok: false, retryAfter: Math.max(1, Math.ceil((list[0] + RATE_WINDOW_MS - now) / 1000)) };
  list.push(now);
  prune(now);
  return {
    ok: true,
    release: () => {
      const current = recent.get(ip);
      const i = current?.indexOf(now) ?? -1;
      if (current && i >= 0) current.splice(i, 1);
    },
  };
}

export async function POST(req: Request) {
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

  if (!name) {
    return NextResponse.json({ error: "お名前をご記入ください。" }, { status: 400 });
  }
  if (!email && !tel) {
    return NextResponse.json({ error: "ご連絡先として、メールアドレスか電話番号のどちらかをご記入ください。" }, { status: 400 });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "メールアドレスの形式が正しくありません。" }, { status: 400 });
  }
  if (tel && !validTel(tel)) {
    return NextResponse.json({ error: "電話番号の形式が正しくありません。" }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_EMAIL_TO || contactEmail();
  const from = process.env.CONTACT_EMAIL_FROM || defaultFrom();
  if (!apiKey || !to) {
    return NextResponse.json({ error: "フォーム送信は準備中です。" }, { status: 503 });
  }

  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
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
    `エリア: ${area}${town ? `（${town}）` : ""}`,
    `種類: ${topic}`,
    `月の電気代: ${bill || "（未選択）"}`,
    `太陽光発電: ${hasSolar || "（未選択）"}`,
    `蓄電池: ${hasBattery || "（未選択）"}`,
    "",
    "ご相談内容:",
    message || "（記入なし）",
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
  return NextResponse.json({ ok: true });
}
