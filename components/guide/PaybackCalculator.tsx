"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { calcPayback } from "@/lib/payback";
import { estimateSubsidies } from "@/lib/estimate";
import { floorToThousand } from "@/lib/subsidy-calc";
import { parseModelHandoff, PRICE_MODEL_BASICS } from "@/lib/simulation-handoff";
import { track } from "@/lib/analytics";
import { useResultSeen } from "@/lib/use-result-seen";
import { images } from "@/data/images";

/**
 * 太陽光発電の回収年数の試算（client）。
 * 計算は lib/payback.ts（純関数）に委ね、ここでは入力と表示だけを扱う。
 *
 * - 初めから入っている数値は、出どころのあるものだけ（props で受け取る。ここに数字を書かない）。
 *   設置費用・補助金・容量は、見積書の数字を自分で入れてもらう（相場を初期値にしない）。
 * - 結果は「入力した条件での単純な計算」。保証するものではないことを、結果のそばに必ず出す。
 * - 2026-12-15（指示書 §4 電気代削減シミュレーター）：
 *   効果を「電気代の削減」と「売電の収入」に分けて出す。10年後・20年後の収支を出す。
 *   運転維持費（国の委員会の想定 円/kW/年）を引いた回収の目安も並べる（過大な効果に見せない）。
 *   容量から、葛飾区と東京都の想定額を別々に出し、合計を補助金の欄に入れられる（合計は、設置費用の税抜の額を超えない）。
 *   TOP の導入モデルの「電気代を試算する」（?from=model&model=…）から来たら、モデルの容量を入れておく。
 */
export interface PaybackDefaults {
  /** 1kWあたりの年間発電量（kWh） */
  yearlyKwhPerKw: number;
  /** 自宅で使う割合（％） */
  selfUsePercent: number;
  /** 買っている電気の単価（円/kWh） */
  retailYenPerKwh: number;
  /** 11年目以降の売電単価（円/kWh） */
  postFitYenPerKwh: number;
  /** FIT の単価 */
  fitSteps: readonly { fromYear: number; toYear: number; yenPerKwh: number; label: string }[];
  /** 計算する年数 */
  maxYears: number;
  /** 運転維持費（円/kW/年）。国の委員会の想定値 */
  maintenanceYenPerKwYear: number;
  /** 委員会のヒアリングの結果（説明に出すだけ。data/solar-assumptions.ts の hearing をページ側から渡す） */
  hearing: { capacityKw: number; powerConditionerCostManYen: number; powerConditionerWithinYears: number; inspectionCostManYen: number; inspectionEvery: string };
  /** 再エネ賦課金の単価（説明に出すだけ。data/surcharge.ts の値をページ側から渡す） */
  surcharge: { fiscalYear: string; yenPerKwh: string };
}

