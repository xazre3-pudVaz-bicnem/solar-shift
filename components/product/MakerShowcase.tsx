import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { handlingManufacturers, manufacturerCategoryLabel, type Manufacturer, type ManufacturerCategory } from "@/data/manufacturers";
import { CountUp } from "@/components/ui/CountUp";
import { reveal } from "@/lib/reveal";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 取扱メーカーの一覧。メーカー名のタイルを並べ、見出しに社数を大きく出す。
 *
 * - 出すのは、運営者に取扱いを確認できたメーカーだけ（data/manufacturers.ts の relationship）。
 * - ロゴ（logo）があればそれを、無ければ社名を文字で出す。ロゴは、使用を確認できたものだけ（data/manufacturers.ts）。
 * - ロゴは縦横比がばらばらなので、高さをそろえると横長のロゴだけが大きく見える。面積をそろえて、見た目の大きさを近づける。
 * - 個別の商品は載せない方針なので、型番・仕様・価格は出さない。
 * - 流れ続けるアニメーション（ロゴのマーキー）にはしない。動き続けるものがあると、スマホの表示が重くなる。
 *   タイルは、画面に入ったときに1枚ずつ順番に現れる。
 *
 * category … その種類を扱うメーカーに絞る（太陽光パネルの比べ方・蓄電池の比べ方のページ用）
 * detail   … 紹介文と公式サイトへのリンクも出す（商品ページ用）
 * level    … 見出しの階層（ページの中での位置に合わせる）
 */
