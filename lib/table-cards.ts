import type { CSSProperties } from "react";

/**
 * スマホで、4列以上の表を「1行＝1枚のカード」に組み替えるための道具（見た目は app/globals.css の .table-cards）。
 * それまでは横に送って読む作りで、右端の列が画面の外に隠れていた（2026-12-27）。
 */

/**
 * 2列目からの見出しを、CSS の変数 --c2・--c3 … として table に渡す。カードでは、それぞれの値の前にこの文字を添える。
 * 7文字までの短い名前にする。長い名前になる記事の表では、softLabel（components/ui/softLabel.ts）で折り返してよい所に印を入れてから渡す
 */
export function cardLabels(labels: string[]): CSSProperties {
  return Object.fromEntries(labels.map((label, i) => [`--c${i + 2}`, JSON.stringify(label)])) as CSSProperties;
}

/** 数と単位（「40万円」「5分の1」「2026年」）と、それ以外に分ける。奇数番目が数と単位。表の細い列で「40万／円」と折らないために使う。後ろの「）」「、」と「/kW」も一緒にする（かたまりのすぐ後ろで折れて、行の頭に「）」が来るため） */
export function splitNumbers(text: string): string[] {
  return text.split(/(\d[\d,.]*(?:分の\d+|(?:万|億|千)?(?:円|ポイント|台|年度|年|か月|カ月|月|日|時間|分|秒|割|倍|人|枚|戸|回|階|級|号|歳|週間|か所|畳|坪|㎡|m²|kWh|kW|mm|cm|m|L|kg|%|％)(?:[/／](?:kWh|kW|台|戸|年|月|日|回|㎡|m²|畳))?)[）」』、。，．・：]{0,2})/);
}

type Node = { tagName?: string; value?: string; children?: Node[] };

const textIn = (n: Node): string => (n.value ?? "") + (n.children ?? []).map(textIn).join("");
const child = (n: Node | undefined, tag: string) => n?.children?.find((c) => c.tagName === tag);

/** Markdown の表（react-markdown が渡す node）から、見出しの行の文字を取り出す */
export function tableHead(node: unknown): string[] {
  const row = child(child(node as Node | undefined, "thead"), "tr");
  return (row?.children ?? []).filter((c) => c.tagName === "th").map((c) => textIn(c).trim());
}
