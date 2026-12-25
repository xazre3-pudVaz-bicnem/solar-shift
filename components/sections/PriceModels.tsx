import Image from "next/image";
import Link from "next/link";
import { priceModels, hasModelPrices, type PriceModel } from "@/data/price-models";
import { images } from "@/data/images";
import { estimateSubsidies, burdenAfterSubsidies, solarYearlyEffect, EFFECT_ASSUMPTIONS, type GovernmentSubsidy } from "@/lib/estimate";
import { modelContactHref, modelExample } from "@/lib/simulation-handoff";
import { man, yen } from "@/lib/format";
import { formatDateJa } from "@/lib/seo";
import { katsushikaProgram, tokyoSolarProgram, tokyoBatteryProgram, subsidySources, SUBSIDY_INFO_DATE } from "@/data/subsidies";
import { combination } from "@/data/subsidies/combination";
import { solarAssumptions } from "@/data/solar-assumptions";
import { fit } from "@/data/fit";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { SourceNote } from "@/components/ui/SourceNote";
import { reveal } from "@/lib/reveal";
import { Phrase } from "@/components/ui/Phrase";

/**
 * TOP の「導入モデル」（2026-12-15 の施主の指示書：料金・実質負担額の強化）。
 *
 * - 4つのモデル（太陽光のみ・蓄電池の後付け・太陽光＋蓄電池・太陽光＋エコキュート）ごとに、
 *   例の容量・工事費込みの価格・葛飾区と東京都の想定助成額・補助金を引いた負担額・1年あたりの効果・見積もりの入口を並べる。
 * - 価格は data/price-models.ts の値だけ。施主から料金が届くまで null で、「お見積もり」と出す（仮の金額・相場は出さない）。
 *   価格が無い間は、補助金を引いた負担額も出さない（区と都の合計は助成対象経費が上限で、金額によって変わるため）。
 * - 補助金は lib/estimate.ts（＝ data/subsidies のルール）。区と都は別々に示す。
 * - 効果は、JPEA の計算例と国の委員会の想定値・2026年度の FIT だけで計算する。蓄電池の効果は使い方で大きく変わるので、
 *   ここでは金額を出さない。太陽光のモデルは、回収年数の試算（/guide/solar-payback?from=model&model=…。容量を入れて開く）へ送る。
 *   蓄電池の後付けは、補助金シミュレーター（/simulation）へ送る。
 * - エコキュートの価格と補助金は、同じ運営会社の「葛飾給湯サービス」が機種ごとに出しているので、ここでは繰り返さずリンクする。
 * - 見積もりの入口は /contact?from=model&model=…（相談内容にモデルを書き込む）。GA4 の link_location は price_model。
 */
const KYUTO_ECOCUTE_URL = "https://www.katsushika-kyuto.com/ecocute";

function GovAmount({ s, tone }: { s: GovernmentSubsidy; tone: "k" | "t" }) {
  if (s.lines.length === 0) return <span className="text-[14px] font-bold text-ink-2"><Phrase>対象の制度なし</Phrase></span>;
  return (
    <span className="block">
      <span className={`font-en text-[22px] font-extrabold ${tone === "k" ? "text-accent-text" : "text-green-700"}`}>
        {s.capOnly && <span className="mr-1 font-sans text-[12px] font-bold text-ink-2">最大</span>}
        {s.amount.toLocaleString("ja-JP")}
      </span>
      <span className="ml-0.5 text-[12px] font-bold text-ink-2">円</span>
      <span className="mt-0.5 block text-[12px] leading-[1.6] text-ink-3">{s.lines.map((l) => `${l.label}：${l.formula}`).join("／")}</span>
    </span>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-dashed border-line-2 py-3 sm:grid-cols-[9.5rem_1fr] sm:gap-3">
      <dt className="text-[13px] font-bold text-ink-2"><Phrase>{term}</Phrase></dt>
      <dd className="min-w-0 text-[14px] leading-[1.7] text-ink">{children}</dd>
    </div>
  );
}

