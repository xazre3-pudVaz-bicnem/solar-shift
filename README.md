# SOLAR SHIFT 公式サイト

東京都葛飾区の太陽光発電・蓄電池サービス「SOLAR SHIFT」（運営：株式会社サイプレス）の公式サイト。
Next.js 16（App Router）+ TypeScript + Tailwind CSS v4。本番ドメインは `https://www.solarshift.jp`。

🚨 **公開の仕組み**：本番 URL は `lib/site.ts` の `siteConfig.productionUrl` の1か所で管理している。Vercel の本番デプロイ（`VERCEL_ENV=production`）のときだけ、この URL で canonical / OG / sitemap / robots / RSS / JSON-LD を出し、検索結果に載せる。プレビューとローカルのビルドは全ページ `noindex` になり、canonical も sitemap も出さない（プレビューの誤インデックス防止）。デプロイ後は `/robots.txt` が `Allow: /` になっているか、`npm run seo:check` が通るかを確認する。

## コマンド

```bash
npm run dev            # 開発サーバー
npm run build          # 本番ビルド（型チェック込み）
npm run typecheck      # tsc --noEmit
npm run lint           # ESLint
npm run links:check    # 内部リンクの存在チェック
npm run links:external # 外部リンク（出典の公式ページ）が開けるかを確かめる。毎週月曜に GitHub Actions でも動く
npm run seo:check      # ビルド結果の title / H1 / canonical / robots / sitemap を SEO マップと照合（-- --table で一覧）
npm run seo:audit      # seo:check ＋ 全 URL の監査（description の重複・孤立ページ・主要ページへのリンク数・sitemap・見出しの順番・alt・構造化データ）
npm run facts:audit    # 固定ページの数値が、事実シートの「出典つきの節」にあるかを点検
npm run chat:selftest  # チャット（自動応答）の自己診断。API は呼ばない
npm run contact:selftest  # お問い合わせフォームの送信の自己診断。メールは送らない
npm run tools:selftest    # 申し込みの時期の目安・見積もりの単価の計算の自己診断
npm run phrases:selftest  # 見出し・短い文字の折り返しの区切りの自己診断
npm run blog:generate  # 記事の生成を1回試す。品質チェックに通ったときだけ content/blog に保存（毎日の投稿は Vercel Cron。下の「ブログ自動投稿」）
npm run blog:dry-run   # 保存せず内容だけ確認
npm run blog:audit     # 公開済みの全記事を、生成時と同じ品質ゲートで点検（API は呼ばない）
npm run blog:selftest  # 品質ゲートそのものの自己診断（通すべき記事・落とすべき記事の見本で確認）
npm run blog:blob-selftest  # Vercel Blob の自動投稿（二重投稿の防止・鍵・記事の合わせ方）の自己診断。API も Blob も呼ばない
npm run blog:topics-selftest  # 題材を自動で足す仕組み（候補の検査・保存・鍵・選ぶ順番）の自己診断。API も Blob も呼ばない
npm run blog:model-selftest  # 記事を書く・読み直すモデル（役割ごとのモデル・要求の形・安全網・利用上限での停止・費用）の自己診断。API も Blob も呼ばない
npm run blog:facts-selftest  # 題材ごとに渡す事実シートの部分集合の自己診断（公開済みの記事での回帰・指示と検査と回数とモデルが変わっていないこと）。API も Blob も呼ばない
npm run fonts:fetch    # 見出し用の日本語フォント（public/fonts）を取り直す
npm run indexnow -- --all --dry-run  # IndexNow で送る URL を表示するだけ（実際に送るのは本番デプロイ後のワークフロー）
```

`seo:check` を本番と同じ条件で試すときは `VERCEL_ENV=production npm run build` のあとに実行する。

## 環境変数

| 変数 | 必須 | 用途 |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | | 本番 URL の上書き。ふだんは不要（`lib/site.ts` の `productionUrl` を使う）。ドメインを一時的に変えて確かめたいときだけ設定する |
| `SITE_URL` | | 同じ値の別名（上が無いときに参照） |
| `ANTHROPIC_API_KEY` | △ | ブログ自動投稿と、チャットの AI 回答に使う。無くてもチャットは「よくある質問」で動く |
| `ANTHROPIC_DRAFT_MODEL` | | 記事の最初の原稿（試行1）を書くモデル。既定 `claude-haiku-5-5`（2026-12-09 から。考える adaptive・effort high・出力の上限 64,000。断られたとき（400・404）は、書き直しのモデル・形で1回書く） |
| `ANTHROPIC_MODEL` | | 記事を書き直すモデル（その記事が機械の検査か読み直しで1回でも落ちたあと）。既定 `claude-sonnet-5-5`（2026-12-08 まで記事を書いていたときと同じ要求の形。Haiku 4.5 では、公開前の読み直しに通る記事を書けなかった） |
| `ANTHROPIC_REVIEW_MODEL` | | 公開前の読み直しに使うモデル。既定 `claude-sonnet-5-5`（2026-12-09 に `claude-opus-5-5` から。adaptive・effort high・32,000。断られたとき（400・404）だけ `claude-sonnet-5` で1回読み直す。Opus には行かない） |
| `ANTHROPIC_TOPICS_MODEL` | | ブログの題材の候補を考えるモデル。既定 `claude-haiku-5-5`（2026-12-07 夜から。2026-12-09 から effort medium。記事を書くモデルとは別。候補は機械の検査で選び、記事は書くモデルと読み直しで確かめる） |
| `ANTHROPIC_CHAT_MODEL` | | チャットのモデル。既定 `claude-haiku-4-5` |
| `CHATBOT_AI` | | `off` にするとチャットの AI 回答を止める（よくある質問だけで答える） |
| `CHAT_AI_DAILY_LIMIT` | | チャットの AI 回答の1日あたり上限。既定 300 |
| `CRON_SECRET` | △ | Vercel Cron の認証（Vercel Cron が `Authorization: Bearer …` で自動で付ける） |
| `BLOB_READ_WRITE_TOKEN` | △ | ブログ自動投稿の記事の置き場所（Vercel Blob の非公開ストア）。Vercel でストアをプロジェクトにつなぐと入る |
| `RESEND_API_KEY` | △ | お問い合わせフォームのメール送信（Resend）。これだけ入れれば送れる |
| `CONTACT_EMAIL_TO` / `CONTACT_EMAIL_FROM` | | 送信先と送信元を変えたいときだけ。既定は、送信先が `lib/site.ts` の連絡先メール、送信元が `SOLAR SHIFT <form@solarshift.jp>`（noreply は Resend の点検で信頼を下げると指摘されるので使わない） |
| `NEXT_PUBLIC_GA_ID` | | GA4 の測定 ID（`G-` で始まる）。Vercel の **Production だけ**に入れる。本番の URL が決まっているビルドだけタグを出す（`lib/seo.ts` の `gaMeasurementId`）。電話のタップ（`contact_tel`）とフォームの送信完了（`generate_lead`）を送る（`components/analytics/ContactEvents.tsx`・`lib/analytics.ts`）。gtag.js は、最初の操作か読み込みの完了から8秒後に読む（`lib/ga-snippet.ts`。表示の速さを落とさないため） |
| `GOOGLE_SITE_VERIFICATION` | | Search Console の所有権確認（meta タグの content 値） |
| `BING_SITE_VERIFICATION` | | Bing Webmaster Tools の所有権確認 |

## ディレクトリ

```text
app/                 ルート（固定ページ・動的ページ・API・sitemap/robots/RSS/llms.txt/OG画像）
  api/chat           チャット（自動応答）
  api/contact        お問い合わせフォーム
  api/cron           ブログ自動投稿
  og/[[...path]]     SNS 共有用の画像（ページごと・ビルド時に生成）
components/
  layout/            Header / Footer / Breadcrumb / MobileNav / FloatingDock / RevealObserver
  ui/                Container / SectionHeading / Button / Callout / KeyPoints / Steps / Checklist / Toc / TrustFacts / TableScroll / ProseTable / ...
  sections/          HomeHero / CtaSection / FaqSection / ServiceLayout / GuideArticle / ContactForm / 図解
  subsidy/           SubsidyTable / SubsidyCard / BigNumbers / SubsidyBars / SubsidyMatrix / SubsidyCalculator / ApplicationTimeline / ...
  product/           MakerShowcase（取扱メーカーの一覧）/ ProductCatalog / ProductCard / ProductComparison / CompareGuide
  works/             WorksCard（施工事例のカード）
  area/              AreaCard / NeighborAreaPage（周辺の区のページ）/ ApplyOrderFigure / AreaMapFigure / PublicSolarFigure
  guide/             PaybackCalculator（回収年数の試算）/ PaybackFormulaFigure
  glossary/          GlossaryList（用語集の一覧と絞り込み）
  blog/              BlogIndex / CategoryIndex / ArticleCard / ArticleBody / RelatedArticles / AuthorBox
  chat/              ChatPanel（開いたときに初めて読み込む）
data/
  subsidies/         補助金データ（katsushika.ts / tokyo.ts / national.ts）← 金額の唯一の正本
                     katsushika-details.ts（対象者の要件・必要書類・着工前チェック・期限）／combination.ts（併用の文言）
  sources.ts         出典の登録簿（ページの参考資料・記事の出典・品質ゲートが共有）
  products.ts        商品データ（status: published のみ公開）
  manufacturers.ts   メーカー一覧（relationship: candidate の間は名前を出さない）
  works.ts           施工事例（運営者から受け取った、掲載の許可のある事例だけ。架空事例は入れない）
  voices.ts          お客様の声（空）
  areas.ts           対応エリア（primary / secondary / planned）
  ward-programs.ts   周辺の区（足立区・墨田区・江戸川区）の補助金の要点。区の公式ページで確かめた内容だけ
  katsushika-public-solar.ts  葛飾区が公表している、区の公共施設の太陽光発電と想定発電量
  solar-assumptions.ts  国の委員会が買取価格を決めるときの想定値（回収年数の試算の初期値）
  glossary.ts        用語集（説明は事実シートで確かめられる内容だけ）
  faq.ts             FAQ（チャットの回答にも使う）
  guides.ts          導入ガイドの登録簿（1ページ1検索意図）
  blog-categories.ts ブログカテゴリ（紹介文 lead・親ページ pillarLinks つき）
  images.ts          画像の登録簿
lib/
  site.ts            siteConfig（本番 URL・NAP・会社情報・連絡先・信頼性の項目。空欄は画面に出ない）
  seo.ts             buildMetadata / SITE_URL ゲート / OG 画像のパス
  seo-map.ts         SEO マップ（ページごとの主キーワード・検索意図・役割・index）とカニバリの判定
  indexing.ts        中身がまだ無いページ（施工事例・お客様の声）を noindex にする判定
  schema.ts          JSON-LD 生成
  routes.ts          固定ページ一覧（sitemap・リンク検査・OG 画像の見出し）
  nav.ts             ヘッダー・フッター・サイトマップのメニュー（noindex のページは自動で外れる）
  og.tsx / og-pages.ts   OG 画像の描画と、対象ページの一覧
  page-labels.ts     パス → 表示名（リンクの文言に URL を出さないため）
  subsidy-calc.ts    シミュレーターの計算（純関数）
  payback.ts         回収年数の計算（純関数。単価などは呼び出し側から渡す）
  blog.ts            記事の読み込み・関連記事・ページ送り
  blog-generator/    記事自動生成の共通コア（topics / facts / claims / validate / generate）
  chat/              チャットの共通コア（prompt / scripted / guard / respond）
  today-facts.ts     今日の日付と、期限が過ぎて受付が終わった国の制度（事実シートの続きとして、記事の自動投稿とチャットに渡す）
content/blog/        記事（Markdown + frontmatter）
docs/VERIFIED_FACTS.md  検証済み事実シート（節ごとに出典つき。記事・チャット・固定ページで書いてよい数値の唯一の根拠）
assets/fonts/        OG 画像用のフォント（Zen Kaku Gothic New Black・SIL OFL）
scripts/             generate-blog-post.ts / blog-audit.ts / blog-selftest.ts / seo-check.ts / facts-audit.ts /
                     chat-selftest.ts / check-links.mjs / prepare-images.mjs / prepare-illustrations.mjs / fetch-fonts.mjs
```

