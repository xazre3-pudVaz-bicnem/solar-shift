import { siteConfig } from "@/lib/site";

/**
 * 電話のボタンの文字（番号と、受付時間）。ページの下の案内（CtaSection）と、お問い合わせのページで使う。
 * 1行目に「お電話でのご相談」、2行目に番号、3行目に受付時間を出す（狭い画面で受付時間が折れて、番号に重なって見えないように）。
 */
export function PhoneButtonText() {
  const { telDisplay, hours, businessDays } = siteConfig.contact;
  return (
    <span className="block text-left leading-[1.35]">
      <span className="block text-[12px] font-bold text-ink-2">お電話でのご相談</span>
      <span className="block font-en text-[20px] leading-[1.2] font-extrabold tracking-[0.02em]">{telDisplay}</span>
      {hours && (
        <span className="mt-0.5 block text-[12px] text-ink-2">
          {hours}
          {businessDays ? `・${businessDays}` : ""}
        </span>
      )}
    </span>
  );
}
