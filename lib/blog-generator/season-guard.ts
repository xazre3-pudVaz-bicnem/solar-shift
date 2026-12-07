// season-guard.ts — 題材の季節を言葉から読み、「記事にする日」「題材を作る日」に合うかを確かめる。
// 依存なし・純粋な関数だけ。日付はどれも日本時間の "YYYY-MM-DD"。
//
// 使い方（各サイト）:
//   - 記事の題材を選ぶとき: inSeason(seasonOf(題名と検索語).months, 記事の日) が false の題材は、その日は選ばない。
//     使わないことにはしない（季節が来たら選ぶ）。
//   - 補充するかの判定: 未使用の題材は「今日選べるもの」だけで数える（季節の外の題材で埋まって補充が止まらないように）。
//   - 題材を作るとき: fitsUseWindow(seasonOf(候補の題名と検索語).months, 今日) が false の候補は落とす。
//     プロンプトには seasonPromptLine(今日) の一文を入れ、全部の季節を並べた例（〈乾燥・冷房・梅雨〉など）は消す。
//
// 季節の言葉が無い題材は months が空で、いつでも選べる。見落とし（拾わない）は害が小さく、
// 拾いすぎ（地名・店名を季節と読む）は投稿が止まりうるので、迷う言葉は入れない。

export type SeasonInfo = { months: number[]; words: string[] };

/** 季節に結びつく言葉と、その題材を記事にしてよい月（1〜12） */
export const SEASON_WORDS: ReadonlyArray<readonly [string, readonly number[]]> = [
  // 冬・年末年始
  ["年末年始", [12, 1]],
  ["クリスマス", [12]],
  ["年末", [12]],
  ["大掃除", [12]],
  ["忘年会", [12]],
  ["年越し", [12]],
  ["お歳暮", [12]],
  ["冬至", [12]],
  ["師走", [12]],
  ["正月", [1]],
  ["年始", [1]],
  ["新年", [1]],
  ["新春", [1]],
  ["初詣", [1]],
  ["成人式", [1]],
  ["節分", [2]],
  ["立春", [2]],
  ["バレンタイン", [2]],
  ["寒波", [12, 1, 2]],
  ["大寒", [1, 2]],
  ["凍結", [12, 1, 2]],
  ["積雪", [12, 1, 2, 3]],
  ["雪かき", [12, 1, 2, 3]],
  ["暖房", [11, 12, 1, 2, 3]],
  ["こたつ", [11, 12, 1, 2, 3]],
  ["肌寒い", [3, 4, 5, 9, 10, 11]],
  ["肌寒さ", [3, 4, 5, 9, 10, 11]],
  ["寒さ", [11, 12, 1, 2, 3]],
  ["寒い", [11, 12, 1, 2, 3]],
  ["冷え込", [11, 12, 1, 2, 3]],
  ["結露", [11, 12, 1, 2, 3]],
  // 春
  ["ゴールデンウィーク", [4, 5]],
  ["GW", [4, 5]],
  ["春先", [2, 3, 4]],
  ["早春", [2, 3]],
  ["花粉", [2, 3, 4]],
  ["黄砂", [3, 4, 5]],
  ["新生活", [3, 4]],
  ["新年度", [3, 4]],
  ["新学期", [4, 9]],
  ["入学", [3, 4]],
  ["入園", [3, 4]],
  ["卒園", [2, 3]],
  // 「卒業」は入れない（「ベルトの卒業まで」「おむつ卒業」など季節でない使い方が多い。清水接骨院で誤判定 2026-12-08）
  ["花見", [3, 4]],
  ["花びら", [3, 4]],
  ["歓送迎会", [3, 4]],
  ["五月病", [5]],
  ["母の日", [5]],
  // 梅雨・夏
  ["梅雨", [6, 7]],
  ["長雨", [6, 7, 9]],
  ["父の日", [6]],
  ["初夏", [5, 6]],
  ["真夏", [7, 8]],
  ["盛夏", [7, 8]],
  ["猛暑", [7, 8]],
  ["酷暑", [7, 8]],
  ["残暑", [8, 9]],
  ["熱帯夜", [7, 8]],
  ["熱中症", [6, 7, 8, 9]],
  ["夏バテ", [7, 8, 9]],
  ["冷房", [6, 7, 8, 9]],
  ["日差し", [5, 6, 7, 8]],
  ["日焼け", [5, 6, 7, 8]],
  ["紫外線", [4, 5, 6, 7, 8]],
  ["暑さ", [6, 7, 8, 9]],
  ["暑い", [6, 7, 8, 9]],
  ["お盆", [8]],
  ["盆休み", [8]],
  ["夏休み", [7, 8]],
  ["花火", [7, 8]],
  ["海水浴", [7, 8]],
  ["土用の丑", [7]],
  ["お中元", [7]],
  ["七夕", [7]],
  // 秋
  ["台風", [8, 9, 10]],
  ["紅葉", [10, 11]],
  ["秋雨", [9, 10]],
  ["月見", [9]],
  ["ハロウィン", [10]],
  ["敬老の日", [9]],
  ["彼岸", [3, 9]],
  ["七五三", [11]],
  ["新米", [9, 10, 11]],
];