## 絶対に守ること（文章・データ）

- 補助金の金額は `data/subsidies/*.ts` からだけ出す。ページに直書きしない
- 「必ずもらえる」「絶対」「確実に元が取れる」などの断定を書かない
- 葛飾区と東京都の助成を合算して見せない。併用はできる（区の案内に明記）が、補助金の合計は助成対象経費が上限で、見積もりの金額で変わるため。併用の文言は `data/subsidies/combination.ts` の範囲で書く
- 架空の施工事例・お客様の声・削減率・施工写真を作らない。0件の間は「順次掲載予定」
- 「創業○年」「施工○件」「地域No.1」「正規取扱店」「自社施工」「有資格者」など未確認の表現を使わない
- 営業の方法や返信の速さについての約束（「訪問販売はしません」「◯営業日以内に返信」など）を書かない。「お問い合わせいただいた内容に応じてご案内します」と書く
- 数値・制度・技術仕様は、`docs/VERIFIED_FACTS.md` の「出典つきの節」にあるものだけを書く。無ければ数値を書かないか、「製品によって異なる」と書く
- 金額や単価の表・大きな数字のすぐ下には、出典への短いリンクを置く（`components/ui/SourceNote.tsx`）。ページ末尾の「参考資料」だけにしない。補助金の一覧表（`SubsidyTable`）は、載せた制度の出典を自動で出す
- LINE・営業時間は `lib/site.ts` に値が入るまで出さない（電話番号・メール・所在地は 2026-10-02 に確定して記入済み）
- **TOP のヒーローには CTA ボタンを置かない**（固定バー・チャットの入口もスクロール後に出す）

## 補助金データの更新

`data/subsidies/*.ts` を直すと、TOP・補助金ページ・サービスページ・エリアページ・シミュレーター・FAQ・llms.txt の表示が連動する。

1. 制度の公式ページと、手引き・案内の PDF を確認し、`amount` / `maxAmount` / `rule` / `applicationPeriod` / `deadline` / `status` / `notes` を更新
2. `lastVerified` を確認日に更新
3. `lib/site.ts` の `subsidyInfoDate` を同じ日に更新（免責の基準日）
4. 葛飾区の必要書類・要件・期限が変わったら `data/subsidies/katsushika-details.ts` を更新
5. `docs/VERIFIED_FACTS.md` の数値も、出典の URL と一緒に更新（自動生成記事とチャットの根拠）
6. `lib/blog-generator/facts.ts` の `allowedYenAmounts` に新しい単価・上限があれば追加。単価（◯万円/kW など）は `lib/blog-generator/validate.ts` の `allowedUnit` にも追加
7. 上限額・単価が変わったら `lib/chat/guard.ts` の `ALLOWED_CAPS` / `ALLOWED_UNIT` も更新
8. `npm run facts:audit` / `npm run blog:audit` / `npm run chat:selftest` を回して、既存のページ・記事・チャットに影響が無いかを確かめる

国の制度（`data/subsidies/national.ts`）の決まり（2026-12-26 から）

- 国の制度は、`status` が `open` でも、`applicationEnd` の翌日から画面に「受付終了」と出る（`data/subsidies/index.ts` の `statusOn`）。受付状況を出すときは `statusLabel[s.status]` ではなく `statusLabel[statusOn(s)]` を使う
- 2027年度の家庭用蓄電池の補助（予算案・公募前）は `NATIONAL_NEXT_ID` の1件。`/subsidy/national` の「2027年度」の区画（`#next-2027`）・よくある質問（`subsidy-national-2027`）・用語集・蓄電池のページが、このデータを使う。国会で予算が成立したとき・公募の案内が出たときに、名前・補助率・上限額・期間・`status` を直し、文の中の「予算案」「予定」も直す

### 周辺の区（足立区・墨田区・江戸川区）の制度の更新

1. 各区の公式ページ（とパンフレット）を開いて、金額・受付期間・条件を確かめる
2. `data/ward-programs.ts` を直す（`pageUpdatedAt` に区のページの更新日、`sources[].verifiedAt` に確認日）
3. `docs/VERIFIED_FACTS.md` の、その区の節を同じ内容に直す
4. `npm run build && npm run facts:audit && npm run seo:check` で確かめる

葛飾区の「交付額確定通知書の発送までの目安」（`data/subsidies/katsushika-details.ts` の `katsushikaNoticeEstimate`）は、区が随時書き換える値。ページには「いつの時点の案内か」が出るので、区のページを見て、日付と一緒に直す。

国の委員会の想定値（`data/solar-assumptions.ts`）は、年度が変わったら、新しい年度の「調達価格等に関する意見」を読み直して直す。

## 商品

方針（2026-10-02・運営者の指示）：メーカー・商品は数が多いので、**個別の商品（型番・仕様・価格）は掲載しない**。代わりに、取り扱っているメーカーを一覧で見せる。

- `/products`・`/products/solar`・`/products/battery` は「選び方・比べ方のガイド」＋「取扱メーカーの一覧」
- 取扱メーカーは `data/manufacturers.ts`。画面に出るのは `relationship` が `handling` / `authorized` のものだけ。足すときは、運営者に取扱いを確認してから（推測で足さない）
- 一覧の表示は `components/product/MakerShowcase.tsx`（TOP と商品ページ）。見出しの社数は、データの件数から自動で出る
- **ロゴ**：2026-10-05 に運営者から「使ってよい」と連絡があり、各社の公式サイトに載っているロゴを `public/images/makers/` に置いている（取得元は `data/manufacturers.ts` の `logo.source`）。形・色は変えず、余白だけ切り詰めている。並べたときの見た目の大きさは、面積をそろえて決めている（`MakerShowcase.tsx` の `LOGO_AREA`）
  - メーカーを足すときは、ロゴを使ってよいかを運営者に確かめてから。使えないときは `logo` を入れなければ、社名の文字で出る
  - ロゴを並べても、正規取扱店・認定店であることを示すものではない（その表記は下の条件のときだけ）
- 「正規取扱店」「認定店」「メーカー認定」の表記は、証憑を確認できたとき（`authorized`）だけ
- 社数を変えたら `docs/VERIFIED_FACTS.md` の取扱メーカーの行も直す（`npm run facts:audit` が食い違いを見つける）
- `/recommend/*`（おすすめ商品）は廃止し、`/products/*` へ転送している（`next.config.ts` の `redirects`）
- `data/products.ts` と `/products/[slug]` の仕組みは残してある（いまは0件。方針が変わって商品を載せる場合は、メーカー公式ページで確認した値を入れて `status: "published"` にする）

## 施工事例・お客様の声

`data/works.ts` / `data/voices.ts` に、掲載許可を得た実際の事例・声だけを追加する。0件の間は「準備中」表示で `noindex`・メニュー非表示・sitemap 対象外（1件入れると自動で公開に切り替わる。判定は `lib/indexing.ts`）。

- 施工事例は、2026-10-02 に運営者から「実際のお客様の事例」として受け取った5件を掲載している。2026-10-05 に運営者から「載せてよい」と連絡があった。見出し・本文・電気代・設備は、受け取った表記のまま
- 受け取っていない項目（築年数・屋根形状・メーカー・施工した年月・工事期間・写真）は `null` / 空。空の項目は画面に出ない
- **写真は、その事例の実際の写真だけ**。イメージ写真や生成画像を、事例の写真として使わない（写真が無い事例は、設備の種類のアイコンで表示する）
- **電気代は、受け取った金額をそのまま出す**。差額・削減率・年間の金額を、こちらで計算して書かない。注記（`WORK_BILL_NOTE`）を必ず添える
- 事例の金額は、`docs/VERIFIED_FACTS.md` の「施工事例」の節（出典 URL なし）にも書く。固定ページの点検（`facts:audit`）では既知の数値として扱うが、記事・チャットの根拠には使えない
- 事例は TOP（葛飾区の事例を3件まで）、`/works`、エリアページ（その区の事例）、太陽光・蓄電池・太陽光＋蓄電池のページ（設備の種類が合う事例を3件まで。`worksWithEquipment`）に出る
- お客様の声（`/voice`）は、ご本人の言葉をそのまま掲載できる場合だけ追加する。いまは0件で `noindex`
- Review / AggregateRating の構造化データは出さない

### 提携の施工店の写真（エコキュートの交換）

