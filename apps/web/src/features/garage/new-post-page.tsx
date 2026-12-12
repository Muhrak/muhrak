"use client";

import { LockedCountryInput, OmanCityList } from "@/components/forms/oman";
import { InlineAlert } from "@/components/ui/alert";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ChevronDown, ImagePlus, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import {
  GARAGE_CONDITION_LABELS,
  GARAGE_LIMITS,
  GARAGE_NO_CONTACT,
  GARAGE_POST_DAYS,
  garageConditionSchema,
  gccCountrySchema,
  hasContactDetails,
  hasLetters,
  isPartNumber,
  isPlaceName,
  PART_NUMBER_MESSAGE,
  PLACE_NAME_MESSAGE,
  RFQ_NEEDED_BY_LABELS,
  rfqNeededBySchema,
} from "@/schemas";
import { Footer, SiteNav } from "@/components/landing/sections";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { applyApiError } from "@/features/auth/form-errors";
import { RequireRole } from "@/features/auth/guards";
import { softCard, softFocus } from "@/features/storefront/soft";
import { acceptFor, checkFile, describeRules, uploadFile } from "@/features/upload/upload-file";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useCreateGaragePost } from "./api";

/**
 * /garage/new (30 Nov 2026): a buyer posts a part they could not find. Buyers
 * only (others go to the buyer login and come back). The photos are uploaded
 * when the form is sent (checked and cleaned by the API: location and camera
 * details removed); an upload that worked is kept, so a retry does not send
 * it again. The browser makes a post key when the page opens; sending the
 * form twice gives one post.
 */

const fieldClass = cn(
  "w-full min-w-0 rounded-[12px] border border-black/10 bg-black/[0.025] px-4 py-[14px] text-base leading-[normal] text-ink placeholder:text-ink-placeholder aria-invalid:border-destructive",
  softFocus,
);

const noContact = (value: string) => !hasContactDetails(value);

const formSchema = z.object({
  caption: z
    .string()
    .trim()
    .max(GARAGE_LIMITS.maxCaption, `Keep the caption under ${GARAGE_LIMITS.maxCaption} characters`)
    .refine((value) => !value || hasLetters(value, 2), "Write the caption in words, e.g. Does anyone have this?")
    .refine(noContact, GARAGE_NO_CONTACT),
  partName: z
    .string()
    .trim()
    .min(2, "Describe the part in a few words")
    .max(120)
    .refine((value) => hasLetters(value, 2), "Describe the part in words, e.g. Hydraulic pump")
    .refine(noContact, GARAGE_NO_CONTACT),
  partNumber: z
    .string()
    .trim()
    .max(40)
    .refine((value) => !value || isPartNumber(value), PART_NUMBER_MESSAGE),
  fitment: z
    .string()
    .trim()
    .max(100)
    .refine((value) => !value || hasLetters(value, 2), "Name the machine, e.g. Kobelco SK380")
    .refine(noContact, GARAGE_NO_CONTACT),
  quantity: z.number({ error: "Enter a quantity" }).int("Whole numbers only").min(1, "At least 1").max(GARAGE_LIMITS.maxQuantity, "Too many"),
  condition: garageConditionSchema,
  neededBy: rfqNeededBySchema,
  deliveryCountry: gccCountrySchema,
  deliveryCity: z.string().trim().min(1, "Enter the city to deliver to").max(60).refine(isPlaceName, PLACE_NAME_MESSAGE),
  note: z.string().trim().max(1000, "Keep the note under 1,000 characters").refine(noContact, GARAGE_NO_CONTACT),
});
type FormValues = z.infer<typeof formSchema>;
type FormInput = z.input<typeof formSchema>;

const FIELDS = ["caption", "partName", "partNumber", "fitment", "quantity", "condition", "neededBy", "deliveryCountry", "deliveryCity", "note"] as const;

interface Picked {
  key: string;
  file: File;
  previewUrl: string;
}

