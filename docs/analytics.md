# 計測（GA4）の決まり

SOLAR SHIFT の GA4 で、何をどう数えているかの一覧です。コードを変えたら、この表も直します。

- 測定 ID は環境変数 `NEXT_PUBLIC_GA_ID`（Vercel の Production だけ）。本番の URL が決まっているビルドだけタグを出す（`lib/seo.ts` の `gaMeasurementId`）。
- タグの読み込み方は `lib/ga-snippet.ts`。最初の操作か、読み込みから8秒後に gtag.js を読む。それより前のイベントは溜まっていて、読み込んだときに送られる。
- イベントを送る関数は `lib/analytics.ts` の `track`。**送るのは、イベントの名前・選択肢の値・押した場所・ページのパスだけ。** お名前・電話番号・メールアドレス・住所・相談内容・入力した金額は送らない。

## 1. イベントの一覧

| イベント | いつ送るか | パラメータ | 送っている場所 |
| --- | --- | --- | --- |
| `page_view` | ページを開いたとき（2ページ目からは GA4 の拡張計測） | `page_location`・`page_title` | `lib/ga-snippet.ts` |
| `contact_tel` | 電話番号のリンク（`tel:`）を押したとき | `link_location`・`link_page`・`service` | `components/analytics/ContactEvents.tsx` |
| `contact_line` | LINE のリンクを押したとき（いまはリンクが無い） | `link_location`・`link_page`・`service` | 同上 |
| `form_start` | お問い合わせフォームの入力欄に、初めて触れたとき（ページを開いている間に1回）。`form_type` は `contact`。他社見積もりの無料診断（/quote-check）のフォームでは `quote_check` | `form_type`・`link_page`・`link_location`・`service` | `components/sections/ContactForm.tsx`・`components/sections/QuoteCheckForm.tsx` |
| `generate_lead` | フォームの送信が成功したとき（1回）。`form_type` は上と同じ。`quote_check` の `topic` は「他社見積もりの無料診断」で固定。見積書のファイルの情報（件数・名前・大きさ）は送らない | `form_type`・`topic`・`link_page`・`link_location`・`service` | 同上 |
| `simulation_start` | 補助金シミュレーターの条件を、初めて変えたとき（1回。「条件をリセット」だけでは送らない） | `area`・`housing` | `components/subsidy/SubsidyCalculator.tsx` |
| `simulation_complete` | 条件を変えたあと、結果の棒グラフが画面に出た状態で 1.2 秒たったとき（1回） | `equipment`・`area`・`housing` | 同上 |
| `simulation_to_contact` | シミュレーターの結果の「この金額で見積もりを依頼する」を押したとき | `equipment`・`area`・`housing`・`timing`（2026-12-25 から） | 同上 |
| `payback_start` | 回収年数の試算（/guide/solar-payback）の入力欄を、初めて変えたとき（1回。「入力をリセット」だけでは送らない） | なし | `components/guide/PaybackCalculator.tsx` |
| `payback_complete` | 設置費用と容量が入って結果のカードが画面に出た状態で、1.2 秒たったとき（1回） | `outcome` | 同上 |

### `link_page` について（指示書の `page_path`）

指示書では `page_path` という名前でしたが、**`page_path` は gtag の予約語**で、送るとイベントのパラメータ（`ep.page_path`）ではなく `dp`（ページのパス）という別の項目に変わります。これでは GA4 のカスタムディメンションに登録できず、レポート上のページのパスを入口のページで上書きするおそれもあるため、**`link_page`（リンクを押したページのパス）** という名前で送っています（2026-12-14 に、手元で送信の中身を受け止めて確かめました）。

### フォームのイベントの `link_page` について

`form_start` と `generate_lead` は、いつもお問い合わせページ（/contact）で起きます。そこで、この2つの `link_page`・`link_location`・`service` には「**お問い合わせページへのリンクを押したページと、そのページのどこで押したか**」を入れています（入口）。

- リンクを押したときに、`sessionStorage`（そのタブの中だけ・閉じると消える）にパスと場所の名前だけを覚えます（`lib/analytics.ts` の `rememberContactEntry`）。
- 30分より前に押したリンクや、お問い合わせページに直接来た場合は、`link_page=/contact`・`link_location=direct`・`service=contact` です。
- 他社見積もりの無料診断（/quote-check）も同じです。/quote-check へのリンクを押したときに入口を覚え、直接来た場合は `link_page=/quote-check`・`link_location=direct`・`service=quote-check` です。

