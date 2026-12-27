import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata } from "@/lib/seo";
import { INTENT_CTA } from "@/lib/cta";
import { getGuide } from "@/data/guides";
import { areaPageLabel, servedAreas } from "@/data/areas";
import { sources as verified } from "@/data/sources";
import { OWNED_HOUSE_BY_WARD, OWNED_HOUSE_RATES, SOLAR_RATE_CHECKED_AT, TOKYO_ALL, WARD_RANKING, WARD_TOTAL, rateText, wardRate } from "@/data/solar-rate";
import { reveal } from "@/lib/reveal";
import { GuideArticle } from "@/components/sections/GuideArticle";
import { OwnedHouseChart, WardSolarChart } from "@/components/sections/WardSolarChart";
import { ArrowIcon } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { SourceNote } from "@/components/ui/SourceNote";
import { Steps } from "@/components/ui/Steps";
import { Phrase } from "@/components/ui/Phrase";

/**
 * 東京23区の太陽光の普及率（2026-12-27）。
 * 検索意図：「東京23区 太陽光 普及率」「太陽光 普及率 東京」「葛飾区 太陽光 普及率」
 * ＝ 自分の区で太陽光を付けている家がどのくらいあるかを知り、わが家が向くかを考えたい。
 *
 * - 数字は data/solar-rate.ts（東京都の太陽光現況調査と、国の住宅・土地統計調査）だけ。2つの調査は分母も数え方も違うので、並べて増減を言わない。
 * - 屋根台帳の「適」「条件付き適」の見方はブログ（tokyo-solar-roof-potential-map-katsushika）、屋根の条件は /guide/roof-conditions、
 *   新築の義務化は /guide/tokyo-solar-mandate、区の補助金は /area/◯◯ が受けるので、ここでは短く触れて、そこへ案内する。
 * - 「なぜ少ないか」は、都の指針と太陽光発電協会の説明にあることだけ。費用や住む人の気持ちなど、資料に無い理由は書かない。
 */
const entry = getGuide("tokyo-solar-rate")!;

const n = (v: number) => v.toLocaleString("ja-JP");
const LINK = "font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text";

const top5 = WARD_RANKING.slice(0, 5);
const katsushika = wardRate("葛飾区")!;
const chiyoda = wardRate("千代田区")!;
const house = (label: string) => OWNED_HOUSE_RATES.find((r) => r.label === label)!.percent.toFixed(1);
/** 「適」で、パネルが無い建物の割合（およその値） */
const without = Math.floor(100 - WARD_TOTAL.rate);

const guideline = { ...verified.tokyoRenewablePlanGuideline, verifiedAt: SOLAR_RATE_CHECKED_AT };

export const metadata: Metadata = buildMetadata({
  title: "東京23区の太陽光の普及率｜区ごとの設置率と、葛飾区の順位",
  description: `東京23区で太陽光パネルがある建物の割合を、東京都の調査（2026年1月）で区ごとに並べました。適した建物のうち、23区の合計は${rateText(WARD_TOTAL.rate)}％、葛飾区は${rateText(katsushika.rate)}％で${katsushika.rank}番目。戸建ての持ち家の割合と、わが家の屋根が向くかの確かめ方もまとめています。`,
  path: entry.path,
  keywords: ["東京23区 太陽光 普及率", "太陽光 普及率 東京", "太陽光 設置率 23区", "葛飾区 太陽光 普及率"],
  type: "article",
  publishedTime: entry.publishedAt,
  modifiedTime: entry.updatedAt,
});

