import { z } from "zod";
import { isoCountrySchema } from "./countries";
import { moneySchema } from "./money-schema";

/**
 * Catalog: categories and seller products (Day 5, 14 Nov 2026).
 *
 * Fields come from real buyer requests: buyers ask by machine ("Kobelco
 * 380", "Doosan 300") and by part number ("6020/F4", "AL2528SEG"), in many
 * units ("5 carton", "4 set", "2 pcs"), and care about lead time.
 */

// ---------------------------------------------------------------- categories

export const categorySchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
});
export type Category = z.infer<typeof categorySchema>;

export const categoriesResponseSchema = z.object({ categories: z.array(categorySchema) });
export type CategoriesResponse = z.infer<typeof categoriesResponseSchema>;

// ---------------------------------------------------------------- product fields

export const productStatusSchema = z.enum(["draft", "published", "archived"]);
export type ProductStatus = z.infer<typeof productStatusSchema>;

export const productConditionSchema = z.enum(["new", "used", "refurbished"]);
export type ProductCondition = z.infer<typeof productConditionSchema>;

/** Part type (8 Dec 2026: required; "other" added for parts that are neither, e.g. used originals of unknown origin). */
export const productPartSourceSchema = z.enum(["genuine", "aftermarket", "other"]);
export type ProductPartSource = z.infer<typeof productPartSourceSchema>;

export const productUnitSchema = z.enum(["piece", "pair", "set", "kit", "box", "carton", "metre", "litre"]);
export type ProductUnit = z.infer<typeof productUnitSchema>;

/**
 * in_stock; on_order = "Ships in X days" (lead_time_days, 1-90); on_request =
 * the seller confirms availability when asked (8 Dec 2026).
 */
export const productAvailabilitySchema = z.enum(["in_stock", "on_order", "on_request"]);
export type ProductAvailability = z.infer<typeof productAvailabilitySchema>;

export const PRODUCT_LIMITS = {
  /** Figma "Add product": up to 6 photos, the first is the cover. */
  photos: 6,
  partNumbers: 10,
  fitments: 20,
  /** Largest price: 99,999,999.999 OMR. */
  maxPriceMinor: 99_999_999_999,
  maxStock: 1_000_000,
  maxLeadTimeDays: 90,
  maxUnitsPerPack: 10_000,
  /** Model years a fitment may name. */
  minYear: 1950,
  maxYear: 2100,
  /** 100 tonnes, in grams. */
  maxWeightGrams: 100_000_000,
  /** 100 metres, in millimetres. */
  maxDimensionMm: 100_000,
} as const;

/** Labels shown to people (the same words on the seller and buyer side). */
export const CONDITION_LABELS: Record<ProductCondition, string> = { new: "New", used: "Used", refurbished: "Refurbished" };
export const PART_SOURCE_LABELS: Record<ProductPartSource, string> = { genuine: "Genuine (OEM)", aftermarket: "Aftermarket", other: "Other" };

/** "In stock", "Ships in 7 days", "On request". */
export function availabilityLabel(product: { availability: ProductAvailability; leadTimeDays: number | null }): string {
  if (product.availability === "in_stock") return "In stock";
  if (product.availability === "on_order") return product.leadTimeDays === 1 ? "Ships in 1 day" : `Ships in ${product.leadTimeDays ?? "a few"} days`;
  return "On request";
}

/** Units sold as a pack of several items: only these have "units per pack" (8 Dec 2026). */
export const PACK_UNITS: readonly ProductUnit[] = ["set", "kit", "box", "carton"];

/** Warranty choices in months; 0 = no warranty, null = not stated. */
export const WARRANTY_MONTHS = [0, 3, 6, 12, 24] as const;
export const warrantyMonthsSchema = z.union([z.literal(0), z.literal(3), z.literal(6), z.literal(12), z.literal(24)]);

export function warrantyLabel(months: number): string {
  return months === 0 ? "No warranty" : `${months} months`;
}

/**
 * Price with its unit for buyers: "5.250 OMR", "5.250 OMR / pair",
 * "5.250 OMR / box of 12". The money part comes from the caller (formatMoney).
 */
export function unitSuffix(unit: ProductUnit, unitsPerPack: number): string {
  if (unit === "piece") return "";
  return PACK_UNITS.includes(unit) && unitsPerPack > 1 ? ` / ${UNIT_LABELS[unit].one} of ${unitsPerPack}` : ` / ${UNIT_LABELS[unit].one}`;
}
export const UNIT_LABELS: Record<ProductUnit, { one: string; many: string }> = {
  piece: { one: "piece", many: "pieces" },
  pair: { one: "pair", many: "pairs" },
  set: { one: "set", many: "sets" },
  kit: { one: "kit", many: "kits" },
  box: { one: "box", many: "boxes" },
  carton: { one: "carton", many: "cartons" },
  metre: { one: "metre", many: "metres" },
  litre: { one: "litre", many: "litres" },
};

/**
 * Part numbers are matched ignoring case, spaces and punctuation:
 * "6020/F4", "6020-f4" and "6020 F4" are the same part number.
 */
