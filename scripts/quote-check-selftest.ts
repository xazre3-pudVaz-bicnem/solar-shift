/**
 * 他社見積もりの無料診断の受け付け（app/api/quote-check/route.ts）の自己診断。メールは送らない（fetch を差し替える）。
 *   npx tsx scripts/quote-check-selftest.ts
 *
 * - キーが無い間は 503（送信したふりをしない）
 * - ファイルは先頭のバイトで種類を決め、名前を付け直して添付する。保存はしない
 * - 種類の違うファイル・動く仕掛けのある PDF・件数や大きさの超過は受け付けない
 * - ハニーポット・続けての送信（10分に3件）・Resend の失敗
 * - お客様への受付の確認（くわしい点検は contact-selftest.ts）
 */
import { contactEmail } from "../lib/site";
import { QUOTE_MAX_TOTAL_BYTES } from "../lib/quote-check";

let failed = 0;
const ok = (cond: boolean, label: string, detail = "") => {
  console.log(`${cond ? "PASS" : "  NG"}  ${label}${!cond && detail ? `  →  ${detail}` : ""}`);
  if (!cond) failed += 1;
};

interface Sent {
  body: { from: string; to: string[]; reply_to?: string; subject: string; text: string; attachments?: { filename: string; content: string }[] };
}
/** 担当者へのお知らせ（点検のほとんどは、こちらだけを見る） */
const sent: Sent[] = [];
/** お客様への受付の確認 */
const receipts: Sent[] = [];
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
let resendStatus = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith("https://api.resend.com/")) return realFetch(input, init);
  if (resendStatus === -1) throw new TypeError("fetch failed");
  const mail: Sent = { body: JSON.parse(String(init?.body ?? "{}")) };
  (mail.body.to[0] === contactEmail() ? sent : receipts).push(mail);
  return resendStatus === 200
    ? new Response(JSON.stringify({ id: "test-id" }), { status: 200 })
    : new Response(JSON.stringify({ name: "validation_error", message: "taro@example.com is invalid" }), { status: resendStatus });
}) as typeof fetch;

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const pdf = (body: string) => new TextEncoder().encode(`%PDF-1.4\n${body}\n%%EOF`);
const TEXT = new TextEncoder().encode("<html><script>alert(1)</script></html>");

const valid = { name: "葛飾 太郎", email: "taro@example.com", tel: "", area: "葛飾区", contract: "まだ契約していない", message: "" };

function formOf(fields: Record<string, string | string[]>, files: { bytes: Uint8Array; name: string; type?: string }[] = []): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const one of Array.isArray(v) ? v : [v]) f.append(k, one);
  for (const file of files) f.append("files", new File([file.bytes as Uint8Array<ArrayBuffer>], file.name, { type: file.type ?? "application/octet-stream" }));
  return f;
}

let ipCounter = 0;
const post = async (form: FormData | string, opts: { ip?: string; headers?: Record<string, string> } = {}) => {
  const { POST } = await import("../app/api/quote-check/route");
  const ip = opts.ip ?? `198.51.100.${(ipCounter++ % 250) + 1}`;
  const init: RequestInit = typeof form === "string" ? { method: "POST", body: form, headers: { "content-type": "application/json", "x-real-ip": ip } } : { method: "POST", body: form, headers: { "x-real-ip": ip } };
  // FormData を本文にすると、Request が multipart の content-type（境界つき）を付ける
  const req = new Request("http://localhost/api/quote-check", init);
  const withHeaders = opts.headers ? new Request(req, { headers: { ...Object.fromEntries(req.headers), ...opts.headers } }) : req;
  const res = await POST(withHeaders);
  return { status: res.status, json: (await res.json()) as { ok?: boolean; error?: string; receipt?: boolean }, headers: res.headers };
};

