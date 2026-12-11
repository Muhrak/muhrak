"use client";

import { PageTitle } from "@/components/layout/page-title";
import { useLeaveGuard } from "@/components/layout/leave-guard";
import { ProductDocumentsCard } from "@/features/documents/product-documents-card";
import { InlineAlert } from "@/components/ui/alert";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CONDITION_LABELS,
  formatYearRange,
  ISO_COUNTRY_CODES,
  normalizePartNumber,
  PACK_UNITS,
  PART_SOURCE_LABELS,
  parseYearRange,
  priceInputSchema,
  PRODUCT_LIMITS,
  productConditionSchema,
  productPartSourceSchema,
  productUnitSchema,
  UNIT_LABELS,
  WARRANTY_MONTHS,
  warrantyLabel,
  type AiConfidence,
  type AiSuggestion,
  type Product,
  type ProductInput,
  type ProductStatusAction,
} from "@/schemas";
import { ChevronDown, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useAiAvailable } from "@/features/ai/api";
import { FormError } from "@/features/auth/field";
import { applyApiError } from "@/features/auth/form-errors";
import { useSellerAccount } from "@/features/seller/api";
import { describedBy, FieldBlock, focusRing, inputClass } from "@/features/seller/parts";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useBrandSuggestions, useCategories, useCreateProduct, useProductStatus, useUpdateProduct } from "./api";
import { AiFill } from "./ai-fill";
import { ProductStatusChip, STATUS_DONE, toDecimalText } from "./parts";
import { PhotoPicker, type PhotoItem } from "./photo-picker";
import { useToast } from "@/components/ui/toast";

/**
 * Add / Edit product (Figma "Seller – Add product (Light)", fields from
 * 8 Dec 2026): seven sections in order: Basics, Identification, Fitment
 * (left); Price and selling terms, Warranty and origin, Shipping details,
 * Photos and Documents (right). Every rule is enforced again by the API;
 * this form only helps.
 */

const FORM_ID = "product-form";

/** "2.5" kg -> 2500 g; "" -> null; undefined when it cannot be read (no floats: digits only). */
function kgToGrams(text: string): number | null | undefined {
  if (text === "") return null;
  const match = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return undefined;
  return Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0"));
}

/** "30.5" cm -> 305 mm; "" -> null; undefined when it cannot be read. */
function cmToMm(text: string): number | null | undefined {
  if (text === "") return null;
  const match = /^(\d{1,5})(?:\.(\d))?$/.exec(text);
  if (!match) return undefined;
  return Number(match[1]) * 10 + Number(match[2] ?? "0");
}

const gramsToKg = (grams: number) => String(Number((grams / 1000).toFixed(2)));
const mmToCm = (mm: number) => String(Number((mm / 10).toFixed(1)));

const wholeNumber = (max: number) => (text: string) => /^\d{1,7}$/.test(text) && Number(text) >= 1 && Number(text) <= max;

const formSchema = z
  .object({
    name: z.string().trim().min(3, "Enter a product name of at least 3 characters").max(120, "Keep the name under 120 characters"),
    brand: z.string().trim().max(60),
    categoryId: z.string().min(1, "Choose a category"),
    partSource: z.union([productPartSourceSchema, z.literal("")]).refine((value) => value !== "", "Choose a part type"),
    condition: productConditionSchema,
    description: z.string().trim().max(2000),
    partNumber: z.string().trim().max(40),
    sku: z.string().trim().max(60, "Keep the SKU under 60 characters"),
    price: z.string().trim(),
    priceOnRequest: z.boolean(),
    unit: productUnitSchema,
    unitsPerPack: z.string().trim(),
    minOrderQuantity: z.string().trim().refine(wholeNumber(PRODUCT_LIMITS.maxStock), "Enter a whole number, 1 or more"),
    stock: z.string().trim().regex(/^\d{0,7}$/, "Enter a whole number"),
    availability: z.enum(["in_stock", "on_order", "on_request"]),
    leadTimeDays: z.string().trim(),
    warrantyMonths: z.string(),
    originCountry: z.string(),
    weight: z.string().trim(),
    length: z.string().trim(),
    width: z.string().trim(),
    height: z.string().trim(),
  })
  .superRefine((values, ctx) => {
    if (!values.priceOnRequest) {
      const price = priceInputSchema.safeParse(values.price);
      if (!price.success) ctx.addIssue({ code: "custom", path: ["price"], message: price.error.issues[0]?.message ?? "Enter a price" });
      else if (/^0+(\.0+)?$/.test(values.price)) ctx.addIssue({ code: "custom", path: ["price"], message: "The price must be more than zero" });
    }
    if (PACK_UNITS.includes(values.unit) && !wholeNumber(PRODUCT_LIMITS.maxUnitsPerPack)(values.unitsPerPack)) {
      ctx.addIssue({ code: "custom", path: ["unitsPerPack"], message: "Enter a whole number, 1 or more" });
    }
    if (values.availability === "on_order") {
      const days = Number(values.leadTimeDays);
      if (!/^\d{1,2}$/.test(values.leadTimeDays) || days < 1 || days > PRODUCT_LIMITS.maxLeadTimeDays) {
        ctx.addIssue({ code: "custom", path: ["leadTimeDays"], message: `Enter 1 to ${PRODUCT_LIMITS.maxLeadTimeDays} days` });
      }
    }
    const weight = kgToGrams(values.weight);
    if (weight === undefined || weight === 0) ctx.addIssue({ code: "custom", path: ["weight"], message: "Enter kilograms above 0, e.g. 2.5" });
    const sides = [values.length, values.width, values.height];
    if (sides.some(Boolean)) {
      for (const [index, side] of (["length", "width", "height"] as const).entries()) {
        const mm = cmToMm(sides[index]!);
        if (mm === undefined || mm === null || mm === 0) ctx.addIssue({ code: "custom", path: [side], message: "Enter all three sizes in cm, above 0" });
      }
    }
  });
