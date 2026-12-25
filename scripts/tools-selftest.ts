/**
 * 画面の道具の計算の自己診断（ネットにつながない）：npm run tools:selftest
 * 申し込みの時期の目安（lib/timing.ts）・シミュレーターからフォームへの受け渡し・見積もりの単価（lib/unit-price.ts）
 */
import { checkTiming, monthsFrom, timingParam } from "../lib/timing";
import { handoffMessage, parseSimulationHandoff, simulationContactHref } from "../lib/simulation-handoff";
import { batteryRange, compare, setRange, solarRange, toKilo, toMan, toNumberText } from "../lib/unit-price";

let failed = 0;
const ok = (cond: boolean, label: string, detail = "") => {
  if (!cond) failed++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${cond || !detail ? "" : ` … ${detail}`}`);
};

const rules = { fiscalYear: "令和8年度", preConsultationWeeks: 4, applyEnd: "2027-03-31", replyWeeks: [3, 4] as [number, number], reportDeadline: "2027-12-28" };
const at = (when: string, now: string) => {
  const r = checkTiming(when, new Date(`${now}T10:00:00`), rules);
  return r ? `${r.kind} ${r.deadline.getFullYear()}-${r.deadline.getMonth() + 1}-${r.deadline.getDate()}` : "null";
};
for (const [when, now, want] of [
  ["2026-12", "2026-12-25", "tooSoon"],
  ["2027-01", "2026-12-25", "hurry"],
  ["2027-02", "2026-12-25", "ok 2027-1-4"],
  ["2027-04", "2026-12-25", "ok 2027-3-4"],
  ["2027-05", "2026-12-25", "applyEnd 2027-3-31"],
  ["2027-05", "2027-03-31", "applyEnd 2027-3-31"],
  ["2027-05", "2027-04-01", "closed"],
  ["2028-01", "2026-12-25", "beyond"],
  ["", "2026-12-25", "null"],
]) {
  const got = at(when, now);
  ok(got.startsWith(want), `時期の目安：${now} に ${when || "未定"}`, got);
}
ok(monthsFrom("2026-12", 3).join() === "2026-12,2027-01,2027-02", "月の選択肢は年をまたぐ");
ok([timingParam("", rules.applyEnd), timingParam("2027-03", rules.applyEnd), timingParam("2027-04", rules.applyEnd)].join() === "undecided,this_fy,next_fy", "GA4 に送るのは3つの値だけ");

const base = { area: "katsushika", housing: "existing", solarKw: 5, batteryKwh: 7, v2h: false, hems: false } as const;
const read = (href: string) => parseSimulationHandoff(href.slice(href.indexOf("?")))!;
ok(handoffMessage(read(simulationContactHref({ ...base, when: "2027-02" }))).includes("・工事を始めたい時期：2027年2月ごろ"), "選んだ時期をフォームに渡す");
ok(!simulationContactHref(base).includes("when") && !handoffMessage(read(simulationContactHref(base))).includes("時期"), "未定なら書かない");
ok(read(simulationContactHref({ ...base, when: "2027-02" }).replace("2027-02", "%3Cb%3E")).when === "", "URL の知らない値は捨てる");

ok(toNumberText("１，５００．５万") === "1500.5", "全角の数字を読む");
ok(toMan("1500000")?.value === 150 && toMan("150")?.value === 150 && toMan("0") === null, "円で入れても万円に直す");
ok(toKilo("4500")?.value === 4.5 && toKilo("4.5")?.value === 4.5, "W で入れても kW に直す");
ok(compare(33.33, solarRange("existing")).side === "above" && compare(33.33, solarRange("existing")).diff === 3.2, "平均との差");
ok(compare(17, batteryRange()).side === "within" && compare(16, batteryRange()).diff === 1, "範囲の内と外");
ok(setRange("new", 5, 7).map(Math.round).join() === "264,299", "一式の額", setRange("new", 5, 7).join());

console.log(failed ? `\n${failed} FAILED` : "\nALL PASSED");
process.exit(failed ? 1 : 0);
