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
  /** 制度の名前だけ（メニュー名・かっこの中を除く） */
  programName: string;
  /** 受付の最後の日（YYYY-MM-DD） */
  end: string;
  sourceName: string;
  sourceUrl: string;
  /** この制度の公式ページ（記事の出典と照らし合わせる） */
  pages: string[];
}

/** 国の制度のうち、期限の日付が過ぎて、受付が終わったもの（データで「受付終了」になっている制度は、事実シートにもそう書いてあるので入れない） */
export function endedPrograms(today = todayJst()): EndedProgram[] {
  const menus = nationalCurrentPrograms.flatMap((p) =>
    p.menus
      .filter((m) => m.status === "open" && statusOn(m, today) === "closed")
      .map((m) => ({ name: `${m.programName}（${m.name}）`, programName: m.programName, end: m.applicationEnd!, sourceName: m.sourceName, sourceUrl: m.sourceUrl, pages: [p.sourceUrl, m.sourceUrl] })),
  );
  const zeh = zehPrograms
    .filter((p) => p.level === "国" && today > p.validUntil)
    .map((p) => ({ name: p.name, programName: p.name.replace(/（.*$/, ""), end: p.validUntil, sourceName: p.sources[0].name, sourceUrl: p.sources[0].url, pages: p.sources.map((s) => s.url) }));
  return [...menus, ...zeh];
}

/**
 * 記事の出典に載っている国の制度のうち、受付が終わったもの（記事の冒頭の案内に使う。期限の翌日から、自動で出る）。
 * 制度の専用サイト（パスが / の公式ページ）は、そのサイトのどのページが出典でも、その制度の記事とみなす。ほかは、同じ URL のときだけ
 * （SII の zehweb.jp は、蓄電池の登録製品の検索など、ほかの用のページもあるため）。同じ名前の制度（リフォームと新築）は、1つにまとめる。
 */
export function endedProgramsIn(sources: readonly { url: string }[], today = todayJst()): { programName: string; end: string }[] {
  const cites = (page: string) => sources.some((s) => (new URL(page).pathname === "/" ? s.url.startsWith(page) : s.url === page));
  const hits = endedPrograms(today).filter((p) => p.pages.some(cites));
  return hits.filter((p, i) => hits.findIndex((x) => x.programName === p.programName) === i).map(({ programName, end }) => ({ programName, end }));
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
