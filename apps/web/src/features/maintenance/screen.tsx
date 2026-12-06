import { ClockIcon } from "@/components/icons/status-icons";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatGulfTime, formatGulfDayTime } from "./time";

/**
 * "We will be right back": what buyers and sellers see while maintenance
 * covers their side. Redesigned 2 Dec 2026 (developer request) in the
 * landing pages' language: a calm white page, the Muhrak logo, a large
 * heading, the admin's message, a "Back by" badge, and the side's own glow
 * at the bottom (buyer: the Muhrak AI blues; seller: the Seller oranges).
 * The message is the admin's plain text, rendered as text (React escapes it).
 */
export type ScreenTone = "buyer" | "seller";

/** The glow at the bottom of the page, per side (the buyer one is the Muhrak AI page's). */
const GLOW: Record<ScreenTone, string> = {
  buyer:
    "bg-[radial-gradient(45%_60%_at_8%_100%,rgba(132,201,232,0.36),transparent_70%),radial-gradient(45%_60%_at_92%_95%,rgba(87,127,186,0.28),transparent_70%),radial-gradient(60%_45%_at_50%_110%,rgba(99,182,226,0.32),transparent_75%)]",
  seller:
    "bg-[radial-gradient(45%_60%_at_8%_100%,rgba(255,122,46,0.30),transparent_70%),radial-gradient(45%_60%_at_92%_95%,rgba(43,123,216,0.16),transparent_70%),radial-gradient(60%_45%_at_50%_110%,rgba(255,90,31,0.30),transparent_75%)]",
};

const PULSE: Record<ScreenTone, string> = { buyer: "bg-sky-blue", seller: "bg-seller-orange" };

/** "Back by 03:30 Oman time" or, on another day, "Back by Mon 24 Nov, 01:00 Oman time". */
export function backBy(endsAt: string | null, now = new Date()): string | null {
  if (!endsAt) return null;
  const end = new Date(endsAt);
  const sameDay = end.getTime() - now.getTime() < 20 * 3_600_000;
  return `Back by ${sameDay ? formatGulfTime(endsAt) : formatGulfDayTime(endsAt)} Oman time`;
}

function Content({ message, endsAt, tone, small }: { message: string; endsAt: string | null; tone: ScreenTone; small: boolean }) {
  const back = backBy(endsAt);
  return (
    <div className="relative flex flex-col items-center text-center">
      <Image src="/auth/muhrak-logo.svg" alt="Muhrak" width={small ? 104 : 148} height={small ? 19.86 : 28.26} priority={!small} />
      <p className={cn("flex items-center gap-2 font-medium tracking-[0.08em] text-ink-tertiary uppercase", small ? "mt-6 text-[10px]" : "mt-12 text-[12px]")}>
        <span aria-hidden className="relative flex size-2">
          <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60 motion-reduce:animate-none", PULSE[tone])} />
          <span className={cn("relative size-2 rounded-full", PULSE[tone])} />
        </span>
        Upgrading Muhrak
      </p>
      <h1 className={cn("font-medium tracking-[-0.035em] text-ink", small ? "mt-3 text-[24px] leading-[1.1]" : "mt-4 text-[40px] leading-[1.05] sm:text-[52px]")}>
        We&rsquo;ll be right back
      </h1>
      <p className={cn("break-words whitespace-pre-line text-ink-secondary", small ? "mt-3 max-w-[300px] text-[13px] leading-[1.5]" : "mt-5 max-w-[460px] text-[17px] leading-[1.6]")}>
        {message}
      </p>
      {back ? (
        <Badge tone={tone === "seller" ? "warning" : "info"} size="md" icon={<ClockIcon strokeWidth={2} />} className={small ? "mt-4" : "mt-7"}>
          {back}
        </Badge>
      ) : null}
    </div>
  );
}

/** A miniature of the page (the admin's preview). */
export function MaintenanceCard({ message, endsAt, tone, className }: { message: string; endsAt: string | null; tone: ScreenTone; className?: string }) {
  return (
    <div className={cn("relative isolate overflow-hidden rounded-[20px] bg-white px-6 pt-8 pb-12 shadow-[0_0_0_1px_rgba(10,11,18,0.06)]", className)}>
      <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-3/4", GLOW[tone])} />
      <Content message={message} endsAt={endsAt} tone={tone} small />
    </div>
  );
}

/** The whole page shown instead of the site. */
export function MaintenanceScreen({ message, endsAt, tone }: { message: string; endsAt: string | null; tone: ScreenTone }) {
  return (
    <main role="status" aria-live="polite" className="relative isolate flex min-h-dvh flex-1 flex-col items-center justify-center overflow-hidden bg-white px-4 py-16 font-sans">
      <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[70vh]", GLOW[tone])} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-1/2 bg-linear-to-b from-white to-transparent" />
      <Content message={message} endsAt={endsAt} tone={tone} small={false} />
      <p className="mt-14 max-w-[420px] text-center text-[13px] leading-[1.5] text-ink-tertiary">
        Your account and your data are safe. This page checks every minute and Muhrak comes back on its own.
      </p>
    </main>
  );
}
