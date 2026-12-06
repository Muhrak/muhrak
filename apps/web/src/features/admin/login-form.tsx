"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { LockKeyhole } from "lucide-react";
import { useState, type ChangeEvent, type KeyboardEvent } from "react";
import { useForm, useWatch, type UseFormRegisterReturn } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { login } from "@/features/auth/api";
import { primaryButtonClass } from "@/features/auth/auth-shell";
import { Field, FormError, PasswordField } from "@/features/auth/field";
import { SignedOutOnly } from "@/features/auth/guards";
import { saveSession } from "@/features/auth/session";

const CODE_LENGTH = 6;

const formSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter your email"),
  password: z.string().min(1, "Enter your password").max(200),
  totpCode: z
    .string()
    .max(20)
    // Apps show the code as "123 456": spaces are ignored.
    .transform((value) => value.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app")),
});

/**
 * Admin login (/admin/login), in the same layout as the buyer and seller
 * logins (developer request, 6 Dec 2026). The API accepts only admin
 * accounts on this side (403 for a buyer or seller), and the failed-login
 * limits apply as everywhere else. The admin session is separate from the
 * buyer and seller sessions in the same browser (own cookie, own note, own
 * token). There is no sign-up and no "forgot password": admins are created
 * and reset from the command line.
 *
 * Two-factor login (22 Nov 2026): the password AND the 6-digit code from
 * the admin's authenticator app (set up with `pnpm admin 2fa`). Each code
 * works once; wrong codes count as failed logins.
 */
export function LoginForm() {
  return (
    <SignedOutOnly side="admin">
      <LoginFormBody />
    </SignedOutOnly>
  );
}

/**
 * State lives inside SignedOutOnly so every sign-in or sign-out starts a
 * fresh, empty form (Next.js keeps visited pages alive; state above the
 * gate survived logout with the password still filled in).
 */
function LoginFormBody() {
  const {
    register,
    handleSubmit,
    resetField,
    control,
    formState: { errors },
  } = useForm({ resolver: zodResolver(formSchema), defaultValues: { email: "", password: "", totpCode: "" } });
  const code = useWatch({ control, name: "totpCode" }) ?? "";
  const [capsLock, setCapsLock] = useState(false);
  const mutation = useMutation({
    mutationFn: (values: z.infer<typeof formSchema>) => login({ ...values, role: "admin" }),
    // SignedOutOnly then sends the admin on (to `next` if it is an /admin/ page).
    onSuccess: (response) => saveSession("admin", response),
    // A code is used up once tried (right or wrong): clear it for the next one.
    onError: () => resetField("totpCode"),
  });
  const serverError = mutation.error
    ? mutation.error instanceof ApiError
      ? mutation.error.message
      : "Something went wrong. Please try again."
    : undefined;

  /** Long admin passwords: warn while Caps Lock is on. */
  function watchCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState("CapsLock"));
  }

  return (
    <div className="flex flex-col">
      <form method="post" noValidate onSubmit={handleSubmit((values) => mutation.mutate(values))} className="flex flex-col">
        <div className="flex flex-col gap-[18px]">
          <Field id="email" label="Work email" type="email" autoComplete="username" placeholder="eg. name@muhrak.com" error={errors.email?.message} {...register("email")} />
          <PasswordField
            id="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={errors.password?.message}
            hint={capsLock ? "Caps Lock is on." : undefined}
            onKeyDown={watchCapsLock}
            onKeyUp={watchCapsLock}
            {...register("password", { onBlur: () => setCapsLock(false) })}
          />
          <CodeBoxes code={code} error={errors.totpCode?.message} field={register("totpCode")} />
          <FormError message={serverError} />
        </div>

        <Button type="submit" disabled={mutation.isPending || mutation.isSuccess} className={`mt-7 ${primaryButtonClass}`}>
          {mutation.isPending || mutation.isSuccess ? "Checking…" : "Log In"}
        </Button>
      </form>

      <div className="mt-6 flex items-start gap-2.5 rounded-[14px] bg-black/[0.035] px-4 py-3 text-[13px] leading-snug text-ink-tertiary">
        <LockKeyhole aria-hidden className="mt-px size-4 shrink-0 text-ink-secondary" />
        <p>
          For Muhrak staff only. There is no sign-up or password reset here: if you lost your password or authenticator, ask the platform owner to reset
          your access.
        </p>
      </div>
    </div>
  );
}

/**
 * The authenticator code as six boxes (6 Dec 2026). One real input lies on
 * top, invisible, so typing, pasting "123 456" and the phone's one-time-code
 * autofill all work; the boxes only show the digits and where the next one goes.
 */
function CodeBoxes({ code, error, field }: { code: string; error?: string; field: UseFormRegisterReturn<"totpCode"> }) {
  const [focused, setFocused] = useState(false);
  const digits = code.replace(/\D/g, "").slice(0, CODE_LENGTH);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    // Digits only, at most six (a pasted "123 456" becomes "123456").
    event.target.value = event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    void field.onChange(event);
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="totpCode" className="text-sm leading-[normal] font-medium text-ink">
        Authenticator code
      </label>
      <div className="relative">
        <div aria-hidden className="grid grid-cols-6 gap-2">
          {Array.from({ length: CODE_LENGTH }, (_, index) => {
            const active = focused && (index === digits.length || (digits.length === CODE_LENGTH && index === CODE_LENGTH - 1));
            return (
              <span
                key={index}
                className={cn(
                  "flex h-[52px] items-center justify-center rounded-[12px] border bg-white text-[20px] font-medium text-ink tabular-nums transition-colors",
                  error ? "border-destructive" : active ? "border-ink ring-3 ring-ring/30" : digits[index] ? "border-black/30" : "border-black/14",
                  index === 2 && "mr-1.5",
                )}
              >
                {digits[index] ?? (active ? <span className="h-5 w-px animate-pulse bg-ink" /> : "")}
              </span>
            );
          })}
        </div>
        <input
          id="totpCode"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH + 2}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "totpCode-error" : "totpCode-hint"}
          {...field}
          onChange={onChange}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            setFocused(false);
            void field.onBlur(event);
          }}
          className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        />
      </div>
      {error ? (
        <p id="totpCode-error" className="text-[13px] leading-[normal] text-destructive">
          {error}
        </p>
      ) : (
        <p id="totpCode-hint" className="text-[13px] leading-[normal] text-ink-tertiary">
          From the authenticator app on your phone. A new code every 30 seconds.
        </p>
      )}
    </div>
  );
}
