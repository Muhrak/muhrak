import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/**
 * Title block for Centre pages (developer request, 8 Dec 2026: the page title
 * should stand out, not read like a plain heading). The page's own sidebar
 * icon on a tile in the side colour (buyer blue, seller orange), the menu
 * section it belongs to as a small label, then the title and a short line.
 * Used on every Centre page except Dashboard, RFQ Inbox, Orders and Messages
 * (full-height workspaces with their own compact header).
 */
export function PageTitle({
  icon,
  section,
  title,
  description,
  aside,
  className,
}: {
  icon: IconName;
  /** The sidebar group, e.g. "Company". */
  section?: string;
  title: ReactNode;
  description?: ReactNode;
  /** Next to the title, e.g. a status chip. */
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-center gap-4 sm:gap-5", className)}>
      <span
        aria-hidden
        className="flex size-[52px] shrink-0 items-center justify-center rounded-[16px] bg-side-accent text-white shadow-[0_12px_28px_-12px_var(--side-accent)] sm:size-[64px] sm:rounded-[20px]"
      >
        <Icon name={icon} className="size-6 sm:size-7" />
      </span>
      <div className="flex min-w-0 flex-col gap-1 leading-[normal]">
        {section ? <p className="text-[11px] font-semibold tracking-[0.14em] text-side-accent uppercase sm:text-xs">{section}</p> : null}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 truncate text-[26px] leading-[1.1] font-semibold tracking-[-0.03em] text-text-strong sm:text-[36px]">{title}</h1>
          {aside}
        </div>
        {description ? <p className="text-sm text-text-muted sm:text-[15px]">{description}</p> : null}
      </div>
    </div>
  );
}