function ModelCard({ m, i }: { m: PriceModel; i: number }) {
  const sub = estimateSubsidies({ housing: "existing", solarKw: m.solarKw, batteryKwh: m.batteryKwh, existingSolar: m.existingSolar, batteryCostTaxExcluded: m.batteryCostTaxExcluded });
  const burden =
    m.priceTaxIncluded !== null && m.eligibleCostTaxExcluded !== null
      ? burdenAfterSubsidies({ priceTaxIncluded: m.priceTaxIncluded, eligibleCostTaxExcluded: m.eligibleCostTaxExcluded, katsushika: sub.katsushika, tokyo: sub.tokyo })
      : null;
  const effect = m.solarKw > 0 ? solarYearlyEffect(m.solarKw) : null;
  const icon = images[m.icon];
  return (
    <li className="flex min-w-0" {...reveal(i * 80)}>
      <article className="flex w-full flex-col rounded-3xl border-2 border-orange-100 bg-white p-5 shadow-card sm:p-6" aria-labelledby={`model-${m.id}`}>
        <div className="flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-cream">
            <Image src={icon.src} alt="" width={icon.width} height={icon.height} sizes="56px" className="h-14 w-14 object-contain" />
          </span>
          <div className="min-w-0">
            <h3 id={`model-${m.id}`} className="font-heading text-[20px] leading-[1.4] font-black text-navy-900 sm:text-[22px]">
              <Phrase>{m.name}</Phrase>
            </h3>
            <p className="mt-1">
              <span className="inline-block rounded-full bg-green-600 px-3 py-[2px] text-[12px] font-bold text-white"><Phrase>例：{modelExample(m.id)}（既存住宅）</Phrase></span>
            </p>
          </div>
        </div>
        <p className="mt-3 text-[14px] leading-[1.8] text-ink-2">{m.lead}</p>

        <dl className="mt-3 flex-1">
          <Row term="工事費込みの価格">
            {m.priceTaxIncluded !== null ? (
              <>
                <span className="font-en text-[22px] font-extrabold text-navy-900">{m.priceTaxIncluded.toLocaleString("ja-JP")}</span>
                <span className="ml-0.5 text-[12px] font-bold text-ink-2">円（税込）</span>
                {m.priceNote && <span className="mt-0.5 block text-[12px] text-ink-3">{m.priceNote}</span>}
                {m.includes && <span className="mt-0.5 block text-[12px] text-ink-3">含まれるもの：{m.includes.join("・")}</span>}
              </>
            ) : (
              <>現地調査のあと、機器・工事・申請の費用を分けた内訳つきでお見積もりします（無料）。屋根の形・足場・機種で変わるため、一律の金額は載せていません。</>
            )}
          </Row>
          <Row term="葛飾区の助成（想定）">
            <GovAmount s={sub.katsushika} tone="k" />
          </Row>
          <Row term="東京都の助成（想定）">
            <GovAmount s={sub.tokyo} tone="t" />
          </Row>
          <Row term="補助金を引いた負担">
            {burden ? (
              <>
                <span className="font-en text-[22px] font-extrabold text-navy-900">{burden.burden.toLocaleString("ja-JP")}</span>
                <span className="ml-0.5 text-[12px] font-bold text-ink-2">円（参考）</span>
                <span className="mt-0.5 block text-[12px] text-ink-3">
                  価格 − 区と都の助成 {yen(burden.totalSubsidy)}
                  {burden.capped ? "（合計が助成対象経費を超えるため、経費までで計算）" : ""}。交付は審査のあとに決まります
                </span>
              </>
            ) : (
              <>お見積もりの金額から、区と都の助成を引いて計算します。区と都の合計は、助成対象経費（税抜）が上限です。</>
            )}
          </Row>
          <Row term="1年あたりの効果の目安">
            {effect ? (
              <>
                <span className="block">
                  電気代の削減＋売電で、{effect.phases[0].label}<strong className="mx-0.5 font-en text-[18px] text-navy-900">約{man(effect.phases[0].benefit)}</strong>、
                  {effect.phases[1].label}<strong className="mx-0.5 font-en text-[18px] text-navy-900">約{man(effect.phases[1].benefit)}</strong>
                </span>
                <span className="mt-0.5 block text-[12px] text-ink-3">
                  太陽光{m.solarKw}kW・年{Math.round(effect.yearlyKwh).toLocaleString("ja-JP")}kWh の発電で計算（下の前提）。
                  {m.batteryKwh > 0 ? "蓄電池の分は含めていません。" : ""}
                  {m.ecocute ? "エコキュートを昼に沸かす分は含めていません。" : ""}
                </span>
              </>
            ) : (
              <>夜に使える電気が増えた分だけ、買う電気が減ります。効果は、太陽光の発電量・夜の電気の使い方・売電の単価で大きく変わるため、試算で確かめてください。</>
            )}
          </Row>
          {m.ecocute && (
            <Row term="エコキュート">
              工事費込みの価格と補助金（国・東京都）は、同じ運営会社の給湯器交換サイト
              <a href={KYUTO_ECOCUTE_URL} target="_blank" rel="noopener noreferrer" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
                葛飾給湯サービスのエコキュートのページ
              </a>
              で、機種ごとに案内しています。
            </Row>
          )}
        </dl>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <LinkButton href={modelContactHref(m.id)} variant="accent">
            このモデルで無料見積もり <ArrowIcon />
          </LinkButton>
          <Link
            href={m.solarKw > 0 ? `/guide/solar-payback?from=model&model=${m.id}#calc` : "/simulation"}
            className="inline-flex min-h-11 items-center gap-1 px-2 text-[14px] font-bold text-navy-900 underline decoration-orange-400 decoration-2 underline-offset-4 hover:text-accent-text"
          >
            <Phrase>{m.solarKw > 0 ? "効果と回収年数を試算する" : "補助金を試算する"}</Phrase>
          </Link>
          <Link href={m.detailHref} className="inline-flex min-h-11 items-center gap-1 px-2 text-[14px] text-ink-2 underline underline-offset-4 hover:text-accent-text">
            <Phrase>{m.detailLabel}</Phrase>
          </Link>
        </div>
      </article>
    </li>
  );
}

