/**
 * 「工事を始めたい時期（月）」から、葛飾区の事前協議の申し込みの目安を出す（純関数。/simulation の components/subsidy/TimingCheck.tsx）。
 *
 * - 使うのは区の案内にある決まりだけ（着工の◯週間前まで・申込期間の終わり・完了報告の最終期限）。数字は呼び出し側から受け取る。
 * - 日付が決まっている人向けのくわしい逆算は /subsidy/katsushika の申請期限チェッカー（DeadlineChecker）。
 * - 次の年度の制度は予想しない。画面側では「間に合います」と書かない。
 * - ブラウザで読むので、ほかのモジュールを import しない。
 */
export interface TimingRules {
  /** 例：令和8年度 */
  fiscalYear: string;
  preConsultationWeeks: number;
  /** 申込期間の終わり（YYYY-MM-DD・必着） */
  applyEnd: string;
  replyWeeks: [number, number];
  /** 完了報告の最終提出期限（YYYY-MM-DD・必着） */
  reportDeadline: string;
}

/**
 * closed … 申込期間が終わっている
 * beyond … 工事の月が、完了報告の最終期限より後
 * tooSoon … 今日申し込んでも、その月のうちには着工できない
 * hurry … その月の途中からなら着工できる計算
 * ok … 月の初めに着工する場合の期限（deadline）を出せる
 * applyEnd … 着工の◯週間前より、申込期間の終わりが先に来る
 */
export type TimingKind = "closed" | "beyond" | "tooSoon" | "hurry" | "ok" | "applyEnd";

export interface TimingResult {
  kind: TimingKind;
  /** 申し込みの目安の日 */
  deadline: Date;
  /** 今日申し込んだ場合に、決まりのうえで着工できる最も早い日 */
  earliestStart: Date;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const parse = (iso: string): Date => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const monthKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** YYYY-MM の形だけを通す（URL から受け取った値の点検にも使う） */
export function monthLabel(when: string): string {
  const m = MONTH.exec(when);
  return m ? `${m[1]}年${Number(m[2])}月` : "";
}

/** 今月から count か月ぶん */
export function monthsFrom(key: string, count: number): string[] {
  const m = MONTH.exec(key);
  if (!m) return [];
  return Array.from({ length: count }, (_, i) => monthKey(new Date(Number(m[1]), Number(m[2]) - 1 + i, 1)));
}

export function checkTiming(when: string, now: Date, rules: TimingRules): TimingResult | null {
  const m = MONTH.exec(when);
  if (!m) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const first = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  const last = new Date(Number(m[1]), Number(m[2]), 0);
  const days = rules.preConsultationWeeks * 7;
  const applyEnd = parse(rules.applyEnd);
  const consult = addDays(first, -days);
  const earliestStart = addDays(today, days);
  const base = { deadline: consult < applyEnd ? consult : applyEnd, earliestStart };
  if (today > applyEnd) return { ...base, kind: "closed" };
  if (first > parse(rules.reportDeadline)) return { ...base, kind: "beyond" };
  if (last < earliestStart) return { ...base, kind: "tooSoon" };
  if (consult < today) return { ...base, kind: "hurry" };
  return { ...base, kind: consult > applyEnd ? "applyEnd" : "ok" };
}

/** GA4 の timing。月そのものは送らない */
export function timingParam(when: string, applyEnd: string): "this_fy" | "next_fy" | "undecided" {
  if (!MONTH.test(when)) return "undecided";
  return when <= applyEnd.slice(0, 7) ? "this_fy" : "next_fy";
}
