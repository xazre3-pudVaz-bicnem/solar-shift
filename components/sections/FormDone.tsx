"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { PhoneIcon } from "@/components/ui/PhoneIcon";
import { Ph } from "@/components/ui/Ph";
import { QUOTE_REVIEW, contactSteps, prepItems, quoteSteps, type FormKind } from "@/lib/contact-options";

/**
 * フォームを送り終わった画面（お問い合わせ・他社見積もりの無料診断。2026-12-25 から）。
 * 「受け付けました」だけで終わらせず、次に何が起きるか・何があると早いか・急ぐときの電話を出す。
 *
 * - 流れと用意するものの文は lib/contact-options.ts（お客様への確認のメールと同じ文）。返信の速さは約束しない。
 * - 長いフォームの下の方で送るので、画面をこの枠の上まで動かし、読み上げの位置（フォーカス）も移す。
 */
export interface FormDoneProps {
  kind: FormKind;
  /** 選んだご相談の種類（見積もりの診断では空） */
  topic?: string;
  /** 「メールでの返信を希望」を選んだか */
  byMail: boolean;
  /** 受付の確認のメールを送るか（サーバーの返事） */
  receipt: boolean;
  email: string;
  tel: string;
  telDisplay: string;
  /** 例：9:00〜20:00・定休日なし */
  hours: string;
}

const H3 = "font-heading text-[17px] leading-[1.45] font-black text-navy-900";
const TEXT_LINK = "font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text";

export function FormDone({ kind, topic = "", byMail, receipt, email, tel, telDisplay, hours }: FormDoneProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);

  const quote = kind === "quote_check";
  const steps = quote ? quoteSteps(byMail) : contactSteps(byMail);
  const subject = encodeURIComponent(`【SOLAR SHIFT】${quote ? "見積もりの診断の書類" : "お問い合わせの写真・書類"}`);

  return (
    <div ref={ref} tabIndex={-1} data-ga-location={quote ? "quote_check" : "contact_form"} className="scroll-mt-24 rounded-3xl border-2 border-green-500 bg-white p-5 shadow-card outline-none sm:p-7">
      <div role="status">
        <p className="flex items-start gap-3">
          <svg className="mt-0.5 h-8 w-8 shrink-0 text-green-600" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <circle cx="16" cy="16" r="15" fill="currentColor" />
            <path d="m9.5 16.5 4.5 4.5 8.5-9" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="font-heading text-[20px] leading-[1.5] font-black text-navy-900">
            <Ph t={quote ? "診断のご依頼を|受け付けました" : "お問い合わせを|受け付けました"} />
          </span>
        </p>
        <p className="mt-3 text-base leading-[1.85] text-ink-2">
          内容を確認のうえ、担当者より{byMail ? "メールで" : ""}ご連絡します。
          {receipt && "受付の確認のメールを、ご入力のアドレスにお送りします。届かないときは、迷惑メールのフォルダもご確認ください。"}
        </p>
      </div>

      <h3 className={`mt-7 ${H3}`}>これからの流れ</h3>
      <ol className="mt-3 space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className="grid grid-cols-[1.75rem_1fr] gap-3">
            <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-500 font-en text-[13px] font-extrabold text-navy-900">
              {i + 1}
            </span>
            <span>
              <span className="block text-[15px] leading-[1.7] font-bold text-navy-900">{s.title}</span>
              <span className="block text-[14px] leading-[1.8] text-ink-2">{s.body}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-7 rounded-2xl bg-cream p-4 sm:p-5">
        <h3 className={H3}>
          <Ph t="あると、|お話が|早いもの" />
        </h3>
        <ul className="mt-2.5 space-y-1.5">
          {prepItems(kind, topic).map((p) => (
            <li key={p} className="flex gap-2.5 text-[15px] leading-[1.75] text-ink">
              <span aria-hidden="true" className="mt-[0.62em] h-2 w-2 shrink-0 rounded-full bg-orange-500" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[14px] leading-[1.8] text-ink-2">
          無くても、ご相談いただけます。
          {topic === QUOTE_REVIEW ? (
            <>
              見積書の写真・PDF は、
              <Link href="/quote-check" className={TEXT_LINK}>
                他社見積もりの無料診断
              </Link>
              のページから送れます。
            </>
          ) : receipt ? (
            "写真や書類は、受付の確認のメールに返信して、添付で送れます。"
          ) : (
            <>
              写真や書類は、メール（
              <a href={`mailto:${email}?subject=${subject}`} className={`break-all ${TEXT_LINK}`}>
                {email}
              </a>
              ）に添付して送れます。お名前を添えてください。
            </>
          )}
        </p>
      </div>

      {telDisplay && (
        <div className="mt-7">
          <p className="text-[15px] leading-[1.75] text-ink">
            お急ぎのときや、現地調査の日をすぐに決めたいときは、お電話でも受け付けています。
            {hours && <span className="inline-block text-ink-2">（{hours}）</span>}
          </p>
          <a
            href={`tel:${tel}`}
            aria-label={`電話で相談する ${telDisplay}`}
            className="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-navy-900 bg-white px-6 py-2 font-en text-[17px] font-extrabold tracking-[0.02em] text-navy-900 transition-colors hover:bg-cream"
          >
            <PhoneIcon className="h-[18px] w-[18px] shrink-0 text-orange-600" />
            {telDisplay}
          </a>
        </div>
      )}
    </div>
  );
}
