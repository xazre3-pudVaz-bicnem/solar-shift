"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { track, contactEntry } from "@/lib/analytics";
import { parseSimulationHandoff, handoffAreaLabel, handoffMessage, parseModelHandoff, modelHandoffMessage } from "@/lib/simulation-handoff";
import { CONTACT_PREFS, PREF_MAIL, QUOTE_REVIEW, SURVEY, SURVEY_DAYS, TOPICS, prefProblem } from "@/lib/contact-options";
import { FormDone } from "@/components/sections/FormDone";

/**
 * お問い合わせフォーム。
 * 基本項目：お名前・電話番号・メールアドレス・ご住所のエリア・ご相談の種類・ご相談内容
 * 任意項目：ご連絡の方法・時間帯、現地調査の希望（「現地調査・見積もり」を選んだときだけ）、
 *           月の電気代・太陽光の有無・蓄電池の有無（折りたたみの中。書かなくても送れる）
 * 必須は「お名前」と「電話番号かメールアドレスのどちらか」の2か所だけ（2026-12-14 から。ご相談内容は書かなくても送れる。
 * 相談の種類は選択肢で届くので、文章を考える手間で送るのをやめないようにする）。
 * どのページから来たかで「ご相談の種類」を先に選んでおく（TOPIC_BY_SERVICE。お客様が選び直せる）。
 *
 * 送信先は /api/contact（Resend 設定時のみメール送信。未設定なら案内メッセージを返す）。
 * 未設定のときと、サーバー側で送れなかったとき・通信できなかったときは、
 * 入力済みの内容を本文に入れたメール（mailto）と電話番号を案内する（入力し直させない。問い合わせを取りこぼさない）。
 * バリデーションエラー時も入力値は state に残す。
 * 送り終わったら FormDone（これからの流れ・あると早いもの・電話）を出す。
 * 入力欄の文字は 16px（iOS で入力時に画面が拡大されない大きさ）。
 * 入力欄の maxLength は、サーバー（app/api/contact/route.ts）が受け取る長さと同じにする（黙って切り詰めないように、入力の時点で止める）。
 */

type Status = "idle" | "sending" | "done" | "error" | "unconfigured" | "failed";

const AREAS = ["葛飾区", "足立区", "江戸川区", "墨田区", "その他の東京都内", "千葉県", "埼玉県", "その他"];
/** 任意項目の選択肢。「選択しない」は空文字 */
const BILLS = ["1万円未満", "1万円〜1万5千円", "1万5千円〜2万円", "2万円以上", "わからない"];
const HAS = ["あり", "なし", "わからない"];

const initial = { name: "", email: "", tel: "", area: AREAS[0], town: "", topic: TOPICS[0], message: "", pref: "", bill: "", hasSolar: "", hasBattery: "", website: "" };

/**
 * お問い合わせページへのリンクを押したページ（lib/analytics.ts の contactEntry。service はパスから決まる）から、
 * 「ご相談の種類」を先に選んでおく。費用の節の「無料で見積もりを依頼する」（link_location が cost）から来たときは見積もり。
 * 当てはまらないとき（直接来た・ブログなど）は、最初の選択肢のまま。
 */
const TOPIC_BY_SERVICE: Record<string, string> = {
  solar: "太陽光発電について",
  battery: "蓄電池について",
  "solar-battery": "太陽光＋蓄電池について",
  v2h: "V2H・HEMSについて",
  hems: "V2H・HEMSについて",
  subsidy: "補助金について",
  simulation: "補助金について",
};

/**
 * リンクの側で、相談の種類を決めておけるようにする（/contact?topic=estimate など）。
 * 値は下の3つだけ。それ以外の値は無視する（URL の文字をそのまま画面に出さない）。
 * /contact の canonical は /contact のまま（app/contact/page.tsx）。
 */
const TOPIC_BY_PARAM = new Map<string, string>([
  ["estimate", SURVEY],
  ["subsidy", "補助金について"],
  ["quote-review", QUOTE_REVIEW],
]);

function topicFromEntry(search: string): string | null {
  const byParam = TOPIC_BY_PARAM.get(new URLSearchParams(search).get("topic") ?? "");
  if (byParam) return byParam;
  const entry = contactEntry();
  if (entry.link_location === "cost") return SURVEY;
  return TOPIC_BY_SERVICE[entry.service] ?? null;
}

