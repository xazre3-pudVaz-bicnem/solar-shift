import { sources as verified } from "@/data/sources";
import { ProseTable } from "@/components/ui/ProseTable";
import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata } from "@/lib/seo";
import { getGuide } from "@/data/guides";
import { getSubsidy, KATSUSHIKA_SUBSIDY_LINK_LABEL } from "@/data/subsidies";
import { GuideArticle } from "@/components/sections/GuideArticle";
import { SourceNote } from "@/components/ui/SourceNote";
import { Phrase } from "@/components/ui/Phrase";

const entry = getGuide("post-fit")!;

const FIT_SOURCE = {
  name: "経済産業省「再生可能エネルギーのFIT制度・FIP制度 2026年度の調達価格等」（2026年3月19日公表）",
  url: "https://www.meti.go.jp/press/2025/03/20260319004/20260319004.html",
  verifiedAt: "2026-10-01",
};

export const metadata: Metadata = buildMetadata({
  title: "卒FIT後はどうする？売電継続・蓄電池・V2Hの選択肢",
  description:
    "卒FIT後はどうする？FIT期間（住宅用10年）が終わると、買取単価は各小売電気事業者が独自に設定する価格に変わります。売電継続・蓄電池・V2H・エコキュートの昼間沸き上げという4つの選択肢を、電気の使い方別に整理します。",
  path: entry.path,
  keywords: ["卒FIT どうする", "卒FIT 蓄電池", "卒FIT 売電 継続", "FIT 終了後 選択肢"],
  type: "article",
  modifiedTime: entry.updatedAt,
});

