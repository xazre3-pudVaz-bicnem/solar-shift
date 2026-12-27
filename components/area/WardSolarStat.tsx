import Link from "next/link";
import { SOLAR_RATE_CHECKED_AT, WARD_TOTAL, rateText, wardRate } from "@/data/solar-rate";
import { sources } from "@/data/sources";
import { SourceNote } from "@/components/ui/SourceNote";
import { Phrase } from "@/components/ui/Phrase";
import { growDelay, reveal } from "@/lib/reveal";

const n = (v: number) => v.toLocaleString("ja-JP");

/**
 * その区で、太陽光に適した建物のうちパネルがある割合（東京都の調査）。エリアのページに1つ置く。
 * 棒の全体が「適した建物」、色の付いた所が「パネルがある建物」。23区の並びは /guide/tokyo-solar-rate に任せる。
 */
export function WardSolarStat({ name, className = "" }: { name: string; className?: string }) {
  const w = wardRate(name);
  if (!w) return null;
  return (
    <figure className={`rounded-3xl bg-cream px-5 py-6 sm:px-8 sm:py-8 ${className}`} {...reveal()}>
      <figcaption className="sr-only">{name}で、太陽光に適した建物のうち、パネルがある建物の割合</figcaption>
      <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-8">
        <p className="leading-none whitespace-nowrap text-navy-900">
          <span className="font-en text-[52px] font-extrabold tracking-tight sm:text-[64px]">{rateText(w.rate)}</span>
          <span className="ml-1 text-[22px] font-black">％</span>
        </p>
        <p className="text-base leading-[1.9] text-ink">
          東京都の調査で、屋根の日当たりが太陽光に「適」とされた{name}の建物は{n(w.suitable)}棟です。そのうち、太陽光パネルがあるのは{n(w.installed)}棟でした。23区の合計は{rateText(WARD_TOTAL.rate)}％で、{w.rank === 1 ? `${name}は23区でいちばん高い割合です。` : `${name}は高いほうから${w.rank}番目です。`}
        </p>
      </div>
      <div className="mt-5" aria-hidden="true">
        <div className="h-6 overflow-hidden rounded-full bg-white">
          <div className="grow-x h-full rounded-r-md bg-orange-500" style={{ width: `${w.rate}%`, ...growDelay(200) }} />
        </div>
        <p className="mt-2 flex justify-between gap-4 text-[12px] leading-[1.5] font-bold text-ink-2">
          <span className="text-accent-text">パネルがある</span>
          <span>適した屋根で、まだ付いていない</span>
        </p>
      </div>
      <p className="mt-3">
        <Link href="/guide/tokyo-solar-rate" className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text">
          <Phrase>23区の順位と、わが家の屋根が向くかの確かめ方</Phrase>
        </Link>
      </p>
      <p className="mt-1 text-[12px] leading-[1.8] text-ink-2">※ 2023年の航空写真で数えたものです。住宅以外の建物も入ります。</p>
      <SourceNote sources={[{ ...sources.tokyoRenewablePlanGuideline, verifiedAt: SOLAR_RATE_CHECKED_AT }]} className="mt-1" />
    </figure>
  );
}
