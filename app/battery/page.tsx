import { combination } from "@/data/subsidies/combination";
import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, formatDateJa } from "@/lib/seo";
import { subsidiesByEquipment, getSubsidy, subsidySources, KATSUSHIKA_SUBSIDY_LINK_LABEL, NATIONAL_NEXT_RATE, SUBSIDY_INFO_DATE } from "@/data/subsidies";
import { siteConfig } from "@/lib/site";
import { faqsByIds } from "@/data/faq";
import { simulate } from "@/lib/subsidy-calc";
import { ServiceLayout } from "@/components/sections/ServiceLayout";
import { worksWithEquipment } from "@/data/works";
import { images } from "@/data/images";
import { sources as verified } from "@/data/sources";
import { SourceNote } from "@/components/ui/SourceNote";
import { ProseTable } from "@/components/ui/ProseTable";
import { SubsidyExampleTable } from "@/components/subsidy/SubsidyExampleTable";
import { Phrase } from "@/components/ui/Phrase";

const PATH = "/battery";
const DESC =
  "葛飾区で家庭用蓄電池を設置するなら。容量（kWh）の選び方、全負荷型と特定負荷型、設置場所、葛飾区・東京都の補助金（2026年度）を整理しました。東京都の助成はSII登録機器が条件です。現地調査・お見積もりは無料。";

/**
 * 家庭用蓄電池のサービスページ。2026-12-14 から「葛飾区の家庭用蓄電池の設置」のページにした（施主の改善指示書 P0-2）。
 * 役割・種類など全国に共通する説明は短くし、詳しい説明はガイド（/guide/battery-how-to-choose など）へ送る。
 */
export const metadata: Metadata = buildMetadata({
  title: "葛飾区の家庭用蓄電池の設置｜容量の選び方・費用・補助金｜SOLAR SHIFT",
  description: DESC,
  path: PATH,
  keywords: ["葛飾区 蓄電池 設置", "葛飾区 蓄電池 設置業者", "葛飾区 蓄電池 補助金", "家庭用 蓄電池", "蓄電池 容量 決め方"],
  rawTitle: true,
});

