import { katsushikaProgram } from "./katsushika";
import { tokyoSolarProgram, tokyoBatteryProgram } from "./tokyo";
import { nationalPrograms } from "./national";
import type { Subsidy, SubsidyArea, SubsidyProgram, Equipment } from "./types";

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

export const equipmentLabel: Record<Equipment, string> = {
  solar: "太陽光発電",
  battery: "蓄電池",
  v2h: "V2H",
  hems: "HEMS",
  "solar-battery-addon": "太陽光＋蓄電池 併設加算",
  "solar-hems-addon": "太陽光＋HEMS 併設加算",
  other: "その他",
};

export { katsushikaProgram, tokyoSolarProgram, tokyoBatteryProgram, nationalPrograms };
