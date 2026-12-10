"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronDown, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ADDRESS_LIMIT,
  addressInputSchema,
  formatOmanMobile,
  governorateName,
  OMAN_GOVERNORATES,
  omanGovernorateSchema,
  omanLocalDigits,
  PHONE_NOT_VERIFIED,
  wilayatsOf,
  type Address,
  type AddressInput,
} from "@/schemas";
import { isOmanMobileDigits, LockedCountryInput, Modal, OmanPhoneInput, withDialCode } from "@/components/forms/oman";
import { InlineAlert } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { FormError } from "@/features/auth/field";
import { applyApiError } from "@/features/auth/form-errors";
import { useCurrentUser } from "@/features/auth/hooks";
import { ConfirmDialog } from "@/features/seller/confirm-dialog";
import { describedBy, FieldBlock, focusRing, inputClass } from "@/features/seller/parts";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAddresses, useCreateAddress, useDeleteAddress, useSetDefaultAddress, useUpdateAddress } from "./api";
import { MobileVerifyStatus, VerifiedMark, VerifyMobileDialog } from "./verify-mobile";

/**
 * A buyer's delivery addresses (developer request, 10 Dec 2026): up to 3,
 * in Oman's format (governorate, wilayat, area, way, house), one the
 * default. Managed on the Account page; picked on the order confirm page.
 * When SMS verification is on, an address is saved only once its mobile
 * number is verified by a code (the server refuses it otherwise).
 */

// ---------------------------------------------------------------- the address form (dialog)

const text = (min: number, max: number, message: string) => z.string().trim().min(min, message).max(max, `At most ${max} characters`);

const formSchema = z
  .object({
    label: z.string().trim().max(30, "At most 30 characters"),
    recipientName: text(2, 80, "Enter the recipient's name"),
    phone: z.string().refine(isOmanMobileDigits, "Enter 8 digits starting with 7 or 9"),
    governorate: z.string().refine((value) => omanGovernorateSchema.safeParse(value).success, "Choose a governorate"),
    wilayat: z.string().min(1, "Choose a wilayat"),
    area: text(2, 80, "Enter the area or village"),
    way: z.string().trim().max(60, "At most 60 characters"),
    building: text(1, 60, "Enter the house or building number"),
    landmark: z.string().trim().max(300, "At most 300 characters"),
  })
  .refine((value) => {
    const governorate = omanGovernorateSchema.safeParse(value.governorate);
    return !governorate.success || wilayatsOf(governorate.data).includes(value.wilayat);
  }, { path: ["wilayat"], message: "Choose a wilayat in this governorate" });
type FormValues = z.infer<typeof formSchema>;
const FIELDS = ["label", "recipientName", "phone", "governorate", "wilayat", "area", "way", "building", "landmark"] as const;

function toForm(address: Address | undefined, fallbackName: string): FormValues {
  if (!address) return { label: "", recipientName: fallbackName, phone: "", governorate: "muscat", wilayat: "", area: "", way: "", building: "", landmark: "" };
  return {
    label: address.label ?? "",
    recipientName: address.recipientName,
    phone: omanLocalDigits(address.phone),
    governorate: address.governorate,
    wilayat: address.wilayat,
    area: address.area,
    way: address.way ?? "",
    building: address.building,
    landmark: address.landmark ?? "",
  };
}

/**
 * Add or edit one address. `onSaved` gets the saved address (e.g. to select it
 * at checkout). With SMS verification on, saving an unverified number first
 * opens the code screens, then saves once the number is verified.
 */
