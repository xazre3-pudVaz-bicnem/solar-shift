import type { Topic } from "./topics";

/**
 * 事実シート（docs/VERIFIED_FACTS.md）のうち、題材に関係する節だけを選ぶ（2026-12-10 から）。
 *
 * ねらい：API の入力のトークンを減らす。事実シートは約6万字（約5.2万トークン）あり、12/10 の回では、
 * 書き直し・読み直しのたびに全文を送っていたことが、1本あたりの費用の半分近くを占めていた。
 *
 * 決まり：
 * - 決定的。同じ事実シートと同じ題材からは、いつも同じ文字列ができる（モデルは呼ばない）。
 *   同じ記事の2回目からの書き直し・読み直しは、同じ文字列なのでキャッシュから読める。
 * - 最初の原稿・書き直し・読み直しには、まったく同じ部分集合を渡す（generate.ts）。
 * - 機械の検査（数値・出典・「」の引用・電話番号）も、この部分集合から作った索引で行う。
 *   部分集合の外の事実は「渡していない」＝根拠にならない（必須のまま。検査は緩めない）。
 * - 選び方：いつも渡す節（運営者・葛飾区の助成の概要と案内・書かないこと）＋ 題材のカテゴリ・必須のリンク・
 *   題材の文（題名・狙う検索・切り口・searchIntent・factsUsed）に当たる組＋ factsUsed が載っている節。
 *   H3 の節を選んだら、その上の H2 の節（前置きと出典）も渡す。
 * - どの組にも入っていない節（あとから足された節）は、安全のため、いつも渡す（scripts/blog-facts-subset-selftest.ts が、
 *   そういう節が無いことを確かめる。足したら、この表に組を足す）。
 * - factsUsed（自動の題材が根拠にする事実シートの文）が事実シートに見つからない題材は、書かない（generate.ts が保留にする）。
 */

/** 題材のうち、選ぶのに使う項目 */
export type FactTopic = Pick<Topic, "category" | "title" | "intent" | "angle" | "links"> & Partial<Pick<Topic, "searchIntent" | "factsUsed">>;

export interface FactGroup {
  /** 記録・試験で使う名前 */
  id: string;
  /** 何の節か（説明） */
  label: string;
  /** この組に入る節の見出し（# を除いた文字列に当てる） */
  headings: RegExp[];
  /** いつも渡す */
  always?: boolean;
  /** 題材のカテゴリがこれなら渡す */
  categories?: string[];
  /** 題材の必須のリンク（topic.links）にこれがあれば渡す */
  links?: string[];
  /** 題材の文に当たれば渡す */
  words?: RegExp;
  /** この組を渡すときに、一緒に渡す組（節の中で「下の〜の節」と参照している先など） */
  with?: string[];
}

/**
 * 組の表。見出しの並びは事実シートの順。どの節も、少なくとも1つの組に入る（試験で確かめる。いくつかの組に入る節もある）。
 * 2026-12-10 に、公開済みの 43 本が使った出典・数値・主張で確かめて決めた（scripts/blog-facts-subset-selftest.ts）。
 */