`contact_tel` の `link_page` は、電話番号を押したページそのものです。

## 2. パラメータの値

### `link_location`（押した場所）

いちばん近い `data-ga-location` の値です。無ければ `body`。

| 値 | 場所 |
| --- | --- |
| `header` | ヘッダー |
| `mobile_menu` | スマホのメニュー |
| `hero` | 最初の画面の入口。サービスページの見出しの下（対応エリア・電話・相談・試算のボタン）と、TOP のヒーロー直下の3つの入口（試算・施工事例・無料の現地調査）。TOP のヒーローの中には CTA を置かない |
| `cta` | ページ下の「無料相談」の帯（`components/sections/CtaSection.tsx`） |
| `sticky` | スマホの画面下に固定したバー（試算・電話・無料相談）。**2026-12-14 までは `floating_dock`** |
| `footer` | フッター |
| `simulation_result` | シミュレーターの結果の「この金額で見積もりを依頼する」 |
| `cost` | 費用の節のすぐ下の「無料で見積もりを依頼する」と電話（太陽光・蓄電池・太陽光＋蓄電池のページの費用の表の下、費用のガイド2本。`components/sections/CostQuoteCta.tsx`）。2026-12-14 から |
| `subsidy` | 補助金のページの途中の「無料で見積もりを依頼する」と電話（/subsidy/katsushika の申請の流れの下、/subsidy/tokyo の蓄電池の想定額の下。部品は `cost` と同じ `CostQuoteCta`）。2026-12-14 から |
| `article` | ブログ記事の途中（3つ目の大見出しの前）の「無料で相談・見積もり」「補助金を試算する」（`components/blog/ArticleInlineCta.tsx`。大見出しが2つ以下の記事には出ない）。2026-12-14 から |
| `price_model` | TOP の「4つの導入モデル」の「このモデルで無料見積もり」と、その下の試算・見積もりの診断への入口（`components/sections/PriceModels.tsx`）。2026-12-15 から |
| `quote_check` | 他社見積もりの無料診断のページ（/quote-check）のフォームの列 |
| `area_page` | 地域ページの会社情報の電話番号 |
| `company_page` | 運営会社のページの電話番号 |
| `contact_page` | お問い合わせページの電話番号（右の列と、スマホだけフォームの上の1行） |
| `contact_form` | お問い合わせフォームの送信後の案内 |
| `chat` | チャットの中 |
| `body` | 上のどれにも入らない、本文の中のリンク |
| `direct` | （フォームのイベントだけ）入口が分からない・直接来た |

### `service`（ページの種類）

パスだけから決めます（`lib/analytics.ts` の `serviceOf`）。

| 値 | ページ |
| --- | --- |
| `top` | / |
| `solar` | /solar |
| `battery` | /battery |
| `solar-battery` | /solar-battery |
| `v2h`・`hems` | /v2h・/hems |
| `simulation` | /simulation |
| `subsidy` | /subsidy から始まるページ |
| `area` | /area から始まるページ |
| `works` | /works から始まるページ |
| `guide` | /guide から始まるページ |
| `blog` | /blog から始まるページ |
| `products` | /products から始まるページ |
| `contact` | /contact |
| `quote-check` | /quote-check（他社見積もりの無料診断） |
| `other` | それ以外 |

### 回収年数の試算の値

| パラメータ | 値 |
| --- | --- |
| `outcome` | `within`（計算する年数のうちに回収できる計算）・`beyond`（回収できない計算）。入力した金額・容量・年数そのものは送らない |

### `topic`（ご相談の種類。`generate_lead` だけ）

フォームの選択肢の文字をそのまま送る：補助金について・太陽光発電について・蓄電池について・太陽光＋蓄電池について・V2H・HEMSについて・現地調査・見積もり・他社の見積もりについて相談したい・その他。

お問い合わせページの URL に `?topic=` が付いていると、その種類を先に選んでおく（お客様は選び直せる）。

| URL | 先に選ぶ種類 | どこのボタンか（`lib/cta.ts`） |
| --- | --- | --- |
| `/contact?topic=estimate` | 現地調査・見積もり | 費用のガイド2本・施工事例の帯 |
| `/contact?topic=subsidy` | 補助金について | （いまは使っていない） |
| `/contact?topic=quote-review` | 他社の見積もりについて相談したい | 地域ページ（/area/…）の帯の2つ目のボタン |

`?topic=` が無いときは、入口のページに合わせて選ぶ（2026-12-14 からのしくみ）。補助金シミュレーターから来たとき（`from=simulation`）は、それがいちばん先。

