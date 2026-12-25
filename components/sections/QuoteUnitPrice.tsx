"use client";

import { useState } from "react";
import { Ph } from "@/components/ui/Ph";
import { QUOTE_NOTE_EVENT, batteryRange, compare, fmt, fmtRange, setRange, solarRange, toKilo, toMan, toNumberText, type Building, type Range, type Side } from "@/lib/unit-price";

/**
 * 見積もりの金額と容量から、1kW・1kWh あたりの単価を出し、国の資料の数字と並べる（/quote-check。2026-12-25 から）。
 * - 「適正」「高い・安い」とは書かない。出すのは差と、業者に聞くことだけ。
 * - 入力した金額・容量はどこにも送らない（GA4 にも）。「この内容で診断を頼む」を押すと、上のフォームの欄に書き込む。
 */
type Kind = "solar" | "battery" | "both" | "set";
const KINDS: [Kind, string][] = [
  ["solar", "太陽光|だけ"],
  ["battery", "蓄電池|だけ"],
  ["both", "両方|（金額は別々）"],
  ["set", "両方|（まとめて一式）"],
];
const BUILDINGS: [Building, string][] = [
  ["existing", "既存住宅"],
  ["new", "新築住宅"],
];

export function QuoteUnitPrice() {
  const [kind, setKind] = useState<Kind>("solar");
  const [building, setBuilding] = useState<Building>("existing");
  const [solarPrice, setSolarPrice] = useState("");
  const [batteryPrice, setBatteryPrice] = useState("");
  const [total, setTotal] = useState("");
  const [kw, setKw] = useState("");
  const [kwh, setKwh] = useState("");

  const hasSolar = kind !== "battery";
  const hasBattery = kind !== "solar";
  const set = kind === "set";
  const k = toKilo(kw)?.value ?? null;
  const h = toKilo(kwh)?.value ?? null;
  const sp = toMan(solarPrice)?.value ?? null;
  const bp = toMan(batteryPrice)?.value ?? null;
  const tp = toMan(total)?.value ?? null;

  const rows: { title: string; value: number | null; range: Range | null; unit: string; digits: number; refLabel: string }[] = [];
  if (!set && hasSolar)
    rows.push({ title: "太陽光（1kWあたり）", value: sp !== null && k !== null ? sp / k : null, range: solarRange(building), unit: "万円/kW", digits: 1, refLabel: `国の資料の平均（${building === "existing" ? "既存住宅" : "新築住宅"}）` });
  if (!set && hasBattery) rows.push({ title: "蓄電池（1kWhあたり）", value: bp !== null && h !== null ? bp / h : null, range: batteryRange(), unit: "万円/kWh", digits: 1, refLabel: "国の資料の水準（設備費＋工事費）" });
  if (set) rows.push({ title: "太陽光と蓄電池の合計", value: k !== null && h !== null ? tp : null, range: k !== null && h !== null ? setRange(building, k, h) : null, unit: "万円", digits: 0, refLabel: "国の資料の数字を、同じ容量に掛けた額" });

  const sides = rows.flatMap((r) => (r.value !== null && r.range ? [compare(r.value, r.range, r.digits).side] : []));

  const sendToForm = () => {
    const note = [
      "【単価の計算から】",
      hasSolar && `住宅：${building === "existing" ? "既存住宅" : "新築住宅"}`,
      hasSolar && k !== null && `太陽光の容量：${fmt(k, 2)}kW`,
      !set && hasSolar && sp !== null && `太陽光の金額：${fmt(sp)}万円`,
      hasBattery && h !== null && `蓄電池の容量：${fmt(h, 2)}kWh`,
      !set && hasBattery && bp !== null && `蓄電池の金額：${fmt(bp)}万円`,
      set && tp !== null && `合計の金額（一式）：${fmt(tp)}万円`,
    ]
      .filter(Boolean)
      .join("\n");
    window.dispatchEvent(new CustomEvent(QUOTE_NOTE_EVENT, { detail: note }));
  };

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
      <form className="min-w-0 space-y-5 rounded-3xl border-[3px] border-orange-300 bg-white p-5 shadow-card sm:p-6" onSubmit={(e) => e.preventDefault()} aria-label="見積もりの金額と容量">
        <Choices legend="見積もりの内容" name="up-kind" options={KINDS} value={kind} onChange={setKind} />
        {hasSolar && <Choices legend="住宅" name="up-building" options={BUILDINGS} value={building} onChange={setBuilding} />}
        {set && <Num id="up-total" label="合計の金額（工事費を含む）" unit="万円" value={total} onChange={setTotal} placeholder="例：280" />}
        {hasSolar && (
          <div className="grid gap-5 sm:grid-cols-2">
            {!set && <Num id="up-sp" label="太陽光の金額（工事費を含む）" unit="万円" value={solarPrice} onChange={setSolarPrice} placeholder="例：150" />}
            <Num id="up-kw" label="太陽光の容量" unit="kW" value={kw} onChange={setKw} placeholder="例：4.5" />
          </div>
        )}
        {hasBattery && (
          <div className="grid gap-5 sm:grid-cols-2">
            {!set && <Num id="up-bp" label="蓄電池の金額（工事費を含む）" unit="万円" value={batteryPrice} onChange={setBatteryPrice} placeholder="例：160" />}
            <Num id="up-kwh" label="蓄電池の容量" unit="kWh" value={kwh} onChange={setKwh} placeholder="例：7" />
          </div>
        )}
        <p className="text-[13px] leading-[1.75] text-ink-2">補助金は、差し引く前の金額を入れてください。入力した内容は、この画面の中だけで計算します。</p>
      </form>

      <div className="min-w-0 rounded-3xl bg-cream p-5 sm:p-6" aria-live="polite">
        {rows.map((r) => (
          <Row key={r.title} {...r} />
        ))}
        <p className="mt-3 text-[13px] leading-[1.75] text-ink-2">
          並べているのは全国の数字で、SOLAR SHIFT の見積もり額ではありません。屋根の条件や機器の違いは入っていないため、差だけで良し悪しは決められません。
          {hasSolar && k !== null && k >= 10 && "太陽光の平均は、10kW未満の数字です。"}
        </p>
        <p className="mt-5 font-heading text-[16px] font-black text-navy-900">
          <Ph t="見積もりを|出した業者に|聞くこと" />
        </p>
        <ul className="mt-2 space-y-1.5">
          {questions(kind, sides).map((q) => (
            <li key={q} className="flex gap-2.5 text-[14px] leading-[1.8] text-ink">
              <span aria-hidden="true" className="mt-[0.65em] h-2 w-2 shrink-0 rounded-full bg-orange-500" />
              <span>{q}</span>
            </li>
          ))}
        </ul>
        {sides.length > 0 && (
          <button
            type="button"
            onClick={sendToForm}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-cta px-6 py-2 text-center font-heading text-[15px] leading-[1.4] font-bold text-white shadow-pill hover:bg-cta-dark sm:w-auto"
          >
            <Ph t="この内容を|フォームに入れて、|無料診断を頼む" />
          </button>
        )}
      </div>
    </div>
  );
}

