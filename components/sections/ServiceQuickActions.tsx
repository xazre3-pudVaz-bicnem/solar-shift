import { siteConfig } from "@/lib/site";
import { primaryAreas, secondaryAreas } from "@/data/areas";
import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { PhoneIcon } from "@/components/ui/PhoneIcon";
import { Phrase } from "@/components/ui/Phrase";

/**
 * サービスページ（太陽光・蓄電池・太陽光＋蓄電池）の見出しの下に置く、最初の案内。
 * 対応エリア・現地調査とお見積もりが無料であること・相談・試算・電話を、最初の画面で見せる。
 *
 * - 「TOP のヒーローに CTA を置かない」は TOP だけの決まり。サービスページの見出しには置く。
 * - 対応エリアは data/areas.ts から出す（ここに区の名前を書かない）。
 * - GA4 の link_location は hero（docs/analytics.md）。
 * - 見出しの中（LCP になり得る場所）なので、表示のアニメーションは付けない。
 * - 電話の下に、受付時間（lib/site.ts の hours・businessDays）を出す（「いま電話してよいか」で迷わせない）。
 */
export function ServiceQuickActions({ className = "" }: { className?: string }) {
  const primary = primaryAreas.map((a) => a.name).join("・");
  const secondary = secondaryAreas.map((a) => a.name).join("・");
  const tel: string = siteConfig.contact.tel;
  const { hours, businessDays } = siteConfig.contact;
  return (
    <div data-ga-location="hero" className={`rounded-3xl border-2 border-orange-200 bg-white p-4 shadow-card sm:p-5 ${className}`}>
      <ul className="space-y-1.5 text-[15px] leading-[1.6] text-ink">
        <li className="flex items-baseline gap-2">
          <span className="shrink-0 rounded-full bg-green-600 px-2.5 py-[1px] text-[12px] font-bold text-white">対応エリア</span>
          <Phrase>
            <strong className="text-navy-900">{primary}全域</strong>
            {secondary && <span className="text-ink-2">（周辺の{secondary}も対応）</span>}
          </Phrase>
        </li>
        <li className="flex items-baseline gap-2">
          <span className="shrink-0 rounded-full bg-orange-500 px-2.5 py-[1px] text-[12px] font-bold text-navy-900">無料</span>
          <strong className="text-navy-900"><Phrase>現地調査・お見積もり</Phrase></strong>
        </li>
      </ul>
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        <LinkButton href="/contact" variant="accent" size="md">
          無料相談・見積もり
          <ArrowIcon />
        </LinkButton>
        <LinkButton href="/simulation" variant="green" size="md">
          <Phrase>補助金を試算する</Phrase>
          <ArrowIcon />
        </LinkButton>
        {tel && (
          <a
            href={`tel:${tel}`}
            aria-label={`電話で相談する ${siteConfig.contact.telDisplay}`}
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
    </div>
  );
}
