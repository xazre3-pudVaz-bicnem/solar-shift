import type { ImageKey } from "@/data/images";
import { PRICE_MODEL_BASICS, type PriceModelId } from "@/lib/simulation-handoff";

/**
 * TOP の「導入モデル」（components/sections/PriceModels.tsx）。2026-12-15 の施主の指示書（料金・実質負担額の強化）。
 *
 * 料金（priceTaxIncluded など）は、施主から SOLAR SHIFT の実際の料金が届くまで null のままにする。
 * - null の間は、画面に「現地調査のあと、内訳つきでお見積もり」と出し、補助金を引いた負担額も出さない。
 * - 仮の金額・相場の金額・他社の金額を、ここに入れない（架空の自社価格になる。景品表示法の有利誤認のおそれ）。
 * - 料金を入れるときは、税込の総額・税抜の助成対象経費・含まれるもの・前提（屋根・足場・機種）をそろえて入れる。
 *   すると、葛飾区の蓄電池（経費の1/4）と、区と都の合計の上限（助成対象経費）を当てた「補助金を引いた負担額」が出る。
 *   docs/VERIFIED_FACTS.md の「サービス」の節にも、受け取った日と一緒に書く。
 *
 * 名前と例の容量は lib/simulation-handoff.ts の PRICE_MODEL_BASICS（お問い合わせフォームでも使うため）。
 */
export interface PriceModel {
  id: PriceModelId;
  name: string;
  /** 一言（どんな家に向くか。断定しない） */
  lead: string;
  solarKw: number;
  batteryKwh: number;
  existingSolar: boolean;
  ecocute: boolean;
  /** SOLAR SHIFT の工事費込みの価格（税込・円）。施主から届くまで null */
  priceTaxIncluded: number | null;
  /** 補助金の計算に使う助成対象経費（税抜・円）。料金と一緒に受け取る */
  eligibleCostTaxExcluded: number | null;
  /** 蓄電池の助成対象経費（税抜・円）。蓄電池を含むモデルだけ */
  batteryCostTaxExcluded: number | null;
  /** 料金に含まれるもの（施主から受け取る。例：機器・架台・電気工事・足場・申請の書類の準備） */
  includes: string[] | null;
  /** 料金の前提（施主から受け取る。例：「切妻屋根・2階建て・足場あり」） */
  priceNote: string | null;
  icon: ImageKey;
  /** 詳しいページ */
  detailHref: string;
  detailLabel: string;
}

const base = (id: PriceModelId) => ({ id, ...PRICE_MODEL_BASICS[id], priceTaxIncluded: null, eligibleCostTaxExcluded: null, batteryCostTaxExcluded: null, includes: null, priceNote: null });

export const priceModels: PriceModel[] = [
  {
    ...base("solar"),
    lead: "まず太陽光から。昼の電気を自宅で使い、余りを売電します。",
    icon: "iconHouseSolar",
    detailHref: "/solar",
    detailLabel: "葛飾区の太陽光発電の設置",
  },
  {
    ...base("battery-retrofit"),
    lead: "太陽光がすでにある家に。売電の単価が下がった後や、停電への備えに。",
    icon: "iconGHouseBattery",
    detailHref: "/solar-battery",
    detailLabel: "後付け・増設の考え方",
  },
  {
    ...base("solar-battery"),
    lead: "工事と申請を1回にまとめます。葛飾区の併設加算の対象です。",
    icon: "iconHouseBattery",
    detailHref: "/solar-battery",
    detailLabel: "太陽光＋蓄電池のセット導入",
  },
  {
    ...base("solar-ecocute"),
    lead: "オール電化の家に。昼の余った電気でお湯を沸かす使い方があります。",
    icon: "iconGSunPanelLeaf",
    detailHref: "/guide/all-electric",
    detailLabel: "オール電化と太陽光",
  },
];

/** 料金の入ったモデルがあるか（無ければ、区画の見出しと説明を「補助金と効果の目安」にする） */
export const hasModelPrices = priceModels.some((m) => m.priceTaxIncluded !== null);