- 2026-12-14 に運営者から：SOLAR SHIFT の工事は提携の施工店に入ってもらっているので、その施工店の写真と施工事例を使ってよい。施工店の名前は SOLAR SHIFT では使わない
- 2026-12-18 に運営者から：「同じ写真を複数サイトに使ってよい」「施工写真は共有して」。同じ施工店の、コロナのエコキュートの交換（2026-12-17）の写真を足した（5件になったので、PC では3列に並べる）
- 2026-12-25 に運営者から写真の掲載の指示：同じ施工店の太陽光発電の工事（5枚）とエアコンの修理（1枚）を、`/works` の別の区画（`#partner-solar`。`partnerSolarWorks`）に足した。施工地域・日付・容量・新設か交換かは聞いていないので書かない。SOLAR SHIFT で受けた工事のようにも書かない。
- `data/partner-works.ts`。エコキュートの交換の写真5件を `/works` の別の区画（`#partner`）に、電気温水器からエコキュートへの交換の前と後を `/guide/all-electric` の図に出す（`components/works/PartnerWorks.tsx`）
- 太陽光・蓄電池の事例ではないので、`data/works.ts` には入れない（TOP・エリアページ・設備のページ・事例の構造化データには出ない）。提携の施工店の施工であることを見出し・説明文・図の説明に書き、SOLAR SHIFT の施工・自社施工のように書かない（「提携施工店の施工」という札は付けない。2026-12-14 に依頼者が削除を指示）
- 施工店の名前・連絡先は書かない。写真は、施工店のシールが写っていないものだけ。施工した地域・金額・型番や容量の数値は書かない（型番と工事の前後は、同じ運営会社の給湯器交換サイト「葛飾給湯サービス」の施工事例にある）
- 写真のお客様の掲載の了承：2026-12-14 に運営者から、同じ施工店の施工事例の写真を提携先のサイトに載せることについて「了承得てる」。2026-12-18 に足したコロナのエコキュートの写真は、2026-12-21 に運営者から「了承もらってる」。了承を取り消された写真は `data/partner-works.ts`・`data/images.ts`・`public/images/partner/` から外す

## 信頼性の項目（施工体制・保証など）

`lib/site.ts` の `siteConfig.trust`（施工体制／施工会社／許認可／有資格者／メーカーの施工ID／保証／工事保険／導入後のサポート）は、確認できた項目だけを書く。いまは施工体制（「提携する施工会社が施工します」。2026-12-14 に運営者から）だけ。施工会社の名前（`contractor`）は出さない（運営者の指示）。書面で確認できた項目に文言を入れると、運営会社ページと葛飾区のエリアページに、その項目だけが出る（`components/ui/TrustFacts.tsx`）。運営会社ページでは、まだ書いていない項目（保証・工事保険・資格）があるあいだ、「書面で確認できた内容から掲載する」「保証書や契約書を書面で確かめてほしい」という案内を表の下に添える。推測で埋めない。

## チャット（自動応答）

右下（スマホは下の固定バー）の「チャット」から開く。回答は `/api/chat` が作る。

- **候補ボタン**：`data/faq.ts` の回答、または `lib/chat/scripted.ts` の決まった案内文をそのまま返す（AI を呼ばない）
- **自由入力**：`ANTHROPIC_API_KEY` があれば Claude が答える。答えてよい範囲は `docs/VERIFIED_FACTS.md` と `data/faq.ts` だけ
- **出力検査**（`lib/chat/guard.ts`）：断定表現、事実シートにない金額・単価・割合、実績や資格の表現、未確定の連絡先、URL が含まれる回答は表示せず、よくある質問の回答か案内文に切り替える
- **キーが無い／AI を止めた／上限に達した**：よくある質問との照合だけで答える。チャット自体は止まらない
- **費用の歯止め**：1接続元あたり毎分10回、AI 回答は1接続元1日40回・全体1日 `CHAT_AI_DAILY_LIMIT` 回（サーバーのインスタンスごとの概算）。他サイトからの呼び出しは拒否
- **保存しない**：会話はサーバーに保存せず、ログにも本文を出さない。表示はブラウザの sessionStorage にだけ残る
- 回答の文言を直すときは `data/faq.ts` か `lib/chat/scripted.ts` を直し、`npm run chat:selftest` を通す

## ブログ自動投稿

**2026-12-07 から、Vercel Cron で動かしている。** 記事は Vercel Blob（非公開のストア）に置き、サイトは公開のたびに描き直す（ISR）。
GitHub のアカウントの制限で Actions と Vercel への push の通知が止まったため、Vercel の中で完結させた（依頼者の方針）。仕組みは下の「Vercel Cron で動かす」。
**毎日1本を必ず出す仕組みではない。** 毎日、生成を試み、品質基準を満たしたときだけ公開する。満たさない日は何も公開せずに終わる（失敗ではない）。
**2026-12-07 夜から（依頼者の方針「下書きにせず、そのまま反映」「題材は人が足さなくても、ずっと自動で」）**：検査にすべて通った記事はそのまま公開し、人の確認待ちの下書きは作らない（落ちた記事は公開せず、原稿と理由は実行の記録にだけ残す）。落ちたら同じ実行の中で別の題材で書き直す（3つまで）。題材は、人が書いた題材を使い切ったあと、Claude が事実シートから考えて機械の検査に通ったものを自動で足して使う（下の「題材を自動で足す」）。
モデルは Claude API。**2026-12-09 から、定時の仕事に Opus を使わない**（依頼者「opus5.5で費用がかさみすぎ　考えて」。下の「役割ごとのモデルと費用（2026-12-09 から）」）。最初の原稿は既定 `claude-haiku-5-5`（`ANTHROPIC_DRAFT_MODEL` で変更可）、1回でも落ちたあとの書き直しは既定 `claude-sonnet-5-5`（`ANTHROPIC_MODEL` で変更可）、読み直すモデルは既定 `claude-sonnet-5-5`（`ANTHROPIC_REVIEW_MODEL` で変更可。2026-12-08 までは `claude-opus-5-5`）、題材を考えるモデルは既定 `claude-haiku-5-5`（`ANTHROPIC_TOPICS_MODEL` で変更可。2026-12-07 夜から。それまでは書くモデルを共用）。どれも Vercel の環境変数（無ければ既定）。

### 流れ

1. **題材を選ぶ**（`lib/blog-generator/topics.ts`）：人が書いた題材を先に使う（葛飾区に固有の題材を優先）。使い切ったら、自動で足した題材（Vercel Blob の `blog/state/topics-auto.json`）を、足した日時の古い順に使う。既存の記事・ガイド・固定ページ（`lib/seo-map.ts`）と検索意図が重なる題材は選ばない。その日に検査で落ちた題材は、その日はもう選ばない。既存の記事と近い題材は、新しく書かずに「既存記事の更新候補」としてログに出す（`updateCandidates`）
2. **書く**：`docs/VERIFIED_FACTS.md`（節ごとに出典 URL つき）だけを根拠に書かせる。2026-12-10 から、渡すのは題材に関係する節だけ（下の「事実シートの部分集合」。書く・読み直す・機械の検査のどれにも同じ部分集合）
3. **機械の検査**（`validate.ts` / `claims.ts`）：次のどれかに当たれば不合格
   - 数値・日付・割合が、事実シートの「出典つきの節」に無い。または、その出典が記事の参考資料に入っていない
   - 固定ページとカニバリする（主キーワードがほぼ同じ）、既存記事とタイトル・検索意図が近い、本文や見出しの構成が既存記事の焼き直し
   - 本文が 1,800 字未満、または見出しだけで中身が薄い
   - 架空の経験・事例・費用、根拠を示さない「一般的に」「多くの場合」、根拠のない No.1・最上級、メーカー資料で確認していない仕様
   - 併用や交付の断定、実績・資格の表現、存在しないページへのリンク、許可外の外部リンク、親になる固定ページへのリンクが無い
   - **品質スコア**（`score.ts`）が基準に届かない。検索意図との一致（重み20）・独自性（20）・出典の質（20）・地域との結び付き（15）・情報の上乗せ（15）・内部リンク（10）の6項目を、数えられるものだけで各1〜5点に採点し、100点満点に換算する。情報の上乗せは、先に公開した記事のどれにも無い、確認済みの数値・日付・金額の数（無ければ、表・手順・チェックリストに整理していれば2点）。取り合いの少なさ（固定ページ・既存記事と検索意図が近くないか）は合計に入れず、必須の項目にする。どの項目も3点以上（地域との結び付き・情報の上乗せは2点以上）、取り合いの少なさ3点以上、合計70点以上で合格（2026-11-04 に公開済みの36本で測り、全本が基準内）。点数はログと、記事の frontmatter の `quality.scores` に残る（品質ゲートの版 6 から100点満点の表記）。公開済みの記事の点は `npm run blog:audit` で見られる
4. **読み直し**（`reviewArticle`）：数値以外の主張（制度の条件・手続きの順番・機器の説明）が事実シートにあるかを、別の呼び出しで1つずつ確かめる。事実シートに無い理由づけ・推測、対応エリアの広げすぎ、誤字、リンクの文言とリンク先の食い違いも挙げさせる。税金（確定申告など）・法律や契約（特定商取引法・クーリング・オフなど）の主張は、事実シートの該当の節にある範囲だけを認め、読者の個別の事情に当てはめて言い切る文は落とす（2026-12-07 に足した。人が題材を選ばずに公開するため）。1つでもあれば不合格。読み直しは、2026-12-08 までは書くモデルより上のモデル（Opus 5.5）で行っていた（Haiku 4.5 どうしで読み直すと、根拠のない理由づけを見逃した）。2026-12-09 からは Sonnet 5.5 で読み直す（指示・合格の線・回数は同じ。最初の原稿の Haiku 5.5 よりは上。書き直しの原稿は同じ Sonnet 5.5 で読み直すことになるので、公開された記事を読んで確かめる）。読み直しを最後まで終えられなかったとき（出力が上限に達した・返答を解析できなかった）は、記事の書き直しは求めずに、読み直しだけを1回やり直す。それでも終えられなければ、その回は公開しない
5. **公開**：3と4の両方に通ったときだけ保存する。記事の frontmatter に `claims`（主張・出典・出典の種類・確認済み）、`sources[].sourceType`、`pillar`（親ページ）、`quality`（検査の版・検査日・字数・品質スコア・読み直したモデル）が残る