export function PriceModels() {
  const [early, late] = fit.residential.steps;
  return (
    <section className="cv-auto bg-white py-16 sm:py-24" aria-labelledby="models" data-ga-location="price_model">
      <Container>
        <SectionHeading
          align="center"
          eyebrow="導入モデル"
          title={
            <span id="models">
              {hasModelPrices ? (
                <>
                  4つの導入モデルで見る、<span className="marker">工事費込みの価格と補助金</span>
                </>
              ) : (
                <>
                  4つの導入モデルで見る、<span className="marker">補助金と効果の目安</span>
                </>
              )}
            </span>
          }
          lead="よくある組み合わせを4つ選び、葛飾区と東京都の想定助成額と、1年あたりの効果の目安を並べました。容量は例です。わが家の条件での金額は、無料の現地調査のあとにお見積もりします。"
        />
        <ul className="mt-10 grid gap-5 lg:grid-cols-2">
          {priceModels.map((m, i) => (
            <ModelCard key={m.id} m={m} i={i} />
          ))}
        </ul>

        <div className="mx-auto mt-8 max-w-5xl rounded-3xl bg-cream px-5 py-4 text-[13px] leading-[1.8] text-ink-2 sm:px-6">
          <p className="font-bold text-navy-900">試算の前提</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            <li>
              助成額は、{formatDateJa(SUBSIDY_INFO_DATE)}時点の{katsushikaProgram.programName}と東京都の助成のルールで計算した想定額です（既存住宅）。葛飾区の蓄電池は「助成対象経費の1/4」のため、経費が分からない間は上限額を「最大」として示しています。
            </li>
            <li>{combination.short}区と都の金額は、お見積もりの金額が無い段階では足していません。</li>
            <li>
              効果は、太陽光発電協会の計算例（1kWあたり年{EFFECT_ASSUMPTIONS.yearlyKwhPerKw.toLocaleString("ja-JP")}kWh）と、国の委員会の想定値（自宅で使う割合{solarAssumptions.selfUsePercent}％、買う電気の単価{solarAssumptions.retailYenPerKwh}円/kWh）、{fit.fiscalYear}の FIT（{early.label} {early.yenPerKwh}円/kWh、{late.label} {late.yenPerKwh}円/kWh）で計算した目安です。屋根の向きや影、電気の使い方で変わり、結果を保証するものではありません。
            </li>
          </ul>
        </div>
        <SourceNote
          sources={[
            ...subsidySources([katsushikaProgram.menus[0], tokyoSolarProgram.menus[0], tokyoBatteryProgram.menus[0]]),
            { name: solarAssumptions.source.name, url: solarAssumptions.source.url, verifiedAt: solarAssumptions.source.verifiedAt },
            { name: fit.sourceName, url: fit.sourceUrl, verifiedAt: fit.lastVerified },
          ]}
          className="mx-auto mt-2 max-w-5xl"
        />
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
          <LinkButton href="/guide/solar-payback#calc" variant="green" size="lg">
            見積もりの金額で回収年数を試算する <ArrowIcon />
          </LinkButton>
          <LinkButton href="/quote-check" variant="ghost">
            他社の見積もりを無料で診断する
          </LinkButton>
        </div>
      </Container>
    </section>
  );
}
