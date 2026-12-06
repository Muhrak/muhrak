import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Muhrak's status badge (developer request, 2 Dec 2026): one component for
 * every status pill, so they all look the same everywhere. A soft tinted
 * pill with a hairline edge and a light top highlight (it sits slightly
 * raised, like the cards), a small dot with a halo in the tone's colour, and
 * the text in ink (readable on any tone). Only Muhrak's palette colours.
 *
 * Tones: success (green), warning (Muhrak orange), danger (red), info
 * (Muhrak sky blue), neutral (grey), accent (the side's colour: Seller
 * orange, Buyer navy), muted (closed, finished). An icon can replace the dot.
 *
 * Size (developer rule, 2 Dec 2026: every badge strictly the same length and
 * width): status badges ("sm") are all exactly 150 x 22 px, dot and text
 * centred. 150 px fits the longest status label measured on the platform
 * ("Waiting for the seller", 148 px); a longer one is cut with "…" instead of
 * stretching the badge. "md" is for a sentence (the maintenance page's
 * "Back by … Gulf time"), not a status, and keeps its own width.
 */

export type BadgeTone = "success" | "warning" | "danger" | "info" | "neutral" | "accent" | "muted";

/** Exported for the icon-only status mark (components/ui/status-icon.tsx), so both share the tones. */
export const BADGE_TONES: Record<BadgeTone, { surface: string; dot: string }> = {
  success: { surface: "from-success/7 to-success/14 ring-success/22", dot: "bg-success ring-success/18" },
  warning: { surface: "from-admin-orange/6 to-admin-orange/13 ring-admin-orange/24", dot: "bg-admin-orange ring-admin-orange/18" },
  danger: { surface: "from-destructive/6 to-destructive/12 ring-destructive/22", dot: "bg-destructive ring-destructive/16" },
  info: { surface: "from-sky-blue/7 to-sky-blue/14 ring-sky-blue/24", dot: "bg-sky-blue ring-sky-blue/18" },
  neutral: { surface: "from-black/[0.025] to-black/[0.055] ring-black/10", dot: "bg-text-subtle ring-black/8" },
  // The current side's colour (Seller Centre orange, Buyer Centre navy): "Replied", "Quoted", "Confirmed".
  accent: { surface: "from-side-accent/7 to-side-accent/14 ring-side-accent/24", dot: "bg-side-accent ring-side-accent/18" },
  // Finished or closed: grey, with quieter text.
  muted: { surface: "from-black/[0.02] to-black/[0.04] ring-black/8 text-text-muted", dot: "bg-black/20 ring-black/5" },
};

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
  const style = BADGE_TONES[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-linear-to-b leading-none font-medium whitespace-nowrap text-text-strong ring-1 ring-inset",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_1px_2px_rgba(10,11,18,0.05)]",
        size === "sm" ? "h-[22px] w-[150px] justify-center gap-[7px] px-2 text-[12px] [&_svg]:size-3" : "h-7 gap-2 pr-3 pl-2.5 text-[13px] [&_svg]:size-3.5",
        style.surface,
        className,
      )}
    >
      {icon ? (
        <span aria-hidden className="flex shrink-0 items-center text-current opacity-80">
          {icon}
        </span>
      ) : (
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full ring-[3px]", style.dot)} />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
