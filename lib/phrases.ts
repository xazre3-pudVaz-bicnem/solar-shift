/**
 * 日本語の短い文字（見出し・ボタン・札など）を、折り返してよい単位（文節に近いまとまり）に分ける。
 *
 * iPhone の Safari には、文節で折り返す CSS（word-break: auto-phrase）が無い。何もしないと「補助金の整／理から」のように
 * 語の途中で折れるので、サーバー側で区切りの位置を決めて <wbr> を入れる（components/ui/Phrase.tsx）。
 *
 * - 区切りは、Node に標準で入っている単語の辞書（Intl.Segmenter）と、下の規則で決める（パッケージは足さない。lib/og.tsx と同じ考え方）。
 * - ブラウザの辞書はブラウザごとに違い、サーバーの HTML と食い違うので、"use client" のファイルからは使わない。
 * - 語の途中で折れている所を見つけたら、KEEP（途中で区切らない語）か STARTS（ひらがなで始まる、新しい文節にしてよい語）に足し、
 *   `npm run phrases:selftest` を通す。
 */
const dictionary = new Intl.Segmenter("ja", { granularity: "word" });

const HIRA = /[ぁ-ゖゝゞ]/;
const KATA = /[ァ-ヺーヽヾ]/;
const KANJI = /[一-鿿々〆]/;
const LATIN = /[0-9A-Za-z０-９Ａ-Ｚａ-ｚ.,]/;