type FormValues = z.input<typeof formSchema>;

const FIELDS = [
  "name",
  "brand",
  "categoryId",
  "partSource",
  "condition",
  "description",
  "partNumber",
  "sku",
  "price",
  "unitsPerPack",
  "minOrderQuantity",
  "stock",
  "leadTimeDays",
  "warrantyMonths",
  "originCountry",
  "weight",
  "length",
] as const;

/** A "Fits machines" row as typed: the year is text ("2021" or "2018-2022"). */
type FitmentRow = { make: string; model: string; year: string };

function fitmentRowsFrom(product: Product | null): FitmentRow[] {
  return (product?.fitments ?? []).map((fit) => ({ make: fit.make, model: fit.model, year: formatYearRange(fit).replace("–", "-") }));
}

function valuesFrom(product: Product | null): FormValues {
  return {
    name: product?.name ?? "",
    brand: product?.brand ?? "",
    categoryId: product?.category.id ?? "",
    partSource: product?.partSource ?? "",
    condition: product?.condition ?? "new",
    description: product?.description ?? "",
    partNumber: product?.partNumbers[0] ?? "",
    sku: product?.sku ?? "",
    price: product?.price ? toDecimalText(product.price) : "",
    priceOnRequest: product ? product.price === null : false,
    unit: product?.unit ?? "piece",
    unitsPerPack: String(product?.unitsPerPack ?? 1),
    minOrderQuantity: String(product?.minOrderQuantity ?? 1),
    stock: product?.stockQuantity === null || product?.stockQuantity === undefined ? "" : String(product.stockQuantity),
    availability: product?.availability ?? "in_stock",
    leadTimeDays: product?.leadTimeDays ? String(product.leadTimeDays) : "",
    warrantyMonths: product?.warrantyMonths === null || product?.warrantyMonths === undefined ? "" : String(product.warrantyMonths),
    originCountry: product?.originCountry ?? "",
    weight: product?.weightGrams ? gramsToKg(product.weightGrams) : "",
    length: product?.dimensionsMm ? mmToCm(product.dimensionsMm.length) : "",
    width: product?.dimensionsMm ? mmToCm(product.dimensionsMm.width) : "",
    height: product?.dimensionsMm ? mmToCm(product.dimensionsMm.height) : "",
  };
}

function photosFrom(product: Product | null): PhotoItem[] {
  return (product?.photos ?? []).map((photo) => ({
    key: photo.uploadId,
    uploadId: photo.uploadId,
    previewUrl: photo.thumbUrl,
    state: "ready",
    local: false,
  }));
}

/** Form values (already validated) -> the API input. */
function toInput(values: FormValues, extraPartNumbers: string[], fitments: FitmentRow[], photos: PhotoItem[]): ProductInput {
  const pack = PACK_UNITS.includes(values.unit);
  const dims = [cmToMm(values.length), cmToMm(values.width), cmToMm(values.height)];
  return {
    name: values.name.trim(),
    categoryId: values.categoryId,
    partNumbers: [values.partNumber, ...extraPartNumbers].map((value) => value.trim()).filter(Boolean),
    brand: values.brand.trim() || null,
    partSource: values.partSource === "" ? "other" : values.partSource,
    condition: values.condition,
    sku: values.sku.trim() || null,
    price: values.priceOnRequest ? null : values.price.trim(),
    unit: values.unit,
    unitsPerPack: pack ? Number(values.unitsPerPack) : 1,
    minOrderQuantity: Number(values.minOrderQuantity),
    stockQuantity: values.stock.trim() === "" ? null : Number(values.stock),
    availability: values.availability,
    leadTimeDays: values.availability === "on_order" ? Number(values.leadTimeDays) : null,
    warrantyMonths: values.warrantyMonths === "" ? null : (Number(values.warrantyMonths) as 0 | 3 | 6 | 12 | 24),
    originCountry: (values.originCountry || null) as ProductInput["originCountry"],
    weightGrams: kgToGrams(values.weight.trim()) ?? null,
    dimensionsMm: dims.every((side) => typeof side === "number") ? { length: dims[0]!, width: dims[1]!, height: dims[2]! } : null,
    description: values.description.trim() || null,
    fitments: fitments.map((fit) => ({ make: fit.make.trim(), model: fit.model.trim(), ...(parseYearRange(fit.year) ?? { yearFrom: null, yearTo: null }) })),
    photoUploadIds: photos.flatMap((photo) => (photo.state === "ready" && photo.uploadId ? [photo.uploadId] : [])),
  };
}

const outlineButton = cn(
  "flex h-[52px] items-center justify-center rounded-full border-[1.5px] border-text-strong px-7 text-base font-semibold whitespace-nowrap text-text-strong hover:bg-black/4 disabled:opacity-60",
  focusRing,
);
const primaryButton = cn(
  "flex h-[52px] items-center justify-center rounded-full bg-side-accent px-7 text-base font-semibold whitespace-nowrap text-white hover:opacity-90 disabled:opacity-60",
  focusRing,
);

