import type { ReactNode } from "react";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  InfoIcon,
  LoaderIcon,
  TriangleAlertIcon,
  type IconComponent,
} from "@/components/icons/status-icons";
import { cn } from "@/lib/utils";
import { STAMP, STAMP_INK, type BadgeTone } from "./badge";

/**
 * Muhrak's inline alert, also called a status banner (developer request,
 * 6 Dec 2026): a message that sits inside the page, not a dialog. One
 * component for every one of them ("Order complete.", a form error, "Saved
 * as a draft, but ...", the chat safety warning), so they all look the same.
 *
 * Stamped look, the same stamp as the status badges (components/ui/badge.tsx):
 * the tone's ink for the border, a thin second line inside it, the icon and
 * the message; a faint wash of the ink behind. Details under the message
 * stay in the body grey so they read easily.
 *
 * Tones: success (green), error (red), warning (Muhrak orange), info (sky
 * blue), wait (grey clock: with the other person), loading (grey, turning).
 * `size="sm"` is the one-line form message; the default has room for a
 * title and a body. Errors are announced at once (role="alert"), the rest
 * politely (role="status").
 */

export type AlertTone = "success" | "error" | "warning" | "info" | "wait" | "loading";

const TONES: Record<AlertTone, { ink: BadgeTone; icon: IconComponent; spin?: boolean }> = {
  success: { ink: "success", icon: CircleCheckIcon },
  error: { ink: "danger", icon: CircleAlertIcon },
  warning: { ink: "warning", icon: TriangleAlertIcon },
  info: { ink: "info", icon: InfoIcon },
  wait: { ink: "neutral", icon: ClockIcon },
  loading: { ink: "neutral", icon: LoaderIcon, spin: true },
};

/** On the admin login's black page: the same tones, lighter, on a dark glass. */
const DARK: Partial<Record<AlertTone, { surface: string; colour: string }>> = {
  error: { surface: "bg-red-500/12 ring-red-400/25", colour: "text-red-300" },
};

export function InlineAlert({
  tone,
  title,
  children,
  action,
  icon,
  size = "md",
  dark = false,
  className,
}: {
  tone: AlertTone;
  /** The message itself (one line), in medium weight. */
  title: ReactNode;
  /** More detail under the title. */
  children?: ReactNode;
  /** A button or link at the end (e.g. "Reload", "Send anyway"). */
  action?: ReactNode;
  /** Another icon from the pack, when the tone's own does not say it (e.g. a shield for a safety warning). */
  icon?: IconComponent;
  size?: "sm" | "md";
  dark?: boolean;
  className?: string;
}) {
  const style = TONES[tone];
  const darkStyle = dark ? DARK[tone] : undefined;
  const Icon = icon ?? style.icon;
  const small = size === "sm";
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start",
        darkStyle ? cn("ring-1 ring-inset", darkStyle.surface) : cn(STAMP, STAMP_INK[style.ink]),
        small ? "gap-2.5 rounded-[10px] px-3.5 py-3" : "gap-3 rounded-[12px] px-4 py-3.5",
        className,
      )}
    >
      <Icon aria-hidden strokeWidth={1.75} className={cn("shrink-0", small ? "mt-px size-[18px]" : "size-5", darkStyle?.colour, style.spin && "animate-spin")} />
      <div className={cn("flex min-w-0 flex-1 flex-col", small ? "gap-1" : "gap-2")}>
        <div className={cn("leading-snug break-words", small ? "text-sm font-medium" : "text-[15px] font-semibold", dark && "text-white")}>{title}</div>
        {children}
      </div>
      {action ? <div className="flex shrink-0 items-center self-center">{action}</div> : null}
    </div>
  );
}