/** 行の頭に置かない文字 */
const NO_START = /^[、。，．,.・：；:;）)」』】〕〉》？！?!ー〜～…％%／/｜|＋＝→×ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]/;
/** 行の終わりに置かない文字 */
const NO_END = /[（(「『【〔〈《]$/;

/** これより長い文節は、幅 320px（iPhone の「拡大表示」）の大きな見出しで1行に入らないので、もう一段細かく区切る */
export const MAX = 10;

/** ひらがなどうしの境目でも、ここから新しい文節にしてよい語 */
const STARTS = [
  "まず", "よくある", "いくら", "いつ", "どう", "どの", "どれ", "どこ", "どちら", "どんな", "なぜ", "まとめて", "すぐ", "すべて", "それぞれ", "ほかの", "ほかに",
  "そのまま", "そのほか", "その他", "ためて", "ためる", "つくって", "つくる", "つかう", "くらべて", "くらべる", "くらし", "わかる", "わかりやすく", "しくみ",
  "かつしか", "あわせて", "おすすめ", "くわしく", "いちばん", "もう", "もっと", "いま", "だれ", "おおよそ", "あなた", "あとから", "ほんとう", "かんたん", "ゆっくり", "はじめて",
];

/** 文節が長すぎるときだけ、この語の前で区切る */
const SOFT_STARTS = [
  "について", "における", "という", "として", "による", "によって", "にする", "ください", "できる", "できます", "できない", "できません", "もらえ", "もらう", "ことが", "ことは", "こと",
  "ときの", "ときは", "とき", "ための", "ために", "ほうが", "あります", "ありません", "なければ", "いただ", "いる", "います", "いない", "いります", "かかり", "かかる", "かかった",
  "しない", "する", "します", "なる", "なります", "ある", "よい", "いい", "いけません",
];

/** 長い文節を区切るとき、助詞のすぐ後ろの、この語の前でも区切ってよい（辞書は「行かない｜とい｜けません」「蓄電池｜はい｜らない」と読み違える） */
const AFTER_PARTICLE = /(?<=[はがをにとでも])(?=いらない|いりません|いけない|いけません)/g;

/** 途中で区切らない語（辞書だけでは見分けられないもの） */
const KEEP = [
  "お問い合わせ", "問い合わせ", "お見積もり", "見積もり", "見積書", "後付け", "取り付け", "取り外し", "取り替え", "切り替え", "買い替え", "組み合わせ", "申し込み", "引き渡し", "引渡し",
  "立ち会い", "立会い", "見える化", "その他", "よくある", "わが家", "お客様", "ご相談", "3か月", "か所", "か月", "向き不向き", "間に合", "役に立", "元が取れ", "再エネ", "省エネ",
  "かつしかエコ助成金", "クール・ネット東京", "太陽光発電", "蓄電池", "SOLAR SHIFT", "Googleマップ",
];

export function phrases(text: string): string[] {
  // 読みがなだけの文字（用語集の「ぶいつーえいち」など）は区切らない
  if (!/[^ぁ-ゖー・\s]/.test(text)) return [text];
  const keep: [number, number][] = [];
  for (const w of KEEP) for (let at = text.indexOf(w); at !== -1; at = text.indexOf(w, at + 1)) keep.push([at, at + w.length]);
  const segs = [...dictionary.segment(text)];
  const inKeep = (at: number) => keep.some(([from, to]) => from < at && at < to);

  // 1段目：文節の切れ目
  const cuts: number[] = [];
  segs.forEach((s, i) => {
    if (i > 0 && !inKeep(s.index) && isBoundary(text.slice(cuts[cuts.length - 1] ?? 0, s.index), text.slice(s.index))) cuts.push(s.index);
  });

  // 2段目：長すぎる文節を、もう一段だけ細かくする（「シミュレーターについて」→「シミュレーター」「について」）
  const extra: number[] = [];
  const afterParticle = [...text.matchAll(AFTER_PARTICLE)].map((m) => m.index).filter((at) => !inKeep(at));
  const splitLong = (from: number, to: number) => {
    if (width(text.slice(from, to)) <= MAX) return;
    let best: { at: number; score: number } | null = null;
    for (const at of afterParticle) {
      const score = Math.abs(at - (from + to) / 2);
      if (at > from + 1 && at < to - 1 && (!best || score < best.score)) best = { at, score };
    }
    for (let i = 1; i < segs.length; i++) {
      const at = segs[i].index;
      if (at <= from + 1 || at >= to - 1 || inKeep(at)) continue;
      const rest = text.slice(at, to);
      if (NO_START.test(rest) || NO_END.test(text.slice(from, at))) continue;
      const p = text[at - 1];
      const n = text[at];
      const soft = SOFT_STARTS.some((w) => rest.startsWith(w)) && (HIRA.test(p) || /^(?:につ|にお|によ|とい|とし)/.test(rest));
      if (!soft && !isCompoundBoundary(segs[i - 1].segment, segs[i].segment, p, n, text.slice(from, at))) continue;
      const score = Math.abs(at - (from + to) / 2) + (soft ? 0 : 2);
      if (!best || score < best.score) best = { at, score };
    }
    if (!best) return;
    extra.push(best.at);
    splitLong(from, best.at);
    splitLong(best.at, to);
  };
  // 漢字の語に長いカタカナ語が続くもの（「補助金｜シミュレーター」）は、10文字以内でも区切る（フッターの2列の幅に入らず「シミュレータ／ー」と折れていた）
  for (const m of text.matchAll(/(?<=[一-鿿]{3})(?=[ァ-ヺー]{6})/g)) if (!inKeep(m.index)) extra.push(m.index);

  const first = [0, ...cuts, text.length];
  for (let i = 0; i + 1 < first.length; i++) splitLong(first[i], first[i + 1]);

  const points = [...new Set([...first, ...extra])].sort((a, b) => a - b);
  const out = points
    .slice(0, -1)
    .map((p, i) => text.slice(p, points[i + 1]))
    .filter((c) => c !== "");

  // 短いかっこ書き（「（リース・PPA）」）は、途中で区切らない
  for (let i = 0; i + 1 < out.length; i++) {
    while (/^[（(「『【]/.test(out[i]) && !/[）)」』】]/.test(out[i]) && out[i + 1] !== undefined && width(out[i] + out[i + 1]) <= MAX) {
      out[i] += out.splice(i + 1, 1)[0];
    }
  }

  // 最後の文節が2文字以下（「点」「こと」など）なら、前の文節とつなげる（行に1〜2文字だけ残さない）
  if (out.length >= 2) {
    const last = out[out.length - 1].replace(/[、。？！）」]/g, "");
    if (last.length <= 2 && width(out[out.length - 2] + out[out.length - 1]) <= MAX) {
      const tail = out.pop()!;
      out[out.length - 1] += tail;
    }
  }
  return out;
}

const isHard = (c: string) => KANJI.test(c) || KATA.test(c) || LATIN.test(c);

/** 全角を 1、半角の英数字を 0.6 として数えた幅 */
export const width = (s: string) => [...s].reduce((w, c) => w + (/[ -~]/.test(c) ? 0.6 : 1), 0);

/** 長い複合語の中の、単語の境目か（「太陽光発電｜導入促進事業」「工事完了後｜3か月以内」。年月日の途中は除く） */
function isCompoundBoundary(prevSeg: string, seg: string, p: string, n: string, prev: string): boolean {
  if (!isHard(p) || !isHard(n)) return false;
  if (KANJI.test(p) && /[0-9]/.test(n)) return !/(?:令和|平成|昭和|[年月第約])$/.test(prev);
  if (LATIN.test(p) || LATIN.test(n)) return false;
  if (KATA.test(p) && KATA.test(n) && seg.length < 3) return false;
  return seg.length >= 2 && prevSeg.length >= 2;
}

/** 文節の切れ目か（prev＝今の文節のここまで、rest＝残り） */
function isBoundary(prev: string, rest: string): boolean {
  if (NO_START.test(rest) || NO_END.test(prev)) return false;
  const p = prev[prev.length - 1];
  const n = rest[0];
  if (/\s/.test(p)) return true;
  if (/\s/.test(n)) return false;
  const startsNew = STARTS.some((w) => rest.startsWith(w));
  if (/[、。・｜|：？！；]/.test(p)) return true;
  if (/[〜～/／＋×＝→]/.test(p)) return !LATIN.test(n);
  if (/[）」』】〕》)]/.test(p)) return !HIRA.test(n) || startsNew;
  if (/[（「『【〔《(]/.test(n)) return true;
  if (!isHard(p) && !HIRA.test(p)) return false;
  if (HIRA.test(n)) {
    // 「補助金の｜お見積もり」「無料の｜ご相談」
    if (/^[おご][一-鿿]/.test(rest)) return true;
    return HIRA.test(p) && startsNew;
  }
  if (!HIRA.test(p)) return false;
  // 「お｜客様」「ご｜家庭」の途中
  if (/(?:^|[^ぁ-ゖ]|[はがをにでとのもへや])[おご]$/.test(prev)) return false;
  // 「3か｜月」「1つ｜目」
  if (/[0-9０-９一二三四五六七八九十数][かつ]$/.test(prev)) return false;
  // 「比べ｜方」「受け｜取った」「申し｜込む」：動詞が2つつながった語（助詞の「に・へ・で・て」のうしろは区切ってよい）
  if (KANJI.test(n) && /(?:[一-鿿][ぁ-ん]?[きぎしじちぢびみりえけげせぜねべめれ]|[使洗思吸買払扱追]い)$/.test(prev) && !/(?:だけ|のみ|ため|しか)$/.test(prev)) return false;
  return true;
}
