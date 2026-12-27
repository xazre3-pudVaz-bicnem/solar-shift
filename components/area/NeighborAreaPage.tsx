import Link from "next/link";
import type { Area } from "@/data/areas";
import { areas, areaPageLabel } from "@/data/areas";
import { wardPrograms, contractorFor, type WardProgram } from "@/data/ward-programs";
import { getSubsidy, subsidySources, KATSUSHIKA_SUBSIDY_LINK_LABEL } from "@/data/subsidies";
import { KATSUSHIKA_PRE_CONSULTATION_WEEKS } from "@/data/subsidies/katsushika-details";
import { worksInCity } from "@/data/works";
import { images } from "@/data/images";
import { siteConfig } from "@/lib/site";
import { wardPageUpdatedAt } from "@/lib/routes";
import { formatDateJa } from "@/lib/seo";
import { reveal } from "@/lib/reveal";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { KeyPoints } from "@/components/ui/KeyPoints";
import { Toc } from "@/components/ui/Toc";
import { TableScroll } from "@/components/ui/TableScroll";
import { cardLabels } from "@/lib/table-cards";
import { DefinitionList } from "@/components/ui/DefinitionList";
import { Steps } from "@/components/ui/Steps";
import { Callout } from "@/components/ui/Callout";
import { StaffTip } from "@/components/ui/StaffTip";
import { LastUpdated } from "@/components/ui/LastUpdated";
import { SourceList } from "@/components/ui/SourceList";
import { SourceNote } from "@/components/ui/SourceNote";
import { SubsidyDisclaimer } from "@/components/ui/Disclaimer";
import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { BigNumbers } from "@/components/subsidy/BigNumbers";
import { FaqSection } from "@/components/sections/FaqSection";
import { CtaSection } from "@/components/sections/CtaSection";
import { AuthorBox } from "@/components/blog/AuthorBox";
import { WorksCard } from "@/components/works/WorksCard";
import { ApplyOrderFigure } from "@/components/area/ApplyOrderFigure";
import { ServiceLinksText } from "@/components/area/ServiceLinksText";
import { WardSolarStat } from "@/components/area/WardSolarStat";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, serviceSchema, webPageSchema, wardIncentiveSchema } from "@/lib/schema";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 周辺の対応エリア（足立区・墨田区・江戸川区）のページ。
 * 検索意図：「足立区 太陽光 補助金」「墨田区 太陽光 補助金」「江戸川区 太陽光 補助金」
 * ＝ 自分の区に補助金があるか、いくらか、いつ申請するかを知りたい。
 *
 * - 区の制度は、区ごとにまったく違う（申請の時期・金額・対象）。内容は data/ward-programs.ts にあるものだけを出す。
 *   葛飾区の説明を、ほかの区に当てはめて書かない。
 * - 金額は合算しない。区の制度と東京都の制度は、別々に示す。
 * - SOLAR SHIFT について書くのは、確認できていること（拠点・対応エリア・相談と現地調査が無料）だけ。
 * - その区の施工事例が公開されていて、業者としての中身（data/ward-programs.ts の contractor）がある区は、
 *   葛飾区のページと同じ「業者を探す人向け」の構成にする（対応の範囲・施工事例・進め方・住まいの事情・確かめる点）。
 *   施工事例が無い区は、区の補助金のページのまま（薄い業者ページは出さない）。
 */
const H2 = "border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900 sm:text-[28px]";
const LEAD = "mt-4 max-w-3xl text-base leading-[1.9] text-ink-2";
const TEXT_LINK = "font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text";

export interface WardCompareRow {
  slug: string;
  name: string;
  timing: string;
  solar: string;
  battery: string;
  /** 太陽光・蓄電池そのものの補助が無い区は、3つの列をまとめて1文で示す */
  note?: string;
}

