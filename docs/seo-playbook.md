# SEO の運用手順（毎週・毎月・年度の切り替え）

このサイトの方針：**ページや記事を増やして強くするのではなく、既存のページを、一次情報と検索のデータで強くする。**
町名ページ・内容を変えていない更新日の書き換え・Review 系の構造化データは使わない。

最終確認：2026-11-04

## 1. 道具

| コマンド | 何をするか |
| --- | --- |
| `npm run seo:audit` | ビルド後の全 URL の監査（title・description・H1・canonical・重複・孤立・TOP からのクリック数・パンくず・FAQ の使い回し・誇大表現・情報の鮮度・構造化データ）。先に `VERCEL_ENV=production npm run build` |
| `npm run seo:audit -- --table` | URL ごとの一覧（主キーワード・優先度・まとまり・TOP からのクリック数・被リンク・更新日） |
| `npm run seo:opportunities` | Search Console の CSV から、伸びしろ・取り合い・クリック率・受け持ちの無いクエリを出す（`data/seo/search-console/README.md`） |
| `npm run blog:audit -- --prune` | ブログ記事の手入れの判定（KEEP／UPDATE／MERGE）。消す・止めるは人が決める |
| `npm run freshness` | 一次情報を確かめてからの日数（補助金30日・FIT と賦課金90日・そのほかの出典180日）と、補助金の掲載期限。`npm run dev` の前にも出る |
| `npm run facts:audit` | 固定ページの数字が、事実シート（`docs/VERIFIED_FACTS.md`）の出典つきの節にあるか |
| `npm run links:check` / `npm run links:external` | 内部リンク切れ／公式ページへのリンク切れ（外部は毎週月曜に自動） |

見直しの日数は `lib/freshness.ts` の `FRESHNESS_DAYS` で変えられる。

## 2. 毎週（30分）

1. `npm run freshness` を見る。期限を過ぎた制度があれば、公式ページを開いて確かめる
   - 変わっていない：`data/subsidies/*.ts` の `lastVerified`（または `data/fit.ts` などの確認日）だけを進め、`data/subsidies/changelog.ts` に「公式情報の再確認」を1行足す。**最終更新日（`updatedAt`）は進めない**
   - 変わった：数字を `docs/VERIFIED_FACTS.md` に出典つきで書いてから、`data/subsidies` を直す。ページの `updatedAt` を進め、更新履歴に「制度の変更」または「掲載の更新」を足す
2. 外部リンクの点検（GitHub Actions の「外部リンクの点検（出典の公式ページ）」、毎週月曜）が赤なら、行き先を公式の新しい URL に差し替える
3. ブログの自動投稿（2026-12-07 から Vercel Cron。GitHub Actions の「毎日のブログ記事を生成」は使っていない）が止まっていないかを見る。実行の記録（Vercel Blob の `blog/runs/<日付>/`）で、記事が出なかった日の理由と、題材を足す回（`-topics-`）の結果を確かめる。品質ゲートで落ちたのなら、そのままでよい（1回の実行で題材を替えて最大3回まで書き直し、どれも通らなければ出さない）。見方は README の「ブログ自動投稿」

## 3. 毎月（2時間）

1. Search Console の「検索パフォーマンス」を過去3か月で CSV に出し、`data/seo/search-console/` に置いて `npm run seo:opportunities` を回す
2. 上から順に、**受け持ちのページ**を直す（新しいページは作らない）
   - 伸びしろ（4〜20位）：受け持ちのページの title・最初の答え・見出し・足りない一次情報
   - 取り合い：受け持ちではないページの title・見出しからその語を外し、受け持ちのページへ文脈のリンクを張る。統合（301）は最後の手段
   - クリック率：title と description が、そのクエリの答えを先に示しているか
   - 受け持ちの無いクエリ：既存のページで答えられるなら、そのページに足して `data/seo/keyword-map.ts` の関連キーワードに入れる
3. `npm run blog:audit -- --prune` で UPDATE の記事を直す。MERGE が出たら、2本を読み比べて、人が統合を決める
4. `docs/seo-search-console.md` の「ページ（インデックス作成）」の項目を見る

## 4. 新しいページを作る条件

次の5つを**すべて**満たすときだけ作る。1つでも欠けたら、既存のページを直す。

