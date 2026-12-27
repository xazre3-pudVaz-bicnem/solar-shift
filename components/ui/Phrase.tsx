import "server-only";
import { Children, Fragment, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { MAX, phrases, width } from "@/lib/phrases";

/**
 * 見出しと短い文字を、文節の境目でだけ折り返す（文節の境目に <wbr> を入れ、.ph の word-break: keep-all で、ほかの所では折らない）。
 * iPhone の Safari には文節で折り返す CSS が無く、包まないと「補助金の整／理から」と語の途中で折れる。
 *
 * - 使うのは、見出し・題名・ボタン・札・目次・よくある質問の問いなど。本文の段落・表・出典には使わない（ふつうの文章として折る）。
 * - 蛍光ペン（.marker）などの要素が混ざっていてもよい（文字をつなげて区切り、要素の中にも <wbr> を入れる）。
 * - 辞書をサーバー側で使うので、"use client" のファイルから読み込まない。画面側の部品には、サーバーから <Phrase> を渡すか、
 *   文節の境目に <wbr /> を手で書いて、className="ph" を付ける。
 * - flex の箱（ボタンなど）の中では PhraseItems を使う（文字のかたまりごとに1つの span にまとめ、項目の数を変えない）。
 */
export function Phrase({ children }: { children: ReactNode }) {
  return <span className="ph">{withBreaks(children)}</span>;
}

/** flex の箱の中身用。隣り合う文字を1つの span にまとめる。矢印などの要素は、そのまま並べる */
export function PhraseItems({ children }: { children: ReactNode }) {
  const out: ReactNode[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push(<Phrase key={`t${out.length}`}>{text}</Phrase>);
    text = "";
  };
  Children.forEach(children, (child, i) => {
    if (typeof child === "string" || typeof child === "number") {
      text += String(child);
      return;
    }
    if (child === null || child === undefined || typeof child === "boolean") return;
    flush();
    if (isHost(child) && child.type === "span" && textOf(child.props.children) !== "") {
      out.push(cloneElement(child, { key: `e${i}` }, <Phrase>{child.props.children}</Phrase>));
    } else {
      out.push(<Fragment key={`e${i}`}>{child}</Fragment>);
    }
  });
  flush();
  return <>{out}</>;
}

/** 行の終わりに置かない、かっこの始まり */
const OPEN = "（(「『【〔";
/** 行の頭に置かない、かっこの終わりと句読点 */
const CLOSE = "）)」』】〕、。，．？！％…・：；";
/** 折れることのある所：かっこ・句読点のすぐ後ろ（Safari）、数の範囲の途中（Chrome） */
const SLIPS = new RegExp(`[${OPEN}${CLOSE}].|[0-9][〜～-][0-9]`);
/** 長い文節の中で、離さない組：数の範囲／かっこの始まりと次の2文字／文字と、その後ろの句読点・かっこの終わり（ひらがなが続けば、1文字まで） */
const GLUE = new RegExp(`[0-9]+[〜～-][0-9]+|[${OPEN}]+.{1,2}[${CLOSE}ー]*|.[${CLOSE}ー]*[${CLOSE}][ぁ-ん]?`);

/**
 * かっこ・句読点（「（2026年度）」「20万円」、」）と、数の範囲（「25〜40㎡」）が入った短い文節は、1行に保つ。
 * keep-all でも、Safari は全角のかっこ・句読点のすぐ後ろならどこでも折り（「上限20万円」／、都は」と、読点が行の頭に来る）、
 * Chrome は「〜」と数字の間で折るため（「行の頭に置かない」決まり＝line-break: strict は、keep-all の間は効かない）。
 * 長い文節は、全部を1行に保つと狭い画面ではみ出すので、離れてはいけない組だけをつなげる。
 */
function oneLine(part: string, key: string): ReactNode {
  if (width(part) > MAX) return <Fragment key={key}>{glued(part)}</Fragment>;
  if (!SLIPS.test(part)) return part;
  return (
    <span key={key} className="whitespace-nowrap">
      {part}
    </span>
  );
}

/** 離さない組だけを、1行に保つ */
function glued(part: string): ReactNode {
  const glue = GLUE.exec(part);
  if (!glue) return part;
  return (
    <>
      {part.slice(0, glue.index)}
      <span className="whitespace-nowrap">{glue[0]}</span>
      {glued(part.slice(glue.index + glue[0].length))}
    </>
  );
}

/** 隣り合う文字と数（{区名}（{制度の名前}）など）を、1つの文字列にまとめる。かっこと中の文字が分かれていると、離さない組を見分けられない */
function joinText(node: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  Children.forEach(node, (child) => {
    const last = out[out.length - 1];
    if (typeof child !== "string" && typeof child !== "number") out.push(child);
    else if (typeof last === "string") out[out.length - 1] = last + child;
    else out.push(String(child));
  });
  return out;
}

type Host = ReactElement<{ children?: ReactNode }, string>;

/** HTML の要素か（部品は中の文字が分からないので、そのまま出す） */
function isHost(node: ReactNode): node is Host {
  return isValidElement(node) && typeof node.type === "string";
}

const isFragment = (node: ReactNode): node is ReactElement<{ children?: ReactNode }> => isValidElement(node) && node.type === Fragment;

/** 見出しの中で、別の行になる要素（<span className="block"> など）。前後の文字とつなげて区切らない */
const isBlock = (el: Host) => /(?:^|\s)(?:block|flex|grid)(?:\s|$)/.test((el.props as { className?: string }).className ?? "");

/** 要素をまたいで、文字だけをつなげる。改行は \n、中の分からない部品は \n と同じ扱い（そこで区切る） */
function textOf(node: ReactNode): string {
  let out = "";
  Children.forEach(node, (child) => {
    if (typeof child === "string" || typeof child === "number") out += String(child);
    else if (isHost(child)) out += child.type === "br" ? "\n" : isBlock(child) ? `\n${textOf(child.props.children)}\n` : textOf(child.props.children);
    else if (isFragment(child)) out += textOf(child.props.children);
    else if (isValidElement(child)) out += "\n";
  });
  return out;
}

function withBreaks(children: ReactNode): ReactNode {
  const text = textOf(children);
  const cuts = new Set<number>();
  let base = 0;
  for (const line of text.split("\n")) {
    let at = base;
    for (const part of phrases(line).slice(0, -1)) cuts.add((at += part.length));
    base += line.length + 1;
  }

  let pos = 0;
  const emit = (node: ReactNode): ReactNode[] => {
    const out: ReactNode[] = [];
    Children.forEach(joinText(node), (child, i) => {
      if (typeof child === "string" || typeof child === "number") {
        const s = String(child);
        let from = 0;
        for (let k = 0; k < s.length; k++) {
          if (!cuts.has(pos + k)) continue;
          if (k > from) out.push(oneLine(s.slice(from, k), `n${i}-${from}`));
          out.push(<wbr key={`w${i}-${k}`} />);
          from = k;
        }
        if (from < s.length) out.push(oneLine(s.slice(from), `n${i}-${from}`));
        pos += s.length;
      } else if (isHost(child)) {
        if (child.type === "br") {
          pos += 1;
          out.push(<br key={`b${i}`} />);
        } else if (child.props.children === undefined || child.props.children === null) {
          out.push(<Fragment key={`h${i}`}>{child}</Fragment>);
        } else {
          const edge = isBlock(child) ? 1 : 0;
          pos += edge;
          out.push(cloneElement(child, { key: `h${i}` }, ...emit(child.props.children)));
          pos += edge;
        }
      } else if (isFragment(child)) {
        out.push(<Fragment key={`f${i}`}>{emit(child.props.children)}</Fragment>);
      } else if (isValidElement(child)) {
        pos += 1;
        out.push(<Fragment key={`c${i}`}>{child}</Fragment>);
      }
    });
    return out;
  };
  return emit(children);
}
