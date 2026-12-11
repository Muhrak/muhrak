import { z } from "zod";
import {
  CONDITION_LABELS,
  PACK_UNITS,
  PART_SOURCE_LABELS,
  productAvailabilitySchema,
  productConditionSchema,
  productPartSourceSchema,
  productUnitSchema,
  UNIT_LABELS,
  warrantyLabel,
} from "./catalog";
import { moneySchema } from "./money-schema";
import { distributorSchema, mapPinSchema } from "./seller";

/**
 * Public storefront (buyer side, no sign-in needed): the Sellers directory
 * and each seller's profile page (Figma "Buyer – Manufacturers v2" and
 * "Buyer – Manufacturer Profile v2", renamed to Sellers).
 *
 * Only VERIFIED sellers and their PUBLISHED products appear. Nothing
 * private is ever returned: no email, phone, website, CR or VAT details
 * (buyers reach sellers through Muhrak, where payment happens).
 */

export const STOREFRONT_PAGE_SIZE = 8; // Figma: "Showing 1–8 of …", 4 per row

export const storefrontCategoryCountSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  count: z.number().int(),
});
export type StorefrontCategoryCount = z.infer<typeof storefrontCategoryCountSchema>;

export const sellerDirectoryQuerySchema = z.object({
  /** Company name, brand, machine model or part number. */
  q: z.string().trim().max(60).optional(),
  category: z.string().uuid().optional(),
  /** Only parts sellers, or only manufacturers (6 Dec 2026); left out = both. */
  kind: z.enum(["seller", "manufacturer"]).optional(),
  sort: z.enum(["name", "newest"]).default("name"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type SellerDirectoryQuery = z.infer<typeof sellerDirectoryQuerySchema>;

export const sellerCardSchema = z.object({
  id: z.string().uuid(),
  companyName: z.string(),
  /** Empty when not available (a Muhrak-managed manufacturer may have no place). */
  city: z.string(),
  countryName: z.string(),
  logoUrl: z.string().url().nullable(),
  productCount: z.number().int(),
  /** The seller's most common category, e.g. "Hydraulics". */
  mainCategory: z.string().nullable(),
  /** The seller's store cover photo (3:2), behind the logo on the card (6 Dec 2026). */
  coverPhotoUrl: z.string().url().nullable(),
  /** The start of the seller's "about" text, for two lines on the card (may be empty). */
  summary: z.string(),
  /** Verified in the last 30 days. */
  isNew: z.boolean(),
  /** A manufacturer (6 Dec 2026): buyers send an inquiry and talk in chat; no quotations or orders. */
  isManufacturer: z.boolean().default(false),
  /** Listed and managed by Muhrak (11 Dec 2026): no account, so no chat or inquiries; not "verified". */
  isManaged: z.boolean().default(false),
});
export type SellerCard = z.infer<typeof sellerCardSchema>;

export const sellerDirectoryResponseSchema = z.object({
  items: z.array(sellerCardSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  /** Tabs: "All" plus each category with at least one seller. */
  allCount: z.number().int(),
  categories: z.array(storefrontCategoryCountSchema),
});
export type SellerDirectoryResponse = z.infer<typeof sellerDirectoryResponseSchema>;

export const publicSellerSchema = z.object({
  id: z.string().uuid(),
  companyName: z.string(),
  about: z.string(),
  /** The company's street address, if the seller added one (8 Dec 2026). */
  address: z.string().nullable().default(null),
  /** The seller's Google Maps link and the pin read from it (8 Dec 2026); the page draws the map. */
  mapUrl: z.string().nullable().default(null),
  mapPin: mapPinSchema.nullable().default(null),
  city: z.string(),
  countryName: z.string(),
  brands: z.array(z.string()),
  /** Where else to buy (8 Dec 2026): entered by the seller on the company profile. */
  distributors: z.array(distributorSchema).default([]),
  logoUrl: z.string().url().nullable(),
  verifiedSince: z.string().nullable(),
  memberSince: z.string(),
  productCount: z.number().int(),
  categories: z.array(storefrontCategoryCountSchema),
  /** A manufacturer (6 Dec 2026): buyers send an inquiry and talk in chat; no quotations or orders. */
  isManufacturer: z.boolean().default(false),
  /** Listed and managed by Muhrak (11 Dec 2026): no account, so no chat or inquiries; not "verified". */
  isManaged: z.boolean().default(false),
  /**
   * Contact buttons on a manufacturer's page (11 Dec 2026): the company
   * website and phone, null when not added. Always null for a parts seller
   * (their contact stays private). `canChat`: the manufacturer has a Muhrak
   * account, so buyers can talk to them in the messenger.
   */
  website: z.string().url().nullable().default(null),
  phone: z.string().nullable().default(null),
  canChat: z.boolean().default(false),
});
export type PublicSeller = z.infer<typeof publicSellerSchema>;

export const publicSellerResponseSchema = z.object({ seller: publicSellerSchema });
export type PublicSellerResponse = z.infer<typeof publicSellerResponseSchema>;

/**
 * Buyer filters (8 Dec 2026), on a store's product list and on part search:
 * part type, condition, brand (who made it), machine make, availability.
 * Blank values count as not given.
 */
const filterText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value ? value : undefined))
    .optional();

export const productFiltersSchema = z.object({
  partSource: productPartSourceSchema.optional(),
  condition: productConditionSchema.optional(),
  brand: filterText(60),
  make: filterText(40),
  availability: productAvailabilitySchema.optional(),
});
export type ProductFilters = z.infer<typeof productFiltersSchema>;

export const sellerProductsQuerySchema = productFiltersSchema.extend({
  category: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type SellerProductsQuery = z.infer<typeof sellerProductsQuerySchema>;

export const publicProductCardSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  partNumber: z.string().nullable(),
  categoryName: z.string(),
  condition: productConditionSchema,
  /** Part type badge (Genuine / Aftermarket; "other" shows none). */
  partSource: productPartSourceSchema,
  price: moneySchema.nullable(),
  unit: productUnitSchema,
  unitsPerPack: z.number().int(),
  /** First machine it fits, e.g. "Kobelco SK380" (pre-fills the quote request). */
  fitment: z.string().nullable(),
  /** Null stock = not tracked. */
  stockQuantity: z.number().int().nullable(),
  availability: productAvailabilitySchema,
  leadTimeDays: z.number().int().nullable(),
  photoUrl: z.string().url().nullable(),
  isNew: z.boolean(),
});
export type PublicProductCard = z.infer<typeof publicProductCardSchema>;

/**
 * GET /v1/sellers/:id/products/:productId: one live product of a verified
 * seller, for its public page (29 Nov 2026). Only published products; only
 * public facts (no stock history, no seller contact details).
 */
export const publicProductDetailSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  partNumbers: z.array(z.string()),
  brand: z.string().nullable(),
  partSource: productPartSourceSchema,
  categoryName: z.string(),
  condition: productConditionSchema,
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
  /** Machines it fits, e.g. "Volvo EC210 2018–2022". */
  fitments: z.array(z.string()),
  photoUrls: z.array(z.string().url()),
  isNew: z.boolean(),
});
export type PublicProductDetail = z.infer<typeof publicProductDetailSchema>;