- A. はっきりした検索意図がある（Search Console のクエリ、または公式の制度の名前）
- B. 既存のページでは満たせない（受け持ちのページに足すと、そのページの主題がぼやける）
- C. 一次情報にもとづく、ほかでは読めない内容を出せる
- D. 本文からリンクを張れる親のページがある（TOP から3クリック以内）
- E. その検索意図に答えきれるだけの内容がある（文字数ではなく、答え・一次情報・構造・更新の管理で判断）

作ったら、`data/seo/keyword-map.ts` に受け持ちを足す（主キーワードが重なると `npm run seo:check` が落とす）。

## 5. 年度の切り替え（令和9年度＝2027年度の制度が出たとき）

URL は作り直さない。`/subsidy/katsushika`・`/subsidy/tokyo`・`/subsidy/national` を、新しい年度の柱として使い続ける。

**気づき方**：`.github/workflows/subsidy-watch.yml`（`npm run subsidies:watch`）が週2回（月・木 9:50）、葛飾区と東京都の公式ページを読む。東京都の `/r9/` のページの公開、葛飾区の一覧への令和9年度の案内、金額の表記の変化、受付の終了、葛飾区のページの更新日の変化のどれかで失敗し、GitHub からメールが届く。届いたら下の手順で直す（直したら、`scripts/subsidy-watch.ts` の `EXPECTED_UPDATED` も新しい更新日にする）。

画面の「○月○日時点」は、すべて `data/subsidies` の `SUBSIDY_INFO_DATE`（葛飾区と東京都の制度の `lastVerified` のうち最も古い日）から出る。確認日を手で書いた値は置かない（2026-12-15 まで `lib/site.ts` の `subsidyInfoDate` があり、「11月4日時点」と「12月14日」が混ざっていた）。

1. 公式の新しい年度の案内・手引き・要綱を開いて確かめる（出ていないうちは、何も変えない。予想の数字は書かない）
2. `docs/VERIFIED_FACTS.md` に新しい年度の節を、出典つきで足す（前の年度の節は残す）
3. `data/subsidies/*.ts` を新しい年度の内容にする（`fiscalYear`・金額・`applicationStart`・`applicationEnd`・`preApplicationDays`・`officialPdfUrl`・`validUntil`・`lastVerified`）。`data/sources.ts` の出典も新しい資料にする
4. 本文の説明・FAQ・title・description を、新しい内容に合わせて読み直す。**title の年度だけを変えて、古い数字を残さない**。`/subsidy/katsushika` の title には西暦（2026）と和暦（令和8年度）の両方が入っている（2026-12-14 から。検索候補に「葛飾区 太陽光 補助金 令和8年度」がある）。両方を直す。`seo:audit` は、どちらが古くても注意を出す
5. ページの `updatedAt`（`lib/routes.ts`）を進める
6. `data/subsidies/changelog.ts` に「制度の変更」（新しい年度の受付開始など）を足す。前の年度の行は消さない
7. `npm run facts:audit`・`npm run blog:audit -- --prune`（古い年度に触れている記事が UPDATE に出る）・`npm run seo:audit` を回す

## 6. 計測（KPI）

記事の本数は KPI にしない。

| KPI | どこで見るか | いま |
| --- | --- | --- |
| 指名ではない検索からのクリック | Search Console（クエリから SOLAR SHIFT・サイプレスを除く） | 見られる |
| 表示回数 | Search Console | 見られる |
| 10位以内・3位以内のキーワードの数 | Search Console の CSV（`seo:opportunities` の元データ） | 見られる |
| 問い合わせの件数 | GA4 のキーイベント `generate_lead`（フォームの送信が成功したときだけ）、Resend の送信記録、Vercel のログ（`[contact] Resend が受け付けた`） | 見られる |
| 電話のタップ | GA4 のキーイベント `contact_tel`（`link_location` で押した場所、`link_page`・`service` で押したページが分かる。値の一覧は `docs/analytics.md`） | 見られる（2026-11-16 から。`link_page`・`service` は 2026-12-14 から） |
| 検索からの問い合わせ | GA4（集客の「Organic Search」× キーイベント） | 見られる（2026-11-16 から） |
| シミュレーターの利用 | GA4 の `simulation_start`・`simulation_complete`・`simulation_to_contact`（`docs/analytics.md`）。`simulation_complete` はキーイベントの候補 | 見られる（2026-12-14 から） |