不合格のときは、理由を伝えて書き直させる（最大5回まで試す）。読み直しで落ちたときは、指摘された文だけを直させる（全体を書き直させると、直した分だけ新しい説明が足されて、また落ちる）。それでも通らなければ、その題材では公開しない。Vercel Cron の回は、別の題材で書き直す（1回の実行で題材は3つまで。経過時間＋1.3×いちばん長かった題材の時間＋60秒が540秒に収まるときだけ、次の題材を始める）。どの題材も通らなければ、その回は公開しない（落ちた原稿は実行の記録の `failedAttempts` にだけ残す。`blog/drafts/` は使わない）。
書く呼び出しの出力の上限は 32,000 トークン（ストリーミング）。16,000 では1回目が上限に達して JSON が切れることがあった（2026-12-07 の本番）。最初の原稿（Haiku 5.5）は 64,000、読み直しは 32,000（2026-12-09 から。それまでは 16,000）。返答は、最後まで書き終えたもの（`end_turn`）だけを使う。出力の上限（`max_tokens`）などで止まった原稿は、検査にも会話にも回さず、その試行は落ちたものとして、次の試行で Sonnet 5.5 が同じ依頼から書く。

**モデルの選び方と費用の目安**（2026-10-02 に、同じ題材で実際に試した結果）

| 書くモデル | 読み直すモデル | 結果 |
|---|---|---|
| `claude-haiku-4-5` | `claude-haiku-4-5` | 合格するが、読むと粗が残る（言い換えた引用・誤字・根拠のない理由づけ・対応エリアの広げすぎ） |
| `claude-haiku-4-5` | `claude-opus-5-5` | 5回書き直しても通らない（3回試して3回とも）。誤字と、事実シートに無い補足が毎回入る |
| `claude-sonnet-5-5`（2026-12-08 までの既定） | `claude-opus-5-5`（2026-12-08 までの既定） | 読み直しの指摘は毎回1件で、4回目に合格。読んでも粗が無い |
| 最初の原稿 `claude-haiku-5-5`・書き直し `claude-sonnet-5-5`（2026-12-09 からの既定） | `claude-sonnet-5-5`（2026-12-09 からの既定） | まだ実測なし（下の「役割ごとのモデルと費用」の見込み）。本番の記録の `roles` で確かめる |

既定の組み合わせで合格した回の実測は、書く側が入力 計10.3万・出力 計2.3万トークン（4回）、読み直しが入力 計5.6万・出力 計1.1万トークン（3回）。料金表の単価（Sonnet 5.5：入力 $2・出力 $10、Opus 5.5：入力 $4・出力 $20。いずれも100万トークンあたり）で計算すると、1回の実行で 0.3〜0.7 ドルほど（1回目で合格すれば 0.3 ドル前後）。使ったトークン数は、実行のたびにログに出る（`試行N（モデル）: 入力 … / 出力 …`、`読み直し（モデル）: …`）。費用を下げたいときは Vercel の環境変数の `ANTHROPIC_MODEL` / `ANTHROPIC_REVIEW_MODEL` で変えられるが、上の表のとおり、品質か合格率のどちらかが落ちる。

**2026-12-07 の本番の実測と、題材のモデルを替えた見込み**（依頼者の方針「費用が無駄にかさんでいるところは安く。なるべく質を落とさずに」）
- 記事の回（公開まで行った回。書く4回・読み直し2回）：書く側が入力 計27.5万・出力 計3.4万トークン、読み直しが入力 計11.3万・出力 計0.8万トークン。キャッシュを使わない単価で約1.5ドル、事実シートの読み込みがキャッシュに乗る分を見込むと約1.05ドル（1回目で合格すれば0.6ドル前後）。書くモデル・読み直すモデルは替えていないので、この費用は変わらない
- 題材の回：書くモデル（Sonnet 5.5）を共用していたときは、2回の実行で約1.18ドル（入力 13.1万・出力 5.8万で約0.85ドル、入力 6.6万・出力 2.0万で約0.33ドル）。Haiku 5.5（入力 $0.10・出力 $0.50・キャッシュの読み込み $0.01。100万トークンあたり）にすると、1回の呼び出し（入力 約6.6万・出力 3万〜6.4万）で約0.02〜0.04ドル、上限に達して呼び直す最悪の回（3回の呼び出し）でも約0.11ドルの見込み。題材の回が API を呼ぶのは書ける題材が30本を切ったときだけ（月に2〜4回ほど）なので、月に約1〜2.5ドル → 約0.1〜0.4ドルの見込み
- 使ったトークン数は、キャッシュの内訳（書き込み・読み込み）もログと記録に出る（`入力 …（うちキャッシュ 書き込み …・読み込み …）`。題材の回は呼び出しごとの `usage` と合計の `usageTotal` に `cacheCreation` / `cacheRead`）

**役割ごとのモデルと費用（2026-12-09 から）**（依頼者「opus5.5で費用がかさみすぎ　考えて」。定時の仕事に Opus を使わない）

| 役割（記録の `roles` の名前） | モデル | 呼び出しの設定 |
|---|---|---|
| 最初の原稿（`draft`。試行1） | `claude-haiku-5-5` | 考える adaptive・effort `high`・出力の上限 64,000・ストリーミング。キャッシュの印・`fallbacks`・temperature などは送らない |
| 書き直し（`rewrite`。その記事が機械の検査・読み直し・出力の上限で1回でも落ちたあと、試行2〜5） | `claude-sonnet-5-5` | 2026-12-08 まで記事を書いていたときとまったく同じ（出力の上限 32,000・thinking と effort の指定なし＝モデルの既定・事実シートにキャッシュの印）。2026-12-10 から、会話の最後の発言にもキャッシュの印（2回目からの書き直しは、それまでの会話を読み込みで読む。下の「事実シートの部分集合」） |
| 読み直し（`review`） | `claude-sonnet-5-5` | adaptive・effort `high`・32,000・事実シートにキャッシュの印（同じ記事の2回目からの読み直しは読み込みで安い）。指示・合格の線・回数は Opus のときと同じ |
| 題材（`topics`） | `claude-haiku-5-5` | adaptive・effort `medium`・64,000・キャッシュの印あり（同じ回の2回目の呼び出し・呼び直しが読む） |

- **別の題材で書き直すとき**（1回の実行で題材は3つまで）は、その題材の最初の原稿を、また Haiku 5.5 で書く
- **入力が 100K トークンを超える見込み**（system＋依頼の文字数 × 1.0。2026-12-09 の時点で約7.3万字＝実測の約6.2万トークン。2026-12-10 からは事実シートの部分集合なので、12-10 の題材で約2.9万字）のときは、最初の原稿から Sonnet 5.5 で書く（Haiku 5.5 は 100K 超で料金が5倍）。いまの事実シートでは起きない
- **安全網**（依頼そのものが断られたとき＝HTTP 400 `invalid_request_error`・404 `not_found_error` だけ、1回だけ送り直す。Opus には行かない）：最初の原稿 → Sonnet 5.5 の書き直しの形で1回書く。読み直し → `claude-sonnet-5`（同じ形）で1回読み直し、その記事の残りの読み直しも `claude-sonnet-5`。題材 → `claude-sonnet-5-5`（前の形）。どれも記録とログに `modelFallback`（`step`・`from`・`to`・`status`・`message`）が残る。429・5xx・時間切れでは、ほかのモデルに送り直さない（SDK の再試行だけ）
- **API の利用上限**（エラーの文面に「usage limits」「credit balance」、または 402・429 `enforced_spend_limit_reached`）：送り直さず・ほかのモデルにも替えず・別の題材も試さず、その回を止める（記録の `code` が `api-usage-limit`、理由が「api-usage-limit：…」）。どの題材も「落ちた」にしないので、上限が戻れば、同じ題材から書く。2026-12-09 の朝は、組織の月の上限に当たった 400 を、前の仕組みが Opus に送り直していた
- **記録**：Vercel の Logs の `blog.daily.result`（記事の回）・`blog.topics.result`（題材の回）の1行に、`models`（設定）・`roles`（役割ごとの `model`・`calls`・`input`（キャッシュを除く）・`output`・`cacheRead`・`cacheWrite`・`cost`（USD））・`cost`（合計）・`modelFallback` が出る。Blob の実行の記録にも同じものが残る。料金表は `lib/blog-generator/usage.ts`（100万トークンあたり：Haiku 5.5 $0.10/$0.50（100K 超は $0.50/$2.50）・キャッシュの読み込み $0.01、Sonnet 5.5 $2/$10・読み込み $0.10、Sonnet 5 $2/$10・読み込み $0.20。キャッシュの書き込みは入力の 1.25 倍）
- **費用の見込み**（2026-12-08 の本番の実測のトークン数で計算）：12-08 は1回で合格し、書く Sonnet 5.5 が入力 6.2万（うちキャッシュの書き込み 5.4万）・出力 1.8万で約 $0.33、読み直しの Opus 5.5 が入力 5.7万（うち書き込み 5.2万）・出力 0.4万で約 $0.37、**合計 約 $0.69／本**。2026-12-09 からは、1回で合格すれば Haiku 5.5 の原稿 約 $0.015＋Sonnet 5.5 の読み直し 約 $0.18＝**約 $0.20／本**。1回書き直すと、Sonnet 5.5 の書き直し 約 $0.21〜0.34（Haiku はキャッシュを共有しないので、ここで事実シートを書き込む）＋2回目の読み直し 約 $0.06 が足されて **約 $0.47〜0.60／本**（前の仕組みで1回書き直したときは 約 $0.9）。Sonnet 5.5 の読み直しは effort high なので、Opus（effort の指定なし＝medium）より考える分の出力が増えることがある。実際の費用は `roles` で確かめる
- 試験：`npm run blog:model-selftest`（作り物の Claude で、役割ごとのモデル・要求の形・書き直しへの切り替え・安全網・利用上限での停止・100K の判定・費用の計算・Opus に行かないこと・同じ部分集合を3つの役割に渡すこと・2回目の書き直しが会話を読み込む形を確かめる。API は呼ばない）

**事実シートの部分集合（2026-12-10 から。`lib/blog-generator/fact-subset.ts`）**（依頼者「1日の API 代が大きいサイトは、ちゃんと公開されて API 代が下がる方法を探して」。方針は「検査を緩めて公開を増やさない」）

