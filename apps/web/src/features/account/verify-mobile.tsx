"use client";

import { BadgeCheck, ShieldCheck, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  formatOmanMobile,
  PHONE_CODE_EXPIRED,
  PHONE_CODE_INCORRECT,
} from "@/schemas";
import { Modal } from "@/components/forms/oman";
import { focusRing } from "@/features/seller/parts";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useCheckPhoneCode, useSendPhoneCode } from "./api";

/**
 * Mobile verification by SMS code (10 Dec 2026, developer request): a buyer
 * proves they hold the mobile number of a delivery address before the
 * address can be saved or used for an order. The server checks every step
 * (who may send, how often, the code itself); these screens only ask.
 */

const CODE_LENGTH = 6;
const emptyCode = () => Array<string>(CODE_LENGTH).fill("");

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * Send a code to `phone` ("+968XXXXXXXX"), then type it. `onVerified` runs
 * once the server accepts the code (or says the number was already verified).
 * Rendered into the page's side container (outside any form, so its own form
 * never nests, but inside the side's colours).
 */
export function VerifyMobileDialog({
  phone,
  onClose,
  onVerified,
}: {
  phone: string;
  onClose: () => void;
  onVerified: (phone: string) => void;
}) {
  const send = useSendPhoneCode();
  const check = useCheckPhoneCode();
  const [step, setStep] = useState<"send" | "code">("send");
  const [digits, setDigits] = useState<string[]>(emptyCode);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const shown = formatOmanMobile(phone);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (anchor.current)
      setHost(
        anchor.current.closest<HTMLElement>("[data-side]") ?? document.body,
      );
  }, []);

  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  const verified = () => {
    onVerified(phone);
    onClose();
  };

  const sendCode = () => {
    setError(null);
    send.mutate(phone, {
      onSuccess: (result) => {
        if (result.status === "verified") return verified();
        setStep("code");
        setDigits(emptyCode());
        setNow(Date.now());
        setResendAt(Date.now() + result.resendAfterSeconds * 1000);
        window.setTimeout(() => boxes.current[0]?.focus(), 0);
      },
      onError: (failure) =>
        setError(
          messageOf(
            failure,
            "Could not send the code. Check your connection and try again.",
          ),
        ),
    });
  };

  const submitCode = (code: string) => {
    if (code.length !== CODE_LENGTH || check.isPending) return;
    setError(null);
    check.mutate(
      { phone, code },
      {
        onSuccess: verified,
        onError: (failure) => {
          setError(
            messageOf(
              failure,
              "Could not check the code. Check your connection and try again.",
            ),
          );
          setDigits(emptyCode());
          if (
            failure instanceof ApiError &&
            failure.code === PHONE_CODE_EXPIRED
          )
            setResendAt(0);
          if (
            failure instanceof ApiError &&
            failure.code === PHONE_CODE_INCORRECT
          )
            window.setTimeout(() => boxes.current[0]?.focus(), 0);
        },
      },
    );
  };

  const type = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    const next = [...digits];
    if (clean.length > 1) {
      clean
        .slice(0, CODE_LENGTH - index)
        .split("")
        .forEach((digit, offset) => (next[index + offset] = digit));
    } else {
      next[index] = clean;
    }
    setDigits(next);
    if (clean)
      boxes.current[Math.min(CODE_LENGTH - 1, index + clean.length)]?.focus();
    const code = next.join("");
    if (code.length === CODE_LENGTH) submitCode(code);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    submitCode(digits.join(""));
  };

  const primary = cn(
    "h-12 w-full rounded-full bg-side-accent text-base font-semibold text-white hover:opacity-90 disabled:opacity-50",
    focusRing,
  );
  const errorLine = error ? (
    <p role="alert" className="text-[14px] text-destructive">
      {error}
    </p>
  ) : null;

  const portal = host
    ? createPortal(
        <Modal
          title="Verify your mobile"
          onClose={onClose}
          width="max-w-[440px]"
        >
          <div className="flex flex-col items-center gap-4 text-center">
            <span
              aria-hidden
              className="flex size-14 items-center justify-center rounded-full bg-side-accent/10 text-side-accent"
            >
              {step === "send" ? (
                <Smartphone className="size-6" strokeWidth={1.8} />
              ) : (
                <ShieldCheck className="size-6" strokeWidth={1.8} />
              )}
            </span>
            {step === "send" ? (
              <>
                <p className="text-[15px] leading-normal text-text-body">
                  We will send a 6-digit code by SMS to{" "}
                  <span className="font-semibold whitespace-nowrap text-text-strong">
                    {shown}
                  </span>
                  . The courier calls this number on delivery.
                </p>
                {errorLine}
                <button
                  type="button"
                  autoFocus
                  disabled={send.isPending}
                  onClick={sendCode}
                  className={primary}
                >
                  {send.isPending ? "Sending…" : "Send code"}
                </button>
              </>
            ) : (
              <form
                onSubmit={onSubmit}
                noValidate
                className="flex w-full flex-col items-center gap-4"
              >
                <p className="text-[15px] leading-normal text-text-body">
                  Enter the 6-digit code sent to{" "}
                  <span className="font-semibold whitespace-nowrap text-text-strong">
                    {shown}
                  </span>
                  .
                </p>
                <div
                  role="group"
                  aria-label="6-digit code"
                  className="flex gap-2"
                >
                  {digits.map((digit, index) => (
                    <input
                      key={index}
                      ref={(el) => {
                        boxes.current[index] = el;
                      }}
                      aria-label={`Digit ${index + 1}`}
                      aria-invalid={error ? true : undefined}
                      inputMode="numeric"
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      maxLength={CODE_LENGTH}
                      value={digit}
                      disabled={check.isPending}
                      onChange={(event) => type(index, event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Backspace" &&
                          !digits[index] &&
                          index > 0
                        )
                          boxes.current[index - 1]?.focus();
                      }}
                      className="size-12 rounded-[12px] border border-line bg-panel text-center text-xl font-semibold text-text-strong outline-none focus-visible:ring-3 focus-visible:ring-brand-blue/40 disabled:opacity-60 aria-invalid:border-destructive"
                    />
                  ))}
                </div>
                {errorLine}
                <button
                  type="submit"
                  disabled={
                    check.isPending || digits.join("").length !== CODE_LENGTH
                  }
                  className={primary}
                >
                  {check.isPending ? "Checking…" : "Verify"}
                </button>
                <p className="text-[13px] text-text-muted">
                  Didn’t get it?{" "}
                  {wait > 0 ? (
                    <span>Resend in {wait} s</span>
                  ) : (
                    <button
                      type="button"
                      disabled={send.isPending}
                      onClick={sendCode}
                      className={cn(
                        "rounded-sm font-semibold text-side-accent underline-offset-2 hover:underline disabled:opacity-50",
                        focusRing,
                      )}
                    >
                      {send.isPending ? "Sending…" : "Resend code"}
                    </button>
                  )}
                </p>
              </form>
            )}
          </div>
        </Modal>,
        host,
      )
    : null;
  return (
    <>
      <span ref={anchor} hidden />
      {portal}
    </>
  );
}

/** A green tick for a verified mobile (the word on hover and for screen readers). */
export function VerifiedMark({ className }: { className?: string }) {
  return (
    <span
      title="Mobile verified"
      className={cn("inline-flex items-center text-success", className)}
    >
      <BadgeCheck aria-hidden className="size-4" strokeWidth={2} />
      <span className="sr-only">Mobile verified</span>
    </span>
  );
}

/**
 * Next to a saved number: a tick when verified, else a "Verify" button that
 * opens the code screens. Nothing when SMS verification is switched off.
 */
export function MobileVerifyStatus({
  phone,
  verified,
  required,
  className,
}: {
  phone: string;
  verified: boolean;
  required: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (verified) return <VerifiedMark className={className} />;
  if (!required) return null;
  return (
    <span className={cn("inline-flex items-center", className)}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "rounded-sm text-[13px] font-semibold text-side-accent underline-offset-2 hover:underline",
          focusRing,
        )}
      >
        Verify
      </button>
      {open ? (
        <VerifyMobileDialog
          phone={phone}
          onClose={() => setOpen(false)}
          onVerified={() => undefined}
        />
      ) : null}
    </span>
  );
}
