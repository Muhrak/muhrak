"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PublicUser } from "@/schemas";
import { setMessageSound, useBellState } from "@/features/chat/bell";
import { askForPopups, usePopupPermission } from "@/features/chat/popup";
import { initials } from "@/features/auth/user-display";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Icon } from "./icon";

/**
 * Buyer sidebar account card (developer request, 29 Nov 2026): hovering or
 * clicking it opens a small menu above it with the full name and email,
 * the message-sound switch and Log out (Settings is already in the menu). Click pins it open;
 * Escape or a click outside closes it.
 */
export function AccountMenu({
  user,
  accountLabel,
  cardClass,
  avatarClass,
  onSignOut,
  messageSound = true,
  settingsHref,
  accountHref,
}: {
  user: PublicUser | null;
  accountLabel: string;
  cardClass: string;
  avatarClass: string;
  onSignOut: () => void;
  /** The chat notification switch (buyer and seller); the admin console has no chat. */
  messageSound?: boolean;
  /** The account's Settings page (buyer and seller, 2 Dec 2026: moved here from the sidebar). */
  settingsHref?: string;
  /** The buyer's Account page (10 Dec 2026): name, email, password, delivery address. Buyer side only. */
  accountHref?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuId = useId();

  const close = () => {
    setOpen(false);
    setPinned(false);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  // Hover (mouse only; touch uses the click).
  const onEnter = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const onLeave = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse" || pinned) return;
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  };

  return (
    <div ref={rootRef} className="relative" onPointerEnter={onEnter} onPointerLeave={onLeave}>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          // pb-2 bridges the gap to the card so the pointer can move up without closing it.
          className="absolute right-0 bottom-full left-0 z-30 pb-2"
        >
          <div className="flex flex-col gap-1 rounded-[18px] border border-white/10 bg-[#161925] p-2 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)]">
            <div className="flex flex-col gap-0.5 px-3 pt-2 pb-2.5 leading-[1.25]">
              <span className="text-sm font-semibold break-words text-white">{user?.fullName}</span>
              <span className="truncate text-[13px] text-sidebar-meta">{user?.email}</span>
            </div>
            <div aria-hidden className="mx-2 h-px bg-white/8" />
            {accountHref ? (
              <Link href={accountHref} role="menuitem" onClick={close} className={cn(rowClass, "text-sidebar-text hover:text-white")}>
                <Icon name="user" className="size-[18px]" />
                Account
              </Link>
            ) : null}
            {settingsHref ? (
              <Link href={settingsHref} role="menuitem" onClick={close} className={cn(rowClass, "text-sidebar-text hover:text-white")}>
                <Icon name="cog" className="size-[18px]" />
                Settings
              </Link>
            ) : null}
            {messageSound ? <SoundSwitch /> : null}
            {accountHref || settingsHref || messageSound ? <div aria-hidden className="mx-2 h-px bg-white/8" /> : null}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onSignOut();
              }}
              className={cn(rowClass, "text-sidebar-danger")}
            >
              <Icon name="log-out" className="size-[18px]" />
              Log out
            </button>
          </div>
        </div>
      ) : null}
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (open && pinned) close();
          else {
            setOpen(true);
            setPinned(true);
          }
        }}
        className={cn(
          "flex w-full items-center gap-3 rounded-[20px] p-3.5 text-left outline-none transition-colors hover:bg-white/6 focus-visible:ring-3 focus-visible:ring-white/30",
          cardClass,
          open && "bg-white/6",
        )}
      >
        <span aria-hidden className={cn("flex size-[38px] shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white", avatarClass)}>
          {user ? initials(user.fullName) : ""}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-[1.2]">
          <span className="truncate text-sm font-semibold text-white">{user?.fullName}</span>
          <span className="truncate text-[13px] text-sidebar-meta">{accountLabel}</span>
        </span>
        <Icon name="chevron-down" className={cn("size-4 shrink-0 text-sidebar-meta transition-transform", open ? "" : "rotate-180")} />
      </button>
    </div>
  );
}

const rowClass =
  "flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-sm leading-[1.2] outline-none transition-colors hover:bg-white/6 focus-visible:ring-3 focus-visible:ring-white/30";

/**
 * Notifications on/off as a switch: the bell for new messages and order
 * updates, and system pop-ups while the tab is in the background (popup.ts).
 * Turning it on asks the browser "Allow notifications?" once. The hint under
 * the label says what still needs a click: sound in this tab ("blocked"), or
 * the pop-up permission (not asked yet, or blocked in the browser settings).
 */
function SoundSwitch() {
  const state = useBellState();
  const popups = usePopupPermission();
  // The switch shows the choice; "blocked" means on but waiting for a click in this tab (the hint says so).
  const on = state !== "off";
  const hint =
    state === "blocked"
      ? "Click to allow sound in this tab"
      : on && popups === "default"
        ? "Click to allow pop-ups"
        : on && popups === "denied"
          ? "Pop-ups are blocked in your browser’s site settings"
          : null;
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      onClick={() => {
        // On but pop-ups not asked yet: this click asks (and keeps the switch on).
        if (on && popups === "default") {
          setMessageSound(true);
          askForPopups();
          return;
        }
        setMessageSound(state !== "on");
        if (state === "off") askForPopups();
      }}
      title={state === "blocked" ? "Your browser needs one click in this tab before it can play sounds" : undefined}
      className={cn(rowClass, "text-sidebar-text hover:text-white")}
    >
      <Icon name="bell" className="size-[18px]" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span>Notifications</span>
        {hint ? <span className="text-[12px] text-seller-orange">{hint}</span> : null}
      </span>
      <span aria-hidden className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-success" : "bg-white/18")}>
        <span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
      </span>
    </button>
  );
}
