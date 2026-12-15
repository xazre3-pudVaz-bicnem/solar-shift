"use client";

import { useEffect } from "react";
import { track, serviceOf, rememberContactEntry } from "@/lib/analytics";

/**
 * ページ全体で、リンクが押されたことを拾う。
 *   - 電話（tel:）… contact_tel を送る
 *   - LINE … contact_line を送る（いまはリンクが無い。lib/site.ts の contact.lineUrl が空）
 *   - お問い合わせページ（/contact）と他社見積もりの無料診断（/quote-check）へのリンク … 送らずに、押したページと場所を覚えておく。
 *     フォームのイベント（form_start・generate_lead）に入口として付ける（lib/analytics.ts の contactEntry）
 * どこで押されたかは、いちばん近い data-ga-location（header・mobile_menu・hero・cta・sticky・footer など）。無ければ body。
 * 一緒に送るのは link_page（押したページのパス）と service（ページの種類）。電話番号そのものは送らない。
 * （page_path という名前は gtag の予約語で、GA4 のパラメータとして届かないため使わない。lib/analytics.ts）
 * 値の一覧は docs/analytics.md。
 */
export function ContactEvents() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      const link_location = a.closest("[data-ga-location]")?.getAttribute("data-ga-location") ?? "body";
      const link_page = location.pathname;
      if (href.startsWith("tel:")) {
        track("contact_tel", { link_location, link_page, service: serviceOf(link_page) });
        return;
      }
      if (/lin\.ee|line\.me/.test(href)) {
        track("contact_line", { link_location, link_page, service: serviceOf(link_page) });
        return;
      }
      // 他社見積もりの無料診断（/quote-check）へのリンクも、同じように入口として覚える（フォームの form_type で見分ける）
      const form = href.startsWith("/contact") ? "/contact" : href.startsWith("/quote-check") ? "/quote-check" : "";
      if (form && link_page !== form) rememberContactEntry(link_page, link_location);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}