(async () => {
  const errors: string[] = [];
  const infos: string[] = [];
  console.error = (...a: unknown[]) => errors.push(a.map(String).join(" "));
  console.info = (...a: unknown[]) => infos.push(a.map(String).join(" "));

  // ── 1. キーが無い間
  delete process.env.RESEND_API_KEY;
  delete process.env.CONTACT_EMAIL_FROM;
  delete process.env.CONTACT_EMAIL_TO;
  let r = await post(formOf(valid, [{ bytes: JPEG, name: "見積書.jpg" }]));
  ok(r.status === 503 && sent.length === 0, "キーが無い間は 503 で、何も送らない", `status=${r.status}`);

  process.env.RESEND_API_KEY = "re_selftest";

  // ── 2. 写真1枚
  r = await post(formOf({ ...valid, concerns: ["価格・内訳", "補助金の条件", "でたらめ"] }, [{ bytes: JPEG, name: "山田様_見積書.jpg", type: "image/jpeg" }]));
  const m = sent[0]?.body;
  ok(r.status === 200 && r.json.ok === true && sent.length === 1, "写真1枚で送信して 200", `status=${r.status} ${r.json.error ?? ""}`);
  ok(m?.to.length === 1 && m.to[0] === contactEmail(), "送信先は、連絡先メール", String(m?.to));
  ok(m?.reply_to === valid.email, "返信先は、お客様のメール", String(m?.reply_to));
  ok(m?.attachments?.length === 1 && m.attachments[0].filename === "quote-1.jpg", "ファイル名は付け直す（お客様のファイル名を使わない）", JSON.stringify(m?.attachments?.map((a) => a.filename)));
  ok(m?.attachments?.[0].content === Buffer.from(JPEG).toString("base64"), "中身はそのまま base64 で添付する");
  ok(Boolean(m?.text.includes("価格・内訳、補助金の条件") && !m.text.includes("でたらめ")), "見てほしい点は、決まった選択肢だけを書く", m?.text);
  ok(Boolean(m?.text.includes("保存していません")), "本文に、ファイルを保存していないことを書く");
  ok(Boolean(m?.subject.includes("他社見積もりの無料診断") && m.subject.includes("ファイル1件")), "件名に、診断の依頼であることと件数", m?.subject);
  ok(infos.some((l) => l.includes("[quote-check]") && l.includes("test-id")), "Resend の受付番号をログに出す", infos.join(" / "));
  ok(!infos.some((l) => l.includes(valid.name) || l.includes(valid.email) || l.includes("山田")), "ログに、お客様の入力やファイル名を出さない");

  // ── 2b. ほかのサイトから送らせたもの（IP ごとの制限をすり抜けられるため、受け付けない）
  sent.length = 0;
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.80", headers: { "sec-fetch-site": "cross-site" } });
  ok(r.status === 403 && sent.length === 0, "Sec-Fetch-Site が cross-site なら 403 で送らない", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.80", headers: { origin: "https://evil.example", "x-forwarded-host": "www.solarshift.jp" } });
  ok(r.status === 403 && sent.length === 0, "Origin がこのサイトと違えば 403", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.80", headers: { origin: "null", "x-forwarded-host": "www.solarshift.jp" } });
  ok(r.status === 403 && sent.length === 0, "Origin が null（埋め込みなど）でも 403", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.81", headers: { origin: "https://www.solarshift.jp", "x-forwarded-host": "www.solarshift.jp", "sec-fetch-site": "same-origin" } });
  ok(r.status === 200 && sent.length === 1, "同じサイトからの送信は受け付ける", `status=${r.status} ${r.json.error ?? ""}`);

  // ── 3. 種類と件数
  sent.length = 0;
  r = await post(formOf(valid, [{ bytes: TEXT, name: "quote.jpg", type: "image/jpeg" }]));
  ok(r.status === 415 && sent.length === 0, "名前が .jpg でも、中身が写真でなければ受け付けない", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: pdf("1 0 obj << /Type /Catalog /OpenAction 2 0 R >> endobj 2 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj"), name: "a.pdf" }]));
  ok(r.status === 415 && sent.length === 0, "動く仕掛け（JavaScript）のある PDF は受け付けない", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: pdf("1 0 obj << /Type /EmbeddedFile >> endobj"), name: "b.pdf" }]));
  ok(r.status === 415, "埋め込みファイルのある PDF は受け付けない", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: pdf("1 0 obj << /Type /Catalog /Pages 2 0 R /JSONData 1 >> endobj"), name: "c.pdf" }]));
  ok(r.status === 200 && sent.at(-1)?.body.attachments?.[0].filename === "quote-1.pdf", "ふつうの PDF は受け付ける（/JS で始まる別の名前は仕掛けと見なさない）", `status=${r.status} ${r.json.error ?? ""}`);
  r = await post(formOf(valid, [{ bytes: pdf("1 0 obj << /Type /XObject /Subtype /Image /Length 12 >>\nstream\nxx/JS /Launch\nendstream\nendobj"), name: "d.pdf" }]));
  ok(r.status === 200, "画像などの中身（stream）に偶然「/JS」の並びがあっても受け付ける（スキャンした PDF）", `status=${r.status} ${r.json.error ?? ""}`);
  r = await post(formOf(valid, [{ bytes: pdf("1 0 obj << /Length 3 >>\nstream\nabc\nendstream\nendobj 2 0 obj << /Type /Action /J#53 (app.alert(1)) >> endobj"), name: "e.pdf" }]));
  ok(r.status === 415, "stream のあとの辞書の仕掛けは見つける。名前の #xx の書き方（/J#53）も見抜く", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: pdf("1 0 obj << /OpenAction << /S /J#61vaScript >> >> endobj"), name: "f.pdf" }]));
  ok(r.status === 415, "#xx で書いた /JavaScript も見抜く", `status=${r.status}`);
  r = await post(formOf(valid, [JPEG, PNG, JPEG, PNG, JPEG].map((bytes, i) => ({ bytes, name: `${i}.img` }))));
  const five = sent.at(-1)?.body.attachments?.map((a) => a.filename).join(",");
  ok(r.status === 200 && five === "quote-1.jpg,quote-2.png,quote-3.jpg,quote-4.png,quote-5.jpg", "5件までは受け付け、種類に合った拡張子を付ける", `status=${r.status} ${five}`);
  sent.length = 0;
  r = await post(formOf(valid, Array.from({ length: 6 }, (_, i) => ({ bytes: JPEG, name: `${i}.jpg` }))));
  ok(r.status === 400 && sent.length === 0, "6件は受け付けない", `status=${r.status}`);
  const big = new Uint8Array(QUOTE_MAX_TOTAL_BYTES / 2 + 10);
  big.set(JPEG);
  r = await post(formOf(valid, [{ bytes: big, name: "a.jpg" }, { bytes: big, name: "b.jpg" }]));
  ok(r.status === 413 && sent.length === 0, "合計 4MB を超えたら 413", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: new Uint8Array(0), name: "empty.jpg" }]));
  ok(r.status === 400, "空のファイルは受け付けない", `status=${r.status}`);
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { headers: { "content-length": String(QUOTE_MAX_TOTAL_BYTES * 2) } });
  ok(r.status === 413 && sent.length === 0, "申告された大きさが上限を超えていたら、読む前に 413", `status=${r.status}`);

  // ── 4. 入力
  r = await post(formOf(valid));
  ok(r.status === 400 && sent.length === 0, "ファイルも記入も無ければ 400", `status=${r.status}`);
  r = await post(formOf({ ...valid, message: "総額250万円、5kW、蓄電池7kWhの見積もりです。" }));
  ok(r.status === 200 && sent.length === 1 && sent[0].body.attachments === undefined, "記入だけでも送れる（添付なし）", `status=${r.status} ${r.json.error ?? ""}`);
  sent.length = 0;
  r = await post(formOf({ ...valid, name: "" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 400, "お名前が無ければ 400", `status=${r.status}`);
  r = await post(formOf({ ...valid, email: "", tel: "" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 400, "連絡先が無ければ 400", `status=${r.status}`);
  r = await post(formOf({ ...valid, email: "", tel: "12345" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 400, "電話番号の形が違えば 400", `status=${r.status}`);
  r = await post(formOf({ ...valid, email: "", tel: "03-0000-0000" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 200 && sent[0]?.body.reply_to === undefined, "電話番号だけのときは、返信先を付けない", `status=${r.status}`);
  sent.length = 0;
  r = await post(formOf({ ...valid, area: "<script>", contract: "でたらめ" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 200 && Boolean(sent[0]?.body.text.includes("エリア: （未選択）") && sent[0].body.text.includes("契約の状況: （未選択）")), "選択肢に無い値は書かない", sent[0]?.body.text.split("\n").slice(4, 7).join(" / "));
  sent.length = 0;
  r = await post(JSON.stringify(valid));
  ok(r.status === 400 && sent.length === 0, "multipart 以外は 400", `status=${r.status}`);
  r = await post(formOf({ ...valid, website: "http://spam.example" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 200 && sent.length === 0, "ハニーポットに値があれば、成功を装って送らない", `status=${r.status}`);
  r = await post(formOf({ ...valid, entryPage: "/blog/x", entryLocation: "article_cta" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(Boolean(sent[0]?.body.text.includes("入口のページ: /blog/x（article_cta）")), "入口のページを本文の最後に書く", sent[0]?.body.text.split("\n").at(-2));
  sent.length = 0;

  // ── 4b. ご連絡の方法と、お客様への受付の確認（2026-12-25 から）
  receipts.length = 0;
  r = await post(formOf({ ...valid, email: "hanako@example.com", pref: "メールでの返信を希望", message: "秘密の相談" }, [{ bytes: JPEG, name: "a.jpg" }, { bytes: PNG, name: "b.png" }]));
  await settle();
  ok(Boolean(sent[0]?.body.text.includes("ご連絡の方法: メールでの返信を希望") && sent[0].body.text.includes("メールで伺うこと")), "選んだ連絡の方法と、伺うことの控えを書く");
  const receipt = receipts[0]?.body;
  ok(r.json.receipt === true && receipts.length === 1 && receipt?.to[0] === "hanako@example.com", "お客様に、受付の確認を1通送る", `receipt=${receipts.length}`);
  ok(receipt?.attachments === undefined, "確認のメールに、見積書を添付しない");
  ok(Boolean(receipt && !receipt.text.includes(valid.name) && !receipt.text.includes("秘密") && receipt.text.includes("ファイル 2件")), "確認のメールに書くのは、件数と決まった案内だけ", receipt?.text);
  r = await post(formOf({ ...valid, email: "", tel: "03-0000-0000", pref: "メールでの返信を希望" }, [{ bytes: JPEG, name: "a.jpg" }]));
  ok(r.status === 400, "「メールでの返信を希望」なのに、メールアドレスが無ければ 400", `status=${r.status}`);
  sent.length = 0;

  // ── 5. 続けての送信（10分に3件）
  const codes: number[] = [];
  for (let i = 0; i < 4; i++) codes.push((await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.50" })).status);
  ok(codes.slice(0, 3).every((c) => c === 200) && codes[3] === 429, "同じ IP からの4件目は 429", codes.join(","));
  ok(sent.length === 3, "429 のときは送らない", `sent=${sent.length}`);
  sent.length = 0;

  // ── 6. Resend が失敗したとき
  resendStatus = 403;
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.60" });
  ok(r.status === 502, "Resend が失敗したら 502", `status=${r.status}`);
  ok(errors.some((e) => e.includes("[quote-check]") && e.includes("403") && e.includes("validation_error")), "失敗の理由（状態コードと種類）をログに出す", errors.join(" / "));
  ok(!errors.some((e) => e.includes("taro@example.com") || e.includes("re_selftest")), "ログに、Resend のメッセージ本文やキーを出さない");
  resendStatus = -1;
  r = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.60" });
  ok(r.status === 502, "通信の失敗も 502", `status=${r.status}`);
  resendStatus = 200;
  const after = await post(formOf(valid, [{ bytes: JPEG, name: "a.jpg" }]), { ip: "203.0.113.60" });
  ok(after.status === 200, "失敗した回は数えない（直ったあとは送れる）", `status=${after.status}`);

  console.log(failed ? `\n${failed} FAILED` : "\nALL PASSED");
  process.exit(failed ? 1 : 0);
})();
