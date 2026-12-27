/**
 * 東京23区で、太陽光パネルがある建物の割合。/guide/tokyo-solar-rate とエリアのページ（/area/◯◯）が読む。
 *
 * - WARD_RATES … 東京都太陽光現況調査（環境局、2026年1月）を載せた、都の指針（第3版・令和8年4月）の表3。
 *   分母は、東京ソーラー屋根台帳で「適」（1,260kWh/(㎡・年)以上の日射量が見込まれる）とされた建築物。住宅以外の建物も入る。
 *   区部の航空写真は2023年のもの。rate は表に載っている設置率（％）。
 * - OWNED_HOUSE_RATES・OWNED_HOUSE_BY_WARD … 総務省統計局「令和5年住宅・土地統計調査」第29-2表。
 *   2023年10月1日の、戸建ての持ち家のうち「太陽光を利用した発電機器あり」の推計。標本調査なので、区ごとの値には幅がある。
 *
 * 数字を直すときは、docs/VERIFIED_FACTS.md の「23区の太陽光の設置率」も直す。
 * 記事の自動生成には渡さない（lib/blog-generator/fact-subset.ts の page-only）。
 */

/** 2つの資料を開いて確かめた日 */
export const SOLAR_RATE_CHECKED_AT = "2026-12-27";

export interface WardRate {
  name: string;
  /** 「適」の建築物（棟） */
  suitable: number;
  /** そのうち、太陽光パネルの設置がある建築物（棟） */
  installed: number;
  /** 設置率（％） */
  rate: number;
}

const WARD_RATES: WardRate[] = [
  { name: "千代田区", suitable: 2212, installed: 118, rate: 5.33 },
  { name: "中央区", suitable: 2672, installed: 108, rate: 4.04 },
  { name: "港区", suitable: 11399, installed: 547, rate: 4.8 },
  { name: "新宿区", suitable: 33002, installed: 1389, rate: 4.21 },
  { name: "文京区", suitable: 23454, installed: 1066, rate: 4.55 },
  { name: "台東区", suitable: 14536, installed: 353, rate: 2.43 },
  { name: "墨田区", suitable: 30676, installed: 854, rate: 2.78 },
  { name: "江東区", suitable: 34329, installed: 1122, rate: 3.27 },
  { name: "品川区", suitable: 48646, installed: 1730, rate: 3.56 },
  { name: "目黒区", suitable: 45251, installed: 1980, rate: 4.38 },
  { name: "大田区", suitable: 124101, installed: 4965, rate: 4.0 },
  { name: "世田谷区", suitable: 169104, installed: 9119, rate: 5.39 },
  { name: "渋谷区", suitable: 27340, installed: 1050, rate: 3.84 },
  { name: "中野区", suitable: 56408, installed: 2207, rate: 3.91 },
  { name: "杉並区", suitable: 116592, installed: 5656, rate: 4.85 },
  { name: "豊島区", suitable: 39986, installed: 1608, rate: 4.02 },
  { name: "北区", suitable: 52288, installed: 1767, rate: 3.38 },
  { name: "荒川区", suitable: 29789, installed: 877, rate: 2.94 },
  { name: "板橋区", suitable: 80939, installed: 3445, rate: 4.26 },
  { name: "練馬区", suitable: 149992, installed: 7657, rate: 5.1 },
  { name: "足立区", suitable: 131231, installed: 7138, rate: 5.44 },
  { name: "葛飾区", suitable: 94964, installed: 4757, rate: 5.01 },
  { name: "江戸川区", suitable: 120779, installed: 4401, rate: 3.64 },
];

/** 設置率の高い順 */
export const WARD_RANKING: WardRate[] = [...WARD_RATES].sort((a, b) => b.rate - a.rate);

/** 23区の合計（当サイトで合計した） */
export const WARD_TOTAL: WardRate = (() => {
  const suitable = WARD_RATES.reduce((n, w) => n + w.suitable, 0);
  const installed = WARD_RATES.reduce((n, w) => n + w.installed, 0);
  return { name: "23区の合計", suitable, installed, rate: Math.round((installed / suitable) * 10000) / 100 };
})();

/** その区の数字と、23区での順位（高いほうから）。23区の外の名前には undefined */
export function wardRate(name: string): (WardRate & { rank: number }) | undefined {
  const i = WARD_RANKING.findIndex((w) => w.name === name);
  return i === -1 ? undefined : { ...WARD_RANKING[i], rank: i + 1 };
}

/** 「5.10」「4.00」のように、小数点以下2桁にそろえる */
export const rateText = (rate: number) => rate.toFixed(2);

/** 都内全域（島しょ部を除く）の、「適」と「条件付き適」の建築物 */
export const TOKYO_ALL = { suitable: 2669029, installed: 137190, rate: 5.14, sinceLastSurvey: 0.9, lastSurvey: "2017年度" } as const;

/** 戸建ての持ち家のうち、太陽光発電がある家の割合（国の調査・2023年10月1日）。percent は小数点以下1桁に丸めた */
export const OWNED_HOUSE_RATES = [
  { label: "全国", houses: 27227900, solar: 2453800, percent: 9.0 },
  { label: "埼玉県", houses: 1636400, solar: 134400, percent: 8.2 },
  { label: "千葉県", houses: 1371000, solar: 109000, percent: 8.0 },
  { label: "神奈川県", houses: 1601700, solar: 108400, percent: 6.8 },
  { label: "東京都", houses: 1644700, solar: 91600, percent: 5.6 },
  { label: "東京23区", houses: 898200, solar: 36600, percent: 4.1 },
] as const;

/** 同じ調査の、対応している区の値 */
export const OWNED_HOUSE_BY_WARD: Record<string, { houses: number; solar: number; percent: number }> = {
  葛飾区: { houses: 66930, solar: 2750, percent: 4.1 },
  足立区: { houses: 87450, solar: 4710, percent: 5.4 },
  江戸川区: { houses: 79380, solar: 2630, percent: 3.3 },
  墨田区: { houses: 21410, solar: 450, percent: 2.1 },
};