export function AddressDialog({ address, onClose, onSaved }: { address?: Address; onClose: () => void; onSaved?: (address: Address) => void }) {
  const user = useCurrentUser("buyer");
  const toast = useToast();
  const list = useAddresses();
  const create = useCreateAddress();
  const update = useUpdateAddress();
  const required = list.data?.verificationRequired ?? false;
  // Numbers known verified: from the saved addresses, plus any verified in this dialog.
  const [verifiedHere, setVerifiedHere] = useState<string[]>([]);
  const [verifying, setVerifying] = useState<{ phone: string; then?: AddressInput } | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: toForm(address, user?.fullName ?? "") });
  const { errors } = form.formState;
  const governorate = omanGovernorateSchema.safeParse(form.watch("governorate"));
  const wilayats = governorate.success ? wilayatsOf(governorate.data) : [];
  const phoneDigits = form.watch("phone") ?? "";
  const phone = isOmanMobileDigits(phoneDigits) ? withDialCode(phoneDigits) : null;
  const isVerified = (number: string) => verifiedHere.includes(number) || (list.data?.items ?? []).some((item) => item.phone === number && item.phoneVerified);
  const phoneVerified = phone !== null && isVerified(phone);
  const busy = create.isPending || update.isPending;

  const save = (input: AddressInput) => {
    const done = {
      onSuccess: (saved: Address | void) => {
        if (!saved) return;
        toast.success(address ? "Address saved." : "Address added.");
        onSaved?.(saved);
        onClose();
      },
      onError: (error: Error) => {
        if (error instanceof ApiError && error.code === "address_limit_reached") {
          form.setError("root.server", { type: "server", message: error.message });
          return;
        }
        if (error instanceof ApiError && error.code === PHONE_NOT_VERIFIED) {
          setVerifiedHere((numbers) => numbers.filter((number) => number !== input.phone));
          setVerifying({ phone: input.phone, then: input });
          return;
        }
        applyApiError(error, form.setError, FIELDS);
      },
    };
    if (address) update.mutate({ id: address.id, input }, done);
    else create.mutate(input, done);
  };

  const submit = form.handleSubmit((values) => {
    const input = addressInputSchema.parse({ ...values, phone: withDialCode(values.phone) });
    if (required && !isVerified(input.phone)) setVerifying({ phone: input.phone, then: input });
    else save(input);
  });

  const field = (name: "label" | "recipientName" | "area" | "way" | "building" | "landmark", label: string, options: { autoComplete: string; maxLength: number; placeholder?: string; hint?: string; optional?: boolean }) => {
    const id = `address-${name}`;
    const error = errors[name]?.message;
    return (
      <FieldBlock id={id} label={label} error={error} hint={options.hint} optional={options.optional}>
        <input
          id={id}
          autoComplete={options.autoComplete}
          maxLength={options.maxLength}
          placeholder={options.placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, options.hint)}
          className={inputClass}
          {...form.register(name)}
        />
      </FieldBlock>
    );
  };

  const select = (name: "governorate" | "wilayat", label: string, options: { value: string; label: string }[], placeholder?: string) => {
    const id = `address-${name}`;
    const error = errors[name]?.message;
    return (
      <FieldBlock id={id} label={label} error={error}>
        <span className="relative flex">
          <select
            id={id}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(id, error)}
            className={cn(inputClass, "appearance-none pr-11")}
            {...form.register(name, name === "governorate" ? { onChange: () => form.setValue("wilayat", "", { shouldDirty: true }) } : undefined)}
          >
            {placeholder ? (
              <option value="" disabled>
                {placeholder}
              </option>
            ) : null}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-text-muted" />
        </span>
      </FieldBlock>
    );
  };

  return (
    <Modal title={address ? "Edit address" : "Add a delivery address"} description="Muhrak delivers in Oman for now." onClose={onClose} width="max-w-[640px]">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 sm:flex-row">
          {field("recipientName", "Recipient name", { autoComplete: "name", maxLength: 80 })}
          <FieldBlock
            id="address-phone"
            label="Mobile number"
            error={errors.phone?.message}
            hint={required && !phoneVerified ? "We text a code to this number to verify it." : undefined}
          >
            <OmanPhoneInput
              id="address-phone"
              aria-invalid={errors.phone ? true : undefined}
              aria-describedby={describedBy("address-phone", errors.phone?.message, required && !phoneVerified ? "hint" : undefined)}
              className={inputClass}
              {...form.register("phone")}
            />
            {phone && phoneVerified ? (
              <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-body">
                <VerifiedMark /> Verified
              </span>
            ) : phone && required ? (
              <button
                type="button"
                onClick={() => setVerifying({ phone })}
                className={cn("self-start rounded-sm text-[13px] font-semibold text-side-accent underline-offset-2 hover:underline", focusRing)}
              >
                Verify this number
              </button>
            ) : null}
          </FieldBlock>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <FieldBlock id="address-country" label="Country">
            <LockedCountryInput id="address-country" className={inputClass} />
          </FieldBlock>
          {select("governorate", "Governorate", OMAN_GOVERNORATES.map((item) => ({ value: item.code, label: item.name })))}
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          {select("wilayat", "Wilayat", wilayats.map((name) => ({ value: name, label: name })), "Choose a wilayat")}
          {field("area", "Area or village", { autoComplete: "address-level3", maxLength: 80, placeholder: "e.g. Al Khoud 6" })}
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          {field("way", "Way or street", { autoComplete: "address-line2", maxLength: 60, placeholder: "e.g. Way 3021", optional: true })}
          {field("building", "House or building", { autoComplete: "address-line1", maxLength: 60, placeholder: "e.g. House 12, Flat 3" })}
        </div>
        {field("landmark", "Landmark or directions", { autoComplete: "off", maxLength: 300, optional: true, placeholder: "e.g. Behind the Al Khoud mosque" })}
        {field("label", "Name this address", { autoComplete: "off", maxLength: 30, optional: true, placeholder: "e.g. Home, Workshop" })}
        <FormError message={errors.root?.server?.message} />
        <div className="flex flex-wrap justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className={cn("h-12 rounded-full border border-line px-6 text-[15px] font-medium text-text-strong hover:bg-black/4", focusRing)}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={cn("h-12 rounded-full bg-side-accent px-7 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-50", focusRing)}>
            {busy ? "Saving…" : required && !phoneVerified ? "Verify and save" : address ? "Save address" : "Add address"}
          </button>
        </div>
      </form>
      {verifying ? (
        <VerifyMobileDialog
          phone={verifying.phone}
          onClose={() => setVerifying(null)}
          onVerified={(number) => {
            setVerifiedHere((numbers) => [...numbers, number]);
            const pending = verifying.then;
            // Save only if the form still holds the number that was verified.
            if (pending && withDialCode(form.getValues("phone")) === number) save(pending);
          }}
        />
      ) : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- one address, as text

/** The address lines: house, way, area / wilayat, governorate, Oman. */
export function AddressLines({ address, className }: { address: Address; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-0.5 text-[14px] leading-snug text-text-body", className)}>
      <span>{[address.building, address.way, address.area].filter(Boolean).join(", ")}</span>
      <span>{`${address.wilayat}, ${governorateName(address.governorate)}, Oman`}</span>
      {address.landmark ? <span className="text-text-muted">{address.landmark}</span> : null}
    </div>
  );
}

function AddressHeading({ address }: { address: Address }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <MapPin aria-hidden className="size-4 shrink-0 text-text-muted" strokeWidth={1.8} />
      <span className="text-[15px] font-semibold text-text-strong">{address.label ?? address.wilayat}</span>
      {address.isDefault ? <span className="rounded-full bg-side-accent/10 px-2 py-0.5 text-[12px] font-semibold text-side-accent">Default</span> : null}
    </div>
  );
}

function Recipient({ address, required }: { address: Address; required: boolean }) {
  return (
    <div className="flex flex-col gap-1 text-[14px]">
      <span className="font-medium text-text-strong">{address.recipientName}</span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-text-body">
        <span className="whitespace-nowrap">{formatOmanMobile(address.phone)}</span>
        <MobileVerifyStatus phone={address.phone} verified={address.phoneVerified} required={required} />
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- Account page: the address book

export function AddressBook() {
  const toast = useToast();
  const query = useAddresses();
  const setDefault = useSetDefaultAddress();
  const remove = useDeleteAddress();
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const [removing, setRemoving] = useState<Address | null>(null);
  const items = query.data?.items ?? [];
  const limit = query.data?.limit ?? ADDRESS_LIMIT;
  const full = items.length >= limit;

  if (query.isPending) return <Spinner label="Loading your addresses" className="py-8" />;
  if (query.isError) {
    return (
      <p role="alert" className="text-[15px] text-destructive">
        Could not load your addresses. Please try again.
      </p>
    );
  }

  const action = cn("rounded-sm text-[13px] font-semibold underline-offset-2 hover:underline disabled:opacity-50", focusRing);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-text-muted">
        {items.length} of {limit} saved{full ? ". Remove one to add another." : ""}
      </p>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((address) => (
          <li key={address.id} className={cn("flex flex-col gap-3 rounded-[18px] border p-4", address.isDefault ? "border-side-accent/40 bg-side-accent/[0.03]" : "border-line")}>
            <AddressHeading address={address} />
            <Recipient address={address} required={query.data?.verificationRequired ?? false} />
            <AddressLines address={address} />
            <div className="mt-auto flex flex-wrap gap-x-4 gap-y-2 pt-1">
              <button type="button" onClick={() => setEditing(address)} className={cn(action, "text-text-strong")}>
                Edit
              </button>
              {!address.isDefault ? (
                <button
                  type="button"
                  disabled={setDefault.isPending}
                  onClick={() =>
                    setDefault.mutate(address.id, {
                      onSuccess: () => toast.success("Default address changed."),
                      onError: () => toast.error("Could not change the default. Please try again."),
                    })
                  }
                  className={cn(action, "text-side-accent")}
                >
                  Set as default
                </button>
              ) : null}
              <button type="button" disabled={remove.isPending} onClick={() => setRemoving(address)} className={cn(action, "text-destructive")}>
                Remove
              </button>
            </div>
          </li>
        ))}
        {!full ? (
          <li>
            <button
              type="button"
              onClick={() => setEditing("new")}
              className={cn(
                "flex h-full min-h-[150px] w-full flex-col items-center justify-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line text-[15px] font-medium text-text-muted transition-colors hover:border-side-accent/50 hover:text-side-accent",
                focusRing,
              )}
            >
              <Plus aria-hidden className="size-5" strokeWidth={1.8} />
              Add address
            </button>
          </li>
        ) : null}
      </ul>
      {editing ? <AddressDialog address={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title="Remove this address?"
          confirmLabel="Remove"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const target = removing;
            setRemoving(null);
            remove.mutate(target.id, {
              onSuccess: () => toast.success("Address removed."),
              onError: () => toast.error("Could not remove the address. Please try again."),
            });
          }}
        >
          {removing.label ?? removing.wilayat}: {removing.building}, {removing.area}. Orders you already placed keep their address.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- order confirm page: pick one

/**
 * Pick the delivery address for an order from the saved ones (the default
 * selected first), or add one here (up to the limit). The page sends only
 * the chosen address id; the server copies that address into the order.
 */
export function AddressPicker({ value, onChange, error }: { value: string | null; onChange: (id: string) => void; error?: string }) {
  const query = useAddresses();
  const [adding, setAdding] = useState(false);
  const [verifying, setVerifying] = useState<string | null>(null);
  const items = query.data?.items ?? [];
  const full = items.length >= (query.data?.limit ?? ADDRESS_LIMIT);
  const required = query.data?.verificationRequired ?? false;
  const chosen = items.find((item) => item.id === value);

  if (query.isPending) return <Spinner label="Loading your addresses" className="py-8" />;
  if (query.isError) {
    return (
      <p role="alert" className="text-[15px] text-destructive">
        Could not load your addresses. Please reload the page.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? <p className="text-[15px] text-text-body">Add the address the parts should go to. It is saved to your account for next time.</p> : null}
      <div role="radiogroup" aria-label="Delivery address" aria-describedby={error ? "address-picker-error" : undefined} className="grid gap-3 sm:grid-cols-2">
        {items.map((address) => {
          const selected = value === address.id;
          return (
            <button
              key={address.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(address.id)}
              className={cn(
                "relative flex flex-col gap-2.5 rounded-[18px] border p-4 text-left transition-colors",
                selected ? "border-side-accent bg-side-accent/[0.04] ring-1 ring-side-accent" : "border-line hover:border-text-subtle",
                focusRing,
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "absolute top-4 right-4 flex size-5 items-center justify-center rounded-full border",
                  selected ? "border-side-accent bg-side-accent text-white" : "border-line bg-panel",
                )}
              >
                {selected ? <Check className="size-3.5" strokeWidth={3} /> : null}
              </span>
              <AddressHeading address={address} />
              <span className="flex flex-col gap-0.5 text-[14px]">
                <span className="font-medium text-text-strong">{address.recipientName}</span>
                <span className="flex items-center gap-1.5 text-text-body">
                  {formatOmanMobile(address.phone)}
                  {address.phoneVerified ? <VerifiedMark /> : required ? <span className="text-[12px] font-medium text-text-muted">· Not verified</span> : null}
                </span>
              </span>
              <AddressLines address={address} />
            </button>
          );
        })}
        {!full ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={cn(
              "flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line text-[15px] font-medium text-text-muted transition-colors hover:border-side-accent/50 hover:text-side-accent",
              focusRing,
            )}
          >
            <Plus aria-hidden className="size-5" strokeWidth={1.8} />
            {items.length === 0 ? "Add delivery address" : "Add new address"}
          </button>
        ) : null}
      </div>
      {required && chosen && !chosen.phoneVerified ? (
        <InlineAlert
          tone="warning"
          size="sm"
          title="Verify the mobile number of this address to order."
          action={
            <button type="button" onClick={() => setVerifying(chosen.phone)} className={cn("rounded-full bg-side-accent px-4 py-2 text-[13px] font-semibold text-white hover:opacity-90", focusRing)}>
              Verify {formatOmanMobile(chosen.phone)}
            </button>
          }
        >
          The courier calls this number on delivery.
        </InlineAlert>
      ) : null}
      {error ? (
        <p id="address-picker-error" role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
      {items.length > 0 ? (
        <Link href="/buyer/account" className={cn("self-start rounded-sm text-[13px] font-medium text-text-muted underline-offset-2 hover:text-text-strong hover:underline", focusRing)}>
          Manage addresses in Account
        </Link>
      ) : null}
      {adding ? <AddressDialog onClose={() => setAdding(false)} onSaved={(address) => onChange(address.id)} /> : null}
      {verifying ? <VerifyMobileDialog phone={verifying} onClose={() => setVerifying(null)} onVerified={() => undefined} /> : null}
    </div>
  );
}
