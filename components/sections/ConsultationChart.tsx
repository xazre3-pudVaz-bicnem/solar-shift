import { SOLAR_CONSULTATIONS as C } from "@/data/consumer-consultations";
import { sources } from "@/data/sources";
import { SourceNote } from "@/components/ui/SourceNote";
import { Phrase } from "@/components/ui/Phrase";
import { growDelay, reveal } from "@/lib/reveal";

/** 棒のいちばん高いところ（%）。残りは、棒の上に件数を載せる余白 */
const BAR_MAX = 84;

/**
 * 太陽光発電・蓄電池の消費生活相談の件数（東京都）の棒グラフと、相談の内容の上位。
 * 数字は data/consumer-consultations.ts から。件数は棒の上に文字で出し、色だけに頼らない（最新の年度だけ濃い色）。
 */
export function ConsultationChart() {
  const max = Math.max(...C.years.map((y) => y.count));
  const last = C.years.length - 1;
  const top = Math.max(...C.keywords.map((k) => k.count));
  return (
    <figure className="rounded-3xl bg-white p-5 shadow-card sm:p-8" {...reveal()}>
      <figcaption className="font-heading text-[16px] leading-[1.5] font-black text-navy-900 sm:text-[19px]">
        <Phrase>都内に寄せられた、太陽光発電・蓄電池の相談の件数</Phrase>
      </figcaption>
      <ol className="mt-6 flex h-56 items-end gap-2 border-b-[3px] border-navy-900 sm:h-64 sm:gap-5">
        {C.years.map((y, i) => (
          <li key={y.label} className="flex h-full flex-1 flex-col items-center justify-end">
            <span className={`font-heading font-black whitespace-nowrap text-navy-900 ${i === last ? "text-[17px] sm:text-[26px]" : "text-[15px] sm:text-[19px]"}`}>
              <span className="sr-only">{y.label}は</span>
              {y.count.toLocaleString("ja-JP")}
              <span className="text-[11px] sm:text-[13px]">件</span>
            </span>
            <span
              className={`grow-y mt-1 block w-full max-w-20 rounded-t-lg ${i === last ? "bg-orange-500" : "bg-green-400"}`}
              style={{ height: `${(y.count / max) * BAR_MAX}%`, ...growDelay(120 + i * 80) }}
              aria-hidden="true"
            />
          </li>
        ))}
      </ol>
      <ol className="mt-2 flex gap-2 text-center text-[12px] font-bold text-ink-2 sm:gap-5 sm:text-[14px]" aria-hidden="true">
        {C.years.map((y) => (
          <li key={y.label} className="flex-1 whitespace-nowrap">
            <span className="block sm:inline">令和</span>
            {y.short}
          </li>
        ))}
      </ol>

      <div className="mt-8 border-t border-dashed border-line-2 pt-6">
        <p className="font-heading text-[15px] leading-[1.5] font-black text-navy-900 sm:text-[17px]">
          <Phrase>令和7年度の相談の内容（複数選択・上位{C.keywords.length}つ）</Phrase>
        </p>
        <ul className="mt-4 space-y-2.5">
          {C.keywords.map((k) => (
            <li key={k.label} className="grid grid-cols-[8.5rem_1fr_3.25rem] items-center gap-2 text-[14px] sm:grid-cols-[11rem_1fr_4rem] sm:gap-3 sm:text-[15px]">
              <span className="leading-[1.4] text-ink"><Phrase>{k.label}</Phrase></span>
              <span className="h-3.5 overflow-hidden rounded-r-full" aria-hidden="true">
                <span className="block h-full rounded-r-full bg-green-400" style={{ width: `${(k.count / top) * 100}%` }} />
              </span>
              <span className="text-right font-heading font-bold text-navy-900">{k.count}件</span>
            </li>
          ))}
        </ul>
      </div>
      <SourceNote sources={[sources.tokyoConsumerReport]} className="mt-6 border-t border-line pt-3" />
    </figure>
  );
}