export function normalizePartNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "Kobelco" + "SK 380" -> "kobelcosk380": what machine search matches on. */
export function normalizeFitment(make: string, model: string): string {
  return `${make} ${model}`.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value ? value : null));

/** A price typed by the seller, in OMR: digits with up to 3 decimals ("120", "120.5", "120.500"). */
export const priceInputSchema = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,3})?$/, "Enter a price such as 120.000 (OMR, up to 3 decimals)");

const yearSchema = z
  .number()
  .int()
  .min(PRODUCT_LIMITS.minYear, `Use a year from ${PRODUCT_LIMITS.minYear}`)
  .max(PRODUCT_LIMITS.maxYear, "Check the year");

/** A machine the part fits: make and model, and optionally a model year or range (8 Dec 2026). */
export const fitmentSchema = z
  .object({
    make: text(40).min(1, "Enter the machine make, e.g. Volvo"),
    model: text(60).min(1, "Enter the model, e.g. EC210"),
    yearFrom: yearSchema.nullable().default(null),
    yearTo: yearSchema.nullable().default(null),
  })
  .refine((fit) => fit.yearTo === null || (fit.yearFrom !== null && fit.yearTo >= fit.yearFrom), {
    path: ["yearTo"],
    message: "The last year must be after the first",
  });
export type Fitment = z.output<typeof fitmentSchema>;

/** "2021" -> 2021..2021, "2018-2022" -> 2018..2022, "" -> none; undefined when it cannot be read. */
export function parseYearRange(value: string): { yearFrom: number | null; yearTo: number | null } | undefined {
  const text = value.trim();
  if (text === "") return { yearFrom: null, yearTo: null };
  const match = /^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/.exec(text);
  if (!match) return undefined;
  const from = Number(match[1]);
  const to = match[2] ? Number(match[2]) : from;
  if (from < PRODUCT_LIMITS.minYear || to > PRODUCT_LIMITS.maxYear || to < from) return undefined;
  return { yearFrom: from, yearTo: to === from ? null : to };
}

/** "", "2021" or "2018–2022". */
export function formatYearRange(fit: { yearFrom: number | null; yearTo: number | null }): string {
  if (fit.yearFrom === null) return "";
  return fit.yearTo !== null && fit.yearTo !== fit.yearFrom ? `${fit.yearFrom}–${fit.yearTo}` : String(fit.yearFrom);
}

/** "Volvo EC210 2018–2022": one line of "Fits machines". */
export function fitmentLabel(fit: { make: string; model: string; yearFrom: number | null; yearTo: number | null }): string {
  return [fit.make, fit.model, formatYearRange(fit)].filter(Boolean).join(" ");
}

/**
 * Create a product (always starts as a draft) or replace its fields.
 * The price is sent as a decimal string and converted to integer baisa on
 * the server; `null` means "price on request". Photos are upload ids
 * (purpose product_photo) in display order; the first is the cover.
 */
export const productInputSchema = z
  .object({
    name: text(120).min(3, "Enter a product name of at least 3 characters"),
    categoryId: z.string().uuid("Choose a category"),
    /** The main part number first, then alternatives / cross references. */
    partNumbers: z
      .array(text(40).min(1))
      .max(PRODUCT_LIMITS.partNumbers, `Up to ${PRODUCT_LIMITS.partNumbers} part numbers`)
      .refine((values) => values.every((value) => normalizePartNumber(value).length > 0), "A part number needs letters or digits")
      .refine(
        (values) => new Set(values.map(normalizePartNumber)).size === values.length,
        "The same part number is listed twice",
      ),
    /** Who MADE the part (Volvo, Fleetguard, Bosch), never the seller. */
    brand: optionalText(60),
    partSource: productPartSourceSchema,
    condition: productConditionSchema,
    /** The seller's own stock code. PRIVATE: never in a public response. */
    sku: optionalText(60).refine((value) => value === null || /^[^\p{Cc}]*$/u.test(value), "Use plain text only"),
    price: priceInputSchema.nullable(),
    unit: productUnitSchema,
    /** Items in one unit of sale (a box of 12): 1 unless the unit is a pack (PACK_UNITS). */
    unitsPerPack: z.number().int().min(1, "At least 1").max(PRODUCT_LIMITS.maxUnitsPerPack),
    minOrderQuantity: z.number().int().min(1, "At least 1").max(PRODUCT_LIMITS.maxStock),
    stockQuantity: z.number().int().min(0).max(PRODUCT_LIMITS.maxStock).nullable(),
    availability: productAvailabilitySchema,
    leadTimeDays: z.number().int().min(1, "At least 1 day").max(PRODUCT_LIMITS.maxLeadTimeDays, `At most ${PRODUCT_LIMITS.maxLeadTimeDays} days`).nullable(),
    warrantyMonths: warrantyMonthsSchema.nullable(),
    originCountry: isoCountrySchema.nullable(),
    weightGrams: z.number().int().min(1, "Enter a weight above 0").max(PRODUCT_LIMITS.maxWeightGrams).nullable(),
    /** Length × width × height in millimetres: all three or none. */
    dimensionsMm: z
      .object({
        length: z.number().int().min(1).max(PRODUCT_LIMITS.maxDimensionMm),
        width: z.number().int().min(1).max(PRODUCT_LIMITS.maxDimensionMm),
        height: z.number().int().min(1).max(PRODUCT_LIMITS.maxDimensionMm),
      })
      .nullable(),
    description: optionalText(2000),
    fitments: z.array(fitmentSchema).max(PRODUCT_LIMITS.fitments, `Up to ${PRODUCT_LIMITS.fitments} machines`),
    photoUploadIds: z
      .array(z.string().uuid())
      .max(PRODUCT_LIMITS.photos, `Up to ${PRODUCT_LIMITS.photos} photos`)
      .refine((ids) => new Set(ids).size === ids.length, "The same photo is listed twice"),
  })
  .refine((input) => input.availability === "on_order" || input.leadTimeDays === null, {
    path: ["leadTimeDays"],
    message: "Days to ship are only for \"Ships in X days\"",
  })
  .refine((input) => input.availability !== "on_order" || input.leadTimeDays !== null, {
    path: ["leadTimeDays"],
    message: "Enter in how many days it ships",
  })
  .refine((input) => PACK_UNITS.includes(input.unit) || input.unitsPerPack === 1, {
    path: ["unitsPerPack"],
    message: "Units per pack is only for sets, kits, boxes and cartons",
  });
