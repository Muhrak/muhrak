"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { registerSchema, type RegisterInput, type SellerKind } from "@/schemas";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm, type FieldValues, type Path, type UseFormSetError } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { register as registerAccount } from "./api";
import { GoogleButton, OrDivider, primaryButtonClass } from "./auth-shell";
import { Field, FormError, PasswordField } from "./field";
import { applyApiError } from "./form-errors";
import { SignedOutOnly } from "./guards";
import { LOGIN_PATH } from "./paths";
import { VerifyCodeStep } from "./verify-email";

export type AccountType = "individual" | "company";

const credentials = registerSchema.pick({ email: true, password: true });
const PASSWORD_HINT = "Must be at least 10 characters.";

/**
 * "Confirm password" (developer request, 8 Dec 2026): checked here only, so a
 * typo cannot lock a new account out; the API receives the password once.
 */
const confirmPassword = z.string().min(1, "Enter your password again").max(200);
const passwordsMatch = (value: { password: string; confirmPassword: string }) => value.password === value.confirmPassword;
const mismatch = { message: "Passwords do not match", path: ["confirmPassword"] };

const individualSchema = credentials
  .extend({
    firstName: z.string().trim().min(1, "Enter your first name").max(60),
    lastName: z.string().trim().min(1, "Enter your last name").max(60),
    confirmPassword,
  })
  .refine(passwordsMatch, mismatch);

const companySchema = credentials
  .extend({
    companyName: z.string().trim().min(2, "Enter your company name").max(120),
    // Collected for the market test; not stored by the API yet (no company profile).
    crNumber: z.string().trim().min(1, "Enter your CR number").max(30),
    confirmPassword,
  })
  .refine(passwordsMatch, mismatch);

/**
 * Buyer sign-up from Figma "Buyer – Sign up (Individual / Company) (Light)".
 * Seller sign-up follows "Seller – Sign up", in the light style, with the
 * design's "Parts seller / Manufacturer" switch (developer decision, 6 Dec
 * 2026: manufacturers are a second kind of seller account, chosen here and
 * fixed).
 */
export function SignupForm(props: { side: "buyer"; accountType: AccountType } | { side: "seller" }) {
  const seller = props.side === "seller";
  const [sellerKind, setSellerKind] = useState<SellerKind>("seller");
  return (
    <SignedOutOnly side={props.side}>
      <div className="flex flex-col">
        {props.side === "buyer" ? (
          <div className="mb-5">
            <AccountTypeTabs current={props.accountType} />
          </div>
        ) : (
          <div className="mb-5">
            <SellerKindSwitch value={sellerKind} onChange={setSellerKind} />
          </div>
        )}
        {seller ? null : (
          <>
            <GoogleButton />
            <div className="mt-5">
              <OrDivider />
            </div>
          </>
        )}
        <div className={seller ? undefined : "mt-5"}>
          {props.side === "buyer" && props.accountType === "individual" ? (
            <IndividualForm />
          ) : (
            <CompanyForm role={props.side} sellerKind={sellerKind} />
          )}
        </div>
        <p className="mt-6 text-center text-sm leading-[normal] text-ink/80">
          {seller ? "Already selling on Muhrak?" : "Already have an account?"}{" "}
          <Link href={LOGIN_PATH[props.side]} className="font-medium text-ink hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </SignedOutOnly>
  );
}

