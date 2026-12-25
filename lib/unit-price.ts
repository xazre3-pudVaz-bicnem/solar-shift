import { COST_BENCHMARK } from "@/data/cost-benchmark";

/** 見積もりの単価の計算（/quote-check）。出すのは割り算と、公的な数字との差だけ。「適正」「割高」の判定はしない。 */

export type Building = keyof typeof COST_BENCHMARK.solarPerKw;
export type Range = readonly [number, number];

/** 全角の数字を半角にし、数字と小数点1つだけを残す */
export function toNumberText(v: string): string {
  const half = v.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[．。]/g, ".");
  const [head, ...rest] = half.replace(/[^0-9.]/g, "").split(".");
  return rest.length ? `${head}.${rest.join("")}` : head;
}

function positive(v: string): number | null {
  const n = Number(v);
  return v !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

/** 金額（万円）。1万以上の数は、円で入れたものとして直す（1500000 → 150） */
export function toMan(v: string): { value: number; converted: boolean } | null {
  const n = positive(v);
  if (n === null) return null;
  return n >= 10000 ? { value: n / 10000, converted: true } : { value: n, converted: false };
}

/** 容量（kW・kWh）。100以上の数は、W・Wh で入れたものとして直す（4500 → 4.5） */
export function toKilo(v: string): { value: number; converted: boolean } | null {
  const n = positive(v);
  if (n === null) return null;
  return n >= 100 ? { value: n / 1000, converted: true } : { value: n, converted: false };
}

export const solarRange = (b: Building): Range => [COST_BENCHMARK.solarPerKw[b], COST_BENCHMARK.solarPerKw[b]];
export const batteryRange = (): Range => COST_BENCHMARK.batteryPerKwh;

/** 太陽光と蓄電池が一式の見積もりと並べる額（万円） */
export function setRange(b: Building, kw: number, kwh: number): Range {
  const s = COST_BENCHMARK.solarPerKw[b];
  const [low, high] = COST_BENCHMARK.batteryPerKwh;
  return [kw * s + kwh * low, kw * s + kwh * high];
}

export type Side = "above" | "below" | "within";

/** 範囲の外なら、近いほうの端との差。画面に出す桁で丸めてから比べる */
export function compare(value: number, [low, high]: Range, digits = 1): { side: Side; diff: number } {
  const r = (n: number) => Math.round(n * 10 ** digits) / 10 ** digits;
  if (r(value) > r(high)) return { side: "above", diff: r(r(value) - r(high)) };
  if (r(value) < r(low)) return { side: "below", diff: r(r(low) - r(value)) };
  return { side: "within", diff: 0 };
}

export function fmt(n: number, digits = 1): string {
  return n.toLocaleString("ja-JP", { maximumFractionDigits: digits });
}
export function fmtRange([low, high]: Range, digits = 1): string {
  return fmt(low, digits) === fmt(high, digits) ? fmt(low, digits) : `${fmt(low, digits)}〜${fmt(high, digits)}`;
}

/** 計算した値を、下の診断のフォームの「見積もりについて」に渡す（画面の中だけ。どこにも送らない） */
export const QUOTE_NOTE_EVENT = "ss:quote-note";