/** Add product (`product` null) or edit an existing one. */
export function ProductForm({ product }: { product: Product | null }) {
  const router = useRouter();
  const account = useSellerAccount();
  const categories = useCategories();
  const create = useCreateProduct();
  const update = useUpdateProduct(product?.id ?? "");
  const status = useProductStatus();

  const [photos, setPhotos] = useState<PhotoItem[]>(() => photosFrom(product));
  const [extraPartNumbers, setExtraPartNumbers] = useState<string[]>(() => product?.partNumbers.slice(1) ?? []);
  const [fitments, setFitments] = useState<FitmentRow[]>(() => fitmentRowsFrom(product));
  const toast = useToast();
  const [stale, setStale] = useState(false);
  const [listError, setListError] = useState<string>();
  /** Fields the AI filled in, with how sure it was (shown under the field). */
  const [aiFilled, setAiFilled] = useState<Partial<Record<AiField, AiConfidence>>>({});
  const aiAvailable = useAiAvailable("seller", !product);

  const verified = account.data?.verification.status === "approved";
  const archived = product?.status === "archived";
  const uploading = photos.some((photo) => photo.state === "uploading");
  const busy = create.isPending || update.isPending || status.isPending;

  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    getValues,
    setValue,
    formState: { errors, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: valuesFrom(product) });
  const [priceOnRequest, availability, unit, brandTyped] = useWatch({ control, name: ["priceOnRequest", "availability", "unit", "brand"] });
  const brands = useBrandSuggestions(brandTyped ?? "");

  /** What the AI last put in the form, to tell its values apart from the seller's own. */
  const aiSet = useRef<{ text: Partial<Record<AiTextField, string>>; extras: string[]; fitments: FitmentRow[] | null }>({
    text: {},
    extras: [],
    fitments: null,
  });
  /** The current lists. The AI answer arrives seconds after the photo was picked, so it must not read them from an old render. */
  const lists = useRef({ extraPartNumbers, fitments });
  useEffect(() => {
    lists.current = { extraPartNumbers, fitments };
  }, [extraPartNumbers, fitments]);

  /**
   * A new photo is being read: take out what the AI filled in from the
   * previous photo, so details of another part never stay in the form.
   * Values the seller typed or changed are kept.
   */
  function clearAiFill() {
    const previous = aiSet.current;
    for (const [field, value] of Object.entries(previous.text) as [AiTextField, string][]) {
      if (getValues(field) === value) setValue(field, "", { shouldDirty: true });
    }
    if (previous.extras.length > 0) setExtraPartNumbers((current) => current.filter((value) => !previous.extras.includes(value)));
    if (previous.fitments && sameFitments(lists.current.fitments, previous.fitments)) setFitments([]);
    aiSet.current = { text: {}, extras: [], fitments: null };
    setAiFilled({});
  }

  /**
   * Fill the form from the AI's suggestion. Only empty fields are filled,
   * so nothing the seller typed is overwritten. Guesses ("low") are left
   * out for part numbers, category and machines, where a wrong value would
   * mislead buyers. Returns how many fields were filled.
   */
  function applySuggestion(suggestion: AiSuggestion): number {
    const filled: Partial<Record<AiField, AiConfidence>> = {};
    const { extraPartNumbers, fitments } = lists.current;
    const fill = (field: AiTextField, value: string | null, confidence: AiConfidence) => {
      if (!value || getValues(field).trim()) return;
      setValue(field, value, { shouldDirty: true, shouldValidate: true });
      aiSet.current.text[field] = value;
      filled[field] = confidence;
    };
    const sure = (confidence: AiConfidence) => confidence !== "low";

    fill("name", suggestion.name.value, suggestion.name.confidence);
    fill("brand", suggestion.brand.value, suggestion.brand.confidence);
    fill("description", suggestion.description.value, suggestion.description.confidence);
    if (sure(suggestion.category.confidence) && suggestion.category.value) {
      fill("categoryId", suggestion.category.value.id, suggestion.category.confidence);
    }
    if (sure(suggestion.partNumbers.confidence) && suggestion.partNumbers.value.length > 0) {
      const [main, ...others] = suggestion.partNumbers.value;
      fill("partNumber", main ?? null, suggestion.partNumbers.confidence);
      const known = [getValues("partNumber"), ...extraPartNumbers].map(normalizePartNumber);
      const extra = others.filter((value) => !known.includes(normalizePartNumber(value)));
      if (extra.length > 0) {
        const added = [...extraPartNumbers, ...extra].slice(0, PRODUCT_LIMITS.partNumbers - 1);
        setExtraPartNumbers(added);
        aiSet.current.extras = added.filter((value) => extra.includes(value));
        filled.otherPartNumbers = suggestion.partNumbers.confidence;
      }
    }
    if (sure(suggestion.fitments.confidence) && suggestion.fitments.value.length > 0 && fitments.every((fit) => !fit.make.trim() && !fit.model.trim())) {
      const next = suggestion.fitments.value.slice(0, PRODUCT_LIMITS.fitments).map((fit) => ({ make: fit.make, model: fit.model, year: "" }));
      setFitments(next);
      aiSet.current.fitments = next;
      filled.fitments = suggestion.fitments.confidence;
    }
    setAiFilled((current) => ({ ...current, ...filled }));
    return Object.keys(filled).length;
  }

  /** The note under a field the AI filled in. */
  const aiHint = (field: AiField) => {
    const confidence = aiFilled[field];
    if (!confidence) return undefined;
    return confidence === "high" ? "Filled in from your photo" : "Filled in from your photo: check it";
  };

  function checkLists(): boolean {
    const blank = fitments.findIndex((fit) => !fit.make.trim() || !fit.model.trim());
    if (blank >= 0) {
      setListError("Fill in the make and model of every machine, or remove the empty row.");
      return false;
    }
    if (fitments.some((fit) => parseYearRange(fit.year) === undefined)) {
      setListError("Write the year as 2021 or a range like 2018-2022.");
      return false;
    }
    setListError(undefined);
    return true;
  }

  function onApiError(error: unknown) {
    if (error instanceof ApiError && error.status === 409 && error.message.includes("another window")) setStale(true);
    applyApiError(error, setError, FIELDS, { partNumbers: "partNumber", stockQuantity: "stock", weightGrams: "weight", dimensionsMm: "length" });
  }

  /** The lists and photos as last saved, to tell whether the seller changed them. */
  const [savedLists, setSavedLists] = useState(() => listSnapshot(product?.partNumbers.slice(1) ?? [], fitmentRowsFrom(product), photosFrom(product)));
  const listsChanged = listSnapshot(extraPartNumbers, fitments, photos) !== savedLists;

  /**
   * Leaving with unsaved changes asks first (8 Dec 2026). Save from that
   * dialog: a new product is saved as a draft, an edit is saved; then the
   * seller goes where they clicked.
   */
  useLeaveGuard(isDirty || listsChanged || uploading, () =>
    new Promise<boolean>((resolve) => {
      void handleSubmit(
        (values) => {
          if (uploading || !checkLists()) return resolve(false);
          const input = toInput(values, extraPartNumbers, fitments, photos);
          const failed = (error: unknown) => {
            onApiError(error);
            resolve(false);
          };
          if (!product) {
            create.mutate(input, { onError: failed, onSuccess: () => resolve(true) });
            return;
          }
          update.mutate(
            { version: product.version, product: input },
            {
              onError: failed,
              onSuccess: (next) => {
                reset(valuesFrom(next));
                setPhotos(photosFrom(next));
                setFitments(fitmentRowsFrom(next));
                setSavedLists(listSnapshot(next.partNumbers.slice(1), fitmentRowsFrom(next), photosFrom(next)));
                resolve(true);
              },
            },
          );
        },
        () => resolve(false),
      )();
    }),
  );

  /** Create (then optionally publish), or save the edit. */
  const submit = (publish: boolean) =>
    handleSubmit((values) => {
      if (!checkLists()) return;
      const input = toInput(values, extraPartNumbers, fitments, photos);
      if (!product) {
        create.mutate(input, {
          onError: onApiError,
          onSuccess: (created) => {
            if (!publish) {
              router.push("/seller/products?saved=draft");
              return;
            }
            status.mutate(
              { id: created.id, action: "publish" },
              {
                // Saved as a draft; publishing failed (e.g. no photo yet): open the draft with the reason.
                onError: (error) => router.push(`/seller/products/${created.id}?publish=${encodeURIComponent(error instanceof ApiError ? error.message : "failed")}`),
                onSuccess: () => router.push("/seller/products?saved=published"),
              },
            );
          },
        });
        return;
      }
      update.mutate(
        { version: product.version, product: input },
        {
          onError: onApiError,
          onSuccess: (next) => {
            reset(valuesFrom(next));
            setPhotos(photosFrom(next));
            setFitments(fitmentRowsFrom(next));
                setSavedLists(listSnapshot(next.partNumbers.slice(1), fitmentRowsFrom(next), photosFrom(next)));
            toast.success("Changes saved.");
          },
        },
      );
    });

  function changeStatus(action: ProductStatusAction) {
    if (!product) return;
    status.mutate(
      { id: product.id, action },
      {
        onError: onApiError,
        onSuccess: (next) => {
          reset(valuesFrom(next));
          toast.success(STATUS_DONE[action]);
        },
      },
    );
  }

  const publishNote =
    account.data && !verified
      ? "Only verified sellers can publish. You can save this product as a draft now and publish it once your company is verified."
      : null;
  const statusError = status.error instanceof ApiError ? status.error.message : status.error ? "Something went wrong. Please try again." : undefined;

  // Save / Publish (or Save changes, Restore). `bar`: the phone bar at the bottom, where the main
  // action takes the free width.
  const actions = (bar: boolean) =>
    !product ? (
      <>
        <button type="submit" form={FORM_ID} disabled={busy || uploading} className={cn(outlineButton, bar && "h-12 px-5 text-[15px]")}>
          Save draft
        </button>
        <button
          type="button"
          onClick={submit(true)}
          disabled={busy || uploading || !verified}
          title={publishNote ?? undefined}
          className={cn(primaryButton, bar && "h-12 flex-1 px-5 text-[15px]")}
        >
          {busy ? "Saving…" : "Publish product"}
        </button>
      </>
    ) : archived ? (
      <button type="button" onClick={() => changeStatus("restore")} disabled={busy} className={cn(primaryButton, bar && "h-12 flex-1 text-[15px]")}>
        Restore as draft
      </button>
    ) : (
      <button type="submit" form={FORM_ID} disabled={busy || uploading} className={cn(primaryButton, bar && "h-12 flex-1 text-[15px]")}>
        {update.isPending ? "Saving…" : "Save changes"}
      </button>
    );

  // Wide screens (developer rule, 2 Dec 2026): the page fits the sheet like the tool screens. The title bar with
  // Save / Publish stays put; two columns below (photos and basics | description and search details) scroll on
  // their own when needed. Seller Centre: main is zoomed to 85% and padded 30 + 28 px; the sheet is the window less 24 px and the pile.
  return (
    // Phones: room at the end for the action bar fixed to the bottom of the screen.
    <div className="flex flex-col gap-5 pb-24 md:pb-0 xl:h-[calc((100dvh-24px-var(--pile,0px))/0.85-58px)] xl:min-h-0">
      {/* Phones (developer request, 11 Dec 2026): the actions in a bar fixed to the bottom, in thumb reach, the main
          one widest; "Products" in the breadcrumb is the way back (Cancel). */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2.5 border-t border-line bg-panel/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {actions(true)}
      </div>
      <div className="flex shrink-0 flex-col gap-4 xl:flex-row xl:items-end xl:gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 leading-[normal]">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px]">
            <Link href="/seller/products" className={cn("rounded-sm text-text-muted hover:text-text-strong", focusRing)}>
              Products
            </Link>
            <span aria-hidden className="text-text-subtle">
              /
            </span>
            <span className="font-medium text-text-strong">{product ? "Edit product" : "Add product"}</span>
            {/* Phones: Cancel at the top right, out of the way of the save actions at the bottom. */}
            <Link href="/seller/products" className={cn("ml-auto rounded-sm px-1 text-sm font-medium text-text-muted hover:text-text-strong md:hidden", focusRing)}>
              Cancel
            </Link>
          </nav>
          <PageTitle
            icon="box"
            title={product ? product.name : "Add product"}
            aside={product ? <ProductStatusChip status={product.status} stock={product.stockQuantity} /> : null}
          />
        </div>
        {/* Tablet and desktop: the actions next to the title. Phones use the bar at the bottom (below). */}
        <div className="hidden flex-wrap items-center gap-3 md:flex">
          <Link href="/seller/products" className={outlineButton}>
            Cancel
          </Link>
          {actions(false)}
        </div>
      </div>

      {stale ? (
        <InlineAlert
          tone="warning"
          size="sm"
          className="shrink-0"
          title="This product was changed in another window. Reload to get the latest version (your unsaved changes here will be lost)."
          action={
            <button type="button" onClick={() => window.location.reload()} className={cn("text-sm font-semibold underline", focusRing)}>
              Reload
            </button>
          }
        />
      ) : null}

      {product && !archived ? (
        <StatusBar product={product} verified={verified} busy={busy} onAction={changeStatus} error={statusError} />
      ) : null}
      {!product && publishNote ? (
        <p role="note" className="shrink-0 rounded-[16px] bg-panel px-5 py-4 text-sm leading-normal text-text-body">
          {publishNote}{" "}
          <Link href="/seller/verification" className="font-semibold text-text-strong underline">
            Go to verification
          </Link>
        </p>
      ) : null}

      <form
        id={FORM_ID}
        method="post"
        noValidate
        onSubmit={submit(false)}
        aria-label="Product details"
        className="grid gap-5 xl:min-h-0 xl:flex-1 xl:grid-cols-2"
      >
        {/* Left column: what the part is, how buyers find it, what it fits. */}
        <div className={columnClass}>
          {!product && aiAvailable.data ? (
            <AiFill onStart={clearAiFill} onPhoto={(item) => setPhotos((current) => [item, ...current])} onSuggestion={applySuggestion} />
          ) : null}
          <fieldset disabled={archived} className="flex min-w-0 flex-col gap-5 disabled:opacity-70">
            <Card id="basics" title="Basics">
              <FormError message={errors.root?.server?.message} />
              <FieldBlock id="name" label="Product name" error={errors.name?.message} hint={aiHint("name")}>
                <input
                  id="name"
                  placeholder="e.g. Fuel filter for Volvo EC210"
                  maxLength={120}
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={describedBy("name", errors.name?.message, aiHint("name"))}
                  className={inputClass}
                  {...register("name")}
                />
              </FieldBlock>
              <Row>
                <FieldBlock id="brand" label="Brand" optional error={errors.brand?.message} hint={aiHint("brand") ?? "Who made the part, not your company"}>
                  <input
                    id="brand"
                    list="brand-suggestions"
                    placeholder="e.g. Volvo, Fleetguard, Bosch"
                    maxLength={60}
                    autoComplete="off"
                    aria-describedby={describedBy("brand", errors.brand?.message, "brand")}
                    className={inputClass}
                    {...register("brand")}
                  />
                  <datalist id="brand-suggestions">
                    {(brands.data?.brands ?? []).map((brand) => (
                      <option key={brand} value={brand} />
                    ))}
                  </datalist>
                </FieldBlock>
                <FieldBlock id="partSource" label="Part type" error={errors.partSource?.message}>
                  <Select id="partSource" invalid={Boolean(errors.partSource)} error={errors.partSource?.message} {...register("partSource")}>
                    <option value="" disabled>
                      Select a part type
                    </option>
                    {productPartSourceSchema.options.map((value) => (
                      <option key={value} value={value}>
                        {PART_SOURCE_LABELS[value]}
                      </option>
                    ))}
                  </Select>
                </FieldBlock>
              </Row>
              <Row>
                <FieldBlock id="categoryId" label="Category" error={errors.categoryId?.message} hint={aiHint("categoryId")}>
                  {/* Mounted again once the list arrives: an edited product's category is only selectable then (else the first option showed). */}
                  <Select
                    key={categories.data ? "categories" : "loading"}
                    id="categoryId"
                    invalid={Boolean(errors.categoryId)}
                    error={errors.categoryId?.message}
                    {...register("categoryId")}
                  >
                    <option value="" disabled>
                      {categories.isPending ? "Loading categories…" : "Select a category"}
                    </option>
                    {(categories.data ?? []).map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                </FieldBlock>
                <FieldBlock id="condition" label="Condition">
                  <Select id="condition" {...register("condition")}>
                    {productConditionSchema.options.map((value) => (
                      <option key={value} value={value}>
                        {CONDITION_LABELS[value]}
                      </option>
                    ))}
                  </Select>
                </FieldBlock>
              </Row>
              <FieldBlock id="description" label="Description" optional error={errors.description?.message} hint={aiHint("description")}>
                <textarea
                  id="description"
                  rows={4}
                  maxLength={2000}
                  placeholder="Size, material and anything buyers should know."
                  aria-invalid={errors.description ? true : undefined}
                  aria-describedby={describedBy("description", errors.description?.message)}
                  className={cn(inputClass, "h-[120px] resize-y py-3.5")}
                  {...register("description")}
                />
              </FieldBlock>
            </Card>

            <Card id="identification" title="Identification" description="What buyers search by. Part numbers match with or without dashes and spaces.">
              <Row>
                <FieldBlock id="partNumber" label="Part number" optional error={errors.partNumber?.message} hint={aiHint("partNumber") ?? "The maker's part number"}>
                  <input
                    id="partNumber"
                    placeholder="e.g. 15-FB-02"
                    maxLength={40}
                    autoComplete="off"
                    aria-invalid={errors.partNumber ? true : undefined}
                    aria-describedby={describedBy("partNumber", errors.partNumber?.message, "hint")}
                    className={inputClass}
                    {...register("partNumber")}
                  />
                </FieldBlock>
                <FieldBlock id="sku" label="SKU" optional error={errors.sku?.message} hint="Your own stock code. Only you see it.">
                  <input
                    id="sku"
                    placeholder="e.g. WH-A12-0042"
                    maxLength={60}
                    autoComplete="off"
                    aria-invalid={errors.sku ? true : undefined}
                    aria-describedby={describedBy("sku", errors.sku?.message, "hint")}
                    className={inputClass}
                    {...register("sku")}
                  />
                </FieldBlock>
              </Row>
              <ChipList
                label="Other part numbers"
                hint={aiHint("otherPartNumbers") ?? "OEM or cross-reference numbers, e.g. 6020/F4"}
                addLabel="+ Add part number"
                values={extraPartNumbers}
                max={PRODUCT_LIMITS.partNumbers - 1}
                onChange={setExtraPartNumbers}
                isDuplicate={(value, all) => all.some((item) => normalizePartNumber(item) === normalizePartNumber(value))}
              />
            </Card>

            <Card id="fitment" title="Fitment">
              <MachineList fitments={fitments} onChange={setFitments} note={aiHint("fitments")} />
              <FormError message={listError} />
            </Card>
          </fieldset>
        </div>

        {/* Right column: selling terms, details, files. */}
        <div className={columnClass}>
          <fieldset disabled={archived} className="flex min-w-0 flex-col gap-5 disabled:opacity-70">
            <Card id="selling" title="Price and selling terms">
              <div className="flex flex-col gap-2.5">
                <FieldBlock id="price" label="Price (OMR)" error={priceOnRequest ? undefined : errors.price?.message}>
                  <input
                    id="price"
                    inputMode="decimal"
                    placeholder={priceOnRequest ? "Buyers ask for a quote" : "e.g. 120.000"}
                    disabled={priceOnRequest}
                    autoComplete="off"
                    aria-invalid={!priceOnRequest && errors.price ? true : undefined}
                    aria-describedby={describedBy("price", priceOnRequest ? undefined : errors.price?.message)}
                    className={inputClass}
                    {...register("price")}
                  />
                </FieldBlock>
                <label className="flex w-fit cursor-pointer items-center gap-2.5 text-[15px] leading-[normal] text-text-strong">
                  <input type="checkbox" className={cn("size-[18px] rounded-[5px] accent-side-accent", focusRing)} {...register("priceOnRequest")} />
                  Price on request
                </label>
              </div>
              <Row>
                <FieldBlock id="unit" label="Unit of sale" hint="The price and quantities are per this unit">
                  <Select id="unit" {...register("unit")}>
                    {productUnitSchema.options.map((value) => (
                      <option key={value} value={value}>
                        {UNIT_LABELS[value].one[0]!.toUpperCase() + UNIT_LABELS[value].one.slice(1)}
                      </option>
                    ))}
                  </Select>
                </FieldBlock>
                {PACK_UNITS.includes(unit) ? (
                  <FieldBlock id="unitsPerPack" label="Units per pack" error={errors.unitsPerPack?.message} hint={`Items in one ${UNIT_LABELS[unit].one}`}>
                    <input
                      id="unitsPerPack"
                      inputMode="numeric"
                      maxLength={5}
                      aria-invalid={errors.unitsPerPack ? true : undefined}
                      aria-describedby={describedBy("unitsPerPack", errors.unitsPerPack?.message, "hint")}
                      className={inputClass}
                      {...register("unitsPerPack")}
                    />
                  </FieldBlock>
                ) : null}
              </Row>
              <Row>
                <FieldBlock id="minOrderQuantity" label="Minimum order" error={errors.minOrderQuantity?.message} hint={`In ${UNIT_LABELS[unit].many}`}>
                  <input
                    id="minOrderQuantity"
                    inputMode="numeric"
                    maxLength={7}
                    aria-invalid={errors.minOrderQuantity ? true : undefined}
                    aria-describedby={describedBy("minOrderQuantity", errors.minOrderQuantity?.message, "hint")}
                    className={inputClass}
                    {...register("minOrderQuantity")}
                  />
                </FieldBlock>
                <FieldBlock id="stock" label="Quantity in stock" optional error={errors.stock?.message}>
                  <input
                    id="stock"
                    inputMode="numeric"
                    placeholder="e.g. 10"
                    maxLength={7}
                    autoComplete="off"
                    aria-invalid={errors.stock ? true : undefined}
                    aria-describedby={describedBy("stock", errors.stock?.message)}
                    className={inputClass}
                    {...register("stock")}
                  />
                </FieldBlock>
              </Row>
              <Row>
                <FieldBlock id="availability" label="Availability">
                  <Select id="availability" {...register("availability")}>
                    <option value="in_stock">In stock</option>
                    <option value="on_order">Ships in X days</option>
                    <option value="on_request">On request</option>
                  </Select>
                </FieldBlock>
                {availability === "on_order" ? (
                  <FieldBlock id="leadTimeDays" label="Ships in (days)" error={errors.leadTimeDays?.message}>
                    <input
                      id="leadTimeDays"
                      inputMode="numeric"
                      placeholder="1 to 90"
                      maxLength={2}
                      aria-invalid={errors.leadTimeDays ? true : undefined}
                      aria-describedby={describedBy("leadTimeDays", errors.leadTimeDays?.message)}
                      className={inputClass}
                      {...register("leadTimeDays")}
                    />
                  </FieldBlock>
                ) : null}
              </Row>
            </Card>

            <Card id="warranty" title="Warranty and origin" optional>
              <Row>
                <FieldBlock id="warrantyMonths" label="Warranty">
                  <Select id="warrantyMonths" {...register("warrantyMonths")}>
                    <option value="">Not stated</option>
                    {WARRANTY_MONTHS.map((months) => (
                      <option key={months} value={String(months)}>
                        {months === 0 ? "None" : warrantyLabel(months)}
                      </option>
                    ))}
                  </Select>
                </FieldBlock>
                <FieldBlock id="originCountry" label="Country of origin">
                  <Select id="originCountry" {...register("originCountry")}>
                    <option value="">Not stated</option>
                    {COUNTRY_OPTIONS.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.name}
                      </option>
                    ))}
                  </Select>
                </FieldBlock>
              </Row>
            </Card>

            <Card id="shipping" title="Shipping details" optional description="Kept for shipping costs later. Buyers see them in the specifications.">
              <FieldBlock id="weight" label="Weight (kg)" error={errors.weight?.message}>
                <input
                  id="weight"
                  inputMode="decimal"
                  placeholder="e.g. 2.5"
                  maxLength={9}
                  aria-invalid={errors.weight ? true : undefined}
                  aria-describedby={describedBy("weight", errors.weight?.message)}
                  className={cn(inputClass, "sm:max-w-[220px]")}
                  {...register("weight")}
                />
              </FieldBlock>
              <div className="flex flex-col gap-2">
                <p className="text-sm leading-[normal] font-medium text-text-strong">Dimensions (cm)</p>
                <div className="flex items-center gap-2">
                  {(["length", "width", "height"] as const).map((side, index) => (
                    <div key={side} className="flex min-w-0 flex-1 items-center gap-2">
                      {index > 0 ? (
                        <span aria-hidden className="text-text-subtle">
                          ×
                        </span>
                      ) : null}
                      <input
                        aria-label={`${side[0]!.toUpperCase()}${side.slice(1)} (cm)`}
                        inputMode="decimal"
                        placeholder={side === "length" ? "L" : side === "width" ? "W" : "H"}
                        maxLength={7}
                        aria-invalid={errors[side] ? true : undefined}
                        className={cn(inputClass, "min-w-0 text-center")}
                        {...register(side)}
                      />
                    </div>
                  ))}
                </div>
                <FormError message={errors.length?.message ?? errors.width?.message ?? errors.height?.message} />
              </div>
            </Card>

            <Card id="photos" title="Photos">
              <PhotoPicker items={photos} onChange={setPhotos} labelledBy="photos" />
            </Card>
          </fieldset>
          <ProductDocumentsCard product={product ? { id: product.id, name: product.name } : null} />
        </div>
      </form>
    </div>
  );
}