### シミュレーターの値

| パラメータ | 値 |
| --- | --- |
| `equipment` | `solar`・`battery`・`solar-battery`・`none` に、V2H・HEMS を `+` でつなぐ（例：`solar-battery+v2h`） |
| `area` | `katsushika`（葛飾区）・`tokyo-other`（葛飾区以外の東京都） |
| `housing` | `existing`（既存住宅）・`new`（新築住宅） |
| `timing` | 工事を始めたい時期。`this_fy`（区の申込期間の終わりの月まで）・`next_fy`（その後）・`undecided`（未定）。選んだ月そのものは送らない |

## 3. キーイベント

| イベント | 状態 |
| --- | --- |
| `contact_tel`・`contact_line`・`generate_lead` | 管理画面で登録済み（2026-11-16） |
| `simulation_complete` | **候補**。試算の結果まで見た人の数。問い合わせの手前の行動として、キーイベントにする候補です（オーナーの作業 4） |
| `payback_complete` | キーイベントにしない。回収年数の試算まで見た人の数を、問い合わせとの関係で見るために使う |

`form_start`・`simulation_start`・`payback_start` は、途中で離れた人を見るためのイベントで、キーイベントにはしません。

## 4. オーナーが GA4 の管理画面ですること

管理画面のメニューの名前は、GA4 の更新で変わることがあります。見つからないときは、管理画面の検索で探してください。

1. **社内のアクセスを除く**：管理 →（データストリーム）→ タグ設定 →「内部トラフィックの定義」で、事務所の IP アドレスを登録する。そのあと、管理 → データフィルタの「Internal Traffic」を「テスト」で確かめてから「有効」にする。
2. **Search Console とリンクする**：管理 → サービスとのリンク →「Search Console のリンク」で、`https://www.solarshift.jp/` のプロパティを選ぶ。
3. **データの保持期間を 14 か月にする**：管理 → データの収集と修正 →「データの保持」で、イベントデータの保持を「14 か月」にする（初めは 2 か月）。
4. **`simulation_complete` をキーイベントにする**：本番で一度でも届いたあと、管理 → イベントで `simulation_complete` を「キーイベントとしてマーク」する。
5. **カスタムディメンションを登録する**：レポートでパラメータの値を見るために、管理 → カスタム定義で、イベントスコープのカスタムディメンションとして `link_location`・`link_page`・`service`・`topic`・`form_type`・`equipment`・`area`・`housing`・`outcome`・`timing` を登録する（登録した日より前のデータには付かない）。
6. **拡張計測の「フォームの操作」をオフにする**：管理 →（データストリーム）→ 拡張計測機能の設定で「フォームの操作」をオフにする。このサイトは `form_start` を自分で送っているため、オンのままだと GA4 が自動で送る `form_start`（`form_id` などが付く）と二重に数えます。オンのままにする場合は、レポートで `form_type` = `contact` に絞ってください（サイトが送るものだけに付きます）。

## 5. 確かめ方

- 手元：`NEXT_PUBLIC_GA_ID=G-LOCALTEST1` でビルドし、ブラウザの開発ツールで `dataLayer` を見る。イベントの名前とパラメータが順に入る。
- 送信の中身：開発ツールのネットワークで `/g/collect` を見る。パラメータは `ep.link_location`・`ep.link_page` のように `ep.` が付いて届く（`ep.` が付かない名前は、gtag が別の意味に使っている予約語）。
- 本番：GA4 のリアルタイム、または DebugView。
- **本番のフォームから試しに送らない**（オーナーに本物のメールが届く）。フォームの確認は、手元で `/api/contact` を差し替えて行う。
- 電話のタップは、スマホの実機で確かめる。

## 6. 変更の記録

