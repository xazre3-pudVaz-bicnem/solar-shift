"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Ph } from "@/components/ui/Ph";
import { checkTiming, monthKey, monthLabel, monthsFrom, type TimingRules } from "@/lib/timing";

/**
 * 補助金シミュレーターの結果の下に置く「いつまでに申し込むか」（2026-12-25 から）。
 * 計算は lib/timing.ts。「間に合います」とは書かない（書類の不備・予算・審査で変わる）。
 * 月の選択肢は表示のあとで作る（サーバーで描いた HTML に、ビルドした日の月を残さない）。
 */
const noop = () => () => {};
const useMonthNow = () => useSyncExternalStore(noop, () => monthKey(new Date()), () => "");

const day = (d: Date) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
const LINK = "whitespace-nowrap font-bold text-navy-600 underline underline-offset-4";

export function TimingCheck({ area, when, onChange, rules }: { area: "katsushika" | "tokyo-other"; when: string; onChange: (v: string) => void; rules: TimingRules }) {
  const now = useMonthNow();
  const r = now ? checkTiming(when, new Date(), rules) : null;
  const label = monthLabel(when);
  const [, em, ed] = rules.applyEnd.split("-").map(Number);
  const end = `${em}月${ed}日`;

  return (
    <section aria-labelledby="timing-h" className="rounded-3xl bg-cream p-5 sm:p-6">
      <h2 id="timing-h" className="font-heading text-[18px] leading-[1.5] font-black text-navy-900">
        <Ph t="いつまでに|申し込めば|よいかも|確かめる" />
      </h2>
      <label htmlFor="timing-when" className="mt-3 block text-[14px] font-bold text-navy-900">
        工事を始めたい時期
      </label>
      <select
        id="timing-when"
        value={when}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 h-12 w-full rounded-xl border-2 border-line-2 bg-white px-3 text-[16px] font-bold text-navy-900 sm:max-w-xs"
      >
        <option value="">まだ決まっていない</option>
        {monthsFrom(now, 14).map((m) => (
          <option key={m} value={m}>
            {monthLabel(m)}ごろ
          </option>
        ))}
      </select>

      {area === "katsushika" && (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-card">
          <p className="text-[13px] font-bold text-ink-2">葛飾区：事前協議の申し込み</p>
          {!r && (
            <p className="mt-1 text-[15px] leading-[1.8] text-ink">
              着工の{rules.preConsultationWeeks}週間前まで。{rules.fiscalYear}の申込期間は、{end}（必着）までです。
            </p>
          )}
          {r && (
            <>
              <p className="mt-1 font-heading text-[18px] leading-[1.5] font-black text-navy-900">
                {r.kind === "ok" && <Ph t={`${day(r.deadline)}|ごろまでが|目安です`} />}
                {r.kind === "applyEnd" && <Ph t={`${day(r.deadline)}|（必着）|までです`} />}
                {r.kind === "hurry" && <Ph t="早めの|申し込みが|必要な|時期です" />}
                {r.kind === "tooSoon" && <Ph t={`${label}の|着工は|難しい|日程です`} />}
                {r.kind === "beyond" && <Ph t={`${rules.fiscalYear}の|制度では|期限を|過ぎます`} />}
                {r.kind === "closed" && <Ph t={`${rules.fiscalYear}の|申込期間は|終わりました`} />}
              </p>
              <p className="mt-1 text-[14px] leading-[1.8] text-ink-2">
                {r.kind === "ok" && `${label}の初めに着工する場合の目安です。着工の${rules.preConsultationWeeks}週間前までに申し込む決まりです。`}
                {r.kind === "applyEnd" && `${label}の工事でも、${rules.fiscalYear}の助成は、申込期間のうちに申し込みます。`}
                {(r.kind === "hurry" || r.kind === "tooSoon") && `今日申し込んだ場合に、決まりのうえで着工できるのは、${day(r.earliestStart)}以降です。`}
                {(r.kind === "beyond" || r.kind === "closed") && "次の年度の制度は、区の発表を確認してください。"}
              </p>
            </>
          )}
          {r?.kind !== "beyond" && r?.kind !== "closed" && (
            <p className="mt-2 text-[14px] leading-[1.8] text-ink-2">
              申し込みには、内訳の分かる見積書や、設置する場所の写真などが要ります。現地調査とお見積もりは、その前に済ませます。区の回答書が届く（{rules.replyWeeks[0]}〜{rules.replyWeeks[1]}週間程度）まで、工事は始められません。
            </p>
          )}
        </div>
      )}
      <div className="mt-3 rounded-2xl bg-white p-4 shadow-card">
        <p className="text-[13px] font-bold text-ink-2">東京都：Webでの事前申込</p>
        <p className="mt-1 text-[14px] leading-[1.8] text-ink-2">支払いを終えるのは、事前申込の日以降です。先に支払いが終わっていると、原則として助成の対象になりません。</p>
      </div>
      <p className="mt-3 text-[13px] leading-[1.8] text-ink-2">
        日付は目安で、受付や交付を約束するものではありません。
        {area === "katsushika" ? (
          <>
            着工日が決まっている方は、
            <Link href="/subsidy/katsushika#checker" className={LINK}>
              申請期限チェッカー
            </Link>
            で日付から逆算できます。
          </>
        ) : (
          "お住まいの区市町村の期限は、自治体の案内で確かめてください。"
        )}
      </p>
    </section>
  );
}