export const FACT_GROUPS: readonly FactGroup[] = [
  {
    id: "base",
    label: "運営者（SOLAR SHIFT）・葛飾区のかつしかエコ助成金（概要と案内）・施工事例・書かないこと",
    always: true,
    headings: [/^サービス（SOLAR SHIFT）/, /かつしかエコ助成金$/, /^葛飾区の案内（事前協議分）で確認したこと/, /^施工事例/, /^数値を書かないこと/, /^絶対に書かないこと/],
  },
  {
    id: "page-only",
    label: "固定ページの道具だけで使う数字（記事には書かないので、選ぶ条件を持たない＝渡さない）",
    headings: [/^見積もりの単価と並べる、国の資料の数字/, /^23区の太陽光の設置率/],
  },
  {
    id: "katsushika-procedure",
    label: "葛飾区の手続き（郵送・不備・控え／よくあるご質問／交付までの目安／手続代行者への措置）",
    headings: [/^葛飾区の案内（事前協議分）：郵送/, /^葛飾区の「よくあるご質問」/, /^交付額確定通知書/, /^手続代行者/],
    categories: ["katsushika-subsidy", "install-maintenance"],
    links: ["/subsidy/katsushika", "/flow", "/faq"],
    words: /かつしかエコ|葛飾区の(助成|補助)|区の(助成|補助)|事前協議|回答書|完了報告|交付額|必要書類|納税証明|郵送|二世帯|申請|申込|業者|委託|名乗/,
  },
  {
    id: "katsushika-docs",
    label: "葛飾区の必要書類（太陽光・蓄電池）",
    headings: [/^太陽光発電システムの必要書類/, /^蓄電池の必要書類/],
    categories: ["katsushika-subsidy", "install-maintenance", "battery", "tokyo-subsidy"],
    links: ["/subsidy/katsushika", "/flow", "/faq", "/battery"],
    words: /かつしかエコ|葛飾区の(助成|補助)|区の(助成|補助)|事前協議|完了報告|必要書類|書類|蓄電池|JET|認証|SII|見積/,
  },
  {
    id: "tokyo-solar",
    label: "東京都の太陽光の助成（事業・手引き・事業のページ）",
    headings: [/家庭における太陽光発電導入促進事業/, /^東京都の手引きで確認したこと（太陽光）/, /^東京都の太陽光の事業のページ/, /^東京都：申請の状況の調べ方/],
    categories: ["katsushika-subsidy", "tokyo-subsidy"],
    links: ["/subsidy/tokyo", "/subsidy"],
    words: /東京都[^。\s]{0,12}(助成|補助)|都の(助成|補助)|クール・ネット|併用|新築|建売|陸屋根|架台|防水|機能性PV|瑕疵/,
  },
  {
    id: "tokyo-payment",
    label: "東京都の助成の実績報告：金融機関発行の証明書等・支払い方法",
    headings: [/^東京都：実績報告で出す「金融機関発行の証明書等」/, /^東京都：支払い方法と、支払う人/],
    words: /支払|ローン|クレジット|現金|金融機関|領収/,
  },
  {
    id: "tokyo-battery",
    label: "東京都の蓄電池の助成（事業・実施要綱・交付要綱）",
    headings: [/家庭における蓄電池導入促進事業/, /^東京都の実施要綱で確認したこと（蓄電池/, /^東京都の交付要綱で確認したこと（蓄電池）/],
    categories: ["katsushika-subsidy", "tokyo-subsidy", "battery", "blackout"],
    links: ["/subsidy/tokyo", "/subsidy", "/battery", "/solar-battery", "/guide/battery-how-to-choose", "/guide/battery-merit-demerit"],
    words: /蓄電池/,
  },
  {
    id: "v2h",
    label: "V2H（東京都の助成・国の CEV 補助金）",
    headings: [/V2H普及促進事業/, /CEV補助金/],
    categories: ["v2h"],
    links: ["/v2h"],
    words: /V2H|電気自動車|EV|充放電|CEV/,
    with: ["tokyo-payment"],
  },
  {
    id: "national-battery",
    label: "国の DR 家庭用蓄電池事業・2027年度の家庭用蓄電池の補助（予算案）・SII の蓄電システム登録基準",
    headings: [/DR家庭用蓄電池事業/, /^国：2027年度の家庭用蓄電池の補助/, /^SII の蓄電システム登録基準/],
    categories: ["battery", "product-comparison"],
    links: ["/products", "/products/battery"],
    words: /SII|DR|登録基準|登録機器|ディマンドリスポンス|国の(補助|制度|助成)|併用/,
  },
  {
    id: "national-ecocute-2027",
    label: "国の2027年度の給湯器の補助（予算案）のうち、太陽光の電気に関係する要件",
    headings: [/^国：2027年度の給湯器の補助/],
    words: /エコキュート|給湯|お湯|昼間沸き上げ/,
  },
  {
    id: "mirai-eco-reform",
    label: "国のみらいエコ住宅2026事業（リフォームで蓄電池を設置する場合・手続きの期間）",
    headings: [/^国：みらいエコ住宅2026事業$/, /^みらいエコ住宅2026事業：/],
    categories: ["katsushika-subsidy", "tokyo-subsidy", "battery", "energy-saving"],
    words: /蓄電池|リフォーム|みらいエコ|国の(補助|制度|助成)|併用/,
  },
  {
    id: "new-house",
    label: "新築・省エネ住宅（葛飾区の高断熱住宅・東京ゼロエミ住宅・戸建ZEH・みらいエコ住宅の新築）",
    headings: [/^葛飾区：高断熱住宅/, /^東京都：東京ゼロエミ住宅/, /^国：戸建ZEH支援事業/, /^国：みらいエコ住宅2026事業（新築/],
    categories: ["energy-saving"],
    words: /新築|ZEH|ゼロエミ|高断熱|断熱|省エネ住宅|注文住宅|建売/,
  },
  {
    id: "fit",
    label: "FIT（買取価格・期間）・卒FIT・売電の仕組み",
    headings: [/^FIT（/, /^買取期間が終わったあと/, /^発電量の考え方/, /^売電の仕組み/],
    categories: ["fit", "electricity-bill", "solar", "energy-saving"],
    links: ["/guide/selling-electricity", "/guide/post-fit", "/solar-battery", "/solar"],
    words: /FIT|売電|買取|卒FIT|固定価格|余剰|自家消費|出力制御|調達価格|電気代/,
    with: ["assumptions"],
  },
  {
    id: "fit-transfer",
    label: "FIT認定の名義変更（家の売買・相続）",
    headings: [/^FIT認定の名義変更/],
    links: ["/guide/post-fit"],
    words: /名義変更|相続|中古住宅|譲渡|住み替え|(家|住宅)を(買|売)|廃止届|撤去/,
  },
  {
    id: "surcharge",
    label: "再エネ賦課金",
    headings: [/^再エネ賦課金/],
    categories: ["fit", "electricity-bill", "energy-saving"],
    links: ["/guide/renewable-energy-surcharge", "/guide/all-electric", "/guide/selling-electricity"],
    words: /賦課金|電気代|電気料金|オール電化/,
    with: ["fit"],
  },
  {
    id: "assumptions",
    label: "住宅用太陽光発電の想定値（国の委員会）",
    headings: [/^住宅用太陽光発電の想定値/],
    categories: ["solar", "fit", "electricity-bill"],
    links: ["/guide/solar-cost", "/simulation"],
    words: /発電量|想定値|kWh\/年|年間の?発電|設備利用率|元が取れ|回収|シミュレーション|設置費用|初期費用/,
  },
  {
    id: "mandate",
    label: "東京都の太陽光設置義務化",
    headings: [/^東京都の太陽光設置義務化/, /^東京都の設置義務化：/],
    links: ["/guide/tokyo-solar-mandate"],
    words: /義務化|設置義務|義務|出力制御/,
  },
  {
    id: "safety",
    label: "太陽光パネルの安全性・保険・撤去・出力制御（東京都のQ&A）",
    headings: [/^太陽光パネルの安全性・保険・撤去/],
    categories: ["install-maintenance", "fit"],
    links: ["/guide/solar-safety", "/guide/maintenance"],
    words: /安全|保険|撤去|廃棄|リサイクル|火災|雨漏り|防水|台風|地震|積雪|反射|有害|出力制御|廃止|返還|耐用年数|掃除|点検|発電量|10年|再申請/,
  },
  {
    id: "zero-yen",
    label: "初期費用ゼロのサービス（リース・PPA）と、自己所有・PPA・リースの違い",
    headings: [/^初期費用ゼロのサービス/, /^自己所有・PPA・リースの違い/],
    links: ["/guide/zero-yen-solar"],
    words: /PPA|リース|初期費用ゼロ|0円|ゼロ円|レンタル|自己所有|キャッシュバック/,
  },
  {
    id: "local",
    label: "葛飾区の地域情報・区の公共施設の太陽光発電",
    headings: [/^葛飾区の地域情報/, /^区の公共施設の太陽光発電/],
    categories: ["blackout", "battery"],
    links: ["/area/katsushika", "/guide/blackout"],
    words: /地域|地形|人口|水害|浸水|ハザード|洪水|海抜|公共施設|区内の|発電量|設置場所/,
  },
  {
    id: "roof-map",
    label: "東京ソーラー屋根台帳と、葛飾区の太陽光の設置状況",
    headings: [/^東京ソーラー屋根台帳/],
    categories: ["solar"],
    links: ["/guide/roof-conditions"],
    words: /屋根台帳|ソーラー屋根|設置状況|日射|載せられる/,
    with: ["roof", "jpea-flow"],
  },
  {
    id: "jpea-basics",
    label: "機器の耐用年数・住宅用太陽光発電システムの構成（業界団体）",
    headings: [/^機器の耐用年数/, /^住宅用太陽光発電システムの構成/],
    categories: ["solar", "battery", "install-maintenance", "product-comparison", "fit"],
    links: ["/solar", "/products", "/products/solar", "/guide/maintenance", "/guide/roof-conditions"],
    words: /寿命|耐用|交換|劣化|パワコン|パワーコンディショナ|構成|撤去|保証|陸屋根|架台|屋根置き|設置方法/,
  },
  {
    id: "jpea-flow",
    label: "設置までの流れと、業者を選ぶときの確認点（業界団体）",
    headings: [/^設置までの流れと、業者を選ぶときの確認点/],
    categories: ["solar", "battery", "install-maintenance", "katsushika-subsidy", "fit"],
    links: ["/flow", "/guide/roof-conditions"],
    words: /業者|見積|契約|流れ|工事|現地調査|選び|訪問|勧誘|確認点|保証/,
  },
  {
    id: "jpea-maintenance",
    label: "点検と日常の確認・点検の頻度・汚れの影響（業界団体）",
    headings: [/^点検と日常の確認/, /^汚れの影響/, /^定期点検の頻度/],
    categories: ["install-maintenance", "fit"],
    links: ["/guide/maintenance"],
    words: /点検|メンテ|掃除|汚れ|日常|不具合|故障|発電量|モニタ/,
  },
  {
    id: "roof",
    label: "屋根と設置の条件（面積・重さ・方位・角度・影・パワコンの設置場所・発電量・設置費用。業界団体ほか）",
    headings: [/^屋根と設置の条件/, /^設置に必要な面積と重さ/, /^方位と角度/, /^影の影響/, /^パワーコンディショナの設置場所/, /^発電量の考え方/, /^売電の仕組み/, /^設置費用/],
    categories: ["solar", "install-maintenance"],
    links: ["/guide/roof-conditions", "/solar", "/guide/solar-cost"],
    words: /屋根|方位|角度|傾斜|影|面積|重さ|陸屋根|勾配|設置条件|現地調査|設置場所|設置費用|相場|発電量|出力制御/,
  },
  {
    id: "fire",
    label: "蓄電池設備と東京都の火災予防条例（東京消防庁）",
    headings: [/火災予防条例/],
    categories: ["battery"],
    links: ["/battery", "/guide/battery-how-to-choose"],
    words: /火災|消防|届出|設置場所|屋内|容量/,
  },
  {
    id: "blackout",
    label: "停電時の自立運転（国・業界団体）",
    headings: [/^停電時の自立運転/, /^自立運転で使える電力/],
    categories: ["blackout", "install-maintenance"],
    links: ["/guide/blackout"],
    words: /停電|自立運転|災害|非常|防災|特定負荷|全負荷|運転開始/,
  },
  {
    id: "adachi",
    label: "足立区の補助金",
    headings: [/^足立区：/],
    links: ["/area/adachi"],
    words: /足立|周辺の区|近隣|隣の区|ほかの区|他の区|区ごと|23区|周辺|JET認証|太陽電池モジュール認証|名乗|職員|訪問|委託|急が/,
  },
  {
    id: "sumida",
    label: "墨田区の助成",
    headings: [/^墨田区：/, /^墨田区のパンフレット/],
    links: ["/area/sumida"],
    words: /墨田|周辺の区|近隣|隣の区|ほかの区|他の区|区ごと|23区|周辺|JET認証|太陽電池モジュール認証|名乗|職員|訪問|委託|急が/,
  },
  {
    id: "edogawa",
    label: "江戸川区の補助金・地形・水害ハザードマップ",
    headings: [/^江戸川区：/, /^江戸川区の地形/],
    links: ["/area/edogawa"],
    words: /江戸川|周辺の区|近隣|隣の区|ほかの区|他の区|区ごと|23区|周辺|JET認証|太陽電池モジュール認証|名乗|職員|訪問|委託|急が/,
  },
  {
    id: "tax",
    label: "売電収入と税金",
    headings: [/^売電収入と税金/],
    links: ["/guide/solar-tax"],
    words: /確定申告|雑所得|所得税|固定資産税|償却資産|税金|税務|住民税/,
  },
  {
    id: "consumer",
    label: "訪問販売のルール・契約トラブルの相談窓口（消費者庁・葛飾区）",
    headings: [/^訪問販売のルール/, /^契約トラブルの相談窓口/, /^葛飾区消費生活センター/, /^消費者ホットライン/, /^太陽光発電・蓄電池の相談の件数/],
    words: /訪問|勧誘|営業|クーリング|解約|トラブル|悪質|悪徳|委託|名乗|今日限り|急か|消費生活|188|相談窓口|契約/,
  },
  {
    id: "telemarketing",
    label: "電話勧誘販売のルール（消費者庁）",
    headings: [/^電話勧誘販売のルール/],
    words: /電話勧誘|電話で勧|電話のあと|電話営業/,
    with: ["consumer"],
  },
  {
    id: "inspection-scam",
    label: "太陽光発電システムの点検商法（国民生活センター・太陽光発電協会）",
    headings: [/点検商法/],
    words: /点検商法|点検.{0,8}(義務|無料|勧誘|訪問)|無料点検|洗浄/,
    with: ["consumer"],
  },
  {
    id: "battery-scam",
    label: "家庭用蓄電池の勧誘トラブル（国民生活センター）",
    headings: [/^家庭用蓄電池の勧誘トラブル/],
    words: /蓄電池.{0,20}(勧誘|訪問|販売|トラブル|今日限り)|(勧誘|訪問|販売|トラブル|今日限り).{0,20}蓄電池/,
    with: ["consumer"],
  },
  {
    id: "defect-insurance",
    label: "住宅の瑕疵保険（国土交通省）",
    headings: [/^住宅の瑕疵保険/],
    words: /瑕疵|雨漏り|欠陥|品確法|保険/,
    with: ["safety", "tokyo-solar"],
  },
];