| 日付 | 変更 |
| --- | --- |
| 2026-11-16 | GA4 を入れた。`contact_tel`・`generate_lead` |
| 2026-12-14 | `contact_tel` に `link_page`・`service` を足した（指示書の `page_path` は gtag の予約語のため、この名前にした）。`form_start`・`simulation_start`・`simulation_complete`・`simulation_to_contact` を足した。`generate_lead` に入口（`link_page`・`link_location`・`service`）を足した。スマホの固定バーの `link_location` を `floating_dock` から `sticky` に変えた |
| 2026-12-14（午後） | `link_location` に `cost`・`subsidy`・`article` を足した。フォームの「ご相談内容」を任意にした（必須はお名前と連絡先だけ）。入口のページに合わせて「ご相談の種類」を先に選ぶので、`generate_lead` の `topic` は、お客様が選び直さなければ入口に合わせた値になる（太陽光・蓄電池・太陽光＋蓄電池・V2H／HEMS のページ → その機器、`cost` → 現地調査・見積もり） |
| 2026-12-15 | `payback_start`・`payback_complete`（回収年数の試算。`outcome` は回収できる計算かどうかだけ）を足した。お問い合わせページの `?topic=`（`estimate`・`subsidy`・`quote-review`）で「ご相談の種類」を先に選ぶようにし、種類に「他社の見積もりについて相談したい」を足した。ページの種類に合わせて帯のボタンの文言を変えた（`lib/cta.ts`。`link_location` は `cta` のまま） |
| 2026-12-15（2回目） | 外からの入口の UTM の値を決めた（7節）。サイトが送るイベントは変えていない |
| 2026-12-15（3回目） | 補助金シミュレーターで、「条件をリセット」を押しただけでも `simulation_start` が送られ、結果が見えれば `simulation_complete` も送られていたのを直した（回収年数の試算と同じく、リセットだけでは送らない） |
| 2026-12-15（4回目） | 他社見積もりの無料診断（/quote-check）を足した。`form_start`・`generate_lead` の `form_type` に `quote_check`、`link_location` に `price_model`・`quote_check`、`service` に `quote-check` を足した。/quote-check へのリンクも入口として覚える |

## 7. 外からの入口の UTM

GBP・チラシ・SNS など、サイトの外に置く URL に付ける値（2026-12-15 に決めた）。

- すべて小文字。サイトの中のリンクには付けない（GA4 の参照元が途中で書き換わり、最初の入口が分からなくなる）。
- canonical は UTM の無い URL を指すので、検索の評価は割れない。
- お客様の名前・住所・電話番号を入れない（チラシの配り先を分けるときも、地区の名前まで）。
- Google の口コミを書くページへの QR・リンクには付けない（Google のページのため）。
- 新しい入口を作ったら、この表に足す。

| 入口 | URL | 値 |
| --- | --- | --- |
| GBP のウェブサイトの欄 | `https://www.solarshift.jp/?utm_source=google&utm_medium=organic&utm_campaign=gbp_website` | 既定のチャネルは Organic Search のまま。キャンペーンで分ける |
| GBP の予約・問い合わせのリンク | `https://www.solarshift.jp/contact?utm_source=google&utm_medium=organic&utm_campaign=gbp_booking` | 同上 |
| GBP の投稿のボタン | `https://www.solarshift.jp/<ページ>?utm_source=google&utm_medium=organic&utm_campaign=gbp_post&utm_content=<投稿の日付 YYYYMMDD>` | 投稿ごとに `utm_content` を日付にする |
| チラシの QR コード | `https://www.solarshift.jp/?utm_source=flyer&utm_medium=qr&utm_campaign=<年_月_地区>` | 例 `2027_01_kameari`。既定のチャネルでは Unassigned になることがあるので、参照元／メディア／キャンペーンで見る |
| 提携先（工務店・不動産会社など） | `https://www.solarshift.jp/?utm_source=<提携先の略称>&utm_medium=referral&utm_campaign=partner` | Referral |
| Instagram のプロフィール | `https://www.solarshift.jp/?utm_source=instagram&utm_medium=social&utm_campaign=profile` | Organic Social |
| YouTube の概要欄 | `https://www.solarshift.jp/?utm_source=youtube&utm_medium=social&utm_campaign=shorts` | Organic Social |
| 施工後のお礼のカード（サイトへの QR） | `https://www.solarshift.jp/?utm_source=thanks_card&utm_medium=qr&utm_campaign=after_install` | ― |
| 紹介のカード（既存のお客様からの紹介） | `https://www.solarshift.jp/?utm_source=referral_card&utm_medium=qr&utm_campaign=customer_referral` | ― |
| 補助金の相談会の QR コード | `https://www.solarshift.jp/?utm_source=seminar&utm_medium=qr&utm_campaign=<年_月>` | ― |
| 工事の前後の近隣への案内 | `https://www.solarshift.jp/?utm_source=neighbor_letter&utm_medium=qr&utm_campaign=install_notice` | ― |
| Meta 広告（出稿する場合だけ。承認のあと） | `https://www.solarshift.jp/simulation?utm_source=facebook&utm_medium=paid_social&utm_campaign=<訴求>` | Paid Social（参照元は、GA4 の SNS の一覧にある `facebook` にする。Instagram に出る広告も同じ値） |
