"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * 試算の結果が「見られた」ときに、ページを開いている間に1回だけ onSeen を呼ぶ
 * （GA4 の simulation_complete・payback_complete。docs/analytics.md）。
 *
 * 見られた＝次の3つがそろった状態が ms ミリ秒続いた：
 *   - active が true（結果が出ている）
 *   - 要素の ratio（既定 30%）以上が画面に入っている（要素が画面より大きいときは、画面の高さの ratio 以上を占めている）
 *   - タブが表示されている（別のタブに移ったら数えるのをやめ、戻ったら最初から数え直す）
 * resetKey が変わるたび（条件を変えるたび）に、最初から数え直す（最後に変えてから ms）。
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
        // 要素の ratio 以上が見えている。要素が画面より大きいときは、画面の高さの ratio 以上を占めていればよい
        inView = Boolean(e?.isIntersecting && (e.intersectionRatio >= ratio || (e.rootBounds !== null && e.intersectionRect.height >= e.rootBounds.height * ratio)));
        if (inView) arm();
        else stop();
      },
      { threshold: [...Array.from({ length: 11 }, (_, i) => i / 10), ratio] },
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
