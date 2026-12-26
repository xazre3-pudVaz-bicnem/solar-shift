import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata } from "@/lib/seo";
import { siteConfig, contactEmail } from "@/lib/site";
import { routeUpdatedAt } from "@/lib/routes";
import { LastUpdated } from "@/components/ui/LastUpdated";
import { getPostsForPillar } from "@/lib/blog";
import { sources as verified } from "@/data/sources";
import { images } from "@/data/images";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { Steps } from "@/components/ui/Steps";
import { Callout } from "@/components/ui/Callout";
import { SourceList } from "@/components/ui/SourceList";
import { QuoteCheckForm } from "@/components/sections/QuoteCheckForm";
import { QuoteUnitPrice } from "@/components/sections/QuoteUnitPrice";
import { COST_BENCHMARK } from "@/data/cost-benchmark";
import { RelatedArticles } from "@/components/blog/RelatedArticles";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, webPageSchema } from "@/lib/schema";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 他社見積もりの無料診断（2026-12-15 の指示書 §3）。
 * 見積書の写真・PDF を送ってもらい、価格の内訳・容量・メーカーと型番・保証・補助金の条件・工事の内容を見る。
 * 「高い・安い」の判定はしない。単価の計算（QuoteUnitPrice）に並べる数字は、国の資料にある全国の平均・水準だけ（data/cost-benchmark.ts）。確かめる点は、JPEA・葛飾区・東京都・消費者庁の資料による。
 * ファイルの扱いは lib/quote-check.ts と app/api/quote-check/route.ts（保存しない・メールに添付するだけ）。
 */

const PATH = "/quote-check";
const DESC =
  "太陽光発電・蓄電池の他社の見積もりを無料で診断します。見積書の写真かPDFを送るだけ。価格の内訳、容量、メーカーと型番、保証、葛飾区・東京都の補助金の条件、工事の内容を確認し、確かめたほうがよい点をお伝えします。";

export const metadata: Metadata = buildMetadata({
  title: "太陽光・蓄電池の他社見積もり無料診断｜見積書の写真を送るだけ",
  description: DESC,
  path: PATH,
  // 「葛飾区 太陽光 見積もり」は /area/katsushika、見積書の見方は記事が受ける（data/seo/keyword-map.ts）
  keywords: ["太陽光 見積もり 無料診断", "蓄電池 見積もり 診断", "太陽光 相見積もり", "他社 見積もり 診断"],
});

const H2 = "border-l-[8px] border-orange-500 pl-3 text-[22px] leading-[1.35] font-black text-navy-900";

/** 診断で見る点。どれも公的な資料・業界団体の資料に書かれていること */
const CHECKS: { title: string; body: React.ReactNode }[] = [
  {
    title: "価格の内訳",
    body: "「一式」ではなく、機器と工事ごとに分かれているか。葛飾区の助成の申込みでも、本体・工事費・調整額がわかる見積書が要ります（一式表記なら内訳書を添付）。",
  },
  {
    title: "容量と kW あたりの単価",
    body: "太陽光の kW、蓄電池の kWh と、kW あたりの単価。太陽光発電協会（JPEA）は、業者を比べる点に「初期投資の費用」と「kWあたりの単価」を挙げています。",
  },
  {
    title: "メーカー・型番",
    body: "型番まで書いてあるか。区の助成では、太陽光は JET などの認証、蓄電池は SII に登録された機器であることが要件です。都の蓄電池の助成も、2026年10月1日以降の事前申込は SII の登録機器に限られます。",
  },
  {
    title: "保証",
    body: "機器の保証に加えて、雨漏りなど設置の後のトラブルに対応する保証の説明があるか（JPEA の確認点）。",
  },
  {
    title: "補助金の条件と順番",
    body: "区は原則、工事着工の4週間前までに事前協議が要ります。都も事前申込が要り、令和8年度に事前申込をした申請では、現金の受け渡しによる取引は対象外です。契約と工事の日程が間に合うかを見ます。",
  },
  {
    title: "工事の内容と書類",
    body: "現地調査のうえで作った設計図面（配置図・配線図）や、経済性シミュレーションの資料、クーリング・オフの説明があるか（JPEA の確認点）。",
  },
];

