import { CircleCheckIcon, CircleDashedIcon, CircleXIcon, ClockIcon, FileWarningIcon, type IconComponent, ShieldCheckIcon } from "@/components/icons/status-icons";
import { GCC_COUNTRY_NAMES, type DocumentStatus, type DocumentType, type GccCountry, type VerificationStatus } from "@/schemas";
import type { ReactNode } from "react";
import type { BadgeTone } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { StatusIcon } from "@/components/ui/status-icon";

export const focusRing = "outline-none focus-visible:ring-3 focus-visible:ring-brand-blue/40";

/** Admin status pills: the shared Muhrak Badge (components/ui/badge.tsx, 2 Dec 2026). */
export type Tone = Extract<BadgeTone, "success" | "warning" | "danger" | "neutral" | "info" | "muted">;

/**
 * A status (2 Dec 2026, status icons on every side): on a detail page the
 * Badge with the icon and the words; `compact` (lists) the icon alone, with
 * the words on hover or row focus (components/ui/status-icon.tsx). *
 * The rubber stamp with words is only for orders and Inquiries & RFQs (developer rule, 7 Dec 2026), so
 * here it is always the icon, with the words on hover or focus; `compact` is kept for the callers.
 */
export function StatusChip({ tone, icon, children, compact = false }: { tone: Tone; icon: IconComponent; children: string; compact?: boolean }) {
  return <StatusIcon status={{ label: children, tone, icon }} tip={compact ? "left" : "right"} />;
}

export const VERIFICATION: Record<VerificationStatus, { label: string; tone: Tone; icon: IconComponent }> = {
  draft: { label: "Not submitted", tone: "neutral", icon: CircleDashedIcon },
  pending: { label: "In review", tone: "warning", icon: ClockIcon },
  approved: { label: "Verified", tone: "success", icon: ShieldCheckIcon },
  rejected: { label: "Changes needed", tone: "danger", icon: FileWarningIcon },
};

export const DOCUMENT_STATUS: Record<DocumentStatus, { label: string; tone: Tone; icon: IconComponent }> = {
  pending: { label: "Not reviewed", tone: "neutral", icon: ClockIcon },
  approved: { label: "Approved", tone: "success", icon: CircleCheckIcon },
  rejected: { label: "Rejected", tone: "danger", icon: CircleXIcon },
};

/** Short names for the queue's "documents" column, as in Figma ("CR, VAT, bank proof"). */
export const DOC_SHORT: Record<DocumentType, string> = {
  commercial_registration: "CR",
  vat_certificate: "VAT",
  owner_id: "ID",
  bank_proof: "bank proof",
};

export function place(country: GccCountry, city: string) {
  return [city, GCC_COUNTRY_NAMES[country]].filter(Boolean).join(", ");
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "S";
}

/** Initials circle. Grey on white panels; pass `onSurface` when it sits on the grey page. */
export function Avatar({ name, size = 38, onSurface = false }: { name: string; size?: 34 | 38; onSurface?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-text-strong", size === 38 ? "size-[38px]" : "size-[34px]", onSurface ? "bg-panel" : "bg-surface")}
    >
      {initials(name)}
    </span>
  );
}

/** "5 h", "2 days" since a date. */
export function waitingFor(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const hours = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 3_600_000));
  if (hours < 1) return "under an hour";
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Cards raised a little off the admin page (2 Dec 2026): hairline edge and a soft, short shadow. */
export const raised = "shadow-raised";

export function Panel({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className={cn(
        "flex flex-col rounded-[24px] bg-panel px-5 py-6 sm:px-[26px]",
        raised,
        className,
      )}
    >
      {children}
    </section>
  );
}
