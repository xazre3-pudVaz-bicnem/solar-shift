import { siteConfig, contactEmail, addressWithPostal } from "./site";
import { TOPICS, SURVEY, QUOTE_REVIEW, PREF_MAIL, contactSteps, quoteSteps, prepItems, type FormKind } from "./contact-options";

/**
 * フォームから送るメールの文（サーバーだけ）。送る処理は app/api/contact・app/api/quote-check と lib/receipt.ts。
 * ここは文を組み立てるだけで、ネットにつながない（contact:selftest・quote-check:selftest が確かめる）。
 *
 * 1. 担当者へのお知らせに付ける「伺うこと」：最初のご連絡で、そのまま順番に聞ける控え。
 *    お知らせへの返信はお客様に届く（reply_to）ので、引用されても困らない言い方だけにする。
 * 2. お客様への受付の確認：入力された文章・お名前・電話番号・ご住所は入れない。
 *    まちがったアドレスに届いても個人の情報が渡らず、他人のアドレスを入れて文章を送りつける使い方もできないように、
 *    書くのは決まった選択肢と、サイトに載っている案内だけにする。
 */

/* ───────── 1. 最初のご連絡で伺うこと */

const HOUSE = "建物のこと（一戸建てか・築年数・階数・屋根の形と材質）";
const POWER = "毎月の電気代と、電気をよく使う時間帯";
const WHEN = "いつごろ工事をしたいか（考えはじめたきっかけも）";
const OUTAGE = "停電のときに使いたい家電";
const OTHER_QUOTES = "ほかに見積もりを取っているか";
const SURVEY_DATE = "現地調査のご希望の日（2〜3日）と、当日お話を伺う方";

const ASK_BY_TOPIC: Record<string, readonly string[]> = {
  補助金について: [HOUSE, WHEN, "工事の契約や着工を、もうしているか", "考えている設備（太陽光・蓄電池・V2H・HEMS）", "過去に、同じ種類の機器で区の助成を受けたか"],
  太陽光発電について: [HOUSE, POWER, WHEN, "蓄電池も一緒に考えているか", OTHER_QUOTES],
  蓄電池について: [OUTAGE, POWER, "太陽光がすでにあるか（容量・設置した年・売電の期間の終わり）", "置く場所の見当（屋外・屋内）", WHEN],
  "太陽光＋蓄電池について": [HOUSE, POWER, OUTAGE, WHEN, OTHER_QUOTES],
  "V2H・HEMSについて": ["お車の車種と、駐車場所", "太陽光・蓄電池がすでにあるか", POWER, WHEN],
  [SURVEY]: [HOUSE, POWER, WHEN, OTHER_QUOTES],
  [QUOTE_REVIEW]: ["見積書の写真か PDF があるか（このメールへの返信でも受け取れます）", "契約の前か後か（後の場合は、契約した日）", "比べたいこと・迷っていること", HOUSE],
};

/** 最初のご連絡で伺うこと。どの相談でも、最後は現地調査の日を決めるところまで */
export function askList(kind: FormKind, topic: string): string[] {
  if (kind === "quote_check") return ["契約の前か後か（後の場合は、契約した日）", "見積書に無いこと（足場・保証・申請の手続きなど、口頭で説明を受けた内容）", "比べたいこと・迷っていること", HOUSE, SURVEY_DATE];
  return [...(ASK_BY_TOPIC[topic] ?? [HOUSE, POWER, WHEN]), SURVEY_DATE];
}

/** 担当者へのお知らせの、本文の下に付ける控え */
export function askBlock(kind: FormKind, topic: string, pref: string): string[] {
  return [`${pref === PREF_MAIL ? "メールで" : "お電話で"}伺うこと（控え）:`, ...askList(kind, topic).map((q) => `□ ${q}`)];
}

/* ───────── 2. お客様への受付の確認 */

export interface ReceiptMail {
  subject: string;
  text: string;
}

export function receivedAt(now: Date): string {
  return now.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
}

export function receiptMail({ kind, topic, pref, fileCount = 0, now }: { kind: FormKind; topic: string; pref: string; fileCount?: number; now: Date }): ReceiptMail {
  const byMail = pref === PREF_MAIL;
  const { telDisplay, hours, businessDays, lineUrl } = siteConfig.contact;
  const about =
    kind === "quote_check"
      ? ["■ ご依頼の内容", `他社見積もりの無料診断（ファイル ${fileCount}件）`]
      : // 選択肢に無い値は書かない（入力された文字を、お客様のアドレスに送り返さない）
        ["■ ご相談の種類", TOPICS.includes(topic) ? topic : "その他"];
  const steps = kind === "quote_check" ? quoteSteps(byMail) : contactSteps(byMail);
  const text = [
    kind === "quote_check" ? "見積もりの診断をご依頼いただき、ありがとうございます。" : "お問い合わせいただき、ありがとうございます。",
    `${siteConfig.name}（運営：${siteConfig.company.name}）です。次の内容で受け付けました。`,
    "",
    ...about,
    "",
    "■ 受け付けた日時",
    receivedAt(now),
    "",
    "■ これからの流れ",
    ...steps.map((s, i) => `${i + 1}. ${s.title}：${s.body}`),
    "",
    "■ あると、お話が早いもの（無くても、ご相談いただけます）",
    ...prepItems(kind, topic).map((p) => `・${p}`),
    "写真や書類は、このメールに返信して、添付で送っていただけます。",
    "",
    ...(telDisplay ? ["■ お急ぎのとき・日時を決めたいとき", `お電話：${telDisplay}${hours ? `（${hours}${businessDays ? `・${businessDays}` : ""}）` : ""}`, ...(lineUrl ? [`LINE：${lineUrl}`] : []), ""] : []),
    "――",
    "このメールは、フォームに入力されたメールアドレスへ、自動でお送りしています。",
    "お心当たりのない場合は、お手数ですが、このメールを削除してください。",
    "",
    `${siteConfig.name}（${siteConfig.nameJa}）`,
    siteConfig.productionUrl,
    `運営：${siteConfig.company.name}`,
    addressWithPostal(),
    `メール：${contactEmail()}`,
  ].join("\n");
  return { subject: `【${siteConfig.name}】${kind === "quote_check" ? "見積もりの診断のご依頼" : "お問い合わせ"}を受け付けました`, text };
}
