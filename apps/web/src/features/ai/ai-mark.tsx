import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * The Muhrak AI mark (developer request, 7 Dec 2026; replaces the blue gear
 * mark): six dots forming a hex nut, growing around the ring, with loose
 * dots trailing in from the left: Muhrak AI gathering what it sees into a
 * part. Our own design (the reference only gave the idea of a dot cluster
 * and a lowercase geometric wordmark). One colour: `currentColor`, black
 * by default, white on dark cards.
 *
 * `working`: the ring's dots pulse one after another around the nut and
 * the loose dots drift into it (CSS in globals.css, still for reduced motion).
 */
const RING: [number, number, number][] = [
  [18.03, 21.6, 2.1],
  [18.03, 12.4, 2.6],
  [26, 7.8, 3.1],
  [33.97, 12.4, 3.8],
  [33.97, 21.6, 3.3],
  [26, 26.2, 2.7],
];
const TRAIL: [number, number, number][] = [
  [11.6, 9.8, 1.5],
  [10.2, 18.6, 1.75],
  [13.6, 25.6, 1.3],
  [4.4, 13.6, 1],
  [4.6, 22.8, 0.85],
];

export function AiMark({ className, working = false }: { className?: string; working?: boolean }) {
  return (
    <svg viewBox="0 0 40 34" fill="currentColor" aria-hidden className={cn("block shrink-0", working && "ai-mark-working", className)}>
      {RING.map(([cx, cy, r], index) => (
        <circle key={`r${index}`} cx={cx} cy={cy} r={r} className="ai-dot-ring" style={{ "--i": index } as CSSProperties} />
      ))}
      {TRAIL.map(([cx, cy, r], index) => (
        <circle key={`t${index}`} cx={cx} cy={cy} r={r} className="ai-dot-trail" style={{ "--i": index } as CSSProperties} />
      ))}
    </svg>
  );
}

/** The mark and the lowercase "muhrak ai" wordmark (Manrope semibold), in the current text colour. */
export function AiLogo({ className, markClassName, textClassName }: { className?: string; markClassName?: string; textClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-[0.35em] leading-none", className)}>
      <AiMark className={cn("h-[1.3em] w-auto", markClassName)} />
      <span className={cn("font-[family-name:var(--font-manrope)] font-semibold tracking-[-0.02em] whitespace-nowrap", textClassName)}>muhrak ai</span>
    </span>
  );
}
