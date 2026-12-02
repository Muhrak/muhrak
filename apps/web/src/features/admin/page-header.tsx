import type { ReactNode } from "react";

/**
 * The title block of every admin page (2 Dec 2026): the page name and one
 * line about it. No "Admin" badge: the sidebar already says Admin Console.
 */
export function AdminPageHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-4 leading-[normal]">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h1 className="text-[28px] font-medium tracking-[-0.025em] text-text-strong sm:text-[38px]">{title}</h1>
        <p className="text-[15px] text-text-muted">{description}</p>
      </div>
      {children}
    </div>
  );
}
