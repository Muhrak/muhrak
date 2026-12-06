import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A rubber stamp (developer request, 6 Dec 2026, from stamp pictures:
 * "COMPLETED" pressed onto paper). Muhrak's own drawing: the words in heavy
 * spaced capitals inside a thick ink border with a thin second line just
 * inside it, no fill, a slight tilt and worn ink (`stamp-worn` in
 * globals.css). One ink colour per tone, from Muhrak's palette.
 *
 * Used for every status shown with words (via Badge: "COMPLETED",
 * "CONFIRMED", "CANCELLED" ...) and, large, for the order's outcome
 * ("ORDER COMPLETED"). In lists the status stays a plain coloured icon.
 * The words are real text (read by screen readers and copyable).
 */

export type StampTone = "success" | "warning" | "danger" | "info" | "neutral" | "accent" | "muted";

const INK: Record<StampTone, string> = {
  success: "text-[#15803d]",
  warning: "text-admin-orange",
  danger: "text-destructive",
  info: "text-sky-blue",
  neutral: "text-text-body",
  accent: "text-side-accent",
  muted: "text-text-muted",
};

export function Stamp({
  tone,
  children,
  size = "sm",
  className,
}: {
  tone: StampTone;
  children: ReactNode;
  /** sm: a status on a page (all the same width, developer rule of 2 Dec); lg: an order's outcome. */
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "stamp-worn relative inline-flex shrink-0 items-center justify-center border-current leading-none font-extrabold whitespace-nowrap uppercase",
        // The thin second line, just inside the thick border.
        "before:pointer-events-none before:absolute before:border-current",
        INK[tone],
        size === "sm" && "h-[26px] w-[196px] -rotate-2 rounded-[5px] border-[2.5px] px-3 text-[11px] tracking-[0.09em] before:inset-[2.5px] before:rounded-[2px] before:border",
        size === "md" && "h-8 -rotate-2 rounded-[6px] border-[2.5px] px-3.5 text-[13px] tracking-[0.08em] before:inset-[3px] before:rounded-[3px] before:border",
        size === "lg" && "h-[54px] -rotate-3 rounded-[8px] border-[3.5px] px-6 text-[24px] tracking-[0.1em] before:inset-[4px] before:rounded-[4px] before:border-[1.5px]",
        className,
      )}
    >
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
