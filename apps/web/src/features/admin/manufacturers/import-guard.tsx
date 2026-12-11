"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { cn } from "@/lib/utils";
import { focusRing } from "../sellers/parts";
import { primaryButton, secondaryButton } from "./manufacturers-page";

/**
 * Keeps a running import on screen (developer report, 11 Dec 2026: switching
 * pages or tabs during an import lost it). While `running`:
 * - a click on a link to another page asks first: Stay, or Cancel import
 *   (the import stops after the step it is on, then the page changes);
 * - closing or reloading the tab gets the browser's own "Leave site?";
 * - a Web Lock is held, so Chrome does not freeze or discard the tab while
 *   it is in the background (Memory Saver);
 * - a note in sessionStorage says an import is running, so if the page is
 *   lost anyway (browser Back, a crash) the next visit says so; starting the
 *   same folder again continues, because what is in is skipped.
 */

const RUNNING_KEY = "muhrak.admin.import.running";

export function useImportGuard(running: boolean, label: string | null, onCancel: () => void) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);
  const [interrupted, setInterrupted] = useState<string | null>(null);
  const runningRef = useRef(running);
  const leaving = useRef(false);
  useEffect(() => {
    runningRef.current = running;
  });

  // An import that was cut off on an earlier visit.
  useEffect(() => {
    try {
      const left = window.sessionStorage.getItem(RUNNING_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser on mount
      if (left) setInterrupted(left);
    } catch {
      // Storage blocked: nothing to show.
    }
  }, []);

  useEffect(() => {
    if (!running) return;
    try {
      window.sessionStorage.setItem(RUNNING_KEY, label ?? "a batch");
    } catch {
      // Storage blocked: the guard still works without the note.
    }
    // Held until the import ends: Chrome does not freeze or discard a tab holding a lock.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    void navigator.locks?.request("muhrak-manufacturer-import", () => held).catch(() => {});
    return () => {
      release();
      try {
        window.sessionStorage.removeItem(RUNNING_KEY);
      } catch {
        // ignore
      }
    };
  }, [running, label]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (!runningRef.current || leaving.current || event.defaultPrevented || event.button !== 0) return;
      // New tab or window: this page stays open, the import goes on.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(url.pathname + url.search + url.hash);
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!runningRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  function cancelAndLeave() {
    if (!target) return;
    onCancel();
    leaving.current = true;
    setTarget(null);
    router.push(target);
  }

  const dialog = target ? <ImportRunningDialog onStay={() => setTarget(null)} onCancel={cancelAndLeave} /> : null;
  return { dialog, interrupted, dismissInterrupted: () => setInterrupted(null) };
}

function ImportRunningDialog({ onStay, onCancel }: { onStay: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="import-running-title"
      onClose={onStay}
      {...backdrop}
      className="m-auto w-[calc(100vw-32px)] max-w-[460px] rounded-[24px] border border-black/8 bg-panel p-0 font-portal text-text-strong shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id="import-running-title" className="text-xl leading-[normal] font-medium">
          The import is still running
        </h2>
        <p className="text-[15px] leading-normal text-text-body">
          Stay on this page until it finishes. If you leave, the import stops after the step it is on; what was added stays, and starting the same
          folder again continues from there.
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={onCancel} className={cn(secondaryButton, focusRing)}>
            Cancel import
          </button>
          <button type="button" autoFocus onClick={() => ref.current?.close()} className={cn(primaryButton, focusRing)}>
            Stay
          </button>
        </div>
      </div>
    </dialog>
  );
}
