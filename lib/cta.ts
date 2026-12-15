/**
 * ページの検索意図ごとの、行動喚起（CtaSection）のボタン（2026-12-15 施主の指示書 §21）。
 *
 * - 行き先はお問い合わせフォーム（他社の見積もりの相談だけは、見積書を送れる /quote-check）。?topic= で「ご相談の種類」を先に選んでおく
 *   （components/sections/ContactForm.tsx の TOPIC_BY_PARAM。補助金とサービスのページは、押したページから決まるので付けない）。
 * - 書けるのは、実際にしていることだけ。
 *   補助金の「診断」は、住宅の条件から対象になり得る制度と申請の順番を整理すること（data/faq.ts の subsidy-guarantee と同じ範囲）。
 *   交付の保証や、申請の代行は書かない。
 *   「実質負担額」は、内訳を分けた見積もりと、制度ごとの想定助成額から確かめる（区と都の金額を合算して見せない）。
 * - 押された場所は GA4 の link_location が cta のまま（docs/analytics.md）。
 */
export const INTENT_CTA = {
  /** 補助金のページ（/subsidy・/subsidy/katsushika・/subsidy/tokyo・/subsidy/national） */
  subsidy: { href: "/contact", label: "わが家で使える補助金を無料診断する" },
  /** 費用のガイド（/guide/solar-cost・/guide/battery-cost） */
  cost: { href: "/contact?topic=estimate", label: "補助金適用後の実質負担額を確認する" },
  /** サービスのページ（components/sections/ServiceLayout.tsx） */
  service: { href: "/contact", label: "無料の現地調査・見積もりを依頼する" },
  /** 業者を探す人のページ（/area/katsushika） */
  quoteReview: { href: "/quote-check", label: "他社の見積もりを無料で診断する" },
  /** 施工事例（/works・/works/[slug]） */
  works: { href: "/contact?topic=estimate", label: "同じような住宅での設置費用を相談する" },
} as const;
