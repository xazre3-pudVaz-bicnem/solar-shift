import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Element, ElementContent, Root, RootContent } from "hast";
import { Phrase } from "@/components/ui/Phrase";
import { keepNumbers } from "@/components/ui/keepNumbers";
import { softLabel } from "@/components/ui/softLabel";
import { cardLabels, tableHead } from "@/lib/table-cards";

/** 記事の途中の入口（inlineCta）を、何番目の大見出しの前に差し込むか。大見出しがこれより少ない記事には出さない */
const INLINE_CTA_BEFORE_HEADING = 3;

/**
 * 記事の ## 見出しの一覧（目次用）。id は本文側（rehypeSections）が付ける番号と同じ並びになる。
 * 本文の # は h2 に落として描画するので、# と ## の両方を数える。
 */
export function articleHeadings(markdown: string): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  let inCode = false;
  for (const line of String(markdown).split(/\r?\n/)) {
    if (/^```/.test(line)) inCode = !inCode;
    if (inCode) continue;
    const m = line.match(/^#{1,2}\s+(.+?)\s*$/);
    if (m) out.push({ id: `sec-${out.length + 1}`, label: m[1].replace(/[*_`]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") });
  }
  return out;
}

/**
 * 本文を h2 ごとの <section> に分ける（rehype プラグイン）。
 * 区画に分けておくと、画面外の区画の描画を後回しにできる（.cv-block）。
 * 記事は 2,000〜3,000 字あり、分けないと最初の描画で全文の文字組みをすることになる。
 * 最初の h2 より前（導入文）は、そのまま残す。
 * 見出しには sec-1, sec-2 … の id を付ける（目次からのページ内リンク用）。
 * asideBefore を渡すと、その番号の見出しの区画の手前に空の <aside> を1つ置く（記事の途中の入口の場所。描画は ArticleBody）。
 * Markdown の生の HTML は描画しない設定なので、本文から <aside> が来ることはない。
 */
function rehypeSections(options: { asideBefore?: number } = {}) {
  const asideBefore = options.asideBefore ?? 0;
  return (tree: Root) => {
    const out: RootContent[] = [];
    let current: Element | null = null;
    let n = 0;
    for (const node of tree.children) {
      if (node.type === "element" && (node.tagName === "h2" || node.tagName === "h1")) {
        n += 1;
        if (n === asideBefore) out.push({ type: "element", tagName: "aside", properties: {}, children: [] });
        node.properties = { ...(node.properties ?? {}), id: `sec-${n}` };
        current = { type: "element", tagName: "section", properties: { className: ["cv-block"] }, children: [node] };
        out.push(current);
      } else if (current) {
        current.children.push(node as ElementContent);
      } else {
        out.push(node);
      }
    }
    tree.children = out;
  };
}

/**
 * Markdown 本文の描画。内部リンクは next/link、外部リンクは別タブ＋noopener。
 * inlineCta を渡すと、3つ目の大見出しの手前に1回だけ描く（components/blog/ArticleInlineCta.tsx）。
 */
export function ArticleBody({ markdown, inlineCta }: { markdown: string; inlineCta?: ReactNode }) {
  return (
    <div className="prose-ss">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSections, { asideBefore: inlineCta ? INLINE_CTA_BEFORE_HEADING : 0 }]]}
        components={{
          // rehypeSections が置いた場所に、記事の途中の入口を描く
          aside: () => <>{inlineCta}</>,
          a: ({ href, children }) => {
            const h = href ?? "#";
            if (h.startsWith("/")) return <Link href={h}>{children}</Link>;
            if (h.startsWith("#")) return <a href={h}>{children}</a>;
            return (
              <a href={h} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
          // 表は横スクロールできる枠で包む（キーボードでもスクロールできるようにフォーカス可能にする）
          // 4列以上の表は、スマホでは1行を1枚のカードに組み替える（右の列が画面の外に隠れないように）
          table: ({ children, node }) => {
            const head = tableHead(node);
            const cards = head.length >= 4;
            return (
              <div className="table-scroll" role="group" aria-label="表" tabIndex={0}>
                <table className={cards ? "table-cards" : undefined} style={cards ? cardLabels(head.slice(1).map(softLabel)) : undefined}>
                  {children}
                </table>
              </div>
            );
          },
          // 表の細い列で「40万／円」と折らない
          td: ({ children, style }) => <td style={style}>{keepNumbers(children)}</td>,
          // チェックリスト（- [ ]）のチェックボックスは操作できない飾りなので、名前だけ付けておく
          input: ({ type, checked, disabled }) => <input type={type} checked={checked} disabled={disabled} readOnly aria-label={checked ? "チェック済み" : "未チェック"} />,
          // 本文内の h1 は見出し階層を壊すので h2 に落とす（id は rehypeSections が付けたものを引き継ぐ）
          h1: ({ children, id }) => (
            <h2 id={id} className="scroll-mt-24">
              <Phrase>{children}</Phrase>
            </h2>
          ),
          h2: ({ children, id }) => (
            <h2 id={id} className="scroll-mt-24">
              <Phrase>{children}</Phrase>
            </h2>
          ),
          h3: ({ children }) => (
            <h3>
              <Phrase>{children}</Phrase>
            </h3>
          ),
          img: ({ src, alt }) => (
            // 記事内画像は <img> のまま（サイズ不明のため next/image を使わない）。後から画像を整備したら差し替える。
            // eslint-disable-next-line @next/next/no-img-element
            <img src={typeof src === "string" ? src : undefined} alt={alt ?? ""} loading="lazy" decoding="async" />
          ),
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
