import Anthropic from "@anthropic-ai/sdk";

/**
 * API の呼び出しの費用と、止め方の決まり（2026-12-09 から。記事を書く generate.ts・題材を考える auto-topics.ts・Cron の route.ts で共用）。
 *   - 役割（role）ごとのモデル・使った量・費用を数える（UsageMeter）。Vercel の Logs の blog.daily.result／blog.topics.result の roles に出る
 *   - API の利用上限（「usage limits」「credit balance」など）は、ほかのモデルで送り直さず・別の題材も試さず、その回を止める（UsageLimitError）。
 *     2026-12-09 の朝、組織の月の上限に当たった 400 で、各サイトの安全網が前のモデル（Opus）に送り直していたため
 */

/** 呼び出しの役割：最初の原稿（draft）・不合格のあとの書き直し（rewrite）・公開前の読み直し（review）・題材の候補（topics） */
export type Role = "draft" | "rewrite" | "review" | "topics";

/** 役割ごとの使った量（input はキャッシュを除いた入力。キャッシュの読み込み cacheRead・書き込み cacheWrite は別）と費用（USD） */
export type RoleUsage = { model: string; calls: number; input: number; output: number; cacheRead: number; cacheWrite: number; cost: number };

/** API の usage と同じ形（cache_* は無いこともある） */
export type ApiUsage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };

type Price = { input: number; output: number; cacheRead: number };
/**
 * 100万トークンあたりの料金（USD）。キャッシュの書き込み（5分）は入力の 1.25 倍。
 * Haiku 5.5 は、入力（キャッシュを含む）が 100K トークンを超えると 5 倍（long）
 */
export const PRICES: Record<string, Price & { long?: Price }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, long: { input: 0.5, output: 2.5, cacheRead: 0.05 } },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1 },
};

/** 呼び出し1回の費用（USD）。料金表に無いモデルは Sonnet 5.5 の料金で見積もる */
export function callCost(model: string, u: ApiUsage): number {
  const base = PRICES[model] ?? PRICES["claude-sonnet-5-5"];
  const write = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  const p = base.long && u.input_tokens + write + read > 100_000 ? base.long : base;
  return (u.input_tokens * p.input + write * p.input * 1.25 + read * p.cacheRead + u.output_tokens * p.output) / 1_000_000;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** 1回の実行の、役割ごとの使った量と費用 */
export class UsageMeter {
  readonly roles: Partial<Record<Role, RoleUsage>> = {};

  /** 呼び出し1回を足し、その費用を返す。安全網でモデルが替わった役割は「claude-haiku-5-5+claude-sonnet-5-5」のように並べる */
  add(role: Role, model: string, u: ApiUsage): number {
    const cost = callCost(model, u);
    const r = (this.roles[role] ??= { model, calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 });
    if (!r.model.split("+").includes(model)) r.model += `+${model}`;
    r.calls += 1;
    r.input += u.input_tokens;
    r.output += u.output_tokens;
    r.cacheRead += u.cache_read_input_tokens ?? 0;
    r.cacheWrite += u.cache_creation_input_tokens ?? 0;
    r.cost = round6(r.cost + cost);
    return cost;
  }

  /** この実行の費用の合計（USD） */
  get total(): number {
    return round6(Object.values(this.roles).reduce((s, r) => s + (r?.cost ?? 0), 0));
  }
}

/** thinking（adaptive）と effort を渡してよいモデル（Claude 5 系） */
export const supportsAdaptive = (model: string) => /^claude-(sonnet|opus|haiku)-5/.test(model);

/** 依頼が受け付けられず、安全網のモデルで1回送り直した記録（実行の記録の modelFallback） */
export type ModelFallback = { step: string; from: string; to: string; status: number; message: string };

/**
 * API の利用上限に達した（組織の月の上限「You have reached your specified API usage limits」・残高不足「credit balance」・
 * 使用量の段階の上限 429 enforced_spend_limit_reached・402 billing_error）。2026-12-09 の朝は、これが 400 invalid_request_error で返った
 */
export function usageLimitError(e: unknown): boolean {
  if (!(e instanceof Anthropic.APIError)) return false;
  if (e.status === 402) return true;
  const body = e.error as { error?: { message?: string; details?: { error_code?: string } } } | undefined;
  if (body?.error?.details?.error_code === "enforced_spend_limit_reached") return true;
  return /usage limits|credit balance/i.test(`${e.message} ${body?.error?.message ?? ""}`);
}

/**
 * 依頼そのものが受け付けられなかった（400 invalid_request_error・404 not_found_error）か。安全網で送り直すのは、この2つだけ。
 * 利用上限（usageLimitError）は 400 でも含めない（送り直しても通らず、費用の上限をさらに押し上げるだけ）
 */
export function rejectedRequest(e: unknown): { status: number; message: string } | null {
  if (!(e instanceof Anthropic.APIError) || usageLimitError(e)) return null;
  const status = typeof e.status === "number" ? e.status : 0;
  const type = e.type ?? (e.error as { error?: { type?: string } } | undefined)?.error?.type ?? null;
  if ((status === 400 && type === "invalid_request_error") || (status === 404 && type === "not_found_error")) return { status, message: String(e.message).slice(0, 300) };
  return null;
}

/**
 * API の利用上限で、その回を止める。ほかのモデルで送り直さない・別の題材を試さない・どの題材も「落ちた」にしない（failedTopics に入れない）。
 * 記録の code は "api-usage-limit"、理由は「api-usage-limit：…」
 */
export class UsageLimitError extends Error {
  readonly code = "api-usage-limit";
  constructor(
    readonly step: string,
    readonly status: number,
    detail: string,
  ) {
    super(`api-usage-limit：${step}で API の利用上限に達したため、この回を止めました（ほかのモデルで送り直さず、別の題材も試しません。${status}：${detail.slice(0, 200)}）`);
    this.name = "UsageLimitError";
  }
}

/** 利用上限なら UsageLimitError にして投げ、そうでなければそのまま投げる */
export function rethrowUsageLimit(e: unknown, step: string): never {
  if (usageLimitError(e)) {
    const err = e as InstanceType<typeof Anthropic.APIError>;
    throw new UsageLimitError(step, typeof err.status === "number" ? err.status : 0, String(err.message));
  }
  throw e;
}
