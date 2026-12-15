/**
 * 導入モデル（TOP）と電気代シミュレーションで使う、費用・補助金・効果の計算（純関数）。
 *
 * - 補助金の金額は lib/subsidy-calc.ts（＝ data/subsidies のルール）で出す。ここに金額を書かない。
 * - 区と都の補助金を足すのは、実際の金額（見積もりの金額・施主が出した料金）があるときだけ（burdenAfterSubsidies）。
 *   区と都は併用できるが、合計は助成対象経費（税抜）が上限（葛飾区の案内・東京都の手引きと要綱。data/subsidies/combination.ts）。
 *   金額が無いときは、区と都を別々に示すだけにする（合計は経費によって変わるため）。
 * - 効果（電気代の削減と売電）は、出どころのある想定値だけで計算する（data/solar-assumptions.ts・data/fit.ts）。
 *   発電量の低下・電気料金の変動・点検や交換の費用は、ここでは入れない（呼び出し側で注記する）。
 */
import { simulate, floorToThousand } from "@/lib/subsidy-calc";
import { calcPayback } from "@/lib/payback";
import { getSubsidy, type HousingType } from "@/data/subsidies";
import { solarAssumptions, JPEA_YEARLY_KWH_PER_KW } from "@/data/solar-assumptions";
import { fit } from "@/data/fit";

export interface SubsidyLine {
  label: string;
  /** 想定額（円）。経費が分からず上限だけを示すときは上限額 */
  amount: number;
  formula: string;
  /** 経費が分からないので上限額を示している */
  capOnly: boolean;
}

export interface GovernmentSubsidy {
  /** 行の合計（同じ自治体の中の小計）。capOnly の行を含むときは「最大」 */
  amount: number;
  capOnly: boolean;
  lines: SubsidyLine[];
}

export interface EstimateInput {
  housing: HousingType;
  /** 新しく載せる太陽光の容量（kW）。載せないなら 0 */
  solarKw: number;
  /** 蓄電池の容量（kWh）。入れないなら 0 */
  batteryKwh: number;
  /** すでに太陽光がある家に蓄電池を足す（葛飾区の併設加算は、一方が既設の場合も対象） */
  existingSolar?: boolean;
  /** 蓄電池の助成対象経費（税抜・円）。葛飾区の蓄電池（経費の1/4）と、東京都の上限（経費）の計算に使う */
  batteryCostTaxExcluded?: number | null;
}

/** 葛飾区と東京都の想定助成額（別々に。足さない） */
export function estimateSubsidies(input: EstimateInput): { katsushika: GovernmentSubsidy; tokyo: GovernmentSubsidy } {
  const r = simulate({
    area: "katsushika",
    housing: input.housing,
    solarKw: input.solarKw,
    batteryKwh: input.batteryKwh,
    batteryCost: input.batteryCostTaxExcluded ?? undefined,
    v2h: false,
    hems: false,
  });
  const pick = (area: "katsushika" | "tokyo"): GovernmentSubsidy => {
    const a = r.areas.find((x) => x.area === area);
    const lines: SubsidyLine[] = (a?.lines ?? [])
      .filter((l) => l.amount !== null)
      .map((l) => ({ label: l.subsidy.name, amount: l.amount as number, formula: l.formula, capOnly: l.isCapOnly }));
    // 既設の太陽光に蓄電池を足すとき：simulate は新しく載せる太陽光が無いと併設加算を出さないので、ここで足す
    if (area === "katsushika" && input.existingSolar && input.solarKw <= 0 && input.batteryKwh > 0) {
      const addon = getSubsidy("katsushika-solar-battery-addon");
      if (addon && addon.status === "open" && addon.rule?.kind === "fixed") {
        lines.push({ label: addon.name, amount: addon.rule.amount, formula: `一律 ${addon.rule.amount.toLocaleString("ja-JP")}円（太陽光が既設の場合も対象）`, capOnly: false });
      }
    }
    return { amount: lines.reduce((s, l) => s + l.amount, 0), capOnly: lines.some((l) => l.capOnly), lines };
  };
  return { katsushika: pick("katsushika"), tokyo: pick("tokyo") };
}

