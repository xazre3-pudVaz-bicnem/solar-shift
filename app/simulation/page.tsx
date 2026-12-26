import { getPostsForPillar } from "@/lib/blog";
import { RelatedArticles } from "@/components/blog/RelatedArticles";
import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, formatDateJa } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { katsushikaProgram, tokyoSolarProgram, tokyoBatteryProgram, KATSUSHIKA_SUBSIDY_LINK_LABEL, SUBSIDY_INFO_DATE, todayJst } from "@/data/subsidies";
import { KATSUSHIKA_PRE_CONSULTATION_WEEKS, KATSUSHIKA_REPLY_WEEKS, KATSUSHIKA_REPORT_DEADLINE } from "@/data/subsidies/katsushika-details";
import { faqsByIds } from "@/data/faq";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubsidyCalculator } from "@/components/subsidy/SubsidyCalculator";
import { SubsidyDisclaimer } from "@/components/ui/Disclaimer";
import { LastUpdated } from "@/components/ui/LastUpdated";
import { SourceList } from "@/components/ui/SourceList";
import { FaqSection } from "@/components/sections/FaqSection";
import { CtaSection } from "@/components/sections/CtaSection";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, webApplicationSchema, webPageSchema } from "@/lib/schema";
import { images } from "@/data/images";
import { routeUpdatedAt } from "@/lib/routes";
import { Phrase } from "@/components/ui/Phrase";

const PATH = "/simulation";

export const metadata: Metadata = buildMetadata({
  title: "東京都の蓄電池・太陽光 補助金シミュレーション｜葛飾区の助成額も試算",
  // 説明文も、検索されている語を前半に置く（全角80〜110字）。金額は data/subsidies の値と同じ
  description: `東京都の蓄電池・太陽光の補助金シミュレーション。蓄電池は1kWhあたり10万円、太陽光は既存住宅で1kWあたり最大15万円。容量を選ぶと、東京都と葛飾区の助成額を制度ごとに分けて試算します。`,
  path: PATH,
  keywords: ["東京都 蓄電池 補助金 シミュレーション", "東京都 太陽光 補助金 シミュレーション", "太陽光 補助金 シミュレーション", "蓄電池 補助金 計算", "葛飾区 太陽光 補助金 いくら"],
});