function questions(kind: Kind, sides: Side[]): string[] {
  const out: string[] = [];
  if (kind === "set") out.push("太陽光と蓄電池、機器と工事に分けた内訳を出してもらえるか。");
  if (kind === "both") out.push("太陽光と蓄電池で共用するパワーコンディショナが、どちらの金額に入っているか。");
  if (sides.includes("above")) out.push("足場、屋根の補修、分電盤の工事など、金額に含まれている工事は何か。");
  if (sides.includes("below")) out.push("足場や電気工事、申請の手続きが、別の費用になっていないか。", "補助金を差し引いたあとの金額や、税抜の金額になっていないか。");
  if (!sides.includes("above") && !sides.includes("below")) out.push("金額に、足場や電気工事が含まれているか。");
  out.push("機器のメーカーと型番、保証の内容が、書面に書かれているか。");
  return out;
}

function Row({ title, value, range, unit, digits, refLabel }: { title: string; value: number | null; range: Range | null; unit: string; digits: number; refLabel: string }) {
  const c = value !== null && range ? compare(value, range, digits) : null;
  return (
    <div className="mb-4 rounded-2xl bg-white p-4 shadow-card">
      <p className="text-[14px] font-bold text-navy-900">{title}</p>
      <dl className="mt-2 space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <dt className="text-[13px] text-ink-2">この見積もり</dt>
          <dd className="ml-auto text-[20px] font-black whitespace-nowrap text-navy-900">{value !== null ? `${fmt(value, digits)}${unit}` : <span className="text-[14px] font-normal text-ink-2">金額と容量を入力</span>}</dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <dt className="text-[13px] text-ink-2">{refLabel}</dt>
          <dd className="ml-auto text-[16px] font-bold whitespace-nowrap text-ink-2">{range ? `${fmtRange(range, digits)}${unit}` : <span className="text-[14px] font-normal">容量を入力</span>}</dd>
        </div>
      </dl>
      {c && (
        <p className="mt-2 border-t border-line pt-2 text-[14px] leading-[1.7] font-bold text-navy-900">
          {c.side === "within" ? "国の資料の数字と、同じ水準です。" : `国の資料の数字を、${fmt(c.diff, digits)}${unit}${c.side === "above" ? "上回っています" : "下回っています"}。`}
        </p>
      )}
    </div>
  );
}

function Choices<T extends string>({ legend, name, options, value, onChange }: { legend: string; name: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[15px] font-bold text-navy-900">{legend}</legend>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {options.map(([v, label]) => (
          <label
            key={v}
            className={`relative flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 px-2 py-2 text-center text-[14px] leading-[1.4] font-bold transition-colors focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-navy-600 ${
              v === value ? "border-green-600 bg-green-600 text-white" : "border-line-2 bg-white text-navy-900 hover:border-green-400"
            }`}
          >
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} className="sr-only" />
            <Ph t={label} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Num({ id, label, unit, value, onChange, placeholder }: { id: string; label: string; unit: "万円" | "kW" | "kWh"; value: string; onChange: (v: string) => void; placeholder: string }) {
  const n = unit === "万円" ? toMan(value) : toKilo(value);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-[14px] font-bold text-navy-900">
        {label}
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(toNumberText(e.target.value))}
          placeholder={placeholder}
          className="h-12 w-full min-w-0 rounded-xl border-2 border-line-2 bg-white px-3 text-right text-[16px] font-bold text-navy-900 placeholder:font-normal placeholder:text-ink-3"
        />
        <span className="shrink-0 text-[14px] text-ink-2">{unit}</span>
      </div>
      {n?.converted && <p className="mt-1 text-[12px] text-ink-2">{`${fmt(n.value, 2)}${unit}として計算しています。`}</p>}
    </div>
  );
}
