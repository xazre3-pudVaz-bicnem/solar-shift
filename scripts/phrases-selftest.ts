/**
 * 見出しなどの短い文字を、文節で区切る規則（lib/phrases.ts）の自己診断。
 *   npm run phrases:selftest            確かめる
 *   npm run phrases:selftest -- --show  サイトの題名を区切った結果を全部出す（目で確かめるとき）
 *
 * - 区切っても、つなげれば元の文字に戻る
 * - 行の頭に「、」「っ」「ー」など、行の終わりに「（」が来る区切り方をしない
 * - 下の例のとおりに区切る（語の途中で折れていたことのある言い方）
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { phrases } from "../lib/phrases";
import { faqs } from "../data/faq";
import { guides } from "../data/guides";

let failed = 0;
const ok = (cond: boolean, label: string, detail = "") => {
  if (!cond) {
    failed += 1;
    console.log(`  NG  ${label}${detail ? `  →  ${detail}` : ""}`);
  }
};

/** 「｜」は区切ってよい所。text はこれを抜いた文字 */
const EXAMPLES = [
  "補助金の｜整理から｜導入後まで。",
  "葛飾区で｜導入された｜お客様の事例",
  "電気を｜買う｜暮らしから、",
  "無料相談・｜お見積もりを｜依頼する",
  "お問い合わせについて｜よくある質問",
  "機器の｜比べ方を見る",
  "どうすれば｜よいですか？",
  "3か月以内に申請",
  "補助金｜シミュレーターを使う",
  "見える化と｜制御の｜しくみ",
  "令和8年度の｜補助金",
  "間に合いますか？",
  "窓口へ｜行かないと｜いけませんか？",
  "家庭用蓄電池は｜いらない？",
];
for (const e of EXAMPLES) {
  const got = phrases(e.replaceAll("｜", "")).join("｜");
  ok(got === e, `例：${e}`, got);
}
// 読みがなは区切らない
ok(phrases("ぶいつーえいち").length === 1, "読みがなは区切らない");

const dir = path.join(process.cwd(), "content", "blog");
const texts = new Set<string>([...faqs.map((f) => f.q), ...guides.map((g) => g.title)]);
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md"))) {
  const { data, content } = matter(fs.readFileSync(path.join(dir, f), "utf8"));
  texts.add(String(data.title));
  for (const m of content.matchAll(/^#{1,3}\s+(.+?)\s*$/gm)) texts.add(m[1].replace(/[*_`]/g, ""));
}
for (const t of texts) {
  const parts = phrases(t);
  ok(parts.join("") === t, "つなげると元に戻る", t);
  ok(parts.every((p) => !/^[、。，．・：）」』】？！ー〜％ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/.test(p)), "行の頭に置かない文字", parts.join("｜"));
  ok(parts.every((p) => !/[（「『【]$/.test(p)), "行の終わりに置かない文字", parts.join("｜"));
}
if (process.argv.includes("--show")) for (const t of texts) console.log(phrases(t).join("｜"));

console.log(failed === 0 ? `PASS  文節の区切り（例 ${EXAMPLES.length} 件・サイトの題名と見出し ${texts.size} 件）` : `NG  ${failed} 件`);
process.exit(failed === 0 ? 0 : 1);
