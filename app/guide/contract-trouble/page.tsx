import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, formatDateJa } from "@/lib/seo";
import { INTENT_CTA } from "@/lib/cta";
import { getGuide } from "@/data/guides";
import { sources as verified } from "@/data/sources";
import { SOLAR_CONSULTATIONS } from "@/data/consumer-consultations";
import { STATUS_CHECKS, STATUS_CHECK_VERIFIED_AT, TRANSFER_PERIOD } from "@/data/tokyo-status-check";
import { reveal } from "@/lib/reveal";
import { GuideArticle } from "@/components/sections/GuideArticle";
import { ConsultationChart } from "@/components/sections/ConsultationChart";
import { Checklist } from "@/components/ui/Checklist";
import { SourceNote } from "@/components/ui/SourceNote";
import { Steps } from "@/components/ui/Steps";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 補助金と契約のトラブルを防ぐガイド（2026-12-26）。
 * 検索意図：「太陽光 補助金 トラブル」「太陽光 補助金 振り込まれない」「太陽光 補助金 もらえない」
 * ＝ 申請を業者に任せてよいか、出ないのはどんなときか、振り込まれないときに何を確かめるかを知りたい。
 *
 * - 相談の件数は東京都の概要（data/consumer-consultations.ts）、審査の状況の調べ方はクール・ネット東京の画面と手引き
 *   （data/tokyo-status-check.ts）、区の決まりは葛飾区の案内にあることだけ。
 * - 訪問販売の決まりはブログ（katsushika-solar-door-to-door-sales-warning）、区の振込の時期はブログ
 *   （katsushika-subsidy-payment-timing）が受けるので、ここでは短く触れて、そこへ案内する。
 * - 個別の契約がクーリング・オフできるとは書かない（相談窓口で確かめると書く）。
 * - SOLAR SHIFT の営業方法・返信の速さ・申請の代行の有無についての約束は書かない（運営者に確かめていない）。
 */
const entry = getGuide("contract-trouble")!;

const first = SOLAR_CONSULTATIONS.years[0];
const latest = SOLAR_CONSULTATIONS.years[SOLAR_CONSULTATIONS.years.length - 1];
const previous = SOLAR_CONSULTATIONS.years[SOLAR_CONSULTATIONS.years.length - 2];
const count = (n: number) => `${n.toLocaleString("ja-JP")}件`;
const [solarCheck, batteryCheck] = STATUS_CHECKS;

const LINK = "font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text";

export const metadata: Metadata = buildMetadata({
  title: "太陽光の補助金トラブル｜業者に申請を任せるときの確認と、状況の調べ方",
  description: `太陽光・蓄電池の補助金と契約のトラブルは、東京都の窓口に1年で${count(latest.count)}。補助金が出ないのはどんなときか、申請を業者に任せるときに手元に置く書類、振り込まれないときに自分で状況を調べる方法を、公式資料で整理しました。`,
  path: entry.path,
  keywords: ["太陽光 補助金 トラブル", "太陽光 補助金 振り込まれない", "太陽光 補助金 もらえない", "蓄電池 契約 トラブル", "太陽光 補助金 申請 代行"],
  type: "article",
  publishedTime: entry.publishedAt,
  modifiedTime: entry.updatedAt,
});

