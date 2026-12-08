"use client";

import { countryOptions } from "@/lib/market";
import { InlineAlert } from "@/components/ui/alert";
import { zodResolver } from "@hookform/resolvers/zod";
import { GCC_COUNTRY_NAMES, gccCountrySchema, isGoogleMapsUrl, type Distributor, type SellerAccount, type SellerProfileInput, type UploadPurpose } from "@/schemas";
import { ChevronDown, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useCurrentUser } from "@/features/auth/hooks";
import { FormError } from "@/features/auth/field";
import { applyApiError } from "@/features/auth/form-errors";
import { acceptFor, checkFile, describeRules, uploadFile } from "@/features/upload/upload-file";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useProductsPreview } from "@/features/catalog/api";
import { useSaveProfile, useSellerAccount, useSetCover } from "./api";
import { describedBy, FieldBlock, focusRing, inputClass } from "./parts";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "./confirm-dialog";
import { StoreCoverEditor } from "./cover-photo";
import { DistributorsEditor } from "./distributors-editor";
import { VerifiedMark } from "@/features/storefront/soft";
import { PageLoader } from "@/components/ui/logo-loader";
import { PageTitle } from "@/components/layout/page-title";
import { useLeaveGuard } from "@/components/layout/leave-guard";

/**
 * Figma "Seller – Company Profile" (179:797), dark frame converted to the
 * light Seller Centre palette: store preview card on the left, company
 * details form on the right. "Save changes" in the header submits the form.
 *
 * Verified sellers (developer decision, 21 Nov 2026): a new company name,
 * country or VAT status is confirmed first, then sent to Muhrak for review;
 * the approved values stay on the store until it is approved. The form shows
 * the requested values while they wait.
 */

const FORM_ID = "company-profile-form";
const MAX_BRANDS = 20;