/** 4つの区の、申請の時期と金額の早見表（葛飾区はデータから、ほかの区は ward-programs から） */
export function wardCompareRows(): WardCompareRow[] {
  const ks = getSubsidy("katsushika-solar")!;
  const kb = getSubsidy("katsushika-battery")!;
  return [
    {
      slug: "katsushika",
      name: "葛飾区",
      timing: `工事着工の${KATSUSHIKA_PRE_CONSULTATION_WEEKS}週間前までに事前協議`,
      solar: `${ks.amount}・${ks.maxAmount}`,
      battery: `${kb.amount}・${kb.maxAmount}`,
    },
    ...wardPrograms.map((w) => {
      const area = areas.find((a) => a.slug === w.slug)!;
      const solar = w.items.find((i) => i.equipment.startsWith("太陽光"));
      const battery = w.items.find((i) => i.equipment.includes("蓄電") && !i.equipment.includes("ポータブル"));
      return {
        slug: w.slug,
        name: area.name,
        timing: w.timingLabel,
        solar: solar ? `${solar.amount.replace(/（.*?）/g, "")}・${solar.cap}` : "",
        battery: battery ? `${battery.amount.startsWith("区のページ") ? "" : `${battery.amount}・`}${battery.cap}` : "",
        note: w.hasSolarBatterySubsidy ? undefined : w.points.slice(0, 2).join("。"),
      };
    }),
  ];
}

