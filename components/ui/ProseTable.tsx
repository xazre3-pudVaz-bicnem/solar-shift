import type { ReactNode } from "react";
import { keepNumbers } from "@/components/ui/keepNumbers";
import { cardLabels } from "@/lib/table-cards";

/**
 * 本文（.prose-ss）の中に置く表。横にはみ出すときはこの枠の中でスクロールする。
 * - 枠にフォーカスを当てられるので、キーボードでも横スクロールできる。
 * - はみ出しているときだけ「横にスクロールできます」が出る（globals.css の .table-scroll::before）。
 * - 4列以上の表は、cards に2列目からの見出しを渡す。スマホでは、1行を1枚のカードに組み替える（globals.css の .table-cards）。
 * ガイドやサービスページで <table> を直接書かず、これを使う。Markdown の表は ArticleBody が同じ枠で包む。
 */
export function ProseTable({ children, label = "表", cards }: { children: ReactNode; label?: string; cards?: string[] }) {
  return (
    <div className="table-scroll" role="group" aria-label={label} tabIndex={0}>
      <table className={cards ? "table-cards" : undefined} style={cards ? cardLabels(cards) : undefined}>
        {keepNumbers(children)}
      </table>
    </div>
  );
}
