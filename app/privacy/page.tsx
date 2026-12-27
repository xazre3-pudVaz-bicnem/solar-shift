import type { Metadata } from "next";
import { buildMetadata, gaMeasurementId } from "@/lib/seo";
import { routeUpdatedAt } from "@/lib/routes";
import { siteConfig, contactEmail, addressWithPostal, companyMapEmbedUrl } from "@/lib/site";
import { Container } from "@/components/ui/Container";
import { PageHeader } from "@/components/ui/PageHeader";
import { LastUpdated } from "@/components/ui/LastUpdated";
import { Phrase } from "@/components/ui/Phrase";

const PATH = "/privacy";

export const metadata: Metadata = buildMetadata({
  title: "プライバシーポリシー",
  description: `${siteConfig.name}（運営：${siteConfig.company.name}）における個人情報の取り扱いについて。取得する情報、利用目的、第三者提供、アクセス解析（Google アナリティクス）、チャット（自動応答）での入力内容の扱い、安全管理、開示請求、お問い合わせ窓口。`,
  path: PATH,
});

export default function PrivacyPage() {
  const email = contactEmail();
  const ga = Boolean(gaMeasurementId());
  return (
    <>
      <PageHeader
        crumbs={[
          { name: "ホーム", href: "/" },
          { name: "プライバシーポリシー", href: PATH },
        ]}
        title="プライバシーポリシー"
        lead={`${siteConfig.company.name}（以下「当社」）は、当社が運営する「${siteConfig.name}」のWebサイト（以下「当サイト」）において取得する個人情報を、以下の方針に基づいて取り扱います。`}
      >
        <LastUpdated updatedAt={routeUpdatedAt(PATH)} showSupervisor={false} className="mt-5" />
      </PageHeader>
      <Container size="prose" className="prose-ss py-10 sm:py-14">
        <h2><Phrase>1. 事業者の名称・所在地</Phrase></h2>
        <p>{siteConfig.company.name}（{siteConfig.company.representativeTitle} {siteConfig.company.representative}）<br />{addressWithPostal()}</p>

        <h2><Phrase>2. 取得する情報</Phrase></h2>
        <p>当サイトでは、お問い合わせフォームの送信時に、お名前、ご連絡先（メールアドレス・電話番号のどちらか、または両方）、ご住所のエリア、ご相談の種類を取得します。ご相談内容、ご連絡の方法・時間帯、現地調査の希望の曜日・時間帯、町名、月の電気代、太陽光発電・蓄電池の有無は、ご記入・ご選択いただいた場合に取得します（任意）。他社見積もりの無料診断のフォームでは、お名前、ご連絡先、ご住所のエリアに加えて、お送りいただいた見積書の画像・PDF と、契約の状況・ご連絡の方法・時間帯・特に見てほしい点（任意）を取得します。チャット（自動応答）に入力された内容の扱いは、下記「8. チャット（自動応答）について」をご覧ください。また、サイトの利用状況を把握するため、アクセス解析ツールによりCookieや閲覧履歴等の情報を取得する場合があります。</p>

        <h3 id="quote-files"><Phrase>見積書のファイルの取り扱い</Phrase></h3>
        <ul>
          <li>お送りいただいた見積書の画像・PDF は、当サイトのサーバーには保存せず、担当者へのメールに添付して届けます。メールの送信には、外部のメール配信サービスを利用しています。</li>
          <li>写真は、送信の前にお使いの端末の中で縮小し、撮影場所などの付帯情報（Exif）を取り除きます。PDF は、そのままの形で送られます。</li>
          <li>見積書は、診断と、そのご連絡のためにのみ使います。お名前・ご住所の部分は、隠して送っていただいても構いません。</li>
          <li>お送りいただいたファイルの削除を希望される場合は、下記「10. お問い合わせ窓口」までご連絡ください。</li>
        </ul>

        <h2><Phrase>3. 利用目的</Phrase></h2>
        <ul>
          <li>お問い合わせへの回答、現地調査・お見積もりのご連絡</li>
          <li>お問い合わせ・診断のご依頼を受け付けたことをお知らせするメールの送信（ご入力のメールアドレスへの自動送信。外部のメール配信サービスを利用しています）</li>
          <li>サービスの提供、契約の履行、アフターサポート</li>
          <li>補助金の申請サポートに必要な書類の準備（お客様の同意のもと）</li>
          <li>当サイトの改善、利用状況の分析</li>
          <li>法令に基づく対応</li>
        </ul>

        <h2><Phrase>4. 第三者への提供</Phrase></h2>
        <p>当社は、次の場合を除き、取得した個人情報を第三者に提供しません。</p>
        <ul>
          <li>ご本人の同意がある場合</li>
          <li>補助金申請・工事の実施に必要な範囲で、お客様の同意のもと施工・申請の協力事業者へ提供する場合</li>
          <li>法令に基づく場合</li>
        </ul>

        <h2><Phrase>5. 業務委託</Phrase></h2>
        <p>当社は、利用目的の達成に必要な範囲で、個人情報の取り扱いを外部に委託することがあります。その場合、委託先に対して必要かつ適切な監督を行います。</p>

        <h2><Phrase>6. 安全管理</Phrase></h2>
        <p>当社は、個人情報の漏えい、滅失またはき損の防止のため、必要かつ適切な安全管理措置を講じます。</p>

        <h2 id="analytics"><Phrase>7. Cookie・アクセス解析（Google アナリティクス）</Phrase></h2>
        {ga ? (
          <>
            <p>当サイトでは、利用状況を把握して改善するため、Google LLC が提供するアクセス解析ツール「Google アナリティクス」を利用しています。Google アナリティクスは Cookie を利用して、次の情報を Google LLC へ送信します。</p>
            <ul>
              <li>閲覧したページの URL、閲覧の日時、どのページ・サイトから来たか</li>
              <li>お使いの端末・ブラウザの種類、おおよその地域</li>
              <li>Cookie に記録される識別子</li>
              <li>お電話のリンクを押したこと（押した場所）、お問い合わせフォーム・他社見積もりの無料診断のフォームの送信が完了したこと（ご相談の種類の選択肢）</li>
            </ul>
            <p>お問い合わせフォームに入力された内容（お名前・電話番号・メールアドレス・ご住所・ご相談内容）と、お送りいただいた見積書のファイルは、Google アナリティクスには送信しません。取得した情報は、アクセス状況の分析と当サイトの改善に使います。Google アナリティクスのデータの保持期間は14か月に設定しています。</p>
            <p>
              送信された情報は、
              <a href="https://policies.google.com/privacy?hl=ja" target="_blank" rel="noopener noreferrer">
                Google のプライバシーポリシー
              </a>
              に基づいて取り扱われます。Google が情報をどのように集めて使うかは、「
              <a href="https://policies.google.com/technologies/partner-sites?hl=ja" target="_blank" rel="noopener noreferrer">
                Google のサービスを使用するサイトやアプリから収集した情報の Google による使用
              </a>
              」をご覧ください。収集を止めたい場合は、ブラウザの設定で Cookie を無効にするか、Google が提供する
              <a href="https://tools.google.com/dlpage/gaoptout?hl=ja" target="_blank" rel="noopener noreferrer">
                Google アナリティクス オプトアウト アドオン
              </a>
              をご利用ください。
            </p>
          </>
        ) : (
          <p>当サイトでは、利用状況の把握のためにアクセス解析ツールを使用する場合があります。これらのツールはCookieを利用して情報を収集しますが、個人を特定する情報は含まれません。ブラウザの設定によりCookieを無効にすることができます。</p>
        )}
        {companyMapEmbedUrl() && (
          <p>運営会社のページでは、所在地を示すために Google マップ（Google LLC が提供する地図サービス）を利用しています。地図を表示すると、Google が Cookie などを利用して閲覧に関する情報を取得する場合があります。取得された情報は、Google のプライバシーポリシーに基づいて取り扱われます。</p>
        )}

        <h2><Phrase>8. チャット（自動応答）について</Phrase></h2>
        <p>当サイトのチャットは、入力された質問に自動で回答する機能です。担当者が対応するものではありません。</p>
        <ul>
          <li>入力された質問と直前のやり取りは、回答を作成するために当サイトのサーバーへ送信されます。AIによる回答を行う場合は、回答の生成に利用している米国 Anthropic 社のAIサービス（Claude）へ送信され、同社の利用規約・プライバシーポリシーに基づいて取り扱われます。</li>
          <li>当社は、チャットに入力された内容を記録・保存していません。やり取りの表示は、お使いのブラウザの中（そのタブを閉じるまで）にのみ保持されます。</li>
          <li>短時間に大量の送信が行われることを防ぐため、接続元のIPアドレスを一時的に参照します。</li>
          <li>チャットには、氏名・住所・電話番号・メールアドレスなどの個人情報を入力しないでください。ご自宅の条件に関する個別のご相談は、お問い合わせフォームをご利用ください。</li>
          <li>チャットの回答は、公式情報にもとづく参考情報です。補助金の交付や金額を保証するものではありません。</li>
        </ul>

        <h2><Phrase>9. 開示・訂正・削除</Phrase></h2>
        <p>ご本人から個人情報の開示、訂正、追加、削除、利用停止のご請求があった場合は、ご本人であることを確認のうえ、法令に従い適切に対応します。</p>

        <h2><Phrase>10. お問い合わせ窓口</Phrase></h2>
        <p>
          {siteConfig.company.name} {siteConfig.name} 担当
          {email && (
            <>
              <br />メール：<a href={`mailto:${email}`}>{email}</a>
            </>
          )}
          {siteConfig.contact.telDisplay && (
            <>
              <br />電話：<a href={`tel:${siteConfig.contact.tel}`}>{siteConfig.contact.telDisplay}</a>
            </>
          )}
        </p>

        <h2><Phrase>11. 本ポリシーの変更</Phrase></h2>
        <p>本ポリシーの内容は、法令の改正やサービスの変更に応じて改定することがあります。改定後の内容は当サイトに掲載した時点から適用されます。</p>

        <p>制定日：2026年10月1日<br />最終改定日：2026年12月27日（アクセス解析で集めた情報の扱いについて、Google の説明のページへの案内を追加）</p>
      </Container>
    </>
  );
}
