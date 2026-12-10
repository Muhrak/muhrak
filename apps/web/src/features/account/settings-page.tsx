"use client";

import { PageTitle } from "@/components/layout/page-title";
import { useLeaveGuard } from "@/components/layout/leave-guard";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { updateProfileSchema, type PublicUser } from "@/schemas";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { FormError } from "@/features/auth/field";
import { applyApiError } from "@/features/auth/form-errors";
import { useCurrentUser } from "@/features/auth/hooks";
import { LOGIN_PATH } from "@/features/auth/paths";
import { clearSession } from "@/features/auth/session";
import { ConfirmDialog } from "@/features/seller/confirm-dialog";
import { describedBy, FieldBlock, focusRing, inputClass } from "@/features/seller/parts";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { NotificationSwitch } from "@/features/chat/notification-toggle";
import { useChangePassword, useSignOutEverywhere, useUpdateProfile } from "./api";

/**
 * Account settings (29 Nov 2026): the name on the account, the password, and
 * signing out of every device. The sign-in email is shown but cannot be
 * changed here (a new address would need its own verification).
 *
 * Buyer side (10 Dec 2026, developer request): name, email, password and the
 * saved delivery address moved to the Account page (account-page.tsx); the
 * buyer's Settings keeps the signed-in devices and points to Account.
 */

export type MarketSide = "buyer" | "seller";

// Same pills as the dashboard ("Browse parts" / "Ask Muhrak AI").
export const pill = "flex h-[52px] w-fit items-center justify-center gap-2 rounded-full px-7 text-base leading-[normal] font-semibold whitespace-nowrap transition-opacity disabled:opacity-50";
export const primaryButton = cn(pill, "bg-side-accent text-white hover:opacity-90", focusRing);
export const dangerButton = cn(pill, "border-[1.5px] border-destructive text-destructive hover:bg-destructive/8", focusRing);

export function SettingsPage({ side }: { side: MarketSide }) {
  const user = useCurrentUser(side);
  if (!user) return <Spinner label="Loading your account" className="py-16" />;
  const memberSince = new Date(user.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  // Laid out like the dashboard (developer request, 29 Nov 2026): white cards on the page background.
  // Fits the screen without scrolling (2 Dec 2026): the title sits on the page like Products, not in its own card.
  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle icon="cog" section="Account" title="Settings" description={<>{side === "buyer" ? "Buyer" : "Seller"} account · member since {memberSince}</>} />
      {side === "buyer" ? (
        <Section title="Your account" description="Your name, email, password and delivery addresses are on the Account page." className="sm:flex-row sm:items-center sm:justify-between">
          <Link href="/buyer/account" className={cn(pill, "shrink-0 border-[1.5px] border-line text-text-strong hover:bg-surface", focusRing)}>
            Open Account
          </Link>
        </Section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <ProfileSection side={side} user={user} />
          <PasswordSection side={side} />
        </div>
      )}
      <Section title="Notifications" description="A bell and a pop-up for new messages and order updates, on this browser. You can also switch it with the bell on your dashboard.">
        <NotificationSwitch />
      </Section>
      <SessionsSection side={side} />
    </div>
  );
}

/** A dashboard card: 24 px radius, white, title like "My requests". */
export function Section({ title, description, children, className }: { title: string; description: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("flex flex-col gap-4 rounded-[24px] bg-panel shadow-raised px-6 py-5 sm:px-7", className)}>
      <div className="flex flex-col gap-1.5 leading-[normal]">
        <h2 className="text-xl font-medium tracking-[-0.01em] text-text-strong">{title}</h2>
        <p className="text-[15px] text-text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- profile

const profileForm = updateProfileSchema;
type ProfileValues = z.infer<typeof profileForm>;

export function ProfileSection({ side, user }: { side: MarketSide; user: PublicUser }) {
  const toast = useToast();
  const save = useUpdateProfile(side);
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileForm), defaultValues: { fullName: user.fullName } });
  const { errors, isDirty } = form.formState;

  // Another tab (or the server) changed the name: show it unless this form has unsaved edits.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset({ fullName: user.fullName });
  }, [user.fullName, form]);

  const submit = form.handleSubmit((values) =>
    save.mutate(values, {
      onSuccess: (saved) => {
        form.reset({ fullName: saved.fullName });
        toast.success("Name saved.");
      },
      onError: (error) => applyApiError(error, form.setError, ["fullName"]),
    }),
  );

  // Leaving with an unsaved name asks first (8 Dec 2026); Save there saves the name.
  useLeaveGuard(isDirty, () =>
    new Promise<boolean>((resolve) => {
      void form.handleSubmit(
        (values) =>
          save.mutate(values, {
            onSuccess: (saved) => {
              form.reset({ fullName: saved.fullName });
              resolve(true);
            },
            onError: (error) => {
              applyApiError(error, form.setError, ["fullName"]);
              resolve(false);
            },
          }),
        () => resolve(false),
      )();
    }),
  );

  return (
    <Section title="Profile" description={side === "buyer" ? "Sellers see this name on your requests and orders." : "Buyers see this name in chats and on your quotations."}>
      <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-3.5">
        <FieldBlock id="settings-name" label="Full name" error={errors.fullName?.message}>
          <input
            id="settings-name"
            autoComplete="name"
            maxLength={120}
            aria-invalid={errors.fullName ? true : undefined}
            aria-describedby={describedBy("settings-name", errors.fullName?.message)}
            className={inputClass}
            {...form.register("fullName")}
          />
        </FieldBlock>
        <FieldBlock id="settings-email" label="Email" hint="You sign in with this email. It cannot be changed here.">
          <input id="settings-email" value={user.email} readOnly aria-describedby="settings-email-hint" className={inputClass} />
        </FieldBlock>
        <FormError message={errors.root?.server?.message} />
        <div className="mt-auto pt-2">
          <button type="submit" disabled={!isDirty || save.isPending} className={primaryButton}>
            {save.isPending ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </Section>
  );
}