- **何を**：1本の記事に、事実シート（`docs/VERIFIED_FACTS.md`。約5.9万字・75節）の全部ではなく、題材に関係する節だけを渡す。12-10 の回の費用 $0.60 のうち、約46%が、毎回同じ事実シートを読ませる分だった
- **選び方**（決まった表 `FACT_GROUPS`。モデルは呼ばないので、同じ題材からはいつも同じ部分集合）：節を見出しで組に分け、題材のカテゴリ・`links`（固定ページ）・題名と切り口と検索語（自動の題材は `searchIntent`・`factsUsed` も）の言葉に当たる組を選ぶ。一緒に要る組（例：V2H と支払いの方法）は `with` で足す。**いつも渡す**のは、前置き（事実シートの使い方）・運営者（サービス）・かつしかエコ助成金・区の案内（事前協議分）・施工事例・数値を書かないこと・絶対に書かないこと。H3 を選んだら親の H2 も渡す。どの組にも入らない節は、いつも渡す（見出しを足したときに、どの題材にも渡らなくならないように）
- **検査は緩めない**：最初の原稿・書き直し・読み直し・機械の検査（数値・出典・引用の照合）に、同じ部分集合を渡す。部分集合に無い事実は「渡していない事実」なので、数値は「事実シートに無い」で落ち、読み直しも事実シートに無い主張として落とす。部分集合で通る記事は全文でも通る（公開前の全記事の点検は、これまでどおり全文で行う）。モデル・effort・出力の上限・指示の文・合格の線・試行の回数は変えていない
- **今日の日付と、受付が終わった制度**（2026-12-27 から。`lib/today-facts.ts`）：事実シートは期限の日付だけを書いていて、今日がいつかを書いていない。期限のあとに「申請できます」と書かないように、部分集合の後ろに、今日の日付・期限の書き方・受付が終わった国の制度（題材に出典があるものだけ）を付けて、書く・読み直す・機械の検査のすべてに渡す。チャットにも同じ文章を渡す（キャッシュの印の後ろ）。終わったかどうかは `data/subsidies` の期限から決まる。今日の日付は出典の無い節に置くので、記事の数値の根拠にはならない
- **書けない題材**：自動の題材の根拠の文（`factsUsed`）が、いまの事実シートに無いときは、その題材は書かない（記録の `code` が `facts-missing`。API は呼ばずに、同じ回の中で次の題材へ）
- **大きさ**：公開済みの43本の題材で平均 約1.9万字（全文の32%・最大43%）。まだ記事の無い人が書いた題材11本で平均45%・最大63%（訪問販売・契約の題材は、消費者の節をまとめて渡すので大きい）
- **書き直しのキャッシュ**：書き直しの依頼の、最後の発言にもキャッシュの印を付けた（事実シートの印と合わせて2つ）。1回目の書き直しが会話（最初の依頼・原稿・直す点）を書き込み、2回目からの書き直しはそれを読み込みで安く読む。書き直しが1回で終わる回は、書き込みの分だけ 約 $0.005 高く、2回以上の回は 約 $0.01 安い
- **費用の見込み**（12-10 の本番の実測のトークン数で、出力は同じとして計算。Sonnet 5.5：入力 $2・出力 $10・読み込み $0.10・書き込み $2.50、Haiku 5.5：入力 $0.10・出力 $0.50）：12-10 の回（原稿が落ちて書き直し2回・読み直し1回で公開）は **$0.60 → 約 $0.40**（入力の分は $0.35 → $0.14）。1回で合格する回は $0.21 → 約 $0.12、1回書き直す回は $0.48 → 約 $0.30。実際の費用は `roles` で確かめる
- **事実シートに節を足したら**：見出しが組の表のどれかに当たるようにする（当たらない節はいつも渡すので、落ちはしないが費用が増える）。`npm run blog:facts-selftest` で、どの節も組に入っていること・公開済みの記事の回帰（部分集合で点検しても機械の検査の結果が全文のときと同じ・出典がすべて部分集合の中・主張の文が部分集合から書ける）・指示と検査と回数とモデルが 12-09 の版と同じことを確かめる

**ゲートを変えたら、実際のモデルで試して、合格した記事を読む**：手元で `ANTHROPIC_API_KEY=... npm run blog:dry-run` を動かすと、保存せずに1回書く（試行ごとの不合格の理由と、合格した記事の全文が出る）。機械の検査と読み直しを通っても、読むと粗が見つかることがある。見つけたら、検査を1つ足す。

出典の種類（`sourceType`）は、国・自治体／執行団体（SII など）／メーカー公式／業界団体（太陽光発電協会など）。まとめサイト・他社サイト・口コミは根拠にしない。

### 記事の表示

記事ページに出すのは「最終更新日」「編集・運営：SOLAR SHIFT / 株式会社サイプレス」と、末尾の「参考資料」。AI を使った作り方と公開前の確認の手順は、記事ごとには出さず `/editorial-policy` で説明している。

### Vercel Cron で動かす（2026-12-07 から）

- **時刻**（`vercel.json` の `crons`。UTC で書く）：毎朝 08:40（日本時間）に題材の回 `/api/cron/generate-post?slot=topics`（`40 23 * * *`）、10:20 に `/api/cron/generate-post`、予備として 15:20 に `/api/cron/generate-post?slot=backup`。中身は `app/api/cron/generate-post/route.ts`
- **流れ**：その日（日本時間）の記事がすでにあれば書かない → その日の鍵（`blog/locks/<日付>.json`）を取る → 題材を選んで書く・機械の検査・読み直し（上の「流れ」。GitHub Actions 版と同じ `lib/blog-generator`）→ 新しい記事を含めた全記事を `npm run blog:audit` と同じ品質ゲートで点検 → 通れば Vercel Blob の `blog/posts/<日付>/<slug>.md` に保存（上書きしない）→ サイトを描き直す（`revalidateTag` ＋ `revalidatePath("/", "layout")`。sitemap.xml・RSS・llms.txt は名指しでも）→ IndexNow で記事・`/blog`・カテゴリ（3本以上）を知らせる
- **予備の回**：その日の記事が無ければ書く（その日に検査・読み直しで落ちた題材は選ばない。記録の名前の題材と、記録の中の `failedTopics` を読む）。あれば、本番のページ（`https://www.solarshift.jp/blog/<slug>`）が 200 で、h1 が題名と同じかを確かめる（出ていなければ、描き直しをもう一度指示する）
- **二重投稿の防止**：その日の記事は、Blob と content/blog（前付けに `generated: true`）の両方で探す。鍵は「無いときだけ作る」。15分より古い鍵は、止まった実行の残りとして引き継ぐ。保存の直前にもう一度探す。鍵は、公開・見送り・失敗のどれでも消す
- **サイトの表示**：一覧・記事・カテゴリ・sitemap.xml・RSS・llms.txt・トップ・固定ページの「関連する記事」は、content/blog と Blob の記事を合わせて出す（`lib/blog.ts` の `getAllPosts`）。同じ slug・同じ検索意図は content/blog を優先。Blob の記事の SNS 共有用の画像は `/blog` のもの（`/og/…` はビルドの時に作るため）。描き直す関数も content/blog を読むので、`next.config.ts` の `outputFileTracingIncludes` で全部の経路に同梱している
- **関数の上限**：`maxDuration = 800`（Pro・Fluid compute）。書く・読み直すのは 540 秒で切り上げ、740 秒を過ぎたら記録を残して返す
- **環境変数**（Vercel・Production。どれも設定済み）：`ANTHROPIC_API_KEY`・`CRON_SECRET`・`BLOB_READ_WRITE_TOKEN`。任意で `ANTHROPIC_DRAFT_MODEL` / `ANTHROPIC_MODEL` / `ANTHROPIC_REVIEW_MODEL` / `ANTHROPIC_TOPICS_MODEL`（2026-12-09 の時点で、どれも未設定＝既定のモデル。`vercel env ls production` で確かめた）
- **結果**：毎回の結果は Vercel Blob の `blog/runs/<日付>/<時刻>-<回>-<結果>[-<題材>].json` に残る（結果は published / skipped / draft / failed。公開しなかった回は理由と、題材ごとの原稿（`failedAttempts`）、書ける題材の残りも）。Vercel のダッシュボード → Storage → このプロジェクトの Blob ストア → Browse で見られる（この PC からは、作業用の `blob-runs.mjs` でも読める）。ログは Vercel の Logs で `blog.daily` / `blog.topics` を検索。公開したあと、描き直したページを一度ずつ開いた結果は `site.warm`（`lib/warm-pages.ts`。その日に最初に来た方を待たせないため）。題材を足せずに題材が無いときと、キーの未設定は `failed`（応答も 500）。題材の残りが3本以下になると、記録とログ（`blog.topics.low`）に警告を残す（題材の回が働いていない合図）

#### 季節の守り（2026-12-07 第4回。`lib/blog-generator/season-guard.ts`）

題材は古い順に使うので、いま作った題材が記事になるのは30〜60日後です。そのため、題名と検索語に季節の言葉（梅雨・夏の日差し・花粉・紅葉など）がある題材は、次の4か所で守ります。

- 選ぶとき（`pickTopic`）：季節が来る14日前までは選ばない（人が書いた題材も自動の題材も）。使わないことにはせず、失敗扱いにもしない。古い順の並びも変えない。実行の記録に `seasonDeferred`（本数と先頭5本の題名）を残す。
- 数えるとき：「書ける題材が30本を切ったら足す」の数は、今日選べる題材だけ（`selectableTopics`）。季節外の題材で補充が止まらない。
- 題材を考えさせるとき：プロンプトに、記事になりそうな月と、その季節に合う題材だけにする一文（`seasonPromptLine`）を入れる。
- 候補の検査：期間に合わない季節の候補は「季節が合わない（…）」の理由で落とす。

季節の言葉の無い題材はいつでも選べる。地名・店名に季節の字が入るものは `SITE_SEASON_NEUTRAL`（`generate.ts`）に足す（いまは無し）。テスト：`npm run blog:season-selftest`。

#### 題材を自動で足す（2026-12-07 から。`lib/blog-generator/auto-topics.ts`）

