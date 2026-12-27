import { combination } from "@/data/subsidies/combination";
import { TableScroll } from "@/components/ui/TableScroll";
import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, formatDateJa } from "@/lib/seo";
import { tokyoSolarProgram, tokyoBatteryProgram, getSubsidy, subsidySources, KATSUSHIKA_SUBSIDY_LINK_LABEL } from "@/data/subsidies";
import { faqsByIds } from "@/data/faq";
import { simulate } from "@/lib/subsidy-calc";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { KeyPoints } from "@/components/ui/KeyPoints";
import { SubsidyProgramSection } from "@/components/subsidy/SubsidyProgramSection";
import { SubsidyDisclaimer } from "@/components/ui/Disclaimer";
import { LastUpdated } from "@/components/ui/LastUpdated";
import { SourceList } from "@/components/ui/SourceList";
import { SourceNote } from "@/components/ui/SourceNote";
import { ChangeLog } from "@/components/subsidy/ChangeLog";
import { changeLogFor } from "@/data/subsidies/changelog";
import { Callout } from "@/components/ui/Callout";
import { FaqSection } from "@/components/sections/FaqSection";
import { CtaSection } from "@/components/sections/CtaSection";
import { INTENT_CTA } from "@/lib/cta";
import { CostQuoteCta } from "@/components/sections/CostQuoteCta";
import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, articleSchema, supervisorReviewSchemas } from "@/lib/schema";
import { RelatedArticles } from "@/components/blog/RelatedArticles";
import { getPostsForPillar } from "@/lib/blog";
import { AuthorBox } from "@/components/blog/AuthorBox";
import { images } from "@/data/images";
import { BigNumbers } from "@/components/subsidy/BigNumbers";
import { StaffTip } from "@/components/ui/StaffTip";
import { reveal } from "@/lib/reveal";
import { routeUpdatedAt } from "@/lib/routes";
import { siteConfig } from "@/lib/site";
import { Phrase } from "@/components/ui/Phrase";
import { STATUS_CHECKS, STATUS_CHECK_VERIFIED_AT, TRANSFER_PERIOD } from "@/data/tokyo-status-check";
import { sources as verified } from "@/data/sources";
import { keepNumbers } from "@/components/ui/keepNumbers";

const PATH = "/subsidy/tokyo";
const S = tokyoSolarProgram;
/** 最終更新日：このページの内容を直した日（lib/routes.ts）。公式情報を確かめた日（S.lastVerified）は「確認日」として別に出す */
const UPDATED = routeUpdatedAt(PATH);
const B = tokyoBatteryProgram;

export const metadata: Metadata = buildMetadata({
  title: "東京都の太陽光・蓄電池補助金2026｜15万円/kW・10万円/kWhの条件",
  description:
    `東京都の太陽光・蓄電池の補助金（クール・ネット東京の令和8年度 家庭向け助成）。既存3.75kW以下15万円/kW上限45万円、新築3.6kW以下12万円/kW、蓄電池10万円/kWh、2026年10月からのSII登録要件。${formatDateJa(S.lastVerified)}時点。`,
  path: PATH,
  keywords: ["東京都 太陽光 補助金", "東京 太陽光 補助金", "東京都 蓄電池 補助金", "クール・ネット東京 太陽光", "東京都 太陽光 助成 2026"],
  type: "article",
  modifiedTime: UPDATED,
});