/** 季節の字を含むが季節ではない言葉（地名・言い回し）。ここに当たった字は数えない。サイトの地名・店名・品名は extraNeutral で足す */
export const NEUTRAL_WORDS: readonly string[] = [
  "春夏秋冬",
  "四季",
  "常夏",
  "小春日和",
  "秋葉原",
  "秋田",
  "春日部",
  "春日",
  "夏目",
  "桜木町",
  "桜ヶ丘",
  "桜ケ丘",
  "雪ヶ谷",
  "雪が谷",
];

/** 1文字の季節の字。前後が漢字のときは数えない（秋葉原・秋田・春日部・小春日和・常夏・立冬・桜木町・雪国） */
const SINGLE: Readonly<Record<string, readonly number[]>> = {
  春: [3, 4, 5],
  夏: [6, 7, 8],
  秋: [9, 10, 11],
  冬: [12, 1, 2],
  雪: [12, 1, 2, 3],
  桜: [3, 4],
};
/** 1文字の季節の字の前に来てよい漢字（真夏・初夏・晩秋・早春・今冬・厳冬・盛夏） */
const PREFIX_OK = new Set([..."真初晩早今厳盛"]);
/** 1文字の季節の字のあとに続いてよい漢字（冬場・夏季・冬物・夏服・冬休み・春先・冬空・夏祭り・夏向け・夏前・夏頃・冬用） */
const SUFFIX_OK = new Set([..."場季物服休先空祭向前頃用"]);
const isKanji = (c: string | undefined) => c !== undefined && /[㐀-䶿一-鿿々]/.test(c);

/** 長い言葉から先に調べる（「新年度」を「新年」より先に） */
const ORDERED: ReadonlyArray<readonly [string, readonly number[] | null]> = [
  ...SEASON_WORDS.map(([w, m]) => [w, m] as const),
  ...NEUTRAL_WORDS.map((w) => [w, null] as const),
].sort((a, b) => b[0].length - a[0].length);

/**
 * 文（題名＋検索語など。長い説明文は入れない）から季節の月を読む。
 * extra: サイトの季節の言葉（季節の営業・商品。足すと、その月の外では題材を選ばなくなる。投稿が止まらないか確かめてから足す）
 * extraNeutral: サイトの地名・店名・品名で、季節の字を含むもの
 */