const formSchema = z.object({
  companyName: z.string().trim().min(2, "Enter your company name").max(120),
  country: z.string().refine((value) => gccCountrySchema.safeParse(value).success, "Choose a country"),
  city: z.string().trim().min(2, "Enter your city").max(80),
  phone: z
    .string()
    .trim()
    .refine((value) => /^\+[1-9]\d{6,14}$/.test(value.replace(/[\s-]/g, "")), "Use the international format, e.g. +968 9123 4567"),
  website: z.string().trim().max(200),
  about: z.string().trim().max(1000, "Keep it under 1000 characters"),
  mapUrl: z
    .string()
    .trim()
    .max(500, "That link is too long")
    .refine((value) => value === "" || isGoogleMapsUrl(value.replace(/^http:\/\//i, "https://")), "Paste a Google Maps link, e.g. https://maps.app.goo.gl/…"),
  vatRegistered: z.enum(["yes", "no"]),
});
type FormValues = z.infer<typeof formSchema>;
const FIELDS = ["companyName", "country", "city", "phone", "website", "about", "mapUrl", "vatRegistered"] as const;

function valuesFrom(account: SellerAccount | undefined, fallbackName: string): FormValues {
  const profile = account?.profile;
  // A change waiting for review: show what the seller asked for.
  const requested = account?.profileUpdate?.status === "pending" ? account.profileUpdate : null;
  return {
    companyName: requested?.companyName ?? profile?.companyName ?? fallbackName,
    // New sellers start in Oman, where Muhrak works today (6 Dec 2026).
    country: requested?.country ?? profile?.country ?? "OM",
    city: profile?.city ?? "",
    phone: profile?.phone ?? "",
    website: profile?.website?.replace(/^https:\/\//, "") ?? "",
    about: profile?.about ?? "",
    mapUrl: profile?.mapUrl ?? "",
    vatRegistered: (requested ? requested.vatRegistered : profile?.vatRegistered) ? "yes" : "no",
  };
}

/** A picked image: uploaded at once, attached to the profile on save. */
interface PickedImage {
  uploadId: string;
  previewUrl: string;
}

export function CompanyProfile() {
  const user = useCurrentUser("seller");
  const account = useSellerAccount();

  if (account.isPending) {
    return <PageLoader label="Loading your company profile" />;
  }
  if (account.isError || !user) {
    return <FormError message="Could not load your company profile. Reload the page to try again." />;
  }
  return <ProfileEditor account={account.data} fallbackName={user.fullName} userId={user.id} />;
}

function ProfileEditor({ account, fallbackName, userId }: { account: SellerAccount; fallbackName: string; userId: string }) {
  const save = useSaveProfile();
  const setCover = useSetCover();
  const toast = useToast();
  const [brands, setBrands] = useState<string[]>(account.profile?.brands ?? []);
  const [distributors, setDistributors] = useState<Distributor[]>(account.profile?.distributors ?? []);
  const [logo, setLogo] = useState<PickedImage | null>(null);
  /** A cover framed before the first save: saved right after the profile (a cover needs the profile row). */
  const [pendingCover, setPendingCover] = useState<{ file: File; previewUrl: string } | null>(null);
  const [coverSaving, setCoverSaving] = useState(false);
  const underReview = account.verification.status === "pending";
  const verified = account.verification.status === "approved";
  /** Verified: a save that asks for new company details waits for this confirmation. */
  const [confirming, setConfirming] = useState<SellerProfileInput | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    control,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: valuesFrom(account, fallbackName),
  });

  // Release the local previews when they are replaced or the page closes.
  useEffect(() => () => void (logo && URL.revokeObjectURL(logo.previewUrl)), [logo]);
  useEffect(() => () => void (pendingCover && URL.revokeObjectURL(pendingCover.previewUrl)), [pendingCover]);

  /** After the first save: upload the waiting cover and set it (the profile row exists now). */
  async function saveWaitingCover(cover: { file: File; previewUrl: string }) {
    setCoverSaving(true);
    try {
      const uploadId = await uploadFile("seller", "seller_cover", cover.file);
      await setCover.mutateAsync(uploadId);
      setPendingCover(null);
    } catch (err) {
      toast.error("The cover photo was not saved.", err instanceof ApiError ? err.message : "Please add it again.");
    } finally {
      setCoverSaving(false);
    }
  }

  function send(input: SellerProfileInput) {
    const before = account.profileUpdate;
    save.mutate(input, {
      onSuccess: (next) => {
        settleLeaveSave(true);
        reset(valuesFrom(next, fallbackName));
        const requested = next.profileUpdate?.status === "pending" && next.profileUpdate.id !== (before?.status === "pending" ? before.id : null);
        if (requested) {
          toast.info("Company profile saved.", "Your new company details went to Muhrak for review. Your store keeps the current ones until then.");
        } else {
          toast.success("Company profile saved.");
        }
        setLogo(null);
        if (pendingCover) void saveWaitingCover(pendingCover);
      },
      onError: (error) => {
        applyApiError(error, setError, FIELDS);
        settleLeaveSave(false);
      },
    });
  }

  /** Set while the leave dialog's Save runs: told whether the save worked (useLeaveGuard). */
  const leaveSave = useRef<((saved: boolean) => void) | null>(null);
  function settleLeaveSave(saved: boolean) {
    leaveSave.current?.(saved);
    leaveSave.current = null;
  }

  const submitValues = (values: FormValues) => {
    // Enter in a field submits too: nothing changed, nothing to save.
    if (!changed) {
      settleLeaveSave(true);
      return;
    }
    const input: SellerProfileInput = {
      companyName: values.companyName,
      country: gccCountrySchema.parse(values.country),
      city: values.city,
      phone: values.phone,
      website: values.website,
      about: values.about,
      // The written address field was removed (developer request, 8 Dec 2026): the map link is the location now.
      address: null,
      mapUrl: values.mapUrl,
      brands,
      distributors,
      vatRegistered: values.vatRegistered === "yes",
      ...(logo ? { logoUploadId: logo.uploadId } : {}),
    };
    const profile = account.profile;
    const pending = account.profileUpdate?.status === "pending" ? account.profileUpdate : null;
    const differs = (target: { companyName: string; country: string; vatRegistered: boolean } | null | undefined) =>
      !target || target.companyName !== input.companyName.trim() || target.country !== input.country || target.vatRegistered !== input.vatRegistered;
    // Verified: a NEW request for company details needs the seller's OK first.
    if (verified && differs(profile) && differs(pending)) {
      setConfirming(input);
      return;
    }
    send(input);
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => void handleSubmit(submitValues)(event);

  const [watchedName, city, countryValue, vat, mapUrlValue] = useWatch({
    control,
    name: ["companyName", "city", "country", "vatRegistered", "mapUrl"],
  });
  const savedMapUrl = account.profile?.mapUrl ?? null;
  const mapHint =
    savedMapUrl && mapUrlValue.trim() === savedMapUrl
      ? account.profile?.mapPin
        ? "Pin found. Buyers see it as a map on your store."
        : "Reading the pin from this link. If no map shows on your store in a minute, open the place in Google Maps, tap Share, copy the link and paste it here again."
      : "Open your company in Google Maps, tap Share, copy the link and paste it here.";
  const name = watchedName || fallbackName;
  // Save only when something changed: a field, the brands or the logo.
  const savedBrands = account.profile?.brands ?? [];
  const brandsChanged = brands.length !== savedBrands.length || brands.some((brand, index) => brand !== savedBrands[index]);
  const distributorsChanged = JSON.stringify(distributors) !== JSON.stringify(account.profile?.distributors ?? []);
  const changed = !account.profile || isDirty || brandsChanged || distributorsChanged || logo !== null || pendingCover !== null;
  // Leaving with unsaved changes asks first (Save / Discard / Keep editing; 8 Dec 2026).
  useLeaveGuard(
    isDirty || brandsChanged || distributorsChanged || logo !== null || pendingCover !== null,
    () =>
      new Promise<boolean>((resolve) => {
        leaveSave.current = resolve;
        void handleSubmit(submitValues, () => settleLeaveSave(false))();
      }),
  );
  const liveProducts = useProductsPreview(1).data?.counts.published ?? null;
  const parsedCountry = gccCountrySchema.safeParse(countryValue);
  const country = parsedCountry.success ? parsedCountry.data : null;

  return (
    <>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:gap-3">
        <PageTitle icon="building" section="Company" title="Company profile" description="What buyers see on your store page." className="flex-1" />
        <div className="flex flex-wrap items-center gap-3">
          <Link
            // The public store page (only shown to buyers once the company is verified).
            href={`/sellers/${userId}`}
            target="_blank"
            rel="noopener"
            className={cn(
              "flex h-[52px] items-center justify-center rounded-full border-[1.5px] border-text-strong px-7 text-base font-semibold whitespace-nowrap text-text-strong hover:bg-black/4",
              focusRing,
            )}
          >
            Preview store
          </Link>
          <button
            type="submit"
            form={FORM_ID}
            disabled={save.isPending || coverSaving || !changed}
            title={changed ? undefined : "Nothing to save yet"}
            className={cn(
              "flex h-[52px] items-center justify-center rounded-full bg-side-accent px-7 text-base font-semibold whitespace-nowrap text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50",
              focusRing,
            )}
          >
            {save.isPending || coverSaving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
        <StorePreview
          name={name}
          location={[city, country ? GCC_COUNTRY_NAMES[country] : ""].filter(Boolean).join(", ")}
          mapField={
            // Outside the <form> element, so tied to it by id (Enter saves, like the other fields).
            <FieldBlock id="mapUrl" label="Google Maps link" optional error={errors.mapUrl?.message} hint={errors.mapUrl ? undefined : mapHint}>
              <input
                id="mapUrl"
                form={FORM_ID}
                type="text"
                inputMode="url"
                maxLength={500}
                placeholder="https://maps.app.goo.gl/…"
                aria-invalid={errors.mapUrl ? true : undefined}
                aria-describedby={describedBy("mapUrl", errors.mapUrl?.message, mapHint)}
                className={inputClass}
                {...register("mapUrl")}
              />
            </FieldBlock>
          }
          brandCount={brands.length}
          productCount={liveProducts}
          logoUrl={logo?.previewUrl ?? account.profile?.logo?.url ?? null}
          onLogo={setLogo}
          hasProfile={Boolean(account.profile)}
          pendingCover={pendingCover}
          onPendingCover={setPendingCover}
          coverUrl={account.profile?.cover?.url ?? null}
          coverMissing={account.verification.coverMissing}
          verified={verified}
        />

        {confirming ? (
          <ConfirmDialog
            title="Send new company details for review?"
            confirmLabel="Send for review"
            onCancel={() => {
              setConfirming(null);
              settleLeaveSave(false);
            }}
            onConfirm={() => {
              const input = confirming;
              setConfirming(null);
              send(input);
            }}
          >
            <p>Your company stays verified. A new company name, country or VAT status must match your documents, so the Muhrak team checks it first.</p>
            <p>Until it is approved, your store, products and quotations keep showing your current details. Your other changes are saved now.</p>
            {confirming.vatRegistered && !account.profile?.vatRegistered ? (
              <InlineAlert tone="warning" size="sm" title="Becoming VAT registered: upload your VAT certificate on the Verification page so it can be reviewed with this change." />
            ) : null}
          </ConfirmDialog>
        ) : null}

        <form
          id={FORM_ID}
          method="post"
          noValidate
          onSubmit={onSubmit}
          aria-label="Company details"
          className="flex min-w-0 flex-1 flex-col gap-4 rounded-[24px] bg-panel shadow-raised px-5 py-5 sm:px-[30px] sm:py-6"
        >
          <h2 className="text-xl leading-[normal] font-medium text-text-strong">Company details</h2>
          <FormError message={errors.root?.server?.message} />
          {underReview ? (
            <InlineAlert tone="wait" size="sm" title="Your company is being reviewed, so the company name, country and VAT status are locked until the review is done." />
          ) : verified && account.profileUpdate?.status === "pending" && account.profile ? (
            <InlineAlert tone="wait" size="sm" title={<>Your new company details are being reviewed by Muhrak. Until they are approved, your store shows <strong>{account.profile.companyName}</strong>, {GCC_COUNTRY_NAMES[account.profile.country]}, VAT registered: {account.profile.vatRegistered ? "yes" : "no"}.</>} />
          ) : verified && account.profileUpdate?.status === "rejected" ? (
            <InlineAlert tone="error" size="sm" title={<>Your requested company details were not accepted: {account.profileUpdate.rejectionReason ?? "no reason given"}. Your approved details stay in use.</>} />
          ) : verified ? (
            <InlineAlert tone="info" size="sm" title="A new company name, country or VAT status is reviewed by Muhrak before it shows on your store. You stay verified meanwhile." />
          ) : null}

          <div className="flex flex-col gap-4 sm:flex-row">
            <FieldBlock id="companyName" label="Company name" error={errors.companyName?.message}>
              <input
                id="companyName"
                autoComplete="organization"
                readOnly={underReview}
                aria-invalid={errors.companyName ? true : undefined}
                aria-describedby={describedBy("companyName", errors.companyName?.message)}
                className={inputClass}
                {...register("companyName")}
              />
            </FieldBlock>
            <FieldBlock id="phone" label="Phone" error={errors.phone?.message}>
              <input
                id="phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="+968 9123 4567"
                aria-invalid={errors.phone ? true : undefined}
                aria-describedby={describedBy("phone", errors.phone?.message)}
                className={inputClass}
                {...register("phone")}
              />
            </FieldBlock>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row">
            <FieldBlock id="country" label="Country" error={errors.country?.message}>
              {underReview ? (
                <>
                  <input id="country" readOnly value={country ? GCC_COUNTRY_NAMES[country] : ""} className={inputClass} />
                  <input type="hidden" {...register("country")} />
                </>
              ) : (
              <div className="relative">
                <select
                  id="country"
                  aria-invalid={errors.country ? true : undefined}
                  aria-describedby={describedBy("country", errors.country?.message)}
                  className={cn(inputClass, "appearance-none pr-11")}
                  {...register("country")}
                >
                  <option value="" disabled>
                    Choose a country
                  </option>
                  {countryOptions(account?.profile?.country).map((code) => (
                    <option key={code} value={code}>
                      {GCC_COUNTRY_NAMES[code]}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-text-muted" />
              </div>
              )}
            </FieldBlock>
            <FieldBlock id="city" label="City" error={errors.city?.message}>
              <input
                id="city"
                autoComplete="address-level2"
                placeholder="Muscat"
                aria-invalid={errors.city ? true : undefined}
                aria-describedby={describedBy("city", errors.city?.message)}
                className={inputClass}
                {...register("city")}
              />
            </FieldBlock>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row">
            <FieldBlock id="website" label="Website" optional error={errors.website?.message}>
              <input
                id="website"
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="alnoorparts.om"
                aria-invalid={errors.website ? true : undefined}
                aria-describedby={describedBy("website", errors.website?.message)}
                className={inputClass}
                {...register("website")}
              />
            </FieldBlock>
            {underReview ? (
              <FieldBlock id="vatRegistered" label="VAT registered">
                <input id="vatRegistered" readOnly value={vat === "yes" ? "Yes" : "No"} className={inputClass} />
                <input type="hidden" {...register("vatRegistered")} />
              </FieldBlock>
            ) : (
            <fieldset className="flex min-w-0 flex-1 flex-col gap-2">
              <legend className="mb-2 text-sm leading-[normal] font-medium text-text-strong">VAT registered</legend>
              <div className="flex h-[52px] gap-1 rounded-[12px] border border-line bg-panel p-1">
                {(["yes", "no"] as const).map((value) => (
                  <label
                    key={value}
                    className="flex flex-1 cursor-pointer items-center justify-center rounded-[9px] text-[15px] font-medium text-text-muted has-checked:bg-sidebar-bg has-checked:text-white has-focus-visible:ring-3 has-focus-visible:ring-brand-blue/40 has-disabled:cursor-not-allowed"
                  >
                    <input type="radio" value={value} className="sr-only" {...register("vatRegistered")} />
                    {value === "yes" ? "Yes" : "No"}
                  </label>
                ))}
              </div>
            </fieldset>
            )}
          </div>

          <FieldBlock id="about" label="About" error={errors.about?.message}>
            <textarea
              id="about"
              rows={4}
              maxLength={1000}
              placeholder="What you sell and where you deliver."
              aria-invalid={errors.about ? true : undefined}
              aria-describedby={describedBy("about", errors.about?.message)}
              className={cn(inputClass, "h-[92px] resize-none py-3")}
              {...register("about")}
            />
          </FieldBlock>

          <BrandChips brands={brands} onChange={setBrands} />

          <DistributorsEditor distributors={distributors} onChange={setDistributors} defaultCountry={countryValue || "OM"} />
        </form>
      </div>
    </>
  );
}

/**
 * Left card: how the store looks to buyers. The top is the store cover with
 * the logo on its white tab (as on the directory card), with the logo and
 * cover buttons under it (developer request, 6 Dec 2026: the cover sits
 * with the logo, not in a section of its own).
 */
function StorePreview({
  name,
  location,
  mapField,
  brandCount,
  productCount,
  logoUrl,
  onLogo,
  hasProfile,
  pendingCover,
  onPendingCover,
  coverUrl,
  coverMissing,
  verified,
}: {
  hasProfile: boolean;
  pendingCover: { file: File; previewUrl: string } | null;
  onPendingCover: (cover: { file: File; previewUrl: string } | null) => void;
  coverUrl: string | null;
  coverMissing: boolean;
  /** The company is verified: the blue mark after the name. */
  verified: boolean;
  name: string;
  location: string;
  /** The Google Maps link field (8 Dec 2026): in the store card, where the about text used to be. */
  mapField: ReactNode;
  brandCount: number;
  /** Live (published) products: what buyers can see. Null while loading. */
  productCount: number | null;
  logoUrl: string | null;
  onLogo: (image: PickedImage) => void;
}) {
  const [error, setError] = useState<string>();
  return (
    <section aria-label="Store preview" className="flex w-full shrink-0 flex-col overflow-hidden rounded-[24px] bg-panel shadow-raised lg:w-[400px]">
      <StoreCoverEditor
        hasProfile={hasProfile}
        pending={pendingCover}
        onPending={onPendingCover}
        name={name}
        coverUrl={coverUrl}
        coverMissing={coverMissing}
        logoUrl={logoUrl}
        logoAction={
          <ImagePicker
            purpose="seller_logo"
            label={logoUrl ? "Change logo" : "Add logo"}
            onPicked={onLogo}
            onError={setError}
            className="inline-flex h-[34px] items-center justify-center rounded-full border border-black/25 px-3.5 text-[13px] font-medium text-text-strong hover:bg-black/4"
          />
        }
      />
      <div className="flex flex-col gap-5 px-7 pt-5 pb-7">
        <div className="flex flex-col gap-3.5">
          <div className="flex min-w-0 flex-col gap-1.5 leading-[normal]">
            <p className="flex items-center gap-2 text-2xl font-medium tracking-[-0.01em] text-text-strong">
              <span className="min-w-0 break-words">{name}</span>
              {/* Verified: the blue mark buyers see (developer request, 6 Dec 2026). */}
              {verified ? <VerifiedMark className="size-[22px]" /> : null}
            </p>
            {/* No "Seller account" chip: the sidebar already says it (developer rule, 2 Dec 2026). */}
            {location ? <p className="text-sm text-text-muted">{location}</p> : null}
          </div>
        </div>
        {error ? (
          <p role="alert" className="text-[13px] leading-[normal] text-destructive">
            {error}
          </p>
        ) : null}
        {mapField}
        <div className="h-px bg-line" />
        <dl className="flex gap-8 leading-[normal]">
          {[
            // Store views are not tracked yet, so no number is shown for them (no made-up data).
            { label: "Live products", value: productCount ?? "–" },
            { label: "Brands", value: brandCount },
          ].map((stat) => (
            <div key={stat.label} className="flex flex-col-reverse gap-0.5">
              <dt className="text-[13px] text-text-subtle">{stat.label}</dt>
              <dd className="text-[28px] text-text-strong">{stat.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** A button that opens the file chooser, uploads the image and hands back a preview. */
function ImagePicker({
  purpose,
  label,
  onPicked,
  onError,
  className,
}: {
  purpose: UploadPurpose;
  label: string;
  onPicked: (image: PickedImage) => void;
  onError: (message: string | undefined) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = checkFile(purpose, file);
    if (problem) {
      onError(problem);
      return;
    }
    onError(undefined);
    setBusy(true);
    try {
      const uploadId = await uploadFile("seller", purpose, file);
      onPicked({ uploadId, previewUrl: URL.createObjectURL(file) });
    } catch (error) {
      onError(error instanceof ApiError ? error.message : "The upload did not finish. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        title={describeRules(purpose)}
        className={cn("leading-[normal] disabled:opacity-60", focusRing, className)}
      >
        {busy ? "Uploading…" : label}
      </button>
      <input ref={input} type="file" accept={acceptFor(purpose)} className="hidden" onChange={onChange} />
    </>
  );
}

/** "Brands you carry": chips with remove buttons and an inline "+ Add brand". */
function BrandChips({ brands, onChange }: { brands: string[]; onChange: (brands: string[]) => void }) {
  const inputId = useId();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();

  function commit() {
    const value = draft.trim().replace(/\s+/g, " ");
    if (!value) {
      setAdding(false);
      return;
    }
    if (value.length > 40) return setError("Keep brand names under 40 characters.");
    if (brands.some((brand) => brand.toLowerCase() === value.toLowerCase())) return setError("That brand is already listed.");
    onChange([...brands, value]);
    setDraft("");
    setError(undefined);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      setDraft("");
      setAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm leading-[normal] font-medium text-text-strong" id={`${inputId}-label`}>
        Brands you carry
      </p>
      <ul aria-labelledby={`${inputId}-label`} className="flex flex-wrap gap-2">
        {brands.map((brand) => (
          <li key={brand} className="flex items-center gap-1 rounded-full bg-surface py-[7px] pr-2 pl-3.5 text-[13px] leading-[normal] font-medium text-text-strong">
            {brand}
            <button
              type="button"
              aria-label={`Remove ${brand}`}
              onClick={() => onChange(brands.filter((item) => item !== brand))}
              className={cn("flex size-4 items-center justify-center rounded-full text-text-muted hover:text-text-strong", focusRing)}
            >
              <X aria-hidden className="size-3" />
            </button>
          </li>
        ))}
        <li>
          {adding ? (
            <input
              id={inputId}
              autoFocus
              value={draft}
              maxLength={40}
              aria-label="Brand name"
              placeholder="Brand name"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={commit}
              className={cn("h-[31px] w-36 rounded-full border border-line px-3.5 text-[13px] text-text-strong", focusRing)}
            />
          ) : brands.length < MAX_BRANDS ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className={cn(
                "rounded-full border border-dashed border-line px-3.5 py-[7px] text-[13px] leading-[normal] font-medium text-text-muted hover:text-text-strong",
                focusRing,
              )}
            >
              + Add brand
            </button>
          ) : null}
        </li>
      </ul>
      {error ? <p className="text-[13px] leading-[normal] text-destructive">{error}</p> : null}
    </div>
  );
}
