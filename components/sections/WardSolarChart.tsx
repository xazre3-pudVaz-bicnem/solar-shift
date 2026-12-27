import { OWNED_HOUSE_RATES, SOLAR_RATE_CHECKED_AT, WARD_RANKING, WARD_TOTAL, rateText } from "@/data/solar-rate";
import { servedAreas } from "@/data/areas";
import { sources } from "@/data/sources";
import { SourceNote } from "@/components/ui/SourceNote";
import { Phrase } from "@/components/ui/Phrase";
import { growDelay, reveal } from "@/lib/reveal";

/** 棒の右端の目盛り（％）。棒は長さを比べるためのもの。後ろに枠を敷くと「全体＝100％」に見えるので、敷かない */
const WARD_SCALE = 6;
const HOUSE_SCALE = 10;

const n = (v: number) => v.toLocaleString("ja-JP");

function Bar({ percent, tone, delay }: { percent: number; tone: string; delay: number }) {
  return (
    <span className="block h-4" aria-hidden="true">
      <span className={`grow-x block h-full rounded-r-full ${tone}`} style={{ width: `${percent}%`, ...growDelay(delay) }} />
    </span>
  );
}

/**
 * 23区の、太陽光に適した建物のうちパネルがある割合（東京都の調査）。高い順に並べ、23区の合計を同じ列に入れる。
 * 棟数も文字で出す（色と長さだけに頼らない）。対応エリアの区は、色と「対応エリア」の札で見分ける。
 */
export function WardSolarChart() {
  const served = servedAreas().map((a) => a.name);
  const at = WARD_RANKING.findIndex((w) => w.rate < WARD_TOTAL.rate);
  const rows = [
    ...WARD_RANKING.slice(0, at).map((w, i) => ({ ...w, rank: i + 1 })),
    { ...WARD_TOTAL, rank: 0 },
    ...WARD_RANKING.slice(at).map((w, i) => ({ ...w, rank: at + i + 1 })),
  ];
  return (
    <figure className="rounded-3xl bg-white p-5 shadow-card sm:p-8" {...reveal()}>
      <figcaption className="font-heading text-[16px] leading-[1.5] font-black text-navy-900 sm:text-[19px]">
        <Phrase>太陽光に適した建物のうち、パネルがある割合（23区・高い順）</Phrase>
      </figcaption>
      <ol className="mt-5 divide-y divide-dashed divide-line-2">
        {rows.map((w, i) => {
          const total = w.rank === 0;
          const ours = served.includes(w.name);
          return (
            <li key={w.name} className="grid grid-cols-[6.6rem_1fr_3.6rem] items-center gap-x-2 py-2 sm:grid-cols-[9.5rem_1fr_4rem_11rem] sm:gap-x-3">
              <span className="flex items-baseline gap-1.5 text-[14px] leading-[1.4] font-bold text-navy-900 sm:text-[15px]">
                {total ? (
                  <Phrase>{w.name}</Phrase>
                ) : (
                  <>
                    <span className="w-6 shrink-0 text-right font-en text-[12px] font-bold text-ink-3">
                      {w.rank}
                      <span className="sr-only">番目</span>
                    </span>
                    <span className="whitespace-nowrap">{w.name}</span>
                    {ours && <span className="hidden rounded-sm bg-orange-500 px-1 text-[10px] leading-[1.6] font-bold whitespace-nowrap text-navy-900 sm:inline">対応エリア</span>}
                  </>
                )}
              </span>
              <Bar percent={(w.rate / WARD_SCALE) * 100} tone={total ? "bg-navy-900" : ours ? "bg-orange-500" : "bg-green-400"} delay={80 + i * 25} />
              <span className="text-right font-heading text-[15px] font-black whitespace-nowrap text-navy-900 sm:text-[16px]">{rateText(w.rate)}％</span>
              <span className="col-span-2 col-start-2 mt-0.5 text-[12px] leading-[1.4] whitespace-nowrap text-ink-3 sm:col-span-1 sm:col-start-4 sm:mt-0 sm:text-right">
                {n(w.suitable)}棟のうち{n(w.installed)}棟
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px] leading-[1.6] text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-orange-500" aria-hidden="true" />
          SOLAR SHIFT の対応エリア
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-green-400" aria-hidden="true" />
          そのほかの区
        </span>
      </p>
      <p className="mt-3 text-[12px] leading-[1.8] text-ink-2">
        ※ 「東京ソーラー屋根台帳」で「適」とされた建物の数え方です。住宅以外の建物も入ります。航空写真は2023年のものです。23区の合計は、当サイトで計算しました。
      </p>
      <SourceNote sources={[{ ...sources.tokyoRenewablePlanGuideline, verifiedAt: SOLAR_RATE_CHECKED_AT }]} className="mt-3 border-t border-line pt-3" />
    </figure>
  );
}

/** 戸建ての持ち家のうち、太陽光発電がある家の割合（国の調査）。全国・近くの県と、東京都・23区を並べる */
export function OwnedHouseChart() {
  return (
    <figure className="rounded-3xl bg-white p-5 shadow-card sm:p-8" {...reveal()}>
      <figcaption className="font-heading text-[16px] leading-[1.5] font-black text-navy-900 sm:text-[19px]">
        <Phrase>戸建ての持ち家のうち、太陽光発電がある家の割合（2023年10月）</Phrase>
      </figcaption>
      <ul className="mt-5 space-y-3">
        {OWNED_HOUSE_RATES.map((r, i) => {
          const tokyo23 = r.label === "東京23区";
          return (
            <li key={r.label} className="grid grid-cols-[5.25rem_1fr_3.2rem] items-center gap-x-2 sm:grid-cols-[7rem_1fr_3.6rem] sm:gap-x-3">
              <span className="text-[14px] font-bold whitespace-nowrap text-navy-900 sm:text-[15px]">{r.label}</span>
              <Bar percent={(r.percent / HOUSE_SCALE) * 100} tone={tokyo23 ? "bg-orange-500" : "bg-green-400"} delay={80 + i * 70} />
              <span className="text-right font-heading text-[16px] font-black whitespace-nowrap text-navy-900">{r.percent.toFixed(1)}％</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[12px] leading-[1.8] text-ink-2">※ 一部の住宅を選んで調べ、全体を推計した値です。マンションなどの共同住宅と、借家は入っていません。</p>
      <SourceNote sources={[sources.housingSurvey2023]} className="mt-3 border-t border-line pt-3" />
    </figure>
  );
}
