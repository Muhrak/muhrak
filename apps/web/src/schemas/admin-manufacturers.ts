import { z } from "zod";
import { productInputSchema, productStatusActionSchema } from "./catalog";
import { isoCountrySchema } from "./countries";

/**
 * Admin console "Manufacturers" (developer request, 11 Dec 2026): companies
 * Muhrak lists and manages itself (first the old muhrak.com data), with no
 * account of their own. They use the same tables and pages as every
 * manufacturer; what the company never gave (phone, city, country) stays
 * empty and buyers see "Not available". Buyers cannot chat with them or send
 * them inquiries (nobody would answer).
 */

/** Plain single-line text: no control characters. */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only");

/** Blank text counts as not given (null). */
const blankToNull = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);

/** Only http(s), so a link can never run script. */
const websiteSchema = z
  .string()
  .trim()
  .max(200)
  .transform((value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`))
  .pipe(
    z
      .string()
      .url("Enter a valid website, e.g. example.com")
      .refine((value) => /^https?:\/\/[^/\s]+\.[^/\s]+/i.test(value), "Enter a valid website, e.g. example.com"),
  );

/** International format, e.g. +82 2 1234 5678 (spaces allowed, stored without). */
const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, "Use the international format, e.g. +968 9123 4567"));

/** "muhrak.com:brand:48": where an imported record came from; makes an import safe to run again. */
export const importKeySchema = z
  .string()
  .trim()
  .min(3)
  .max(120)
  .regex(/^[a-z0-9.:_-]+$/i, "Letters, digits and . : _ - only");

export const MANAGED_MANUFACTURER_LIMITS = { about: 2000, brands: 20 } as const;

/** Create or edit a managed manufacturer. Everything but the name is optional ("Not available"). */
export const managedManufacturerInputSchema = z.object({
  companyName: line(2, 120),
  about: z
    .string()
    .trim()
    .max(MANAGED_MANUFACTURER_LIMITS.about)
    .regex(/^(?:[^\p{Cc}]|\r|\n)*$/u, "Use plain text only")
    .default(""),
  website: z.preprocess(blankToNull, websiteSchema.nullable()).default(null),
  phone: z.preprocess(blankToNull, phoneSchema.nullable()).default(null),
  /** Any country (most manufacturers are outside the GCC); null = not available. */
  country: z.preprocess(blankToNull, isoCountrySchema.nullable()).default(null),
  city: z.preprocess(blankToNull, line(2, 80).nullable()).default(null),
  brands: z.array(line(1, 40)).max(MANAGED_MANUFACTURER_LIMITS.brands, `Up to ${MANAGED_MANUFACTURER_LIMITS.brands} brands`).default([]),
});
export type ManagedManufacturerInput = z.input<typeof managedManufacturerInputSchema>;
export type ManagedManufacturerData = z.output<typeof managedManufacturerInputSchema>;

/** POST /v1/admin/manufacturers: create (or, with an import key already used, return the existing one). */
export const createManagedManufacturerSchema = managedManufacturerInputSchema.extend({
  importKey: importKeySchema.optional(),
});
export type CreateManagedManufacturerInput = z.input<typeof createManagedManufacturerSchema>;

/** GET /v1/admin/manufacturers?q=&page= */
export const adminManufacturerListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().transform((value) => (value ? value : undefined)),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type AdminManufacturerListQuery = z.infer<typeof adminManufacturerListQuerySchema>;

export const ADMIN_MANUFACTURER_PAGE_SIZE = 20;

export const adminManufacturerSummarySchema = z.object({
  id: z.string().uuid(),
  companyName: z.string(),
  logoUrl: z.string().url().nullable(),
  website: z.string().nullable(),
  /** Live products buyers see. */
  liveProducts: z.number().int(),
  hidden: z.boolean(),
  importKey: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminManufacturerSummary = z.infer<typeof adminManufacturerSummarySchema>;

export const adminManufacturerListSchema = z.object({
  items: z.array(adminManufacturerSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type AdminManufacturerList = z.infer<typeof adminManufacturerListSchema>;

export const adminManufacturerDetailSchema = z.object({
  id: z.string().uuid(),
  companyName: z.string(),
  about: z.string(),
  website: z.string().nullable(),
  phone: z.string().nullable(),
  country: z.string().nullable(),
  city: z.string().nullable(),
  brands: z.array(z.string()),
  logoUrl: z.string().url().nullable(),
  hidden: z.boolean(),
  importKey: z.string().nullable(),
  liveProducts: z.number().int(),
  createdAt: z.string(),
});
export type AdminManufacturerDetail = z.infer<typeof adminManufacturerDetailSchema>;

export const adminManufacturerResponseSchema = z.object({
  manufacturer: adminManufacturerDetailSchema,
  /** Import keys of this manufacturer's products already created (an import skips them). */
  importedProductKeys: z.array(z.string()),
  /** True when the create call found the import key already used (nothing new was created). */
  existed: z.boolean().default(false),
});
export type AdminManufacturerResponse = z.infer<typeof adminManufacturerResponseSchema>;

/** POST /v1/admin/manufacturers/:id/hidden */
export const managedManufacturerHiddenSchema = z.object({ hidden: z.boolean() });
export type ManagedManufacturerHiddenInput = z.infer<typeof managedManufacturerHiddenSchema>;

/**
 * POST /v1/admin/manufacturers/:id/images?purpose=…: the raw image bytes as
 * the request body (Content-Type image/jpeg, png or webp). Checked and
 * re-encoded by the server like every upload.
 */
export const managedImagePurposeSchema = z.enum(["seller_logo", "product_photo"]);
export const managedImageQuerySchema = z.object({ purpose: managedImagePurposeSchema });
export type ManagedImageQuery = z.infer<typeof managedImageQuerySchema>;
export const MANAGED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Bytes, per image. */
export const MANAGED_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const managedImageResponseSchema = z.object({ uploadId: z.string().uuid() });
export type ManagedImageResponse = z.infer<typeof managedImageResponseSchema>;

/** POST /v1/admin/manufacturers/:id/products: a product, published at once when it has a photo. */
export const managedProductCreateSchema = z.object({
  importKey: importKeySchema.optional(),
  product: productInputSchema,
  publish: z.boolean().default(true),
});
export type ManagedProductCreateInput = z.input<typeof managedProductCreateSchema>;

export const managedProductCreateResponseSchema = z.object({
  productId: z.string().uuid(),
  status: z.enum(["draft", "published", "archived"]),
  /** True when the import key was already used: nothing new was created. */
  existed: z.boolean(),
});
export type ManagedProductCreateResponse = z.infer<typeof managedProductCreateResponseSchema>;

/** POST /v1/admin/manufacturers/:id/products/:productId/status */
export const managedProductStatusSchema = productStatusActionSchema;
