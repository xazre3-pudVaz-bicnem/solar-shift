/**
 * 見積もりの単価の計算（/quote-check の components/sections/QuoteUnitPrice.tsx）で、入力した見積もりの横に並べる公的な数字（万円）。
 * 出典と前提は docs/VERIFIED_FACTS.md の「見積もりの単価と並べる、国の資料の数字」。値を直すときは両方を直す。
 * 全国の数字で、SOLAR SHIFT の価格でも、適正な価格の判定でもない。記事とチャットでは使わない。
 */
export const COST_BENCHMARK = {
  /** 太陽光：2025年に設置した10kW未満のシステム費用の平均（設備費＋工事費）。万円/kW */
  solarPerKw: { existing: 30.1, new: 28.9 },
  /** 家庭用蓄電システム：設備費（15〜20）＋工事費（2）。足し算はこのサイトの計算。万円/kWh */
  batteryPerKwh: [17, 22],
} as const;
