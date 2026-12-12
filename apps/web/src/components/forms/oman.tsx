"use client";

import { Lock } from "lucide-react";
import { useEffect, useRef, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { OMAN_DIAL_CODE, OMAN_GOVERNORATES } from "@/schemas";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { cn } from "@/lib/utils";

/**
 * Oman-only form pieces (10 Dec 2026, developer request: Muhrak works in
 * Oman for now): a phone box with a fixed +968 and a locked "Oman" country
 * field. (The SMS verification screens are in features/account/verify-mobile.)
 */

const focusWithin = "focus-within:ring-3 focus-within:ring-brand-blue/40";

/**
 * A phone box with "+968" fixed in front; the field holds only the 8 local
 * digits. Give it the form's input class; it takes `register(...)` like an input.
 */
export function OmanPhoneInput({
  className,
  ref,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { ref?: Ref<HTMLInputElement>; className?: string }) {
  return (
    <div
      className={cn(
        className,
        "flex items-stretch gap-0 overflow-hidden p-0 has-[input[aria-invalid=true]]:border-destructive",
        focusWithin,
      )}
    >
      <span aria-hidden className="flex shrink-0 items-center border-r border-current/10 px-3.5 text-[15px] font-medium text-text-muted select-none">
        {OMAN_DIAL_CODE}
      </span>
      <input
        ref={ref}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="9123 4567"
        maxLength={9}
        {...props}
        className="min-w-0 flex-1 bg-transparent px-3.5 text-inherit outline-none placeholder:text-text-subtle"
      />
    </div>
  );
}

/** The 8 local digits typed in an OmanPhoneInput -> "+968XXXXXXXX" for the API. */
export function withDialCode(local: string): string {
  return `${OMAN_DIAL_CODE}${local.replace(/\D/g, "")}`;
}

/** Form check for the local part of an Oman mobile number. */
export function isOmanMobileDigits(local: string): boolean {
  return /^[79]\d{7}$/.test(local.replace(/[\s-]/g, ""));
}

/** Country, locked to Oman for now: shown, not chosen. Give it the form's input class. */
/**
 * Suggestions for a "Deliver to (city)" field: every wilayat of Oman, for
 * the browser's own list under the input (`list={id}`). A suggestion only:
 * a town that is not a wilayat can still be typed (12 Dec 2026).
 */
export function OmanCityList({ id }: { id: string }) {
  const names = [...new Set(OMAN_GOVERNORATES.flatMap((item) => item.wilayats))].sort();
  return (
    <datalist id={id}>
      {names.map((name) => (
        <option key={name} value={name} />
      ))}
    </datalist>
  );
}

export function LockedCountryInput({ id, className }: { id: string; className?: string }) {
  return (
    <div className="relative flex">
      <input id={id} readOnly value="Oman" aria-describedby={`${id}-locked`} className={cn(className, "pr-11")} />
      <Lock aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-text-subtle" strokeWidth={1.8} />
      <span id={`${id}-locked`} className="sr-only">
        Muhrak delivers in Oman only for now.
      </span>
    </div>
  );
}

/**
 * A modal card (native <dialog>: focus stays inside; Escape and a click on
 * the backdrop close it). Safe to open one over another: only this dialog's
 * own close event calls `onClose` (React passes a nested dialog's events up).
 */
export function Modal({
  title,
  description,
  onClose,
  children,
  width = "max-w-[560px]",
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useBackdropClose(ref);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      {...backdrop}
      className={cn(
        "m-auto max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] overflow-y-auto rounded-[24px] border border-black/8 bg-panel p-0 text-text-strong shadow-[0_30px_80px_rgba(10,11,18,0.18)] backdrop:bg-[rgba(10,11,18,0.45)]",
        width,
      )}
    >
      <div className="flex flex-col gap-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-xl leading-[normal] font-medium">{title}</h2>
            {description ? <p className="text-[14px] text-text-muted">{description}</p> : null}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="-mt-1 -mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-text-muted outline-none hover:bg-black/5 hover:text-text-strong focus-visible:ring-3 focus-visible:ring-brand-blue/40"
          >
            <span aria-hidden className="text-2xl leading-none">×</span>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
