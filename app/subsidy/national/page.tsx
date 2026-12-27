import { getPostsForPillar } from "@/lib/blog";
import { RelatedArticles } from "@/components/blog/RelatedArticles";
import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, formatDateJa } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { nationalPrograms, nationalCurrentPrograms, nationalNextProgram, getSubsidy, statusLabel, statusOn, subsidySources, KATSUSHIKA_SUBSIDY_LINK_LABEL, NATIONAL_NEXT_RATE, SUBSIDY_INFO_DATE } from "@/data/subsidies";
import { KATSUSHIKA_PRE_CONSULTATION_WEEKS, katsushikaNextFiscalYear } from "@/data/subsidies/katsushika-details";
import { sources as verified } from "@/data/sources";
import { TOKYO_DR_ADDON } from "@/data/subsidies/tokyo";
import { reveal } from "@/lib/reveal";
import { faqsByIds } from "@/data/faq";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { KeyPoints } from "@/components/ui/KeyPoints";
import { SubsidyProgramSection } from "@/components/subsidy/SubsidyProgramSection";
import { SubsidyDisclaimer } from "@/components/ui/Disclaimer";
import { LastUpdated } from "@/components/ui/LastUpdated";
import { ChangeLog } from "@/components/subsidy/ChangeLog";
import { changeLogFor } from "@/data/subsidies/changelog";
import { SourceList } from "@/components/ui/SourceList";
import { Callout } from "@/components/ui/Callout";
import { SourceNote } from "@/components/ui/SourceNote";
import { FaqSection } from "@/components/sections/FaqSection";
import { CtaSection } from "@/components/sections/CtaSection";
import { INTENT_CTA } from "@/lib/cta";
import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, articleSchema, supervisorReviewSchemas } from "@/lib/schema";
import { AuthorBox } from "@/components/blog/AuthorBox";
import { images } from "@/data/images";
import { StaffTip } from "@/components/ui/StaffTip";
import { routeUpdatedAt } from "@/lib/routes";
import { Phrase } from "@/components/ui/Phrase";

const PATH = "/subsidy/national";
/** 国の制度を公式ページで確かめた日（data/subsidies/national.ts） */
const VERIFIED = nationalPrograms[0].lastVerified;

export const metadata: Metadata = buildMetadata({
  title: "国の太陽光・蓄電池補助金2026｜DR補助金・CEV補助金の現状",
  description: `国の家庭用蓄電池の補助金は、2026年度のDR補助金が5月29日に公募終了。2027年度は、補助率${NATIONAL_NEXT_RATE}の事業が予算案に入りました（契約・発注は交付決定の後）。V2HのCEV補助金、みらいエコ住宅2026の状況も、${formatDateJa(VERIFIED)}時点で整理。`,
  path: PATH,
  keywords: ["太陽光 補助金 国 2026", "蓄電池 補助金 国", "DR補助金 2026", "CEV補助金 V2H", "みらいエコ住宅2026 蓄電池", "蓄電池 補助金 2027 国"],
  type: "article",
  modifiedTime: routeUpdatedAt(PATH),
});