export interface FactSection {
  level: 2 | 3;
  /** # を除いた見出し */
  heading: string;
  /** H3 のとき、その上の H2 の節の番号 */
  parent: number | null;
  /** 事実シートの中での位置（見出しの行の先頭から、次の見出しの行の手前まで） */
  start: number;
  end: number;
  /** 入っている組（1つの節が、いくつかの組に入ることがある。無ければ空） */
  groups: string[];
}

/** 見出し（## と ###）で区切る。前置き（# の行と決まり）は、最初の ## の手前まで */
export function factSections(md: string): { preambleEnd: number; sections: FactSection[] } {
  const heads = [...md.matchAll(/^(#{2,3})[ \t]+(.+?)\r?$/gm)];
  const sections: FactSection[] = [];
  let parent: number | null = null;
  heads.forEach((m, i) => {
    const level = m[1].length as 2 | 3;
    const heading = m[2].trim();
    if (level === 2) parent = sections.length;
    const groups = FACT_GROUPS.filter((g) => g.headings.some((re) => re.test(heading))).map((g) => g.id);
    sections.push({ level, heading, parent: level === 3 ? parent : null, start: m.index!, end: i + 1 < heads.length ? heads[i + 1].index! : md.length, groups });
  });
  return { preambleEnd: heads.length > 0 ? heads[0].index! : md.length, sections };
}

/** 事実シートの文の比べ方（auto-topics.ts の factsUsed の検査と同じ）：全角・半角をそろえ、空白・かぎかっこ・先頭の「- 」・末尾の「。」を除く */
export function normQuote(s: string): string {
  return String(s)
    .normalize("NFKC")
    .replace(/^[-・*\s]+/, "")
    .replace(/[\s「」『』"'“”]/g, "")
    .replace(/。$/, "");
}

export interface FactSubset {
  /** 渡す事実シート（前置き＋選んだ節。事実シートの順・元の文字のまま） */
  text: string;
  /** 選んだ節の見出し（事実シートの順） */
  headings: string[];
  /** 選んだ組 */
  groups: string[];
  /** 事実シートのどの節にも見つからなかった factsUsed（あれば、その題材は書かない） */
  missingFacts: string[];
  /** どの組にも入っていない節（あとから足された節。安全のため渡している） */
  unassigned: string[];
  chars: number;
  totalChars: number;
}

/** 題材の文（題名・狙う検索・切り口・searchIntent・factsUsed）。全角・半角をそろえる */
export function topicText(topic: FactTopic): string {
  return [topic.title, topic.intent, topic.angle, topic.searchIntent ?? "", ...(topic.factsUsed ?? [])].join("\n").normalize("NFKC");
}

/** 題材に当たる組（いつも渡す組と、一緒に渡す組を含む）。表の順 */
export function groupsFor(topic: FactTopic): string[] {
  const text = topicText(topic);
  const picked = new Set<string>();
  for (const g of FACT_GROUPS) {
    if (
      g.always ||
      (g.categories?.includes(topic.category) ?? false) ||
      (g.links?.some((l) => topic.links.includes(l)) ?? false) ||
      (g.words?.test(text) ?? false)
    ) {
      picked.add(g.id);
    }
  }
  // 一緒に渡す組（たどり切るまで）
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of [...picked]) {
      for (const w of FACT_GROUPS.find((g) => g.id === id)?.with ?? []) {
        if (!picked.has(w)) {
          picked.add(w);
          changed = true;
        }
      }
    }
  }
  return FACT_GROUPS.filter((g) => picked.has(g.id)).map((g) => g.id);
}

/**
 * 題材に関係する節だけの事実シートを作る（決定的）。
 * - 選んだ組の節／どの組にも入っていない節／factsUsed が載っている節を渡す。H3 を渡すときは、上の H2 も渡す。
 * - factsUsed が、事実シートのどの節にも見つからなければ missingFacts に入れる（その題材は書かない）。
 */
export function selectFacts(facts: string, topic: FactTopic): FactSubset {
  const { preambleEnd, sections } = factSections(facts);
  const groups = groupsFor(topic);
  const picked = new Set<number>();
  sections.forEach((s, i) => {
    if (s.groups.length === 0 || s.groups.some((g) => groups.includes(g))) picked.add(i);
  });

  // factsUsed：その文が載っている節を渡す（行ごとに、auto-topics.ts と同じそろえ方で比べる。前置きは、いつも渡している）
  const missingFacts: string[] = [];
  const preambleLines = facts.slice(0, preambleEnd).split(/\r?\n/).map(normQuote);
  const sectionLines = sections.map((s) => facts.slice(s.start, s.end).split(/\r?\n/).map(normQuote));
  for (const f of topic.factsUsed ?? []) {
    const q = normQuote(f);
    if (!q) continue;
    let found = preambleLines.some((l) => l.includes(q));
    sectionLines.forEach((lines, i) => {
      if (lines.some((l) => l.includes(q))) {
        picked.add(i);
        found = true;
      }
    });
    if (!found) missingFacts.push(f);
  }

  // H3 を渡すときは、その上の H2（前置きと出典）も渡す
  for (const i of [...picked]) {
    const p = sections[i].parent;
    if (p !== null) picked.add(p);
  }

  const chosen = sections.filter((_, i) => picked.has(i));
  const text = facts.slice(0, preambleEnd) + chosen.map((s) => facts.slice(s.start, s.end)).join("");
  return {
    text,
    headings: chosen.map((s) => s.heading),
    groups,
    missingFacts,
    unassigned: sections.filter((s) => s.groups.length === 0).map((s) => s.heading),
    chars: text.length,
    totalChars: facts.length,
  };
}
