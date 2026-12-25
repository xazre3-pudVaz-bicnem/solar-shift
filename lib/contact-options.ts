/**
 * お問い合わせ（/contact）と見積もりの無料診断（/quote-check）のフォームで、画面側とサーバー側が同じものを使う選択肢と文。
 *
 * - ブラウザからも読むので、ほかのモジュールを import しない（配信する JS を増やさない）。
 * - 送信のあとの画面（components/sections/FormDone.tsx）と、お客様への受付の確認のメール（lib/contact-mail.ts）は、ここの同じ文を使う。
 * - 返信の速さ・希望どおりの日時・交付は約束しない（書けるのは、サイトのほかの場所に書いてあることだけ）。
 */

export type FormKind = "contact" | "quote_check";

/* ───────── ご相談の種類 */

export const SURVEY = "現地調査・見積もり";
/** 他社の見積もりの相談（2026-12-15 施主の指示書 §21）。見積書の画像・PDF は /quote-check（他社見積もりの無料診断）で受け付ける */
export const QUOTE_REVIEW = "他社の見積もりについて相談したい";
export const TOPICS: readonly string[] = ["補助金について", "太陽光発電について", "蓄電池について", "太陽光＋蓄電池について", "V2H・HEMSについて", SURVEY, QUOTE_REVIEW, "その他"];

/* ───────── ご連絡の方法・時間帯（任意。2026-12-25 から） */

/**
 * 電話がつながらないまま終わる相談を減らすための欄。
 * 時間帯は、営業時間（lib/site.ts の hours：9:00〜20:00）の中だけ。営業時間を変えたら、ここも直す（contact:selftest が確かめる）。
 */
export const PREF_MAIL = "メールでの返信を希望";
export const CONTACT_PREFS: readonly string[] = ["お電話（いつでもよい）", "お電話（9時〜12時ごろ）", "お電話（12時〜15時ごろ）", "お電話（15時〜18時ごろ）", "お電話（18時〜20時ごろ）", PREF_MAIL];

/** 選んだ連絡の方法に、要る連絡先が無いときの文。問題が無ければ空文字 */
export function prefProblem(pref: string, email: string, tel: string): string {
  if (pref === PREF_MAIL && !email) return "メールでの返信をご希望のときは、メールアドレスもご記入ください。";
  if (pref.startsWith("お電話") && !tel) return "お電話でのご連絡をご希望のときは、電話番号もご記入ください。";
  return "";
}

/* ───────── 現地調査の希望（任意。「現地調査・見積もり」を選んだときだけ出す。2026-12-25 から） */

export const SURVEY_DAYS: readonly string[] = ["平日の午前", "平日の午後", "土日・祝日の午前", "土日・祝日の午後", "いつでもよい"];

/* ───────── 送信のあとの流れ */

export interface NextStep {
  title: string;
  body: string;
}

/** お問い合わせのあとの流れ（/contact の右の列・送信のあとの画面・受付の確認のメール） */
export function contactSteps(byMail = false): NextStep[] {
  return [
    { title: "担当者からご連絡", body: `内容を確認のうえ、担当者より${byMail ? "メールで" : ""}ご連絡します。` },
    { title: "ヒアリング", body: "屋根の形状・築年数・電気の使い方・ご希望の設備を伺います。" },
    { title: "現地調査（無料）", body: "ご都合のよい日程で、屋根・分電盤・設置場所を確認します。" },
    { title: "ご提案・お見積もり", body: "内訳を分けた見積もりと、制度ごとの想定助成額をお渡しします。" },
  ];
}

/** 見積もりの診断を送ったあとの流れ（/quote-check の「診断の流れ」と同じ内容） */
export function quoteSteps(byMail = false): NextStep[] {
  return [
    { title: "担当者が確認", body: "価格の内訳・容量・型番・保証・補助金の条件・工事の内容を、区・都の要件や業界団体の確認点と照らして見ます。" },
    { title: "ご連絡", body: `内容を確認のうえ、担当者より${byMail ? "メールで" : ""}ご連絡します。気になる点と、業者に確かめたほうがよいことをお伝えします。` },
    { title: "ご希望があれば、当社のお見積もり", body: "現地調査のうえで、当社のお見積もりもお出しします。現地調査・お見積もりは無料です。" },
  ];
}

/* ───────── あると、お話が早いもの */

const PREP_BASE: readonly string[] = ["電気の使用量が分かるもの（検針票、電力会社の会員ページの画面など）", "屋根と、機器を置けそうな場所の写真", "建物の図面（あれば）"];
const PREP_BY_TOPIC: Record<string, readonly string[]> = {
  補助金について: ["工事をしたい時期のメモ（区の助成は、着工より前の手続きが要ります）", "考えている設備と容量のメモ", "屋根と、機器を置けそうな場所の写真"],
  蓄電池について: ["停電のときに使いたい家電のメモ", "蓄電池を置けそうな場所と、分電盤の写真", "すでに太陽光がある場合は、設置した年と機器の型番（保証書や、本体の銘板の写真でも分かります）"],
  "V2H・HEMSについて": ["お車の車種（V2H の場合）", "駐車場所と、分電盤の写真", "電気の使用量が分かるもの（検針票、電力会社の会員ページの画面など）"],
};
const PREP_QUOTE: readonly string[] = ["見積書の写真か PDF（内訳が写ったもの。お名前・ご住所は隠して構いません）", "屋根の写真か、建物の図面（あれば）", "契約が済んでいる場合は、契約書に書かれた日付のメモ"];

/** 相談の種類から、用意しておくとよいもの。どれも「あれば」で、無くても相談できる */
export function prepItems(kind: FormKind, topic: string): readonly string[] {
  if (kind === "quote_check" || topic === QUOTE_REVIEW) return PREP_QUOTE;
  return PREP_BY_TOPIC[topic] ?? PREP_BASE;
}
