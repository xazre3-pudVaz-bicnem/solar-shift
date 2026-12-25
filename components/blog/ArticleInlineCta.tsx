import { LinkButton, ArrowIcon } from "@/components/ui/Button";
import { Phrase } from "@/components/ui/Phrase";

/**
 * ブログ記事の途中（3つ目の大見出しの前）に1か所だけ出す、相談と試算の入口。差し込むのは components/blog/ArticleBody.tsx。
 *
 * - 記事の末尾の CtaSection まで読まずに離れる人にも、途中で入口を見せる。ポップアップにはしない。
 * - 文言は記事のカテゴリで変える。書くのは、サイトのほかの場所で確かめて書いていることだけ
 *   （現地調査・お見積もりは無料／葛飾区と東京都の想定額を別々に試算できる／「対象か知りたい」だけの相談も受ける／
 *   ヒアリングで電気の使い方を伺い、現地調査で設置場所を確かめ、内訳を分けた見積もりを出す）。
 *   最安値・No.1・施工件数・口コミの評価・営業のしかたの約束は書かない。
 * - 見出し（h2・h3）にはしない（記事の目次と見出しの階層を変えない）。
 * - GA4 の link_location は article（docs/analytics.md）。
 * - 本文（.prose-ss）の中に入る。.prose-ss a の下線は no-underline で消す（色は utilities の層が勝つ）。
 * - 見積もり・契約・訪問販売などの記事（isQuoteTopic）では、カテゴリに関係なく、他社見積もりの無料診断（/quote-check）を先に出す
 *   （2026-12-15 の指示書 §3「訪問販売関連記事から導線を設置」）。
 */
type Variant = { title: string; body: string; simulationFirst: boolean };

/** 見積もり・契約・勧誘を扱う記事か。タイトルと狙う検索意図（intent）で決める（自動投稿の記事にも、同じ決まりが当たる） */
export function isQuoteTopic(post: { title: string; intent?: string }): boolean {
  // 「契約」だけでは広すぎる（電力の契約プラン・卒FIT の買取契約の記事にも当たる）ので、業者との契約の前後を指す言い方だけにする
  return /見積|訪問販売|電話勧誘|勧誘|クーリング|契約前|契約の前|契約する前|契約書|点検商法/.test(`${post.title} ${post.intent ?? ""}`);
}

const QUOTE: Variant = {
  title: "その見積もり、契約の前に確かめませんか",
  body: "見積書の写真か PDF を送ると、価格の内訳・容量・型番・保証・補助金の条件を、無料で確認します。",
  simulationFirst: false,
};

const SUBSIDY: Variant = {
  title: "わが家だと、補助金はいくらになる？",
  body: "容量を選ぶと、葛飾区と東京都の想定額を別々に試算できます。「対象になるか知りたい」だけのご相談も無料です。",
  simulationFirst: true,
};

const VARIANTS: Record<string, Variant> = {
  "katsushika-subsidy": SUBSIDY,
  "tokyo-subsidy": SUBSIDY,
  solar: {
    title: "わが家の屋根だと、どうなる？",
    body: "屋根の状態や周りの影は、現地で確かめてはじめて分かります。現地調査・お見積もりは無料です。",
    simulationFirst: false,
  },
  battery: {
    title: "わが家に合う蓄電池の容量は？",
    body: "電気の使い方を伺い、設置場所を確かめてから、内訳を分けたお見積もりをお出しします。現地調査・お見積もりは無料です。",
    simulationFirst: false,
  },
};

const DEFAULT_VARIANT: Variant = {
  title: "この記事の内容、わが家の場合は？",
  body: "ご自宅の条件で、使える補助金と機器の組み合わせを整理してお伝えします。現地調査・お見積もりは無料です。",
  simulationFirst: false,
};

export function ArticleInlineCta({ category, quoteTopic = false }: { category: string; quoteTopic?: boolean }) {
  const v = quoteTopic ? QUOTE : (VARIANTS[category] ?? DEFAULT_VARIANT);
  const contact = (
    <LinkButton href="/contact" variant="accent" size="md" className="no-underline">
      無料で相談・見積もり
      <ArrowIcon />
    </LinkButton>
  );
  const simulation = (
    <LinkButton href="/simulation" variant="green" size="md" className="no-underline">
      補助金を試算する
      <ArrowIcon />
    </LinkButton>
  );
  if (quoteTopic) {
    return (
      <aside data-ga-location="article" aria-label="他社見積もりの無料診断の案内" className="mt-10 rounded-3xl border-2 border-orange-200 bg-cream p-5 sm:p-6">
        <p className="phrase mt-0 font-heading text-[19px] leading-[1.5] font-black text-navy-900"><Phrase>{v.title}</Phrase></p>
        <p className="phrase mt-2 text-base leading-[1.85] text-ink-2">{v.body}</p>
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
          <LinkButton href="/quote-check" variant="accent" size="md" className="no-underline">
            見積書を送って無料診断
            <ArrowIcon />
          </LinkButton>
          <LinkButton href="/contact" variant="green" size="md" className="no-underline">
            無料で相談・見積もり
            <ArrowIcon />
          </LinkButton>
        </div>
      </aside>
    );
  }
  return (
    <aside data-ga-location="article" aria-label="ご相談と補助金の試算の案内" className="mt-10 rounded-3xl border-2 border-orange-200 bg-cream p-5 sm:p-6">
      <p className="phrase mt-0 font-heading text-[19px] leading-[1.5] font-black text-navy-900"><Phrase>{v.title}</Phrase></p>
      <p className="phrase mt-2 text-base leading-[1.85] text-ink-2">{v.body}</p>
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        {v.simulationFirst ? (
          <>
            {simulation}
            {contact}
          </>
        ) : (
          <>
            {contact}
            {simulation}
          </>
        )}
      </div>
    </aside>
  );
}
