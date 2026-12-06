import type { IconComponent } from "@/components/icons/status-icons";
import { cn } from "@/lib/utils";
import { Badge, BADGE_TONES, type BadgeTone } from "./badge";

/**
 * A status shown as an icon (developer request, 2 Dec 2026, Buyer Centre
 * first): in lists, a round mark with the status icon in the tone's colour;
 * the label shows at once on hover or when its row has keyboard focus (and is read out by
 * screen readers). On a detail page (`withLabel`), the full Badge with the
 * icon and the words, so the buyer learns what each icon means.
 */

/** The icon's colour per tone (the text tones of the Badge, but stronger so a small icon reads). */
const ICON_COLOUR: Record<BadgeTone, string> = {
  success: "text-[#15803d]",
  warning: "text-admin-orange",
  danger: "text-destructive",
  info: "text-sky-blue",
  neutral: "text-text-body",
  accent: "text-side-accent",
  muted: "text-text-muted",
};

export interface StatusIconInfo {
  label: string;
  tone: BadgeTone;
  /** From components/icons/status-icons (Muhrak's icon pack). */
  icon: IconComponent;
}

export function StatusIcon({
  status,
  withLabel = false,
  tip = "left",
  glass = false,
  className,
}: {
  status: StatusIconInfo;
  withLabel?: boolean;
  /** Which side of the mark the hover label opens on (left in list rows, right at a card's left edge). */
  tip?: "left" | "right";
  /**
   * On a photo (Garage cards): a frosted white glass ring, like the "N photos"
   * pill, holding the tinted mark, so it sits on any picture.
   */
  glass?: boolean;
  className?: string;
}) {
  const Icon = status.icon;
  if (withLabel) {
    return (
      <Badge tone={status.tone} icon={<Icon className={ICON_COLOUR[status.tone]} strokeWidth={2} />} className={className}>
        {status.label}
      </Badge>
    );
  }
  const mark = (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full bg-white bg-linear-to-b ring-1 ring-inset",
        "shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_1px_2px_rgba(10,11,18,0.05)]",
        "size-[30px]",
        BADGE_TONES[status.tone].surface,
      )}
    >
      <Icon aria-hidden className={cn(glass ? "size-[18px]" : "size-[17px]", ICON_COLOUR[status.tone])} strokeWidth={1.75} />
    </span>
  );
  return (
    <span
      role="img"
      aria-label={status.label}
      className={cn(
        "group/status relative inline-flex shrink-0 items-center justify-center rounded-full",
        glass && "size-[42px] bg-white/80 shadow-[0_14px_30px_-12px_rgba(10,11,18,0.45),0_2px_6px_-2px_rgba(10,11,18,0.12),inset_0_0_0_1px_rgba(255,255,255,0.9)] backdrop-blur-md",
        className,
      )}
    >
      {mark}
      {/* The label, at once on hover or when the row holding the mark has keyboard focus
          (the mark sits inside a row button or card link, so it is not a focus stop itself). */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 z-20 hidden -translate-y-1/2 rounded-full bg-ink px-2.5 py-1 text-[11px] leading-none font-medium whitespace-nowrap text-white shadow-[0_6px_16px_-6px_rgba(10,11,18,0.5)] group-hover/status:block in-focus-visible:block",
          tip === "left" ? "right-[calc(100%+8px)]" : "left-[calc(100%+8px)]",
        )}
      >
        {status.label}
      </span>
    </span>
  );
}