/**
 * A column of the product form. Wide screens: it scrolls on its own inside the page (thin scrollbar, a little room
 * on the right for it, and room at the bottom so the cards' shadows are not cut).
 */
const columnClass =
  "flex min-w-0 flex-col gap-5 xl:min-h-0 xl:overflow-y-auto xl:pr-1.5 xl:pb-1";

type AiTextField = "name" | "brand" | "description" | "partNumber" | "categoryId";
type AiField = AiTextField | "otherPartNumbers" | "fitments";

/** The other part numbers, machines and photos as one comparable value. */
function listSnapshot(extraPartNumbers: string[], fitments: FitmentRow[], photos: PhotoItem[]): string {
  return JSON.stringify([extraPartNumbers, fitments.map((fit) => [fit.make, fit.model, fit.year]), photos.map((photo) => photo.uploadId)]);
}

function sameFitments(a: FitmentRow[], b: FitmentRow[]): boolean {
  return a.length === b.length && a.every((fit, index) => fit.make === b[index]?.make && fit.model === b[index]?.model && fit.year === b[index]?.year);
}

/** One section of the form: a card with a title (and "Optional" when the whole section is). */
function Card({ id, title, description, optional, children }: { id: string; title: string; description?: string; optional?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5 rounded-[24px] bg-panel px-5 pt-7 pb-[30px] shadow-raised sm:px-[30px]">
      <div className="flex flex-col gap-1 leading-[normal]">
        <h2 id={id} className="flex items-center gap-1.5 text-xl font-medium text-text-strong">
          {title}
          {optional ? <span className="text-[13px] font-normal text-text-subtle">Optional</span> : null}
        </h2>
        {description ? <p className="text-sm text-text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Every ISO country, by English name (Intl, no extra package). */
const COUNTRY_OPTIONS = (() => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return ISO_COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name));
})();

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-[18px] sm:flex-row sm:items-start">{children}</div>;
}

