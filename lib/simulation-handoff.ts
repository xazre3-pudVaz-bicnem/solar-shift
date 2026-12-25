/**
 * 補助金シミュレーターの条件を、お問い合わせフォームへ渡す（/contact?from=simulation&...）。
 *
 * - 渡すのは、選んだ条件だけ（住所エリア・住宅区分・容量・V2H・HEMS・工事を始めたい月）。想定助成額・入力した経費は渡さない。
 * - フォームは、受け取った条件を「ご相談内容」に書き込んで開く。お客様は送る前に書き換えられる。
 * - URL に入るのは選択肢と数字だけなので、個人の情報は入らない。
 * - このファイルはお問い合わせフォーム（クライアント）からも読むので、ほかのモジュールを import しない（配信する JS を増やさない）。
 */

export interface SimulationHandoff {
  area: "katsushika" | "tokyo-other";
  housing: "existing" | "new";
  solarKw: number;
  batteryKwh: number;
  v2h: boolean;
  hems: boolean;
  /** 工事を始めたい時期（YYYY-MM）。未定なら空か省略 */
  when?: string;
}

const MONTH = /^(20\d{2})-(0[1-9]|1[0-2])$/;

export function simulationContactHref(i: SimulationHandoff): string {
  const q = new URLSearchParams({
    from: "simulation",
    area: i.area,
    housing: i.housing,
    solar: String(i.solarKw),
    battery: String(i.batteryKwh),
    v2h: i.v2h ? "1" : "0",
    hems: i.hems ? "1" : "0",
    ...(i.when && MONTH.test(i.when) ? { when: i.when } : {}),
  });
  return `/contact?${q.toString()}`;
}

/**
 * TOP の「導入モデル」（data/price-models.ts・components/sections/PriceModels.tsx）の名前と、例の容量。
 * お問い合わせフォーム（クライアント）でも読むので、ここに置く（金額・画像は data/price-models.ts）。
 * フォームへ渡すのは id だけ（/contact?from=model&model=solar-battery）。
 */
export const PRICE_MODEL_BASICS = {
  solar: { name: "太陽光発電のみ", solarKw: 5, batteryKwh: 0, existingSolar: false, ecocute: false },
  "battery-retrofit": { name: "蓄電池の後付け", solarKw: 0, batteryKwh: 7, existingSolar: true, ecocute: false },
  "solar-battery": { name: "太陽光発電＋蓄電池", solarKw: 5, batteryKwh: 7, existingSolar: false, ecocute: false },
  "solar-ecocute": { name: "太陽光発電＋エコキュート", solarKw: 5, batteryKwh: 0, existingSolar: false, ecocute: true },
} as const;

export type PriceModelId = keyof typeof PRICE_MODEL_BASICS;

/** 例の容量の書き方（例：太陽光5kW・蓄電池7kWh／太陽光は設置済み・蓄電池7kWh） */
export function modelExample(id: PriceModelId): string {
  const m = PRICE_MODEL_BASICS[id];
  const parts = [
    m.existingSolar ? "太陽光は設置済み" : m.solarKw > 0 ? `太陽光${m.solarKw}kW` : "",
    m.batteryKwh > 0 ? `蓄電池${m.batteryKwh}kWh` : "",
    m.ecocute ? "エコキュート" : "",
  ].filter(Boolean);
  return parts.join("・");
}

export function modelContactHref(id: PriceModelId): string {
  return `/contact?from=model&model=${id}`;
}

/** URL の検索部分から、導入モデルを読む。モデルから来たのでなければ null（知らない id も null） */
export function parseModelHandoff(search: string): PriceModelId | null {
  const q = new URLSearchParams(search);
  if (q.get("from") !== "model") return null;
  const id = q.get("model") ?? "";
  return Object.prototype.hasOwnProperty.call(PRICE_MODEL_BASICS, id) ? (id as PriceModelId) : null;
}

/** 「ご相談内容」に書き込む文 */
export function modelHandoffMessage(id: PriceModelId): string {
  return [`導入モデル「${PRICE_MODEL_BASICS[id].name}」（例：${modelExample(id)}）を見て、見積もりを依頼します。`, "・住宅の条件：（分かる範囲でご記入ください）"].join("\n");
}

/** 容量は 0〜50 に収め、小数第2位までにする（シミュレーターの入力の範囲と同じ） */
function capacity(v: string | null): number | null {
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(50, Math.max(0, n)) * 100) / 100;
}

/** URL の検索部分から条件を読む。シミュレーターから来たのでなければ null */
export function parseSimulationHandoff(search: string): SimulationHandoff | null {
  const q = new URLSearchParams(search);
  if (q.get("from") !== "simulation") return null;
  const area = q.get("area");
  const housing = q.get("housing");
  const solarKw = capacity(q.get("solar"));
  const batteryKwh = capacity(q.get("battery"));
  if ((area !== "katsushika" && area !== "tokyo-other") || (housing !== "existing" && housing !== "new") || solarKw === null || batteryKwh === null) return null;
  const when = q.get("when") ?? "";
  return { area, housing, solarKw, batteryKwh, v2h: q.get("v2h") === "1", hems: q.get("hems") === "1", when: MONTH.test(when) ? when : "" };
}

/** フォームの「ご住所のエリア」の選択肢 */
export function handoffAreaLabel(h: SimulationHandoff): string {
  return h.area === "katsushika" ? "葛飾区" : "その他の東京都内";
}

/** 「ご相談内容」に書き込む文 */
export function handoffMessage(h: SimulationHandoff): string {
  const m = MONTH.exec(h.when ?? "");
  return [
    "補助金シミュレーターで試算した条件で、見積もりを依頼します。",
    `・住所エリア：${h.area === "katsushika" ? "東京都葛飾区" : "東京都（葛飾区以外）"}`,
    `・住宅区分：${h.housing === "existing" ? "既存住宅" : "新築住宅"}`,
    `・太陽光発電：${h.solarKw > 0 ? `${h.solarKw}kW` : "導入しない"}`,
    `・蓄電池：${h.batteryKwh > 0 ? `${h.batteryKwh}kWh` : "導入しない"}`,
    `・V2H：${h.v2h ? "導入する" : "導入しない"}／HEMS：${h.hems ? "導入する" : "導入しない"}`,
    ...(m ? [`・工事を始めたい時期：${m[1]}年${Number(m[2])}月ごろ`] : []),
  ].join("\n");
}