/** "2.5 kg", "0.35 kg", "12 kg": up to 2 decimals, no trailing zeros. */
export function weightLabel(grams: number): string {
  return `${Number((grams / 1000).toFixed(2))} kg`;
}

/** "30 × 20 × 10 cm" (stored in millimetres). */
export function dimensionsLabel(mm: { length: number; width: number; height: number }): string {
  const cm = (value: number) => String(Number((value / 10).toFixed(1)));
  return `${cm(mm.length)} × ${cm(mm.width)} × ${cm(mm.height)} cm`;
}

/** "Box of 12", "Pair", "Piece". */
export function unitOfSaleLabel(unit: z.infer<typeof productUnitSchema>, unitsPerPack: number): string {
  const name = UNIT_LABELS[unit].one;
  const word = name.charAt(0).toUpperCase() + name.slice(1);
  return PACK_UNITS.includes(unit) && unitsPerPack > 1 ? `${word} of ${unitsPerPack}` : word;
}

export type SpecRowKey =
  | "brand"
  | "partNumber"
  | "otherPartNumbers"
  | "category"
  | "partType"
  | "condition"
  | "fits"
  | "unit"
  | "warranty"
  | "origin"
  | "weight"
  | "dimensions";

/**
 * The product page's Specifications table (8 Dec 2026), in order. A row with
 * no value is left out: never a "-" placeholder. Part type "other" says
 * nothing to a buyer, so it is left out too. Never the SKU or any id.
 */