/**
 * 実際の金額があるときの、補助金を引いた負担額。
 * 区と都の合計は、助成対象経費（税抜）を上限にする（上回る分は減額される）。
 * 葛飾区の蓄電池が「上限だけ」（経費が分からない）のときは計算しない（null）。
 */
export function burdenAfterSubsidies(p: {
  priceTaxIncluded: number;
  eligibleCostTaxExcluded: number;
  katsushika: GovernmentSubsidy;
  tokyo: GovernmentSubsidy;
}): { totalSubsidy: number; capped: boolean; burden: number } | null {
  if (!(p.priceTaxIncluded > 0) || !(p.eligibleCostTaxExcluded > 0)) return null;
  if (p.katsushika.capOnly || p.tokyo.capOnly) return null;
  const sum = p.katsushika.amount + p.tokyo.amount;
  const total = Math.min(sum, floorToThousand(p.eligibleCostTaxExcluded));
  return { totalSubsidy: total, capped: sum > total, burden: Math.max(0, p.priceTaxIncluded - total) };
}

/** 効果の計算に使う想定値（出どころ：JPEA の計算例・国の委員会の想定値・2026年度の FIT） */
export const EFFECT_ASSUMPTIONS = {
  /** 1kWあたりの年間発電量（kWh）。JPEA の計算例（水平から30度・真南） */
  yearlyKwhPerKw: JPEA_YEARLY_KWH_PER_KW,
  /** 自宅で使う割合（％）。国の委員会の想定（余剰売電比率70％の残り） */
  selfUsePercent: solarAssumptions.selfUsePercent,
  /** 買う電気の単価（円/kWh）。国の委員会の資料の値（大手電力の直近10年の平均＋消費税） */
  retailYenPerKwh: solarAssumptions.retailYenPerKwh,
  /** 11年目以降の売電単価（円/kWh）。国の委員会の想定 */
  postFitYenPerKwh: solarAssumptions.postFitYenPerKwh,
  /** FIT の単価（2026年度・住宅用） */
  fitSteps: fit.residential.steps,
  fitFiscalYear: fit.fiscalYear,
} as const;

export interface EffectPhase {
  label: string;
  /** その期間の売電単価（円/kWh） */
  sellYenPerKwh: number;
  /** 1年あたりの効果（電気代の削減＋売電の収入、円） */
  benefit: number;
  /** 1年あたりの電気代の削減（自宅で使った分、円） */
  saving: number;
  /** 1年あたりの売電の収入（円） */
  sale: number;
}

/** 太陽光の、1年あたりの効果（FIT の前半・後半・買取期間のあと） */
export function solarYearlyEffect(kw: number, a: typeof EFFECT_ASSUMPTIONS = EFFECT_ASSUMPTIONS): { yearlyKwh: number; selfUseKwh: number; sellKwh: number; phases: EffectPhase[] } {
  const last = a.fitSteps[a.fitSteps.length - 1];
  const r = calcPayback({
    cost: 0,
    subsidy: 0,
    capacityKw: kw,
    yearlyKwhPerKw: a.yearlyKwhPerKw,
    selfUsePercent: a.selfUsePercent,
    retailYenPerKwh: a.retailYenPerKwh,
    fitSteps: a.fitSteps,
    postFitYenPerKwh: a.postFitYenPerKwh,
    maxYears: last.toYear + 1,
  });
  const saving = Math.round(r.selfUseKwh * a.retailYenPerKwh);
  const phases: EffectPhase[] = [
    ...a.fitSteps.map((s) => ({ label: s.label, year: s.fromYear })),
    { label: `${last.toYear + 1}年目以降`, year: last.toYear + 1 },
  ].map(({ label, year }) => {
    const y = r.years.find((v) => v.year === year)!;
    return { label, sellYenPerKwh: y.sellYenPerKwh, benefit: y.benefit, saving, sale: y.benefit - saving };
  });
  return { yearlyKwh: r.yearlyKwh, selfUseKwh: r.selfUseKwh, sellKwh: r.sellKwh, phases };
}