export default async function QuoteCheckPage() {
  const email = contactEmail();
  const posts = await getPostsForPillar(["install-maintenance"], 3, {
    path: PATH,
    prefer: ["solar-quote-how-to-read", "katsushika-subsidy-quote-breakdown", "katsushika-solar-door-to-door-sales-warning"],
  });
  return (
    <>
      <PageHeader
        crumbs={[
          { name: "ホーム", href: "/" },
          { name: "他社見積もりの無料診断", href: PATH },
        ]}
        eyebrow="他社見積もりの無料診断"
        title="太陽光・蓄電池の見積もりを、無料で診断します"
        lead="見積書を写真か PDF で送るだけです。価格の内訳・容量・メーカーと型番・保証・補助金の条件・工事の内容を見て、確かめたほうがよい点をお伝えします。"
        image={images.peopleCoupleClipboard}
        // スマホでは挿絵を省いて、フォームを最初の画面に近づける（PC は右の列に出す）
        imageFromLg
      >
        <LastUpdated updatedAt={routeUpdatedAt(PATH)} showSupervisor={false} className="mt-5" />
      </PageHeader>
      <Container className="py-10 sm:py-14">
        <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
          <div data-ga-location="quote_check">
            <h2 className="border-l-[6px] border-green-500 pl-3 text-[20px] leading-[1.35] font-black text-navy-900"><Phrase>見積書を送る</Phrase></h2>
            <p className="mt-2 text-[14px] leading-[1.7] text-ink-2">診断は無料です。メールで送りたい方は、{email ? "下のメールアドレス" : "お問い合わせページ"}からどうぞ。</p>
            <p className="text-[14px] leading-[1.7] text-ink-2">
              送る前に、
              <a href="#unit-price" className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4">
                見積もりの単価を計算
              </a>
              することもできます。
            </p>
            <div className="mt-6">
              <QuoteCheckForm
                fallbackEmail={email}
                tel={siteConfig.contact.tel}
                telDisplay={siteConfig.contact.telDisplay}
                hours={[siteConfig.contact.hours, siteConfig.contact.businessDays].filter(Boolean).join("・")}
              />
            </div>
          </div>

          <aside className="space-y-6">
            <section className="rounded-3xl bg-white p-5 shadow-card sm:p-6" aria-labelledby="checks-h">
              <h2 id="checks-h" className="border-l-[6px] border-green-500 pl-3 text-[18px] leading-[1.4] font-black text-navy-900">
                <Phrase>診断で見る6つの点</Phrase>
              </h2>
              <ol className="mt-4 space-y-4">
                {CHECKS.map((c, i) => (
                  <li key={c.title} className="grid grid-cols-[2rem_1fr] gap-3">
                    <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500 font-en text-[14px] font-extrabold text-white">
                      {i + 1}
                    </span>
                    <span>
                      <span className="block text-[16px] leading-[1.5] font-bold text-navy-900"><Phrase>{c.title}</Phrase></span>
                      <span className="mt-0.5 block text-[14px] leading-[1.8] text-ink-2">{c.body}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
            <Callout tone="note" title="お伝えしないこと">
              金額は、屋根や工事の条件で変わります。見積書だけで「高い・安い」と言い切ることはしません。内訳の書き方や、業者に確かめたほうがよい点をお伝えします。
            </Callout>
            {email && (
              <p className="text-[14px] leading-[1.8] text-ink-2">
                メールで送る場合：
                <a href={`mailto:${email}?subject=${encodeURIComponent("【SOLAR SHIFT】他社見積もりの無料診断")}`} className="inline-flex min-h-11 items-center font-bold break-all text-navy-600 underline underline-offset-4">
                  {email}
                </a>
                <br />
                見積書の写真・PDF を添付し、お名前とご連絡先を書いてください。
              </p>
            )}
          </aside>
        </div>

        <section id="unit-price" className="mt-16 scroll-mt-24" aria-labelledby="unit-price-h">
          <h2 id="unit-price-h" className={H2}>
            <Phrase>見積もりの単価を、国の資料の数字と並べる</Phrase>
          </h2>
          <p className="mt-4 max-w-4xl text-base leading-[1.9] text-ink-2">見積書の金額と容量を入れると、1kW・1kWhあたりの単価を計算します。</p>
          <QuoteUnitPrice />
          <p className="mt-4 max-w-4xl text-[13px] leading-[1.8] text-ink-2">
            太陽光は、2025年に設置した10kW未満のシステム費用（設備費と工事費）の平均で、既存住宅が{COST_BENCHMARK.solarPerKw.existing}万円/kW、新築住宅が{COST_BENCHMARK.solarPerKw.new}万円/kW。蓄電池は、2025年1月の国の検討会の資料で、補助事業以外の標準的な水準とされた設備費15〜20万円/kWhと工事費2万円/kWh程度を、当サイトで足したものです。
          </p>
        </section>

        <section className="cv-block mt-16 max-w-4xl" aria-labelledby="flow-h">
          <h2 id="flow-h" className={H2}>
            <Phrase>診断の流れ</Phrase>
          </h2>
          <Steps
            className="mt-6"
            steps={[
              { icon: "mail", title: "見積書を送る", body: "このページのフォームから、写真か PDF を送ります。メールでも受け付けます。" },
              { icon: "search", title: "担当者が確認", body: "上の6つの点を、区・都の補助金の要件や、業界団体の確認点と照らして見ます。" },
              { icon: "doc", title: "ご連絡", body: "内容を確認のうえ、担当者よりご連絡します。気になる点と、業者に確かめたほうがよいことをお伝えします。" },
              { icon: "handshake", title: "ご希望があれば、当社のお見積もり", body: "現地調査のうえで、当社のお見積もりもお出しします。現地調査・お見積もりは無料です。" },
            ]}
          />
        </section>

        <section className="cv-block mt-16 max-w-4xl" aria-labelledby="after-h">
          <h2 id="after-h" className={H2}>
            <Phrase>契約・申し込みをした後の方へ</Phrase>
          </h2>
          <Callout tone="warn" className="mt-5">
            <p>
              訪問販売や電話勧誘販売で契約した場合でも、法律で決められた書面を受け取った日から数えて8日以内なら、書面または電磁的記録で、申込みの撤回や契約の解除（クーリング・オフ）ができます（消費者庁）。
            </p>
            <p className="mt-2">
              個別の契約が対象になるか、期間がいつまでかは、相談窓口で確かめてください。区内に在住・在勤・在学の方は、葛飾区消費生活センター（
              <a href="tel:0356982311" className="font-bold text-navy-600 underline underline-offset-4">
                03-5698-2311
              </a>
              ・月〜金の午前9時〜午後5時。休日・年末年始を除く）で相談できます。身近な窓口は、消費者ホットライン「188」でも案内されます。
            </p>
          </Callout>
          <p className="mt-4 text-base leading-[1.9] text-ink-2">
            区は、区の委託を名乗る業者に注意するよう呼びかけています。詳しくは
            <Link href="/blog/katsushika-solar-door-to-door-sales-warning" className="mx-1 font-bold text-navy-600 underline underline-offset-4">
              葛飾区の委託を名乗る太陽光業者に注意
            </Link>
            をご覧ください。
          </p>
          <p className="mt-3 text-base leading-[1.9] text-ink-2">
            補助金の申請を業者に任せた方は、受付番号があれば、東京都の審査の状況を自分で調べられます。手順は
            <Link href="/guide/contract-trouble" className="mx-1 font-bold text-navy-600 underline underline-offset-4">
              補助金と契約のトラブルを防ぐ確認
            </Link>
            にまとめています。
          </p>
        </section>

        <section className="cv-block mt-16 max-w-4xl" aria-labelledby="more-h">
          <h2 id="more-h" className={H2}>
            <Phrase>自分で確かめたい方へ</Phrase>
          </h2>
          <ul className="mt-4 space-y-1 text-base">
            <li>
              <Link href="/guide/solar-payback" className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4">
                <Phrase>見積もりの金額で、回収年数を試算する →</Phrase>
              </Link>
            </li>
            <li>
              <Link href="/simulation" className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4">
                <Phrase>区と都の補助金を試算する →</Phrase>
              </Link>
            </li>
            <li>
              <Link href="/flow" className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4">
                <Phrase>申請と工事の順番（導入の流れ） →</Phrase>
              </Link>
            </li>
          </ul>
        </section>

        {posts.length > 0 && (
          <div className="mt-16 max-w-4xl">
            <RelatedArticles posts={posts} title="見積もりと契約の前に読む記事" />
          </div>
        )}

        <SourceList
          sources={[
            verified.jpeaSetting,
            { ...verified.metiProcurementOpinion, verifiedAt: "2026-12-25" },
            verified.metiStorageCost,
            verified.katsushikaGuide,
            verified.tokyoBatteryPage,
            verified.tokyoPaymentFaq,
            verified.caaDoorToDoorSales,
            verified.caaTelemarketing,
            verified.katsushikaConsumerCenter,
            verified.caaHotline188,
          ]}
          className="mt-12 max-w-4xl"
        />
      </Container>
      <JsonLd data={graph(webPageSchema({ path: PATH, name: "他社見積もりの無料診断", description: DESC, dateModified: routeUpdatedAt(PATH), mainEntity: "business" }))} />
    </>
  );
}
