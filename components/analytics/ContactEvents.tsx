"use client";

import { useEffect } from "react";
import { track, serviceOf, rememberContactEntry } from "@/lib/analytics";

/**
 * ページ全体で、リンクが押されたことを拾う。
 *   - 電話（tel:）… contact_tel を送る
 *   - LINE … contact_line を送る（いまはリンクが無い。lib/site.ts の contact.lineUrl が空）
 *   - お問い合わせページ（/contact）へのリンク … 送らずに、押したページと場所を覚えておく。
 *     フォームのイベント（form_start・generate_lead）に入口として付ける（lib/analytics.ts の contactEntry）
 * どこで押されたかは、いちばん近い data-ga-location（header・mobile_menu・hero・cta・sticky・footer など）。無ければ body。
 * 一緒に送るのは page_path（押したページのパス）と service（ページの種類）。電話番号そのものは送らない。
 * 値の一覧は docs/analytics.md。
 */
export function ContactEvents() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      const link_location = a.closest("[data-ga-location]")?.getAttribute("data-ga-location") ?? "body";
      const page_path = location.pathname;
      if (href.startsWith("tel:")) {
        track("contact_tel", { link_location, page_path, service: serviceOf(page_path) });
        return;
      }
      if (/lin\.ee|line\.me/.test(href)) {
        track("contact_line", { link_location, page_path, service: serviceOf(page_path) });
        return;
      }
      if (href.startsWith("/contact") && page_path !== "/contact") rememberContactEntry(page_path, link_location);
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}
