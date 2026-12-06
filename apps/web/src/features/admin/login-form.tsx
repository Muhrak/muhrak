"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { useState, type ChangeEvent, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { useForm, useWatch, type UseFormRegisterReturn } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { login } from "@/features/auth/api";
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

/** Dark fields on the admin black (6 Dec 2026). */
const darkInput =
  "h-12 w-full rounded-[12px] border border-white/12 bg-white/[0.05] px-4 text-[15px] text-white outline-none placeholder:text-white/35 transition-colors hover:border-white/20 focus-visible:border-white/40 focus-visible:ring-3 focus-visible:ring-white/15 aria-invalid:border-red-400 [&:-webkit-autofill]:[-webkit-text-fill-color:#fff] [&:-webkit-autofill]:shadow-[inset_0_0_0_100px_#1b1b22]";
const errorText = "text-[13px] leading-[normal] text-red-400";

/**
 * Admin login (/admin/login). The API accepts only admin accounts on this
 * side (403 for a buyer or seller), and the failed-login limits apply as
 * everywhere else. The admin session is separate from the buyer and seller
 * sessions in the same browser (own cookie, own note, own token).
 * There is no sign-up and no "forgot password": admins are created and
 * reset from the command line.
 *
 * Two-factor login (22 Nov 2026): the password AND the 6-digit code from
 * the admin's authenticator app (set up with `pnpm admin 2fa`). Each code
 * works once; wrong codes count as failed logins.
 *
 * 6 Dec 2026 (developer requests): the buyer/seller login layout, all in
 * the admin black, no helper texts; the code as six boxes; a Caps Lock warning.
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
  const [showPassword, setShowPassword] = useState(false);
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
    <form method="post" noValidate onSubmit={handleSubmit((values) => mutation.mutate(values))} className="flex flex-col">
      <div className="flex flex-col gap-[18px]">
        <DarkField id="email" label="Email" error={errors.email?.message}>
          <input id="email" type="email" autoComplete="username" aria-invalid={errors.email ? true : undefined} className={darkInput} {...register("email")} />
        </DarkField>

        <DarkField id="password" label="Password" error={errors.password?.message} note={capsLock ? "Caps Lock is on." : undefined}>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              onKeyDown={watchCapsLock}
              onKeyUp={watchCapsLock}
              className={cn(darkInput, "pr-12")}
              {...register("password", { onBlur: () => setCapsLock(false) })}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-white/55 outline-none hover:text-white focus-visible:ring-3 focus-visible:ring-white/20"
            >
              {showPassword ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
            </button>
          </div>
        </DarkField>

        <CodeBoxes code={code} error={errors.totpCode?.message} field={register("totpCode")} />

        {serverError ? (
          <p role="alert" className="rounded-[12px] bg-red-500/12 px-4 py-3 text-sm text-red-300">
            {serverError}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={mutation.isPending || mutation.isSuccess}
        className="mt-7 flex h-[50px] w-full items-center justify-center rounded-full bg-white text-[15px] font-medium text-sidebar-bg transition-opacity outline-none hover:opacity-90 focus-visible:ring-3 focus-visible:ring-white/30 disabled:pointer-events-none disabled:opacity-60"
      >
        {mutation.isPending || mutation.isSuccess ? "Checking…" : "Log In"}
      </button>
    </form>
  );
}

/** Label, field and an error (or a short note such as Caps Lock), on the dark page. */
function DarkField({ id, label, error, note, children }: { id: string; label: string; error?: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm leading-[normal] font-medium text-white/85">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className={errorText}>
          {error}
        </p>
      ) : note ? (
        <p role="status" className="text-[13px] leading-[normal] text-amber-300">
          {note}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The authenticator code as six boxes. One real input lies on top,
 * invisible, so typing, pasting "123 456" and the phone's one-time-code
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

  const inputProps: ComponentProps<"input"> = {
    id: "totpCode",
    type: "text",
    inputMode: "numeric",
    autoComplete: "one-time-code",
    maxLength: CODE_LENGTH + 2,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? "totpCode-error" : undefined,
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="totpCode" className="text-sm leading-[normal] font-medium text-white/85">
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
                  "flex h-[52px] items-center justify-center rounded-[12px] border bg-white/[0.05] text-[20px] font-medium text-white tabular-nums transition-colors",
                  error ? "border-red-400" : active ? "border-white/50 ring-3 ring-white/15" : digits[index] ? "border-white/25" : "border-white/12",
                  index === 2 && "mr-1.5",
                )}
              >
                {digits[index] ?? (active ? <span className="h-5 w-px animate-pulse bg-white" /> : "")}
              </span>
            );
          })}
        </div>
        <input
          {...inputProps}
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
        <p id="totpCode-error" className={errorText}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
