"use client";

import { Lock, ShieldCheck, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { formatOmanMobile, OMAN_DIAL_CODE } from "@/schemas";
import { InlineAlert } from "@/components/ui/alert";
import { useBackdropClose } from "@/components/ui/use-backdrop-close";
import { cn } from "@/lib/utils";

/**
 * Oman-only form pieces (10 Dec 2026, developer request: Muhrak works in
 * Oman for now): a phone box with a fixed +968, a locked "Oman" country
 * field, and the mobile verification screens (UI only until an SMS provider
 * is connected: nothing is sent and no number is marked verified).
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

/** "Not verified" next to a number, with a Verify button that opens the verification screens. */
export function MobileVerifyStatus({ phone, className }: { phone: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2 py-0.5 text-[12px] font-medium text-text-muted">Not verified</span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-sm text-[13px] font-semibold text-side-accent underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-brand-blue/40"
      >
        Verify
      </button>
      {open ? <VerifyMobileDialog phone={phone} onClose={() => setOpen(false)} /> : null}
    </span>
  );
}

/**
 * The mobile verification screens: send a code, then type the 6 digits.
 * UI only for now (no SMS provider yet): "Send code" sends nothing and says
 * so, and the code step cannot be submitted, so no number is ever shown as
 * verified without a real check.
 */
export function VerifyMobileDialog({ phone, onClose }: { phone: string; onClose: () => void }) {
  const [step, setStep] = useState<"send" | "code">("send");
  const [digits, setDigits] = useState<string[]>(() => Array(6).fill(""));
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const shown = formatOmanMobile(phone);

  const type = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    setDigits((current) => {
      const next = [...current];
      if (clean.length > 1) {
        clean.slice(0, 6 - index).split("").forEach((digit, offset) => (next[index + offset] = digit));
      } else {
        next[index] = clean;
      }
      return next;
    });
    if (clean) boxes.current[Math.min(5, index + clean.length)]?.focus();
  };

  return (
    <Modal title="Verify your mobile" onClose={onClose} width="max-w-[440px]">
      <div className="flex flex-col items-center gap-4 text-center">
        <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-side-accent/10 text-side-accent">
          {step === "send" ? <Smartphone className="size-6" strokeWidth={1.8} /> : <ShieldCheck className="size-6" strokeWidth={1.8} />}
        </span>
        {step === "send" ? (
          <>
            <p className="text-[15px] leading-normal text-text-body">
              We will send a 6-digit code by SMS to <span className="font-semibold whitespace-nowrap text-text-strong">{shown}</span>.
            </p>
            <button
              type="button"
              autoFocus
              onClick={() => setStep("code")}
              className="h-12 w-full rounded-full bg-side-accent text-base font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-brand-blue/40"
            >
              Send code
            </button>
          </>
        ) : (
          <>
            <InlineAlert tone="info" size="sm" title="SMS codes are not switched on yet, so no code was sent." className="text-left">
              Mobile verification opens soon. Your number is saved and the courier can still call it.
            </InlineAlert>
            <p className="text-[15px] leading-normal text-text-body">
              Enter the 6-digit code sent to <span className="font-semibold whitespace-nowrap text-text-strong">{shown}</span>.
            </p>
            <div role="group" aria-label="6-digit code" className="flex gap-2">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    boxes.current[index] = el;
                  }}
                  aria-label={`Digit ${index + 1}`}
                  inputMode="numeric"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  maxLength={6}
                  value={digit}
                  onChange={(event) => type(index, event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Backspace" && !digits[index] && index > 0) boxes.current[index - 1]?.focus();
                  }}
                  className="size-12 rounded-[12px] border border-line bg-panel text-center text-xl font-semibold text-text-strong outline-none focus-visible:ring-3 focus-visible:ring-brand-blue/40"
                />
              ))}
            </div>
            <button
              type="button"
              disabled
              title="Mobile verification opens soon"
              className="h-12 w-full rounded-full bg-side-accent text-base font-semibold text-white disabled:opacity-40"
            >
              Verify
            </button>
            <p className="text-[13px] text-text-muted">Didn’t get it? Resend code (available once SMS is switched on).</p>
          </>
        )}
      </div>
    </Modal>
  );
}

/** A modal card (native <dialog>: focus stays inside; Escape and a click on the backdrop close it). */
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
      onClose={onClose}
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
