import type { CSSProperties } from "react";

/**
 * スマホで、4列以上の表を「1行＝1枚のカード」に組み替えるための道具（見た目は app/globals.css の .table-cards）。
 * それまでは横に送って読む作りで、右端の列が画面の外に隠れていた（2026-12-27）。
 */

/** 2列目からの見出しを、CSS の変数 --c2・--c3 … として table に渡す。カードでは、それぞれの値の前にこの文字を添える */
export function cardLabels(labels: string[]): CSSProperties {
  return Object.fromEntries(labels.map((label, i) => [`--c${i + 2}`, JSON.stringify(label)])) as CSSProperties;
}

type Node = { tagName?: string; value?: string; children?: Node[] };

const textIn = (n: Node): string => (n.value ?? "") + (n.children ?? []).map(textIn).join("");
const child = (n: Node | undefined, tag: string) => n?.children?.find((c) => c.tagName === tag);

/** Markdown の表（react-markdown が渡す node）から、見出しの行の文字を取り出す */
export function tableHead(node: unknown): string[] {
  const row = child(child(node as Node | undefined, "thead"), "tr");
  return (row?.children ?? []).filter((c) => c.tagName === "th").map((c) => textIn(c).trim());
}
