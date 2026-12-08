"use client";

import { useSyncExternalStore } from "react";
import { isBellOn } from "./bell";

/**
 * System pop-ups for new messages and order updates (developer request,
 * 8 Dec 2026), next to the bell, while a Buyer or Seller Centre tab is open.
 * The browser asks "Allow notifications?" when the person turns the
 * notifications switch on (a click is needed for the question). Pop-ups show
 * only when the Muhrak tab is in the background or another window has focus:
 * in the tab itself the bell and the page are enough. Nothing leaves the
 * browser (no push service); with every Muhrak tab closed there are no
 * pop-ups. The account menu's switch turns the bell and pop-ups off together.
 */

export type PopupPermission = NotificationPermission | "unsupported";

const listeners = new Set<() => void>();

function permission(): PopupPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // The person may change it in the browser's site settings: read it again when they come back to the tab.
  window.addEventListener("focus", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("focus", listener);
  };
}

/** "granted", "denied" (blocked in the browser's settings), "default" (not asked yet) or "unsupported". */
export function usePopupPermission(): PopupPermission {
  return useSyncExternalStore(subscribe, permission, () => "default");
}

/** Ask "Allow notifications?" once. Call from a click (browsers ignore it otherwise). */
export function askForPopups(): void {
  if (permission() !== "default") return;
  try {
    void Notification.requestPermission().then(
      () => listeners.forEach((listener) => listener()),
      () => {},
    );
  } catch {
    // Old Safari: callback form only, or no permission prompt at all.
  }
}

/**
 * One pop-up. `tag` replaces an earlier pop-up with the same tag (no pile of
 * pop-ups for one chat or one order). Clicking it brings the tab forward and
 * opens `open`.
 */
export function showPopup(input: { title: string; body: string; tag: string; open: () => void }): void {
  if (!isBellOn() || permission() !== "granted") return;
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  try {
    const popup = new Notification(input.title, { body: input.body, tag: input.tag, icon: "/favicon.ico" });
    popup.onclick = () => {
      window.focus();
      input.open();
      popup.close();
    };
  } catch {
    // Chrome on Android allows pop-ups only from a service worker (not built): the bell still rings there.
  }
}
