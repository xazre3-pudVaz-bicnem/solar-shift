import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass, type Size, type Variant } from "@/components/ui/button-class";
import { PhraseItems } from "@/components/ui/Phrase";

export { ArrowIcon, buttonClass } from "@/components/ui/button-class";

/** ボタンの見た目のリンク。文字は文節の境目でだけ折り返す（矢印などの要素は、そのまま横に並ぶ）。色と大きさは button-class.tsx */
export function LinkButton({
  href,
  children,
  variant = "primary",
  size = "md",
  className = "",
  external = false,
}: {
  href: string;
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  className?: string;
  external?: boolean;
}) {
  const cls = buttonClass(variant, size, className);
  if (external) {
    return (
      <a href={href} className={cls} target="_blank" rel="noopener noreferrer">
        <PhraseItems>{children}</PhraseItems>
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      <PhraseItems>{children}</PhraseItems>
    </Link>
  );
}
