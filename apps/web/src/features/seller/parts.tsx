import { CircleCheckIcon, CircleDashedIcon, CircleXIcon, ClockIcon, FileWarningIcon, type IconComponent, ShieldCheckIcon } from "@/components/icons/status-icons";
import type { DocumentStatus, VerificationStatus } from "@/schemas";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { BadgeTone } from "@/components/ui/badge";
import { StatusIcon } from "@/components/ui/status-icon";

/**
 * Pieces of the Seller Centre "Company profile" and "Verification" frames,
 * converted from the dark Figma frames to the light Seller Centre palette.
 */

export const focusRing = "outline-none focus-visible:ring-3 focus-visible:ring-brand-blue/40";

/** Figma "Seller Input" field (52 px, 12 px radius), light. */
export const inputClass = cn(
  "h-[52px] w-full min-w-0 rounded-[12px] border border-line bg-panel px-4 text-base leading-[normal] text-text-strong",
  "placeholder:text-text-subtle disabled:cursor-not-allowed disabled:bg-surface disabled:text-text-muted [&[readonly]]:bg-surface [&[readonly]]:text-text-muted",
  "aria-invalid:border-destructive",
  focusRing,
);

export function FieldBlock({
  id,
  label,
  optional,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor={id} className="flex items-center gap-1.5 leading-[normal]">
        <span className="text-sm font-medium text-text-strong">{label}</span>
        {optional ? <span className="text-[13px] text-text-subtle">Optional</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[13px] leading-[normal] text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] leading-[normal] text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function describedBy(id: string, error?: string, hint?: string) {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined;
}

/** Status chip ("Approved", "Required", "Live"…): the shared Muhrak Badge (2 Dec 2026). */
export type Tone = Extract<BadgeTone, "success" | "warning" | "danger" | "neutral" | "info" | "muted">;

/**
 * A status (2 Dec 2026, status icons on every side): on a detail page the
 * Badge with the icon and the words; `compact` (lists) the icon alone, with
 * the words on hover or row focus (components/ui/status-icon.tsx). *
 * The rubber stamp with words is only for orders and Inquiries & RFQs (developer rule, 7 Dec 2026), so
 * here it is always the icon, with the words on hover or focus; `compact` is kept for the callers.
 */
export function StatusChip({
  tone,
  icon,
  children,
  compact = false,
  tip,
}: {
  tone: Tone;
  icon: IconComponent;
  children: string;
  compact?: boolean;
  /** Compact only: which side the hover label opens on ("right" after a heading, so it never covers it). */
  tip?: "left" | "right";
}) {
  return <StatusIcon status={{ label: children, tone, icon }} tip={tip ?? (compact ? "left" : "right")} />;
}

export const DOCUMENT_STATUS: Record<DocumentStatus, { label: string; tone: Tone; icon: IconComponent }> = {
  pending: { label: "In review", tone: "neutral", icon: ClockIcon },
  approved: { label: "Approved", tone: "success", icon: CircleCheckIcon },
  rejected: { label: "Rejected", tone: "danger", icon: CircleXIcon },
};

export const VERIFICATION_STATUS: Record<VerificationStatus, { label: string; tone: Tone; icon: IconComponent }> = {
  draft: { label: "Not submitted", tone: "neutral", icon: CircleDashedIcon },
  pending: { label: "In review", tone: "warning", icon: ClockIcon },
  approved: { label: "Verified", tone: "success", icon: ShieldCheckIcon },
  rejected: { label: "Changes needed", tone: "danger", icon: FileWarningIcon },
};

/** Up to two initials for the logo placeholder, e.g. "Najd Equipment" → "NE". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0]![0]}${words[1]![0]}` : (words[0] ?? "").slice(0, 2)).toUpperCase() || "M";
}
