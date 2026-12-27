import "server-only";
import { phrases } from "@/lib/phrases";

/** スマホのカードに出す、長い列の名前。折り返してよい所（文節の間）に、見えない区切り（U+200B）を入れる */
export function softLabel(label: string): string {
  return label.length > 7 ? phrases(label).join("\u200b") : label;
}
