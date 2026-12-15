"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * 試算の結果が「見られた」ときに、ページを開いている間に1回だけ onSeen を呼ぶ
 * （GA4 の simulation_complete・payback_complete。docs/analytics.md）。
 *
 * 見られた＝次の3つがそろった状態が ms ミリ秒続いた：
 *   - active が true（結果が出ている）
 *   - 要素の ratio（既定 30%）以上が画面に入っている
 *   - タブが表示されている（別のタブに移ったら数えるのをやめ、戻ったら最初から数え直す）
 * resetKey が変わるたび（条件を変えるたび）に、最初から数え直す（最後に変えてから ms）。
 *
 * 見る要素は、画面より小さいもの（結果のカード・グラフ）にする。画面の高さの 1/ratio 倍より大きい要素は、
 * ratio まで見えることが無いので、送られない（いまの対象：回収の目安のカード 約100px、補助金のグラフ 約530px）。
 */
export function useResultSeen(
  ref: RefObject<HTMLElement | null>,
  { active, resetKey, onSeen, ms = 1200, ratio = 0.3 }: { active: boolean; resetKey: unknown; onSeen: () => void; ms?: number; ratio?: number },
): void {
  const done = useRef(false);
  // onSeen は描画のたびに作り直されるので、最新のものを ref に置く（effect を描画のたびにやり直さない）
  const latest = useRef(onSeen);
  useEffect(() => {
    latest.current = onSeen;
  });

  useEffect(() => {
    const el = ref.current;
    if (!active || done.current || !el || !("IntersectionObserver" in window)) return;
    let timer: number | undefined;
    let inView = false;
    const stop = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };
    const cleanup = () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
    const arm = () => {
      if (timer !== undefined || !inView || document.visibilityState !== "visible") return;
      timer = window.setTimeout(() => {
        timer = undefined;
        if (done.current || !inView || document.visibilityState !== "visible") return;
        done.current = true;
        cleanup();
        latest.current();
      }, ms);
    };
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        // 要素の ratio 以上が見えている。通知は 0 と ratio をまたいだときに来るので、判定の境目と通知の境目が一致する
        inView = Boolean(e?.isIntersecting && e.intersectionRatio >= ratio);
        if (inView) arm();
        else stop();
      },
      { threshold: [0, ratio] },
    );
    const onVisibility = () => {
      if (document.visibilityState === "visible") arm();
      else stop();
    };
    io.observe(el);
    document.addEventListener("visibilitychange", onVisibility);
    return cleanup;
  }, [ref, active, resetKey, ms, ratio]);
}
