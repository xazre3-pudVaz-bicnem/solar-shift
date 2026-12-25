/**
 * お問い合わせフォームの送信（app/api/contact/route.ts）の自己診断。メールは送らない（fetch を差し替える）。
 *   npx tsx scripts/contact-selftest.ts
 *
 * - キーが無い間は 503（送信したふりをしない）
 * - キーがあると、Resend に「送信元＝確認済みドメインのアドレス」「送信先＝連絡先メール」「返信先＝お客様のメール」で送る
 * - 入力の不備は 400、ハニーポットに値があれば送らない、Resend が失敗したら 502
 * - お客様への受付の確認：入力された文字を書かない・続けて何通も送らない・送れなくてもお問い合わせは成功のまま
 */
import { siteConfig, contactEmail } from "../lib/site";
import { CONTACT_PREFS, PREF_MAIL, QUOTE_REVIEW, SURVEY, SURVEY_DAYS, TOPICS, contactSteps, prepItems, quoteSteps } from "../lib/contact-options";
import { askList, receiptMail } from "../lib/contact-mail";

let failed = 0;
const ok = (cond: boolean, label: string, detail = "") => {
  console.log(`${cond ? "PASS" : "  NG"}  ${label}${!cond && detail ? `  →  ${detail}` : ""}`);
  if (!cond) failed += 1;
};

interface Sent {
  url: string;
  auth: string;
  body: { from: string; to: string[]; reply_to?: string; subject: string; text: string; headers?: Record<string, string> };
}
const sent: Sent[] = [];
/** 担当者へのお知らせだけ／お客様への確認だけ */
const staffMails = () => sent.filter((s) => s.body.to[0] === contactEmail());
const receipts = () => sent.filter((s) => s.body.to[0] !== contactEmail());
/** 確認のメールは、返事のあとに送られる。終わるまで少し待つ */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
let resendStatus = 200;
/** お客様への確認のメールだけを失敗させる */
let receiptStatus = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (!url.startsWith("https://api.resend.com/")) return realFetch(input, init);
  // resendStatus が -1 のときは、通信そのものの失敗（Resend に届かない）を真似る
  if (resendStatus === -1) throw new TypeError("fetch failed");
  const headers = new Headers(init?.headers);
  const body = JSON.parse(String(init?.body ?? "{}")) as Sent["body"];
  sent.push({ url, auth: headers.get("authorization") ?? "", body });
  if (receiptStatus !== 200 && body.to[0] !== contactEmail()) {
    if (receiptStatus === -1) throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ name: "validation_error", message: `Invalid ${body.to[0]}` }), { status: receiptStatus });
  }
  return resendStatus === 200
    ? new Response(JSON.stringify({ id: "test" }), { status: 200 })
    : new Response(JSON.stringify({ name: "validation_error", message: "The domain is not verified." }), { status: resendStatus });
}) as typeof fetch;

const valid = { name: "葛飾 太郎", email: "taro@example.com", tel: "", area: "葛飾区", town: "亀有", topic: "太陽光発電の相談", message: "見積もりをお願いします。" };
const post = async (payload: unknown, headers: Record<string, string> = {}) => {
  const { POST } = await import("../app/api/contact/route");
  const res = await POST(new Request("http://localhost/api/contact", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(payload) }));
  return { status: res.status, json: (await res.json()) as { ok?: boolean; error?: string; receipt?: boolean } };
};

