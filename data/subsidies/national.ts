import { sources } from "../sources";
import type { SubsidyProgram } from "./types";

const LAST_VERIFIED = "2026-12-26";

/**
 * 国の2027年度（令和9年度）の家庭用蓄電池の補助。2026-12-25 に閣議決定された予算案の段階なので、status は "upcoming"（公募前）。
 *
 * - 書けるのは、国の資料（別添4）にあることだけ：仮の名前・補助率・別の申請・交付決定の前に契約や支払いができないこと。
 *   上限額・対象の機器の一覧・受付の開始日は、資料に無いので「発表されていない」と書く。
 * - 予算が成立したとき・公募の案内が出たときは、名前・金額・期間・status を直し、docs/VERIFIED_FACTS.md と changelog.ts も同じ内容にする。
 * - /subsidy/national は、この制度だけ別の区画（2027年度）で見せる。/subsidy の「2026年度の制度の一覧表」には入れない（NATIONAL_NEXT_ID で分ける）。
 */
export const NATIONAL_NEXT_ID = "national-dr-resource-2027";
/** 2027年度の補助率（予算案）。文の中で書くときも、これを使う */
export const NATIONAL_NEXT_RATE = "1/4";

/**
 * 国の制度は年度途中で公募終了・再開・次回公募が変わりやすい。
 * status を正確に保ち、シミュレーターでは自動合算しない（参考表示のみ）。
 * status が "open" でも、applicationEnd を過ぎた日からは、画面に「受付終了」と出る（index.ts の statusOn）。
 */
