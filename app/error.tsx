"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Container } from "@/components/ui/Container";
import { buttonClass } from "@/components/ui/button-class";
import { siteConfig } from "@/lib/site";

/**
 * ページの表示中に問題が起きたときの画面（2026-12-27。これが無いと、Next.js の英語だけの画面になる）。
 * 通信が途中で切れたときや、サイトの更新の直後に開いたままのページで起きることがある。読み込み直すと直ることが多い。
 */
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
    // 長いページの途中で切り替わると、画面の位置が下に残って、この案内が見えない。先頭に戻す
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [error]);
  const { tel, telDisplay, hours } = siteConfig.contact;
  return (
    <Container className="py-24 sm:py-32">
      <h1 className="text-[28px] font-bold leading-snug text-navy-900 sm:text-[36px]">
        <span className="inline-block">ページを</span>
        <span className="inline-block">表示できませんでした</span>
      </h1>
      <p className="mt-4 max-w-2xl text-base leading-[1.9] text-ink-2">
        通信の状態や、サイトの更新の直後などで、うまく表示できなかった可能性があります。読み込み直すと、表示できることがあります。
      </p>
      <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row">
        <button type="button" onClick={() => window.location.reload()} className={buttonClass("primary", "md")}>
          もう一度読み込む
        </button>
        <Link href="/" className={buttonClass("secondary", "md")}>
          トップページへ
        </Link>
      </div>
      <p className="mt-10 max-w-2xl border-t border-line pt-6 text-[15px] leading-[1.95] text-ink-2">
        くり返し表示されるときは、お電話
        <a href={`tel:${tel}`} className="mx-1 inline-block font-en font-bold text-navy-900 underline underline-offset-4">
          {telDisplay}
        </a>
        <span className="inline-block">（受付 {hours}）</span>でお知らせください。
      </p>
    </Container>
  );
}