(async () => {
  const savedLog = console.error;
  const savedInfo = console.info;
  const errors: string[] = [];
  const infos: string[] = [];
  console.error = (...a: unknown[]) => errors.push(a.map(String).join(" "));
  console.info = (...a: unknown[]) => infos.push(a.map(String).join(" "));

  // ── 1. キーが無い間
  delete process.env.RESEND_API_KEY;
  delete process.env.CONTACT_EMAIL_FROM;
  delete process.env.CONTACT_EMAIL_TO;
  let r = await post(valid);
  ok(r.status === 503 && sent.length === 0, "キーが無い間は 503 で、何も送らない", `status=${r.status} sent=${sent.length}`);

  // ── 2. キーがあるとき（送信元・送信先は既定値）
  process.env.RESEND_API_KEY = "re_selftest";
  r = await post(valid);
  const m = sent[0];
  ok(r.status === 200 && r.json.ok === true && sent.length === 1, "キーがあると送信して 200", `status=${r.status} sent=${sent.length}`);
  const domain = new URL(siteConfig.productionUrl).hostname.replace(/^www\./, "");
  ok(m?.body.from === `${siteConfig.name} <form@${domain}>`, "送信元は、確認済みドメインのアドレス", m?.body.from);
  ok(!/noreply|no-reply/i.test(m?.body.from ?? ""), "送信元に noreply を使わない（届きやすさの点検で指摘される）", m?.body.from);
  ok(domain === "solarshift.jp", "送信元のドメインは solarshift.jp（Resend で確認したドメイン）", domain);

  // ── 2b. ほかのサイトから送らせたもの（IP ごとの制限をすり抜けられるため、受け付けない）
  {
    const before = sent.length;
    let x = await post(valid, { "sec-fetch-site": "cross-site" });
    ok(x.status === 403 && sent.length === before, "Sec-Fetch-Site が cross-site なら 403 で送らない", `status=${x.status}`);
    x = await post(valid, { origin: "https://evil.example", "x-forwarded-host": "www.solarshift.jp" });
    ok(x.status === 403 && sent.length === before, "Origin がこのサイトと違えば 403", `status=${x.status}`);
    x = await post(valid, { origin: "https://www.solarshift.jp", "x-forwarded-host": "www.solarshift.jp", "sec-fetch-site": "same-origin" });
    ok(x.status === 200 && sent.length === before + 1, "同じサイトからの送信は受け付ける", `status=${x.status}`);
    sent.length = before;
  }
  ok(m?.body.to.length === 1 && m.body.to[0] === contactEmail(), "送信先は、連絡先メール", String(m?.body.to));
  ok(m?.body.reply_to === valid.email, "返信先は、お客様のメール", String(m?.body.reply_to));
  ok(m?.auth === "Bearer re_selftest", "キーは Authorization ヘッダーで渡す");
  ok(Boolean(m?.body.subject.includes(valid.topic) && m.body.subject.includes(valid.name)), "件名に、相談の種類とお名前", m?.body.subject);
  ok(Boolean(m?.body.text.includes(valid.message) && m.body.text.includes("亀有")), "本文に、相談内容と町名");
  ok(infos.some((l) => l.includes("[contact]") && l.includes("test")), "Resend が受け付けたメールの番号をログに出す", infos.join(" / "));
  ok(!infos.some((l) => l.includes(valid.name) || l.includes(valid.email) || l.includes("re_selftest")), "その記録に、お客様の入力やキーを出さない");

  // ── 3. 電話番号だけのとき（返信先は付けない）
  sent.length = 0;
  r = await post({ ...valid, email: "", tel: "090-0000-0000" });
  ok(r.status === 200 && sent.length === 1 && sent[0].body.reply_to === undefined, "電話番号だけのときは、返信先を付けない", JSON.stringify(sent[0]?.body.reply_to));

  // ── 3b. ご相談内容が空のとき（2026-12-14 から任意）。送って、本文に「（記入なし）」と相談の種類を入れる
  sent.length = 0;
  r = await post({ ...valid, message: "" });
  ok(r.status === 200 && sent.length === 1, "ご相談内容が空でも送れる（任意）", `status=${r.status} sent=${sent.length}`);
  ok(Boolean(sent[0]?.body.text.includes("（記入なし）") && sent[0].body.text.includes(valid.topic)), "そのときの本文に「（記入なし）」と相談の種類", sent[0]?.body.text);

  // ── 3c. 入口のページ（2026-12-15）。本文の最後に書く。形が合わなくても送信は止めない
  const entryOf = (text: string | undefined) => text?.match(/入口のページ: (.*)/)?.[1] ?? "(なし)";
  sent.length = 0;
  r = await post({ ...valid, entryPage: "/guide/solar-cost", entryLocation: "cost" });
  ok(r.status === 200 && entryOf(sent[0]?.body.text) === "/guide/solar-cost（cost）", "入口のページと場所を、本文に書く", entryOf(sent[0]?.body.text));
  ok(Boolean(sent[0]?.body.text.trimEnd().endsWith("そのページのどこで押したか）")), "入口は本文の最後（お客様の内容が先）");
  sent.length = 0;
  r = await post({ ...valid, entryPage: "/contact", entryLocation: "direct" });
  ok(r.status === 200 && entryOf(sent[0]?.body.text).startsWith("直接"), "直接来たときは「直接」", entryOf(sent[0]?.body.text));
  sent.length = 0;
  r = await post(valid);
  ok(r.status === 200 && entryOf(sent[0]?.body.text) === "不明", "入口が無いときは「不明」で、送信は止めない", `status=${r.status} ${entryOf(sent[0]?.body.text)}`);
  for (const [page, location] of [["javascript:alert(1)", "cta"], ["https://example.com/x", "cta"], ["//example.com", "cta"], ["/a/../b", "cta"], ["/blog/<script>", "cta"], [{ x: 1 }, "cta"], ["/ok", "BAD LOCATION\n"]] as const) {
    sent.length = 0;
    r = await post({ ...valid, entryPage: page, entryLocation: location });
    const got = entryOf(sent[0]?.body.text);
    const expected = page === "/ok" ? "/ok" : "不明";
    ok(r.status === 200 && sent.length === 1 && got === expected, `おかしな入口（${JSON.stringify(page)}・${JSON.stringify(location)}）は「${expected}」にして送る`, `status=${r.status} got=${got}`);
  }

  // ── 4. 環境変数で上書き
  sent.length = 0;
  process.env.CONTACT_EMAIL_FROM = "SOLAR SHIFT <form@solarshift.jp>";
  process.env.CONTACT_EMAIL_TO = "someone@example.com";
  r = await post(valid);
  ok(sent[0]?.body.from === "SOLAR SHIFT <form@solarshift.jp>" && sent[0]?.body.to[0] === "someone@example.com", "送信元と送信先は、環境変数で変えられる");
  delete process.env.CONTACT_EMAIL_FROM;
  delete process.env.CONTACT_EMAIL_TO;

  // ── 5. 入力の不備
  sent.length = 0;
  ok((await post({ ...valid, name: "" })).status === 400, "お名前が無ければ 400");
  ok((await post({ ...valid, name: "   ", message: "" })).status === 400, "お名前が空白だけなら 400");
  ok((await post({ ...valid, email: "", tel: "" })).status === 400, "連絡先が無ければ 400");
  ok((await post({ ...valid, email: "not-an-email" })).status === 400, "メールアドレスの形が違えば 400");
  ok((await post({ ...valid, email: "", tel: "abc" })).status === 400, "電話番号の形が違えば 400");
  ok((await post({ ...valid, email: "", tel: "---------" })).status === 400, "記号だけの電話番号は 400");
  ok((await post({ ...valid, email: "", tel: "090-123-456" })).status === 400, "数字が10桁に足りない電話番号は 400");
  ok((await post({ ...valid, email: "", tel: "090123456789" })).status === 400, "数字が12桁の電話番号は 400（国内は10〜11桁）");
  ok((await post({ ...valid, email: "", tel: "1234567890" })).status === 400, "0 で始まらない電話番号は 400");
  ok((await post(null)).status === 400, "本文が null なら 400（500 にしない）");
  ok((await post([valid])).status === 400, "本文が配列なら 400");
  ok((await post({ ...valid, name: { first: "葛飾" } })).status === 400, "お名前が文字列でなければ 400");
  ok(sent.length === 0, "不備のある入力では、何も送らない", `sent=${sent.length}`);

  // ── 5a. 正しい電話番号の書き方は通す
  for (const tel of ["090-1234-5678", "03-1234-5678", "0120-123-456", "+81 90-1234-5678", "+81 (0)3-1234-5678", "(03) 1234 5678"]) {
    r = await post({ ...valid, email: "", tel });
    ok(r.status === 200, `電話番号「${tel}」は送れる`, `status=${r.status}`);
  }
  sent.length = 0;

  // ── 5b. 件名に改行を入れさせない
  r = await post({ ...valid, name: "葛飾\n太郎", topic: "相談\r\nBcc: x@example.com" });
  ok(r.status === 200 && sent.length === 1 && !/[\r\n]/.test(sent[0].body.subject), "件名に、入力の改行が入らない", JSON.stringify(sent[0]?.body.subject));
  sent.length = 0;

  // ── 5c. 同じ IP から続けての送信（10分に5件まで）
  {
    const { POST } = await import("../app/api/contact/route");
    const fromIp = (ip: string) =>
      POST(new Request("http://localhost/api/contact", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` }, body: JSON.stringify(valid) }));
    const codes: number[] = [];
    let last: Response | null = null;
    for (let i = 0; i < 6; i++) {
      last = await fromIp("203.0.113.7");
      codes.push(last.status);
    }
    ok(codes.slice(0, 5).every((c) => c === 200) && codes[5] === 429, "同じ IP からの6件目は 429", codes.join(","));
    await settle();
    ok(staffMails().length === 5, "429 のときは送らない", `sent=${staffMails().length}`);
    const retryAfter = Number(last?.headers.get("retry-after"));
    ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 600, "429 には Retry-After（秒）を付ける", String(last?.headers.get("retry-after")));
    ok((await fromIp("203.0.113.8")).status === 200, "別の IP は送れる");
    sent.length = 0;

    // 送信に失敗した回は数えない（障害のあとに締め出さない）
    resendStatus = 500;
    const failedCodes: number[] = [];
    for (let i = 0; i < 6; i++) failedCodes.push((await fromIp("203.0.113.9")).status);
    resendStatus = -1;
    failedCodes.push((await fromIp("203.0.113.9")).status);
    resendStatus = 200;
    ok(failedCodes.every((c) => c === 502), "Resend の失敗・通信の失敗は 502", failedCodes.join(","));
    ok((await fromIp("203.0.113.9")).status === 200, "失敗した回は数えないので、直ったあとは送れる");
    sent.length = 0;

    // 覚えておく IP が上限（5000）を超えても、締め出したばかりの IP は締め出したまま
    // .10 も締め出しておく。いま覚えている IP は4つ（.7・.8・.9・.10）。4990 を足しても上限の内側
    for (let i = 0; i < 6; i++) await fromIp("203.0.113.10");
    ok((await fromIp("203.0.113.10")).status === 429, "（準備）.10 も締め出した");
    for (let i = 0; i < 4990; i++) await fromIp(`198.51.${Math.floor(i / 250)}.${i % 250}`);
    ok((await fromIp("203.0.113.7")).status === 429, "（準備）締め出した IP は 429 のまま");
    // さらに20を足すと上限（5000）を超え、長く使われていないもの（.8・.9・.10 と、最初に足した分）から消える
    for (let i = 0; i < 20; i++) await fromIp(`192.0.2.${i + 1}`);
    ok((await fromIp("203.0.113.7")).status === 429, "上限を超えて古いものを消しても、締め出したばかりの IP は 429 のまま（全部は消さない）");
    ok((await fromIp("203.0.113.10")).status === 200, "長く使われていない IP は、上限を超えたぶんだけ忘れる（覚える量に上限がある）");
    sent.length = 0;
  }

  // ── 5d. ご連絡の方法・現地調査の希望（2026-12-25 から。決まった選択肢だけ）
  {
    const text = async (extra: Record<string, unknown>) => {
      sent.length = 0;
      const x = await post({ ...valid, tel: "090-1234-5678", ...extra });
      return { status: x.status, text: sent[0]?.body.text ?? "" };
    };
    let x = await text({ pref: CONTACT_PREFS[1], topic: SURVEY, surveyDays: [SURVEY_DAYS[2], "でたらめ", SURVEY_DAYS[0]] });
    ok(x.text.includes(`ご連絡の方法: ${CONTACT_PREFS[1]}`), "選んだ連絡の方法を、本文に書く");
    ok(x.text.includes(`現地調査の希望: ${SURVEY_DAYS[0]}、${SURVEY_DAYS[2]}\n`), "現地調査の希望は、決まった選択肢だけを書く", x.text.match(/現地調査の希望.*/)?.[0]);
    x = await text({ pref: "<b>深夜</b>", surveyDays: "x" });
    ok(x.status === 200 && x.text.includes("ご連絡の方法: （選択なし）") && !x.text.includes("深夜") && !x.text.includes("現地調査の希望"), "選択肢に無い値は書かず、送信は止めない");
    ok((await post({ ...valid, email: "", tel: "090-1234-5678", pref: PREF_MAIL })).status === 400, "「メールでの返信を希望」なのに、メールアドレスが無ければ 400");
    ok((await post({ ...valid, tel: "", pref: CONTACT_PREFS[0] })).status === 400, "電話を希望しているのに、電話番号が無ければ 400");
    x = await text({ topic: TOPICS[2] });
    const lines = x.text.split("\n");
    ok(lines.some((l) => l.startsWith("お電話で伺うこと")) && lines.filter((l) => l.startsWith("□ ")).length >= 4 && x.text.indexOf("伺うこと") < x.text.indexOf("入口のページ"), "担当者へのお知らせに「お電話で伺うこと」の控えを付ける（入口は最後のまま）");
    x = await text({ pref: PREF_MAIL });
    ok(x.text.includes("メールで伺うこと"), "メールを希望した方には「メールで伺うこと」と書く");
    sent.length = 0;

    // 時間帯の選択肢が、営業時間からはみ出していないか（lib/site.ts の hours を変えたら、選択肢も直す）
    const [open, close] = (siteConfig.contact.hours.match(/\d+(?=:)/g) ?? []).map(Number);
    const ranges = CONTACT_PREFS.flatMap((p) => [...p.matchAll(/(\d+)時〜(\d+)時/g)].map((r) => [Number(r[1]), Number(r[2])]));
    ok(ranges.length > 0 && ranges.every(([a, b]) => a >= open && b <= close && a < b) && ranges[0][0] === open && ranges.at(-1)![1] === close, "電話の時間帯は、営業時間の中で、すき間なく選べる", JSON.stringify({ open, close, ranges }));
  }

  // ── 5e. お客様への受付の確認（2026-12-25 から）
  {
    const { POST } = await import("../app/api/contact/route");
    const send = async (ip: string, extra: Record<string, unknown> = {}) => {
      sent.length = 0;
      const res = await POST(new Request("http://localhost/api/contact", { method: "POST", headers: { "content-type": "application/json", ...(ip ? { "x-real-ip": ip } : {}) }, body: JSON.stringify({ ...valid, ...extra }) }));
      const json = (await res.json()) as { ok?: boolean; receipt?: boolean };
      await settle();
      return { status: res.status, json };
    };
    const SECRET = { name: "秘密 花子", message: "ここだけの相談です https://spam.example", town: "柴又", tel: "090-9999-8888", email: "hanako@example.com" };
    let x = await send("192.0.2.101", { ...SECRET, topic: TOPICS[2] });
    const mail = receipts()[0]?.body;
    ok(x.json.receipt === true && staffMails().length === 1 && receipts().length === 1 && mail?.to[0] === SECRET.email, "メールアドレスを書いたお客様に、受付の確認を1通送る", `staff=${staffMails().length} receipt=${receipts().length}`);
    ok(sent[0]?.body.to[0] === contactEmail(), "先に担当者へのお知らせ、そのあとに確認のメール");
    ok(mail?.reply_to === contactEmail(), "確認のメールへの返信は、サイトに載せている連絡先メールに届く", String(mail?.reply_to));
    ok(mail?.from === m?.body.from, "送信元は、確認済みドメインのアドレス", mail?.from);
    ok(Boolean(mail) && !Object.values(SECRET).some((v) => `${mail?.subject}\n${mail?.text}`.includes(v)) && !/spam|花子/.test(mail?.text ?? ""), "確認のメールに、お名前・文章・町名・電話番号・アドレスを書かない", mail?.text);
    ok(Boolean(mail?.text.includes(TOPICS[2]) && mail.text.includes(siteConfig.contact.telDisplay) && mail.text.includes(siteConfig.productionUrl) && mail.text.includes(siteConfig.company.name)), "相談の種類・電話番号・サイト・運営会社を書く");
    ok(mail?.headers?.["Auto-Submitted"] === "auto-replied", "自動のメールであることをヘッダーに書く（相手の自動応答と送り合わない）");
    x = await send("192.0.2.102", { email: "jiro@example.com", topic: "無料で儲かる https://spam.example" });
    ok(receipts().length === 1 && !receipts()[0].body.text.includes("spam") && receipts()[0].body.text.includes("その他"), "選択肢に無い「種類」は、確認のメールに書かない", receipts()[0]?.body.text);
    x = await send("192.0.2.103", { email: "", tel: "090-1234-5678" });
    ok(x.json.receipt === false && receipts().length === 0 && staffMails().length === 1, "電話番号だけのお客様には送らない");
    x = await send("", { email: "saburo@example.com" });
    ok(x.json.receipt === false && receipts().length === 0 && staffMails().length === 1, "送信元（IP）が分からないときは送らない（お知らせは届く）");

    // 続けての送信：同じアドレスには1時間に2通、同じ送信元からは1時間に5通
    const many = { email: "shiro@example.com" };
    const flags: boolean[] = [];
    for (let i = 0; i < 3; i++) flags.push((await send(`192.0.2.${110 + i}`, many)).json.receipt === true);
    ok(flags.join() === "true,true,false" && receipts().length === 0 && staffMails().length === 1, "同じアドレスへの3通目は送らない（お知らせは届く）", flags.join());
    ok((await send("192.0.2.113", { email: "SHIRO@example.com" })).json.receipt === false, "大文字にしても、同じアドレスとして数える");

    // 確認のメールだけが失敗しても、お問い合わせは成功のまま。ログにアドレスを出さない
    errors.length = 0;
    receiptStatus = 422;
    x = await send("192.0.2.120", { email: "goro@example.com" });
    ok(x.status === 200 && x.json.ok === true, "確認のメールを断られても、お問い合わせは成功（もう一度送らせない）");
    receiptStatus = -1;
    x = await send("192.0.2.121", { email: "rokuro@example.com" });
    ok(x.status === 200 && x.json.ok === true, "確認のメールで通信できなくても、お問い合わせは成功");
    receiptStatus = 200;
    ok(errors.length === 2 && errors.every((e) => e.includes("受付の確認を送れなかった") && !e.includes("example.com")), "失敗はログに残し、アドレスは出さない", errors.join(" / "));
    errors.length = 0;

    // 担当者へのお知らせが送れなかったときは、確認も送らない
    resendStatus = 500;
    x = await send("192.0.2.122", { email: "nanako@example.com" });
    resendStatus = 200;
    ok(x.status === 502 && receipts().length === 0, "担当者に届いていないのに「受け付けました」と送らない", `status=${x.status} receipt=${receipts().length}`);
    errors.length = 0;

    // 止めるスイッチ
    (siteConfig.contact as { autoReply: boolean }).autoReply = false;
    x = await send("192.0.2.123", { email: "hachiro@example.com" });
    (siteConfig.contact as { autoReply: boolean }).autoReply = true;
    ok(x.json.receipt === false && receipts().length === 0 && staffMails().length === 1, "lib/site.ts の autoReply を false にすると、確認のメールは止まる");
    sent.length = 0;

    // 文の点検：約束・断定をしない。どの種類でも空にならない
    const texts = [
      ...[...TOPICS, "でたらめ"].flatMap((t) => [CONTACT_PREFS[0], PREF_MAIL].map((pref) => receiptMail({ kind: "contact", topic: t, pref, now: new Date() }).text)),
      receiptMail({ kind: "quote_check", topic: "", pref: "", fileCount: 2, now: new Date() }).text,
      ...[...contactSteps(), ...quoteSteps()].map((s) => s.title + s.body),
      ...TOPICS.flatMap((t) => [...prepItems("contact", t), ...askList("contact", t)]),
    ];
    const NG = /必ず|絶対|確実|保証します|即日|翌日|営業日以内|時間以内に(?:ご)?連絡|最安|No\.?1|資格者|認定/;
    ok(texts.every((t) => t.trim() !== "" && !NG.test(t)), "確認のメール・送信のあとの画面の文に、約束や断定が無い", texts.find((t) => NG.test(t))?.match(NG)?.[0]);
    ok(TOPICS.includes(SURVEY) && TOPICS.includes(QUOTE_REVIEW), "相談の種類に、見積もりと、他社の見積もりの相談がある");
    ok(receiptMail({ kind: "contact", topic: TOPICS[0], pref: PREF_MAIL, now: new Date() }).text.includes("担当者よりメールでご連絡します"), "メールを希望した方には、メールで連絡すると書く");
  }

  // ── 6. ハニーポット
  r = await post({ ...valid, website: "http://spam.example" });
  ok(r.status === 200 && sent.length === 0, "ハニーポットに値があれば、成功を装って送らない", `status=${r.status} sent=${sent.length}`);

  // ── 7. Resend が失敗したとき
  resendStatus = 403;
  r = await post(valid);
  ok(r.status === 502, "Resend が失敗したら 502", `status=${r.status}`);
  ok(
    errors.some((e) => e.includes("[contact]") && e.includes("403") && e.includes("validation_error")),
    "失敗の理由をログに出す",
    errors.join(" / "),
  );
  ok(!errors.some((e) => e.includes(valid.name) || e.includes(valid.email) || e.includes("re_selftest")), "ログに、お客様の入力やキーを出さない");
  ok(!errors.some((e) => e.includes("The domain is not verified.")), "ログに、Resend のメッセージ本文を出さない（アドレスが入ることがある）");

  console.error = savedLog;
  console.info = savedInfo;
  console.log(failed === 0 ? "\nALL PASSED" : `\nFAILED: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
})();