const num = (s: string): number => {
  const n = Number(String(s).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const man = (yen: number): string => (yen / 10000).toLocaleString("ja-JP", { maximumFractionDigits: 1 });

function Field({ label, hint, unit, value, onChange, placeholder, step }: { label: string; hint?: React.ReactNode; unit: string; value: string; onChange: (v: string) => void; placeholder?: string; step?: number }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex items-center gap-2 text-[15px] font-bold text-navy-900">
        {step && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500 font-en text-[12px] font-extrabold text-navy-900">{step}</span>}
        {label}
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={id}
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="h-12 w-full min-w-0 rounded-xl border-2 border-line-2 bg-white px-3 text-right font-en text-[18px] font-extrabold text-navy-900 placeholder:text-[14px] placeholder:font-normal placeholder:text-ink-3 focus:border-orange-500 focus:outline-none"
        />
        <span className="w-16 shrink-0 text-[14px] font-bold text-ink-2">{unit}</span>
      </div>
      {hint && <p className="mt-1 text-[12px] leading-[1.7] text-ink-2">{hint}</p>}
    </div>
  );
}

export function PaybackCalculator({ defaults }: { defaults: PaybackDefaults }) {
  const [cost, setCost] = useState("");
  const [subsidy, setSubsidy] = useState("");
  const [kw, setKw] = useState("");
  const [yearly, setYearly] = useState(String(defaults.yearlyKwhPerKw));
  const [selfUse, setSelfUse] = useState(String(defaults.selfUsePercent));
  const [retail, setRetail] = useState(String(defaults.retailYenPerKwh));
  const [postFit, setPostFit] = useState(String(defaults.postFitYenPerKwh));
  const [maint, setMaint] = useState(String(defaults.maintenanceYenPerKwYear));
  const [fromModel, setFromModel] = useState<string | null>(null);

  // TOP の導入モデルから来たとき（?from=model&model=…）は、モデルの例の容量を入れておく（設置費用は見積書の数字を入れてもらう）。
  // 表示のあとで URL を読む（サーバーで描いた HTML と食い違わないように）
  useEffect(() => {
    const id = parseModelHandoff(window.location.search);
    if (!id || PRICE_MODEL_BASICS[id].solarKw <= 0) return;
    const frame = requestAnimationFrame(() => {
      setKw((v) => v || String(PRICE_MODEL_BASICS[id].solarKw));
      setFromModel(PRICE_MODEL_BASICS[id].name);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const ready = num(cost) > 0 && num(kw) > 0 && num(yearly) > 0 && num(retail) > 0;

  // GA4：入力を初めて変えたら payback_start、そのあと「回収の目安」のカードが画面に出た状態で落ち着いたら payback_complete
  // （lib/use-result-seen.ts：カードの30%以上が見えていて、タブが表示されたまま1.2秒）。
  // どちらも、ページを開いている間に1回だけ。入力した金額・容量・年数は送らない（送るのは回収できる計算かどうかだけ）。docs/analytics.md
  const started = useRef(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const edit = (set: (v: string) => void) => (v: string) => {
    if (!started.current) {
      started.current = true;
      track("payback_start");
    }
    set(v);
  };

  const result = useMemo(
    () =>
      calcPayback({
        cost: num(cost) * 10000,
        subsidy: num(subsidy) * 10000,
        capacityKw: num(kw),
        yearlyKwhPerKw: num(yearly),
        selfUsePercent: num(selfUse),
        retailYenPerKwh: num(retail),
        fitSteps: defaults.fitSteps,
        postFitYenPerKwh: num(postFit),
        maxYears: defaults.maxYears,
      }),
    [cost, subsidy, kw, yearly, selfUse, retail, postFit, defaults],
  );
  const withinYears = result.paybackYear !== null;
  // 補助金が設置費用以上（実質の負担が0）のときは、回収年数を出さない（「回収できない」と出すと逆の意味になる）
  const showResult = ready && result.netCost > 0;

  // 運転維持費（1年あたり）を引いた収支。回収の目安と、10年後・20年後の収支
  const maintPerYear = Math.round(num(maint) * num(kw));
  const netOf = (year: number) => (result.years[year - 1]?.cumulative ?? 0) - maintPerYear * year - result.netCost;
  const paybackWithMaint = result.netCost > 0 ? (result.years.find((y) => netOf(y.year) >= 0)?.year ?? null) : null;
  const milestones = [10, defaults.maxYears].filter((y, i, a) => y <= defaults.maxYears && a.indexOf(y) === i);
  const saving = Math.round(result.selfUseKwh * num(retail));

  // 容量から、葛飾区と東京都の想定額（既存の住宅に載せる場合）。別々に出す。
  // 合計は、設置費用（税込）÷1.1 を超えない。設置費用が空の間は合計を出さない（lib/estimate.ts の「実際の金額が無いときは足さない」）
  const kwNum = num(kw);
  const est = useMemo(() => (kwNum > 0 && kwNum < 50 ? estimateSubsidies({ housing: "existing", solarKw: kwNum, batteryKwh: 0 }) : null), [kwNum]);
  const estSum = est ? est.katsushika.amount + est.tokyo.amount : 0;
  const estCap = num(cost) > 0 ? floorToThousand((num(cost) * 10000) / 1.1) : null;
  const estFill = estCap !== null ? Math.min(estSum, estCap) : null;
  // 補助金の欄が、設置費用の税抜の額を超えている（手で入れた・入れたあとで設置費用を下げた）
  const overCap = estCap !== null && num(subsidy) * 10000 > estCap;
  useResultSeen(resultRef, { active: showResult, resetKey: result, onSeen: () => track("payback_complete", { outcome: withinYears ? "within" : "beyond" }) });

  const top = Math.max(result.netCost, result.years[result.years.length - 1]?.cumulative ?? 0, 1);
  const costLine = (result.netCost / top) * 100;
  const phases = [
    ...defaults.fitSteps.map((s) => ({ label: s.label, year: s.fromYear })),
    { label: `${defaults.fitSteps[defaults.fitSteps.length - 1].toYear + 1}年目以降`, year: defaults.fitSteps[defaults.fitSteps.length - 1].toYear + 1 },
  ];

  return (
    <div className="grid gap-8">
      <form className="relative min-w-0 rounded-3xl border-[3px] border-orange-300 bg-white p-5 pt-8 shadow-card sm:p-6 sm:pt-9" onSubmit={(e) => e.preventDefault()} aria-label="回収年数の試算の条件">
        <p className="absolute inset-x-0 -top-[1.15rem] flex justify-center">
          <span className="rounded-full bg-orange-500 px-5 py-1.5 font-heading text-[15px] font-bold text-navy-900 shadow-sm">見積書の数字を入れる</span>
        </p>
        <div className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-3 sm:gap-4">
          <Field step={1} label="設置費用" unit="万円" value={cost} onChange={edit(setCost)} placeholder="見積書の総額" />
          <Field
            step={2}
            label="補助金の見込み額"
            unit="万円"
            value={subsidy}
            onChange={edit(setSubsidy)}
            placeholder="無ければ空欄"
          />
          <Field step={3} label="太陽光の容量" unit="kW" value={kw} onChange={edit(setKw)} placeholder="見積書の容量" />
          </div>
          {overCap && estCap !== null && (
            <p role="status" className="rounded-xl border-l-8 border-orange-500 bg-orange-50 px-4 py-2.5 text-[14px] leading-[1.7] text-ink">
              補助金の見込み額が、設置費用の税抜の額（約{man(estCap)}万円）を超えています。区と都の補助金の合計は、助成対象経費（税抜）が上限です。
            </p>
          )}
          {fromModel && (
            <p role="status" className="rounded-xl border-l-8 border-green-600 bg-green-50 px-4 py-2.5 text-[14px] leading-[1.7] text-ink">
              導入モデル「{fromModel}」の例の容量を入れました。設置費用は、見積書の総額を入れてください。
            </p>
          )}
          {est && estSum > 0 ? (
            <div className="rounded-2xl border-2 border-green-100 bg-green-50 px-4 py-3 text-[14px] leading-[1.7] text-ink">
              <p>
                <span className="font-bold text-navy-900">{kwNum}kW の補助金の想定額</span>（既存の住宅に載せる場合）：葛飾区 <strong>{man(est.katsushika.amount)}万円</strong>・東京都 <strong>{man(est.tokyo.amount)}万円</strong>
              </p>
              <p className="mt-1 text-[13px] text-ink-2">
                区と都は併用できますが、合計は助成対象経費（税抜）が上限です。{estCap !== null && estSum > estCap ? `設置費用の税抜の額（約${man(estCap)}万円）までにしています。` : ""}交付を約束するものではありません。
              </p>
              {estFill !== null ? (
                <button
                  type="button"
                  onClick={() => edit(setSubsidy)(String(estFill / 10000))}
                  className="mt-2 inline-flex min-h-11 items-center rounded-full border-2 border-green-600 bg-white px-4 text-[14px] font-bold text-green-700 hover:bg-green-50"
                >
                  合計 {man(estFill)}万円を補助金の欄に入れる
                </button>
              ) : (
                <p className="mt-1 text-[13px] font-bold text-navy-900">設置費用を入れると、上限を当てた合計を、補助金の欄に入れられます。</p>
              )}
            </div>
          ) : (
            <p className="text-[13px] leading-[1.7] text-ink-2">
              {kwNum > 0 ? "この容量では、想定額をここに出していません。" : "容量を入れると、葛飾区と東京都の補助金の想定額がここに出ます。"}条件を細かく選ぶときは
              <Link href="/simulation" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
                補助金シミュレーション
              </Link>
              をお使いください。
            </p>
          )}
          <details className="group rounded-2xl bg-cream px-4 py-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[14px] font-bold text-navy-900 [&::-webkit-details-marker]:hidden">
              計算の前提を変える
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white transition-transform duration-200 group-open:rotate-45" aria-hidden="true">
                <svg className="h-3 w-3" viewBox="0 0 16 16" fill="none">
                  <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </span>
            </summary>
            <div className="mt-3 grid gap-4 pb-2 sm:grid-cols-2">
              <Field label="1kWあたりの年間発電量" unit="kWh" value={yearly} onChange={edit(setYearly)} hint="初めの値は、太陽光発電協会の計算例です。屋根の向きや影で変わります。" />
              <Field label="自宅で使う割合" unit="％" value={selfUse} onChange={edit(setSelfUse)} hint="初めの値は、国の委員会の想定です。昼に家で電気を使うほど、高くなります。" />
              <Field label="買っている電気の単価" unit="円/kWh" value={retail} onChange={edit(setRetail)} hint={`初めの値は、国の委員会の資料にある値です（大手電力の、直近10年間の単価をもとにした値）。検針票で直すときは、電力量料金の単価に、燃料費調整額の単価を足し引きし、再エネ賦課金（${defaults.surcharge.fiscalYear}は${defaults.surcharge.yenPerKwh}円/kWh）を足します。`} />
              <Field label="買取期間が終わったあとの売電単価" unit="円/kWh" value={postFit} onChange={edit(setPostFit)} hint="初めの値は、国の委員会の想定です。実際の単価は、電力会社によって違います。" />
              <Field
                label="運転維持費（点検・交換など）"
                unit="円/kW/年"
                value={maint}
                onChange={edit(setMaint)}
                hint={`初めの値は、国の委員会の想定です。委員会のヒアリングの結果では、${defaults.hearing.capacityKw}kW の設備で、パワーコンディショナの交換に${defaults.hearing.powerConditionerCostManYen}万円程度（${defaults.hearing.powerConditionerWithinYears}年間で一度）、点検に1回約${defaults.hearing.inspectionCostManYen}万円程度（${defaults.hearing.inspectionEvery.replace(/に1回程度$/, "")}）とされています。`}
              />
            </div>
          </details>
          <button
            type="button"
            onClick={() => {
              setCost("");
              setSubsidy("");
              setKw("");
              setYearly(String(defaults.yearlyKwhPerKw));
              setSelfUse(String(defaults.selfUsePercent));
              setRetail(String(defaults.retailYenPerKwh));
              setPostFit(String(defaults.postFitYenPerKwh));
              setMaint(String(defaults.maintenanceYenPerKwYear));
              setFromModel(null);
            }}
            className="min-h-11 px-1 text-[14px] text-ink-2 underline underline-offset-4"
          >
            入力をリセット
          </button>
        </div>
      </form>

      <div className="min-w-0" aria-live="polite">
        <div className="flex items-end gap-3">
          <Image src={images.poseCalc.src} alt="" width={images.poseCalc.width} height={images.poseCalc.height} sizes="96px" className="h-auto w-20 shrink-0 sm:w-24" />
          <p className="relative mb-3 flex-1 rounded-2xl border-2 border-green-500 bg-white px-4 py-3 font-heading text-[15px] leading-[1.6] font-bold text-navy-900 shadow-card sm:text-[17px]">
            <span className="absolute bottom-5 -left-[9px] h-4 w-4 rotate-45 border-2 border-t-0 border-r-0 border-green-500 bg-white" aria-hidden="true" />
            {ready && !showResult ? (
              <>
                補助金の見込み額が設置費用以上のため、回収年数は出していません
                <span className="mt-1 block text-[13px] font-normal text-ink-2 sm:text-[14px]">区と都の補助金の合計は、助成対象経費（税抜）が上限です。補助金の見込み額を確かめてください。</span>
              </>
            ) : ready ? (
              result.paybackYear ? (
                <>
                  この条件では、<span className="marker">{result.paybackYear}年目</span>に回収できる計算です
                  <span className="mt-1 block text-[13px] font-normal text-ink-2 sm:text-[14px]">
                    運転維持費も入れると、{paybackWithMaint ? `${paybackWithMaint}年目` : `${defaults.maxYears}年目までに届きません`}
                  </span>
                </>
              ) : (
                <>この条件では、{defaults.maxYears}年目までに回収できない計算です</>
              )
            ) : (
              <>設置費用と容量を入れると、ここに結果が出ます</>
            )}
          </p>
        </div>

        {showResult && (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-cream px-4 py-3">
                <p className="text-[12px] font-bold text-ink-2">実質の負担額</p>
                <p className="mt-0.5">
                  <span className="font-en text-[24px] font-extrabold text-navy-900">{man(result.netCost)}</span>
                  <span className="ml-0.5 text-[13px] font-bold text-ink-2">万円</span>
                </p>
              </div>
              <div className="rounded-2xl bg-cream px-4 py-3">
                <p className="text-[12px] font-bold text-ink-2">年間の発電量</p>
                <p className="mt-0.5">
                  <span className="font-en text-[24px] font-extrabold text-navy-900">{Math.round(result.yearlyKwh).toLocaleString("ja-JP")}</span>
                  <span className="ml-0.5 text-[13px] font-bold text-ink-2">kWh</span>
                </p>
              </div>
              <div ref={resultRef} className="rounded-2xl bg-orange-500 px-4 py-3 text-navy-900">
                <p className="text-[12px] font-bold">回収の目安</p>
                <p className="mt-0.5">
                  <span className="font-en text-[24px] font-extrabold">{result.paybackYear ?? "—"}</span>
                  <span className="ml-0.5 text-[13px] font-bold">{result.paybackYear ? "年目" : `${defaults.maxYears}年では届かず`}</span>
                </p>
              </div>
              <div className="rounded-2xl border-2 border-orange-300 bg-white px-4 py-3">
                <p className="text-[12px] font-bold text-ink-2">運転維持費も入れた回収</p>
                <p className="mt-0.5">
                  <span className="font-en text-[24px] font-extrabold text-navy-900">{paybackWithMaint ?? "—"}</span>
                  <span className="ml-0.5 text-[13px] font-bold text-ink-2">{paybackWithMaint ? "年目" : `${defaults.maxYears}年では届かず`}</span>
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-3xl bg-white p-4 shadow-card sm:p-5">
              <p className="text-[14px] font-bold text-navy-900">効果額の累計と、実質の負担額</p>
              <div
                className="relative mt-4 flex h-44 items-end gap-[3px] border-b-2 border-line-2 sm:gap-1.5"
                role="img"
                aria-label={
                  result.paybackYear
                    ? `効果額の累計は、${result.paybackYear}年目に実質の負担額 ${man(result.netCost)}万円を上回ります。`
                    : `効果額の累計は、${defaults.maxYears}年目で ${man(result.years[result.years.length - 1].cumulative)}万円です。実質の負担額 ${man(result.netCost)}万円には届きません。`
                }
              >
                <span className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-navy-900/60" style={{ bottom: `${costLine}%` }} aria-hidden="true">
                  <span className="absolute -top-6 left-0 rounded-full bg-navy-900 px-2 py-[1px] text-[11px] font-bold text-white">実質の負担額</span>
                </span>
                {result.years.map((y) => (
                  <span
                    key={y.year}
                    className={`flex-1 rounded-t-[3px] transition-[height] duration-500 ease-out ${result.paybackYear && y.year >= result.paybackYear ? "bg-green-500" : "bg-orange-400"}`}
                    style={{ height: `${Math.max(2, (y.cumulative / top) * 100)}%` }}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <div className="mt-1 flex justify-between font-en text-[11px] font-bold text-ink-2" aria-hidden="true">
                <span>1年目</span>
                <span>{Math.round(defaults.maxYears / 2)}年目</span>
                <span>{defaults.maxYears}年目</span>
              </div>
              <ul className="mt-4 grid gap-2 text-[14px] leading-[1.7] text-ink sm:grid-cols-3">
                {phases.map((p) => {
                  const y = result.years.find((v) => v.year === p.year);
                  if (!y) return null;
                  return (
                    <li key={p.label} className="rounded-xl bg-beige px-3 py-2">
                      <span className="block text-[12px] font-bold text-ink-2">
                        {p.label}（売電 {y.sellYenPerKwh}円/kWh）
                      </span>
                      <span className="font-en text-[18px] font-extrabold text-navy-900">{man(y.benefit)}</span>
                      <span className="ml-0.5 text-[12px] font-bold text-ink-2">万円/年</span>
                      <span className="block text-[12px] leading-[1.6] text-ink-2">
                        電気代の削減 {man(saving)}万円＋売電 {man(y.benefit - saving)}万円
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}

        {showResult && (
          <div className="mt-5 rounded-3xl bg-white p-4 shadow-card sm:p-5">
            <p className="text-[14px] font-bold text-navy-900">10年後・{defaults.maxYears}年後の収支</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {milestones.map((year) => {
                const cum = result.years[year - 1]?.cumulative ?? 0;
                const balance = netOf(year);
                return (
                  <li key={year} className="rounded-2xl bg-beige px-4 py-3">
                    <p className="text-[14px] font-bold text-navy-900">{year}年後</p>
                    <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-[13px] leading-[1.7] text-ink-2">
                      <dt>効果の累計</dt>
                      <dd className="text-right font-en font-bold text-navy-900">{man(cum)}万円</dd>
                      <dt>運転維持費</dt>
                      <dd className="text-right font-en font-bold text-navy-900">−{man(maintPerYear * year)}万円</dd>
                      <dt>実質の負担額</dt>
                      <dd className="text-right font-en font-bold text-navy-900">−{man(result.netCost)}万円</dd>
                      <dt className="mt-1 border-t border-line-2 pt-1 font-bold text-navy-900">収支</dt>
                      <dd className={`mt-1 border-t border-line-2 pt-1 text-right font-en text-[18px] font-extrabold ${balance >= 0 ? "text-green-700" : "text-accent-text"}`}>
                        {balance >= 0 ? "+" : "−"}
                        {man(Math.abs(balance))}万円
                      </dd>
                    </dl>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[12px] leading-[1.7] text-ink-2">
              収支 ＝ 効果の累計 − 運転維持費（{num(maint).toLocaleString("ja-JP")}円/kW/年 × {kwNum}kW × 年数）− 実質の負担額。マイナスは、まだ回収できていない額です。
            </p>
          </div>
        )}

        <p className="mt-5 rounded-2xl border-l-8 border-orange-500 bg-orange-50 px-4 py-3 text-[14px] leading-[1.8] text-ink">
          入力した数字をもとにした、<strong>単純な計算</strong>です。発電量の低下と、電気料金の変動は入っていません。点検や機器の交換の費用は、運転維持費（国の委員会の想定）として、別に示しています。結果を保証するものではありません。
        </p>
      </div>
    </div>
  );
}