- **いつ**：毎朝 08:40 の題材の回。書ける題材（人が書いた題材＋自動の題材のうち、まだ記事に無いもの）が **30本未満**なら足す（Claude の呼び出しは2回まで。ほかに、出力の上限に達したときだけ、候補を半分にした呼び直しが1回ある）。30本以上なら API を呼ばずに `skipped`。記事の回で題材が1本も無いときも、その場で1回だけ足してから書く
- **考えさせ方**：題材を考えるモデル（既定 `claude-haiku-5-5`・`ANTHROPIC_TOPICS_MODEL`。記事を書くモデルとは別の設定）に、記事を書くのと同じ指示（事実シートつき）と、人が書いた題材・自動の題材・既存の記事（題名・slug・検索語）・最近7日に落ちた題材・キーワードの受け持ち表（`data/seo/keyword-map.ts`）とガイドの検索語・カテゴリと親ページ・リンクしてよいパス・今日の日付と季節を渡し、候補を16件、JSON で出させる（各候補に、根拠にした事実シートの文 `factsUsed` と `searchIntent`）
- **呼び出しの設定**（2026-12-07 夜から）：thinking は adaptive、考える量（effort）は `medium`（2026-12-09 から。それまでは `high`。候補は機械の検査で選ぶので、費用の方針で Haiku 5.5 の既定に戻した）、出力の上限 64,000 トークン（考えた分も数える）、ストリーミング、1回の呼び出しは最長420秒（実行の残り時間の方が短ければ、そちら。Haiku 5.5 は毎秒約225トークンなので、上限まで出しても約290秒）。事実シートを含む system はキャッシュさせる（同じ回の2回目の呼び出し・呼び直しは読み込みで安い）。temperature などの調整値・assistant の先出し・`fallbacks` は送らない。返答は、最後まで書き終えたもの（`end_turn`）だけを使う。出力の上限に達した返答（`max_tokens`）は、JSON として読めても候補を使わず、候補を8件にして1回だけ呼び直す。拒否（`refusal`）は、その回を `failed` にして分類（`stopCategory`）を記録に残す（何も保存しない）。候補の検査は前と同じ
- **安全網**：題材のモデルへの要求そのものが断られたとき（HTTP 400 `invalid_request_error`・404 `not_found_error`）だけ、その呼び出しを前のモデル・前の形（`claude-sonnet-5-5`・出力の上限 32,000・effort `medium`・thinking の指定なし。2026-12-07 の昼に本番で動いていた形）で1回だけ送り直し、記録に `modelFallback`（`step`・`from`・`to`・`status`・`message`）を残す。同じ回の残りの呼び出しも前の形で送る。429・5xx・時間切れ・拒否・検査で落ちたときは送り直さない。API の利用上限（「usage limits」「credit balance」・402・429 `enforced_spend_limit_reached`）は 400 でも送り直さず、次の呼び出しもせずに `failed`（理由「api-usage-limit：…」・ログの `code` が `api-usage-limit`）で止める（2026-12-09 から）。`modelFallback` が記録に出ていたら、題材のモデルの名前か設定が API に合わなくなった合図（`ANTHROPIC_TOPICS_MODEL` で替えるか、コードを直す）
- **機械の検査**（落ちた候補は理由つきで記録に残る）：形（題名12〜40字・slug は英小文字と数字とハイフン・検索語3〜8語 など）／slug が人が書いた題材・自動の題材・記事で使われていない／カテゴリが台帳にあり、links の先頭がカテゴリの親ページ、ほかもリンクしてよいパス／禁止表現（`validate.ts` の `BANNED`）／`factsUsed` が事実シートに一字一句ある（「施工事例」「数値を書かないこと」「絶対に書かないこと」の節は除く）／題名・切り口・検索語の数値と金額が事実シートにある・％を使わない・固定ページと取り合わない・既存の記事とガイドと検索意図が近くない（人が書いた題材の台帳の検査と同じ：`lib/blog-generator/topic-check.ts`）／近さ：題名のバイグラム Dice が **0.5 以上**は落とす（人が書いた題名どうし＝記事43本＋題材39本の最大が 0.480。2026-12-07 に測り、「最大＋0.05 と 0.5 の低い方」で決めた）、検索語の Dice 0.6 以上、切り口どうしの8文字シングル 0.45 以上（人が書いた題材どうしの最大 0.391）、切り口と既存の記事の本文の8文字シングル 0.65 以上（同 0.603）
- **保存**：通った題材を `blog/state/topics-auto.json`（`{ "version": 1, "topics": [...] }`）に足す（消さない）。書き換えるのは鍵 `blog/locks/topics.json` を持っている間だけ（その日の鍵と同じ決まり：無いときだけ作る・15分より古い鍵は ETag で引き継ぐ・どの結果でも消す）。ファイルが壊れていたら上書きせずに `failed`
- **記録**：`blog/runs/<日付>/<時刻>-topics-<added|skipped|failed>.json`（足す前と後の本数・足した題材・落ちた候補と理由・呼び出しごとの秒数・答えたモデル・頼んだ候補の数・止まった理由・トークン数（キャッシュの内訳つき）、合計の `usageTotal`、送り直したときは `modelFallback`。記事の回の中で足したときは `trigger: inline:main` など。記事の回の記録の `topicsAdded` にも `modelFallback` が出る）
- **自動の題材の記事も、同じ検査を通る**：書く・機械の検査・読み直し・公開前の全記事の点検は、人が書いた題材とまったく同じ。題材の質が悪ければ記事が落ちるだけで、公開はされない
- **題材を直す・消す**：Browse から `blog/state/topics-auto.json` をダウンロードして直し、同じ名前で上げ直す（題材の回が動いていない時間に）。人が書いた題材を足したいときは、これまでどおり `topics.ts` に足す（先に使われる）

**手で動かす**（Vercel CLI。このプロジェクトに link したフォルダで。その日の記事がすでにあれば、公開の確認だけになる）：

```bash
vercel crons ls                                # 登録されている Cron
vercel crons run "/api/cron/generate-post"     # 朝の回を、いま動かす
vercel crons run "/api/cron/generate-post?slot=topics"   # 題材の回を、いま動かす（30本以上あれば API を呼ばない）
```

**記事を直す・消す**：Blob の記事は上書きしない。直すときは、Browse から `blog/posts/<日付>/<slug>.md` をダウンロードし、`content/blog/<日付>-<slug>.md` として Git に入れて直す（同じ slug は content/blog が優先されるので、Blob の方は残してよい）。消すときは、Blob の記事を消し、上の「統合した記事」と同じように転送を足す（一覧からは1時間ほどで消える。すぐ消すなら再デプロイ）。

**止めるとき**：`vercel.json` の `crons` を外して本番にデプロイする（すぐ止めたいときは、Vercel のダッシュボード → Settings → Cron Jobs で止められる）。題材を自動で足すことだけを止めるときは `?slot=topics` の行を外す（ただし、題材が尽きた日は記事の回がその場で1回足す）。

### GitHub Actions 版（2026-12-05 まで。いまは止めてある）

`.github/workflows/daily-blog.yml`（`npm run blog:generate` → `npm run blog:audit` → content/blog にコミットして push → Vercel が公開）。2026-12-07 に定時の実行（`20 1 * * *`）を外し、手で動かすときに入力の `legacy` へ `yes` と入れたときだけ動くようにした（Vercel Cron と同時に動かすと、同じ日に2本になる）。戻すときは、先に Vercel Cron を止め、Blob の記事を content/blog に移してから（移さないと、Blob の記事と同じ題材をもう一度書く）。
品質ゲート・読み直し・時間切れで公開しなかった日は、実行は成功のまま、警告と実行の概要（Summary）に理由を出す。**`ANTHROPIC_API_KEY` が無い日と、書ける題材が尽きた日は失敗にする**（GitHub からメールが届く。人が手を入れるまで毎日続くため。2026-11-10〜12-01 は題材切れのまま毎日「成功」で終わり、記事が止まったことに気づけなかった。Vercel Cron 版も、この2つは `failed`）。題材が尽きたら、`lib/blog-generator/topics.ts` に足す（先に事実シートへ出典つきの根拠を足す）か、自動投稿を止める。足したら `npm run blog:selftest` を回す（まだ記事の無い題材の題名・切り口の数値が事実シートにあるか、固定ページ・既存の記事と取り合わないかを、API を呼ぶ前に確かめる。2026-12-02 に13本を足した）。
bot のコミットの作者は、リポジトリの持ち主の GitHub の noreply アドレス（Vercel のチームが、メンバーでない作者のデプロイを止めることがあるため）。

### ローカルで試す

```bash
npm run blog:selftest                                                        # 品質ゲートの自己診断（API なし）
npm run blog:audit                                                           # 公開済みの記事の点検（API なし）
npm run blog:blob-selftest                                                   # Vercel Blob の自動投稿の自己診断（API・Blob なし）
npm run blog:topics-selftest                                                 # 題材を自動で足す仕組みの自己診断（API・Blob なし）
npm run blog:model-selftest                                                  # 書く・読み直すモデルの自己診断（API・Blob なし）
npm run blog:facts-selftest                                                  # 題材ごとに渡す事実シートの部分集合の自己診断（API・Blob なし）
DRY_RUN_FIXTURE=scripts/fixtures/blog-good.json npx tsx scripts/generate-blog-post.ts   # 見本の記事で機械の検査だけ
ANTHROPIC_API_KEY=... npm run blog:dry-run                                   # 実際に生成して、保存せず内容だけ確認
```

事実シートや SEO マップを直したら、`npm run blog:audit` で既存の記事に影響が無いかを確かめる。事実シートの見出しを足した・変えたときは、`npm run blog:facts-selftest` も回す（どの節も、題材ごとに渡す組に入っているか）。

## SEO・AIO の仕組み

運用の手順は別の文書にある：Search Console で見る項目と、検索クエリから既存ページを直す手順は `docs/seo-search-console.md`、サイトの外で行う作業（Google ビジネス プロフィール・会社サイトからのリンクなど）は `docs/offsite-seo.md`。

### 検索クエリから直す順番（新しい記事を作る前に）

Search Console の「検索パフォーマンス」で、**表示回数があり、平均掲載順位が 8〜30 位のクエリ**を先に直す。