export function ContactForm({ fallbackEmail, tel = "", telDisplay = "", hours = "" }: { fallbackEmail: string; tel?: string; telDisplay?: string; hours?: string }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>("");
  const [values, setValues] = useState(initial);
  const [surveyDays, setSurveyDays] = useState<string[]>([]);
  const [fromSimulation, setFromSimulation] = useState(false);
  /** 受付の確認のメールを送るか（送信したあとの、サーバーの返事） */
  const [receipt, setReceipt] = useState(false);

  // 補助金シミュレーターの「この金額で見積もりを依頼する」から来たときは、選んだ条件を書き込んで開く（lib/simulation-handoff.ts）。
  // 表示のあとで URL を読む（サーバーで描いた HTML と食い違わないように）。お客様が入力を始めていたら上書きしない
  // シミュレーターから来たのでなければ、押したページに合わせて「ご相談の種類」だけを先に選んでおく（お客様が選び直していたら変えない）
  useEffect(() => {
    const h = parseSimulationHandoff(window.location.search);
    if (!h) {
      // TOP の導入モデルの「このモデルで無料見積もり」から来たときは、モデルの名前と例の容量を相談内容に書き込む（/contact?from=model&model=…）
      const model = parseModelHandoff(window.location.search);
      if (model) {
        const frame = requestAnimationFrame(() => setValues((v) => (v.message ? v : { ...v, topic: SURVEY, message: modelHandoffMessage(model) })));
        return () => cancelAnimationFrame(frame);
      }
      const topic = topicFromEntry(window.location.search);
      if (!topic) return;
      const frame = requestAnimationFrame(() => setValues((v) => (v.topic === initial.topic ? { ...v, topic } : v)));
      return () => cancelAnimationFrame(frame);
    }
    const frame = requestAnimationFrame(() => {
      setValues((v) => (v.message ? v : { ...v, area: handoffAreaLabel(h), topic: SURVEY, message: handoffMessage(h) }));
      setFromSimulation(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // GA4：フォームに初めて触れたときに1回だけ form_start を送る（入力された内容は送らない）
  const started = useRef(false);
  const onFormFocus = () => {
    if (started.current) return;
    started.current = true;
    track("form_start", { form_type: "contact", ...contactEntry() });
  };

  const onChange = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  const toggleDay = (d: string) => setSurveyDays((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d]));
  /** 現地調査の希望は、「現地調査・見積もり」を選んでいるときだけ送る（選び直したあとに、見えない希望を送らない） */
  const sentDays = values.topic === SURVEY ? SURVEY_DAYS.filter((d) => surveyDays.includes(d)) : [];

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!values.name.trim()) {
      setError("お名前をご記入ください。");
      return;
    }
    if (!values.email.trim() && !values.tel.trim()) {
      setError("ご連絡先として、メールアドレスか電話番号のどちらかをご記入ください。");
      return;
    }
    const prefError = prefProblem(values.pref, values.email.trim(), values.tel.trim());
    if (prefError) {
      setError(prefError);
      return;
    }
    setStatus("sending");
    try {
      // 入口（どのページのどこからお問い合わせページに来たか。GA4 の link_page・link_location と同じ値）も送る。
      // メールの本文にだけ書き、問い合わせのあと（有効だったか・現地調査・成約）をページごとに数えるのに使う（docs/seo-growth/13-tracking.md）
      const entry = contactEntry();
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, surveyDays: sentDays, entryPage: entry.link_page, entryLocation: entry.link_location }),
      });
      if (res.status === 503) {
        setStatus("unconfigured");
        return;
      }
      // サーバー側で送れなかったとき（メール送信の失敗など）と、続けての送信で止められたとき（429）は、
      // 入力した内容をメールで送れる案内に切り替える（問い合わせを取りこぼさない）
      if (res.status >= 500 || res.status === 429) {
        setStatus("failed");
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "送信に失敗しました。時間をおいて再度お試しください。");
        setStatus("error");
        return;
      }
      const reply = (await res.json().catch(() => ({}))) as { receipt?: boolean };
      setReceipt(reply.receipt === true);
      setStatus("done");
      // GA4：送信が成功したときだけ、1回送る。送るのは相談の種類（選択肢の値）と入口（どのページのどこから来たか）だけ。入力された内容は送らない。
      // ハニーポット（website）に値があるのは自動送信なので、数えない
      if (!values.website) track("generate_lead", { form_type: "contact", topic: values.topic, ...contactEntry() });
    } catch {
      // 通信できなかったときも同じ案内を出す
      setStatus("failed");
    }
  }

  const mailSubject = encodeURIComponent("【SOLAR SHIFT】お問い合わせ");
  const mailBody = [
    `お名前：${values.name}`,
    `メールアドレス：${values.email || "（未入力）"}`,
    `電話番号：${values.tel || "（未入力）"}`,
    `ご連絡の方法：${values.pref || "（選択なし）"}`,
    `ご住所のエリア：${values.area}${values.town ? `（${values.town}）` : ""}`,
    `ご相談の種類：${values.topic}`,
    ...(sentDays.length ? [`現地調査の希望：${sentDays.join("、")}`] : []),
    `月の電気代：${values.bill || "（未選択）"}`,
    `太陽光発電：${values.hasSolar || "（未選択）"}`,
    `蓄電池：${values.hasBattery || "（未選択）"}`,
    "",
    "ご相談内容：",
    values.message.trim() ? values.message.slice(0, 1500) : "（記入なし）",
  ].join("\r\n");

  if (status === "done") {
    return <FormDone kind="contact" topic={values.topic} byMail={values.pref === PREF_MAIL} receipt={receipt} email={fallbackEmail} tel={tel} telDisplay={telDisplay} hours={hours} />;
  }

  if (status === "unconfigured" || status === "failed") {
    const failed = status === "failed";
    return (
      <div className="rounded-3xl border-2 border-orange-200 bg-orange-50 p-6" role={failed ? "alert" : undefined} data-ga-location="contact_form">
        <p className="text-[16px] font-bold text-navy-900">{failed ? "送信できませんでした" : "フォーム送信は現在準備中です"}</p>
        <p className="mt-2 text-base leading-[1.8] text-ink-2">
          {failed ? "申し訳ありません。" : ""}お手数ですが、下のボタンからメールでお送りください。ご入力いただいた内容は、メールの本文にそのまま入ります。
        </p>
        <p className="mt-4">
          <a
            href={`mailto:${fallbackEmail}?subject=${mailSubject}&body=${encodeURIComponent(mailBody)}`}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-cta px-6 py-2 text-center font-heading text-[15px] leading-[1.35] font-bold text-white shadow-pill hover:bg-cta-dark"
          >
            入力した内容をメールで送る
          </a>
        </p>
        <p className="mt-4 text-base leading-[1.9] text-ink-2">
          メール：
          <a href={`mailto:${fallbackEmail}?subject=${mailSubject}`} className="inline-flex min-h-11 items-center font-bold break-all text-navy-600 underline underline-offset-4">
            {fallbackEmail}
          </a>
          {telDisplay && (
            <>
              <br />
              お電話：
              <a href={`tel:${tel}`} className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4">
                {telDisplay}
              </a>
            </>
          )}
        </p>
        <p className="mt-1">
          <button type="button" onClick={() => setStatus("idle")} className="min-h-11 text-[15px] font-bold text-navy-600 underline underline-offset-4">
            入力内容に戻る
          </button>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} onFocus={onFormFocus} className="space-y-5" noValidate>
      {fromSimulation ? (
        <p role="status" className="rounded-xl border-l-8 border-green-600 bg-green-50 px-4 py-2.5 text-[15px] leading-[1.7] text-ink">
          補助金シミュレーターで選んだ条件を、「ご相談内容」に入れました。お名前とご連絡先を書いて、そのまま送れます。書き換えても構いません。
        </p>
      ) : (
        <p className="phrase flex items-start gap-2.5 rounded-xl bg-green-50 px-4 py-3 text-[15px] leading-[1.7] text-ink">
          <CheckIcon className="mt-[3px] h-[18px] w-[18px] shrink-0 text-green-700" />
          <span>
            <span className="font-bold text-navy-900">入力は最短2か所です。</span>
            お名前と、電話番号かメールアドレスのどちらかだけで送れます。
          </span>
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="お名前" required>
          <input type="text" name="name" autoComplete="name" maxLength={100} value={values.name} onChange={onChange("name")} required className={inputCls} />
        </Field>
        <Field label="電話番号" hint="メールアドレスか電話番号の、どちらかをご記入ください。">
          <input type="tel" name="tel" autoComplete="tel" inputMode="tel" maxLength={20} value={values.tel} onChange={onChange("tel")} className={inputCls} />
        </Field>
        <Field label="メールアドレス">
          <input type="email" name="email" autoComplete="email" inputMode="email" maxLength={200} value={values.email} onChange={onChange("email")} className={inputCls} />
        </Field>
        <Field label="ご住所のエリア">
          <select name="area" value={values.area} onChange={onChange("area")} className={inputCls}>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="ご相談の種類">
          <select name="topic" value={values.topic} onChange={onChange("topic")} className={inputCls}>
            {TOPICS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ご連絡の方法・時間帯" hint="ご希望の時間に添えないこともあります。">
          <select name="pref" value={values.pref} onChange={onChange("pref")} className={inputCls}>
            <option value="">選択しない</option>
            {CONTACT_PREFS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {values.topic === SURVEY && (
        <fieldset>
          <legend className="mb-1.5 text-[15px] font-bold text-navy-900">
            現地調査のご希望<span className="ml-2 text-[13px] font-normal text-ink-2">（任意・いくつでも）</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {SURVEY_DAYS.map((d) => {
              const on = surveyDays.includes(d);
              return (
                <label
                  key={d}
                  className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 px-4 py-1.5 text-[15px] font-bold transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-green-600 ${on ? "border-green-600 bg-green-50 text-green-800" : "border-line-2 bg-white text-navy-900 hover:bg-cream"}`}
                >
                  <input type="checkbox" name="surveyDays" value={d} checked={on} onChange={() => toggleDay(d)} className="h-4 w-4 accent-green-700" />
                  {d}
                </label>
              );
            })}
          </div>
          <p className="mt-1.5 text-[13px] leading-[1.6] text-ink-2">日にちは、担当者からのご連絡のときに決めます。</p>
        </fieldset>
      )}
      <Field
        label="ご相談内容"
        hint={
          values.topic === QUOTE_REVIEW
            ? (
                <>
                  お見積もりの総額・容量（kW・kWh）・機器・工事の範囲・気になっている点など、分かる範囲で書いてください。見積書の写真・PDF を見てほしいときは、
                  <Link href="/quote-check" className="font-bold text-navy-600 underline underline-offset-4">
                    他社見積もりの無料診断
                  </Link>
                  のページから送れます。
                </>
              )
            : "書かなくても送れます。「補助金の対象になるか知りたい」「見積もりがほしい」など、ひとことでも構いません。"
        }
      >
        <textarea name="message" rows={4} maxLength={4000} value={values.message} onChange={onChange("message")} className={`${inputCls} h-auto py-3`} />
      </Field>

      <details className="group overflow-hidden rounded-2xl border-2 border-dashed border-orange-200 bg-cream">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
          <span className="flex-1 text-[15px] leading-[1.5] font-bold text-navy-900">
            分かる範囲で教えてください
            <span className="block text-[13px] font-normal text-ink-2">任意です。書かなくても送れます</span>
          </span>
          <svg className="h-4 w-4 shrink-0 text-orange-600 transition-transform duration-200 group-open:rotate-180" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m3.5 6 4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
        <div className="grid gap-5 border-t-2 border-dashed border-orange-200 bg-white px-4 py-5 sm:grid-cols-2">
          <Field label="町名">
            <input type="text" name="town" autoComplete="address-level3" placeholder="例：亀有" maxLength={50} value={values.town} onChange={onChange("town")} className={inputCls} />
          </Field>
          <Field label="月の電気代">
            <select name="bill" value={values.bill} onChange={onChange("bill")} className={inputCls}>
              <option value="">選択しない</option>
              {BILLS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
          <Field label="太陽光発電は、いま付いていますか">
            <select name="hasSolar" value={values.hasSolar} onChange={onChange("hasSolar")} className={inputCls}>
              <option value="">選択しない</option>
              {HAS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
          <Field label="蓄電池は、いま付いていますか">
            <select name="hasBattery" value={values.hasBattery} onChange={onChange("hasBattery")} className={inputCls}>
              <option value="">選択しない</option>
              {HAS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </details>

      {/* スパム対策のハニーポット（人は入力しない） */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={onChange("website")} />
        </label>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border-l-8 border-orange-500 bg-orange-50 px-4 py-2.5 text-[15px] font-bold text-accent-text">
          {error}
        </p>
      )}

      <p className="text-[14px] leading-[1.8] text-ink-2">
        ご入力いただいた情報は、お問い合わせへの回答のためにのみ使用します。詳しくは
        <Link href="/privacy" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
          プライバシーポリシー
        </Link>
        をご確認ください。
      </p>

      <button
        type="submit"
        disabled={status === "sending"}
        className="inline-flex h-14 w-full items-center justify-center rounded-full bg-cta px-10 font-heading text-[17px] font-bold text-white shadow-pill transition-transform duration-200 hover:-translate-y-0.5 hover:bg-cta-dark disabled:opacity-60 sm:w-auto min-h-14"
      >
        {status === "sending" ? "送信中…" : "無料で相談する"}
      </button>
      <p className="phrase -mt-2 flex items-start gap-2 text-[14px] leading-[1.7] text-ink-2">
        <CheckIcon className="mt-[3px] h-4 w-4 shrink-0 text-green-700" />
        <span>ご相談・現地調査・お見積もりは無料です。</span>
      </p>
    </form>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="currentColor" opacity="0.14" />
      <path d="m6 10.2 2.6 2.6L14 7.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const inputCls = "h-12 w-full rounded-xl border-2 border-line-2 bg-white px-3 text-[16px] text-ink focus:border-green-600";

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-2 text-[15px] font-bold text-navy-900">
        {label}
        {required && <span className="rounded-full bg-cta px-2 py-[1px] text-[11px] font-bold text-white">必須</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[13px] leading-[1.6] text-ink-2">{hint}</span>}
    </label>
  );
}
