import Link from "next/link";
import { siteConfig } from "@/lib/site";
import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { PhoneIcon } from "@/components/ui/PhoneIcon";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 費用を調べている人を、お見積もりの依頼につなげる入口（2026-12-14 施主「料金…お問合せに繋がるようにして」）。
 * サービスページ（太陽光・蓄電池・太陽光＋蓄電池）の「費用と補助金の目安」の下と、費用のガイド2本に置く。
 *
 * - 「最安値」「地域No.1」のような、ほかの施工店と比べた言い方はしない。
 *   比べた根拠（同じ条件で調べた価格）が無く、景品表示法の有利誤認表示にあたるおそれがある（2026-12-14 に施主へ説明）。
 * - SOLAR SHIFT の料金はまだ載せていない。施主から金額と条件（税込・容量・機器・工事の範囲）が届いたら、費用の表に載せる。
 * - 見積もりの出し方の文言は、/guide/solar-cost の「SOLAR SHIFT の見積もりの出し方」と同じ内容にする。
 * - GA4 の link_location は cost（docs/analytics.md）。
 * - 補助金のページ（/subsidy/katsushika・/subsidy/tokyo）の申請の流れの下にも、title・note を差し替えて置く。
 *   そのときの link_location は subsidy（location）。
 *   申請について書けるのは data/faq.ts（subsidy-guarantee）と同じ「制度の整理・申請スケジュールの逆算・必要書類の準備をサポート」まで。
 *   交付の保証や、申請の代行は書かない。
 * - 電話の下に、受付時間（lib/site.ts の hours・businessDays）を出す。
 * - いちばん下に、他社の見積もりをお持ちの方への入口（/quote-check。2026-12-15 の指示書 §3）。
 */
const DEFAULT_TITLE = "わが家の金額は、無料のお見積もりで";
const DEFAULT_NOTE =
  "SOLAR SHIFT は現地調査のうえで、内訳を分けたお見積もりと、葛飾区・東京都の制度ごとの想定助成額をお出しします。現地調査・お見積もりは無料です。相見積もりの1社としても、お気軽にご依頼ください。";

/** note：直前の本文で見積もりの出し方を説明しているページでは、短い文に差し替える */
export function CostQuoteCta({
  className = "",
  title = DEFAULT_TITLE,
  note = DEFAULT_NOTE,
  location = "cost",
}: {
  className?: string;
  title?: string;
  note?: string;
  location?: "cost" | "subsidy";
}) {
  const tel: string = siteConfig.contact.tel;
  const { hours, businessDays } = siteConfig.contact;
  return (
    <div data-ga-location={location} className={`rounded-3xl border-2 border-orange-200 bg-cream p-5 sm:p-6 ${className}`}>
      <p className="phrase font-heading text-[19px] leading-[1.5] font-black text-navy-900"><Phrase>{title}</Phrase></p>
      {/* 「SOLAR SHIFT」が行の終わりで「SOLAR／SHIFT」に分かれないように、間を改行しない空白にする */}
      <p className="phrase mt-2 text-base leading-[1.85] text-ink-2">{note.replaceAll("SOLAR SHIFT", "SOLAR\u00A0SHIFT")}</p>
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        <LinkButton href="/contact" variant="accent" size="md">
          無料で見積もりを依頼する
          <ArrowIcon />
        </LinkButton>
        {tel && (
          <a
            href={`tel:${tel}`}
            aria-label={`電話で見積もりを相談する ${siteConfig.contact.telDisplay}`}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-navy-900 bg-white px-6 py-2 font-en text-[17px] font-extrabold tracking-[0.02em] text-navy-900 transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-cream"
          >
            <PhoneIcon className="h-[18px] w-[18px] shrink-0 text-orange-600" />
            {siteConfig.contact.telDisplay}
          </a>
        )}
      </div>
      {tel && hours && (
        <p className="mt-2.5 text-[13px] leading-[1.6] text-ink-2">
          <Phrase>
            お電話の受付：{hours}
            {businessDays ? `（${businessDays}）` : ""}
          </Phrase>
        </p>
      )}
      <p className="mt-3 border-t border-orange-200 pt-3 text-[15px] leading-[1.7] text-ink-2">
        <Phrase>ほかの会社の見積もりをお持ちの方は</Phrase>
        <Link href="/quote-check" className="ml-1 inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text">
          <Phrase>見積書を送って、無料で診断する →</Phrase>
        </Link>
      </p>
    </div>
  );
}
