import { after } from "next/server";
import { siteConfig, contactEmail } from "./site";
import { createRateLimiter } from "./form-server";
import type { ReceiptMail } from "./contact-mail";

/**
 * お客様への受付の確認のメールを送る（2026-12-25 から。文は lib/contact-mail.ts）。
 *
 * 入力されたアドレスに当サイトからメールが飛ぶ仕組みは、他人のアドレスを入れたいたずらに使われるおそれがある（README の「お問い合わせフォーム」）。
 * そこで、次の歯止めを付けている。
 * - 入力された文章・お名前は、メールに書かない（決まった案内だけ）
 * - 担当者へのお知らせが送れたあとにだけ送る（ほかのサイトからの送信・ハニーポット・10分に5件の制限で止まったものには送らない）
 * - 同じアドレスには1時間に2通まで、同じ送信元（IP）からは1時間に5通まで。送信元が分からないときは送らない
 * - 送れなくても、お問い合わせは届いている。失敗はログに残すだけで、画面には出さない・送り直さない
 * 止めるときは lib/site.ts の contact.autoReply を false にする（画面の「確認のメールをお送りします」も消える）。
 */
const HOUR_MS = 60 * 60 * 1000;
const byAddress = createRateLimiter({ windowMs: HOUR_MS, max: 2 });
const byIp = createRateLimiter({ windowMs: HOUR_MS, max: 5 });

/** 送ってよいか（よければ、その分の枠を取る） */
export function takeReceiptSlot(email: string, ip: string): boolean {
  if (!siteConfig.contact.autoReply || !email || !ip) return false;
  // 片方で止まっても、もう片方の数は進める
  const address = byAddress(email.toLowerCase());
  const from = byIp(ip);
  return address.ok && from.ok;
}

/** 画面に返事をしてから送る（お客様を待たせない） */
export function sendReceiptLater(tag: string, mail: ReceiptMail, to: string, { apiKey, from }: { apiKey: string; from: string }): void {
  const task = async () => {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [to],
          // 返信（写真や書類の添付）は、サイトに載せている連絡先メールに届く。CONTACT_EMAIL_TO（担当者の宛先）は書かない
          reply_to: contactEmail(),
          subject: mail.subject,
          text: mail.text,
          // 相手の自動応答と、メールを送り合わないようにする
          headers: { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return;
      // 出すのは状態コードとエラーの種類だけ（Resend のメッセージ本文には、入力したアドレスが入ることがあるので出さない）
      const detail = (await res.json().catch(() => null)) as { name?: string } | null;
      console.error(`[${tag}] 受付の確認を送れなかった（お問い合わせは届いている）`, res.status, detail?.name ?? "");
    } catch (e) {
      console.error(`[${tag}] 受付の確認を送れなかった（お問い合わせは届いている）`, e instanceof Error ? e.name : "unknown");
    }
  };
  try {
    after(task);
  } catch {
    // Next.js の外（scripts の自己診断）では after が使えないので、その場で動かす
    void task();
  }
}