// ---------------------------------------------------------------- password

const passwordForm = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password").max(200),
    newPassword: z.string().min(10, "At least 10 characters").max(200, "At most 200 characters"),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, { path: ["confirmPassword"], message: "The passwords do not match" })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ["newPassword"], message: "Choose a password different from the current one" });
type PasswordValues = z.infer<typeof passwordForm>;
const EMPTY_PASSWORDS: PasswordValues = { currentPassword: "", newPassword: "", confirmPassword: "" };

export function PasswordSection({ side, forgot }: { side: MarketSide; forgot?: ReactNode }) {
  const toast = useToast();
  const change = useChangePassword(side);
  const form = useForm<PasswordValues>({ resolver: zodResolver(passwordForm), defaultValues: EMPTY_PASSWORDS });
  const { errors, isDirty } = form.formState;
  // A half-typed password change: leaving asks first, with Discard only (a password is not changed from that dialog).
  useLeaveGuard(isDirty);

  const submit = form.handleSubmit(({ currentPassword, newPassword }) =>
    change.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          form.reset(EMPTY_PASSWORDS);
          toast.success("Password changed.", "Your other devices were signed out.");
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "password_incorrect") {
            form.setError("currentPassword", { type: "server", message: "That password is not correct." });
            return;
          }
          applyApiError(error, form.setError, ["currentPassword", "newPassword"]);
        },
      },
    ),
  );

  const field = (name: keyof PasswordValues, label: string, autoComplete: string, hint?: string) => {
    const id = `settings-${name}`;
    const error = errors[name]?.message;
    return (
      <FieldBlock id={id} label={label} error={error} hint={hint}>
        <input
          id={id}
          type="password"
          autoComplete={autoComplete}
          maxLength={200}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={inputClass}
          {...form.register(name)}
        />
      </FieldBlock>
    );
  };

  return (
    <Section title="Password" description="Changing it signs you out on every other device.">
      <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-3.5">
        {field("currentPassword", "Current password", "current-password")}
        <div className="flex flex-col gap-4 sm:flex-row">
          {field("newPassword", "New password", "new-password", "At least 10 characters.")}
          {field("confirmPassword", "Repeat new password", "new-password")}
        </div>
        <FormError message={errors.root?.server?.message} />
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3 pt-2">
          <button type="submit" disabled={change.isPending} className={primaryButton}>
            {change.isPending ? "Changing…" : "Change password"}
          </button>
          {forgot}
        </div>
      </form>
    </Section>
  );
}

// ---------------------------------------------------------------- sessions

function SessionsSection({ side }: { side: MarketSide }) {
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const signOutAll = useSignOutEverywhere(side);
  const [asking, setAsking] = useState(false);

  const confirm = () => {
    setAsking(false);
    signOutAll.mutate(undefined, {
      onSuccess: () => {
        clearSession(side);
        queryClient.clear();
        router.replace(LOGIN_PATH[side]);
        toast.info("Signed out of every device.", "Log in again to continue.");
      },
      onError: () => toast.error("Could not sign out of every device. Please try again."),
    });
  };

  return (
    <Section
      title="Signed-in devices"
      description="Lost a phone, or signed in on a shared computer? End every session, this one too."
      className="sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="shrink-0">
        <button type="button" disabled={signOutAll.isPending} onClick={() => setAsking(true)} className={dangerButton}>
          {signOutAll.isPending ? "Signing out…" : "Sign out of all devices"}
        </button>
      </div>
      {asking ? (
        <ConfirmDialog title="Sign out of all devices?" confirmLabel="Sign out everywhere" onConfirm={confirm} onCancel={() => setAsking(false)}>
          Every device signed in to this account is signed out, this one too. You can log in again right away.
        </ConfirmDialog>
      ) : null}
    </Section>
  );
}
