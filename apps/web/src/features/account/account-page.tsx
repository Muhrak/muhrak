"use client";

import { useState } from "react";
import type { PublicUser } from "@/schemas";
import { PageTitle } from "@/components/layout/page-title";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { useCurrentUser } from "@/features/auth/hooks";
import { focusRing } from "@/features/seller/parts";
import { cn } from "@/lib/utils";
import { AddressBook } from "./addresses";
import { useSendResetLink } from "./api";
import { PasswordSection, ProfileSection, Section } from "./settings-page";

/**
 * Buyer Account page (developer request, 10 Dec 2026), opened from the
 * profile menu: the name and sign-in email, the password (with "email me a
 * reset link" for a buyer who does not know the current one, e.g. after
 * Continue with Google), and up to 3 delivery addresses the buyer picks
 * from when confirming an order. Buyer side only.
 */
export function AccountPage() {
  const user = useCurrentUser("buyer");
  if (!user) return <Spinner label="Loading your account" className="py-16" />;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle icon="user" section="Account" title="Account" description="Your details, password and delivery addresses." />
      <div className="grid gap-4 lg:grid-cols-2">
        <ProfileSection side="buyer" user={user} />
        <PasswordSection side="buyer" forgot={<ForgotPassword user={user} />} />
      </div>
      <AddressSection />
    </div>
  );
}

// ---------------------------------------------------------------- forgot password

/** Sends the reset email to the account's own address; the link signs out every device once used. */
function ForgotPassword({ user }: { user: PublicUser }) {
  const toast = useToast();
  const send = useSendResetLink();
  const [sent, setSent] = useState(false);
  if (sent) return <p className="text-[14px] text-text-muted">Reset link sent to {user.email}.</p>;
  return (
    <button
      type="button"
      disabled={send.isPending}
      onClick={() =>
        send.mutate(user.email, {
          onSuccess: () => {
            setSent(true);
            toast.success("Check your email.", `We sent a password reset link to ${user.email}.`);
          },
          onError: () => toast.error("Could not send the reset link. Please try again in a few minutes."),
        })
      }
      className={cn("rounded-sm text-[14px] font-medium text-side-accent underline-offset-2 hover:underline disabled:opacity-50", focusRing)}
    >
      {send.isPending ? "Sending…" : "Forgot your password? Email me a reset link"}
    </button>
  );
}

// ---------------------------------------------------------------- delivery addresses

function AddressSection() {
  return (
    <Section title="Delivery addresses" description="Save up to 3 addresses in Oman. When you confirm an order, you pick one of them. Sellers see an address only on orders you place.">
      <AddressBook />
    </Section>
  );
}