/** 対応している4つの区の、2つの調査の数字と、区のページへの入口 */
function ServedWards() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {servedAreas().map((a, i) => {
        const w = wardRate(a.name);
        const h = OWNED_HOUSE_BY_WARD[a.name];
        if (!w || !h) return null;
        return (
          <li key={a.slug} {...reveal((i % 2) * 90)}>
            <Link href={`/area/${a.slug}`} className="group flex h-full flex-col rounded-3xl border border-line bg-white p-5 shadow-card transition-transform duration-200 hover:-translate-y-1 hover:border-orange-300 sm:p-6">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-heading text-[19px] font-black text-navy-900">{a.name}</span>
                <span className="text-[13px] font-bold whitespace-nowrap text-ink-2">{w.rank === 1 ? "23区でいちばん高い" : `23区で${w.rank}番目`}</span>
              </span>
              <span className="mt-3 flex items-end gap-2 leading-none text-navy-900">
                <span className="shrink-0 font-en text-[38px] font-extrabold whitespace-nowrap">{rateText(w.rate)}</span>
                <span className="pb-1 text-[16px] font-black">％</span>
                <span className="pb-1 text-[12px] leading-[1.5] text-ink-2">
                  <Phrase>{`適した建物${n(w.suitable)}棟のうち${n(w.installed)}棟`}</Phrase>
                </span>
              </span>
              <span className="mt-3 border-t border-dashed border-line-2 pt-3 text-[13px] leading-[1.7] text-ink-2">
                戸建ての持ち家では、{n(h.houses)}戸のうち{n(h.solar)}戸（{h.percent.toFixed(1)}％・国の調査の推計）
              </span>
              <span className="mt-auto flex items-center justify-between gap-3 pt-4 text-[14px] font-bold text-navy-600 group-hover:text-accent-text">
                <Phrase>{areaPageLabel(a)}</Phrase>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cream text-navy-900">
                  <ArrowIcon className="h-3.5 w-3.5" />
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function Page() {
  return (
    <GuideArticle
      entry={entry}
      conclusion={
        <>
          東京都の調査（2026年1月）によると、23区で屋根の日当たりが太陽光に適している建物のうち、パネルがあるのは{rateText(WARD_TOTAL.rate)}％です。いちばん高いのは{top5[0].name}の{rateText(top5[0].rate)}％、葛飾区は{rateText(katsushika.rate)}％で{katsushika.rank}番目でした。適した屋根の約{without}％には、まだパネルがありません。
        </>
      }
      points={[
        `23区の合計：適した建物${n(WARD_TOTAL.suitable)}棟のうち、パネルがあるのは${n(WARD_TOTAL.installed)}棟`,
        `高い順に、${top5.map((w) => `${w.name}${rateText(w.rate)}％`).join("、")}`,
        `戸建ての持ち家に限ると、23区は${house("東京23区")}％、東京都は${house("東京都")}％、全国は${house("全国")}％（国の調査・2023年10月）`,
        "どちらの調査も2023年の状況。2025年4月に始まった新築の義務化は、まだ反映されていない",
        "わが家の屋根が「適」かは、東京都の「東京ソーラー屋根台帳」で調べられる",
      ]}
      tip={{
        title: "付いていない＝向いていない、ではありません",
        body: (
          <>
            この割合は、日当たりが適している建物だけで数えたものです。つまり、<strong className="marker">適した屋根でも、付けていない建物のほうがずっと多い</strong>ということです。わが家がどうかは、屋根台帳と現地調査で確かめられます。
          </>
        ),
      }}
      sections={[
        {
          id: "ranking",
          heading: `区ごとの設置率：高い順に、${top5.slice(0, 3).map((w) => w.name).join("・")}`,
          body: (
            <>
              <p>
                東京都は、都内の建築物を航空写真とAIで調べ、太陽光パネルがある建物を数えました。23区の写真は2023年のものです。その結果を「東京ソーラー屋根台帳」の日当たりの区分と合わせたのが、次の割合です。
              </p>
              <p>
                分母は、屋根台帳で「適」とされた建物です。1㎡あたり、年間1,260kWh以上の日射量が見込まれる建物を指します。住宅だけでなく、ほかの建物も入っています。
              </p>
              <p>
                {chiyoda.name}は適した建物が{n(chiyoda.suitable)}棟と少ないため、数棟の違いで順位が動きます。葛飾区は{n(katsushika.suitable)}棟のうち{n(katsushika.installed)}棟で、23区の合計より高い割合でした。
              </p>
            </>
          ),
          figure: <WardSolarChart />,
        },
        {
          id: "house",
          heading: `戸建ての持ち家では、23区は${house("東京23区")}％・全国は${house("全国")}％`,
          body: (
            <>
              <p>
                国は5年ごとに、住まいの設備を調べています。2023年10月の調査では、戸建ての持ち家のうち太陽光発電がある家は、全国で{house("全国")}％、東京都で{house("東京都")}％、23区で{house("東京23区")}％でした。
              </p>
              <p>
                東京都の調査と数字が違うのは、数え方が違うためです。国の調査は、日当たりのよくない家も分母に入ります。東京都の調査は、日当たりが適した建物だけを数えています。2つを並べて、増えた・減ったとは言えません。
              </p>
            </>
          ),
          figure: <OwnedHouseChart />,
        },
        {
          id: "reason",
          heading: "23区で少ない理由は、日当たりと屋根の広さだけではない",
          body: (
            <>
              <p>
                東京都の指針は、都心部を、日照条件に課題がある地域に挙げています。まわりの建物などの影が掛かると、太陽光の発電量は下がります（太陽光発電協会）。
              </p>
              <p>
                屋根の広さも関わります。4kWのパネルを載せるには、約25〜40㎡が必要です（太陽光発電協会）。東京都の新築の義務化でも、いちばん大きい屋根が20㎡に満たない住宅などは、基準の計算から外せます。
              </p>
              <p>
                ただ、それだけではありません。日当たりが適した建物に絞っても、23区では約{without}％にパネルがないからです。東京都の指針も、適した建物の設置率は全ての地域で低水準で、今後の導入の余地が大きいとしています。
              </p>
            </>
          ),
        },
        {
          id: "check",
          heading: "わが家の屋根が向くかを、3つの順で確かめる",
          body: <p>区の割合が低くても、わが家の屋根が向かないとは限りません。逆に、割合の高い区でも、影の掛かる屋根はあります。1軒ずつ、次の順で確かめます。</p>,
          figure: (
            <>
            <Steps
              steps={[
                {
                  icon: "search",
                  title: "屋根台帳で、日当たりの区分を見る",
                  meta: "自分でできる",
                  body: (
                    <>
                      <p>
                        <a href="https://tokyosolar.netmap.jp/map/" target="_blank" rel="noopener noreferrer" className={LINK}>
                          東京ソーラー屋根台帳
                        </a>
                        の地図で、わが家の建物の適合度を見ます。住所で探せて、屋根の傾きと日陰の影響も考えに入れた分析です。「適」と「条件付き適」の意味は、
                        <Link href="/blog/tokyo-solar-roof-potential-map-katsushika" className={`mx-1 ${LINK}`}>
                          屋根台帳の見方の記事
                        </Link>
                        にまとめています。
                      </p>
                      <p className="mt-2">一定の条件で計算した理論値なので、実際の発電量を保証するものではありません。屋根に載せられるかどうかも、ここでは分かりません。</p>
                    </>
                  ),
                },
                {
                  icon: "home",
                  title: "屋根の広さ・向き・影を見る",
                  meta: "図面と、外からの見た目で",
                  body: (
                    <>
                      方位は南向きがもっともよいですが、ほかの向きにも載せられます。東西の屋根、平らな屋根、古い屋根の見方は、
                      <Link href="/guide/roof-conditions" className={`mx-1 ${LINK}`}>
                        太陽光に向く屋根の条件
                      </Link>
                      にあります。
                    </>
                  ),
                },
                {
                  icon: "calc",
                  title: "現地調査で、載せられる枚数と費用を出す",
                  meta: "無料",
                  body: "下地の状態と、影の実際の掛かり方は、現地でしか分かりません。SOLAR SHIFT の現地調査とお見積もりは無料です。",
                },
              ]}
            />
            <Callout tone="warn" title="「適」と出た家に、訪問販売が来ることもあります" className="mt-6">
              屋根台帳のページは、その場で契約を決めず、複数の会社から見積もりを取り、現地調査にもとづく発電量の計算で十分に検討するよう呼びかけています。契約の前に書面で確かめることは、
              <Link href="/guide/contract-trouble#contract" className={`mx-1 ${LINK}`}>
                補助金と契約のトラブルを防ぐ確認点
              </Link>
              にまとめています。
            </Callout>
            <SourceNote sources={[verified.tokyoRoofMap, verified.jpeaOrientation]} className="mt-3" />
            </>
          ),
        },
        {
          id: "wards",
          heading: `${servedAreas().map((a) => a.name).join("・")}の数字と、区の補助金`,
          body: <p>SOLAR SHIFT が対応している4つの区を抜き出しました。区の補助金は、金額も、申請の順番も違います。くわしくは、それぞれの区のページをご覧ください。</p>,
          figure: (
            <>
              <ServedWards />
              <SourceNote sources={[guideline, verified.housingSurvey2023]} className="mt-3" />
            </>
          ),
        },
      ]}
      faq={[
        {
          q: "東京都全体では、太陽光パネルがある建物はどのくらいですか？",
          a: `東京都の調査（2026年1月）では、島しょ部を除く都内で、日当たりが「適」または「条件付き適」の建物${n(TOKYO_ALL.suitable)}棟のうち、${n(TOKYO_ALL.installed)}棟（${rateText(TOKYO_ALL.rate)}％）です。前回の調査（${TOKYO_ALL.lastSurvey}）から、約${TOKYO_ALL.sinceLastSurvey}ポイント増えました。`,
        },
        {
          q: "葛飾区で太陽光を付けている家は、何軒ありますか？",
          a: `国の調査（2023年10月）では、葛飾区の戸建ての持ち家${n(OWNED_HOUSE_BY_WARD["葛飾区"].houses)}戸のうち、${n(OWNED_HOUSE_BY_WARD["葛飾区"].solar)}戸（${OWNED_HOUSE_BY_WARD["葛飾区"].percent.toFixed(1)}％）と推計されています。東京都の調査では、日当たりが「適」の建物${n(katsushika.suitable)}棟のうち${n(katsushika.installed)}棟です。こちらは、住宅以外の建物も入っています。`,
        },
        {
          q: "新築の義務化で、この割合は上がりますか？",
          a: "この2つの調査は、どちらも2023年の状況です。東京都の義務化は2025年4月に始まったので、まだ反映されていません。義務を負うのは大手のハウスメーカーなどで、今ある家に付ける義務はありません。",
        },
        {
          q: "近所に付けている家が少ないのは、向いていない地域だからですか？",
          a: `そうとは限りません。23区では、日当たりが適した建物でも、約${without}％にパネルがありません。向いているかどうかは、地域ではなく、屋根の向き・広さ・影で1軒ずつ決まります。`,
        },
      ]}
      sources={[guideline, verified.housingSurvey2023, verified.tokyoRoofMap, verified.tokyoSolarQa, verified.jpeaAreaWeight, verified.jpeaShade, verified.jpeaOrientation]}
      relatedCategories={["solar"]}
      cta={{
        title: "わが家の屋根に、どれだけ載せられるか。",
        body: "屋根の向き・広さ・影を現地で確かめて、載せられる量と費用、区と都の補助金を整理してお伝えします。現地調査とお見積もりは無料です。",
        primary: INTENT_CTA.service,
        secondary: { href: "/simulation", label: "補助金を試算する" },
      }}
    />
  );
}
