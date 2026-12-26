/**
 * 東京都の助成の「誰でも確認画面」（申請の状況の確認）と、審査にかかる期間の目安。
 * クール・ネット東京の公式の画面・事業のページ・手引きに書かれていることだけを入れる（2026-12-26 に開いて確認）。
 * /guide/contract-trouble・/subsidy/tokyo・/faq が、ここから読む。
 *
 * - 期間は、画面の注記の「約」「程度」を付けたまま出す（混み具合と書類の不備で変わる、と画面に書かれている）
 * - 画面は年度ごとに別（URL の末尾が r8）。年度が変わったら、事業のページから新しい画面を探して直す
 * - 番号の例は、画面の注記にある書き方。実在の番号ではない
 */
export interface StatusCheck {
  id: "solar" | "battery";
  /** 機器 */
  label: string;
  /** 誰でも確認画面 */
  url: string;
  /** 事前申込受付番号の書き方の例（画面の注記） */
  numberExample: string;
  /** 交付申請兼実績報告の受付から、交付決定までの目安（画面の注記） */
  reviewPeriod: string;
}

/** 公式の画面と手引きを開いて確かめた日 */
export const STATUS_CHECK_VERIFIED_AT = "2026-12-26";

export const STATUS_CHECKS: readonly StatusCheck[] = [
  {
    id: "solar",
    label: "太陽光",
    url: "https://cnt-tokyo-co2down.viewer.kintoneapp.com/public/fam-solar-daredemo-shinsa-kakunin-r8",
    numberExample: "R8M-00000",
    reviewPeriod: "約3〜4か月",
  },
  {
    id: "battery",
    label: "蓄電池",
    url: "https://cnt-tokyo-co2down.viewer.kintoneapp.com/public/battery-daredemo-shinsa-kakunin-r8",
    numberExample: "R8B-00000",
    reviewPeriod: "2か月程度",
  },
];

/** 太陽光：交付決定通知書が届いてから、振込までの目安（手引き・画面の注記） */
export const TRANSFER_PERIOD = "約1か月程度";