export default function Page() {
  const kBattery = getSubsidy("katsushika-battery")!;

  return (
    <GuideArticle
      entry={entry}
      conclusion="住宅用太陽光のFIT調達期間は10年で、終了後（卒FIT）の買取単価は各小売電気事業者が独自に設定します。太陽光発電協会は、買取期間が終わったあとは、売電より自宅で使うほうが経済メリットが出る場合がある、と説明しています。「売る」から「使う」への切り替えが、検討の出発点です。選択肢は、売電を続ける・蓄電池を入れる・V2Hを入れる・エコキュートの昼間沸き上げで使い切る、の4つ。昼間の在宅状況と初期費用の余裕で決まります。"
      points={[
        "卒FIT後の単価は各小売電気事業者が独自に設定。具体額は事業者ごとに異なる",
        "何もしなくても売電は続くが、単価が下がるため自家消費の価値が相対的に上がる",
        "選択肢は「売電継続」「蓄電池」「V2H」「エコキュート昼間沸き上げ」の4つ。組み合わせも可能",
        "パワーコンディショナの耐用年数は10〜15年といわれる（太陽光発電協会）。卒FITと時期が重なる場合は、同時に考えると工事が1回で済む",
        "蓄電池・V2Hは葛飾区・東京都の助成の対象になり得る",
      ]}
      sections={[
        {
          id: "what-happens",
          heading: "卒FITで何が変わるか",
          body: (
            <>
              <p>住宅用太陽光発電（10kW未満）のFIT調達期間は10年です。設置から10年が経つと、国が定めた固定価格での買取は終了します。これが「卒FIT」です。</p>
              <p>卒FIT後も、電気が売れなくなるわけではありません。余った電気は引き続き小売電気事業者に売ることができます。ただし単価は国が決めるのではなく、各小売電気事業者が独自に設定します。単価も条件も、事業者によって違います。太陽光発電協会は、電力会社の買取メニューを比べて契約することを勧めています。</p>
              <p>変わるのは単価だけで、太陽光パネルは発電を続けます。つまり卒FIT後は「売る価値が下がり、使う価値が相対的に上がる」状態になります。この変化に合わせて、電気の使い方を組み替えるのが卒FIT対策の本質です。FIT制度の仕組みは<Link href="/guide/selling-electricity">売電の仕組みと2026年度の買取価格</Link>で解説しています。</p>
              <SourceNote sources={[FIT_SOURCE, verified.jpeaSellUser]} className="mt-2" />
            </>
          ),
        },
        {
          id: "options",
          heading: "4つの選択肢",
          body: (
            <>
              <p>卒FIT後の選択肢は、大きく次の4つです。組み合わせることもできます。</p>
              <ProseTable cards={["内容", "初期費用", "向いている家"]}>
                <thead>
                  <tr>
                    <th>選択肢</th>
                    <th>内容</th>
                    <th>初期費用</th>
                    <th><Phrase>向いているご家庭</Phrase></th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>売電継続</td>
                    <td>小売電気事業者を選んで余剰を売り続ける</td>
                    <td>不要</td>
                    <td>昼間の在宅が多く余剰が少ない</td>
                  </tr>
                  <tr>
                    <td>蓄電池</td>
                    <td>昼の余剰を貯めて夜に使う</td>
                    <td>必要</td>
                    <td>夜間の電気使用が多い、停電にも備えたい</td>
                  </tr>
                  <tr>
                    <td>V2H</td>
                    <td>電気自動車に貯めて家で使う</td>
                    <td>必要</td>
                    <td>EV・PHVを所有または購入予定</td>
                  </tr>
                  <tr>
                    <td>エコキュート昼間沸き上げ</td>
                    <td>給湯の沸き上げを昼間に移して余剰を使う</td>
                    <td>設定変更のみ、または機器更新</td>
                    <td>オール電化、エコキュートが設置済み</td>
                  </tr>
                </tbody>
              </ProseTable>
              <p>初期費用をかけずにできるのは「売電継続」と「エコキュートの設定変更」です。蓄電池とV2Hは機器の導入が必要ですが、停電対策という別の価値も得られます。</p>
            </>
          ),
        },
        {
          id: "detail",
          heading: "選択肢ごとの向き不向き",
          body: (
            <>
              <h3><Phrase>売電継続</Phrase></h3>
              <p>最も手間がかからない選択肢です。契約中の電力会社から卒FIT後の買取条件の案内が届くので、他の小売電気事業者の条件と比べて選びます。単価だけでなく、電気の購入プランとセットでの条件も確認します。昼間に在宅していて余剰が少ないご家庭では、これで十分なこともあります。</p>
              <h3><Phrase>蓄電池</Phrase></h3>
              <p>昼の余剰を貯めて夕方から夜に使うことで、買う電気を減らせます。夜間の電気使用が多いご家庭ほど効果が出やすく、停電時の備えにもなります。容量は夜間に使う電気の量と余剰の量から決めます。詳しくは<Link href="/battery">家庭用蓄電池のページ</Link>をご覧ください。</p>
              <h3><Phrase>V2H</Phrase></h3>
              <p>電気自動車やプラグインハイブリッド車をお持ちなら、車の電池を家庭用の蓄電池として使えます。車の電池は容量が大きいため、貯められる量は家庭用蓄電池より多くなります。ただし車が外出中は使えないため、昼間に車が家にあるかどうかが判断の分かれ目です。詳しくは<Link href="/v2h">V2Hのページ</Link>をご覧ください。</p>
              <h3><Phrase>エコキュートの昼間沸き上げ</Phrase></h3>
              <p>エコキュートは通常、夜間の電気で湯を沸かす設定になっています。これを昼間に変更すると、太陽光の余剰で湯を沸かせます。機種によっては設定変更だけで対応でき、初期費用をかけずに自家消費を増やせます。古い機種では対応していないことがあるため、取扱説明書やメーカーに確認します。</p>
            </>
          ),
        },
        {
          id: "pcs",
          heading: "パワーコンディショナの交換時期と重ねて考える",
          body: (
            <>
              <p>卒FITと同じ時期に訪れやすいのが、パワーコンディショナの交換です。パワコンの耐用年数は10〜15年といわれ（太陽光発電協会）、設置から10年の卒FITとほぼ重なります。</p>
              <p>この時期に蓄電池の導入を検討するなら、パワーコンディショナを蓄電池と一体のハイブリッド型に交換する方法があります。パワコン交換と蓄電池導入を1回の工事にまとめられ、機器も1台で済みます。パワコンの交換を単独で行ってから後で蓄電池を足すより、全体の負担を抑えやすい進め方です。</p>
              <p>逆に、パワコンを数年前に交換したばかりなら、既存機器を活かせる単機能型の蓄電池が候補になります。設置年を確認してから構成を決めてください。</p>
            </>
          ),
        },
        {
          id: "steps",
          heading: "卒FITの1年前から始める準備",
          body: (
            <>
              <p>卒FITは設置から10年後と時期が分かっているため、前もって準備できます。</p>
              <ol>
                <li><strong>卒FITの時期を確認する</strong>：売電開始日から10年。電力会社からの通知や検針票で確認できます。</li>
                <li><strong>電気の使い方を把握する</strong>：直近1年の購入量と売電量、昼夜の使い方の傾向。</li>
                <li><strong>パワーコンディショナの設置年を確認する</strong>：交換時期と重ねるかどうかを判断します。</li>
                <li><strong>選択肢を比較する</strong>：売電継続の条件、蓄電池・V2Hの見積もり、エコキュートの設定変更の可否。</li>
                <li><strong>助成の申請時期を逆算する</strong>：葛飾区の助成は着工4週間前までの事前協議が原則必要です。</li>
              </ol>
              <p>蓄電池やV2Hは、葛飾区の{kBattery.programName}や東京都の助成の対象になり得ます。制度の内容は<Link href="/subsidy/katsushika">{KATSUSHIKA_SUBSIDY_LINK_LABEL}</Link>でご確認ください。SOLAR SHIFT では、卒FITを控えたご家庭の電気の使い方を伺い、何もしない場合も含めた選択肢を並べてご説明します。</p>
            </>
          ),
        },
      ]}
      faq={[
        {
          q: "卒FIT後、何もしないとどうなりますか？",
          a: "売電は続きますが、単価は小売電気事業者が独自に設定する価格に変わります。太陽光発電協会は、売電より自宅で使うほうが経済メリットが出る場合がある、と説明しています。電気を使う家事を、発電している昼間に行うだけでも、自家消費は増えます。",
        },
        {
          q: "卒FIT後の売電単価はいくらですか？",
          a: "各小売電気事業者が独自に設定するため、一律の金額はありません。契約中の電力会社からの案内と、他の事業者の条件を比べて選びます。購入プランとセットの条件も確認してください。",
        },
        {
          q: "卒FITと同時に蓄電池を入れるメリットは何ですか？",
          a: "パワーコンディショナの交換時期と重なる場合は、ハイブリッド型へ交換すれば工事を1回にまとめられます。余剰を夜に使えるようになり、停電時の備えにもなります。",
        },
      ]}
      sources={[
        FIT_SOURCE,
        verified.jpeaLifespan,
        verified.jpeaSellUser,
        { name: kBattery.sourceName, url: kBattery.sourceUrl, verifiedAt: kBattery.lastVerified },
      ]}
      relatedCategories={["fit", "battery"]}
      withSubsidyDisclaimer
      cta={{
        title: "卒FITの前に、「何もしない」も含めて比べます。",
        body: "電気の使い方とパワーコンディショナの設置年を伺い、売電継続・蓄電池・V2H・昼間沸き上げの4つを並べてご説明します。現地調査・見積もりは無料です。",
      }}
    />
  );
}
