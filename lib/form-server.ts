import { siteConfig } from "./site";

/**
 * フォームを受け取るサーバー側（app/api/contact・app/api/quote-check）が共有する点検と、続けての送信の制限。
 * ブラウザ側からは読まない（サーバーだけ）。
 */

/** 送信元の既定値。本番ドメインから www. を除いたもの（Resend で確認済みのドメイン）のアドレスにする */
export function defaultFrom(): string {
  const domain = new URL(siteConfig.productionUrl).hostname.replace(/^www\./, "");
  return `${siteConfig.name} <form@${domain}>`;
}

/** 文字列だけを受け取る（オブジェクトや数値は空として扱う） */
export function clean(v: unknown, max = 2000): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** 件名に入れる値：改行・制御文字を空白にする */
export function oneLine(v: string): string {
  return v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

/** メールアドレスの形の点検（厳密ではない。打ち間違いを拾う程度） */
export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * 入口（お問い合わせページへのリンクを押したページと、そのページのどこで押したか）。メールの本文の最後に書く。
 * 問い合わせのあと（有効だったか・現地調査・成約）を、入口のページごとに数えるため（docs/seo-growth/13-tracking.md）。
 * サイトの中のパスと場所の名前だけを受け取る。形が合わないときは「不明」にする（これを理由に送信を止めない）。
 */
export function entryLine(page: unknown, location: unknown): string {
  const p = clean(page, 200);
  const l = clean(location, 30);
  if (l === "direct") return "直接（フォームのページを直接開いた、またはリンクを押してから30分より後）";
  if (!/^\/[A-Za-z0-9\-_/.]*$/.test(p) || p.includes("..") || p.startsWith("//")) return "不明";
  return /^[a-z_]{1,30}$/.test(l) ? `${p}（${l}）` : p;
}

/**
 * 電話番号の点検：使える文字だけで、国内の番号として10〜11桁（0 から始まる）。
 * 「+81」で始まるときは、0 に置き換えて数える（+81 90-…、+81 (0)90-… のどちらも通す）。
 */
export function validTel(tel: string): boolean {
  if (!/^[0-9+\-()\s]{9,20}$/.test(tel)) return false;
  const digits = tel.replace(/\D/g, "");
  const domestic = /^\s*\+81/.test(tel) ? `0${digits.slice(2).replace(/^0/, "")}` : digits;
  return /^0\d{9,10}$/.test(domestic);
}

/**
 * ほかのサイトのページから、閲覧者のブラウザで送らせた送信か（クロスサイト）。
 * 別のサイトに置いたフォームや fetch から送らせると、送信元の IP が閲覧者ごとにばらけて、IP ごとの制限が効かないため、受け付けない。
 * - ブラウザが付ける Sec-Fetch-Site が「cross-site」なら、クロスサイト
 * - Origin があり、それがこのサーバーのホスト（Host・X-Forwarded-Host）と違えば、クロスサイト（「null」も含む）
 * - どちらのヘッダーも無い送信（ブラウザ以外の道具）は、ここでは止めない（IP ごとの制限が効く）
 */
export function isCrossSite(req: Request): boolean {
  if (req.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = req.headers.get("origin");
  if (origin === null) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return true;
  }
  const hosts = [req.headers.get("x-forwarded-host"), req.headers.get("host")]
    .flatMap((h) => (h ? h.split(",") : []))
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return !hosts.includes(originHost);
}

/** 接続元の IP（Vercel が付けるヘッダー）。分からなければ空 */
export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
}

export type SlotResult = { ok: true; release: () => void } | { ok: false; retryAfter: number };

/**
 * 同じ IP からの続けての送信を止める（windowMs の間に max 件まで）。サーバーのインスタンスごとの記憶なので、
 * 完全な対策ではない（強い対策は Vercel の Firewall のレート制限。docs/seo-growth/16-open-issues.md）。
 * - 数えるのは、入力の点検を通って送ろうとした回だけ（打ち間違いで締め出さない）
 * - 送る前に枠を取り（同時に何件来ても数えられる）、送信に失敗したら枠を返す（障害のあとに締め出さない）
 * - 覚えておく IP の数には上限がある。超えたら、期限の切れたものと、いちばん前に使われたものから消す
 *   （全部を消すと、締め出したばかりの IP まで送れるようになるため）
 * フォームごとに別の記憶を持つ（お問い合わせと見積もりの診断で、枠を取り合わない）。
 */
export function createRateLimiter({ windowMs, max, keysMax = 5000 }: { windowMs: number; max: number; keysMax?: number }) {
  const recent = new Map<string, number[]>();

  function prune(now: number): void {
    if (recent.size <= keysMax) return;
    for (const [key, list] of recent) if (list.length === 0 || now - list[list.length - 1] >= windowMs) recent.delete(key);
    // Map は入れた順に並ぶ。使うたびに入れ直しているので、前にあるものほど長く使われていない
    for (const key of recent.keys()) {
      if (recent.size <= keysMax) break;
      recent.delete(key);
    }
  }

  /** 枠を1つ取る。取れないときは、あと何秒で送れるか（Retry-After）を返す */
  return function takeSlot(ip: string, now = Date.now()): SlotResult {
    const list = (recent.get(ip) ?? []).filter((t) => now - t < windowMs);
    recent.delete(ip);
    recent.set(ip, list);
    if (list.length >= max) return { ok: false, retryAfter: Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000)) };
    list.push(now);
    prune(now);
    return {
      ok: true,
      release: () => {
        const current = recent.get(ip);
        const i = current?.indexOf(now) ?? -1;
        if (current && i >= 0) current.splice(i, 1);
      },
    };
  };
}
