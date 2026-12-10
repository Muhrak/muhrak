"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useCurrentUser, useSignOut } from "@/features/auth/hooks";
import { LANDING_PATH, type PortalSide } from "@/features/auth/paths";
import { useSellerUnseenRfqs } from "@/features/rfq/api";
import { useUnreadMessages } from "@/features/chat/chat-provider";
import { useOrdersWaiting } from "@/features/order/order-alerts";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { Icon } from "./icon";
import { isGroup, portalNav, type NavGroup, type NavLink } from "./portal-nav";

/**
 * "Buyer Sidebar" / "Seller Sidebar" from Figma. Dark navy in the light
 * theme too, as in "Seller – Dashboard (Light)". The two sides differ in
 * brand gradient, item size and grouping; see the `look` table below.
 */

const look = {
  buyer: {
    title: "Buyer Centre",
    gradient: "bg-buyer-gradient",
    padding: "pt-7 pb-6",
    item: "py-3 text-[15px]",
    activeDot: "bg-white",
    avatar: "bg-buyer-gradient",
    accountCard: "border border-white/9 bg-linear-to-b from-white/5 to-white/2",
    accountLabel: "Buyer account",
  },
  seller: {
    title: "Seller Centre",
    gradient: "bg-seller-gradient",
    padding: "py-6",
    item: "py-[7px] text-sm",
    activeDot: "bg-success",
    avatar: "bg-seller-orange",
    accountCard: "bg-sidebar-card",
    accountLabel: "Seller account",
  },
} as const;

export function PortalSidebar({ side, onNavigate }: { side: PortalSide; onNavigate?: () => void }) {
  const style = look[side];
  const pathname = usePathname();
  const user = useCurrentUser(side);
  const signOut = useSignOut(side);
  // A manufacturer's account is a seller account of the kind "manufacturer": "Manufacturer Centre" (developer request, 7 Dec 2026).
  const title = side === "seller" && user?.sellerKind === "manufacturer" ? "Manufacturer Centre" : style.title;
  const isActive = (slug: string) => pathname === `/${side}/${slug}` || pathname.startsWith(`/${side}/${slug}/`);

  return (
    <div className={cn("flex h-full flex-col gap-1 overflow-y-auto scrollbar-on-dark border-r border-sidebar-edge bg-sidebar-bg px-[18px] font-portal", style.padding)}>
      <div className="flex flex-col gap-2 px-2.5 pb-[30px]">
        <Link
          href={LANDING_PATH[side]}
          onClick={onNavigate}
          aria-label="Muhrak home"
          className="flex w-fit rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-white/40"
        >
          <Image src="/portal/muhrak-logo-white.svg" alt="Muhrak" width={156.357} height={29.8588} priority />
        </Link>
        <p className={cn("w-fit bg-clip-text text-sm leading-[1.2] font-extrabold text-transparent italic", style.gradient)}>
          {title}
        </p>
      </div>

      <nav aria-label={title} className="flex flex-col gap-1">
        {portalNav(side, user?.sellerKind).map((entry, index) =>
          isGroup(entry) ? (
            entry.collapsible ? (
              <CollapsibleGroup key={entry.label} group={entry} side={side} itemClass={style.item} isActive={isActive} onNavigate={onNavigate} />
            ) : (
              <section key={entry.label} aria-label={entry.label} className="flex flex-col">
                <h2
                  className={cn(
                    "pl-3.5 text-[11px] leading-[1.2] font-medium tracking-[0.08em] text-sidebar-group uppercase",
                    index === 0 ? "py-1" : "pt-3 pb-1",
                  )}
                >
                  {entry.label}
                </h2>
                {entry.items.map((link) => (
                  <NavItem
                    key={link.slug}
                    link={link}
                    side={side}
                    className={style.item}
                    active={isActive(link.slug)}
                    dotClass={style.activeDot}
                    onNavigate={onNavigate}
                  />
                ))}
              </section>
            )
          ) : (
            <NavItem
              key={entry.slug}
              link={entry}
              side={side}
              className={style.item}
              active={isActive(entry.slug)}
              dotClass={style.activeDot}
              onNavigate={onNavigate}
            />
          ),
        )}
      </nav>

      <div className="min-h-6 flex-1" />

      {/* Account card: hover or click opens name, email, message notifications and Log out (both sides, 29 Nov 2026). */}
      <AccountMenu user={user} accountLabel={side === "seller" && user?.sellerKind === "manufacturer" ? "Manufacturer account" : style.accountLabel} cardClass={style.accountCard} avatarClass={style.avatar} onSignOut={() => void signOut()} settingsHref={`/${side}/settings`} accountHref={side === "buyer" ? "/buyer/account" : undefined} />
    </div>
  );
}

