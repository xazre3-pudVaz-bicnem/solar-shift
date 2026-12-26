/**
 * 太陽光発電・蓄電池の消費生活相談（東京都「令和7年度消費生活相談概要」2026年7月28日・資料編の11ページ）。
 * 都内の消費生活センター等が受けた相談を、東京都が PIO-NET のデータで集計したもの（2026年4月30日時点の登録分）。
 * /guide/contract-trouble の図と本文が読む。次の年度の概要が出たら（例年7月末）、1年ぶんを足して直す。
 */
export const SOLAR_CONSULTATIONS = {
  sourceName: "東京都「令和7年度消費生活相談概要」",
  /** 公表の日 */
  publishedOn: "2026-07-28",
  years: [
    { label: "令和3年度", short: "3年度", count: 184 },
    { label: "令和4年度", short: "4年度", count: 219 },
    { label: "令和5年度", short: "5年度", count: 468 },
    { label: "令和6年度", short: "6年度", count: 875 },
    { label: "令和7年度", short: "7年度", count: 1049 },
  ],
  /** 相談の内容に付けられた言葉（複数選択）の上位。「家庭訪販」は、家庭への訪問販売 */
  keywords: [
    { label: "家庭への訪問販売", count: 512 },
    { label: "信用性", count: 329 },
    { label: "約束不履行", count: 186 },
    { label: "契約書・書面", count: 180 },
    { label: "解約", count: 164 },
    { label: "高価格・料金", count: 145 },
    { label: "説明不足", count: 140 },
  ],
  /** 契約購入金額の平均（万円） */
  averageManYen: 463,
} as const;