function AccountTypeTabs({ current }: { current: AccountType }) {
  const tabs = [
    { value: "individual", label: "Individual", href: "/buyer/signup" },
    { value: "company", label: "Company", href: "/buyer/signup/company" },
  ] as const;
  return (
    <nav aria-label="Account type" className="flex gap-1 rounded-full border border-black/9 bg-black/4 p-1">
      {tabs.map((tab) => {
        const active = tab.value === current;
        return (
          <Link
            key={tab.value}
            href={tab.href}
            replace
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-[38px] flex-1 items-center justify-center rounded-full text-sm leading-[normal] font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "bg-ink text-white" : "text-ink-secondary hover:text-ink",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

const SELLER_KINDS: { value: SellerKind; label: string; note: string }[] = [
  { value: "seller", label: "Parts seller", note: "Answer quote requests, send quotations and sell to buyers." },
  { value: "manufacturer", label: "Manufacturer", note: "Show your products as a catalogue. Buyers message you about bulk orders and meetings." },
];

/** Same look as the buyer's Individual / Company tabs; a choice in the form, not a page. */
function SellerKindSwitch({ value, onChange }: { value: SellerKind; onChange: (kind: SellerKind) => void }) {
  const current = SELLER_KINDS.find((kind) => kind.value === value) ?? SELLER_KINDS[0]!;
  return (
    <div className="flex flex-col gap-2.5">
      <div role="radiogroup" aria-label="Account type" className="flex gap-1 rounded-full border border-black/9 bg-black/4 p-1">
        {SELLER_KINDS.map((kind) => {
          const active = kind.value === value;
          return (
            <button
              key={kind.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(kind.value)}
              className={cn(
                "flex h-[38px] flex-1 items-center justify-center rounded-full text-sm leading-[normal] font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active ? "bg-ink text-white" : "text-ink-secondary hover:text-ink",
              )}
            >
              {kind.label}
            </button>
          );
        })}
      </div>
      <p className="px-1 text-[13px] leading-[1.45] text-ink-tertiary">{current.note}</p>
    </div>
  );
}

function useRegister<T extends FieldValues>(setError: UseFormSetError<T>, nameField: Path<T>, fields: readonly Path<T>[]) {
  return useMutation({
    // No sign-in yet: the code step comes next (a right code signs in).
    mutationFn: (input: RegisterInput) => registerAccount(input),
    // The API reports name problems on `fullName`; show them on the visible name field.
    onError: (error) => applyApiError(error, setError, fields, { fullName: nameField }),
  });
}

function IndividualForm() {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(individualSchema),
    defaultValues: { firstName: "", lastName: "", email: "", password: "", confirmPassword: "" },
  });
  const mutation = useRegister(setError, "firstName", ["email", "password"]);
  if (mutation.isSuccess) return <VerifyCodeStep email={mutation.variables.email} side="buyer" />;

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col"
      onSubmit={handleSubmit(({ firstName, lastName, email, password }) =>
        mutation.mutate({ role: "buyer", fullName: `${firstName} ${lastName}`, email, password }),
      )}
    >
      <div className="flex flex-col gap-[18px]">
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="firstName"
            label="First Name"
            autoComplete="given-name"
            placeholder="eg. Khalid"
            error={errors.firstName?.message}
            {...register("firstName")}
          />
          <Field
            id="lastName"
            label="Last Name"
            autoComplete="family-name"
            placeholder="eg. Al Amri"
            error={errors.lastName?.message}
            {...register("lastName")}
          />
        </div>
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="eg. khalid@email.com"
          error={errors.email?.message}
          {...register("email")}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          placeholder="Enter your password"
          hint={PASSWORD_HINT}
          error={errors.password?.message}
          {...register("password")}
        />
        <PasswordField
          id="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Enter your password again"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />
        <FormError message={errors.root?.server?.message} />
      </div>
      <Button type="submit" disabled={mutation.isPending} className={cn("mt-7", primaryButtonClass)}>
        {mutation.isPending ? "Creating account…" : "Sign Up"}
      </Button>
      <TermsNotice />
    </form>
  );
}

function CompanyForm({ role, sellerKind = "seller" }: { role: "buyer" | "seller"; sellerKind?: SellerKind }) {
  const seller = role === "seller";
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(companySchema),
    defaultValues: { companyName: "", crNumber: "", email: "", password: "", confirmPassword: "" },
  });
  const mutation = useRegister(setError, "companyName", ["email", "password"]);

  // The email box on the seller landing page sends ?email=...; fill it in.
  useEffect(() => {
    const email = new URLSearchParams(window.location.search).get("email");
    if (email) setValue("email", email.slice(0, 254));
  }, [setValue]);

  if (mutation.isSuccess) return <VerifyCodeStep email={mutation.variables.email} side={role} />;

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col"
      onSubmit={handleSubmit(({ companyName, email, password }) =>
        mutation.mutate({ role, fullName: companyName, email, password, ...(seller ? { sellerKind } : {}) }),
      )}
    >
      <div className="flex flex-col gap-[18px]">
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="companyName"
            label="Company name"
            autoComplete="organization"
            placeholder={seller ? (sellerKind === "manufacturer" ? "eg. Al Noor Industries" : "eg. Al Noor Spare Parts") : "eg. Al Hadi Garage"}
            error={errors.companyName?.message}
            {...register("companyName")}
          />
          <Field
            id="crNumber"
            label="CR number"
            inputMode="numeric"
            placeholder="eg. 1234567"
            error={errors.crNumber?.message}
            {...register("crNumber")}
          />
        </div>
        <Field
          id="email"
          label="Work email"
          type="email"
          autoComplete="email"
          placeholder={seller ? "eg. ahmed@alnoorparts.om" : "eg. khalid@alhadigarage.om"}
          error={errors.email?.message}
          {...register("email")}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          placeholder="Enter your password"
          hint={PASSWORD_HINT}
          error={errors.password?.message}
          {...register("password")}
        />
        <PasswordField
          id="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Enter your password again"
          error={errors.confirmPassword?.message}
          {...register("confirmPassword")}
        />
        <FormError message={errors.root?.server?.message} />
      </div>
      <Button type="submit" disabled={mutation.isPending} className={cn("mt-7", primaryButtonClass)}>
        {mutation.isPending ? "Creating account…" : "Sign Up"}
      </Button>
      <TermsNotice />
    </form>
  );
}

/** Shown under every sign-up button (Day 16): what the visitor agrees to by creating an account. */
function TermsNotice() {
  return (
    <p className="mt-4 text-center text-[13px] leading-[1.5] text-ink-tertiary">
      By signing up you agree to the{" "}
      <Link href="/terms" target="_blank" className="text-ink underline">
        Terms and conditions
      </Link>{" "}
      and the{" "}
      <Link href="/privacy" target="_blank" className="text-ink underline">
        Privacy policy
      </Link>
      .
    </p>
  );
}
