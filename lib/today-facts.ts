import { nationalCurrentPrograms, statusOn, todayJst } from "../data/subsidies";
import { zehPrograms } from "../data/subsidies/zeh";
import { formatDateJa } from "./seo";

/**
 * 「今日の日付」と「受付が終わっている国の制度」を、事実シートの続きとして渡す文章（2026-12-27）。
 *
 * 事実シート（docs/VERIFIED_FACTS.md）には、制度の期限の日付は書いてあるが、今日がいつかは書いていない。
 * そのまま渡すと、期限が過ぎたあとも「申請できます」と書くおそれがある。記事を書くモデル・読み直すモデル（generate.ts）と
 * チャット（app/api/chat/route.ts）に、この文章を一緒に渡す。
 *
 * - 1日のあいだは同じ文字列（プロンプトキャッシュは、そのまま効く）。
 * - 形は事実シートと同じ（見出し・出典・箇条書き）。1つ目の節には出典が無いので、今日の日付は、記事の数値の根拠にならない（claims.ts）。
 * - 終わった制度は data/subsidies の期限から決める（ここに制度の名前や日付を書かない）。
 */
export interface EndedProgram {
  name: string;
  /** 受付の最後の日（YYYY-MM-DD） */
  end: string;
  sourceName: string;
  sourceUrl: string;
}

/** 国の制度のうち、期限の日付が過ぎて、受付が終わったもの（データで「受付終了」になっている制度は、事実シートにもそう書いてあるので入れない） */
export function endedPrograms(today = todayJst()): EndedProgram[] {
  const menus = nationalCurrentPrograms
    .flatMap((p) => p.menus)
    .filter((m) => m.status === "open" && statusOn(m, today) === "closed")
    .map((m) => ({ name: `${m.programName}（${m.name}）`, end: m.applicationEnd!, sourceName: m.sourceName, sourceUrl: m.sourceUrl }));
  const zeh = zehPrograms
    .filter((p) => p.level === "国" && today > p.validUntil)
    .map((p) => ({ name: p.name, end: p.validUntil, sourceName: p.sources[0].name, sourceUrl: p.sources[0].url }));
  return [...menus, ...zeh];
}

/** 渡す事実シート（facts）の続き。終わった制度は、facts に出典が載っているものだけを挙げる（題材に関係のない制度を、記事に持ち込ませない） */
export function todayFacts(facts: string, today = todayJst()): string {
  const ended = endedPrograms(today).filter((p) => facts.includes(p.sourceUrl));
  return [
    "",
    "## 今日の日付と、受付の期限の書き方",
    "",
    `- 今日は${formatDateJa(today)}です。事実シートにある受付期間・期限のうち、今日より前に終わったものは、終わったこととして書きます（「受付は終わっています」「〜までの受付でした」）。`,
    "- 終わった受付を「受付中です」「申請できます」「まだ間に合います」と書きません。これからの方には、次の受付を公式ページで確かめるように案内します。",
    "- 今日の日付を、情報の時点として書きません。情報の時点は、それぞれの節にある確認日です。",
    "- 記事を点検するとき：期限が今日より前の受付を「終わっている」と書いた文は、書かれている内容として扱います。いまも申請できるように書いた文は、書かれていない内容として扱います。",
    ...ended.flatMap((p) => [
      "",
      `### 受付が終わっている制度：${p.name}`,
      "",
      `出典：${p.sourceName} ${p.sourceUrl}`,
      "",
      `- 申請の受付は、${formatDateJa(p.end)}で終わっています。`,
    ]),
    "",
  ].join("\n");
}