GA4 は 2026-11-16 に入れた。測定 ID は環境変数 `NEXT_PUBLIC_GA_ID`（Vercel の Production だけ）。本番の URL が決まっているビルドだけタグを出す（`lib/seo.ts` の `gaMeasurementId`）。送るのはイベントの名前と、押した場所・ページのパス・相談の種類（選択肢）だけで、入力された内容は送らない（`lib/analytics.ts`）。イベントとパラメータの一覧、オーナーが管理画面ですることは `docs/analytics.md`。

## 7. 使わない手法

- 町名・駅名だけを差し替えたページ、同じ構成の地域ページの量産
- 内容を変えていないのに、更新日・`lastmod` を進める
- 掲載許可の無い口コミ、Review・AggregateRating の構造化データ
- ページに無い内容の構造化データ（FAQ を大量に作るなど）
- 隠しテキスト、キーワードの詰め込み、リンクの購入
- 「絶対お得」「必ず元が取れる」「電気代0円」「必ず補助金」「地域No.1」「最安」「施工実績○件」など、根拠の無い言い切り（`npm run seo:audit` が本文を見ている）
- 見積もりの金額が無いところでの、区と都の補助金の合算額の表示（合計は助成対象経費が上限で、見積もりの金額で変わる。金額を入れてもらう試算と、施主が出した料金のモデルだけは、上限を当てた計算で補助金を引いた額を出す。2026-12-15 の指示書）
- llms.txt などを、順位の施策として扱う（置いてあるのは補助的なもの）

## 8. 表示の速さで気をつけること（2026-11-18 に計測して分かったこと）

スマホの Lighthouse で点を下げていたのは、スクリプトではなく「スタイルとレイアウトの計算」だった。

- **動いているアニメーションが1つでもあると、Chrome は毎フレーム、メインスレッドで描画処理を回し続ける**（画面に入ったかの判定・スタイル計算）。装飾の動き（`animate-*`・吹き出しの入れ替え・`.shine` など）は、読み込みの3秒後から動かす（`html[data-anim-ready]`。`components/layout/RevealObserver.tsx`）。新しい飾りを足すときも、クラス名に `animate-` を付ければこの仕組みに乗る
- **`visibility`・`background-position`・`width` などをアニメーションしない**。動かすのは `transform` と `opacity` だけ（ヒーローの吹き出しは、`visibility` を動かしていたのを `transform` だけに直した）
- **最初の画面に入らない区画には `cv-auto`（`content-visibility: auto`）を付ける**。全ページ共通の、最後の相談の区画（`CtaSection`）にも付けている。付けると、最初のレイアウトの時間が約4割減った
- **濃い色の背景の区画（フッターなど）には `cv-auto`・`cv-block` を付けない**。描画を後回しにしている間、axe と Lighthouse は背景を白と見なすので、白い文字をすべて「コントラスト不足」と報告する（フッターに付けたら、全ページで40件出た）
- **後回しにする区画の仮の高さは、実際より大きめにする**（`globals.css` の `.cv-auto`・`.cv-block`。2026-11-18 に全ページの区画を実測し、スマホ幅は 1200px（表のある区画は 1500px）、PC 幅は 800px（同 1100px）にした）。仮の高さが実際より小さいと、中身が次の区画に重なっていると見なされ、リンクの文字が次の区画の表の見出し（緑）に乗っている、などの誤った報告が出る。区画を足したら、サイトマップの全ページを axe にかけて確かめる
- puppeteer でクリックを試すときは、`scrollIntoView({ behavior: "instant" })` で移動し、描画が落ち着いてから押す。このサイトはなめらかにスクロールするので、そのまま押すと、移動の途中で別の場所（ヘッダーの電話など）を押してしまう
- GA4 の gtag.js は、最初の操作か読み込みの8秒後に読む（`lib/ga-snippet.ts`）。読み込みの直後に実行すると、Lighthouse が5点ほど下がった
- 測り方：手元の Lighthouse で、同じ URL を3〜5回測って中央値を比べる（PageSpeed Insights の鍵なし API は、1日の上限にすぐ当たる）。何が重いかは、puppeteer で CPU を4倍遅くして動きを記録し、`Layout`・`UpdateLayoutTree` の時間と回数を見る