1. そのクエリを受け持つページを `lib/seo-map.ts` で決める（無ければ、いちばん近い既存ページの `secondary` に足す。同じ語を2ページに入れると `seo:check` が落とす）
2. そのページの title・冒頭の結論・見出し・足りない内容・内部リンクを直す
3. 内容を変えたら、そのページの `updatedAt`（固定ページは `lib/routes.ts`、ガイドは `data/guides.ts`、記事は frontmatter）を、その日の日付にする

例：「葛飾区 太陽光 費用」が14位なら、受け持ちの `/guide/solar-cost` の title と冒頭を見直し、`/subsidy/katsushika`・`/solar`・`/simulation` からのリンクを確かめる。新しい記事は作らない。

### 仕組みの一覧

- **SEO マップ**（`lib/seo-map.ts`）：ページごとに、主キーワード・関連キーワード・検索意図・役割・title や H1 に必ず入れる語・index するかを1か所で決めている。主キーワードが2ページで重ならないこと、title / H1 に必要な語が入っていること、canonical / robots / sitemap が設定どおりであることを `npm run seo:check` がビルド結果から確かめる
- **役割分担**：`/` ＝ 葛飾区 太陽光／蓄電池、`/subsidy/katsushika` ＝ 葛飾区 太陽光 補助金・かつしかエコ助成金、`/area/katsushika` ＝ 葛飾区 太陽光 業者・施工・会社、`/solar` ＝ 住宅用 太陽光発電、`/battery` ＝ 家庭用 蓄電池 選び方。ブログは固定ページで扱いきれない細かい疑問（ロングテール）を受け持ち、記事の末尾から親の固定ページへ案内する
- **メタデータ**：全ページ `buildMetadata()`（title / description / canonical / OG / Twitter / RSS）。タイトルの末尾は `｜SOLAR SHIFT`。ただし本体の幅が 50（全角25字）を超えるタイトルには付けない（`lib/seo.ts` の `fullTitle`）
- **OG 画像**：ページごとに日本語の見出し入りで生成（`/og/…`）。対象は `lib/og-pages.ts`、固定ページの見出しは `lib/routes.ts` の `ogTitle`
- **構造化データ**：Organization / LocalBusiness / WebSite（全ページ）、BreadcrumbList、FAQPage、Article / BlogPosting（出典を citation に）、Service、HowTo、Blog、ItemList、CollectionPage / AboutPage / ContactPage、WebApplication、Product（価格未確定なら Offer なし）。口コミ・評価は出さない
- **全 URL の監査**（`npm run seo:audit`・`scripts/seo-audit.ts`）：ビルド後の HTML から、title・description・H1 の重複、canonical、孤立ページ、主要ページ（`KEY_PAGES`）へ本文からリンクしているページの数、sitemap.xml との食い違い、見出しの順番、「こちら」だけのリンク、alt、構造化データを見る。`--table` で URL ごとの一覧、`--live` で本番のステータス・転送・canonical の実測
- **ページごとの更新日**（`lib/routes.ts` の `updatedAt`・`routeUpdatedAt`）：sitemap.xml の lastmod、画面の「最終更新」、構造化データの dateModified が同じ日付を使う。**内容を変えたときだけ進める**（ビルドした日を入れない。日付だけを進めない）
- **旧 URL の転送**（`lib/site.ts` の `legacyHosts`）：`solar-shift-ten.vercel.app` へのアクセスは、同じパスの本番ドメインへ 308 で転送する。プレビューのデプロイ（別のホスト名）は対象外で、`*.vercel.app` には `X-Robots-Tag: noindex` が付く
- **統合した記事**（`next.config.ts` の `redirects`）：柱のページの要約になっていた記事は、柱のページへ 308 で転送している。記事を消すときは、必ず転送を足し、その記事へのリンク（本文・`prefer`）を直す
- **関連記事**（`lib/blog.ts` の `relatedScore`）：同じ親ページ・検索意図の語・カテゴリ・タグ・題名の近さで採点し、3点以上の上位3本だけを出す
- **noindex にするページ**：お客様の声（中身が入るまで）、記事が3本未満のカテゴリ、404。どれも sitemap に載せない
- **canonical**：全ページが自分自身の URL を指す。ブログ一覧の2ページ目以降（`/blog/page/2` …）も自分自身を指し、index のまま（sitemap には載せない）
- **sitemap.xml**：検索結果に出すページだけ。`lastmod` は記事の更新日、固定ページは `siteConfig.contentUpdatedAt` と補助金情報の基準日の新しいほう
- **robots.txt**：AI 検索のクローラー（GPTBot・ClaudeBot・PerplexityBot・Google-Extended など）も許可
- **IndexNow**：本番のデプロイが終わると、`.github/workflows/indexnow.yml` が変わったページの URL を Bing などに知らせる（`scripts/indexnow.mjs`）。Vercel Cron の自動投稿（2026-12-07 から。デプロイを伴わない）は、公開したときに Cron 自身が記事・`/blog`・カテゴリを送る（`lib/blog-generator/indexnow.ts`）。ブログの記事だけが増えた日は、その記事と `/blog`・カテゴリ・ピラーのページだけ。共通の部品やデータが変わった日は sitemap.xml の全 URL。ChatGPT の検索は Bing の索引を使うので、AI 検索に載るまでの時間も縮む。Google は参加していない（sitemap.xml と Search Console で知らせる）
  - 鍵は `public/19065891757ebf0ce0ff4633cc0c34b7.txt`（公開してよい文字列）。作り直すときは、ファイル名と中身を同じ32文字にして、古いファイルは消す
  - Actions の画面から手動で動かすと、sitemap.xml の全 URL を送る（Bing Webmaster Tools を登録した直後などに使う）
- **/llms.txt**：AI 検索向けの要約（運営・補助金の数値と確認日・主要ページ）。補助金の数値は `data/subsidies` から自動で出る
- **ブログ一覧**：1ページ12件でページを分ける（`/blog/page/2` …）
- **導入ガイド**：一覧ページ `/guide` がハブ。ガイドを足したら `data/guides.ts` に登録し、`app/guide/page.tsx` の `GROUPS` に入れる
- **周辺の区のページ**（`/area/adachi` `/area/sumida` `/area/edogawa`）：主キーワードは「◯◯区 太陽光 補助金」。内容は `data/ward-programs.ts` だけから出す（`components/area/NeighborAreaPage.tsx`）。区ごとに制度が違うので、葛飾区の説明を流用しない
- **TOP の「知りたいことから読む」**：検索の多いテーマのガイド6本への入口（`app/page.tsx` の `homeGuides`）。いちばん強いページからガイドへリンクを渡すための区画
- **ブログのカテゴリの親ページ**（`data/blog-categories.ts` の `pillarLinks`）：記事の末尾に出る「このテーマの固定ページ」。新しいガイドを足したら、合うカテゴリに入れる
- **蓄電池のメリット・デメリットのガイド**（`/guide/battery-merit-demerit`）：付けるかどうかの判断材料に絞る。寿命・保証は SII の登録基準として書けることだけ
- **再エネ賦課金のガイド**（`/guide/renewable-energy-surcharge`）：単価・目安・推移は `data/surcharge.ts` だけから出す。毎年3月ごろに経済産業省が翌年度の単価を公表するので、そのときに `data/surcharge.ts` と事実シートを直す（タイトルも自動で変わる）
- **売電収入と税金のガイド**（`/guide/solar-tax`）：国税庁・葛飾区・東京都主税局の公開情報だけで書く。税額の計算例は書かない。住宅の太陽光が償却資産の申告の対象になるかは断定しない
- **東京都の資料にもとづくガイド**（`/guide/tokyo-solar-mandate` `/guide/solar-safety` `/guide/zero-yen-solar`）：主な出典は東京都環境局「太陽光パネル設置に関するQ&A」（`data/sources.ts` の `tokyoSolarQa`）。文中では「東京都のQ&Aによると」と主語を付ける。都の試算（4kW・117万円など）は、時点（令和7年10月）と条件を必ず添え、SOLAR SHIFT の試算と混ぜない
- **用語集**（`/glossary`）：`data/glossary.ts`。説明は事実シートで確かめられる内容だけ。構造化データは DefinedTermSet
- **回収年数のガイド**（`/guide/solar-payback`）：式と前提を示し、見積書の数字を入れて試算する道具（`components/guide/PaybackCalculator.tsx`、計算は `lib/payback.ts`）。初期値は、国の委員会の想定値（`data/solar-assumptions.ts`）と FIT の単価だけ。相場の金額は初期値にしない
- **よくある質問の構造化データ**：共通の質問（`data/faq.ts`）は `/faq` だけでマークアップする。ほかのページは、そのページにしか無い質問だけを出す（`FaqSection`）。重複は `seo:check` が落とす
- **ページを足すとき**：`lib/routes.ts` に追加（sitemap・リンク検査・OG 画像が連動）、`lib/nav.ts` に表示名、`lib/seo-map.ts` にキーワードと役割を入れる
- **地域名**：亀有・金町・新小岩・青戸・柴又・高砂・水元・立石・四つ木・堀切 は `/area/katsushika` の中で「区内の対応エリア」として扱う。町名ごとの薄いページは作らない

## デザインと動き

- 配色は、クリーム（`cream`）の地に、ソーラーオレンジと緑。文字はネイビー。色と影は `app/globals.css` の `@theme`（`cream` / `beige` / `marker` / `shadow-card` / `shadow-pop`）
- 主ボタンは `orange-500` の地にネイビーの文字（白文字はコントラストが足りない）。オレンジ色の「文字」は `accent-text`
- 白い角丸カード（`rounded-2xl` / `rounded-3xl`）と、やわらかい影。見出しには、オレンジの吹き出しラベルと、蛍光ペン（`.marker`）を使う
- 人物イラスト・スタッフのイラスト・設備アイコン・写真を、区画ごとに添える（`data/images.ts`）。本文の途中の「ここが大事」は `StaffTip`（スタッフのイラスト＋吹き出し）
- **TOP のヒーローには、ボタンもリンクも置かない**（最初の導線は、ヒーロー直下の文字リンク）
- 図解は部品にしてある：電気の流れ（`EnergyFlowFigure`）、FIT の単価（`FitStepChart`）、区ごとの申請の順番（`components/area/ApplyOrderFigure`）、対応エリアの位置関係（`AreaMapFigure`）、区の公共施設の発電量（`PublicSolarFigure`）、回収年数の式（`components/guide/PaybackFormulaFigure`）
- 登場の動きは `{...reveal()}`（`lib/reveal.ts`）。下から・左右から・ポンと出る、を選べる。表示の切り替えは `RevealObserver` が行い、JS が動かなければ全部表示されたまま
- 飾りの動き（`animate-float` / `twinkle` / `bob-x` / `flow-x` など）は、**回数を決めて**あり、画面に入っているあいだだけ動く（`RevealObserver` が `data-inview` を付ける）。無限に回る動きは足さない
- ヒーローの登場は `.enter-rise` / `.enter-slide` / `.enter-pop`（1回だけ）。蛍光ペンは `.marker-draw` で左から引く。h1 と写真は、透明から始めない（最初の描画を遅らせないため）
- 横に長い表は `TableScroll`、本文（`.prose-ss`）の中の表は `ProseTable` を使う（スクロールの案内とキーボード操作）
- スマホ：押す場所は 44px 以上、入力欄の文字は 16px。下の固定バーは「チャット・試算・電話・無料相談」。TOP ではヒーローを過ぎてから出す。メニューは `details` のアコーディオン

