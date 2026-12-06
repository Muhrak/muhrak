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

/**
 * Muhrak's inline alert, also called a status banner (developer request,
 * 6 Dec 2026): a message that sits inside the page, not a dialog. One
 * component for every one of them ("Order complete.", a form error, "Saved
 * as a draft, but ...", the chat safety warning), so they all look the same:
 * a soft tinted box with a hairline edge, like the status badges, and the
 * tone's icon from Muhrak's icon pack.
 *
 * Tones: success (green), error (red), warning (Muhrak orange), info (sky
 * blue), wait (grey clock: with the other person), loading (grey, turning).
 * `size="sm"` is the one-line form message; the default has room for a
 * title and a body. Errors are announced at once (role="alert"), the rest
 * politely (role="status").
 */

export type AlertTone = "success" | "error" | "warning" | "info" | "wait" | "loading";

const TONES: Record<AlertTone, { surface: string; icon: IconComponent; colour: string }> = {
  success: { surface: "from-success/8 to-success/14 ring-success/22", icon: CircleCheckIcon, colour: "text-[#15803d]" },
  error: { surface: "from-destructive/6 to-destructive/11 ring-destructive/20", icon: CircleAlertIcon, colour: "text-destructive" },
  warning: { surface: "from-admin-orange/7 to-admin-orange/13 ring-admin-orange/24", icon: TriangleAlertIcon, colour: "text-admin-orange" },
  info: { surface: "from-sky-blue/7 to-sky-blue/13 ring-sky-blue/22", icon: InfoIcon, colour: "text-sky-blue" },
  wait: { surface: "from-black/[0.025] to-black/[0.05] ring-black/8", icon: ClockIcon, colour: "text-text-muted" },
  loading: { surface: "from-black/[0.025] to-black/[0.05] ring-black/8", icon: LoaderIcon, colour: "animate-spin text-text-muted" },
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
        "flex items-start ring-1 ring-inset",
        darkStyle ? darkStyle.surface : cn("bg-linear-to-b shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]", style.surface),
        small ? "gap-2.5 rounded-[12px] px-3.5 py-3" : "gap-3 rounded-[16px] px-4 py-3.5",
        className,
      )}
    >
      <Icon aria-hidden strokeWidth={1.75} className={cn("shrink-0", small ? "mt-px size-[18px]" : "size-5", darkStyle ? darkStyle.colour : style.colour)} />
      <div className={cn("flex min-w-0 flex-1 flex-col", small ? "gap-1" : "gap-2")}>
        <div className={cn("leading-snug break-words", small ? "text-sm" : "text-[15px] font-medium", dark ? "text-white" : "text-text-strong")}>{title}</div>
        {children}
      </div>
      {action ? <div className="flex shrink-0 items-center self-center">{action}</div> : null}
    </div>
  );
}