function Select({
  id,
  invalid,
  error,
  children,
  ...rest
}: { id: string; invalid?: boolean; error?: string; children: ReactNode } & React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        id={id}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy(id, error)}
        className={cn(inputClass, "appearance-none pr-11")}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-[18px] -translate-y-1/2 text-text-muted" />
    </div>
  );
}

/** Status of an existing product, with the allowed next steps (the API enforces them again). */
function StatusBar({
  product,
  verified,
  busy,
  onAction,
  error,
}: {
  product: Product;
  verified: boolean;
  busy: boolean;
  onAction: (action: ProductStatusAction) => void;
  error?: string;
}) {
  const live = product.status === "published";
  return (
    <section aria-label="Product status" className="flex shrink-0 flex-col gap-3 rounded-[16px] bg-panel shadow-raised px-5 py-4 sm:flex-row sm:items-center">
      <p className="min-w-0 flex-1 text-sm leading-normal text-text-body">
        {live
          ? "This product is live: buyers can find it. Changes you save go live at once."
          : verified
            ? "This product is a draft: only you can see it."
            : "This product is a draft. Only verified sellers can publish."}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {live ? (
          <SmallButton onClick={() => onAction("unpublish")} disabled={busy}>
            Unpublish
          </SmallButton>
        ) : (
          <SmallButton onClick={() => onAction("publish")} disabled={busy || !verified} primary>
            Publish
          </SmallButton>
        )}
        <SmallButton onClick={() => onAction("archive")} disabled={busy}>
          Archive
        </SmallButton>
      </div>
    </section>
  );
}