export function MakerShowcase({
  category,
  detail = false,
  level = 2,
  headingId = "makers-h",
  className = "",
}: {
  category?: ManufacturerCategory;
  detail?: boolean;
  level?: 2 | 3;
  headingId?: string;
  className?: string;
}) {
  const list = handlingManufacturers(category);
  if (list.length === 0) return null;
  const Heading = level === 2 ? "h2" : "h3";
  const Sub = level === 2 ? "h3" : "h4";
  const lead = category === "solar" ? "太陽光パネルは、次の" : category === "battery" ? "蓄電池は、次の" : category ? "次の" : "国内外の主要メーカー";
  const tail = category ? "社を取り扱っています" : "社から、住まいに合う組み合わせをご提案します";

  return (
    <section aria-labelledby={headingId} className={className}>
      <div className="text-center" {...reveal()}>
        <p className="mb-5 flex justify-center">
          <span className="relative inline-block rounded-full bg-orange-500 px-5 py-1.5 font-heading text-[14px] font-bold tracking-wide text-navy-900 shadow-sm after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:border-x-[7px] after:border-t-[8px] after:border-x-transparent after:border-t-orange-500 after:content-['']">
            <Phrase>取扱メーカー</Phrase>
          </span>
        </p>
        <Heading id={headingId} className="text-[21px] leading-[1.6] font-black text-navy-900 sm:text-[27px]">
          <Phrase>
            {lead}
            <CountUp value={list.length} className="num-xl mx-1.5 align-[-0.08em] text-[46px] text-orange-600 sm:text-[60px]" />
            {tail}
          </Phrase>
        </Heading>
      </div>

      <ul className="mt-8 grid grid-cols-2 gap-2.5 rounded-[2rem] bg-beige p-3 sm:grid-cols-4 sm:gap-4 sm:p-6">
        {list.map((m, i) => (
          <li
            key={m.id}
            className="flex min-h-[7.5rem] flex-col items-center justify-center rounded-2xl bg-white px-2 py-4 text-center shadow-card transition-transform duration-200 hover:-translate-y-1"
            {...reveal((i % 4) * 70, "pop")}
          >
            <MakerMark maker={m} />
            <span className="mt-2.5 text-[14px] leading-[1.5] font-bold text-ink"><Phrase>{m.brand}</Phrase></span>
            <span className="mt-1 rounded-full bg-green-50 px-2.5 py-[1px] text-[12px] leading-[1.6] font-bold text-green-700"><Phrase>{categoryText(m)}</Phrase></span>
          </li>
        ))}
        <li className="flex min-h-[7.5rem] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-orange-300 bg-white/60 px-2 py-4 text-center" {...reveal((list.length % 4) * 70, "pop")}>
          <span className="text-[14px] leading-[1.7] font-bold text-navy-900">
            <Phrase>
              このほかのメーカーも
              <br />
              ご相談ください
            </Phrase>
          </span>
        </li>
      </ul>

      <p className="mt-4 text-[13px] leading-[1.8] text-ink-2">
        ※ 個別の商品は掲載していません。機種は、屋根と電気の使い方を伺ったうえでご提案します。保証の年数と条件は、メーカー・製品によって異なります。取扱メーカー・機種は、変更になる場合があります。記載の会社名・ブランド名・ロゴは、各社の商標または登録商標です。
      </p>

      {detail && (
        <ul className="mt-8 space-y-3">
          {list.map((m, i) => (
            <li key={m.id} className="grid gap-1 rounded-2xl bg-white px-5 py-4 shadow-card sm:grid-cols-[19rem_1fr_auto] sm:items-center sm:gap-6" {...reveal(Math.min(i, 4) * 50)}>
              <Sub className="flex items-center gap-3 text-base leading-[1.5] font-bold text-navy-900">
                {m.logo ? (
                  <span className="flex h-10 w-[6.5rem] shrink-0 items-center" aria-hidden="true">
                    <Image src={m.logo.src} alt="" width={m.logo.width} height={m.logo.height} sizes="104px" className="h-auto" style={{ width: `${logoWidth(m.logo, LIST_LOGO_AREA, LIST_LOGO_MAX_WIDTH)}px` }} />
                  </span>
                ) : (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-orange-500" aria-hidden="true" />
                )}
                <span>
                  <Phrase>{m.brand}</Phrase>
                  {m.name !== m.brand && <span className="block text-[13px] font-normal text-ink-2"><Phrase>{m.name}</Phrase></span>}
                </span>
              </Sub>
              <p className="text-[15px] leading-[1.8] text-ink-2">{m.summary}</p>
              <a href={m.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-[14px] font-bold whitespace-nowrap text-navy-600 underline decoration-orange-400 decoration-2 underline-offset-4 hover:text-accent-text">
                公式サイト
                <span className="sr-only">（{m.brand}・別のタブで開きます）</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {!detail && (
        <p className="mt-5 text-center">
          <Link href="/products" className="inline-flex min-h-11 items-center font-bold text-navy-600 underline decoration-orange-400 decoration-2 underline-offset-4 hover:text-accent-text">
            <Phrase>メーカーごとの紹介と、機器の比べ方を見る</Phrase>
          </Link>
        </p>
      )}
    </section>
  );
}

/** ロゴの表示の面積（px²）と、横幅の上限（px）。面積をそろえると、縦横比が違っても見た目の大きさが近くなる */
const LOGO_AREA = 3400;
const LOGO_MAX_WIDTH = 150;
/** 商品ページの一覧で、社名の横に添えるロゴ */
const LIST_LOGO_AREA = 1150;
const LIST_LOGO_MAX_WIDTH = 104;

function logoWidth(logo: { width: number; height: number }, area: number, max: number): number {
  return Math.round(Math.min(max, Math.sqrt(area * (logo.width / logo.height))));
}

/** ロゴがあれば画像で、無ければ英字の社名を文字で出す。社名はすぐ下に文字で出しているので、画像は飾り（alt は空） */
function MakerMark({ maker }: { maker: Manufacturer }) {
  if (maker.logo) {
    const w = logoWidth(maker.logo, LOGO_AREA, LOGO_MAX_WIDTH);
    return (
      <span className="flex h-11 items-center justify-center sm:h-12">
        <Image
          src={maker.logo.src}
          alt=""
          width={maker.logo.width}
          height={maker.logo.height}
          sizes="(max-width: 639px) 150px, 180px"
          className="h-auto w-[var(--logo-w)] sm:w-[calc(var(--logo-w)*1.15)]"
          style={{ "--logo-w": `${w}px` } as CSSProperties}
        />
      </span>
    );
  }
  return (
    <span className="font-en text-[19px] leading-[1.2] font-extrabold tracking-[0.01em] text-navy-900 sm:text-[21px]" aria-hidden="true">
      {maker.nameEn}
    </span>
  );
}

function categoryText(m: Manufacturer): string {
  return m.categories
    .map((c) => manufacturerCategoryLabel[c])
    .filter((x): x is string => Boolean(x))
    .join("・");
}
