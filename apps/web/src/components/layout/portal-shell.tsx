"use client";

import { Menu, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { LANDING_PATH, type PortalSide } from "@/features/auth/paths";
import { cn } from "@/lib/utils";
import { PortalSidebar } from "./portal-sidebar";
import { SHEET_FRAME, SheetPile, useMenuSlugs, usePageStack } from "./page-stack";
import { LogoLoader } from "@/components/ui/logo-loader";
import { ChatProvider } from "@/features/chat/chat-provider";
import { LeaveGuardHost } from "./leave-guard";

/**
 * Buyer / Seller Centre frame: 256 px sidebar on the left; on laptops and
 * desktops the page is a raised sheet laid over the dark frame (rounded,
 * soft shadow, a light rim), like the admin console (developer rule, 2 Dec
 * 2026: one layered look across the platform). Below `lg` the sidebar
 * becomes a slide-in drawer opened from a top bar.
 */
export function PortalShell({ side, children }: { side: PortalSide; children: ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  // The other menu pages lie under the open one, and a picked page rises from the pile (page-stack.tsx).
  const { sheets, sheet, pile, frameStyle } = usePageStack(useMenuSlugs(side));

  // Sidebar links close the drawer themselves (onNavigate); Escape closes it too.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  // One chat connection for the whole Centre (sidebar included): the Messenger and the new-message bell use it.
  return (
    <ChatProvider side={side}>
      <div data-side={side} className="flex min-h-dvh flex-1 bg-surface font-portal text-text-strong lg:h-dvh lg:flex-none lg:overflow-hidden lg:bg-sidebar-bg">
        {/* Unsaved changes: leaving a page asks first (8 Dec 2026). */}
        <LeaveGuardHost onBlocked={() => setDrawerOpen(false)} />
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">
          <PortalSidebar side={side} />
        </aside>

        {drawerOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-64 max-w-[85vw] shadow-xl">
              <PortalSidebar side={side} onNavigate={() => setDrawerOpen(false)} />
            </div>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full bg-white text-text-strong"
            >
              <X aria-hidden className="size-5" />
            </button>
          </div>
        ) : null}

        {/* The sheet's frame; below it, room for the pile of other pages. */}
        <div
          className={SHEET_FRAME}
          style={frameStyle}
        >
          <SheetPile count={sheets} ref={pile} />
          <div
            ref={sheet}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col bg-surface lg:min-h-0",
              "lg:overflow-y-auto lg:rounded-[30px]",
              // The sheet: lifted off the dark frame, with a faint light rim on its edge (same as the admin console).
              "lg:shadow-[0_24px_60px_-18px_rgba(0,0,0,0.55),-14px_0_40px_-22px_rgba(0,0,0,0.6),inset_0_0_0_1px_rgba(255,255,255,0.7)]",
            )}
          >
            <header className="flex h-14 items-center justify-between bg-sidebar-bg px-4 lg:hidden">
              <Link href={LANDING_PATH[side]} aria-label="Muhrak home" className="flex">
                <Image src="/portal/muhrak-logo-white.svg" alt="Muhrak" width={120} height={22.9} />
              </Link>
              <button
                type="button"
                aria-label="Open menu"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen(true)}
                className="flex size-10 items-center justify-center rounded-full text-white outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/40"
              >
                <Menu aria-hidden className="size-5" />
              </button>
            </header>
            <main
              className={cn(
                "flex flex-1 flex-col gap-5 px-4 pt-6 pb-7 sm:px-6 lg:px-10 lg:pt-[30px]",
                // Both Centres on laptops and desktops: everything in the page at
                // 85%, like a zoomed-out browser (Seller Centre since 18 Nov 2026;
                // the Buyer Centre the same again on 7 Dec 2026, developer request).
                // Pop-ups are native <dialog>s (top layer); keep them that way.
                "lg:[zoom:0.85]",
              )}
            >
              {children}
            </main>
          </div>
        </div>
      </div>
    </ChatProvider>
  );
}

/** Full-page placeholder while the session is checked (no flash of a protected page). */
export function PortalLoading() {
  return (
    <div className="flex min-h-dvh flex-1 items-center justify-center bg-surface">
      <LogoLoader size={156} />
    </div>
  );
}