/** 助成の対象外になる条件を、区と都で並べた図 */
function NotPaidFigure() {
  const rows: [string, string, string][] = [
    ["順番", "事前協議回答書が届く前に着工すると、対象外", "原則、事前申込の受付日より前の契約は対象外"],
    ["支払い", "領収書と、その内訳が分かる書類を出す", "現金の受け渡しは対象外。振込・カード・ローンなどで払う"],
    ["名義", "申請者・居住者・領収書・振込先の名義が、同じ人であること", "原則、申請者本人の名義の口座やカードで払う"],
    ["書類と期限", "不備の連絡から3か月たっても直らないと、申請は取消", "事前申込の受付日から1年以内に、交付申請兼実績報告をする"],
    ["機器", "太陽光はJETなどの認証、蓄電池はSIIの登録が要る", "蓄電池は、2026年10月1日以降の事前申込はSIIの登録機器だけ"],
  ];
  return (
    <figure className="rounded-3xl bg-cream px-4 py-6 sm:px-6 sm:py-8">
      <figcaption className="text-[17px] leading-[1.5] font-black text-navy-900 sm:text-[19px]"><Phrase>助成が出なくなる条件（区と都）</Phrase></figcaption>
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-[7rem_1fr_1fr] sm:gap-3">
        <span className="hidden sm:block" aria-hidden="true" />
        <p className="rounded-2xl bg-orange-500 px-3 py-2 text-center text-[14px] font-black text-navy-900" {...reveal(0, "pop")}>
          <Phrase>葛飾区</Phrase>
        </p>
        <p className="rounded-2xl bg-green-600 px-3 py-2 text-center text-[14px] font-black text-white" {...reveal(120, "pop")}>
          <Phrase>東京都</Phrase>
        </p>
        {rows.map(([label, ward, tokyo], i) => (
          <div key={label} className="col-span-2 grid grid-cols-2 gap-2.5 sm:col-span-3 sm:grid-cols-[7rem_1fr_1fr] sm:gap-3" {...reveal(180 + i * 70)}>
            <p className="col-span-2 text-[14px] font-bold text-navy-900 sm:col-span-1 sm:flex sm:items-center"><Phrase>{label}</Phrase></p>
            <p className="rounded-xl bg-white px-3 py-2.5 text-[14px] leading-[1.65] text-ink shadow-card">
              <span className="sr-only">葛飾区：</span>
              {ward}
            </p>
            <p className="rounded-xl bg-white px-3 py-2.5 text-[14px] leading-[1.65] text-ink shadow-card">
              <span className="sr-only">東京都：</span>
              {tokyo}
            </p>
          </div>
        ))}
      </div>
      <SourceNote
        className="mt-4"
        sources={[verified.katsushikaGuide, { ...verified.tokyoSolarHandbook, verifiedAt: STATUS_CHECK_VERIFIED_AT }, verified.tokyoPaymentFaq, verified.tokyoBatteryPage]}
      />
    </figure>
  );
}

