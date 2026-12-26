import { katsushikaProgram } from "./katsushika";
import { tokyoSolarProgram, tokyoBatteryProgram } from "./tokyo";
import { nationalPrograms, NATIONAL_NEXT_ID, NATIONAL_NEXT_RATE } from "./national";
import type { Subsidy, SubsidyArea, SubsidyProgram, SubsidyStatus, Equipment } from "./types";

export type {
  Subsidy,
  SubsidyArea,
  SubsidyProgram,
  Equipment,
  AmountRule,
  HousingType,
  SubsidyStatus,
} from "./types";

export const subsidyPrograms: SubsidyProgram[] = [
  katsushikaProgram,
  tokyoSolarProgram,
  tokyoBatteryProgram,
  ...nationalPrograms,
];

export const allSubsidies: Subsidy[] = subsidyPrograms.flatMap((p) => p.menus);

export function programsByArea(area: SubsidyArea): SubsidyProgram[] {
  return subsidyPrograms.filter((p) => p.area === area);
}

export function getProgram(id: string): SubsidyProgram | undefined {
  return subsidyPrograms.find((p) => p.id === id);
}

export function subsidiesByArea(area: SubsidyArea): Subsidy[] {
  return allSubsidies.filter((s) => s.area === area);
}

export function subsidiesByEquipment(equipment: Equipment): Subsidy[] {
  return allSubsidies.filter((s) => s.equipment === equipment);
}

export function getSubsidy(id: string): Subsidy | undefined {
  return allSubsidies.find((s) => s.id === id);
}

/**
 * 葛飾区の補助金ページ（/subsidy/katsushika）へのリンクの文言。サイト内（本文・関連ページ・ブログの基本ページ・チャット）でこれにそろえる
 * （2026-12-14 の改善指示書 P0-3）。年度は制度のデータの年度から作るので、年度が変わったら data/subsidies/katsushika.ts を直せばよい。
 * ヘッダー・フッターのメニューは短い「葛飾区の補助金」のまま（lib/nav.ts）。
 */
export const KATSUSHIKA_SUBSIDY_LINK_LABEL = `葛飾区の太陽光・蓄電池補助金（${katsushikaProgram.fiscalYear.match(/(\d{4})年度/)?.[1] ?? ""}年度）`;

/**
 * メニュー（または制度）の出典を、画面に出す形（名前・URL・確認日）にする。同じ URL はまとめる。
 * 金額のすぐ近くに出典を置くときに使う（components/ui/SourceNote.tsx）。
 */
export function subsidySources(items: Pick<Subsidy, "sourceName" | "sourceUrl" | "lastVerified">[]): { name: string; url: string; verifiedAt: string }[] {
  const seen = new Set<string>();
  return items
    .filter((s) => (seen.has(s.sourceUrl) ? false : (seen.add(s.sourceUrl), true)))
    .map((s) => ({ name: s.sourceName, url: s.sourceUrl, verifiedAt: s.lastVerified }));
}

/** 全制度のうち最も古い確認日（「情報確認日」の表示に使う） */
export function oldestVerifiedDate(subsidies: Subsidy[] = allSubsidies): string {
  return subsidies.map((s) => s.lastVerified).sort()[0] ?? "";
}

/**
 * サイト共通の「補助金情報の確認日」（○月○日時点）。TOP のヒーロー・ページ下の帯・シミュレーター・よくある質問・用語集・llms.txt はこれを使う。
 * 金額を出している葛飾区と東京都の制度のうち、最も古い確認日（lastVerified）。制度のデータの確認日を直せば、表示もそろって変わる。
 * （2026-12-15 まで lib/site.ts の subsidyInfoDate を手で合わせていて、12-14 の再確認のあとも「11月4日時点」が残り、
 *   補助金のページの「12月14日」と食い違っていた。手で合わせる値は置かない）
 */
export const SUBSIDY_INFO_DATE = oldestVerifiedDate([...katsushikaProgram.menus, ...tokyoSolarProgram.menus, ...tokyoBatteryProgram.menus]);

export const areaLabel: Record<SubsidyArea, string> = {
  katsushika: "葛飾区",
  tokyo: "東京都",
  national: "国",
};

export const statusLabel: Record<Subsidy["status"], string> = {
  open: "受付中",
  closed: "受付終了",
  upcoming: "公募前",
  unknown: "要確認",
};

/** 日本時間の今日（YYYY-MM-DD） */
export function todayJst(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * その日に、画面に出す受付状況。国の制度は、申込の最終の期限（applicationEnd）の翌日から「受付終了」にする
 * （年度末・年末で終わる制度が、データを直すまで「受付中」のまま残らないように。2026-12-26）。
 * 葛飾区・東京都の制度は、期限のあとも次の年度の案内と一緒に確かめて直すので、データの status のまま出す（lib/freshness.ts が合図を出す）。
 */
export function statusOn(s: Pick<Subsidy, "area" | "status" | "applicationEnd">, today = todayJst()): SubsidyStatus {
  if (s.area === "national" && s.status === "open" && s.applicationEnd !== null && today > s.applicationEnd) return "closed";
  return s.status;
}

/** 国の次の年度の制度（予算案の段階。公募前） */
export const nationalNextProgram: SubsidyProgram = nationalPrograms.find((p) => p.id === NATIONAL_NEXT_ID)!;
/** 国の、いまの年度の制度（2026年度） */
export const nationalCurrentPrograms: SubsidyProgram[] = nationalPrograms.filter((p) => p.id !== NATIONAL_NEXT_ID);

export const equipmentLabel: Record<Equipment, string> = {
  solar: "太陽光発電",
  battery: "蓄電池",
  v2h: "V2H",
  hems: "HEMS",
  "solar-battery-addon": "太陽光＋蓄電池 併設加算",
  "solar-hems-addon": "太陽光＋HEMS 併設加算",
  other: "その他",
};

export { katsushikaProgram, tokyoSolarProgram, tokyoBatteryProgram, nationalPrograms, NATIONAL_NEXT_RATE };
