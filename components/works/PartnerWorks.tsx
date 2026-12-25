import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { images } from "@/data/images";
import { electricHeaterToEcocute, PARTNER_WORKS_DETAIL_URL, partnerEcocuteWorks, partnerSolarWorks, type PartnerWork } from "@/data/partner-works";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { reveal } from "@/lib/reveal";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 提携の施工店が施工した、エコキュートの交換の写真（data/partner-works.ts）。
 *   <PartnerWorksSection> … 施工事例の一覧（/works）の、SOLAR SHIFT の事例とは別の区画
 *   <PartnerBeforeAfter>  … オール電化のガイドの図（電気温水器からエコキュートへの交換の前と後）
 * 「提携施工店の施工」という札は付けない（2026-12-14 に依頼者が削除を指示）。提携の施工店の施工であることは、見出し・説明文・図の説明に書き、
 * SOLAR SHIFT の太陽光・蓄電池の事例とは分けて見せる。リンクで詳しいページへ送らない札にする
 * （型番と工事の前後は、同じ運営会社の給湯器交換サイトの施工事例にある）。
 */
function PartnerCards({ items }: { items: PartnerWork[] }) {
  return (
    <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((w, i) => {
        const img = images[w.image];
        return (
          <li key={w.id} {...reveal((i % 3) * 90)}>
            <article className="flex h-full flex-col overflow-hidden rounded-3xl bg-white shadow-card">
              <Image src={img.src} alt={img.alt} width={img.width} height={img.height} sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw" className="aspect-[4/3] w-full object-cover" />
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-[17px] leading-[1.55] font-black text-navy-900"><Phrase>{w.title}</Phrase></h3>
                <p className="mt-2 text-[14px] leading-[1.8] text-ink-2">{w.text}</p>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

/** 提携の施工店の、太陽光発電の工事の写真（1つの現場）とエアコンの修理（2026-12-25）。施工事例の一覧（/works）で、エコキュートの区画の前に置く */
export function PartnerSolarSection({ className = "" }: { className?: string }) {
  return (
    <section id="partner-solar" aria-labelledby="partner-solar-title" className={`scroll-mt-24 ${className}`}>
      <SectionHeading
        id="partner-solar-title"
        title="提携の施工店による太陽光発電の工事"
        lead="SOLAR SHIFT の工事を担当している提携の施工店が、太陽光発電の工事をした現場の写真です。屋根から室内の盤まで、どんな機器が付くのかをご覧ください。最後の1枚は、同じ施工店のエアコンの修理です。"
      />
      <PartnerCards items={partnerSolarWorks} />
      <p className="mt-6 max-w-3xl text-[14px] leading-[1.8] text-ink-2">
        写真は、提携の施工店が工事をした現場で撮ったものです。SOLAR SHIFT の受付でお受けした工事に限りません。お住まいの場所が分からないよう、まわりの家は写していません。
      </p>
    </section>
  );
}

export function PartnerWorksSection({ className = "" }: { className?: string }) {
  return (
    <section id="partner" aria-labelledby="partner-title" className={`scroll-mt-24 ${className}`}>
      <SectionHeading
        id="partner-title"
        title="提携の施工店によるエコキュートの交換"
        lead="SOLAR SHIFT の工事を担当している提携の施工店が、エコキュートを交換した現場の写真です。太陽光発電・蓄電池の事例ではありません。オール電化のお住まいで、エコキュートの交換や、昼間の沸き上げとの組み合わせを考えるときの参考にしてください。"
      />
      <PartnerCards items={partnerEcocuteWorks} />
      <ul className="mt-6 max-w-3xl list-disc space-y-1.5 pl-5 text-[14px] leading-[1.8] text-ink-2">
        <li>写真は、提携の施工店が工事をした現場で撮ったものです。お住まいの場所が分からないよう、まわりの家や持ち物は写していません。施工した地域と金額は載せていません。</li>
        <li>
          同じ現場の工事の前と後、銘板で確かめた型番は、同じ運営会社の給湯器交換サイト「葛飾給湯サービス」の
          <a href={PARTNER_WORKS_DETAIL_URL} target="_blank" rel="noopener noreferrer" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
            施工事例
          </a>
          で紹介しています。
        </li>
        <li>
          エコキュートと太陽光・蓄電池の組み合わせ方は、
          <Link href="/guide/all-electric" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
            オール電化に蓄電池は必要？
          </Link>
          のガイドで整理しています。
        </li>
      </ul>
    </section>
  );
}

export function PartnerBeforeAfter() {
  const shots = [
    { ...electricHeaterToEcocute.before, phase: "交換前" },
    { ...electricHeaterToEcocute.after, phase: "交換後" },
  ];
  return (
    <figure className="mx-auto max-w-[30rem] rounded-3xl bg-white p-4 shadow-card sm:p-5">
      {/* 2枚の高さをそろえる（幅を、それぞれの写真の縦横比で分ける） */}
      <div className="flex items-start gap-3">
        {shots.map((s) => {
          const img = images[s.image];
          return (
            <div key={s.image} className="min-w-0" style={{ flex: `${(img.width / img.height).toFixed(3)} 1 0%` } as CSSProperties}>
              <Image src={img.src} alt={img.alt} width={img.width} height={img.height} sizes="(max-width: 639px) 45vw, 230px" className="h-auto w-full rounded-2xl" />
              <p className="mt-2 text-[13px] leading-[1.6] font-bold text-navy-900">
                <span className="mr-1.5 inline-block rounded-full bg-beige px-2 py-[1px] text-[12px] text-ink-2"><Phrase>{s.phase}</Phrase></span>
                {s.label}
              </p>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-3 text-[14px] leading-[1.8] text-ink-2">
        {electricHeaterToEcocute.caption}
        <Link href="/works#partner" className="ml-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
          <Phrase>ほかの交換の写真</Phrase>
        </Link>
      </figcaption>
    </figure>
  );
}