export default function BatteryPage() {
  const subsidies = subsidiesByEquipment("battery");
  const kBattery = getSubsidy("katsushika-battery")!;
  const kAddon = getSubsidy("katsushika-solar-battery-addon")!;
  const tBattery = getSubsidy("tokyo-battery")!;
  const ex = simulate({ area: "katsushika", housing: "existing", solarKw: 0, batteryKwh: 7, v2h: false, hems: false });
  return (
    <ServiceLayout
      path={PATH}
      pageName="葛飾区の家庭用蓄電池の設置"
      description={DESC}
      crumbs={[
        { name: "ホーム", href: "/" },
        { name: "家庭用蓄電池", href: PATH },
      ]}
      eyebrow="家庭用蓄電池の設置"
      heroImage={images.batteryOutdoorWall}
      quickActions
      tip={{ title: "機種を決める前に", body: <>東京都の助成は、2026年10月1日以降の事前申込から<strong className="marker">SII登録機器</strong>に限られます。型番が登録済みかを先に確認しましょう。</>, image: images.poseIdea }}
      title={<>葛飾区の家庭用蓄電池の設置<span className="mt-1 block text-[0.62em] leading-[1.5] text-ink-2">昼の電気を夜に使い、停電に備える</span></>}
      lead="葛飾区で家庭用蓄電池を設置したい方へ。夜に使う電気の量と、停電のときに守りたいものを伺い、容量・負荷タイプ・設置場所の候補をご提案します。葛飾区と東京都の補助金は、制度ごとに分けて想定額をお伝えします。"
      conclusion="蓄電池は「夜に使う電気の量」と「停電時にどこまで備えたいか」で容量と種類を決めます。容量は製品によって異なり、全負荷型なら家全体、特定負荷型なら決めた回路だけを停電時に使えます。東京都の助成は10万円/kWh（DR不参加は原則上限120万円/戸）で、2026年10月1日以降の事前申込はSII登録機器に限られます。葛飾区は対象経費の1/4（上限20万円）です。"
      points={[
        "役割は2つ：昼に余った電気を夜に回す「平準化」と、停電時の「備え」",
        "容量は夜間の使用量・停電時の優先回路・太陽光の容量・EVの有無から決める",
        "全負荷型は家全体、特定負荷型は選んだ回路だけが停電時に使える",
        "太陽光と同時導入ならハイブリッド型でパワコンを1台に集約できる。後付けなら単機能型が選択肢",
        "東京都の助成はSII登録機器が条件（2026年10月以降の事前申込）。機種選定前に登録状況を確認する",
      ]}
      cost={{
        heading: "費用と補助金の目安（葛飾区・2026年度）",
        body: (
          <>
            <p>蓄電池の価格は、容量・負荷タイプ（全負荷／特定負荷）・方式（ハイブリッド／単機能）・工事の条件で大きく変わるため、このページでは金額の目安を出していません。価格を決める要素は<Link href="/guide/battery-cost">蓄電池の費用</Link>で解説しています。</p>
            {/* TODO: 要確認 — 蓄電池の価格の目安（容量別）は、出典のある数字か、SOLAR SHIFT の見積もりの目安をオーナーに確認してから足す */}
            <p>葛飾区で検討対象になる補助金は次のとおりです（{formatDateJa(kBattery.lastVerified)}時点の公式情報）。</p>
            <ProseTable label="蓄電池の補助金の目安">
              <thead>
                <tr>
                  <th>制度</th>
                  <th>金額</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>葛飾区 {kBattery.programName}（{kBattery.name}）</td>
                  <td>
                    {kBattery.amount}（{kBattery.maxAmount}）
                  </td>
                </tr>
                <tr>
                  <td>葛飾区 {kAddon.programName}（{kAddon.name}）</td>
                  <td>{kAddon.amount}</td>
                </tr>
                <tr>
                  <td>東京都（{tBattery.name}）</td>
                  <td>
                    {tBattery.amount}（{tBattery.maxAmount}）
                  </td>
                </tr>
              </tbody>
            </ProseTable>
            <SourceNote sources={subsidySources([kBattery, kAddon, tBattery])} className="mt-2" />
            <h3><Phrase>既存住宅に7kWhの蓄電池を設置した場合の想定助成額</Phrase></h3>
            <SubsidyExampleTable result={ex} label="既存住宅に蓄電池7kWhを設置した場合の想定助成額" />
            <p>補助金シミュレーターと同じ計算による概算です。葛飾区の蓄電池は対象経費の1/4のため、経費が決まる前の段階では上限額で示しています。区と都は併用できますが、補助金の合計は助成対象経費が上限のため、合算した金額は出していません。ご自宅の条件での試算は<Link href="/simulation">補助金シミュレーター</Link>へ。</p>
          </>
        ),
      }}
      sections={[
        {
          id: "katsushika",
          heading: "葛飾区で蓄電池を設置するときの注意点",
          image: images.houseDuskLights,
          body: (
            <>
              <p>葛飾区は荒川・中川・江戸川・新中川に囲まれ、区の半分近くが海抜ゼロメートル地帯です。蓄電池やパワーコンディショナは電気機器のため、設置場所はハザードマップの浸水想定を踏まえ、設置高さや屋内設置も含めて検討します。考え方は<Link href="/guide/blackout">停電時の太陽光・蓄電池</Link>と<Link href="/area/katsushika">葛飾区の太陽光発電・蓄電池</Link>で解説しています。</p>
              <p>
                葛飾区の「{kBattery.programName}」では、蓄電池は<strong>{kBattery.amount}（{kBattery.maxAmount}）</strong>、太陽光発電と併設する場合は併設加算（{kAddon.amount}）があります。すでにある太陽光に蓄電池を足す場合も対象です（{formatDateJa(SUBSIDY_INFO_DATE)}時点の公式情報）。区の助成は工事着工の4週間前までの事前協議が原則のため、機種を決めたら着工日から逆算して申請を組み込みます。詳しくは<Link href="/subsidy/katsushika">{KATSUSHIKA_SUBSIDY_LINK_LABEL}</Link>をご覧ください。
              </p>
              <p>東京都の助成とは、制度も窓口も別です。{combination.short}</p>
            </>
          ),
        },
        {
          id: "capacity",
          heading: "容量（kWh）の決め方",
          image: images.batCharge,
          body: (
            <>
              <p>容量は次の4つから考えます。</p>
              <ol>
                <li><strong>夜間に使う電気の量</strong>：夕方から翌朝までの使用量が、日常的にためておきたい量の目安</li>
                <li><strong>停電時の優先回路</strong>：冷蔵庫・照明・通信・医療機器など、止めたくないものと必要な時間</li>
                <li><strong>太陽光の容量</strong>：昼にためられる量は太陽光の発電量で決まる</li>
                <li><strong>EV・オール電化の有無</strong>：使用量が多い家は大きめ、V2Hがある家はEVのバッテリーも使える</li>
              </ol>
              <p>容量の選択肢は製品によって異なります。東京都の助成（10万円/kWh）は助成対象経費が上限になるため、容量と費用のバランスを見て決めます。考え方は<Link href="/guide/battery-how-to-choose">蓄電池の選び方</Link>で詳しく解説しています。オール電化の家については<Link href="/guide/all-electric">オール電化に蓄電池は必要？</Link>で整理しています。</p>
            </>
          ),
        },
        {
          id: "type",
          heading: "全負荷と特定負荷、ハイブリッドと単機能",
          image: images.batteryPowerconOutdoor,
          body: (
            <>
              <p><strong>全負荷型</strong>は停電時に家全体の回路へ、<strong>特定負荷型</strong>はあらかじめ決めた回路だけへ電気を送ります。<strong>ハイブリッド型</strong>は太陽光と蓄電池のパワーコンディショナが1台で、太陽光と同時に入れる場合に向きます。既設の太陽光に後付けする場合は、蓄電池専用のパワーコンディショナを足す<strong>単機能型</strong>が選択肢です。</p>
              <p>既に太陽光がある家は、パワーコンディショナの交換時期と蓄電池の導入を合わせると、機器をハイブリッド型にまとめられることがあります。違いの詳細は<Link href="/guide/battery-how-to-choose">蓄電池の選び方</Link>へ。</p>
            </>
          ),
        },
        {
          id: "place",
          heading: "設置場所と環境",
          image: images.batTemperature,
          body: (
            <>
              <p>蓄電池には屋外設置型と屋内設置型があり、重量・サイズ・動作温度の条件が機種ごとに異なります。設置場所は次の点を確認します。</p>
              <ul>
                <li>直射日光・高温・塩害を避けられるか</li>
                <li>基礎の施工スペースと搬入経路が確保できるか</li>
                <li>水害リスクのある地域では、浸水想定深に対して設置高さを確保できるか</li>
                <li>分電盤からの配線距離</li>
              </ul>
              <p>
                東京都の火災予防条例では、10kWh以下の蓄電池設備は規制の対象外です。10kWhを超え20kWh以下でも国の基準（告示）に適合するものは対象外で、消防への届出が必要になるのは20kWhを超えるものです。容量の大きい機種や増設を考えるときは、施工業者と所轄の消防署に確かめます。
              </p>
              <SourceNote sources={[verified.tfdBatteryFireCode]} className="mt-2" />
              <p>敷地の広さや隣の建物との距離は家ごとに違うため、現地調査で設置場所の候補を一緒に確認します。</p>
            </>
          ),
        },
        {
          id: "sii",
          heading: "東京都の助成はSII登録機器が条件に",
          image: images.iconGClipboardHouse,
          body: (
            <>
              <p>東京都の蓄電池助成では、<strong>2026年10月1日以降に事前申込をする場合、助成対象機器はSII（環境共創イニシアチブ）が登録している機器に限られます</strong>。検討中の型番が登録されているか、機種選定の段階で確認することが大切です。</p>
              <p>助成は10万円/kWhで、DR実証に参加しない場合は原則上限120万円/戸、助成対象経費（税抜）が上限です。詳細は<Link href="/subsidy/tokyo">東京都の補助金ページ</Link>をご覧ください。</p>
            </>
          ),
        },
        {
          id: "role",
          heading: "蓄電池の2つの役割",
          image: images.batteryIndoor,
          body: (
            <>
              <p>1つは、昼に余った太陽光の電気をためて夜に使う<strong>平準化</strong>です。2026年度のFITは5年目以降の売電単価が8.3円/kWhに下がるため、売るより使うほうが有利な時期が来ます。もう1つは、停電のときに冷蔵庫・照明・通信機器などを動かす<strong>備え</strong>です。太陽光と組み合わせれば、日中に充電しながら使えます。</p>
              <p>付けるかどうかの判断の目安は<Link href="/guide/battery-merit-demerit">蓄電池のメリット・デメリット</Link>、停電時に使える範囲は<Link href="/guide/blackout">停電時の備え</Link>で解説しています。</p>
            </>
          ),
        },
      ]}
      subsidies={subsidies}
      subsidyNote={
        <p>
          国のDR家庭用蓄電池事業は2026年5月29日に受付終了しています（受付状況は変わるため公式サイトで要確認）。2027年度は、補助率{NATIONAL_NEXT_RATE}の事業が国の予算案に入っています。契約・発注は交付決定の後になるため、
          <Link href="/subsidy/national#next-2027" className="font-bold text-navy-600 underline underline-offset-4">
            いま進めるか、発表を待つか
          </Link>
          を、契約の前に確かめてください。
        </p>
      }
      faq={faqsByIds(["battery-capacity", "battery-set", "cost-battery", "subsidy-tokyo-battery-sii"])}
      related={[
        { href: "/solar-battery", label: "太陽光＋蓄電池", description: "同時導入の利点と併設加算" },
        { href: "/subsidy/tokyo", label: "東京都の補助金", description: "10万円/kWhの条件とSII登録要件" },
        { href: "/guide/battery-cost", label: "蓄電池の費用", description: "価格を決める要素と助成の考え方" },
        { href: "/guide/battery-how-to-choose", label: "蓄電池の選び方", description: "容量・負荷タイプ・方式の違い" },
        { href: "/products/battery", label: "蓄電池の比べ方", description: "容量・出力・負荷タイプの見方" },
        { href: "/guide/blackout", label: "停電時の備え", description: "停電のときに使える範囲と、自立運転" },
        { href: "/guide/battery-merit-demerit", label: "蓄電池のメリット・デメリット", description: "付けるか迷ったときの判断の目安" },
        { href: "/guide/renewable-energy-surcharge", label: "再エネ賦課金", description: "買う電気1kWhごとの負担。ためて使うと減る" },
      ]}
      works={{ label: "蓄電池", items: worksWithEquipment({ battery: true }, siteConfig.primaryArea.name) }}
      relatedCategories={["battery", "tokyo-subsidy"]}
      cta={{
        title: "夜に使う電気の量から、必要な容量を一緒に考えます。",
        body: "電気の使い方と停電時に守りたいものを伺い、容量・負荷タイプ・設置場所の候補をご提案します。SII登録機器かどうかも確認します。相談・見積もりは無料です。",
      }}
    />
  );
}