export const nationalPrograms: SubsidyProgram[] = [
  {
    id: "national-dr-battery-r7h",
    area: "national",
    programName: "DR家庭用蓄電池事業（令和7年度補正）",
    issuer: "経済産業省（執行：一般社団法人 環境共創イニシアチブ（SII））",
    fiscalYear: "令和7年度補正（2026年度実施）",
    summary:
      "DR（デマンドレスポンス）に活用できる家庭用蓄電システムを新規導入する個人・法人向けの国の補助金。2026年5月29日に申請額が予算に達し、公募は終了しています。",
    sourceName: "SII「令和7年度補正 DR家庭用蓄電池事業」公式サイト",
    sourceUrl: "https://dr-battery.sii.or.jp/r7h/about/",
    lastVerified: LAST_VERIFIED,
    notes: [
      "2026年5月29日に交付申請額の合計が予算に達したため公募終了（当初予定は2026年12月10日まで）。",
      "この事業の次の公募の案内は、出ていません（2026年12月26日の時点）。2027年度は、別の事業（仮称）が国の予算案に入っています。",
    ],
    menus: [
      {
        id: "national-dr-battery",
        programName: "DR家庭用蓄電池事業",
        name: "家庭用蓄電システム導入支援",
        area: "national",
        areaLabel: "国",
        issuer: "SII",
        fiscalYear: "令和7年度補正",
        equipment: "battery",
        target: "DRに活用可能なリソースとして家庭用蓄電システムを新規導入する個人・法人・個人事業主",
        amount: "設備費＋工事費の3/10以内",
        maxAmount: "上限60万円/申請",
        applicationPeriod: "2026年3月24日〜（2026年5月29日に予算到達のため終了）",
        deadline: "受付終了",
        preApplicationRequired: true,
        preApplicationNote: "SII登録の販売事業者・アグリゲーターを通じた申請が必要。",
        status: "closed",
        applicationStart: "2026-03-24",
        applicationEnd: "2026-05-29",
        preApplicationDays: null,
        officialPdfUrl: null,
        validUntil: "2027-03-31",
        conditions: [
          "SIIに登録された機器であること",
          "蓄電池の販売目標価格（1kWhあたり12.5万円以下）の要件を満たすこと",
          "DR（デマンドレスポンス）への協力に同意すること",
        ],
        notes: ["公募終了のため、現在は申請できません。2027年度は、別の事業（仮称）が国の予算案に入っています。"],
        sourceName: "SII「令和7年度補正 DR家庭用蓄電池事業」",
        sourceUrl: "https://dr-battery.sii.or.jp/r7h/about/",
        lastVerified: LAST_VERIFIED,
      },
    ],
  },
  {
    id: "national-cev-v2h-r8",
    area: "national",
    programName: "CEV補助金（V2H充放電設備）",
    issuer: "経済産業省（執行：一般社団法人 次世代自動車振興センター（NeV））",
    fiscalYear: "令和8年度（2026年度）",
    summary:
      "電気自動車の電力を家庭で使うV2H充放電設備の導入を支援する国の補助金。2026年度分のV2H充放電設備・外部給電器の交付申請受付は2026年8月27日に終了しています。",
    sourceName: "一般社団法人 次世代自動車振興センター（NeV）",
    sourceUrl: "https://www.cev-pc.or.jp/",
    lastVerified: LAST_VERIFIED,
    notes: [
      "2026年度の交付申請受付期間は2026年7月17日〜9月30日の予定でしたが、2026年8月27日に受付終了しました。",
      "補助上限・要件は年度ごとに変わります。次回公募の情報はNeV公式サイトをご確認ください。",
    ],
    menus: [
      {
        id: "national-cev-v2h",
        programName: "CEV補助金",
        name: "V2H充放電設備（個人）",
        area: "national",
        areaLabel: "国",
        issuer: "NeV",
        fiscalYear: "令和8年度",
        equipment: "v2h",
        target: "V2H充放電設備を導入する個人・法人等",
        amount: "機器費・工事費の一部（詳細は公募要領で要確認）",
        maxAmount: "公募要領で要確認",
        applicationPeriod: "2026年7月17日〜（2026年8月27日に受付終了）",
        deadline: "受付終了",
        preApplicationRequired: true,
        status: "closed",
        applicationStart: "2026-07-17",
        applicationEnd: "2026-08-27",
        preApplicationDays: null,
        officialPdfUrl: null,
        validUntil: "2027-03-31",
        conditions: ["補助対象として登録された機器であること", "公募要領の要件を満たすこと"],
        notes: ["受付終了のため、現在は申請できません。"],
        sourceName: "一般社団法人 次世代自動車振興センター（NeV）",
        sourceUrl: "https://www.cev-pc.or.jp/",
        lastVerified: LAST_VERIFIED,
      },
    ],
  },
  {
    id: "national-mirai-eco-2026",
    area: "national",
    programName: "みらいエコ住宅2026事業（住宅省エネ2026キャンペーン）",
    issuer: "国土交通省・環境省・経済産業省",
    fiscalYear: "2026年度",
    summary:
      "住宅の省エネリフォーム等を支援する国の事業。リフォームでは蓄電池の設置が補助対象メニューに含まれる一方、太陽光発電設備の設置は補助対象外。",
    sourceName: "みらいエコ住宅2026事業【公式】",
    sourceUrl: "https://mirai-eco2026.mlit.go.jp/",
    lastVerified: LAST_VERIFIED,
    notes: [
      "太陽光発電設備の設置工事は補助対象外です。",
      "リフォームの対象は、2016年12月31日以前に新築された既存住宅など、条件があります。",
      "登録事業者（工事施工者）を通じた申請が必要です。予算上限に達した時点で受付終了となります。",
      "リフォームの交付申請の予約は、2026年11月16日で期限が過ぎています。交付申請は、工事の完了後に、遅くとも2026年12月31日までに出します。",
    ],
    menus: [
      {
        id: "national-mirai-eco-battery",
        programName: "みらいエコ住宅2026事業",
        name: "リフォーム：蓄電池の設置",
        area: "national",
        areaLabel: "国",
        issuer: "国土交通省ほか",
        fiscalYear: "2026年度",
        equipment: "battery",
        target: "対象となる既存住宅に省エネリフォームを行う所有者等（必須工事との組み合わせ条件あり）",
        amount: "96,000円/戸",
        maxAmount: "96,000円/戸",
        applicationPeriod: "交付申請は遅くとも2026年12月31日まで（工事の完了後に提出。予算の上限に達した場合は、その時点で終了）。交付申請の予約は、2026年11月16日で期限が過ぎました",
        deadline: "交付申請は遅くとも2026年12月31日（予約は2026年11月16日で期限切れ）",
        preApplicationRequired: true,
        preApplicationNote: "登録事業者による申請。必須工事（断熱改修やエコ住宅設備など）との組み合わせ条件がある。",
        status: "open",
        applicationStart: null,
        applicationEnd: "2026-12-31",
        preApplicationDays: null,
        officialPdfUrl: null,
        validUntil: "2026-12-31",
        conditions: [
          "必須工事（開口部の断熱改修など）と同時に行うこと等の条件を満たすこと",
          "登録事業者が工事・申請を行うこと",
        ],
        notes: ["受付状況は変わりやすいため、申請前に公式サイトで必ず確認してください。"],
        sourceName: "みらいエコ住宅2026事業【公式】対象要件の詳細【リフォーム】",
        sourceUrl: "https://mirai-eco2026.mlit.go.jp/reform/",
        lastVerified: LAST_VERIFIED,
      },
    ],
  },
  {
    id: NATIONAL_NEXT_ID,
    area: "national",
    programName: "DRに対応したリソース導入拡大支援事業（仮）",
    issuer: "国（国土交通省・経済産業省・環境省の連携の資料に掲載）",
    fiscalYear: "2027年度（令和9年度）予算案",
    summary:
      "DR（デマンドレスポンス）に活用できる家庭用蓄電システムの導入を支援する、国の2027年度の補助金。2026年12月25日に閣議決定された予算案の段階で、国会で予算が成立することが前提です。",
    sourceName: sources.mlitReformSupport2027.name,
    sourceUrl: sources.mlitReformSupport2027.url,
    lastVerified: LAST_VERIFIED,
    notes: [
      "予算案の段階です。国会での審議などで、名前・補助率・条件が変わることがあります。",
      "蓄電池の契約・発注・支払いは、交付決定の前にはできません。",
      "上限額・対象の機器・受付の開始日は、発表されていません（2026年12月26日の時点）。",
    ],
    menus: [
      {
        id: "national-dr-resource-battery-2027",
        programName: "DRに対応したリソース導入拡大支援事業（仮）",
        name: "家庭用蓄電システム（2027年度・予算案）",
        area: "national",
        areaLabel: "国",
        issuer: "国土交通省・経済産業省・環境省の連携の資料に掲載",
        fiscalYear: "2027年度（令和9年度）予算案",
        equipment: "battery",
        target: "DRに活用できる家庭用蓄電システムの導入",
        amount: `補助率 ${NATIONAL_NEXT_RATE}（予定）`,
        maxAmount: "上限額は未発表",
        applicationPeriod: "未発表（国会で2027年度の予算が成立することが前提）",
        deadline: "未発表",
        preApplicationRequired: true,
        preApplicationNote: "契約・発注・支払いは、交付決定の後に行う。窓や給湯器などの住宅の省エネ化の補助とは、別の申請が必要。",
        status: "upcoming",
        applicationStart: null,
        applicationEnd: null,
        preApplicationDays: null,
        officialPdfUrl: sources.mlitReformSupport2027.url,
        validUntil: "2027-03-31",
        conditions: ["DRに活用できる家庭用蓄電システムであること", "契約・発注・支払いが、交付決定の後であること"],
        notes: ["予算案の段階の内容です。変わることがあります。受付の開始日・上限額・対象の機器は、発表されていません（2026年12月26日の時点）。"],
        sourceName: sources.mlitReformSupport2027.name,
        sourceUrl: sources.mlitReformSupport2027.url,
        lastVerified: LAST_VERIFIED,
      },
    ],
  },
];