function SmallButton({ children, primary, ...rest }: { children: ReactNode; primary?: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "h-10 rounded-full px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-50",
        primary ? "bg-side-accent text-white hover:opacity-90" : "border border-line text-text-strong hover:bg-black/4",
        focusRing,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** "Fits machines": rows of make, model and (optional) year or year range. */
function MachineList({ fitments, onChange, note }: { fitments: FitmentRow[]; onChange: (next: FitmentRow[]) => void; note?: string }) {
  const set = (index: number, field: keyof FitmentRow, value: string) =>
    onChange(fitments.map((fit, i) => (i === index ? { ...fit, [field]: value } : fit)));
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5 leading-[normal]">
        <p className="text-sm font-medium text-text-strong">Fits machines</p>
        <p className="text-[13px] text-text-muted">{note ?? "Make and model; the year or a range like 2018-2022 if it matters"}</p>
      </div>
      {fitments.map((fit, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2.5 sm:flex-nowrap">
          <input
            aria-label={`Machine ${index + 1} make`}
            placeholder="Make, e.g. Volvo"
            maxLength={40}
            value={fit.make}
            onChange={(event) => set(index, "make", event.target.value)}
            className={cn(inputClass, "min-w-0 flex-1 basis-[40%]")}
          />
          <input
            aria-label={`Machine ${index + 1} model`}
            placeholder="Model, e.g. EC210"
            maxLength={60}
            value={fit.model}
            aria-invalid={fit.make.trim() && !fit.model.trim() ? true : undefined}
            onChange={(event) => set(index, "model", event.target.value)}
            className={cn(inputClass, "min-w-0 flex-1 basis-[40%]")}
          />
          <input
            aria-label={`Machine ${index + 1} year (optional)`}
            placeholder="Year, e.g. 2021"
            maxLength={11}
            inputMode="numeric"
            value={fit.year}
            aria-invalid={parseYearRange(fit.year) === undefined ? true : undefined}
            onChange={(event) => set(index, "year", event.target.value)}
            className={cn(inputClass, "min-w-0 flex-1 sm:w-[150px] sm:flex-none")}
          />
          <button
            type="button"
            aria-label={`Remove machine ${index + 1}`}
            onClick={() => onChange(fitments.filter((_, i) => i !== index))}
            className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-black/4 hover:text-text-strong", focusRing)}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      ))}
      {fitments.length < PRODUCT_LIMITS.fitments ? (
        <button
          type="button"
          onClick={() => onChange([...fitments, { make: "", model: "", year: "" }])}
          className={cn(
            "w-fit rounded-full border border-dashed border-line px-3.5 py-[7px] text-[13px] leading-[normal] font-medium text-text-muted hover:text-text-strong",
            focusRing,
          )}
        >
          + Add machine
        </button>
      ) : null}
    </div>
  );
}

/** Chips with an inline "+ Add" input, the same style as "Brands you carry" on the company profile. */
function ChipList({
  label,
  hint,
  addLabel,
  values,
  max,
  onChange,
  isDuplicate,
}: {
  label: string;
  hint: string;
  addLabel: string;
  values: string[];
  max: number;
  onChange: (next: string[]) => void;
  isDuplicate: (value: string, all: string[]) => boolean;
}) {
  const inputId = useId();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  function commit() {
    const value = draft.trim();
    if (value && !isDuplicate(value, values) && values.length < max) onChange([...values, value]);
    setDraft("");
    setAdding(false);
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
      <div className="flex flex-col gap-0.5 leading-[normal]">
        <p className="text-sm font-medium text-text-strong" id={`${inputId}-label`}>
          {label} <span className="text-[13px] font-normal text-text-subtle">Optional</span>
        </p>
        <p className="text-[13px] text-text-muted">{hint}</p>
      </div>
      <ul aria-labelledby={`${inputId}-label`} className="flex flex-wrap gap-2">
        {values.map((value) => (
          <li key={value} className="flex items-center gap-1 rounded-full bg-surface py-[7px] pr-2 pl-3.5 text-[13px] leading-[normal] font-medium text-text-strong">
            {value}
            <button
              type="button"
              aria-label={`Remove ${value}`}
              onClick={() => onChange(values.filter((item) => item !== value))}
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
              aria-label={label}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={commit}
              className={cn("h-[31px] w-40 rounded-full border border-line px-3.5 text-[13px] text-text-strong", focusRing)}
            />
          ) : values.length < max ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className={cn(
                "rounded-full border border-dashed border-line px-3.5 py-[7px] text-[13px] leading-[normal] font-medium text-text-muted hover:text-text-strong",
                focusRing,
              )}
            >
              {addLabel}
            </button>
          ) : null}
        </li>
      </ul>
    </div>
  );
}