export default async function TokyoSubsidyPage() {
  const crumbs = [
    { name: "ホーム", href: "/" },
    { name: "補助金", href: "/subsidy" },
    { name: "東京都の太陽光・蓄電池補助金", href: PATH },
  ];
  const ex = getSubsidy("tokyo-solar-existing")!;
  const nw = getSubsidy("tokyo-solar-new")!;
  const bt = getSubsidy("tokyo-battery")!;
  const solarExamples = [3, 3.75, 4, 5, 7].map((kw) => ({
    kw,
    existing: simulate({ area: "katsushika", housing: "existing", solarKw: kw, batteryKwh: 0, v2h: false, hems: false }).areas.find((a) => a.area === "tokyo")!.lines[0],
    newBuild: simulate({ area: "katsushika", housing: "new", solarKw: kw, batteryKwh: 0, v2h: false, hems: false }).areas.find((a) => a.area === "tokyo")!.lines[0],
  }));
  const batteryExamples = [5, 7, 10, 12, 15].map((kwh) => ({
    kwh,
    line: simulate({ area: "katsushika", housing: "existing", solarKw: 0, batteryKwh: kwh, v2h: false, hems: false }).areas.find((a) => a.area === "tokyo")!.lines[0],
  }));
  const faqItems = faqsByIds(["subsidy-tokyo-overview", "subsidy-tokyo-battery-sii", "subsidy-combination", "subsidy-guarantee"]);
  const posts = await getPostsForPillar(["tokyo-subsidy"], 3, { path: PATH });

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        eyebrow={`東京都｜${S.fiscalYear}`}
        title={<>東京都の太陽光・蓄電池補助金<span className="block text-[0.7em] text-ink-2">クール・ネット東京の家庭向け助成（太陽光・蓄電池）</span></>}
        lead="東京都は、都内の住宅に太陽光発電や蓄電池を設置する費用の一部を助成しています。既存住宅と新築住宅で太陽光の単価が異なり、蓄電池は容量あたりの助成です。2026年10月1日以降の蓄電池の事前申込は、SII登録機器に限られます。"
        image={images.peopleStaffPoint2}
      >
        <LastUpdated updatedAt={UPDATED} publishedAt={siteConfig.publishedAt} showPublished verifiedAt={S.lastVerified} className="mt-5" />
      </PageHeader>

      <Container className="py-10 sm:py-14">
        <KeyPoints
          conclusion={`東京都の家庭向け助成は、${formatDateJa(S.lastVerified)}時点の公式情報で、太陽光が既存住宅${ex.amount}（${ex.maxAmount}）、新築住宅${nw.amount}（${nw.maxAmount}）、蓄電池が${bt.amount}（${bt.maxAmount}）です。いずれも事前申込が必要で、助成対象経費（税抜）が上限になります。`}
          points={[
            `対象者：都内の住宅に新規設置する個人等（蓄電池は機器の所有者）`,
            `太陽光：既存住宅は3.75kWを境に15万円/kW→12万円/kW、新築住宅は3.6kWを境に12万円/kW→10万円/kW（区分は容量全体に適用）`,
            `蓄電池：10万円/kWh。DR実証に参加しない場合は原則上限120万円/戸。DR参加で加算や上限の扱いが変わる`,
            `申請時期：事前申込2026年5月29日開始、交付申請兼実績報告2026年6月30日〜（太陽光は2029年3月30日まで）`,
            `注意点：2026年10月1日以降に事前申込する蓄電池はSII登録機器に限定。都・公社の同種助成との重複受給は不可`,
          ]}
        />

        <section className="cv-block mt-12" aria-labelledby="numbers">
          <h2 id="numbers" className="text-center text-[24px] font-black text-navy-900 sm:text-[30px]" {...reveal()}>
            <Phrase>東京都の助成は<span className="marker">この3つ</span>が柱
            <span className="mt-1 block text-[14px] font-bold text-ink-2">{S.fiscalYear}・{formatDateJa(S.lastVerified)}時点</span></Phrase>
          </h2>
          <BigNumbers
            className="mt-8"
            tone="green"
            items={[
              { subsidy: ex, label: "太陽光（既存住宅）", icon: images.iconGSunPanelLeaf },
              { subsidy: nw, label: "太陽光（新築住宅）", icon: images.iconGHouseYenLeaf },
              { subsidy: bt, label: "蓄電池", icon: images.iconGHouseBattery2 },
            ]}
          />
          <SourceNote sources={subsidySources([ex, nw, bt])} className="mt-4 text-center" />
          <StaffTip className="mx-auto mt-8 max-w-3xl" title="2026年10月から変わった点" image={images.poseIdea} tone="orange">
            蓄電池は、2026年10月1日以降に事前申込をする場合、<strong className="marker">SII登録機器に限る</strong>という要件が加わりました。機種を決める前に、型番が登録済みかを確認しましょう。
          </StaffTip>
        </section>

        <section className="cv-block mt-14" aria-labelledby="solar-ex">
          <h2 id="solar-ex" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>太陽光：容量別の想定助成額（既存・新築）</Phrase></h2>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            容量区分の単価は容量全体に適用されます。たとえば既存住宅の4kWは「4kW × 12万円」で、3.75kWまでを15万円で計算するわけではありません。この表は制度のルールをそのまま計算した概算です。
          </p>
          <TableScroll className="mt-6" label="太陽光：容量別の想定助成額" cards>
            <table className="w-full border-collapse text-[14px] sm:min-w-[36rem]">
              <thead>
                <tr className="bg-green-600 text-left text-white">
                  <th className="border border-green-700 px-1.5 py-2.5 min-[360px]:px-3 whitespace-nowrap">容量</th>
                  <th className="border border-green-700 px-1.5 py-2.5 min-[360px]:px-3"><Phrase>既存住宅の想定額</Phrase></th>
                  <th className="border border-green-700 px-1.5 py-2.5 min-[360px]:px-3"><Phrase>新築住宅の想定額</Phrase></th>
                </tr>
              </thead>
              <tbody>
                {solarExamples.map((e, i) => (
                  <tr key={e.kw} className={i % 2 ? "bg-paper-2" : "bg-white"}>
                    <th scope="row" className="border border-line bg-cream/70 px-1.5 py-2.5 min-[360px]:px-3 text-left font-bold whitespace-nowrap text-navy-900">{e.kw}kW</th>
                    <td className="border border-line px-1.5 py-2.5 min-[360px]:px-3">
                      <span className="font-bold text-navy-900">{e.existing.amount?.toLocaleString("ja-JP")}円</span>
                      <span className="ml-2 block text-[12px] text-ink-3 sm:inline">{keepNumbers(e.existing.formula)}</span>
                    </td>
                    <td className="border border-line px-1.5 py-2.5 min-[360px]:px-3">
                      <span className="font-bold text-navy-900">{e.newBuild.amount?.toLocaleString("ja-JP")}円</span>
                      <span className="ml-2 block text-[12px] text-ink-3 sm:inline">{keepNumbers(e.newBuild.formula)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          <SourceNote sources={subsidySources([S])} className="mt-2.5" />
          <p className="mt-2 text-[13px] text-ink-3">助成対象経費（税抜）が上限になります。機能性PV認定による上乗せ、リフォーム瑕疵保険加入時の加算、陸屋根の架台・防水工事への追加助成は含んでいません。</p>
        </section>

        <section className="cv-block mt-16" aria-labelledby="battery-ex">
          <h2 id="battery-ex" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>蓄電池：容量別の想定助成額</Phrase></h2>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            蓄電容量 × 10万円で計算します。DR実証に参加しない場合は原則上限120万円/戸で、助成対象経費（税抜）が上限です。実際の費用がこれを下回る場合は費用が上限になります。
          </p>
          <TableScroll className="mt-6" label="蓄電池：容量別の想定助成額" cards>
            <table className="w-full border-collapse text-[14px] sm:min-w-[30rem]">
              <thead>
                <tr className="bg-green-600 text-left text-white">
                  <th className="border border-green-700 px-1.5 py-2.5 min-[360px]:px-3 whitespace-nowrap">蓄電容量</th>
                  <th className="border border-green-700 px-1.5 py-2.5 min-[360px]:px-3 whitespace-nowrap">計算式</th>
                  <th className="border border-green-700 px-1.5 py-2.5 min-[360px]:px-3"><Phrase>想定額（DR不参加）</Phrase></th>
                </tr>
              </thead>
              <tbody>
                {batteryExamples.map((e, i) => (
                  <tr key={e.kwh} className={i % 2 ? "bg-paper-2" : "bg-white"}>
                    <th scope="row" className="border border-line bg-cream/70 px-1.5 py-2.5 min-[360px]:px-3 text-left font-bold whitespace-nowrap text-navy-900">{e.kwh}kWh</th>
                    <td className="border border-line px-1.5 py-2.5 min-[360px]:px-3 text-[13px] text-ink-2">{keepNumbers(e.line.formula)}</td>
                    <td className="border border-line px-1.5 py-2.5 min-[360px]:px-3 font-bold text-navy-900">
                      {e.line.amount?.toLocaleString("ja-JP")}円{e.line.capped && <span className="ml-1 text-[11px] font-normal text-ink-3">（上限適用）</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          <SourceNote sources={subsidySources([B])} className="mt-2.5" />
          <Callout tone="warn" title="2026年10月1日以降の事前申込は、SII登録機器に限定" className="mt-6">
            東京都の公式案内には「令和8年10月1日以降に事前申込をする場合においては、補助対象機器としてSIIが登録している機器に限る」と記載されています。検討中の蓄電池が登録済みかどうか、型番でメーカー・施工店に確認し、SIIの登録一覧でも確かめてから事前申込を行ってください。
          </Callout>
          {/* 想定額の表を見たところで、見積もりの依頼へ（GA4 の link_location は subsidy） */}
          <CostQuoteCta
            className="mt-10 max-w-3xl"
            location="subsidy"
            title="都と区の申請の順番を、見積もりと一緒に"
            note="東京都と葛飾区の助成は、窓口も手続きも別です。SOLAR SHIFT は、制度の整理・申請スケジュールの逆算・必要書類の準備をサポートします。現地調査・お見積もりは無料です。相見積もりの1社としても、お気軽にご依頼ください。"
          />
        </section>

        <section className="cv-block cv-tall mt-16" aria-labelledby="solar-detail">
          <h2 id="solar-detail" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>太陽光：制度の詳細</Phrase></h2>
          <div className="mt-6">
            <SubsidyProgramSection program={S} headingLevel="h3" />
          </div>
        </section>

        <section className="cv-block cv-tall mt-16" aria-labelledby="battery-detail">
          <h2 id="battery-detail" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>蓄電池：制度の詳細</Phrase></h2>
          <div className="mt-6">
            <SubsidyProgramSection program={B} headingLevel="h3" />
          </div>
        </section>

        <section className="cv-block mt-16" aria-labelledby="status">
          <h2 id="status" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>申請の状況を、自分で調べる</Phrase></h2>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            審査の状況は、クール・ネット東京の「誰でも確認画面」に、事前申込受付番号を入れると分かります。番号の問い合わせには答えていないので、申請を業者に任せた方は、業者に番号を聞いておきます。
          </p>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {STATUS_CHECKS.map((c) => (
              <li key={c.id} className="rounded-2xl border border-line bg-white px-5 py-4 shadow-card">
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-base font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text">
                  <Phrase>{c.label}の誰でも確認画面（令和8年度）</Phrase>
                </a>
                <p className="text-[14px] leading-[1.8] text-ink-2">
                  番号の例：{c.numberExample}
                  <br />
                  交付申請兼実績報告の受付から交付決定まで、{c.reviewPeriod}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-4 max-w-3xl text-[14px] leading-[1.8] text-ink-2">
            期間は、書類に不備が無いときの目安です。太陽光の場合、交付決定の後、振込の完了までが{TRANSFER_PERIOD}です。業者に任せるときに確かめることは、
            <Link href="/guide/contract-trouble" className="mx-1 font-bold text-navy-600 underline underline-offset-4">
              補助金と契約のトラブルを防ぐ確認
            </Link>
            にまとめています。
          </p>
          <SourceNote
            className="mt-2.5"
            sources={[verified.tokyoSolarPage, verified.tokyoBatteryPage, verified.tokyoSolarHandbook].map((s) => ({ ...s, verifiedAt: STATUS_CHECK_VERIFIED_AT }))}
          />
        </section>

        <section className="cv-block mt-16" aria-labelledby="with-katsushika">
          <h2 id="with-katsushika" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>葛飾区の助成との関係</Phrase></h2>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            {combination.tokyo}{combination.short}{combination.order}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <LinkButton href="/subsidy/katsushika" variant="secondary">{KATSUSHIKA_SUBSIDY_LINK_LABEL}を見る <ArrowIcon /></LinkButton>
            <LinkButton href="/simulation" variant="ghost">東京都の蓄電池・太陽光の補助金を試算する <ArrowIcon /></LinkButton>
          </div>
        </section>

        <section className="cv-block mt-16" aria-labelledby="faq">
          <h2 id="faq" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>東京都の補助金についてよくある質問</Phrase></h2>
          <FaqSection items={faqItems} withSchema className="mt-6" />
        </section>

        <ChangeLog entries={changeLogFor(["tokyo"])} className="mt-12" />
        <SubsidyDisclaimer className="mt-8" dateOverride={S.lastVerified} />
        <SourceList
          sources={[
            { name: S.sourceName, url: S.sourceUrl, verifiedAt: S.lastVerified },
            { name: B.sourceName, url: B.sourceUrl, verifiedAt: B.lastVerified },
            { name: "クール・ネット東京 補助金・助成金一覧", url: "https://www.tokyo-co2down.jp/subsidy/", verifiedAt: S.lastVerified },
          ]}
          className="mt-10"
        />
        <div className="mt-10">
          <AuthorBox />
        </div>
        <nav className="mt-10 grid gap-3 sm:grid-cols-3" aria-label="関連ページ">
          {[
            { href: "/battery", label: "家庭用蓄電池について" },
            { href: "/guide/battery-cost", label: "蓄電池の費用の考え方" },
            { href: "/subsidy/national", label: "国の補助制度" },
            { href: "/guide/tokyo-solar-mandate", label: "東京都の太陽光パネル設置義務化" },
            { href: "/guide/zero-yen-solar", label: "初期費用ゼロの助成と0円ソーラー" },
            { href: "/guide/solar-tax", label: "補助金・売電収入と税金" },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="rounded-2xl border border-line bg-white px-4 py-3 text-[14px] font-bold text-navy-900 shadow-card transition-transform duration-200 hover:-translate-y-0.5 hover:border-orange-400">
              <Phrase>{l.label} →</Phrase>
            </Link>
          ))}
        </nav>
      </Container>

      {posts.length > 0 && (
        <Container className="pb-14">
          <RelatedArticles posts={posts} title="東京都の補助金に関する記事" />
        </Container>
      )}

      <CtaSection
        title="SII登録機器の確認から事前申込まで、順番を整理します。"
        body="東京都の助成は機器の登録要件と事前申込のタイミングが重要です。葛飾区の制度とあわせて、申請スケジュールを組み立てます。相談・見積もりは無料です。"
        primary={INTENT_CTA.subsidy}
      />

      <JsonLd data={graph(...supervisorReviewSchemas({ path: PATH, lastReviewed: S.lastVerified }), articleSchema({ path: PATH, title: "東京都の太陽光・蓄電池補助金（令和8年度）", description: metadata.description as string, datePublished: "2026-10-01", dateModified: UPDATED, section: "補助金", sources: [tokyoSolarProgram, tokyoBatteryProgram].map((p) => ({ name: p.sourceName, url: p.sourceUrl })) }))} />
    </>
  );
}
