import Link from "next/link";

/** 地域ページの「対応内容」に並べるサービス（サービスページへの本文リンク。2026-12-14 の改善指示書 P1-1） */
const SERVICES: { href: string; label: string }[] = [
  { href: "/solar", label: "住宅用太陽光発電" },
  { href: "/battery", label: "家庭用蓄電池" },
  { href: "/solar-battery", label: "太陽光＋蓄電池" },
  { href: "/v2h", label: "V2H" },
  { href: "/hems", label: "HEMS" },
];

const LINK = "text-navy-600 underline underline-offset-4 hover:text-accent-text";

/** 「住宅用太陽光発電、家庭用蓄電池、…」をサービスページへのリンクにして並べ、後ろに suffix を続ける */
export function ServiceLinksText({ suffix = "" }: { suffix?: string }) {
  return (
    <>
      {SERVICES.map((s, i) => (
        <span key={s.href}>
          {i > 0 && "、"}
          <Link href={s.href} className={LINK}>
            {s.label}
          </Link>
        </span>
      ))}
      {suffix}
    </>
  );
}
