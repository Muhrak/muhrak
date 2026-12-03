"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { EMAIL_NOT_VERIFIED, GOOGLE_SIGN_IN_ERRORS, loginSchema, type GoogleSignInErrorCode, type LoginInput } from "@/schemas";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { completeGoogleSignIn, login } from "./api";
import { GoogleButton, OrDivider, primaryButtonClass } from "./auth-shell";
import { Field, FormError, PasswordField } from "./field";
import { applyApiError } from "./form-errors";
import { SignedOutOnly } from "./guards";
import { RESET_PATH, SIGNUP_PATH, type PortalSide } from "./paths";
import { saveSession } from "./session";
import { VerifyCodeStep } from "./verify-email";

const FIELDS = ["email", "password"] as const;

/** The form collects email and password; the side comes from the page. */
const formSchema = loginSchema.omit({ role: true });

/**
 * Login for one side. STRICT RULE: buyer and seller are separate; the API
 * refuses an account from the other side, and the session is stored only
 * on this side. After login, SignedOutOnly sends the user on.
 */
export function LoginForm({ side }: { side: PortalSide }) {
  return (
    <SignedOutOnly side={side}>
      <LoginFormBody side={side} />
    </SignedOutOnly>
  );
}

/**
 * The form and its state live INSIDE SignedOutOnly on purpose: Next.js keeps
 * visited pages alive in the background, so state held above the gate
 * survived sign-out (button stuck on "Logging in…", email and password
 * still filled in). Inside, every sign-in or sign-out remounts a fresh,
 * empty form.
 */
function LoginFormBody({ side }: { side: PortalSide }) {
  const google = useGoogleReturn(side);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { email: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: (input: Omit<LoginInput, "role">) => login({ ...input, role: side }),
    onSuccess: (session) => saveSession(side, session),
    onError: (error) => applyApiError(error, setError, FIELDS),
  });
  // Right password, email not verified yet: switch to the code step (a fresh code is sent).
  const unverifiedEmail =
    mutation.error instanceof ApiError && mutation.error.code === EMAIL_NOT_VERIFIED ? mutation.variables?.email : undefined;
  if (unverifiedEmail) return <VerifyCodeStep email={unverifiedEmail} side={side} sendOnOpen />;
  if (google.busy) {
    return (
      <p role="status" className="py-16 text-center text-sm text-ink-tertiary">
        Signing you in with Google…
      </p>
    );
  }

  return (
    <div className="flex flex-col">
      {side === "buyer" ? (
        <>
          <GoogleButton next={google.next} />
          {google.error ? (
            <div className="mt-3">
              <FormError message={google.error} />
            </div>
          ) : null}
          <div className="mt-5">
            <OrDivider />
          </div>
        </>
      ) : null}

      <form method="post" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate className={side === "buyer" ? "mt-5 flex flex-col" : "flex flex-col"}>
        <div className="flex flex-col gap-[18px]">
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            placeholder={side === "seller" ? "eg. ahmed@alnoorparts.om" : "eg. khalid@email.com"}
            error={errors.email?.message}
            {...register("email")}
          />
          <PasswordField
            id="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={errors.password?.message}
            footer={
              <Link
                href={RESET_PATH[side]}
                className="justify-self-end rounded-sm text-[13px] leading-[normal] font-medium text-ink outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                Forgot password?
              </Link>
            }
            {...register("password")}
          />
          <FormError message={errors.root?.server?.message} />
        </div>

        <Button type="submit" disabled={mutation.isPending || mutation.isSuccess} className={`mt-7 ${primaryButtonClass}`}>
          {mutation.isPending || mutation.isSuccess ? "Logging in…" : "Log In"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm leading-[normal] text-ink-tertiary">
        {side === "seller" ? "New to selling on Muhrak?" : "Don’t have an account?"}{" "}
        <Link href={SIGNUP_PATH[side]} className="font-medium text-ink hover:underline">
          Sign up
        </Link>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- back from Google (buyers, 3 Dec 2026)

const GOOGLE_MESSAGES: Record<GoogleSignInErrorCode, string> = {
  unavailable: "Google sign-in is not available right now. Log in with your email and password.",
  cancelled: "Google sign-in was cancelled.",
  expired: "That Google sign-in took too long or was started in another browser. Please try again.",
  wrong_side: "This email belongs to a seller account. Log in on the seller side.",
  suspended: "This account is suspended. Check your email for the reason, or contact Muhrak.",
  failed: "Google sign-in did not work. Please try again, or log in with your email.",
};

function googleMessage(code: string): string {
  return (GOOGLE_SIGN_IN_ERRORS as readonly string[]).includes(code) ? GOOGLE_MESSAGES[code as GoogleSignInErrorCode] : GOOGLE_MESSAGES.failed;
}

/** Remove the Google markers from the address (a reload must not repeat them); `next` stays. */
function dropGoogleParams() {
  const params = new URLSearchParams(window.location.search);
  params.delete("google");
  params.delete("google_error");
  const query = params.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
}

/**
 * The API sends the buyer back to /buyer/login?google=done (session cookie
 * set) or ?google_error=<code>. Read once when the form starts (the same on
 * the server and in the browser), so removing the markers from the address
 * afterwards does not hide the message.
 */
function useGoogleReturn(side: PortalSide): { busy: boolean; error?: string; next: string | null } {
  const params = useSearchParams();
  const [initial] = useState(() => {
    const error = side === "buyer" ? params.get("google_error") : null;
    return {
      next: params.get("next"),
      done: side === "buyer" && params.get("google") === "done",
      error: error ? googleMessage(error) : undefined,
    };
  });
  const [failed, setFailed] = useState<string>();

  useEffect(() => {
    if (initial.error) dropGoogleParams();
    if (!initial.done) return;
    completeGoogleSignIn()
      .then((session) => {
        if (session.user.role !== "buyer") throw new Error("Not a buyer session");
        // Signed in: SignedOutOnly now moves on to `next` or the buyer's home.
        saveSession("buyer", session);
      })
      .catch(() => {
        dropGoogleParams();
        setFailed(GOOGLE_MESSAGES.failed);
      });
  }, [initial]);

  return { busy: initial.done && !failed, error: failed ?? initial.error, next: initial.next };
}