export function seasonOf(
  text: string,
  opts: { extra?: ReadonlyArray<readonly [string, readonly number[]]>; extraNeutral?: readonly string[] } = {},
): SeasonInfo {
  const t = text.normalize("NFKC");
  const used = new Array<boolean>(t.length).fill(false);
  const months = new Set<number>();
  const words: string[] = [];
  const table =
    opts.extra || opts.extraNeutral
      ? [
          ...ORDERED,
          ...(opts.extra ?? []).map(([w, m]) => [w, m] as const),
          ...(opts.extraNeutral ?? []).map((w) => [w, null] as const),
        ].sort((a, b) => b[0].length - a[0].length)
      : ORDERED;
  for (const [w, m] of table) {
    let from = 0;
    for (;;) {
      const i = t.indexOf(w, from);
      if (i < 0) break;
      from = i + 1;
      let free = true;
      for (let k = i; k < i + w.length; k++) if (used[k]) free = false;
      if (!free) continue;
      for (let k = i; k < i + w.length; k++) used[k] = true;
      if (m) {
        m.forEach((x) => months.add(x));
        if (!words.includes(w)) words.push(w);
      }
    }
  }
  for (let i = 0; i < t.length; i++) {
    if (used[i]) continue;
    const c = t[i];
    const m = SINGLE[c];
    if (!m) continue;
    const prev = i > 0 ? t[i - 1] : undefined;
    const next = i + 1 < t.length ? t[i + 1] : undefined;
    if (isKanji(prev) && !PREFIX_OK.has(prev as string)) continue;
    if (isKanji(next) && !SUFFIX_OK.has(next as string)) continue;
    m.forEach((x) => months.add(x));
    if (!words.includes(c)) words.push(c);
  }
  return { months: [...months].sort((a, b) => a - b), words };
}

const monthOf = (d: string) => Number(d.slice(5, 7));
function addDays(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

/** その日に記事にしてよいか。季節が始まる leadDays 日前から選べる。months が空ならいつでも */
export function inSeason(months: readonly number[], dateJst: string, leadDays = 14): boolean {
  if (!months.length) return true;
  return months.includes(monthOf(dateJst)) || months.includes(monthOf(addDays(dateJst, leadDays)));
}

/**
 * 今日作る題材が記事になりそうな月。既定は今日から 75 日（約30本の未使用＋補充分を毎日1本使う間）。
 * 未使用の数が分かるなら from＝今日選べる未使用の数×投稿の間隔（日）、to＝from＋45 にすると近くなる
 */
export function useWindowMonths(dateJst: string, win: { from?: number; to?: number } = {}): number[] {
  const from = Math.max(0, win.from ?? 0);
  const to = Math.max(from, win.to ?? Math.max(75, from + 45));
  const out: number[] = [];
  for (let d = from; d <= to; d++) {
    const m = monthOf(addDays(dateJst, d));
    if (!out.includes(m)) out.push(m);
  }
  return out;
}

/** 候補の季節が、記事になりそうな月に合うか（合わなければ候補を落とす）。months が空なら合う */
export function fitsUseWindow(months: readonly number[], dateJst: string, win: { from?: number; to?: number } = {}): boolean {
  if (!months.length) return true;
  const w = useWindowMonths(dateJst, win);
  return months.some((m) => w.includes(m));
}

const SEASON_NAME: Readonly<Record<number, string>> = {
  12: "冬", 1: "冬", 2: "冬", 3: "春", 4: "春", 5: "春", 6: "梅雨", 7: "夏", 8: "夏", 9: "秋", 10: "秋", 11: "秋",
};

/** 題材のプロンプトに入れる一文（日本語） */
export function seasonPromptLine(dateJst: string, win: { from?: number; to?: number } = {}): string {
  const ms = useWindowMonths(dateJst, win);
  const fit = [...new Set(ms.map((m) => SEASON_NAME[m]))];
  const other = ["春", "梅雨", "夏", "秋", "冬"].filter((s) => !fit.includes(s));
  return (
    `題材は ${ms[0]}月〜${ms[ms.length - 1]}月ごろに記事になります。季節に触れる題材は、その時期（${fit.join("・")}）に合うものだけにしてください` +
    (other.length ? `（${other.join("・")}の話題は出さない）` : "") +
    "。季節に触れない、一年中読める題材はいつでも構いません。"
  );
}
