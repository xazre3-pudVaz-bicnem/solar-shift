import { sources as verified } from "@/data/sources";
import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, formatDateJa } from "@/lib/seo";
import { fit } from "@/data/fit";
import { subsidiesByEquipment, getSubsidy, subsidySources, KATSUSHIKA_SUBSIDY_LINK_LABEL } from "@/data/subsidies";
import { faqsByIds } from "@/data/faq";
import { simulate } from "@/lib/subsidy-calc";
import { ServiceLayout } from "@/components/sections/ServiceLayout";
import { worksWithEquipment } from "@/data/works";
import { siteConfig } from "@/lib/site";
import { images } from "@/data/images";
import { FitStepChart } from "@/components/sections/FitStepChart";
import { ProseTable } from "@/components/ui/ProseTable";
import { SourceNote } from "@/components/ui/SourceNote";
import { SubsidyExampleTable } from "@/components/subsidy/SubsidyExampleTable";
import { Phrase } from "@/components/ui/Phrase";

const PATH = "/solar";
const DESC =
  "葛飾区で住宅用の太陽光発電を設置するなら。費用の目安、葛飾区・東京都の補助金（2026年度）、容量の決め方、屋根の条件を整理しました。葛飾区全域と周辺の区に対応し、現地調査・お見積もりは無料です。";

/**
 * 太陽光発電のサービスページ。2026-12-14 から「葛飾区の太陽光発電の設置」のページにした（施主の改善指示書 P0-2）。
 * 仕組み・FIT など全国に共通する説明は短くし、詳しい説明はガイドへ送る。
 */
export const metadata: Metadata = buildMetadata({
  title: "葛飾区の太陽光発電の設置｜費用・補助金・容量の決め方｜SOLAR SHIFT",
  description: DESC,
  path: PATH,
  keywords: ["葛飾区 太陽光 設置", "葛飾区 太陽光発電 設置", "葛飾区 太陽光 設置業者", "葛飾区 太陽光 費用", "葛飾区 太陽光 補助金", "太陽光 容量 決め方"],
  rawTitle: true,
});