/** 区ごとの補助金の早見表。current を渡すと、その区の行を目立たせ、ほかの区の名前をリンクにする */
export function WardCompareTable({ current, className = "" }: { current?: string; className?: string }) {
  const rows = wardCompareRows();
  return (
    <TableScroll className={className} label="区ごとの補助金の違い" cards>
      <table className="table-cards w-full min-w-[40rem] border-collapse text-[14px] sm:text-[15px]" style={cardLabels(["申請の時期", "太陽光発電", "蓄電池"])}>
        <caption className="sr-only">葛飾区・足立区・墨田区・江戸川区の、太陽光発電と蓄電池の補助金の違い</caption>
        <thead>
          <tr className="bg-green-600 text-left text-white">
            <th scope="col" className="border border-green-700 px-3 py-2.5">区</th>
            <th scope="col" className="w-[30%] border border-green-700 px-3 py-2.5">申請の時期</th>
            <th scope="col" className="border border-green-700 px-3 py-2.5">太陽光発電</th>
            <th scope="col" className="w-[24%] border border-green-700 px-3 py-2.5">蓄電池</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isCurrent = r.slug === current;
            return (
              <tr key={r.slug} className={isCurrent ? "bg-orange-50" : "bg-white"}>
                <th scope="row" className={`border border-line px-3 py-2.5 text-left font-bold whitespace-nowrap text-navy-900 ${isCurrent ? "bg-orange-100" : "bg-cream/70"}`}>
                  {isCurrent ? (
                    r.name
                  ) : (
                    <Link href={r.slug === "katsushika" ? "/subsidy/katsushika" : `/area/${r.slug}`} className="inline-flex min-h-11 items-center underline decoration-orange-400 decoration-2 underline-offset-4 hover:text-accent-text">
                      <Phrase>{r.name}</Phrase>
                    </Link>
                  )}
                </th>
                {r.note ? (
                  <td colSpan={3} className="border border-line px-3 py-2.5">
                    {r.note}
                  </td>
                ) : (
                  <>
                    <td className="border border-line px-3 py-2.5">{r.timing}</td>
                    <td className="border border-line px-3 py-2.5">{r.solar}</td>
                    <td className="border border-line px-3 py-2.5">{r.battery}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroll>
  );
}

export function NeighborAreaPage({ area, program: w }: { area: Area; program: WardProgram }) {
  const path = `/area/${area.slug}`;
  const c = siteConfig.company;
  const verifiedAt = w.sources[0].verifiedAt;
  /** 業者としての案内（施工事例がある区だけ） */
  const cx = contractorFor(w.slug);
  /** 最終更新日は、内容を直した日（確認しただけでは進めない） */
  const updatedAt = wardPageUpdatedAt(area.slug, cx && cx.updatedAt > w.updatedAt ? cx.updatedAt : w.updatedAt);
  const cityWorks = worksInCity(area.name);
  const pageTitle = cx ? cx.title : w.title;
  const pageDescription = cx ? cx.description : w.description;
  const allSources = cx ? [...w.sources, ...cx.sources] : w.sources;
  const tokyoSolarExisting = getSubsidy("tokyo-solar-existing")!;
  const tokyoSolarNew = getSubsidy("tokyo-solar-new")!;
  const tokyoBattery = getSubsidy("tokyo-battery")!;
  const others = wardPrograms.filter((x) => x.slug !== w.slug).map((x) => areas.find((a) => a.slug === x.slug)!);

  const toc = cx
    ? [
        { id: "about", label: "SOLAR SHIFT について" },
        { id: "works", label: `${area.name}の施工事例` },
        { id: "flow", label: "ご相談から設置まで" },
        { id: "program", label: `${area.name}の補助金の要点` },
        { id: "tokyo", label: "東京都の助成" },
        { id: "rate", label: `${area.name}で、太陽光パネルがある建物の割合` },
        { id: "housing", label: `${area.name}の住まいで気をつけること` },
        { id: "checkpoints", label: "設置業者を選ぶとき・申請するときに確かめること" },
        { id: "compare", label: "葛飾区・周辺の区との違い" },
        { id: "faq", label: "よくある質問" },
      ]
    : [
    { id: "program", label: `${area.name}の補助金の要点` },
    { id: "compare", label: "葛飾区・周辺の区との違い" },
    { id: "tokyo", label: "東京都の助成" },
    { id: "rate", label: `${area.name}で、太陽光パネルがある建物の割合` },
    { id: "caution", label: `${area.name}が知らせている注意` },
    { id: "solarshift", label: "SOLAR SHIFT に相談する場合" },
    ...(cityWorks.length > 0 ? [{ id: "works", label: `${area.name}の施工事例` }] : []),
    { id: "faq", label: "よくある質問" },
      ];

  return (
    <>
      <PageHeader
        crumbs={[
          { name: "ホーム", href: "/" },
          { name: "対応エリア", href: "/area" },
          { name: cx ? `${area.name}の太陽光・蓄電池業者` : `${area.name}の太陽光・蓄電池の補助金`, href: path },
        ]}
        eyebrow={`${area.prefecture}${area.name}｜周辺対応エリア`}
        title={
          cx ? (
            <>
              {area.name}の太陽光発電・蓄電池業者をお探しの方へ
              <span className="mt-1 block text-[0.62em] leading-[1.5] text-ink-2">補助金2026の現状と、現地調査のご相談</span>
            </>
          ) : (
            <>
              {area.name}の太陽光発電・蓄電池の補助金
              <span className="mt-1 block text-[0.62em] leading-[1.5] text-ink-2">
                {w.fiscalYear}の区の制度と、申請の時期。SOLAR SHIFT の対応
              </span>
            </>
          )
        }
        lead={
          cx
            ? cx.lead
            : `${area.name}の住宅で、太陽光発電・蓄電池を検討している方へ。区の補助金は、葛飾区とは金額も申請の時期も違います。${area.name}の公式ページで確かめた内容を、確認した日付とともにまとめました。`
        }
        image={images.peopleCoupleClipboard}
      >
        <LastUpdated updatedAt={updatedAt} verifiedAt={verifiedAt} className="mt-5" />
      </PageHeader>

      <Container className="py-10 sm:py-14">
        <div className="mx-auto max-w-5xl">
          <KeyPoints conclusion={cx ? cx.conclusion : w.conclusion} points={cx ? cx.points : w.points} />
          <StaffTip
            className="mt-8"
            title={w.hasSolarBatterySubsidy ? `${area.name}は、${w.timingLabel}します` : `${area.name}の、${w.timingLabel}しています`}
            image={images.poseIdea}
            tone="orange"
          >
            {w.timing}
          </StaffTip>
          <Toc items={toc} className="mt-8" />
        </div>

        <div className="mx-auto mt-14 max-w-5xl space-y-16 sm:mt-16 sm:space-y-20">
          {cx && (
            <>
              {/* ───────── 業者として：SOLAR SHIFT について */}
              <section id="about" aria-labelledby="about-h" className="scroll-mt-24">
                <h2 id="about-h" className={H2}>
                  <Phrase>{area.name}の業者として、SOLAR SHIFT について</Phrase>
                </h2>
                <p className={LEAD}>どこの会社が、どこまで対応するのか。はじめにお伝えします。</p>
                <DefinitionList
                  className="mt-6"
                  rows={[
                    { term: "サービス名", description: `${siteConfig.name}（${siteConfig.nameJa}）` },
                    { term: "運営会社", description: `${c.name}（${c.representativeTitle} ${c.representative}）` },
                    { term: "拠点", description: c.address.locality },
                    { term: "対応エリア", description: `${area.name}は、葛飾区の周辺対応エリアです。` },
                    { term: "対応内容", description: <ServiceLinksText suffix="、補助金の活用のご相談、現地調査、お見積もり、導入後のご相談" /> },
                    { term: "現地調査・お見積もり", description: "無料" },
                    ...(siteConfig.contact.telDisplay
                      ? [
                          {
                            term: "電話",
                            description: (
                              <a href={`tel:${siteConfig.contact.tel}`} data-ga-location="area_page" className={`inline-flex min-h-11 items-center font-en text-[18px] ${TEXT_LINK}`}>
                                {siteConfig.contact.telDisplay}
                              </a>
                            ),
                          },
                        ]
                      : []),
                  ]}
                />
                <ul className="mt-6 max-w-3xl space-y-3">
                  {w.notes.map((x, i) => (
                    <li key={x} className="flex gap-3 rounded-2xl bg-beige px-4 py-3 text-base leading-[1.85] text-ink">
                      <span className="mt-[2px] flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 font-en text-[13px] font-extrabold text-navy-900" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span>{x}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-base leading-[1.8] text-ink-2">
                  会社の詳しい情報は
                  <Link href="/company" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                    運営会社
                  </Link>
                  、拠点のある葛飾区での進め方は
                  <Link href="/area/katsushika" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                    葛飾区の太陽光・蓄電池業者
                  </Link>
                  のページをご覧ください。
                </p>
              </section>

              {/* ───────── 業者として：この区の施工事例 */}
              <section id="works" aria-labelledby="works-h" className="cv-block scroll-mt-24">
                <h2 id="works-h" className={H2} {...reveal()}>
                  <Phrase>{area.name}の施工事例</Phrase>
                </h2>
                <p className={LEAD}>{area.name}で太陽光発電・蓄電池を導入されたお客様の事例です。掲載の許可をいただいた範囲で紹介しています。</p>
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {cityWorks.map((x, i) => (
                    <li key={x.slug} {...reveal(i * 90)}>
                      <WorksCard work={x} />
                    </li>
                  ))}
                </ul>
                <p className="mt-4">
                  <Link href="/works" className={`inline-flex min-h-11 items-center ${TEXT_LINK}`}>
                    すべての施工事例を見る
                  </Link>
                </p>
              </section>

              {/* ───────── 業者として：進め方 */}
              <section id="flow" aria-labelledby="flow-h" className="cv-block scroll-mt-24">
                <h2 id="flow-h" className={H2} {...reveal()}>
                  <Phrase>ご相談から設置までの進め方</Phrase>
                </h2>
                <p className={LEAD}>{area.name}の住宅では、東京都の助成の手続きを軸に、日程を組み立てます。</p>
                <div className="mt-8 max-w-3xl">
                  <Steps steps={cx.flow} />
                </div>
                <p className="mt-8">
                  <Link href="/flow" className={`inline-flex min-h-11 items-center ${TEXT_LINK}`}>
                    導入までの流れを詳しく見る →
                  </Link>
                </p>
              </section>
            </>
          )}

          {/* ───────── 区の補助金 */}
          <section id="program" aria-labelledby="program-h" className="scroll-mt-24">
            <h2 id="program-h" className={H2}>
              <Phrase>{area.name}の補助金の要点（{w.fiscalYear}）</Phrase>
            </h2>
            <p className={LEAD}>
              制度の名前は「{w.programName}」です。{formatDateJa(verifiedAt)}に、{area.name}の公式ページで確認しました（区のページの更新日は{formatDateJa(w.pageUpdatedAt)}）。
            </p>
            <TableScroll className="mt-6" label={`${area.name}の補助金の一覧`} cards>
              <table className="table-cards w-full min-w-[40rem] border-collapse text-[14px] sm:text-[15px]" style={cardLabels(["金額の決まり方", "上限など", "機器の条件"])}>
                <caption className="sr-only">
                  {area.name}の補助金（{w.fiscalYear}）の対象・金額・上限
                </caption>
                <thead>
                  <tr className="bg-green-600 text-left text-white">
                    <th scope="col" className="w-[10.5rem] border border-green-700 px-3 py-2.5">対象</th>
                    <th scope="col" className="border border-green-700 px-3 py-2.5"><Phrase>金額の決まり方</Phrase></th>
                    <th scope="col" className="border border-green-700 px-3 py-2.5 whitespace-nowrap">上限など</th>
                    <th scope="col" className="border border-green-700 px-3 py-2.5"><Phrase>対象になる機器の条件</Phrase></th>
                  </tr>
                </thead>
                <tbody>
                  {w.items.map((it, i) => (
                    <tr key={it.equipment} className={i % 2 ? "bg-green-50/60" : "bg-white"}>
                      <th scope="row" className="border border-line bg-cream/70 px-3 py-2.5 text-left font-bold text-navy-900"><Phrase>{it.equipment}</Phrase></th>
                      <td className="border border-line px-3 py-2.5">{it.amount}</td>
                      <td className={`border border-line px-3 py-2.5 font-bold text-accent-text ${it.cap.length <= 12 ? "whitespace-nowrap" : "min-w-[14rem]"}`}>{it.cap}</td>
                      <td className="border border-line px-3 py-2.5 text-[13px] text-ink-2">{it.requirement ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>

            <div className="mt-8 grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="border-l-[6px] border-green-500 pl-3 text-[20px] leading-[1.35] font-black text-navy-900"><Phrase>受付の期間</Phrase></h3>
                <DefinitionList className="mt-4" rows={w.schedule.map((s) => ({ term: s.label, description: s.value }))} />
              </div>
              <div>
                <h3 className="border-l-[6px] border-green-500 pl-3 text-[20px] leading-[1.35] font-black text-navy-900"><Phrase>主な条件</Phrase></h3>
                <ul className="mt-4 space-y-2 text-base leading-[1.8] text-ink">
                  {w.conditions.map((x) => (
                    <li key={x} className="flex gap-3">
                      <span className="mt-[7px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white" aria-hidden="true">
                        <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none">
                          <path d="m3 6 2 2 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                      <span>{x}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <Callout tone="important" title="国・東京都の制度との関係" className="mt-8">
              <p>{w.combination}</p>
            </Callout>
            <p className="mt-4 text-[13px] leading-[1.8] text-ink-3">
              出典：
              <a href={w.sources[0].url} target="_blank" rel="noopener noreferrer" className="text-navy-600 underline underline-offset-4 hover:text-accent-text">
                {w.sources[0].name}
              </a>
              （{formatDateJa(verifiedAt)} 確認）。受付の状況や予算の残りは変わります。申請の前に、{area.name}の公式ページで最新の内容をご確認ください。窓口は{w.contact.name}
              {w.contact.tel ? `（${w.contact.tel}）` : ""}です。
            </p>
          </section>

          {/* ───────── 区ごとの違い */}
          <section id="compare" aria-labelledby="compare-h" className="cv-block scroll-mt-24">
            <h2 id="compare-h" className={H2} {...reveal()}>
              <Phrase>葛飾区・周辺の区との違い</Phrase>
            </h2>
            <p className={LEAD}>区の補助金は、区ごとに申請の時期と金額が違います。SOLAR SHIFT が対応している4つの区を並べました。金額は合算せず、区ごとに見てください。</p>
            {w.order && <ApplyOrderFigure only={w.slug} className="mt-6" />}
            <WardCompareTable current={w.slug} className="mt-6" />
            <p className="mt-3 text-[13px] leading-[1.8] text-ink-3">
              ※ {formatDateJa(verifiedAt)}に、各区の公式ページで確認した内容です。条件の詳細と最新の受付状況は、各区の公式ページでご確認ください。葛飾区の制度は
              <Link href="/subsidy/katsushika" className="mx-1 inline-block py-1 text-navy-600 underline underline-offset-4">
                {KATSUSHIKA_SUBSIDY_LINK_LABEL}
              </Link>
              にまとめています。
            </p>
          </section>

          {/* ───────── 東京都の助成 */}
          <section id="tokyo" aria-labelledby="tokyo-h" className="cv-block scroll-mt-24">
            <h2 id="tokyo-h" className={H2} {...reveal()}>
              <Phrase>{area.name}の住宅でも検討できる、東京都の助成</Phrase>
            </h2>
            <p className={LEAD}>
              東京都（クール・ネット東京）の家庭向けの助成は、都内の住宅が対象です。区の制度とは別の制度で、金額は合算しません。条件と申請の順番は、東京都の補助金のページにまとめています。
            </p>
            <BigNumbers
              className="mt-8"
              tone="green"
              items={[
                { subsidy: tokyoSolarExisting, label: "太陽光（既存住宅）", icon: images.iconGSunPanelLeaf },
                { subsidy: tokyoSolarNew, label: "太陽光（新築住宅）", icon: images.iconGHouseYenLeaf },
                { subsidy: tokyoBattery, label: "蓄電池", icon: images.iconGHouseBattery2 },
              ]}
            />
            <SourceNote sources={subsidySources([tokyoSolarExisting, tokyoSolarNew, tokyoBattery])} className="mt-3" />
            <div className="mt-6 flex flex-wrap gap-3">
              <LinkButton href="/subsidy/tokyo" variant="primary">
                東京都の補助金を詳しく見る <ArrowIcon />
              </LinkButton>
              <LinkButton href="/subsidy" variant="ghost">
                区・都・国の制度の整理
              </LinkButton>
            </div>
            <SubsidyDisclaimer className="mt-8" />
          </section>

          {/* ───────── 区の、太陽光の設置率（東京都の調査） */}
          <section id="rate" aria-labelledby="rate-h" className="cv-block scroll-mt-24">
            <h2 id="rate-h" className={H2} {...reveal()}>
              <Phrase>{area.name}で、太陽光パネルがある建物の割合</Phrase>
            </h2>
            <WardSolarStat name={area.name} className="mt-6" />
          </section>

          {/* ───────── 区が知らせている注意 */}
          <section id="caution" aria-labelledby="caution-h" className="cv-block scroll-mt-24">
            <h2 id="caution-h" className={H2} {...reveal()}>
              <Phrase>{area.name}が知らせている注意</Phrase>
            </h2>
            <Callout tone="warn" title={`${area.name}の公式ページにある内容`} className="mt-6 max-w-3xl">
              <ul className="list-disc space-y-2 pl-5 marker:text-orange-600">
                {w.cautions.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Callout>
            <p className="mt-4 max-w-3xl text-base leading-[1.9] text-ink-2">
              業者を選ぶときに確かめる点は、
              <Link href="/area/katsushika#checkpoints" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                業者を選ぶときに確かめること
              </Link>
              にまとめています。
            </p>
          </section>

          {cx && (
            <>
              {/* ───────── 業者として：住まいと水害 */}
              <section id="housing" aria-labelledby="housing-h" className="cv-block scroll-mt-24">
                <h2 id="housing-h" className={H2} {...reveal()}>
                  <Phrase>{area.name}の住まいで、設置のときに気をつけること</Phrase>
                </h2>
                <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-2">
                  {cx.housing.map((h) => (
                    <div key={h.title}>
                      <h3 className="text-[19px] leading-[1.5] font-black text-navy-900"><Phrase>{h.title}</Phrase></h3>
                      <p className="mt-2 text-base leading-[1.9] text-ink">{h.body}</p>
                      {h.sourceUrl && (
                        <p className="mt-2 text-[13px] leading-[1.7] text-ink-3">
                          出典：
                          <a href={h.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-navy-600 underline underline-offset-4 hover:text-accent-text">
                            {h.sourceName}
                          </a>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-8 text-base leading-[1.8] text-ink-2">
                  停電への備えは
                  <Link href="/guide/blackout" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                    停電時の太陽光・蓄電池
                  </Link>
                  、屋根の条件は
                  <Link href="/guide/roof-conditions" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                    太陽光に向く屋根の条件
                  </Link>
                  で解説しています。
                </p>
              </section>

              {/* ───────── 業者として：確かめること */}
              <section id="checkpoints" aria-labelledby="checkpoints-h" className="cv-block scroll-mt-24">
                <h2 id="checkpoints-h" className={H2} {...reveal()}>
                  <Phrase>設置業者を選ぶとき・申請するときに、確かめてほしい{cx.checkpoints.length}つのこと</Phrase>
                </h2>
                <p className={LEAD}>SOLAR SHIFT に限らず、どの業者に頼むときにも役に立つ確認点です。東京都と{area.name}の公式の案内にもとづいています。</p>
                <ol className="mt-6 max-w-3xl divide-y divide-dashed divide-line overflow-hidden rounded-3xl bg-white shadow-card">
                  {cx.checkpoints.map((cp, i) => (
                    <li key={cp.title} className="flex gap-3 px-4 py-4 sm:gap-4 sm:px-5">
                      <span className="mt-[3px] w-7 shrink-0 font-en text-[15px] font-extrabold text-accent-text" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span>
                        <span className="block text-[17px] leading-[1.6] font-bold text-navy-900"><Phrase>{cp.title}</Phrase></span>
                        <span className="mt-1 block text-base leading-[1.85] text-ink-2">{cp.body}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 max-w-3xl text-base leading-[1.8] text-ink-2">
                  見積書の読み方は
                  <Link href="/blog/solar-quote-how-to-read" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                    太陽光の見積書の見方
                  </Link>
                  、東京都の助成の条件は
                  <Link href="/subsidy/tokyo" className={`mx-1 inline-block py-1 ${TEXT_LINK}`}>
                    東京都の補助金
                  </Link>
                  にまとめています。
                </p>
              </section>
            </>
          )}

          {/* ───────── SOLAR SHIFT の対応（補助金のページのとき） */}
          {!cx && (
          <section id="solarshift" aria-labelledby="solarshift-h" className="cv-block scroll-mt-24">
            <h2 id="solarshift-h" className={H2} {...reveal()}>
              <Phrase>{area.name}で、SOLAR SHIFT に相談する場合</Phrase>
            </h2>
            <p className={LEAD}>
              {area.name}は、SOLAR SHIFT の周辺対応エリアです。拠点は{c.address.city}
              {c.address.town}にあります。現地調査とお見積もりは無料です。
            </p>
            <ul className="mt-6 max-w-3xl space-y-3">
              {w.notes.map((x, i) => (
                <li key={x} className="flex gap-3 rounded-2xl bg-beige px-4 py-3 text-base leading-[1.85] text-ink" {...reveal(i * 70)}>
                  <span className="mt-[2px] flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 font-en text-[13px] font-extrabold text-navy-900" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{x}</span>
                </li>
              ))}
            </ul>
            <DefinitionList
              className="mt-8 max-w-3xl"
              rows={[
                { term: "運営会社", description: c.name },
                { term: "拠点", description: c.address.locality },
                { term: "対応内容", description: <ServiceLinksText suffix="の導入と、補助金のご相談" /> },
                { term: "現地調査・お見積もり", description: "無料" },
              ]}
            />
            <div className="mt-6 flex flex-wrap gap-3">
              <LinkButton href="/contact" variant="accent">
                無料相談・お見積もりを依頼する <ArrowIcon />
              </LinkButton>
              <LinkButton href="/flow" variant="secondary">
                導入の流れを見る
              </LinkButton>
            </div>
          </section>
          )}

          {/* ───────── この区の施工事例（補助金のページのとき。業者の案内では、上に出している） */}
          {!cx && cityWorks.length > 0 && (
            <section id="works" aria-labelledby="works-h" className="cv-block scroll-mt-24">
              <h2 id="works-h" className={H2} {...reveal()}>
                <Phrase>{area.name}の施工事例</Phrase>
              </h2>
              <p className={LEAD}>掲載の許可をいただいた事例です。お名前はイニシャル、地域は市区までの掲載です。</p>
              <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {cityWorks.map((x, i) => (
                  <li key={x.slug} {...reveal(i * 90)}>
                    <WorksCard work={x} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ───────── FAQ */}
          <section id="faq" aria-labelledby="faq-h" className="cv-block scroll-mt-24">
            <h2 id="faq-h" className={H2} {...reveal()}>
              <Phrase>{cx ? `${area.name}でのご相談と補助金について、よくある質問` : `${area.name}の補助金について、よくある質問`}</Phrase>
            </h2>
            <FaqSection items={cx ? [...cx.faq, ...w.faq] : w.faq} withSchema className="mt-6" />
          </section>
        </div>

        <div className="mx-auto mt-14 max-w-5xl">
          <SourceList sources={allSources} />
          <div className="mt-8">
            <AuthorBox />
          </div>
          <nav className="mt-10" aria-label="関連ページ">
            <h2 className="border-l-[6px] border-green-500 pl-3 text-[20px] leading-[1.35] font-black text-navy-900"><Phrase>あわせて読みたい</Phrase></h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ...others.map((a) => ({ href: `/area/${a.slug}`, label: areaPageLabel(a), description: contractorFor(a.slug) ? "対応の範囲・施工事例・区の制度" : "区の制度と、申請の時期" })),
                { href: "/area/katsushika", label: "葛飾区の太陽光・蓄電池業者", description: "拠点のある区の、対応エリアと相談の進め方" },
                { href: "/simulation", label: "補助金シミュレーション", description: "葛飾区と東京都の助成額を試算する" },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="group flex h-full min-h-14 items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-card transition-transform duration-200 hover:-translate-y-0.5 hover:border-orange-400">
                    <span className="flex-1">
                      <span className="block text-base font-bold text-navy-900"><Phrase>{l.label}</Phrase></span>
                      <span className="mt-0.5 block text-[13px] leading-[1.6] text-ink-2">{l.description}</span>
                    </span>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cream text-navy-900">
                      <ArrowIcon />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </Container>

      <CtaSection
        title={cx ? `${area.name}の住まいのこと、まずはお聞かせください。` : `${area.name}の補助金と、東京都の助成。申請の順番から整理します。`}
        body={
          cx
            ? `拠点は${c.address.city}${c.address.town}です。屋根と電気の使い方、浸水の想定を伺い、東京都の助成と区の上乗せの条件を整理したうえでご提案します。現地調査・お見積もりは無料です。`
            : `${area.name}の制度は、葛飾区とは申請の時期が違います。住宅の条件と導入する設備を伺い、使える制度と手続きの順番を整理してお伝えします。現地調査・お見積もりは無料です。`
        }
      />

      <JsonLd
        data={graph(
          webPageSchema({
            path,
            mainEntity: "service",
            name: pageTitle,
            description: pageDescription,
            dateModified: updatedAt,
            lastReviewed: verifiedAt,
            sources: allSources.map((s) => ({ name: s.name, url: s.url })),
          }),
          serviceSchema({ path, areaNames: [area.name], name: `${area.name}の太陽光発電・蓄電池の導入`, description: pageDescription, serviceType: "住宅用太陽光発電・家庭用蓄電池の導入" }),
          // 区の制度のメニュー（区の公式ページで確かめた内容だけ）
          ...w.items.map((it, i) =>
            wardIncentiveSchema({
              pagePath: path,
              key: `incentive-${i + 1}`,
              programName: w.programName,
              itemName: it.equipment,
              description: `${it.amount}（${it.cap}）`,
              wardName: area.name,
              wikidata: area.wikidata,
              sourceUrl: w.sources[0].url,
            }),
          ),
        )}
      />
    </>
  );
}
