"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { GCC_COUNTRY_NAMES, gccCountrySchema, savedAddressInputSchema, type PublicUser, type SavedAddress } from "@/schemas";
import { PageTitle } from "@/components/layout/page-title";
import { useLeaveGuard } from "@/components/layout/leave-guard";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { FormError } from "@/features/auth/field";
import { applyApiError } from "@/features/auth/form-errors";
import { useCurrentUser } from "@/features/auth/hooks";
import { ConfirmDialog } from "@/features/seller/confirm-dialog";
import { describedBy, FieldBlock, focusRing, inputClass } from "@/features/seller/parts";
import { cn } from "@/lib/utils";
import { useRemoveAddress, useSaveAddress, useSavedAddress, useSendResetLink } from "./api";
import { pill, PasswordSection, primaryButton, ProfileSection, Section } from "./settings-page";

/**
 * Buyer Account page (developer request, 10 Dec 2026), opened from the
 * profile menu: the name and sign-in email, the password (with "email me a
 * reset link" for a buyer who does not know the current one, e.g. after
 * Continue with Google), and a saved delivery address that fills in the
 * order confirm form. Buyer side only.
 */
export function AccountPage() {
  const user = useCurrentUser("buyer");
  if (!user) return <Spinner label="Loading your account" className="py-16" />;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle icon="user" section="Account" title="Account" description="Your details, password and delivery address." />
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

// ---------------------------------------------------------------- delivery address

/** The form's own shape: every field a string (notes empty = none); the schema checks it on save. */
const addressForm = savedAddressInputSchema.extend({ notes: z.string().max(300, "At most 300 characters") });
type AddressValues = z.infer<typeof addressForm>;
const EMPTY_ADDRESS: AddressValues = { recipientName: "", phone: "", addressLine: "", notes: "", city: "", country: "OM" };

function toValues(address: SavedAddress | null | undefined, fallbackName: string): AddressValues {
  if (!address) return { ...EMPTY_ADDRESS, recipientName: fallbackName };
  return {
    recipientName: address.recipientName,
    phone: address.phone,
    addressLine: address.addressLine,
    notes: address.notes ?? "",
    city: address.city,
    country: address.country,
  };
}

function AddressSection() {
  const user = useCurrentUser("buyer");
  const toast = useToast();
  const query = useSavedAddress();
  const save = useSaveAddress();
  const remove = useRemoveAddress();
  const [asking, setAsking] = useState(false);
  const form = useForm<AddressValues>({ resolver: zodResolver(addressForm), defaultValues: EMPTY_ADDRESS });
  const { errors, isDirty } = form.formState;
  const saved = query.data;
  const fullName = user?.fullName ?? "";

  // Show the saved address once loaded (or after another tab changed it) unless this form has unsaved edits.
  useEffect(() => {
    if (query.isSuccess && !form.formState.isDirty) form.reset(toValues(saved, fullName));
  }, [query.isSuccess, saved, fullName, form]);

  const store = (values: AddressValues, done?: (ok: boolean) => void) =>
    save.mutate(savedAddressInputSchema.parse(values), {
      onSuccess: (address) => {
        form.reset(toValues(address, fullName));
        if (done) done(true);
        else toast.success("Delivery address saved.", "It fills in your next order.");
      },
      onError: (error) => {
        applyApiError(error, form.setError, ["recipientName", "phone", "addressLine", "notes", "city", "country"]);
        done?.(false);
      },
    });

  const submit = form.handleSubmit((values) => store(values));

  // Leaving with unsaved changes asks first; Save there saves the address.
  useLeaveGuard(isDirty, () =>
    new Promise<boolean>((resolve) => {
      void form.handleSubmit((values) => store(values, resolve), () => resolve(false))();
    }),
  );

  const confirmRemove = () => {
    setAsking(false);
    remove.mutate(undefined, {
      onSuccess: () => {
        form.reset(toValues(null, fullName));
        toast.success("Delivery address removed.");
      },
      onError: () => toast.error("Could not remove the address. Please try again."),
    });
  };

  const text = (name: Exclude<keyof AddressValues, "country">, label: string, options: { autoComplete: string; maxLength: number; hint?: string; optional?: boolean; type?: string }) => {
    const id = `address-${name}`;
    const error = errors[name]?.message;
    return (
      <FieldBlock id={id} label={label} error={error} hint={options.hint} optional={options.optional}>
        <input
          id={id}
          type={options.type ?? "text"}
          autoComplete={options.autoComplete}
          maxLength={options.maxLength}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, options.hint)}
          className={inputClass}
          {...form.register(name)}
        />
      </FieldBlock>
    );
  };

  return (
    <Section title="Delivery address" description="Saved here, it fills in the delivery form when you confirm an order. Sellers see it only on orders you place.">
      {query.isPending ? (
        <Spinner label="Loading your address" className="py-8" />
      ) : query.isError ? (
        <p role="alert" className="text-[15px] text-destructive">
          Could not load your address. Please try again.
        </p>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-4 sm:flex-row">
            {text("recipientName", "Recipient name", { autoComplete: "name", maxLength: 80 })}
            {text("phone", "Phone", { autoComplete: "tel", maxLength: 20, type: "tel", hint: "The courier calls this number, e.g. +968 9123 4567." })}
          </div>
          {text("addressLine", "Address", { autoComplete: "street-address", maxLength: 200, hint: "Building, street and area." })}
          <div className="flex flex-col gap-4 sm:flex-row">
            {text("city", "City", { autoComplete: "address-level2", maxLength: 80 })}
            <FieldBlock id="address-country" label="Country" error={errors.country?.message}>
              <span className="relative flex">
                <select
                  id="address-country"
                  autoComplete="country"
                  aria-invalid={errors.country ? true : undefined}
                  aria-describedby={describedBy("address-country", errors.country?.message)}
                  className={cn(inputClass, "appearance-none pr-11")}
                  {...form.register("country")}
                >
                  {gccCountrySchema.options.map((code) => (
                    <option key={code} value={code}>
                      {GCC_COUNTRY_NAMES[code]}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-text-muted" />
              </span>
            </FieldBlock>
          </div>
          {text("notes", "Delivery notes", { autoComplete: "off", maxLength: 300, optional: true, hint: "A landmark or instructions for the courier." })}
          <FormError message={errors.root?.server?.message} />
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button type="submit" disabled={!isDirty || save.isPending} className={primaryButton}>
              {save.isPending ? "Saving…" : saved ? "Save changes" : "Save address"}
            </button>
            {saved ? (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => setAsking(true)}
                className={cn(pill, "px-5 text-destructive hover:bg-destructive/8", focusRing)}
              >
                {remove.isPending ? "Removing…" : "Remove address"}
              </button>
            ) : null}
          </div>
        </form>
      )}
      {asking ? (
        <ConfirmDialog title="Remove your delivery address?" confirmLabel="Remove" onConfirm={confirmRemove} onCancel={() => setAsking(false)}>
          Your next order will not be filled in from it. Orders you already placed keep their address.
        </ConfirmDialog>
      ) : null}
    </Section>
  );
}
