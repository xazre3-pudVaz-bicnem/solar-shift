import type { Topic } from "./topics";
import { similarity, extractYenAmounts, type ExistingPost } from "./validate";
import { extractNumTokens, isNeutralQuantity, type FactIndex } from "./claims";
import { findCannibalPage } from "../seo-map";
import { blogCategories } from "../../data/blog-categories";
import { guides } from "../../data/guides";

/**
 * 題材の台帳の検査（API を呼ぶ前に分かる不備を落とす）。人が書いた題材（scripts/blog-selftest.ts）と、
 * Claude が考えた題材（auto-topics.ts。保存する前に）の両方で、同じ決まりを使う。
 *
 *   - 固定ページのキーワードと取り合わない（lib/seo-map.ts の findCannibalPage。1検索意図＝1URL）
 *   - 題名・切り口の数値は事実シートにあるものだけ（モデルはその数値を書いて、品質ゲートに落ち続ける）
 *   - 金額は記事に書ける金額だけ・％の数値は使わない
 *   - カテゴリが台帳にあり、links にカテゴリの親ページがある
 *   - 既存の記事・ガイドと検索意図が近くない（Dice 0.6 以上は近い）
 */
export const INTENT_NEAR = 0.6;

export interface TopicCheckContext {
  /** 公開済みの記事（content/blog ＋ Vercel Blob） */
  published: ExistingPost[];
  factIndex: FactIndex;
  /** 記事に書ける金額（facts.ts の allowedYenAmounts） */
  yen: Set<number>;
}

/** 数値・金額・％の検査（題名・切り口など、題材の文に使う） */
export function numberProblems(text: string, ctx: Pick<TopicCheckContext, "factIndex" | "yen">): string[] {
  const problems: string[] = [];
  for (const tok of extractNumTokens(text)) {
    if (tok.kind === "quantity" && isNeutralQuantity(tok.key)) continue;
    if (tok.kind === "date" && ctx.factIndex.neutral.has(tok.key)) continue;
    if (!ctx.factIndex.tokens.has(tok.key)) problems.push(`事実シートに無い数値「${tok.raw.trim()}」`);
  }
  for (const y of extractYenAmounts(text)) if (!ctx.yen.has(y.value)) problems.push(`記事に書けない金額「${y.raw}」`);
  if (/[\d０-９.]+\s*(%|％)/.test(text)) problems.push("％の数値（記事では書けない）");
  return problems;
}

export function topicProblems(t: Topic, ctx: TopicCheckContext): string[] {
  const problems: string[] = [];
  const hit = findCannibalPage(t.intent);
  if (hit) problems.push(hit.reason);
  // 自動の題材は searchIntent も見る（人が書いた題材には無い）
  problems.push(...numberProblems([t.title, t.angle, t.searchIntent].filter(Boolean).join("\n"), ctx));
  const pillars = blogCategories.find((c) => c.slug === t.category)?.pillarLinks;
  if (!pillars) problems.push(`カテゴリ「${t.category}」が無い`);
  else if (!pillars.some((l) => t.links.includes(l))) problems.push(`links にカテゴリの親ページ（${pillars.join(" / ")}）が無い`);
  const near = Math.max(0, ...ctx.published.map((p) => (p.intent ? similarity(t.intent, p.intent) : 0)), ...guides.map((g) => similarity(t.intent, g.intent)));
  if (near >= INTENT_NEAR) problems.push(`既存の記事・ガイドと検索意図が近い（${near.toFixed(2)}）`);
  return problems;
}
