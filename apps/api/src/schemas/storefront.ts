import { z } from "zod";
import { productAvailabilitySchema, productConditionSchema, productPartSourceSchema, productUnitSchema } from "./catalog";
import { moneySchema } from "./money-schema";
import { mapPinSchema } from "./seller";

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
  logoUrl: z.string().url().nullable(),
  verifiedSince: z.string().nullable(),
  memberSince: z.string(),
  productCount: z.number().int(),
  categories: z.array(storefrontCategoryCountSchema),
  /** A manufacturer (6 Dec 2026): buyers send an inquiry and talk in chat; no quotations or orders. */
  isManufacturer: z.boolean().default(false),
});
export type PublicSeller = z.infer<typeof publicSellerSchema>;

export const publicSellerResponseSchema = z.object({ seller: publicSellerSchema });
export type PublicSellerResponse = z.infer<typeof publicSellerResponseSchema>;

export const sellerProductsQuerySchema = z.object({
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
  price: moneySchema.nullable(),
  unit: productUnitSchema,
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
  partSource: productPartSourceSchema.nullable(),
  categoryName: z.string(),
  condition: productConditionSchema,
  price: moneySchema.nullable(),
  unit: productUnitSchema,
  stockQuantity: z.number().int().nullable(),
  availability: productAvailabilitySchema,
  leadTimeDays: z.number().int().nullable(),
  description: z.string().nullable(),
  /** Machines it fits, e.g. "Kobelco SK380". */
  fitments: z.array(z.string()),
  photoUrls: z.array(z.string().url()),
  isNew: z.boolean(),
});
export type PublicProductDetail = z.infer<typeof publicProductDetailSchema>;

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