### 表示速度のために決めていること

実測の結果、次の3つを外すとスマホの Lighthouse が 90 点前後から 60 点台に落ちる。

1. **日本語の Web フォントは PC 幅（1024px 以上）だけ**、しかも最初の描画のあとに読み込む（`app/layout.tsx`）。スマホで読むと1ページで約 450KB のフォントを取りに行く。欧文・数字は `public/fonts/montserrat-latin.woff2`（基本ラテンのみ・約24KB）
2. **長いページの区画に `cv-block`（全幅の帯は `cv-auto`）** を付ける。画面に近づくまで中身を描画しない
3. **装飾アニメーションは無限に回さない**。動き続けるものが1つでもあると、Chrome は毎フレームのスタイル計算をメインスレッドで回し続ける

やってはいけないこと：**`app/layout.tsx` で `{children}` を `<Suspense>` で囲まない**。ハイドレーションは軽くなるが、静的生成した HTML で本文が `<main>` の外（`<div hidden>`）に回され、JS を実行しないクローラーから本文が見えなくなる。

## 画像の管理

- 配信する画像は `public/images/<用途>/*.webp`（hero / solar / battery / scene / icons / illustrations）、登録簿は `data/images.ts`（src / alt / width / height）。ページはこの登録簿のキーだけを参照する。
- TOP のヒーローは `components/sections/HomeHero.tsx`。全面の背景写真（`public/images/hero/`）にネイビーの幕を重ね、左に H1 と説明を置く。PC とスマホで切り抜きを変え、この1枚だけを先読みする。CTA は置かない
- 元画像（PNG）は `_photo-sources/`（Git管理外）に置き、`node scripts/prepare-images.mjs` で WebP に最適化して出力する。`icon-*` と `people-*` は白背景を透過にする。スタッフのポーズと蓄電池のイラストは `scripts/prepare-illustrations.mjs`
- 追加・差し替え：元PNGを `_photo-sources/` に入れ、`scripts/prepare-images.mjs` の MAP に1行追加 → スクリプト実行 → `data/images.ts` に登録 → ページで `images.<key>` を指定。
- 写真の alt は「〜のイメージ」とし、実在の場所・人物・施工実績を断定しない。例外は `public/images/partner/`（提携の施工店の現場の実写。写っている物をそのまま書く。施工事例の区画にだけ使う。上の「提携の施工店の写真」）。
- 横に並べるイラストは `w-auto` にしない（読み込み前の大きさが 0 になり、下の内容が動く）。幅を決めて縦横比は width/height 属性に任せる

## 短い文字の折り返し（見出し・ボタン・リンク・札・表の見出し）

Safari は `word-break: auto-phrase` に対応していないため、語の途中（「シミュレータ／ー」）で折れる。短い文字は次の部品で囲む。本文・出典の題名は囲まない。

- サーバー側の部品：`components/ui/Phrase.tsx`。区切りは `lib/phrases.ts`（Node に入っている辞書を使う）。語の途中で折れたら `KEEP` に語を足し、`npm run phrases:selftest` を通す
- 画面側の部品（`"use client"`）：`components/ui/Ph.tsx`。文節の境目に「|」を手で書く（辞書をブラウザに配らない）

- 表は、スマホで右の列が画面の外に隠れないようにする（2026-12-27。それまで「上限」「事前手続き」「受付状況」の列が隠れていた）。4列以上の表は `table-cards`（1行を1枚のカードに。列の名前は `lib/table-cards.ts` の `cardLabels` で渡し、`TableScroll` には `cards` を付ける）。記事の表（`ArticleBody`）は、4列以上なら自動でカードになる。本文の `ProseTable` は `cards` に列の名前を渡す。

## お問い合わせフォーム

必須は「お名前」と、連絡先（メールアドレスか電話番号のどちらか）の2か所だけ。ご相談内容の文章は、書かなくても送れる（2026-12-14 から）。ご住所のエリアとご相談の種類は選ぶだけ。町名・月の電気代・太陽光の有無・蓄電池の有無は、折りたたみの中の任意項目。
ご連絡の方法・時間帯と、現地調査の希望（「現地調査・見積もり」を選んだときだけ出る）も任意の選択肢（2026-12-25 から）。選択肢と、送信のあとの文は `lib/contact-options.ts` の1か所（他社見積もりの無料診断 /quote-check と共通）。電話の時間帯は、営業時間（`lib/site.ts` の `contact.hours`）を変えたら直す（`contact:selftest` が確かめる）。
`RESEND_API_KEY` を Vercel の環境変数（Production）に入れて再デプロイすると、Resend でメールを送る。未設定の間は、入力した内容を本文に入れたメールと電話番号を案内する（送信したふりはしない）。

- Resend のドメインは `solarshift.jp` を確認済み（2026-10-09）。送信元は、このドメインのアドレスでなければ送れない
- 送信先は `lib/site.ts` の連絡先メール。お客様がメールアドレスを書いたときは、返信先（Reply-To）にそのアドレスが入るので、届いたメールにそのまま返信できる
- キーは Resend の「API keys」で作る。権限は「Sending access」、ドメインは `solarshift.jp` に絞る
- 送信に失敗したときは、Vercel のログに `[contact] Resend での送信に失敗` と理由が出る
- 送れたときは、Vercel のログに `[contact] Resend が受け付けた <番号>` が出る。**受け付けた＝届いた、ではない**。届かないときは次の順に見る
  1. Resend の画面の「Emails」で、その番号のメールの状態（Delivered／Bounced と理由）を見る
  2. Delivered なのに見当たらないときは、送信先（Xserver）のウェブメールの迷惑メールフォルダを見る。メールソフトが POP の受信だと、迷惑メールに分けられたものは手元に届かない。Xserver の迷惑メールフィルタの許可リストに `solarshift.jp` を入れる
  3. 送信元 solarshift.jp の DNS（Vercel）に DMARC の TXT レコード（名前 `_dmarc`、値 `v=DMARC1; p=none;`）があるかを見る。Resend が届きやすさのために勧めている
- 担当者へのお知らせの下に「お電話で伺うこと（控え）」を付けている（相談の種類ごと。文は `lib/contact-mail.ts`）。お知らせに返信するとお客様に引用されて届くので、見られて困る言い方をしない
- 送り終わった画面（`components/sections/FormDone.tsx`）に、これからの流れ・あると話が早いもの・電話を出す。連絡の速さや、希望どおりの日時は約束しない

### 受付の確認のメール（お客様への自動返信。2026-12-25 から）

担当者へのお知らせが送れたあとに、メールアドレスを書いたお客様へ、受付の確認を1通送る（お問い合わせと、他社見積もりの無料診断。文は `lib/contact-mail.ts`、送る処理は `lib/receipt.ts`）。
入力されたアドレスに当サイトからメールが飛ぶ仕組みは、他人のアドレスを入れたいたずらに使われるおそれがあるため、2026-12-24 までは送っていなかった。次の歯止めを付けて、送ることにした。

- 書くのは決まった案内と、選択肢の値だけ。お名前・文章・町名・電話番号・アドレスは書かない（宣伝やいやがらせの文を、当サイトから送らせない）
- 担当者へのお知らせが送れたときだけ送る。同じアドレスには1時間に2通まで、同じ送信元（IP）からは1時間に5通まで。送信元が分からないときは送らない
- 返信先は `lib/site.ts` の連絡先メール。お客様は、確認のメールに返信して、写真や書類を送れる
- 送れなくても、お問い合わせは成功のまま（ログに `受付の確認を送れなかった` と残る）
- 止めるときは `lib/site.ts` の `contact.autoReply` を `false` にする（画面の「確認のメールをお送りします」も消える）。止めたら、プライバシーポリシーの文も直す

## 未確定で空欄にしている情報（lib/site.ts）

- 施工体制・施工会社・許認可・有資格者・メーカーの施工ID・保証・工事保険・導入後のサポート（`trust.*`）
- LINE（`contact.lineUrl`）
- 年末年始の休み。営業時間（`contact.hours` ＝ 9:00〜20:00）と定休日なし（`contact.businessDays`・`contact.openDays`）は記入済み（2026-10-05・06 に運営者から連絡）。電話番号の横に「（営業時間 9:00〜20:00・定休日なし）」と出て、LocalBusiness の `openingHoursSpecification` に毎日 9:00〜20:00 が出る。年末年始の休みは未確認なので、チャットに「年中無休」とは書かせない（`lib/chat/guard.ts`）
- 法人番号（`company.corporateNumber`）
- Googleビジネスプロフィール（`gbp.*`）。`gbp.embedUrl` にプロフィールの埋め込み用 URL を入れると、運営会社ページと葛飾区のエリアページに地図が出る（住所だけで埋め込むと建物名のカードが出るため、プロフィール登録までは地図を出さない）
- SNS（`social.*`）

空のままでも画面・構造化データには出ない。

電話番号（`contact.tel` / `contact.telDisplay`）・メール・所在地は記入済み。変えるときは `lib/site.ts` と `docs/VERIFIED_FACTS.md` の両方を直す。画面（CTA・固定バーの「電話」・メニュー・フッター・運営会社の地図）、構造化データ（`telephone` / `PostalAddress`）、チャットの案内、`/llms.txt` は `lib/site.ts` から自動で変わる。
