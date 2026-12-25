import { Fragment } from "react";

/**
 * 画面側の部品（"use client"）用の Phrase。文節の境目に「|」を書いた文字を <wbr> で区切る。
 *
 * 見え方は components/ui/Phrase.tsx と同じ（.ph の word-break: keep-all で、区切り以外では折らない）。
 * 辞書をブラウザに配らないために、区切りは手で書く。短いかっこ書きは1行に保つ（Safari は「（」のすぐ後ろで折るため）。
 */
export function Ph({ t }: { t: string }) {
  return (
    <span className="ph">
      {t.split("|").map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {/[（「『【]/.test(part) && part.length <= 12 ? <span className="whitespace-nowrap">{part}</span> : part}
        </Fragment>
      ))}
    </span>
  );
}