export default function SolarPage() {
  const subsidies = subsidiesByEquipment("solar").filter((s) => s.area !== "national");
  const kSolar = getSubsidy("katsushika-solar")!;
  const tExisting = getSubsidy("tokyo-solar-existing")!;
  const tNew = getSubsidy("tokyo-solar-new")!;
  const ex = simulate({ area: "katsushika", housing: "existing", solarKw: 5, batteryKwh: 0, v2h: false, hems: false });
  return (
    <ServiceLayout
      path={PATH}
      pageName="葛飾区の太陽光発電の設置"
      description={DESC}
      crumbs={[
        { name: "ホーム", href: "/" },
        { name: "太陽光発電", href: PATH },
      ]}
      eyebrow="太陽光発電の設置"
      heroImage={images.houseRoofSkyWide}
      quickActions
      tip={{ title: "容量の決め方", body: <>容量は「<strong className="marker">屋根に載る枚数・電気の使用量・補助金の上限</strong>」の3つから決めます。大きければ得、とは限りません。</>, image: images.poseIdea }}
      title={<>葛飾区の太陽光発電の設置<span className="block text-[0.7em] text-ink-2">屋根でつくった電気を、まず自宅で使う</span></>}
      lead="葛飾区で住宅用の太陽光発電を設置したい方へ。屋根の向き・影・築年数を現地で確かめ、載せられる容量の候補と、葛飾区・東京都の補助金の想定額を制度ごとに分けてお伝えします。発電した電気は自宅で使い、余った分を売るのが、2026年度以降の基本の考え方です。"
      conclusion="住宅用太陽光発電は「自家消費が主、売電が従」で考えます。2026年度のFIT制度は最初の4年間が24円/kWh、5〜10年目が8.3円/kWhと前半に手厚い設定で、葛飾区では区の助成（6万円/kW・上限30万円）と東京都の助成（既存住宅3.75kW超は12万円/kW）が検討対象です。導入の可否は屋根の向き・面積・影・築年数で決まるため、現地調査が出発点になります。"
      points={[
        "発電した電気は自宅で使うのが最も効果が大きく、余剰分を売電する",
        "屋根の向き・勾配・面積・材質・周囲の影で、載せられる容量と発電の期待値が変わる",
        "容量は「屋根に載る枚数」「電気の使用量」「補助金の上限」の3つから決める",
        "葛飾区の助成は着工4週間前までの事前協議が原則。契約前にスケジュールを確認する",
      ]}
      cost={{
        heading: "費用と補助金の目安（葛飾区・2026年度）",
        body: (
          <>
            <p>費用は、容量・屋根の形・足場の要否で変わります。全国の平均と、葛飾区で検討対象になる補助金は次のとおりです（補助金は{formatDateJa(kSolar.lastVerified)}時点の公式情報）。</p>
            <ProseTable label="太陽光発電の費用と補助金の目安">
              <thead>
                <tr>
                  <th>項目</th>
                  <th>金額</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>システム費用（全国の平均。2025年・10kW未満の新築設置）</td>
                  <td>平均28.9万円/kW（中央値29.4万円/kW）</td>
                </tr>
                <tr>
                  <td>葛飾区 {kSolar.programName}（{kSolar.name}）</td>
                  <td>
                    {kSolar.amount}（{kSolar.maxAmount}）
                  </td>
                </tr>
                <tr>
                  <td>東京都（{tExisting.name}）</td>
                  <td>
                    {tExisting.amount}（{tExisting.maxAmount}）
                  </td>
                </tr>
                <tr>
                  <td>東京都（{tNew.name}）</td>
                  <td>
                    {tNew.amount}（{tNew.maxAmount}）
                  </td>
                </tr>
              </tbody>
            </ProseTable>
            <SourceNote sources={[verified.jpeaCost, ...subsidySources([kSolar, tExisting, tNew])]} className="mt-2" />
            <p>システム費用は、太陽光発電協会が経済産業省の資料をもとに紹介している全国の平均で、SOLAR SHIFT の見積もり額ではありません。既存の住宅では、屋根の状態や足場の条件によって変わります。</p>
            <h3><Phrase>既存住宅に5kWを載せた場合の想定助成額</Phrase></h3>
            <SubsidyExampleTable result={ex} label="既存住宅に太陽光5kWを載せた場合の想定助成額" />
            <p>補助金シミュレーターと同じ計算による概算です。区と都は併用できますが、補助金の合計は助成対象経費が上限のため、このページでは区と都の金額を合算していません。見積もりの金額によって、受け取れる合計は変わります。</p>
            {/* TODO: 要確認 — SOLAR SHIFT の見積もりの目安（容量別の価格帯）と、補助金を差し引いた「実質負担の例」は、オーナーの確認のあとに足す（区と都を合算しない決まりとの関係も確認する） */}
            <p>
              費用の内訳と見積もりの比べ方は<Link href="/guide/solar-cost">太陽光発電の費用</Link>、ご自宅の条件での試算は<Link href="/simulation">補助金シミュレーター</Link>をご覧ください。
            </p>
          </>
        ),
      }}
      sections={[
        {
          id: "katsushika",
          heading: "葛飾区で太陽光発電を設置するときの注意点",
          image: images.katsushikaStreetSunset,
          body: (
            <>
              <p>葛飾区には、立石・四つ木・堀切地域のように、木造の建物が密集する地域として東京都の計画で「整備地域」に指定されている地域があります（葛飾区公式サイト）。隣の建物との距離が近い敷地では、影の影響を現地で確認し、屋根の形に合わせて配置を決めます。</p>
              <p>また、区の半分近くが海抜ゼロメートル地帯で水害リスクがあります。パワーコンディショナや蓄電池の設置場所は、ハザードマップの浸水想定を踏まえて検討します。停電時の備えとしての考え方は<Link href="/guide/blackout">停電時の太陽光・蓄電池</Link>で解説しています。</p>
              <p>区の助成は工事着工4週間前までの事前協議が原則です。契約から着工までの期間に申請を組み込む必要があるため、<Link href="/flow">導入までの流れ</Link>をご確認ください。</p>
            </>
          ),
        },
        {
          id: "roof",
          heading: "向いている家、確認が必要な家",
          image: images.roofPanelsFront,
          body: (
            <>
              <h3><Phrase>向いている条件</Phrase></h3>
              <ul>
                <li>南向きを中心に、東西にも面がある屋根（片流れ・切妻）</li>
                <li>隣家や電柱・樹木の影が少ない</li>
                <li>屋根材と下地の状態が良く、当面の葺き替え予定がない</li>
                <li>日中に電気を使う人がいる、または蓄電池・エコキュートで昼の電気を活かせる</li>
              </ul>
              <h3><Phrase>現地での確認が特に必要な条件</Phrase></h3>
              <ul>
                <li>北向きの面しか空いていない、寄棟で面が小さく分かれている</li>
                <li>隣家との距離が近く、時間帯によって影がかかる（葛飾区の住宅地では珍しくありません）</li>
                <li>築年数が経っていて屋根材・下地の補修が必要になる可能性がある</li>
                <li>陸屋根（東京都には架台設置・防水工事の追加助成メニューがあります）</li>
              </ul>
              <p>屋根条件の見方は<Link href="/guide/roof-conditions">太陽光に向く屋根の条件</Link>で詳しく解説しています。</p>
            </>
          ),
        },
        {
          id: "capacity",
          heading: "太陽光パネルの容量（kW）はどう決める？",
          image: images.iconClipboardHouse,
          body: (
            <>
              <p>屋根に載せる太陽光パネル（ソーラーパネル）の容量は、次の3つを突き合わせて決めます。</p>
              <ol>
                <li><strong>屋根に載る枚数</strong>：面積・形状・設置基準で物理的な上限が決まる</li>
                <li><strong>電気の使用量と時間帯</strong>：昼に使う量が多いほど大きめの容量が活きる</li>
                <li><strong>補助金の区分と上限</strong>：葛飾区は6万円/kWで上限30万円（5kWで上限）。東京都の既存住宅は3.75kWを境に単価が15万円→12万円に変わる</li>
              </ol>
              <p>「大きければ得」ではなく、使い切れる容量と制度の区分を見て決めるのが基本です。</p>
            </>
          ),
        },
        {
          id: "fit",
          heading: "売電の考え方：2026年度のFIT価格",
          figure: <FitStepChart />,
          body: (
            <>
              <p>住宅用（10kW未満）の余剰電力の買取価格は、2026年度は<strong>最初の4年間が24円/kWh、5〜10年目が8.3円/kWh</strong>です（経済産業省の公表資料、{formatDateJa(fit.lastVerified)}時点）。5年目以降は売るより使うほうが有利になるため、<strong>自家消費を増やす設計</strong>が基本です。</p>
              <p>仕組みは<Link href="/guide/selling-electricity">売電とFIT価格のガイド</Link>、10年後の選択肢は<Link href="/guide/post-fit">卒FIT後の選択肢</Link>で解説しています。</p>
            </>
          ),
        },
        {
          id: "how",
          heading: "太陽光発電の仕組みと、長く使うための備え",
          image: images.panelsCloseupSky,
          body: (
            <>
              <p>屋根のパネルで発電した直流の電気を、<strong>パワーコンディショナ</strong>で家庭用の交流に変えて使います。使い切れなかった分は電力会社へ売り、夜間など発電が足りないときは買います。蓄電池を組み合わせると、昼に余った電気を夜に回せます（<Link href="/solar-battery">太陽光＋蓄電池</Link>）。</p>
              <p>太陽光発電協会（JPEA）によると、太陽電池モジュールの耐用年数は20年以上、パワーコンディショナは10〜15年といわれています。交換の費用は長期の維持費として見込みます。詳しくは<Link href="/guide/solar-lifespan">太陽光パネルの寿命</Link>と<Link href="/guide/maintenance">メンテナンス</Link>のガイドへ。</p>
            </>
          ),
        },
      ]}
      subsidies={subsidies}
      subsidyNote={<p>葛飾区の住宅では、区と東京都の両方の制度が検討対象になります。併用できますが、補助金の合計は助成対象経費が上限です。</p>}
      faq={faqsByIds(["solar-roof", "cost-payback", "solar-lifespan", "solar-blackout"])}
      sources={[
        verified.jpeaCost,
        verified.jpeaLifespan,
        verified.katsushikaSeibi,
        { name: "経済産業省「再生可能エネルギーのFIT制度・FIP制度における2026年度以降の買取価格等と2026年度の賦課金単価を設定します」", url: "https://www.meti.go.jp/press/2025/03/20260319004/20260319004.html", verifiedAt: "2026-10-01" },
      ]}
      related={[
        { href: "/solar-battery", label: "太陽光＋蓄電池", description: "つくった電気をためて使う組み合わせ" },
        { href: "/subsidy/katsushika", label: KATSUSHIKA_SUBSIDY_LINK_LABEL, description: "かつしかエコ助成金の金額・条件・申請" },
        { href: "/guide/solar-merit-demerit", label: "メリット・デメリット", description: "導入前に両面から確認" },
        { href: "/products/solar", label: "太陽光パネルの比べ方", description: "比べる項目と、取扱メーカー" },
        { href: "/area/katsushika", label: "葛飾区の太陽光・蓄電池業者", description: "区内の対応エリアと、相談の進め方" },
        { href: "/guide/solar-cost", label: "太陽光発電の費用", description: "内訳と補助金を差し引いた考え方" },
        { href: "/guide/zero-yen-solar", label: "0円ソーラーと購入の違い", description: "リース・PPAの仕組みと、区の助成の扱い" },
        { href: "/guide/solar-safety", label: "火災・台風・水害のリスク", description: "東京都のQ&Aにもとづく備えと火災保険" },
      ]}
      works={{ label: "太陽光発電", items: worksWithEquipment({ solar: true }, siteConfig.primaryArea.name) }}
      relatedCategories={["solar", "katsushika-subsidy"]}
      cta={{
        title: "わが家の屋根に、何kW載るのか。現地調査から始めます。",
        body: "屋根の向き・影・築年数を確認し、容量の候補と葛飾区・東京都の想定助成額を整理してお伝えします。現地調査・お見積もりは無料です。",
      }}
    />
  );
}
