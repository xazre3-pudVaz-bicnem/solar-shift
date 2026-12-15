/**
 * GA4（Google アナリティクス）へイベントを送る（ブラウザ側）。
 *
 * - タグを読み込むかどうかは app/layout.tsx が決める（lib/seo.ts の gaMeasurementId）。
 *   タグが無いとき（プレビュー・手元）は window.gtag が無いので、何もしない。
 * - window.gtag は lib/ga-snippet.ts が最初に用意する。外部の gtag.js がまだ読み込まれていなくても、
 *   ここで送った命令は dataLayer に溜まり、読み込まれたときに送られる。
 * - 送るのは、イベントの名前と、選択肢の値・押された場所・押したページのパス（link_page）だけ。
 * - ページのパスを page_path という名前で送らない。gtag の予約語で、イベントのパラメータではなく dp（ページのパス）に
 *   変わってしまい、GA4 のカスタムディメンションに登録できない（2026-12-14 に送信の中身で確かめた）。
 *   お名前・電話番号・メールアドレス・住所・相談内容など、入力された内容は送らない。
 * - GA4 側のキーイベント（contact_tel・contact_line・generate_lead）は、管理画面で登録済み。
 * - イベントとパラメータの一覧、オーナーが管理画面ですることは docs/analytics.md。
 *
 * このファイルはクライアントの部品からも読むので、ほかのモジュールを import しない（配信する JS を増やさない）。
 */
type Gtag = (...args: unknown[]) => void;

export function track(name: string, params: Record<string, string> = {}): void {
  if (typeof window === "undefined") return;
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  gtag?.("event", name, params);
}

/**
 * ページの種類（GA4 の service パラメータ）。パスだけから決める。
 * 値を変えたら docs/analytics.md の表も直す。
 */
export function serviceOf(path: string): string {
  if (path === "/") return "top";
  if (path === "/solar-battery") return "solar-battery";
  if (path === "/solar") return "solar";
  if (path === "/battery") return "battery";
  if (path === "/v2h") return "v2h";
  if (path === "/hems") return "hems";
  if (path === "/simulation") return "simulation";
  if (path === "/contact") return "contact";
  if (path === "/quote-check") return "quote-check";
  if (path.startsWith("/subsidy")) return "subsidy";
  if (path.startsWith("/area")) return "area";
  if (path.startsWith("/works")) return "works";
  if (path.startsWith("/guide")) return "guide";
  if (path.startsWith("/blog")) return "blog";
  if (path.startsWith("/products")) return "products";
  return "other";
}

const ENTRY_KEY = "ss_contact_entry";
/** 入口を覚えておく時間（これより前に押したリンクは、入口として数えない） */
const ENTRY_TTL_MS = 30 * 60 * 1000;

/**
 * お問い合わせページへのリンクが押されたときに、押したページと場所を覚えておく。
 * sessionStorage（そのタブの中だけ。閉じると消える）に、パスと場所の名前だけを入れる。
 */
export function rememberContactEntry(link_page: string, link_location: string): void {
  try {
    sessionStorage.setItem(ENTRY_KEY, JSON.stringify({ link_page, link_location, at: Date.now() }));
  } catch {
    // 保存できない設定のブラウザでは、入口なし（direct）として数える
  }
}

/**
 * フォームのイベント（form_start・generate_lead）に付ける入口の情報。
 * link_page と service は「お問い合わせページへのリンクを押したページ」、link_location は「そのページのどこで押したか」。
 * 覚えていない（直接来た・30分より前）ときは、フォームのページ（home。既定は /contact）に直接来たものとして扱う。
 * 他社見積もりの無料診断のフォームは home に /quote-check を渡す。
 */
export function contactEntry(home = "/contact"): { link_page: string; link_location: string; service: string } {
  try {
    const raw = sessionStorage.getItem(ENTRY_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { link_page?: unknown; link_location?: unknown; at?: unknown };
      if (typeof v.link_page === "string" && typeof v.link_location === "string" && typeof v.at === "number" && Date.now() - v.at < ENTRY_TTL_MS) {
        return { link_page: v.link_page, link_location: v.link_location, service: serviceOf(v.link_page) };
      }
    }
  } catch {
    // 読めないときは direct
  }
  return { link_page: home, link_location: "direct", service: serviceOf(home) };
}