export type ProductInput = z.input<typeof productInputSchema>;
export type ProductData = z.output<typeof productInputSchema>;

/** PUT /v1/seller/products/:id: the fields plus the version the edit started from. */
export const productUpdateSchema = z.object({
  version: z.number().int().positive(),
  product: productInputSchema,
});
export type ProductUpdate = z.input<typeof productUpdateSchema>;

/** POST /v1/seller/products/:id/status */
export const productStatusActionSchema = z.object({
  action: z.enum(["publish", "unpublish", "archive", "restore"]),
});
export type ProductStatusAction = z.infer<typeof productStatusActionSchema>["action"];

// ---------------------------------------------------------------- responses

export const productPhotoSchema = z.object({
  uploadId: z.string().uuid(),
  /** Public URL of the cleaned photo (metadata stripped, max 1600 px). */
  url: z.string().url(),
  /** Public URL of the 480 px thumbnail. */
  thumbUrl: z.string().url(),
});
export type ProductPhoto = z.infer<typeof productPhotoSchema>;

export const productSchema = z.object({
  id: z.string().uuid(),
  status: productStatusSchema,
  name: z.string(),
  category: categorySchema,
  partNumbers: z.array(z.string()),
  brand: z.string().nullable(),
  partSource: productPartSourceSchema,
  condition: productConditionSchema,
  sku: z.string().nullable(),
  /** Null = price on request. */
  price: moneySchema.nullable(),
  unit: productUnitSchema,
  unitsPerPack: z.number().int(),
  minOrderQuantity: z.number().int(),
  stockQuantity: z.number().int().nullable(),
  availability: productAvailabilitySchema,
  leadTimeDays: z.number().int().nullable(),
  warrantyMonths: z.number().int().nullable(),
  originCountry: z.string().nullable(),
  weightGrams: z.number().int().nullable(),
  dimensionsMm: z.object({ length: z.number().int(), width: z.number().int(), height: z.number().int() }).nullable(),
  description: z.string().nullable(),
  fitments: z.array(z.object({ make: z.string(), model: z.string(), yearFrom: z.number().int().nullable(), yearTo: z.number().int().nullable() })),
  photos: z.array(productPhotoSchema),
  version: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  publishedAt: z.string().nullable(),
});
export type Product = z.infer<typeof productSchema>;

export const productResponseSchema = z.object({ product: productSchema });
export type ProductResponse = z.infer<typeof productResponseSchema>;

/** One row of the seller's product list. */
export const productSummarySchema = z.object({
  id: z.string().uuid(),
  status: productStatusSchema,
  name: z.string(),
  partNumber: z.string().nullable(),
  /** The seller's own stock code (seller side only). */
  sku: z.string().nullable(),
  categoryName: z.string(),
  price: moneySchema.nullable(),
  unit: productUnitSchema,
  unitsPerPack: z.number().int(),
  stockQuantity: z.number().int().nullable(),
  coverThumbUrl: z.string().url().nullable(),
  updatedAt: z.string(),
});
export type ProductSummary = z.infer<typeof productSummarySchema>;

/** Tabs of the seller's product list (Figma "Seller – Products"). "all" = everything not archived. */
export const productListFilterSchema = z.enum(["all", "published", "draft", "out_of_stock", "archived"]);
export type ProductListFilter = z.infer<typeof productListFilterSchema>;

export const productListQuerySchema = z.object({
  filter: productListFilterSchema.default("all"),
  /** Search by name, part number or SKU. */
  q: z.string().trim().max(60).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export const productListResponseSchema = z.object({
  items: z.array(productSummarySchema),
  nextCursor: z.string().nullable(),
  counts: z.record(productListFilterSchema, z.number().int()),
});
export type ProductListResponse = z.infer<typeof productListResponseSchema>;
