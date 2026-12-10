"use client";

import { Bell, BellOff, BellRing } from "lucide-react";
import { cn } from "@/lib/utils";
import { setMessageSound, useBellState } from "./bell";
import { askForPopups, usePopupPermission } from "./popup";

/**
 * Notifications on/off (moved out of the profile menu, developer request
 * 10 Dec 2026): the bell for new messages and order updates, and system
 * pop-ups while the tab is in the background (popup.ts). Turning it on asks
 * the browser "Allow notifications?" once. Shown as a switch on the Settings
 * page and as a bell button on the dashboard; both use this one state.
 */
export function useNotificationToggle() {
  const state = useBellState();
  const popups = usePopupPermission();
  // On but waiting for a click in this tab ("blocked") still counts as on; the hint says what is missing.
  const on = state !== "off";
  const hint =
    state === "blocked"
      ? "Click to allow sound in this tab"
      : on && popups === "default"
        ? "Click to allow pop-ups"
        : on && popups === "denied"
          ? "Pop-ups are blocked in your browser’s site settings"
          : null;
  const toggle = () => {
    // On but pop-ups not asked yet: this click asks (and keeps it on).
    if (on && popups === "default") {
      setMessageSound(true);
      askForPopups();
      return;
    }
    setMessageSound(state !== "on");
    if (state === "off") askForPopups();
  };
  return { on, state, hint, toggle };
}

/** Settings page: a card row with a switch. */
export function NotificationSwitch() {
  const { on, hint, toggle } = useNotificationToggle();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={toggle}
      className="flex w-full items-center gap-4 rounded-[16px] border border-line px-4 py-3.5 text-left outline-none transition-colors hover:bg-black/[0.02] focus-visible:ring-3 focus-visible:ring-brand-blue/40"
    >
      <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", on ? "bg-success/12 text-success" : "bg-black/5 text-text-muted")}>
        {on ? <BellRing className="size-5" strokeWidth={1.8} /> : <BellOff className="size-5" strokeWidth={1.8} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-[1.3]">
        <span className="text-[15px] font-medium text-text-strong">Sound and pop-ups</span>
        <span className={cn("text-[13px]", hint ? "text-seller-orange" : "text-text-muted")}>
          {hint ?? (on ? "On: a bell rings and a pop-up shows for new messages and order updates." : "Off: no bell and no pop-ups.")}
        </span>
      </span>
      <span aria-hidden className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-success" : "bg-black/15")}>
        <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform", on && "translate-x-5")} />
      </span>
    </button>
  );
}

/** Dashboard: a round bell button; ringing bell = on, crossed bell = off. A dot shows when a click is still needed. */
export function NotificationBellButton({ className }: { className?: string }) {
  const { on, hint, toggle } = useNotificationToggle();
  const label = on ? "Notifications on. Turn off" : "Notifications off. Turn on";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={hint ?? (on ? "Notifications are on" : "Notifications are off")}
      onClick={toggle}
      className={cn(
        "relative flex size-11 shrink-0 items-center justify-center rounded-full border outline-none transition-colors focus-visible:ring-3 focus-visible:ring-brand-blue/40",
        on ? "border-side-accent/25 bg-side-accent/8 text-side-accent hover:bg-side-accent/14" : "border-line bg-panel text-text-muted hover:bg-black/4",
        className,
      )}
    >
      {on ? <Bell className="size-5" strokeWidth={1.8} /> : <BellOff className="size-5" strokeWidth={1.8} />}
      {hint ? <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-seller-orange ring-2 ring-panel" /> : null}
    </button>
  );
}
