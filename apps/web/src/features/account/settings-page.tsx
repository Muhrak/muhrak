"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { updateProfileSchema, type PublicUser } from "@/schemas";
import { WorkspacePanel } from "@/components/layout/workspace";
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
import { useChangePassword, useSignOutEverywhere, useUpdateProfile } from "./api";

/**
 * Account settings (buyer side, 29 Nov 2026): the name on the account, the
 * password, and signing out of every device. The sign-in email is shown but
 * cannot be changed here (a new address would need its own verification).
 */

type MarketSide = "buyer" | "seller";

const primaryButton = cn("h-10 rounded-full bg-[#0c0c0d] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50", focusRing);
const outlineButton = cn("h-10 rounded-full border border-line px-5 text-sm font-medium text-text-strong hover:bg-black/4 disabled:opacity-50", focusRing);

export function SettingsPage({ side }: { side: MarketSide }) {
  const user = useCurrentUser(side);
  return (
    <WorkspacePanel side={side} title="Settings" description="Your account, password and signed-in devices.">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {user ? (
          <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-4 py-6 sm:px-6">
            <ProfileSection side={side} user={user} />
            <PasswordSection side={side} />
            <SessionsSection side={side} />
          </div>
        ) : (
          <Spinner label="Loading your account" className="py-16" />
        )}
      </div>
    </WorkspacePanel>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-[20px] border border-line p-5 sm:p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium text-text-strong">{title}</h2>
        <p className="text-[13px] text-text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- profile

const profileForm = updateProfileSchema;
type ProfileValues = z.infer<typeof profileForm>;

function ProfileSection({ side, user }: { side: MarketSide; user: PublicUser }) {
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

  const memberSince = new Date(user.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <Section title="Profile" description="Sellers see this name on your requests and orders.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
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
        <p className="text-[13px] text-text-muted">
          {side === "buyer" ? "Buyer" : "Seller"} account · member since {memberSince}
        </p>
        <FormError message={errors.root?.server?.message} />
        <div>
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

function PasswordSection({ side }: { side: MarketSide }) {
  const toast = useToast();
  const change = useChangePassword(side);
  const form = useForm<PasswordValues>({ resolver: zodResolver(passwordForm), defaultValues: EMPTY_PASSWORDS });
  const { errors } = form.formState;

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
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {field("currentPassword", "Current password", "current-password")}
        <div className="flex flex-col gap-4 sm:flex-row">
          {field("newPassword", "New password", "new-password", "At least 10 characters.")}
          {field("confirmPassword", "Repeat new password", "new-password")}
        </div>
        <FormError message={errors.root?.server?.message} />
        <div>
          <button type="submit" disabled={change.isPending} className={primaryButton}>
            {change.isPending ? "Changing…" : "Change password"}
          </button>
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
    <Section title="Signed-in devices" description="Lost a phone, or signed in on a shared computer? End every session, this one too.">
      <div>
        <button type="button" disabled={signOutAll.isPending} onClick={() => setAsking(true)} className={outlineButton}>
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