export function NewGaragePostPage() {
  return (
    <main className="flex flex-1 flex-col bg-white text-ink">
      <SiteNav side="buyer" current="Garage" />
      <div className="mx-auto w-full max-w-[720px] px-4 pt-6 pb-24 font-ai sm:pt-10">
        <Link href="/garage" className={cn("inline-flex items-center gap-1.5 rounded-sm text-sm text-ink-tertiary hover:text-ink", softFocus)}>
          <ArrowLeft aria-hidden className="size-4" />
          Garage
        </Link>
        <h1 className="mt-4 text-[28px] leading-[1.15] font-medium tracking-[-0.03em] sm:text-[32px]">Post a part you need</h1>
        <p className="mt-2 text-base text-ink-tertiary">
          Sellers who have it reply to you through Muhrak. Your post shows your first name and city only, and stays open for {GARAGE_POST_DAYS} days.
        </p>
        <Suspense fallback={<Spinner label="Loading" className="py-20" />}>
          <RequireRole role="buyer" fallback={<Spinner label="Loading" className="py-20" />}>
            <PostForm />
          </RequireRole>
        </Suspense>
      </div>
      <Footer side="buyer" soft />
    </main>
  );
}

function PostForm() {
  const router = useRouter();
  const toast = useToast();
  const create = useCreateGaragePost();
  const [postKey] = useState(() => crypto.randomUUID());
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState("Posting…");
  const fileInput = useRef<HTMLInputElement>(null);
  /** Photo key -> its checked upload id, so a retry does not upload it again. */
  const [uploaded, setUploaded] = useState<Record<string, string>>({});

  // Free the local previews when the page closes.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl)), []);

  const {
    register,
    handleSubmit,
    setValue,
    control,
    setError,
    formState: { errors },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      caption: "",
      partName: "",
      partNumber: "",
      fitment: "",
      quantity: 1,
      condition: "any",
      neededBy: "one_week",
      deliveryCountry: "OM",
      deliveryCity: "",
      note: "",
    },
  });
  const quantity = Number(useWatch({ control, name: "quantity" })) || 0;

  function addFiles(files: FileList | null) {
    if (!files) return;
    const room = GARAGE_LIMITS.maxPhotos - photos.length;
    const added: Picked[] = [];
    let problem: string | null = null;
    for (const file of Array.from(files)) {
      const issue = checkFile("part_photo", file);
      if (issue) {
        problem = issue;
        continue;
      }
      if (added.length >= room) {
        problem = `Up to ${GARAGE_LIMITS.maxPhotos} photos.`;
        break;
      }
      added.push({ key: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file) });
    }
    setPhotos((list) => [...list, ...added]);
    setPhotoError(problem);
  }

  function removePhoto(key: string) {
    setPhotos((list) => {
      const gone = list.find((photo) => photo.key === key);
      if (gone) URL.revokeObjectURL(gone.previewUrl);
      return list.filter((photo) => photo.key !== key);
    });
    setPhotoError(null);
  }

  async function onSubmit(values: FormValues) {
    if (sending) return;
    if (photos.length < GARAGE_LIMITS.minPhotos) {
      setPhotoError("Add at least one photo of the part.");
      return;
    }
    setSending(true);
    try {
      // Upload what is not uploaded yet, all at once; keep each id so a retry does not upload it again.
      const todo = photos.filter((photo) => !uploaded[photo.key]);
      let done = 0;
      if (todo.length > 0) setProgress(`Uploading photos 0 of ${todo.length}…`);
      const fresh = await Promise.all(
        todo.map(async (photo) => {
          const id = await uploadFile("buyer", "part_photo", photo.file);
          setUploaded((map) => ({ ...map, [photo.key]: id }));
          done += 1;
          setProgress(`Uploading photos ${done} of ${todo.length}…`);
          return [photo.key, id] as const;
        }),
      );
      const known: Record<string, string> = { ...uploaded, ...Object.fromEntries(fresh) };
      const ids = photos.map((photo) => known[photo.key]!);
      setProgress("Posting…");
      const post = await create.mutateAsync({
        postKey,
        photoUploadIds: ids,
        caption: values.caption || null,
        partName: values.partName,
        partNumber: values.partNumber || null,
        fitment: values.fitment || null,
        quantity: values.quantity,
        condition: values.condition,
        neededBy: values.neededBy,
        deliveryCountry: values.deliveryCountry,
        deliveryCity: values.deliveryCity,
        note: values.note || null,
      });
      toast.success("Your part is posted", "Sellers who have it will reply through Muhrak.");
      router.replace(`/garage/${post.id}`);
    } catch (error) {
      // A photo the API refused (or that was already used) is uploaded again next time.
      if (error instanceof ApiError && /photo/i.test(error.message)) {
        setUploaded({});
      }
      applyApiError(error, setError, FIELDS);
      setSending(false);
    }
  }

  // Fields wrong too: still say a photo is missing, so the buyer sees every problem at once.
  function onInvalid() {
    if (photos.length < GARAGE_LIMITS.minPhotos) setPhotoError("Add at least one photo of the part.");
  }

  const step = (delta: number) => {
    const next = Math.min(GARAGE_LIMITS.maxQuantity, Math.max(1, (quantity || 0) + delta));
    setValue("quantity", next, { shouldValidate: true });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} noValidate className={cn("mt-8 flex flex-col gap-6 p-5 sm:p-7", softCard)}>
      {/* A line of the buyer's own above the photo on the board (developer request, 12 Dec 2026). */}
      <Field id="garage-caption" label="Caption" optional error={errors.caption?.message}>
        <input id="garage-caption" maxLength={GARAGE_LIMITS.maxCaption} placeholder="e.g. Does anyone have this?" aria-invalid={Boolean(errors.caption)} className={fieldClass} {...register("caption")} />
      </Field>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">
          Photos <span className="font-normal text-ink-tertiary">1 to {GARAGE_LIMITS.maxPhotos}</span>
        </p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photos.map((photo, index) => (
            <li key={photo.key} className="relative aspect-square overflow-hidden rounded-[16px] bg-[#ededf0]">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the buyer's own file */}
              <img src={photo.previewUrl} alt={`Photo ${index + 1}`} className="size-full object-cover" />
              <button
                type="button"
                onClick={() => removePhoto(photo.key)}
                disabled={sending}
                aria-label={`Remove photo ${index + 1}`}
                className={cn("absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/75", softFocus)}
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
          {photos.length < GARAGE_LIMITS.maxPhotos ? (
            <li>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={sending}
                className={cn(
                  "flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-[16px] border-[1.5px] border-dashed border-black/15 text-sm text-ink-secondary hover:border-black/30 hover:bg-black/[0.02]",
                  softFocus,
                )}
              >
                <ImagePlus aria-hidden className="size-6" strokeWidth={1.6} />
                {photos.length === 0 ? "Add photos" : "Add another"}
              </button>
            </li>
          ) : null}
        </ul>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={acceptFor("part_photo")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
        />
        <p className={cn("text-[13px]", photoError ? "text-destructive" : "text-ink-tertiary")} role={photoError ? "alert" : undefined}>
          {photoError ?? `${describeRules("part_photo")} each. Location and camera details are removed.`}
        </p>
      </div>

      <Field id="garage-part" label="Part" error={errors.partName?.message}>
        <input id="garage-part" maxLength={120} placeholder="e.g. Swing motor seal kit" aria-invalid={Boolean(errors.partName)} className={fieldClass} {...register("partName")} />
      </Field>
      <div className="flex flex-col gap-6 sm:flex-row sm:gap-4">
        <Field id="garage-part-number" label="Part number" optional error={errors.partNumber?.message}>
          <input id="garage-part-number" maxLength={40} placeholder="e.g. XKAH-00123" aria-invalid={Boolean(errors.partNumber)} className={fieldClass} {...register("partNumber")} />
        </Field>
        <Field id="garage-fits" label="Fits" optional error={errors.fitment?.message}>
          <input id="garage-fits" maxLength={100} placeholder="e.g. Hyundai R210-9, 2016" aria-invalid={Boolean(errors.fitment)} className={fieldClass} {...register("fitment")} />
        </Field>
      </div>

      <div className="flex flex-col gap-6 sm:flex-row sm:gap-4">
        <Field id="garage-quantity" label="Quantity" error={errors.quantity?.message}>
          <div className={cn("flex items-center rounded-[12px] border border-black/10 bg-black/[0.025]", errors.quantity && "border-destructive")}>
            <button type="button" aria-label="One less" onClick={() => step(-1)} disabled={quantity <= 1} className={cn("flex h-[50px] w-12 items-center justify-center rounded-l-[12px] text-ink-tertiary hover:text-ink disabled:opacity-40", softFocus)}>
              <Minus aria-hidden className="size-4" />
            </button>
            <input
              id="garage-quantity"
              type="number"
              inputMode="numeric"
              onKeyDown={(event) => {
                // Whole numbers only: the browser's number field also takes e, +, - and a decimal point.
                if (["e", "E", "+", "-", ".", ","].includes(event.key)) event.preventDefault();
              }}
              onWheel={(event) => event.currentTarget.blur()}
              min={1}
              max={GARAGE_LIMITS.maxQuantity}
              aria-invalid={Boolean(errors.quantity)}
              className={cn("h-[50px] min-w-0 flex-1 bg-transparent text-center text-base text-ink [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none", softFocus)}
              {...register("quantity", { valueAsNumber: true })}
            />
            <button type="button" aria-label="One more" onClick={() => step(1)} className={cn("flex h-[50px] w-12 items-center justify-center rounded-r-[12px] text-ink-tertiary hover:text-ink", softFocus)}>
              <Plus aria-hidden className="size-4" />
            </button>
          </div>
        </Field>
        <Field id="garage-condition" label="Condition">
          <SelectBox id="garage-condition" {...register("condition")}>
            {garageConditionSchema.options.map((value) => (
              <option key={value} value={value}>
                {GARAGE_CONDITION_LABELS[value]}
              </option>
            ))}
          </SelectBox>
        </Field>
        <Field id="garage-needed-by" label="Needed by">
          <SelectBox id="garage-needed-by" {...register("neededBy")}>
            {rfqNeededBySchema.options.map((value) => (
              <option key={value} value={value}>
                {RFQ_NEEDED_BY_LABELS[value]}
              </option>
            ))}
          </SelectBox>
        </Field>
      </div>

      <div className="flex flex-col gap-6 sm:flex-row sm:gap-4">
        <Field id="garage-city" label="Deliver to (city)" error={errors.deliveryCity?.message}>
          <input id="garage-city" list="garage-city-list" maxLength={60} autoComplete="address-level2" placeholder="e.g. Muscat" aria-invalid={Boolean(errors.deliveryCity)} className={fieldClass} {...register("deliveryCity")} />
          <OmanCityList id="garage-city-list" />
        </Field>
        <Field id="garage-country" label="Country">
          {/* Oman only for now (developer request, 10 Dec 2026): shown, not chosen. */}
          <LockedCountryInput id="garage-country" className={fieldClass} />
          <input type="hidden" {...register("deliveryCountry")} />
        </Field>
      </div>

      <Field id="garage-note" label="More details" optional error={errors.note?.message}>
        <textarea
          id="garage-note"
          rows={4}
          maxLength={1000}
          placeholder="Anything that helps a seller recognise the part: size, markings, what failed, brands you accept"
          aria-invalid={Boolean(errors.note)}
          className={cn(fieldClass, "resize-y")}
          {...register("note")}
        />
      </Field>

      <p className="text-[13px] text-ink-tertiary">{GARAGE_NO_CONTACT}</p>

      {errors.root?.server ? (
        <InlineAlert tone="error" size="sm" title={errors.root.server.message} />
      ) : null}

      <div className="flex flex-col-reverse gap-3 border-t border-black/8 pt-6 sm:flex-row sm:justify-end">
        <Link href="/garage" className={cn("flex justify-center rounded-full border border-black/25 px-6 py-[14px] text-[15px] leading-[normal] font-medium text-ink-secondary hover:bg-black/4", softFocus)}>
          Cancel
        </Link>
        <button
          type="submit"
          disabled={sending}
          aria-live="polite"
          className={cn("rounded-full bg-ink px-7 py-[14px] text-[15px] leading-[normal] font-medium text-white hover:opacity-90 disabled:opacity-60", softFocus)}
        >
          {sending ? progress : "Post part"}
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, optional, error, children }: { id: string; label: string; optional?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm leading-[normal] font-medium">
        {label}
        {optional ? <span className="font-normal text-ink-tertiary">Optional</span> : null}
      </label>
      {children}
      {error ? <p className="text-[13px] leading-[normal] text-destructive">{error}</p> : null}
    </div>
  );
}

function SelectBox({ id, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select id={id} className={cn(fieldClass, "appearance-none pr-11")} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-ink-tertiary" />
    </div>
  );
}