export default async function NationalSubsidyPage() {
  const crumbs = [
    { name: "ホーム", href: "/" },
    { name: "補助金", href: "/subsidy" },
    { name: "国の太陽光・蓄電池関連補助制度", href: PATH },
  ];
  const faqItems = faqsByIds(["subsidy-national", "subsidy-national-2027", "subsidy-guarantee"]);
  const date = formatDateJa(VERIFIED);
  /** 区と都の制度を確かめた日（国の制度を確かめた日とは別） */
  const localDate = formatDateJa(SUBSIDY_INFO_DATE);
  const next = nationalNextProgram.menus[0];
  const katsushikaBattery = getSubsidy("katsushika-battery")!;
  const posts = await getPostsForPillar(["v2h", "battery"], 3, { path: PATH, prefer: ["v2h-subsidy-katsushika-2026"] });
  const dr = getSubsidy("national-dr-battery")!;
  const tokyoBattery = getSubsidy("tokyo-battery")!;

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        eyebrow="国の補助制度"
        title={<>国の太陽光・蓄電池関連補助制度<span className="block text-[0.7em] text-ink-2">DR補助金（DR家庭用蓄電池事業）・CEV補助金（V2H）・みらいエコ住宅2026</span></>}
        lead={`国の補助金は、年度の途中で受付が終わることがあります。2026年度は、家庭用蓄電池向けの「DR補助金」（正式な名前は、DR家庭用蓄電池事業）が、5月29日に予算に達して公募を終了しました。2027年度は、補助率${NATIONAL_NEXT_RATE}の新しい事業が国の予算案に入っています。このページでは、家庭の太陽光・蓄電池・V2Hに関係する国の制度の「今の状況」を整理します。`}
        image={images.peopleStaffWoman}
      >
        <LastUpdated updatedAt={routeUpdatedAt(PATH)} publishedAt={siteConfig.publishedAt} showPublished verifiedAt={VERIFIED} className="mt-5" />
      </PageHeader>

      <Container className="py-10 sm:py-14">
        <KeyPoints
          conclusion={`${date}時点で、家庭用蓄電池向けの国の補助金「DR家庭用蓄電池事業（令和7年度補正）」は2026年5月29日に予算到達で公募終了、V2H向けの「CEV補助金」は2026年8月27日に受付終了しています。2027年度（令和9年度）は、家庭用蓄電池に補助率${NATIONAL_NEXT_RATE}の新しい事業（仮称）が、国の予算案に入っています。国会での予算の成立が前提で、受付の開始日と上限額は発表されていません。`}
          points={[
            `2027年度の家庭用蓄電池の補助（予算案）：補助率${NATIONAL_NEXT_RATE}の予定。契約・発注・支払いは、交付決定の前にはできない`,
            "DR家庭用蓄電池事業：設備費＋工事費の3/10以内、上限60万円。2026年5月29日に受付終了",
            "CEV補助金（V2H充放電設備）：2026年8月27日に受付終了。次回の公募時期・内容は未確定",
            // 期限（2026-12-31）の翌日から、終わった制度の文に替わる
            statusOn(getSubsidy("national-mirai-eco-battery")!) === "open"
              ? "みらいエコ住宅2026：リフォームで蓄電池96,000円/戸。交付申請は遅くとも2026年12月31日まで（工事の完了後に提出。予約は2026年11月16日で期限切れ。予算の上限に達したら、その時点で終了）。太陽光は対象外。登録事業者経由、必須工事との組み合わせ条件あり"
              : "みらいエコ住宅2026：リフォームで蓄電池96,000円/戸の制度。2026年12月31日で交付申請の受付が終了。太陽光は対象外だった",
            "国の制度が使えない期間でも、葛飾区・東京都の助成は申請できる（受付状況は各公式サイトで要確認）",
          ]}
        />

        <StaffTip className="mx-auto mt-8 max-w-3xl" title="考え方のコツ" image={images.poseThink} tone="orange">
          国の補助金は<strong className="marker">「申請できれば上乗せ」</strong>と考え、いま受付中の区・都の制度を軸に計画するのがおすすめです。
        </StaffTip>

        <Callout tone="info" title="国の補助金は「今、申請できるか」で考える" className="mt-10">
          国の制度は、公募期間の途中で受付が終わることがあります。2026年度のDR家庭用蓄電池事業は、交付申請額の合計が予算に達したため、当初の予定より早く公募を終了しました。国の制度を前提に資金計画を組むのではなく、「申請できれば上乗せ」と位置づけ、区・都の制度を軸に考えることをおすすめします。2027年度の補助は、契約のあとから足すことはできない見込みです。上乗せを考える方は、契約の前に、下の「いま進めるか、2027年度の発表を待つか」をご覧ください。
        </Callout>

        {/* ───────── 2027年度（予算案の段階。data/subsidies/national.ts の nationalNextProgram） */}
        <section id="next-2027" className="mt-14 scroll-mt-24" aria-labelledby="next-2027-h">
          <h2 id="next-2027-h" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900" {...reveal()}>
            <Phrase>2027年度の国の予算案に、家庭用蓄電池の補助が入りました</Phrase>
          </h2>
          <p className="mt-3 max-w-3xl text-base leading-[1.9] text-ink-2">
            2026年12月25日に、2027年度（令和9年度）の国の予算案が閣議決定されました。その中に、家庭用蓄電池の導入を支援する事業があります。予算案の段階なので、国会で予算が成立することが前提で、内容は変わることがあります。
          </p>
          <dl className="mt-6 overflow-hidden rounded-3xl border-2 border-[#e9dfcd] bg-white shadow-card" {...reveal()}>
            {[
              { term: "事業の名前", value: next.programName },
              { term: "補助の対象", value: next.target },
              { term: "補助の割合", value: next.amount, strong: true },
              { term: "申請のしかた", value: "窓や給湯器などの住宅の省エネ化の補助とは、別の申請が必要" },
              { term: "契約の時期", value: "契約・発注・支払いは、交付決定の前にはできない", strong: true },
              { term: "まだ分からないこと", value: "上限額、対象の機器、受付の開始日（" + formatDateJa(next.lastVerified) + "の時点で未発表）" },
            ].map((r, i) => (
              <div key={r.term} className={`grid gap-1 px-5 py-3.5 sm:grid-cols-[11rem_1fr] sm:gap-4 sm:px-6 ${i > 0 ? "border-t border-line" : ""}`}>
                <dt className="text-[14px] font-bold text-ink-2"><Phrase>{r.term}</Phrase></dt>
                <dd className={`text-base leading-[1.8] ${r.strong ? "font-bold text-accent-text" : "text-ink"}`}>{r.value}</dd>
              </div>
            ))}
          </dl>
          <SourceNote sources={[...subsidySources([next]), verified.mlitPress2027]} className="mt-2.5" />

          <h3 className="mt-10 text-[20px] leading-[1.45] font-black text-navy-900"><Phrase>いま進めるか、2027年度の発表を待つか</Phrase></h3>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            国の2027年度の補助は、契約や発注を先に済ませた蓄電池では使えない見込みです。どちらの制度を軸にするかを、契約の前に決めておきます。
          </p>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div className="rounded-3xl border-2 border-green-200 bg-white p-5 shadow-card sm:p-6" {...reveal(0, "left")}>
              <h4 className="text-[18px] leading-[1.45] font-black text-navy-900"><Phrase>葛飾区・東京都の助成で、いま進める</Phrase></h4>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-[1.8] text-ink marker:text-green-600">
                <li>
                  葛飾区は{katsushikaBattery.amount}（{katsushikaBattery.maxAmount}）、東京都は{tokyoBattery.amount.split("（")[0]}。どちらも{localDate}時点で受付中
                </li>
                <li>葛飾区は着工の{KATSUSHIKA_PRE_CONSULTATION_WEEKS}週間前までに事前協議、東京都は事前申込が必要</li>
                <li>国の2027年度の補助は、対象にならない見込み（契約が交付決定より先になるため）</li>
              </ul>
              <SourceNote sources={subsidySources([katsushikaBattery, tokyoBattery])} className="mt-3" />
            </div>
            <div className="rounded-3xl border-2 border-[#e9dfcd] bg-white p-5 shadow-card sm:p-6" {...reveal(120, "right")}>
              <h4 className="text-[18px] leading-[1.45] font-black text-navy-900"><Phrase>国の2027年度の発表を待つ</Phrase></h4>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-[1.8] text-ink marker:text-orange-600">
                <li>交付決定が出るまで、蓄電池の契約・発注・支払いをしない</li>
                <li>受付の開始日が発表されていないので、設置の時期は、発表を見てから決める</li>
                <li>
                  葛飾区・東京都の{katsushikaNextFiscalYear.label}の助成額も、{formatDateJa(katsushikaNextFiscalYear.checkedAt)}に確かめた時点では、公式ページに載っていない
                </li>
              </ul>
            </div>
          </div>
          <p className="mt-5 max-w-3xl text-base leading-[1.9] text-ink-2">
            どちらの場合も、現地調査と見積もりは、契約の前に進められます。設置場所・分電盤・いまの電気の使い方を先に確かめておくと、制度の内容が決まったあとに、機種と日程を選びやすくなります。
          </p>
        </section>

        <div className="mt-16 space-y-16">
          {nationalCurrentPrograms.map((p) => (
            <SubsidyProgramSection key={p.id} program={p} className="cv-block cv-tall" />
          ))}
        </div>

        {/* ───────── 名前の似た2つの制度 */}
        <section className="cv-block mt-16" aria-labelledby="dr-diff">
          <h2 id="dr-diff" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900" {...reveal()}>
            <Phrase>国の「DR補助金」と、東京都の「DR実証の加算」は別の制度</Phrase>
          </h2>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            どちらにも「DR（デマンドレスポンス）」という言葉が付きますが、実施しているところも、金額の決まり方も違います。国のDR補助金の公募が終わっていても、東京都の蓄電池の助成は、別の制度として検討できます。
          </p>
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <div className="rounded-3xl border-2 border-[#e9dfcd] bg-white p-5 shadow-card sm:p-6" {...reveal(0, "left")}>
              <p className="flex">
                <span className="rounded-full bg-navy-900 px-3 py-[2px] text-[12px] font-bold text-white">国</span>
              </p>
              <h3 className="mt-2 text-[19px] leading-[1.45] font-black text-navy-900"><Phrase>DR補助金（{dr.programName}）</Phrase></h3>
              <dl className="mt-3 space-y-2 text-base leading-[1.8] text-ink">
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 font-bold text-ink-2">実施</dt>
                  <dd>経済産業省（執行はSII）</dd>
                </div>
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 font-bold text-ink-2">金額</dt>
                  <dd>
                    {dr.amount}（{dr.maxAmount}）
                  </dd>
                </div>
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 font-bold text-ink-2">状況</dt>
                  <dd className="font-bold text-accent-text">2026年5月29日に公募終了</dd>
                </div>
              </dl>
            </div>
            <div className="rounded-3xl border-2 border-green-200 bg-white p-5 shadow-card sm:p-6" {...reveal(120, "right")}>
              <p className="flex">
                <span className="rounded-full bg-green-600 px-3 py-[2px] text-[12px] font-bold text-white">東京都</span>
              </p>
              <h3 className="mt-2 text-[19px] leading-[1.45] font-black text-navy-900"><Phrase>DR実証に参加したときの加算</Phrase></h3>
              <dl className="mt-3 space-y-2 text-base leading-[1.8] text-ink">
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 font-bold text-ink-2">実施</dt>
                  <dd>{tokyoBattery.issuer}。蓄電池の助成の中にある加算です</dd>
                </div>
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 font-bold text-ink-2">金額</dt>
                  <dd>
                    エネルギーマネジメント機器を設置する場合は{TOKYO_DR_ADDON.withEms}、設置しない場合は{TOKYO_DR_ADDON.withoutEms}
                  </dd>
                </div>
                <div className="flex gap-3">
                  <dt className="w-16 shrink-0 font-bold text-ink-2">状況</dt>
                  <dd className="font-bold text-green-700">東京都の蓄電池の助成は{statusLabel[tokyoBattery.status]}</dd>
                </div>
              </dl>
            </div>
          </div>
          <p className="mt-4 max-w-3xl text-[14px] leading-[1.9] text-ink-2">
            加算の条件と、上限の扱いは、東京都の公式案内でご確認ください。東京都の助成の金額と条件は
            <Link href="/subsidy/tokyo" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
              東京都の補助金のページ
            </Link>
            にまとめています。
          </p>
        </section>

        <section className="cv-block mt-16" aria-labelledby="local">
          <h2 id="local" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>今申請できる制度：葛飾区・東京都</Phrase></h2>
          <p className="mt-2 max-w-3xl text-base leading-[1.9] text-ink-2">
            国の制度が受付終了中でも、葛飾区の「かつしかエコ助成金」と東京都（クール・ネット東京）の家庭向け助成は{localDate}時点で受付中です。葛飾区の制度は工事着工4週間前までの事前協議が原則必要です。
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <LinkButton href="/subsidy/katsushika" variant="primary">{KATSUSHIKA_SUBSIDY_LINK_LABEL}を見る <ArrowIcon /></LinkButton>
            <LinkButton href="/subsidy/tokyo" variant="secondary">東京都の補助金を見る <ArrowIcon /></LinkButton>
          </div>
        </section>

        <section className="cv-block mt-16" aria-labelledby="faq">
          <h2 id="faq" className="border-l-[8px] border-orange-500 pl-3 text-[24px] leading-[1.35] font-black text-navy-900"><Phrase>国の補助金についてよくある質問</Phrase></h2>
          <FaqSection items={faqItems} withSchema className="mt-6" />
        </section>

        <ChangeLog entries={changeLogFor(["national"])} className="mt-12" />
        <SubsidyDisclaimer className="mt-8" />
        <SourceList sources={nationalPrograms.map((p) => ({ name: p.sourceName, url: p.sourceUrl, verifiedAt: p.lastVerified }))} className="mt-10" />
        <div className="mt-10">
          <AuthorBox />
        </div>
        <nav className="mt-10 grid gap-3 sm:grid-cols-3" aria-label="関連ページ">
          {[
            { href: "/subsidy", label: "補助金の総合ページ" },
            { href: "/v2h", label: "V2Hについて" },
            { href: "/simulation", label: "補助金シミュレーター" },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="rounded-2xl border border-line bg-white px-4 py-3 text-[14px] font-bold text-navy-900 shadow-card transition-transform duration-200 hover:-translate-y-0.5 hover:border-orange-400">
              <Phrase>{l.label} →</Phrase>
            </Link>
          ))}
        </nav>
      </Container>

      {posts.length > 0 && (
        <Container className="pb-14">
          <RelatedArticles posts={posts} title="蓄電池・V2H の補助金に関する記事" />
        </Container>
      )}

      <CtaSection
        title="区・都の助成でいま進めるか、国の2027年度を待つか。契約の前に整理します。"
        body="国の2027年度の補助は、契約や発注を先に済ませると使えない見込みです。住宅の条件と設置したい時期から、どの制度を軸にするかと、申請の順番を整理します。相談・見積もりは無料です。"
        primary={INTENT_CTA.subsidy}
      />

      <JsonLd data={graph(...supervisorReviewSchemas({ path: PATH }), articleSchema({ path: PATH, title: "国の太陽光・蓄電池関連補助制度の現状（2026年度）", description: metadata.description as string, datePublished: "2026-10-01", dateModified: routeUpdatedAt(PATH), section: "補助金", sources: nationalPrograms.map((p) => ({ name: p.sourceName, url: p.sourceUrl })) }))} />
    </>
  );
}
