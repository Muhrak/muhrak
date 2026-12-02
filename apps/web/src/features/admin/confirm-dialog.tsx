"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { focusRing } from "./sellers/parts";

/**
 * A confirm dialog for admin actions that ask for a written reason and the
 * admin's password again (2 Dec 2026: Garage removal, the AI switch). The
 * caller runs the action; a failure keeps the dialog open with the message.
 */
export function ConfirmDialog({
  title,
  summary,
  reasonLabel,
  reasonMin,
  reasonMax,
  confirmLabel,
  danger,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  summary: string;
  reasonLabel: string;
  reasonMin: number;
  reasonMax: number;
  confirmLabel: string;
  danger: boolean;
  pending: boolean;
  error: unknown;
  onConfirm: (input: { reason: string; password: string }, done: { failed: () => void }) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState<string>();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const pendingRef = useRef(pending);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    pendingRef.current = pending;
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    reasonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pendingRef.current) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const close = () => {
    if (!pending) onClose();
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setLocalError(undefined);
    if (reason.trim().length < reasonMin) return setLocalError(`Write at least ${reasonMin} characters.`);
    if (!password) return setLocalError("Enter your password.");
    onConfirm({ reason: reason.trim(), password }, { failed: () => setPassword("") });
  }

  const message = localError ?? (error ? (error instanceof ApiError ? error.message : "Something went wrong. Please try again.") : undefined);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[90dvh] w-full max-w-[480px] flex-col gap-4 overflow-y-auto rounded-[24px] bg-panel px-6 py-6 font-portal">
        <h2 id={titleId} className="text-xl leading-[normal] font-medium text-text-strong">
          {title}
        </h2>
        <p className="text-sm leading-[1.45] text-text-body">{summary}</p>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor={`${titleId}-reason`} className="text-[13px] leading-[normal] text-text-muted">
              {reasonLabel}
            </label>
            <textarea
              ref={reasonRef}
              id={`${titleId}-reason`}
              rows={3}
              maxLength={reasonMax}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setLocalError(undefined);
              }}
              className={cn("w-full resize-none rounded-[12px] border border-line px-[15px] py-3 text-[15px] leading-[1.4] text-text-strong", focusRing)}
            />
            <p className="text-xs text-text-subtle">At least {reasonMin} characters</p>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${titleId}-password`} className="text-[13px] leading-[normal] text-text-muted">
              Your admin password
            </label>
            <input
              id={`${titleId}-password`}
              type="password"
              autoComplete="current-password"
              maxLength={200}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setLocalError(undefined);
              }}
              className={cn("h-[46px] w-full rounded-[12px] border border-line px-[15px] text-[15px] text-text-strong", focusRing)}
            />
          </div>
          {message ? (
            <p role="alert" className="rounded-[12px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {message}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={close}
              disabled={pending}
              className={cn("h-9 rounded-full border border-black/30 px-4 text-[13px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
            >
              Back
            </button>
            <button
              type="submit"
              disabled={pending}
              className={cn("h-9 rounded-full px-4 text-[13px] font-medium text-white hover:opacity-90 disabled:opacity-60", danger ? "bg-destructive" : "bg-sidebar-bg", focusRing)}
            >
              {pending ? "Working…" : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
