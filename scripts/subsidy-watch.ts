#!/usr/bin/env tsx
/**
 * 補助金の公式ページの見張り（新しい年度の案内・金額の変更・受付の終了に、早く気づくため）。
 *   npm run subsidies:watch
 * .github/workflows/subsidy-watch.yml が週2回動かす。「要確認」が1件でもあれば失敗にする（GitHub からメールが届く）。
 *
 * 見ること（葛飾区のかつしかエコ助成金・東京都の太陽光と蓄電池。data/subsidies が正本）
 *   1. 新しい年度のページ：東京都は、いまのページの URL の /r8/ を /r9/ に変えたページが開けるか。
 *      葛飾区は、かつしかエコ助成金の一覧のページに「令和9年度《個人住宅用》」のような案内が出たか。
 *   2. 金額：data/subsidies の金額の表記（6万円・上限30万円・1/4 など）が、いまも公式ページにあるか。
 *      無くなっていたら、金額が変わった可能性がある。
 *   3. 受付の終了：data/subsidies で「受付中」の制度のページに、「受付を終了」「予算額に達し」などが出ていないか。
 *   4. 葛飾区のページの「更新日」が、前に確かめたときから変わっていないか（変わっていたら中身を読み直す）。
 *
 * 要確認が出たら：公式ページ（と手引きの PDF）を読み、data/subsidies と docs/VERIFIED_FACTS.md を直す。
 * 年度が変わるときの手順は docs/seo-playbook.md の5。直したら、下の EXPECTED_UPDATED（葛飾区の更新日）も新しい日付にする。
 * 機械が読むのはページの文字だけ。PDF・画像の中身は見ていないので、これで「変わっていない」とは言い切れない。
 */
import { katsushikaProgram } from "../data/subsidies/katsushika";
import { tokyoSolarProgram, tokyoBatteryProgram } from "../data/subsidies/tokyo";
import { sources } from "../data/sources";
import type { SubsidyProgram } from "../data/subsidies/types";

/** 葛飾区のかつしかエコ助成金のページの「更新日」（前に確かめたときの表記）。ページを読み直して data を直したら、ここも直す */
const EXPECTED_UPDATED = "令和8年4月1日";

const HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  "accept-language": "ja,en;q=0.8",
};

type Finding = { level: "要確認" | "注意"; where: string; what: string };
const findings: Finding[] = [];
const notes: string[] = [];

/** 全角の数字・記号を半角に、空白を取る（「６万円」「6 万円」も「6万円」として探す） */
export function normalize(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[／]/g, "/")
    .replace(/[．]/g, ".")
    .replace(/\s+/g, "");
}

/** HTML から文字だけを取り出す */
export function htmlText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

/** 金額の表記から、ページで探す語を取り出す（6万円・1/4・3.75kW など） */
export function amountTokens(text: string): string[] {
  return [...normalize(text).matchAll(/\d+(?:\.\d+)?万円|\d+\/\d+|\d+(?:\.\d+)?kW(?!h)/g)].map((m) => m[0]);
}

/** 和暦の年度の数字（「令和8年度（2026年度）」→ 8） */
export function reiwaYear(fiscalYear: string): number | null {
  const m = normalize(fiscalYear).match(/令和(\d+)年度/);
  return m ? Number(m[1]) : null;
}

async function fetchText(url: string): Promise<{ status: number; text: string; finalUrl: string }> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const res = await fetch(url, { headers: HEADERS, redirect: "follow", signal: AbortSignal.timeout(30_000) });
      const body = await res.text();
      if (res.status >= 500 && attempt === 1) {
        await new Promise((r) => setTimeout(r, 5_000));
        continue;
      }
      return { status: res.status, text: htmlText(body), finalUrl: res.url };
    } catch (e) {
      if (attempt === 2) return { status: 0, text: "", finalUrl: url };
      await new Promise((r) => setTimeout(r, 5_000));
    }
  }
  return { status: 0, text: "", finalUrl: url };
}

/** 2. 金額と 3. 受付の終了 */
async function checkProgram(p: SubsidyProgram): Promise<void> {
  const page = await fetchText(p.sourceUrl);
  if (page.status !== 200) {
    findings.push({ level: "注意", where: p.sourceUrl, what: `ページを開けませんでした（${page.status || "通信できない"}）。一時的な不調か、URL が変わった可能性があります` });
    return;
  }
  const text = normalize(page.text);
  const missing: string[] = [];
  for (const m of p.menus) {
    for (const t of new Set(amountTokens(`${m.amount} ${m.maxAmount}`))) {
      if (!text.includes(t)) missing.push(`${m.name}：${t}`);
    }
  }
  if (missing.length > 0) {
    findings.push({ level: "要確認", where: p.sourceUrl, what: `data/subsidies の金額の表記がページに見当たりません（金額が変わった可能性）：${missing.join("、")}` });
  } else {
    notes.push(`${p.programName}：金額の表記 ${p.menus.length} 件分がページにあります`);
  }
  const open = p.menus.some((m) => m.status === "open");
  const closed = text.match(/受付(を)?終了|受け付けを終了|予算額に達し|予算の上限に達し/);
  if (open && closed) {
    findings.push({ level: "要確認", where: p.sourceUrl, what: `「受付中」の制度のページに「${closed[0]}」とあります。受付の状況を確かめてください` });
  }
  if (p.area === "katsushika") {
    const updated = page.text.match(/更新日\s*([^\s]+年\d+月\d+日)/);
    if (!updated) findings.push({ level: "注意", where: p.sourceUrl, what: "ページの「更新日」を読み取れませんでした（ページの作りが変わった可能性）" });
    else if (normalize(updated[1]) !== normalize(EXPECTED_UPDATED)) {
      findings.push({ level: "要確認", where: p.sourceUrl, what: `ページの更新日が「${EXPECTED_UPDATED}」から「${updated[1]}」に変わりました。中身を読み直してください` });
    } else notes.push(`葛飾区のページの更新日は ${updated[1]} のまま`);
  }
}

