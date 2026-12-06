import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Muhrak's status badge (developer request, 2 Dec 2026): one component for
 * every status badge with words, so they all look the same everywhere.
 *
 * Stamped look (developer request, 6 Dec 2026): like a rubber stamp. The
 * tone's ink colour for the border, a thin second line just inside it, the
 * icon and the words (small capitals, spaced), on a faint wash of the same
 * ink. The inline alerts (components/ui/alert.tsx) use the same stamp, so a
 * "Completed" badge and an "Order complete." box read as one family. Only
 * Muhrak's palette colours.
 *
 * Tones: success (green), warning (Muhrak orange), danger (red), info
 * (Muhrak sky blue), neutral (grey), accent (the side's colour: Seller
 * orange, Buyer navy), muted (closed, finished). An icon can replace the dot.
 *
 * Size (developer rule, 2 Dec 2026: every badge strictly the same length and
 * width): status badges ("sm") are all exactly 176 x 24 px (wider since the
 * stamp's capitals, for "Waiting for the seller"); a longer label is cut
 * with "…" instead of stretching the badge. "md" is for a sentence (the
 * maintenance page's "Back by … Gulf time"), not a status, and keeps its
 * own width and normal case.
 */

export type BadgeTone = "success" | "warning" | "danger" | "info" | "neutral" | "accent" | "muted";

/** The stamp's ink per tone (sets --stamp, used by STAMP below). The green is the deep one so the words read. */
export const STAMP_INK: Record<BadgeTone, string> = {
  success: "[--stamp:#15803d]",
  warning: "[--stamp:var(--color-admin-orange)]",
  danger: "[--stamp:var(--destructive)]",
  info: "[--stamp:var(--color-sky-blue)]",
  neutral: "[--stamp:var(--color-text-body)]",
  accent: "[--stamp:var(--side-accent)]",
  muted: "[--stamp:var(--color-text-muted)]",
};

/**
 * The stamp itself: ink border, a faint ink wash, and the thin inner line
 * (a ring of ink 2 px inside the border, the gap filled with the wash).
 */
export const STAMP =
  "border-[1.5px] border-[color:color-mix(in_srgb,var(--stamp)_75%,transparent)] bg-[color:color-mix(in_srgb,var(--stamp)_6%,white)] text-[color:var(--stamp)] shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--stamp)_6%,white),inset_0_0_0_2.75px_color-mix(in_srgb,var(--stamp)_30%,transparent)]";

export function Badge({
  tone,
  children,
  icon,
  size = "sm",
  className,
}: {
  tone: BadgeTone;
  children: ReactNode;
  /** Shown instead of the dot (e.g. a clock or an alert icon), sized by the badge. */
  icon?: ReactNode;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center leading-none whitespace-nowrap",
        STAMP,
        STAMP_INK[tone],
        size === "sm"
          ? "h-6 w-[176px] justify-center gap-1.5 rounded-[7px] px-2.5 text-[11px] font-semibold tracking-[0.07em] uppercase [&_svg]:size-3.5"
          : "h-8 gap-2 rounded-[9px] pr-3.5 pl-3 text-[13px] font-medium [&_svg]:size-4",
        className,
      )}
    >
      {icon ? (
        <span aria-hidden className="flex shrink-0 items-center text-current">
          {icon}
        </span>
      ) : (
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