/** 申請を任せるときに、自分の手元に置くもの */
function KeepFigure() {
  const groups: { title: string; tone: string; items: { name: string; body: string }[] }[] = [
    {
      title: "東京都の助成",
      tone: "border-green-500",
      items: [
        { name: "事前申込受付番号", body: `状況を調べるときに使う番号です。太陽光は「${solarCheck.numberExample.split("-")[0]}」、蓄電池は「${batteryCheck.numberExample.split("-")[0]}」で始まります。` },
        { name: "事前申込の受付通知", body: "契約は、この通知の受付日から後にします。登録したアドレスにメールで届くので、任せたときは写しをもらいます。" },
        { name: "交付決定通知書", body: "手続代行者に任せた場合も、申請者本人に郵送されます。再発行はできません。" },
      ],
    },
    {
      title: "葛飾区の助成",
      tone: "border-orange-500",
      items: [
        { name: "事前協議書の写し", body: "区は、出す書類の写しを必ず取って、控えとして保管するよう案内しています。" },
        { name: "事前協議回答書", body: "工事を始めてよいのは、これが届いてからです。申込みから届くまで、3〜4週間程度かかります。" },
        { name: "交付額確定通知書", body: "発送されてから、支払いまでは4週間程度です。" },
      ],
    },
  ];
  return (
    <figure>
      <figcaption className="sr-only">申請を業者に任せるときに、自分の手元に置くもの</figcaption>
      <div className="grid gap-4 sm:grid-cols-2">
        {groups.map((g, i) => (
          <div key={g.title} className={`rounded-3xl border-t-[6px] bg-white p-5 shadow-card sm:p-6 ${g.tone}`} {...reveal(i * 90)}>
            <p className="font-heading text-[17px] font-black text-navy-900"><Phrase>{g.title}</Phrase></p>
            <dl className="mt-3 divide-y divide-dashed divide-line-2">
              {g.items.map((it) => (
                <div key={it.name} className="py-3 last:pb-0">
                  <dt className="text-base leading-[1.6] font-bold text-navy-900"><Phrase>{it.name}</Phrase></dt>
                  <dd className="mt-0.5 text-[14px] leading-[1.8] text-ink-2">{it.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <SourceNote className="mt-3" sources={[{ ...verified.tokyoSolarHandbook, verifiedAt: STATUS_CHECK_VERIFIED_AT }, verified.katsushikaGuide]} />
    </figure>
  );
}

/** 振り込まれないときに確かめる順番 */
function StatusSteps() {
  return (
    <>
      <Steps
        steps={[
          {
            icon: "search",
            title: "都の「誰でも確認画面」で、番号を入れて見る",
            meta: "東京都の助成",
            body: (
              <>
                <p>クール・ネット東京の画面に事前申込受付番号を入れると、申請の状況が表示されます。</p>
                <ul className="mt-2 space-y-1">
                  {STATUS_CHECKS.map((c) => (
                    <li key={c.id}>
                      <a href={c.url} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center ${LINK}`}>
                        <Phrase>{c.label}の誰でも確認画面（令和8年度）</Phrase>
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  交付申請兼実績報告の受付から交付決定までの目安は、太陽光が{solarCheck.reviewPeriod}、蓄電池が{batteryCheck.reviewPeriod}です。書類に不備があると、これより長くかかることがあります。太陽光の場合、決定の後、振込までが{TRANSFER_PERIOD}です。
                </p>
              </>
            ),
          },
          {
            icon: "support",
            title: "番号が分からないときは、代行した業者に聞く",
            meta: "東京都の助成",
            body: "クール・ネット東京は、番号の問い合わせには答えていません。番号は、代行した業者が持っています。書類の不備の連絡も、原則として代行した業者に行くので、連絡が来ていないかも聞きます。",
          },
          {
            icon: "doc",
            title: "区が公表している、期間の目安を見る",
            meta: "葛飾区の助成",
            body: (
              <>
                区は、完了報告から交付額確定通知書の発送までの期間を、公式サイトに載せています。2026年11月26日時点の案内では約2か月で、支払いはその後4週間程度です。発送日についての個別の質問には、区は対応していません。くわしくは
                <Link href="/blog/katsushika-subsidy-payment-timing" className={`mx-1 ${LINK}`}>
                  かつしかエコ助成金はいつ振り込まれる？
                </Link>
                にまとめています。
              </>
            ),
          },
          {
            icon: "handshake",
            title: "番号や控えが出てこないときは、相談窓口へ",
            meta: "消費者ホットライン 188",
            body: (
              <>
                業者が番号や控えを出さない、説明と書類が違う。そんなときは、契約書と見積書を手元に置いて相談します。区内に在住・在勤・在学の方は、葛飾区消費生活センター（
                <a href="tel:0356982311" className={`whitespace-nowrap ${LINK}`}>
                  03-5698-2311
                </a>
                ・月〜金の午前9時〜午後5時。休日・年末年始を除く）でも相談できます。
              </>
            ),
          },
        ]}
      />
      <SourceNote
        className="mt-4"
        sources={[
          { ...verified.tokyoSolarPage, verifiedAt: STATUS_CHECK_VERIFIED_AT },
          { ...verified.tokyoBatteryPage, verifiedAt: STATUS_CHECK_VERIFIED_AT },
          verified.katsushikaNoticePeriod,
        ]}
      />
    </>
  );
}

/** 契約の前に、書面で確かめること */
function ContractChecklist() {
  return (
    <figure className="overflow-hidden rounded-3xl border-[3px] border-navy-100 bg-white">
      <figcaption className="bg-navy-50 px-4 py-3 text-[16px] leading-[1.5] font-black text-navy-900 sm:px-5 sm:text-[18px]"><Phrase>契約の前に、書面で確かめること</Phrase></figcaption>
      <Checklist
        name="contract"
        items={[
          { title: "機器と工事ごとの内訳、型番がある", body: "「一式」だけの見積書は、内訳を出してもらいます。区の申込みでも、本体・工事費・調整額が分かる見積書が要ります。" },
          { title: "現地調査のうえで作った図面がある", body: "パネルの配置図と、配線図です。" },
          { title: "申請を、だれが・いつ・どこに出すかが書かれている", body: "区と都は、窓口も手続きも別です。両方について確かめます。" },
          { title: "代行の手数料と、その内訳が分かる", body: "都の手引きは、手数料の金額と内訳を、両者で事前に合意しておくよう求めています。" },
          { title: "契約と工事の日が、申請の順番に合っている", body: "都は事前申込の受付の後に契約、区は回答書が届いた後に着工です。" },
          { title: "補助金が出なかったときの扱いが書かれている", body: "都の手引きでは、交付決定を受けられなかった場合の工事費用は、自分の負担です。支払いと解約の条件を、契約の前に聞きます。" },
          { title: "保証の範囲が分かる", body: "機器の保証に加えて、雨漏りなど、設置した後のトラブルへの保証があるかを見ます。" },
        ]}
      />
    </figure>
  );
}

export default function Page() {
  return (
    <GuideArticle
      entry={entry}
      conclusion={
        <>
          東京都内の窓口には、{latest.label}に、太陽光発電と蓄電池の相談が{count(latest.count)}寄せられました。「補助金が出ると言われて設置したが、出ない」という相談もあります。防ぐには、契約の前に、補助金の申請をだれが・いつ出すかを書面で決めます。申請した後は、都の「事前申込受付番号」と、区の「事前協議回答書」を自分の手元に置きます。番号があれば、都の審査の状況は、業者に聞かなくても自分で調べられます。
        </>
      }
      points={[
        `都内の相談は、${first.label}の${count(first.count)}から、${latest.label}の${count(latest.count)}に増えた（東京都）`,
        `契約購入金額の平均は、約${SOLAR_CONSULTATIONS.averageManYen}万円`,
        "区の回答書が届く前の着工と、都の事前申込の前の契約は、原則として助成の対象外",
        "申請は業者に任せられる。番号・控え・通知書は、自分でも持っておく",
        "都の審査の状況は「誰でも確認画面」に受付番号を入れると分かる",
      ]}
      tip={{
        title: "「補助金が出ます」と言われたら",
        body: (
          <>
            <strong className="marker">だれが・いつ・どの窓口に申請するのか</strong>を聞いて、書面に残します。答えが出てこないうちは、契約を急がないでください。
          </>
        ),
      }}
      sections={[
        {
          id: "numbers",
          heading: `都内の相談は、1年で${count(latest.count)}`,
          body: (
            <>
              <p>
                東京都が{formatDateJa(SOLAR_CONSULTATIONS.publishedOn)}に公表した「令和7年度消費生活相談概要」によると、都内の窓口が受けた太陽光発電と蓄電池の相談は{count(latest.count)}でした。前の年度の{count(previous.count)}から、約2割増えています。
              </p>
              <p>
                相談の内容で最も多いのは、家庭への訪問販売です。ただし、都が紹介している相談の例は、訪問販売ではありません。補助金が出ると知り、インターネットで検索して見つけた業者と、約400万円の契約をした方の例です。
              </p>
              <p>
                補助金の申請は業者に任せました。工事が終わって数か月たっても、補助金が振り込まれません。申請されているのかどうかも分からない、という相談でした。
              </p>
            </>
          ),
          figure: <ConsultationChart />,
        },
        {
          id: "not-paid",
          heading: "補助金が出ないのは、どんなとき？",
          body: (
            <>
              <p>
                「補助金が出る」という説明が正しくても、順番や払い方を間違えると、対象から外れます。区と都の案内に書かれている条件のうち、契約する前に知っておきたいものを並べました。
              </p>
              <p>
                金額と条件の全体は、<Link href="/subsidy/katsushika">葛飾区の補助金のページ</Link>と<Link href="/subsidy/tokyo">東京都の補助金のページ</Link>にまとめています。葛飾区の助成は、リース・レンタルでの導入と、助成金の交付後に代金の還元（キャッシュバック）を受ける契約も、対象外です。
              </p>
            </>
          ),
          figure: <NotPaidFigure />,
        },
        {
          id: "keep",
          heading: "業者に任せるときに、自分の手元に置くもの",
          body: (
            <>
              <p>
                区も都も、申請を業者に任せることを認めています。区は、施工業者など代理の方が窓口に書類を持っていくことも、郵送も受け付けています。都は、事前申込と交付申請兼実績報告を、手続代行者に依頼できます。
              </p>
              <p>任せるときに知っておきたいことが、都の手引きに3つ書かれています。</p>
              <ul>
                <li>書類についての質問や依頼は、原則として、申請者ではなく手続代行者に連絡が行く</li>
                <li>代行の手数料は、金額と内訳を、両者で事前に合意しておく</li>
                <li>代行の依頼は申請者自身の責任で、代行者とのトラブルの仲介や相談は、都の窓口では受けていない</li>
              </ul>
              <p>書類に不備があっても、自分には連絡が来ないことがある、ということです。次の書類は、任せるときも自分の手元に置いてください。</p>
            </>
          ),
          figure: <KeepFigure />,
        },
        {
          id: "status",
          heading: "振り込まれないときに、確かめる順番",
          body: <p>工事が終わっても補助金が入らないとき、まず確かめるのは、申請が出ているかどうかです。都の助成は、自分で調べられます。</p>,
          figure: <StatusSteps />,
        },
        {
          id: "contract",
          heading: "契約の前に、書面で確かめること",
          body: (
            <>
              <p>
                太陽光発電協会（JPEA）は、複数の業者に見積もりを依頼して比べることと、説明された内容を口約束でなく書面で確かめて、保管することを勧めています。契約をしつこく迫ったり、急がせたりしていないかも、確認点の1つです。
              </p>
              <p>
                JPEA の確認点に、補助金について確かめることを足して、一覧にしました。金額の見方は、<Link href="/quote-check#unit-price">見積もりの単価を計算する</Link>ところで、国の資料の数字と並べられます。
              </p>
            </>
          ),
          figure: (
            <>
              <ContractChecklist />
              <SourceNote className="mt-3" sources={[verified.jpeaSetting, verified.katsushikaGuide, { ...verified.tokyoSolarHandbook, verifiedAt: STATUS_CHECK_VERIFIED_AT }]} />
            </>
          ),
        },
        {
          id: "after",
          heading: "契約した後で、おかしいと思ったら",
          body: (
            <>
              <p>
                訪問販売や電話勧誘販売で契約した場合は、法律で決められた書面を受け取った日から数えて8日以内なら、書面または電磁的記録で、申込みの撤回や契約の解除（クーリング・オフ）ができます（消費者庁）。自分の契約が対象になるか、期間がいつまでかは、消費者ホットライン「188」や、お住まいの地域の消費生活センターで確かめてください。
              </p>
              <p>
                葛飾区は、特定の業者に営業や販売を委託することも、業者を紹介することもないと案内しています。「区から委託を受けた」と名乗る業者が来たときは、<Link href="/blog/katsushika-solar-door-to-door-sales-warning">区が呼びかけていること</Link>をご覧ください。
              </p>
              <h3><Phrase>SOLAR SHIFT にご相談いただく場合</Phrase></h3>
              <p>
                お見積もりのときに、区と都の申請の順番と、必要な書類を整理してお伝えします。ほかの業者の見積書を見てほしい、という相談も無料でお受けしています。
              </p>
            </>
          ),
        },
      ]}
      faq={[
        {
          q: "太陽光の補助金が振り込まれません。申請されているか、どう調べますか？",
          a: "東京都の助成は、クール・ネット東京の「誰でも確認画面」に事前申込受付番号を入れると、申請の状況が分かります。番号は、代行した業者が持っています。葛飾区の助成は、完了報告から通知書の発送までの目安の期間を、区が公式サイトに載せています。",
        },
        {
          q: "補助金の申請は、業者に任せても大丈夫ですか？",
          a: "区も都も、代理や代行での申請を認めています。ただし都の手引きは、代行の依頼は申請者自身の責任で、代行者とのトラブルの相談は受けられないとしています。受付番号と書類の控えを自分でも持ち、手数料と申請の時期を書面で確かめておきます。",
        },
        {
          q: "補助金が出るまで、どのくらいかかりますか？",
          a: `東京都の確認画面の目安では、交付申請兼実績報告の受付から交付決定まで、太陽光が${solarCheck.reviewPeriod}、蓄電池が${batteryCheck.reviewPeriod}です。葛飾区は、2026年11月26日時点の案内で、完了報告から通知書の発送まで約2か月、支払いはその後4週間程度です。申請の混み具合や、書類の不備で変わります。`,
        },
        {
          q: "先に契約してしまいました。補助金は受けられますか？",
          a: "東京都の助成は、原則として、事前申込の受付日より前に契約したものを対象外としています（令和8年4月1日〜6月30日に契約した場合の特例があります）。葛飾区の助成は、事前協議回答書が届く前に着工すると対象外です。工事がまだなら、区の窓口に確かめてください。",
        },
        {
          q: "訪問販売で契約した後でも、取りやめられますか？",
          a: "消費者庁の説明では、訪問販売は、法律で決められた書面を受け取った日から8日以内なら、書面などで解除できます。自分の契約が対象になるかは、消費者ホットライン「188」や消費生活センターで確かめてください。",
        },
      ]}
      sources={[
        verified.tokyoConsumerReport,
        { ...verified.tokyoSolarHandbook, verifiedAt: STATUS_CHECK_VERIFIED_AT },
        { ...verified.tokyoSolarPage, verifiedAt: STATUS_CHECK_VERIFIED_AT },
        { ...verified.tokyoBatteryPage, verifiedAt: STATUS_CHECK_VERIFIED_AT },
        verified.tokyoPaymentFaq,
        verified.katsushikaGuide,
        verified.katsushikaQa,
        verified.katsushikaNoticePeriod,
        verified.jpeaSetting,
        verified.caaDoorToDoorSales,
        verified.caaTelemarketing,
        verified.katsushikaConsumerCenter,
        verified.caaHotline188,
      ]}
      relatedCategories={["install-maintenance", "katsushika-subsidy", "tokyo-subsidy"]}
      withSubsidyDisclaimer
      cta={{
        title: "契約の前に、その見積書を見せてください。",
        body: "ほかの業者の見積もりでもかまいません。内訳・型番・補助金の申請の順番を見て、業者に確かめたほうがよい点をお伝えします。診断も、現地調査・お見積もりも無料です。",
        primary: INTENT_CTA.quoteReview,
        secondary: { href: "/contact", label: "はじめから相談する" },
      }}
    />
  );
}