/** 1. 新しい年度のページ（東京都：URL の年度を1つ進めたページ） */
async function checkTokyoNextYear(p: SubsidyProgram): Promise<void> {
  const now = reiwaYear(p.fiscalYear);
  if (now === null || !p.sourceUrl.includes(`/r${now}/`)) {
    findings.push({ level: "注意", where: p.sourceUrl, what: "URL から年度を読み取れず、新しい年度のページを確かめられませんでした" });
    return;
  }
  const next = p.sourceUrl.replace(`/r${now}/`, `/r${now + 1}/`);
  const page = await fetchText(next);
  // 開けて、しかも新しい年度の名前が書いてあるときだけ「公開された」とみなす（エラーのページが 200 で返る場合に備える）
  if (page.status === 200 && normalize(page.text).includes(`令和${now + 1}年度`)) {
    findings.push({ level: "要確認", where: next, what: `東京都の令和${now + 1}年度のページが公開されています（${p.programName}）。金額・期間・要件を確かめて data/subsidies を直してください` });
  } else notes.push(`${p.programName}：令和${now + 1}年度のページはまだありません（${page.status || "通信できない"}）`);
}

/** 1. 新しい年度のページ（葛飾区：一覧のページの案内） */
async function checkKatsushikaNextYear(): Promise<void> {
  const now = reiwaYear(katsushikaProgram.fiscalYear);
  const index = sources.katsushikaEcoIndex.url;
  const page = await fetchText(index);
  if (page.status !== 200 || now === null) {
    findings.push({ level: "注意", where: index, what: `一覧のページを開けませんでした（${page.status || "通信できない"}）` });
    return;
  }
  const text = normalize(page.text);
  const next = new RegExp(`令和${now + 1}年度[^。]{0,12}(《個人住宅用》|個人住宅用|かつしかエコ助成金)`);
  const hit = text.match(next);
  if (hit) findings.push({ level: "要確認", where: index, what: `かつしかエコ助成金の一覧に「${hit[0]}」が出ています。令和${now + 1}年度の案内を読み、data/subsidies を直してください` });
  else notes.push(`かつしかエコ助成金：一覧に令和${now + 1}年度の個人住宅用の案内はまだありません`);
}

async function main(): Promise<void> {
  const programs = [katsushikaProgram, tokyoSolarProgram, tokyoBatteryProgram];
  for (const p of programs) await checkProgram(p);
  for (const p of [tokyoSolarProgram, tokyoBatteryProgram]) await checkTokyoNextYear(p);
  await checkKatsushikaNextYear();

  const must = findings.filter((f) => f.level === "要確認");
  const lines = [
    `# 補助金の公式ページの見張り（${new Date().toISOString().slice(0, 10)}）`,
    "",
    must.length > 0 ? `**要確認 ${must.length} 件**` : "要確認はありません。",
    "",
    ...findings.map((f) => `- ${f.level}：${f.what}（${f.where}）`),
    ...notes.map((n) => `- 問題なし：${n}`),
  ];
  const summary = lines.join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFileSync } = await import("node:fs");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  }
  if (must.length > 0) process.exit(1);
}

if (!process.argv.includes("--selftest")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  // 取り出しの決まりだけを確かめる（通信しない）
  const assert = (cond: boolean, msg: string) => {
    if (!cond) {
      console.error(`NG: ${msg}`);
      process.exit(1);
    }
  };
  assert(JSON.stringify(amountTokens("3.75kW以下：15万円/kW／3.75kW超：12万円/kW")) === JSON.stringify(["3.75kW", "15万円", "3.75kW", "12万円"]), "東京都の太陽光の表記");
  assert(JSON.stringify(amountTokens("助成対象経費の1/4 上限20万円")) === JSON.stringify(["1/4", "20万円"]), "葛飾区の蓄電池の表記");
  assert(JSON.stringify(amountTokens("10万円/kWh（助成対象経費（税抜）が上限）")) === JSON.stringify(["10万円"]), "kWh は容量の語として取らない");
  assert(normalize("６ 万円／kW") === "6万円/kW", "全角と空白");
  assert(reiwaYear("令和8年度（2026年度）") === 8, "年度の数字");
  console.log("subsidy-watch selftest: OK");
}
