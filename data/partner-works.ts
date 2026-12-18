import type { ImageKey } from "@/data/images";

/**
 * 提携の施工店が施工した現場（エコキュートの交換）。
 *
 * 2026-12-14 に運営者から：提携の施工店の写真と施工事例を、SOLAR SHIFT でも使ってよい
 * （SOLAR SHIFT の工事は、提携の施工店に入ってもらっている）。施工店の名前は、SOLAR SHIFT では使わない。
 * 2026-12-18 に運営者から：「同じ写真を複数サイトに使ってよい」「施工写真は共有して」。コロナのエコキュートの交換を足した（並びは新しい順）。
 *
 * - SOLAR SHIFT の施工事例（data/works.ts。太陽光・蓄電池のお客様の事例）とは分けて持つ。
 *   出すのは、施工事例の一覧（/works）の別の区画と、オール電化のガイド（/guide/all-electric）だけ。
 *   TOP・エリア・設備のページには出さない（太陽光・蓄電池の事例ではないため。葛飾区の事例のようにも見せない）。
 * - 「提携施工店の施工」という札は付けない（2026-12-14 に依頼者が削除を指示）。提携の施工店の施工であることは、見出し・説明文・図の説明に書く。
 *   SOLAR SHIFT の施工・自社施工のようには書かない。
 * - 施工店の名前・連絡先は書かない。写真は、施工店のシールが写っていないものだけ（data/images.ts の partner/）。
 * - 書かないこと：施工した地域・金額・電気代・工期・お客様のこと。型番・容量（数値は facts:audit の対象になる）。
 *   型番と工事の前後は、同じ運営会社の給湯器交換サイト（葛飾給湯サービス）の施工事例に詳しく載っている。
 * - 文は、SOLAR SHIFT のために書いたもの（写真で言えることだけ）。お客様の掲載の了承の範囲は、README の「施工事例」に記録。
 */
export type PartnerWork = {
  id: string;
  title: string;
  /** 写真の下に出す説明（写真で言えることだけ） */
  text: string;
  image: ImageKey;
};

export const partnerEcocuteWorks: PartnerWork[] = [
  {
    id: "corona",
    title: "コロナのエコキュートの交換",
    text: "マンションのベランダにあったコロナのエコキュートを、コロナの新しい機器に取り替えました。貯湯ユニットとヒートポンプユニットは、前と同じ並びに置いています。",
    image: "partnerEcocuteCorona",
  },
  {
    id: "two-units",
    title: "並んだエコキュートの同時交換",
    text: "壁ぎわに並んでいたナショナルのエコキュートを、同じ日にどちらもパナソニックの機器へ取り替えました。",
    image: "partnerEcocuteTwoUnits",
  },
  {
    id: "electric-heater",
    title: "電気温水器からエコキュートへ",
    text: "東芝の電気温水器を外し、三菱電機のエコキュートを据えました。ヒートポンプユニットは、外壁ぎわに新しく置いています。",
    image: "partnerEcocuteMitsubishiHeatpump",
  },
  {
    id: "condo-balcony",
    title: "マンションのベランダのエコキュート交換",
    text: "ベランダにあったナショナルのエコキュートを、パナソニックの機器に取り替えました。",
    image: "partnerEcocuteCondoBalcony",
  },
  {
    id: "daikin",
    title: "三菱電機からダイキンへのエコキュート交換",
    text: "三菱電機のエコキュートを、ダイキンの機器に取り替えました。ヒートポンプユニットは外壁ぎわに置いています。",
    image: "partnerEcocuteDaikinHeatpump",
  },
];

/**
 * オール電化のガイドに載せる、電気温水器からエコキュートへの交換の前と後（上の electric-heater と同じ現場）。
 * 写真の下の札は短くする（写真の幅が狭く、メーカー名まで入れると語の途中で折り返す）。メーカーは図の説明（caption）に書く。
 */
export const electricHeaterToEcocute: {
  before: { image: ImageKey; label: string };
  after: { image: ImageKey; label: string };
  caption: string;
} = {
  before: { image: "partnerElectricHeaterBefore", label: "電気温水器" },
  after: { image: "partnerEcocuteAfterSystem", label: "エコキュート" },
  caption: "提携の施工店が、東芝の電気温水器を外し、三菱電機のエコキュート（奥が貯湯ユニット、手前がヒートポンプユニット）に交換した現場です。",
};

/** 同じ現場の工事の前と後・型番を載せている、葛飾給湯サービスの施工事例の一覧 */
export const PARTNER_WORKS_DETAIL_URL = "https://www.katsushika-kyuto.com/works";