function NavItem({
  link,
  side,
  className,
  active,
  dotClass,
  nested,
  onNavigate,
}: {
  link: NavLink;
  side: PortalSide;
  className: string;
  active: boolean;
  dotClass: string;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={`/${side}/${link.slug}`}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full items-center gap-3 rounded-full pr-3.5 leading-[1.2] outline-none transition-colors focus-visible:ring-3 focus-visible:ring-white/30",
        nested ? "py-2 pl-11 text-sm" : cn("pl-3.5", className),
        active ? "bg-white/8 font-semibold text-white" : "text-sidebar-text hover:bg-white/5 hover:text-white",
      )}
    >
      {link.icon ? <Icon name={link.icon} className="size-[18px]" /> : null}
      <span className="min-w-0 flex-1 truncate">{link.label}</span>
      {side === "seller" && link.slug === "rfq-inbox" ? <UnseenRfqBadge /> : null}
      {link.slug === "messages" ? <UnreadMessagesBadge /> : null}
      {link.slug === "orders" ? <OrdersWaitingBadge side={side} /> : null}
      {active ? <span aria-hidden className={cn("size-[7px] shrink-0 rounded-full", dotClass)} /> : null}
    </Link>
  );
}

/** Buyer "Messages": a parent row with a chevron that shows or hides its sub-pages. */
function CollapsibleGroup({
  group,
  side,
  itemClass,
  isActive,
  onNavigate,
}: {
  group: NavGroup;
  side: PortalSide;
  itemClass: string;
  isActive: (slug: string) => boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(true);
  const listId = `nav-${group.label.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex w-full items-center gap-3 rounded-full px-3.5 text-left leading-[1.2] text-sidebar-text outline-none transition-colors hover:bg-white/5 hover:text-white focus-visible:ring-3 focus-visible:ring-white/30",
          itemClass,
        )}
      >
        {group.icon ? <Icon name={group.icon} className="size-[18px]" /> : null}
        <span className="flex-1">{group.label}</span>
        {/* Closed: the count of the pages inside shows on the group. */}
        {!open && group.items.some((link) => link.slug === "messages") ? <UnreadMessagesBadge /> : null}
        <Icon name="chevron-down" className={cn("size-4 transition-transform", open ? "" : "-rotate-90")} />
      </button>
      <div id={listId} hidden={!open} className="flex flex-col gap-1">
        {group.items.map((link) => (
          <NavItem
            key={link.slug}
            link={link}
            side={side}
            className={itemClass}
            active={isActive(link.slug)}
            dotClass="bg-white"
            nested
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * A count in a circle on a menu item (developer request, 8 Dec 2026): the
 * side's colour (seller orange, buyer blue), "99+" past 99, nothing at 0.
 */
function CountBadge({ count, label }: { count: number; label: string }) {
  if (count === 0) return null;
  return (
    <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-side-accent px-1.5 text-[11px] leading-none font-semibold text-white tabular-nums">
      <span className="sr-only">, </span>
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

/** Figma "Seller Sidebar": count on RFQ Inbox, here the requests not opened yet. Seller session only. */
function UnseenRfqBadge() {
  return <CountBadge count={useSellerUnseenRfqs()} label="unread" />;
}

/** Unread chat messages, live from the chat connection. */
function UnreadMessagesBadge() {
  return <CountBadge count={useUnreadMessages()} label="unread messages" />;
}

/** Orders waiting for this person (seller: to confirm; buyer: to confirm receipt). */
function OrdersWaitingBadge({ side }: { side: PortalSide }) {
  return <CountBadge count={useOrdersWaiting(side)} label="waiting for you" />;
}
