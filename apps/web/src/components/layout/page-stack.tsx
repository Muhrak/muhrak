"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { useCurrentUser } from "@/features/auth/hooks";
import type { PortalSide } from "@/features/auth/paths";
import { isGroup, portalNav } from "./portal-nav";

/**
 * Stacked sheets (developer request, 7 Dec 2026; Seller Centre, then the
 * Buyer Centre and the admin console the same day): on
 * laptops and desktops the other menu pages lie under the open page as
 * rounded sheets, like books on a pile, and the page picked in the sidebar
 * rises out of the pile to the top. The pile follows the menu order: the
 * next page is the first sheet under the open one, and so on round.
 * Only on `lg` and up, and never when the person asks for reduced motion.
 */

/** At most this many sheets show under the open page. */
const MAX_SHEETS = 4;
/** How far each sheet below shows under the one above it, and how much narrower it is. */
const SHEET_STEP_PX = 9;
const SHEET_SHRINK = 0.035;

function sheetTransform(depth: number): string {
  return `translateY(${depth * SHEET_STEP_PX}px) scale(${1 - depth * SHEET_SHRINK})`;
}

/** Menu slugs in order for this Centre (and kind of seller account). */
export function useMenuSlugs(side: PortalSide): string[] {
  const user = useCurrentUser(side);
  return portalNav(side, user?.sellerKind).flatMap((entry) => (isGroup(entry) ? entry.items : [entry]).map((link) => link.slug));
}

/** First path segment after /seller, /buyer or /admin: the menu page this path belongs to. */
function sectionOf(pathname: string): string {
  return pathname.split("/")[2] ?? "";
}

/**
 * The pile for a shell (Buyer and Seller Centres, admin console): how many
 * sheets lie under the open page, refs for the open sheet and the pile, and
 * the frame style that leaves room below the sheet for the pile. When the
 * page changes to another menu page, the open sheet rises from the place
 * that page had in the pile; within a page (Products → New product)
 * nothing moves.
 */
export function usePageStack(slugs: string[]) {
  const sheets = Math.min(MAX_SHEETS, Math.max(0, slugs.length - 1));
  const sheet = useRef<HTMLDivElement>(null);
  const pile = useRef<HTMLDivElement>(null);
  const section = sectionOf(usePathname());
  const previous = useRef(section);

  useEffect(() => {
    const from = previous.current;
    previous.current = section;
    const node = sheet.current;
    if (!node || sheets === 0 || from === section) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const a = slugs.indexOf(from);
    const b = slugs.indexOf(section);
    // A page not in the menu (My store, Settings) comes from the first sheet.
    const steps = a < 0 || b < 0 ? 1 : (b - a + slugs.length) % slugs.length;
    const depth = Math.max(1, Math.min(sheets, steps));

    // The page comes up from under the pile, tilted back like a book lifted off it, and settles on top.
    node.animate(
      [
        { transform: `perspective(2200px) translateY(${depth * SHEET_STEP_PX + 140}px) scale(${1 - depth * SHEET_SHRINK}) rotateX(16deg)`, opacity: 0.8, offset: 0 },
        { transform: "perspective(2200px) translateY(-12px) scale(1.004) rotateX(-1.5deg)", opacity: 1, offset: 0.62 },
        { transform: "perspective(2200px) translateY(0) scale(1) rotateX(0deg)", opacity: 1, offset: 1 },
      ],
      { duration: 680, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    // The pile gives a little under the page as it lands.
    pile.current?.animate(
      [{ transform: "translateY(0)" }, { transform: "translateY(0)", offset: 0.55 }, { transform: "translateY(5px)", offset: 0.72 }, { transform: "translateY(0)" }],
      { duration: 680, easing: "ease-out" },
    );
  }, [section, sheets, slugs]);

  /** On the sheet's frame: `--pile` is the room below the sheet; full-height screens subtract it. */
  const frameStyle = { "--pile": `${sheets * SHEET_STEP_PX}px` } as CSSProperties;
  return { sheets, sheet, pile, frameStyle };
}

/** The frame around the sheet: margins on desktop, and room below for the pile. */
export const SHEET_FRAME = "relative flex min-w-0 flex-1 flex-col lg:my-3 lg:mr-3 lg:mb-[calc(12px+var(--pile))] lg:min-h-0";

/** The pile under the open page: plain rounded sheets, fading into the dark frame the deeper they lie. */
export function SheetPile({ count, ref }: { count: number; ref: RefObject<HTMLDivElement | null> }) {
  if (count === 0) return null;
  const depths = Array.from({ length: count }, (_, index) => count - index); // deepest first, so the nearest is drawn on top
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0 hidden lg:block">
      {depths.map((depth) => (
        <div
          key={depth}
          className="absolute inset-0 rounded-[30px] shadow-[0_18px_40px_-20px_rgba(0,0,0,0.7),inset_0_0_0_1px_rgba(255,255,255,0.35)]"
          style={{
            transform: sheetTransform(depth),
            transformOrigin: "50% 100%",
            backgroundColor: `rgba(245, 245, 247, ${(0.82 - depth * 0.17).toFixed(2)})`,
          }}
        />
      ))}
    </div>
  );
}
