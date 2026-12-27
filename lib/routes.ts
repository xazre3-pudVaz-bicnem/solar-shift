import { siteConfig } from "./site";

/**
 * 固定ページの一覧（sitemap.xml・内部リンク検証・自動生成記事のリンク許可リスト・OG画像が共有する）。
 * route を追加・削除したら必ずここを更新する。
 *
 * updatedAt … sitemap.xml の lastmod・画面の「最終更新」・構造化データの dateModified が、この日付を使う（routeUpdatedAt）。
 * ogTitle … SNS で共有されたときの画像（/og/…）に大きく出す見出し。「｜」より後ろは小さめの副題になる。
 */
export interface StaticRoute {
  path: string;
  priority: number;
  changeFrequency: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  ogTitle: string;
  /**
   * そのページの内容を、最後に直した日（YYYY-MM-DD）。無ければ siteConfig.contentUpdatedAt。
   * 内容を変えたときだけ進める（日付だけを進めない。ビルドした日を入れない）。
   */
  updatedAt?: string;
}

export const STATIC_ROUTES: StaticRoute[] = [
  { path: "/", priority: 1.0, changeFrequency: "weekly", ogTitle: "葛飾区の太陽光発電・蓄電池ならSOLAR SHIFT｜設置・補助金・無料見積もり", updatedAt: "2026-12-15" },
  { path: "/subsidy", priority: 0.9, changeFrequency: "weekly", ogTitle: "太陽光・蓄電池の補助金はどれが使える？｜葛飾区・東京都・国の選び方", updatedAt: "2026-12-26" },
  { path: "/subsidy/katsushika", priority: 1.0, changeFrequency: "weekly", ogTitle: "葛飾区の太陽光・蓄電池補助金｜かつしかエコ助成金の金額・条件・申請", updatedAt: "2026-12-18" },
  { path: "/subsidy/tokyo", priority: 0.9, changeFrequency: "weekly", ogTitle: "東京都の太陽光・蓄電池補助金｜クール・ネット東京の家庭向け助成", updatedAt: "2026-12-26" },
  { path: "/subsidy/national", priority: 0.7, changeFrequency: "weekly", ogTitle: "国の太陽光・蓄電池補助金｜DR補助金・CEV補助金・みらいエコ住宅の現状", updatedAt: "2026-12-26" },
  { path: "/simulation", priority: 0.9, changeFrequency: "weekly", ogTitle: "東京都の蓄電池・太陽光 補助金シミュレーション｜葛飾区の助成額も試算", updatedAt: "2026-12-26" },
  { path: "/solar", priority: 0.8, changeFrequency: "monthly", ogTitle: "葛飾区の太陽光発電の設置｜費用・補助金・容量の決め方", updatedAt: "2026-12-14" },
  { path: "/battery", priority: 0.8, changeFrequency: "monthly", ogTitle: "葛飾区の家庭用蓄電池の設置｜容量の選び方・費用・補助金", updatedAt: "2026-12-26" },
  { path: "/solar-battery", priority: 0.8, changeFrequency: "monthly", ogTitle: "葛飾区で太陽光＋蓄電池をセット導入｜併設加算・後付け・増設", updatedAt: "2026-12-14" },
  { path: "/v2h", priority: 0.7, changeFrequency: "monthly", ogTitle: "V2H｜電気自動車の電気を家で使う" },
  { path: "/hems", priority: 0.6, changeFrequency: "monthly", ogTitle: "HEMS｜エネルギーの見える化と葛飾区の助成" },
  { path: "/products", priority: 0.6, changeFrequency: "weekly", ogTitle: "太陽光パネル・蓄電池の選び方｜取扱メーカーと、比べるときに見る項目", updatedAt: "2026-10-05" },
  { path: "/products/solar", priority: 0.6, changeFrequency: "weekly", ogTitle: "太陽光パネルの比べ方｜出力・変換効率・保証の見方" },
  { path: "/products/battery", priority: 0.6, changeFrequency: "weekly", ogTitle: "家庭用蓄電池の比べ方｜容量・出力・負荷タイプの見方" },
  { path: "/works", priority: 0.5, changeFrequency: "weekly", ogTitle: "施工事例" },
  { path: "/reason", priority: 0.6, changeFrequency: "monthly", ogTitle: "SOLAR SHIFT が大切にしていること" },
  { path: "/flow", priority: 0.7, changeFrequency: "monthly", ogTitle: "太陽光発電・蓄電池の導入の流れ｜相談・申請・工事から運転開始まで", updatedAt: "2026-11-04" },
  { path: "/area", priority: 0.7, changeFrequency: "monthly", ogTitle: "対応エリア｜葛飾区を中心に足立区・江戸川区・墨田区" },
  { path: "/faq", priority: 0.7, changeFrequency: "monthly", ogTitle: "よくある質問｜太陽光・蓄電池・補助金", updatedAt: "2026-12-26" },
  { path: "/voice", priority: 0.4, changeFrequency: "monthly", ogTitle: "お客様の声" },
  { path: "/guide", priority: 0.7, changeFrequency: "monthly", ogTitle: "太陽光・蓄電池の導入ガイド｜費用・選び方・停電・売電", updatedAt: "2026-12-27" },
  { path: "/glossary", priority: 0.6, changeFrequency: "monthly", ogTitle: "太陽光・蓄電池・補助金の用語集｜見積書と区の案内に出てくることば", updatedAt: "2026-12-26" },
  { path: "/blog", priority: 0.7, changeFrequency: "daily", ogTitle: "ブログ｜葛飾区の太陽光・蓄電池・補助金の最新情報" },
  { path: "/company", priority: 0.6, changeFrequency: "yearly", ogTitle: "運営会社｜株式会社サイプレス", updatedAt: "2026-10-06" },
  { path: "/quote-check", priority: 0.6, changeFrequency: "monthly", ogTitle: "他社見積もりの無料診断｜太陽光・蓄電池の見積書を送るだけ", updatedAt: "2026-12-26" },
  { path: "/contact", priority: 0.6, changeFrequency: "yearly", ogTitle: "お問い合わせ・無料相談｜現地調査・お見積もりは無料", updatedAt: "2026-12-25" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly", ogTitle: "プライバシーポリシー", updatedAt: "2026-12-27" },
  { path: "/editorial-policy", priority: 0.3, changeFrequency: "yearly", ogTitle: "記事・補助金情報の編集方針", updatedAt: "2026-11-04" },
  { path: "/sitemap", priority: 0.2, changeFrequency: "monthly", ogTitle: "サイトマップ" },
];

/**
 * この一覧に無いページ（/area/◯◯ など、データから作るページ）の更新日。
 * 区の制度のページは、区の公式ページを確かめた日（data/ward-programs.ts）と、ここの日付の新しいほうを使う。
 */
export const EXTRA_UPDATED_AT: Record<string, string> = {
  "/area/katsushika": "2026-12-27",
  "/area/adachi": "2026-12-27",
  "/area/sumida": "2026-12-27",
  "/area/edogawa": "2026-12-27",
};

/** そのページの内容を最後に直した日。決めていなければ、サイト全体の基準日（siteConfig.contentUpdatedAt） */
/** 周辺の区のページの更新日：区の制度の内容を書き直した日と、ページ自体を直した日（EXTRA_UPDATED_AT）の新しいほう。公式ページを確かめただけでは進めない */
export function wardPageUpdatedAt(slug: string, contentUpdatedAt: string): string {
  const page = EXTRA_UPDATED_AT[`/area/${slug}`];
  return page && page > contentUpdatedAt ? page : contentUpdatedAt;
}

export function routeUpdatedAt(path: string): string {
  return STATIC_ROUTES.find((r) => r.path === path)?.updatedAt ?? EXTRA_UPDATED_AT[path] ?? siteConfig.contentUpdatedAt;
}