export function productSpecRows(product: PublicProductDetail): { key: SpecRowKey; label: string; value: string }[] {
  const country = (code: string) => {
    try {
      return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const rows: { key: SpecRowKey; label: string; value: string | null }[] = [
    { key: "brand", label: "Brand", value: product.brand },
    { key: "partNumber", label: "Part number", value: product.partNumbers[0] ?? null },
    { key: "otherPartNumbers", label: "Other part numbers", value: product.partNumbers.slice(1).join(", ") },
    { key: "category", label: "Category", value: product.categoryName },
    { key: "partType", label: "Part type", value: product.partSource === "other" ? null : PART_SOURCE_LABELS[product.partSource] },
    { key: "condition", label: "Condition", value: CONDITION_LABELS[product.condition] },
    { key: "fits", label: "Fits machines", value: product.fitments.join("\n") },
    { key: "unit", label: "Unit of sale", value: unitOfSaleLabel(product.unit, product.unitsPerPack) },
    { key: "warranty", label: "Warranty", value: product.warrantyMonths === null ? null : warrantyLabel(product.warrantyMonths) },
    { key: "origin", label: "Country of origin", value: product.originCountry ? country(product.originCountry) : null },
    { key: "weight", label: "Weight", value: product.weightGrams === null ? null : weightLabel(product.weightGrams) },
    { key: "dimensions", label: "Dimensions (L × W × H)", value: product.dimensionsMm ? dimensionsLabel(product.dimensionsMm) : null },
  ];
  return rows.flatMap((row) => (row.value && row.value.trim() !== "" ? [{ key: row.key, label: row.label, value: row.value }] : []));
}

export const publicProductResponseSchema = z.object({
  product: publicProductDetailSchema,
  seller: z.object({
    id: z.string().uuid(),
    companyName: z.string(),
    city: z.string(),
    countryName: z.string(),
    logoUrl: z.string().url().nullable(),
    /** A manufacturer (6 Dec 2026): buyers send an inquiry and talk in chat; no quotations or orders. */
    isManufacturer: z.boolean().default(false),
    /** Listed and managed by Muhrak (11 Dec 2026): no account, so no chat or inquiries; not "verified". */
    isManaged: z.boolean().default(false),
  }),
});
export type PublicProductResponse = z.infer<typeof publicProductResponseSchema>;

export const sellerProductsResponseSchema = z.object({
  items: z.array(publicProductCardSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type SellerProductsResponse = z.infer<typeof sellerProductsResponseSchema>;

/**
 * The store's Model list (8 Dec 2026): each live product by its code (main
 * part number, or its name when it has none), grouped by category, so a
 * buyer finds the exact item by its code. GET /v1/sellers/:id/models
 */
export const MODEL_LIST_PAGE_SIZE = 300;

export const sellerModelsQuerySchema = z.object({
  q: z.string().trim().max(60).transform((value) => (value ? value : undefined)).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
});
export type SellerModelsQuery = z.infer<typeof sellerModelsQuerySchema>;

export const sellerModelSchema = z.object({
  productId: z.string().uuid(),
  /** The main part number, or the product name when it has none. */
  code: z.string(),
  name: z.string(),
  categoryName: z.string(),
});
export type SellerModel = z.infer<typeof sellerModelSchema>;

export const sellerModelsResponseSchema = z.object({
  items: z.array(sellerModelSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type SellerModelsResponse = z.infer<typeof sellerModelsResponseSchema>;