export default async function SimulationPage() {
  const tb = tokyoBatteryProgram.menus[0];
  // 3つの制度の年度が同じときだけ「いずれも○年度」と書く
  const programYears = [...new Set([katsushikaProgram, tokyoSolarProgram, tokyoBatteryProgram].map((p) => p.fiscalYear))];
  const crumbs = [
    { name: "ホーム", href: "/" },
    { name: "補助金シミュレーター", href: PATH },
  ];
  const faqItems = faqsByIds(["simulation-tokyo-other", "subsidy-combination", "subsidy-pre-consultation", "subsidy-tokyo-battery-sii", "subsidy-guarantee"]);
  // 計算の例を扱った記事を先に出す
  const posts = await getPostsForPillar(["katsushika-subsidy", "tokyo-subsidy"], 3, { path: PATH, prefer: ["solar-5kw-subsidy-how-much", "katsushika-solar-battery-together-subsidy"] });

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        eyebrow="いくら補助される？"
        title={
          <>
            東京都の蓄電池・太陽光 補助金シミュレーション
            <span className="mt-1 block text-[0.62em] leading-[1.5] text-ink-2">葛飾区の助成額も、条件を選んで試算</span>
          </>
        }
        lead={`東京都の蓄電池・太陽光の補助金を、容量と住宅の区分を選ぶだけで試算できます。東京都の蓄電池は1kWhあたり${tb.amount.split("（")[0].replace("/kWh", "")}、太陽光は既存住宅で1kWあたり最大15万円です。葛飾区にお住まいなら、区の助成額も「制度名・計算式・想定額・上限・注意事項」に分けて表示します。区と都は合算しません。`}
        image={images.peopleWomanThink}
      >
        <LastUpdated updatedAt={routeUpdatedAt(PATH)} publishedAt={siteConfig.publishedAt} showPublished verifiedAt={SUBSIDY_INFO_DATE} className="mt-5" />
      </PageHeader>

      <Container className="py-10 sm:py-14">
        <SubsidyCalculator
          infoDate={SUBSIDY_INFO_DATE}
          today={todayJst()}
          timing={{
            fiscalYear: katsushikaProgram.fiscalYear.split("（")[0],
            preConsultationWeeks: KATSUSHIKA_PRE_CONSULTATION_WEEKS,
            applyEnd: katsushikaProgram.menus[0].applicationEnd ?? "",
            replyWeeks: KATSUSHIKA_REPLY_WEEKS,
            reportDeadline: KATSUSHIKA_REPORT_DEADLINE.replace(/\D+/g, "-").replace(/-$/, ""),
          }}
        />

        <div className="mt-12 rounded-3xl bg-beige p-6 text-[14px] leading-[1.9] text-ink-2">
          <p className="text-[15px] font-bold text-navy-900"><Phrase>この試算の前提</Phrase></p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {/* 対象の制度を名前で示す（2026-12-14 の改善指示書 P1-2）。名前と年度は data/subsidies の値 */}
            <li>
              計算する制度：{katsushikaProgram.issuer}「{katsushikaProgram.programName}」、東京都「{tokyoSolarProgram.programName}」「{tokyoBatteryProgram.programName}」
              {programYears.length === 1 && `（いずれも${programYears[0]}）`}。国の制度は参考として表示し、自動計算の対象外です。
            </li>
            <li>金額は {formatDateJa(SUBSIDY_INFO_DATE)} 時点の公式情報（下記出典）をもとに、制度のルールをそのまま計算した概算です。</li>
            <li>葛飾区の蓄電池（対象経費の1/4）とV2H（本体価格の1/3）は、経費を入力しない場合は上限額で表示します。</li>
            <li>東京都の助成は助成対象経費（税抜）が上限です。DR実証参加による加算、機能性PV認定の上乗せ、陸屋根の架台・防水工事の追加助成は含んでいません。</li>
            <li>葛飾区の助成は国や都の制度と併用できますが、補助金の合計は助成対象経費が上限です。見積もりの金額によって合計が変わるため、区と都は合算せず別々に表示しています。</li>
            <li>
              <strong>実際の対象可否・助成額は、住宅条件、機器、申請時期等で異なります。</strong>交付を保証するものではありません。
            </li>
          </ul>
          <p className="mt-3">
            制度の詳細は<Link href="/subsidy/katsushika" className="mx-1 text-navy-600 underline underline-offset-4">{KATSUSHIKA_SUBSIDY_LINK_LABEL}</Link>・<Link href="/subsidy/tokyo" className="mx-1 text-navy-600 underline underline-offset-4">東京都の補助金</Link>のページをご覧ください。
          </p>
        </div>

        <section className="cv-block mt-14" aria-labelledby="faq">
          <h2 id="faq" className="border-l-[8px] border-orange-500 pl-3 text-[22px] leading-[1.35] font-black text-navy-900"><Phrase>シミュレーターについてよくある質問</Phrase></h2>
          <FaqSection items={faqItems} withSchema className="mt-5" />
        </section>

        <SubsidyDisclaimer className="mt-10" />
        <SourceList
          sources={[
            { name: katsushikaProgram.sourceName, url: katsushikaProgram.sourceUrl, verifiedAt: katsushikaProgram.lastVerified },
            { name: tokyoSolarProgram.sourceName, url: tokyoSolarProgram.sourceUrl, verifiedAt: tokyoSolarProgram.lastVerified },
            { name: tokyoBatteryProgram.sourceName, url: tokyoBatteryProgram.sourceUrl, verifiedAt: tokyoBatteryProgram.lastVerified },
          ]}
          className="mt-10"
        />
      </Container>

      {posts.length > 0 && (
        <Container className="pb-14">
          <RelatedArticles posts={posts} title="計算の考え方が分かる記事" />
        </Container>
      )}

      <CtaSection
        title="試算結果をもとに、わが家の条件で確かめませんか。"
        body="屋根に載る容量、必要な蓄電池の容量、SII登録機器かどうか。現地調査のうえで、制度ごとの想定助成額を整理した見積もりをお出しします。相談は無料です。"
        secondary={{ href: "/subsidy/katsushika", label: `${KATSUSHIKA_SUBSIDY_LINK_LABEL}を詳しく見る` }}
      />

      <JsonLd
        data={graph(
          webPageSchema({ path: PATH, mainEntity: "app", name: "東京都の蓄電池・太陽光 補助金シミュレーション", description: metadata.description as string, lastReviewed: SUBSIDY_INFO_DATE, dateModified: routeUpdatedAt(PATH) }),
          webApplicationSchema({
            path: PATH,
            name: "東京都の蓄電池・太陽光 補助金シミュレーター",
            description: metadata.description as string,
            features: ["東京都（クール・ネット東京）の太陽光・蓄電池の想定助成額の試算（都内のどの区市町村でも）", "葛飾区（かつしかエコ助成金）の想定助成額の試算", "制度ごとの計算式・上限・注意点の表示（区と都は合算しない）", "国の制度の受付状況の表示"],
          }),
        )}
      />
    </>
  );
}
