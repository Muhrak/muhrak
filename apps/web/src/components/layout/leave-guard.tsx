"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { cn } from "@/lib/utils";

/**
 * Unsaved changes guard for the Buyer and Seller Centres (developer request,
 * 8 Dec 2026): leaving a page with changes that are not saved asks first,
 * with Save, Discard and Keep editing.
 *
 * Forms register with `useLeaveGuard(dirty, save)`. One `LeaveGuardHost` in
 * the Centre frame catches link clicks (sidebar, breadcrumbs, account menu,
 * any in-page link) while something is unsaved, before Next.js follows them,
 * and shows the dialog. Closing or reloading the tab gets the browser's own
 * "Leave site?" question (browsers do not allow a custom one there).
 * Not caught: the browser's Back button (Next.js cannot hold it).
 */

interface Entry {
  dirty: boolean;
  /** Saves this form; resolves true when it saved, false when it could not (its errors show on the page). */
  save?: () => Promise<boolean>;
}

const entries = new Map<string, Entry>();

function dirtyEntries(): Entry[] {
  return [...entries.values()].filter((entry) => entry.dirty);
}

/** Register a form. `save` may be left out for forms that cannot be saved from the dialog (then only Discard and Keep editing). */
export function useLeaveGuard(dirty: boolean, save?: () => Promise<boolean>): void {
  const id = useId();
  const latest = useRef<Entry>({ dirty, save });
  useEffect(() => {
    latest.current.dirty = dirty;
    latest.current.save = save;
  });
  useEffect(() => {
    const entry = latest.current;
    entries.set(id, entry);
    return () => {
      entries.delete(id);
    };
  }, [id]);
}

/** Same page (only a #part differs, or nothing): not leaving. */
function leavesPage(url: URL): boolean {
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

export function LeaveGuardHost({ onBlocked }: { onBlocked?: () => void }) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [canSave, setCanSave] = useState(true);
  /** Set while we navigate on purpose (after Save or Discard), so our own navigation is not caught. */
  const leaving = useRef(false);
  const onBlockedRef = useRef(onBlocked);
  useEffect(() => {
    onBlockedRef.current = onBlocked;
  });

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (leaving.current || event.defaultPrevented || event.button !== 0) return;
      // New tab or window: this page stays open, nothing is lost.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target && link.target !== "_self") return;
      if (link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || !leavesPage(url)) return;
      const dirty = dirtyEntries();
      if (dirty.length === 0) return;
      // Stop the click before Next.js follows the link.
      event.preventDefault();
      event.stopPropagation();
      setCanSave(dirty.every((entry) => entry.save));
      setTarget(url.pathname + url.search + url.hash);
      onBlockedRef.current?.();
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (leaving.current || dirtyEntries().length === 0) return;
      event.preventDefault();
      // Older browsers need a value set to show their question.
      event.returnValue = "";
    }
    // Capture on the window: runs before React's own click handling.
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  function go(href: string) {
    leaving.current = true;
    setTarget(null);
    router.push(href);
    // The next page registers its own forms; guard again once we have left.
    window.setTimeout(() => {
      leaving.current = false;
    }, 1500);
  }

  async function saveAndGo() {
    if (!target) return;
    setSaving(true);
    try {
      for (const entry of dirtyEntries()) {
        const saved = entry.save ? await entry.save() : false;
        if (!saved) {
          // Stay: the page shows what went wrong.
          setTarget(null);
          return;
        }
      }
      go(target);
    } finally {
      setSaving(false);
    }
  }

  return target ? (
    <UnsavedChangesDialog
      saving={saving}
      canSave={canSave}
      onSave={() => void saveAndGo()}
      onDiscard={() => go(target)}
      onStay={() => setTarget(null)}
    />
  ) : null;
}

function UnsavedChangesDialog({
  saving,
  canSave,
  onSave,
  onDiscard,
  onStay,
}: {
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const focusRing = "outline-none focus-visible:ring-3 focus-visible:ring-brand-blue/40";
  return (
    <dialog
      ref={ref}
      aria-labelledby="leave-guard-title"
      onCancel={(event) => {
        if (saving) event.preventDefault();
      }}
      onClose={onStay}
      {...backdrop}
      className="m-auto w-[calc(100vw-32px)] max-w-[460px] rounded-[24px] border border-black/8 bg-panel p-0 font-portal text-text-strong shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id="leave-guard-title" className="text-xl leading-[normal] font-medium">
          Save your changes?
        </h2>
        <p className="text-[15px] leading-normal text-text-body">
          {canSave
            ? "You have changes on this page that are not saved yet. Save them before you leave, or discard them."
            : "You have changes on this page that are not saved yet. Leaving now discards them."}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => ref.current?.close()}
            className={cn("mr-auto h-11 rounded-full px-3 text-[15px] font-medium text-text-muted hover:text-text-strong disabled:opacity-50", focusRing)}
          >
            Keep editing
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className={cn("h-11 rounded-full border border-line px-5 text-[15px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-50", focusRing)}
          >
            Discard
          </button>
          {canSave ? (
            <button
              type="button"
              autoFocus
              disabled={saving}
              onClick={onSave}
              className={cn("h-11 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
