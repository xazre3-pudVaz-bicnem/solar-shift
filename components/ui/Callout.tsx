import type { ReactNode } from "react";
import { Phrase } from "@/components/ui/Phrase";

type Tone = "info" | "warn" | "important" | "note";

const tones: Record<Tone, { box: string; title: string }> = {
  info: { box: "border-green-100 bg-green-50", title: "text-green-700" },
  warn: { box: "border-orange-100 bg-orange-50", title: "text-accent-text" },
  important: { box: "border-navy-100 bg-navy-50", title: "text-navy-900" },
  note: { box: "border-line bg-beige", title: "text-ink-2" },
};

export function Callout({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const t = tones[tone];
  return (
    <div className={`rounded-2xl border ${t.box} px-5 py-4 text-base leading-[1.85] ${className}`} role={tone === "warn" ? "note" : undefined}>
      {title && <p className={`mb-1 font-bold ${t.title}`}><Phrase>{title}</Phrase></p>}
      <div className="text-ink">{children}</div>
    </div>
  );
}
