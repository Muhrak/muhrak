import { z } from "zod";
import { isoCountrySchema } from "./countries";
import { fileLinkSchema } from "./upload";

/**
 * Seller company profile and verification. There is one seller type
 * (manufacturers, distributors and suppliers are all sellers).
 */

/** Sellers must be based in a GCC country. */
export const gccCountrySchema = z.enum(["OM", "AE", "SA", "QA", "KW", "BH"]);
export type GccCountry = z.infer<typeof gccCountrySchema>;

export const GCC_COUNTRY_NAMES: Record<GccCountry, string> = {
  OM: "Oman",
  AE: "United Arab Emirates",
  SA: "Saudi Arabia",
  QA: "Qatar",
  KW: "Kuwait",
  BH: "Bahrain",
};

/** Plain single-line text: no control characters (they break emails, logs and layouts). */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only");

/** Multi-line text: newlines allowed, other control characters not. */
const paragraph = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^(?:[^\p{Cc}]|\r|\n)*$/u, "Use plain text only");

/** International format, e.g. +968 9123 4567 (spaces allowed, stored without). */
const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, "Use the international format, e.g. +968 9123 4567"));

/** Optional website. Only http(s), so a link can never run script. */
const websiteSchema = z
  .string()
  .trim()
  .max(200)
  .transform((value) => (value === "" ? null : /^https?:\/\//i.test(value) ? value : `https://${value}`))
  .pipe(
    z
      .string()
      .url("Enter a valid website, e.g. alnoorparts.om")
      .refine((value) => /^https?:\/\/[^/\s]+\.[^/\s]+/i.test(value), "Enter a valid website, e.g. alnoorparts.om")
      .nullable(),
  );

/**
 * Optional company location (8 Dec 2026): a street address in plain text,
 * shown on the public store page. Empty means none.
 */
const addressSchema = z
  .string()
  .trim()
  .max(300, "Keep the address under 300 characters")
  .regex(/^[^\p{Cc}]*$/u, "Use plain text only")
  .transform((value) => (value === "" ? null : value));

/** Blank text counts as not given (null). */
const blankToNull = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);

/**
 * The store's Distributor list (8 Dec 2026): companies that sell this
 * seller's or manufacturer's parts, entered on the company profile like the
 * brands. Public on the store page. Contacts are optional.
 */
export const DISTRIBUTOR_LIMITS = { max: 30 } as const;

export const distributorSchema = z.object({
  name: line(2, 120),
  /** Any country (a distributor may be outside the GCC). */
  country: isoCountrySchema,
  city: z.preprocess(blankToNull, line(2, 80).nullable()).default(null),
  phone: z.preprocess(blankToNull, phoneSchema.nullable()).default(null),
  email: z.preprocess(blankToNull, z.string().trim().toLowerCase().max(254).email("Enter a valid email").nullable()).default(null),
  website: z.preprocess(blankToNull, websiteSchema.nullable()).default(null),
});
export type DistributorInput = z.input<typeof distributorSchema>;
export type Distributor = z.output<typeof distributorSchema>;

export const distributorListSchema = z
  .array(distributorSchema)
  .max(DISTRIBUTOR_LIMITS.max, `Up to ${DISTRIBUTOR_LIMITS.max} distributors`)
  .refine(
    (list) => new Set(list.map((item) => `${item.name.toLowerCase()}|${item.country}`)).size === list.length,
    "The same distributor is listed twice",
  );

/** Background job queue that reads the pin from a short Google Maps link (8 Dec 2026). */
export const SELLER_MAP_QUEUE = "seller-map";

/**
 * Google Maps hosts a seller's map link may use: the share short link
 * (maps.app.goo.gl, goo.gl/maps) or a Google Maps page (google.com/maps,
 * maps.google.com, and Google's country domains such as google.com.om).
 */
export function isGoogleMapsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  if (host === "maps.app.goo.gl") return url.pathname.length > 1;
  if (host === "goo.gl") return url.pathname.startsWith("/maps/");
  const google = /^(www\.|maps\.)?google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.exec(host);
  if (!google) return false;
  return google[1] === "maps." || url.pathname === "/maps" || url.pathname.startsWith("/maps/");
}

/** Optional Google Maps link to the company (8 Dec 2026): shown as a map on the store page. */
const mapUrlSchema = z
  .string()
  .trim()
  .max(500, "That link is too long")
  .transform((value) => (value === "" ? null : value.replace(/^http:\/\//i, "https://")))
  .refine((value) => value === null || isGoogleMapsUrl(value), "Paste a Google Maps link, e.g. https://maps.app.goo.gl/…");

/** A point on the map (WGS84 degrees). */
export const mapPinSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type MapPin = z.infer<typeof mapPinSchema>;

export const sellerProfileInputSchema = z.object({
  companyName: line(2, 120),
  country: gccCountrySchema,
  city: line(2, 80),
  phone: phoneSchema,
  website: websiteSchema.nullable().optional().transform((value) => value ?? null),
  about: paragraph(1000).default(""),
  address: addressSchema.nullable().optional().transform((value) => value ?? null),
  mapUrl: mapUrlSchema.nullable().optional().transform((value) => value ?? null),
  brands: z.array(line(1, 40)).max(20, "Up to 20 brands").default([]),
  distributors: distributorListSchema.default([]),
  /** Decides whether a VAT certificate is required. */
  vatRegistered: z.boolean(),
  /** An upload with purpose seller_logo. Omit to keep the current logo; null removes it. */
  logoUploadId: z.string().uuid().nullable().optional(),
});
export type SellerProfileInput = z.input<typeof sellerProfileInputSchema>;
export type SellerProfileData = z.output<typeof sellerProfileInputSchema>;

export const verificationStatusSchema = z.enum(["draft", "pending", "approved", "rejected"]);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

export const documentTypeSchema = z.enum(["commercial_registration", "vat_certificate", "owner_id", "bank_proof"]);
export type DocumentType = z.infer<typeof documentTypeSchema>;

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  commercial_registration: "Commercial registration",
  vat_certificate: "VAT certificate",
  owner_id: "Owner national ID",
  bank_proof: "Bank account proof",
};

export const documentStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

/** PUT /v1/seller/documents/:type */
export const submitDocumentSchema = z.object({
  /** An upload with purpose seller_document. */
  uploadId: z.string().uuid(),
  /** CR number, VAT number, ID number or bank name and last digits. */
  documentNumber: line(1, 64).nullable().optional().transform((value) => value ?? null),
});
export type SubmitDocumentInput = z.input<typeof submitDocumentSchema>;

export const sellerDocumentSchema = z.object({
  id: z.string().uuid(),
  type: documentTypeSchema,
  status: documentStatusSchema,
  documentNumber: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  uploadedAt: z.string(),
});
export type SellerDocument = z.infer<typeof sellerDocumentSchema>;

export const sellerProfileSchema = z.object({
  companyName: z.string(),
  country: gccCountrySchema,
  city: z.string(),
  phone: z.string(),
  website: z.string().nullable(),
  about: z.string(),
  address: z.string().nullable(),
  mapUrl: z.string().nullable(),
  /** The pin read from the map link; null while a short link is being read, or if it had none. */
  mapPin: mapPinSchema.nullable(),
  brands: z.array(z.string()),
  distributors: z.array(distributorSchema).default([]),
  vatRegistered: z.boolean(),
  logo: fileLinkSchema.nullable(),
  /** Store cover photo on the directory card (6 Dec 2026). */
  cover: fileLinkSchema.nullable(),
  updatedAt: z.string(),
});
export type SellerProfile = z.infer<typeof sellerProfileSchema>;

/**
 * PUT /v1/seller/cover (6 Dec 2026): set or replace the store cover photo.
 * An upload with purpose seller_cover. It cannot be removed, only replaced
 * (every seller needs one to be verified).
 */
export const setSellerCoverSchema = z.object({ uploadId: z.string().uuid() });
export type SetSellerCoverInput = z.infer<typeof setSellerCoverSchema>;

export const verificationSchema = z.object({
  status: verificationStatusSchema,
  /** Why the last review rejected the seller, if it did. */
  rejectionReason: z.string().nullable(),
  submittedAt: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  /** Documents this seller must provide (VAT only when VAT-registered). */
  requiredDocuments: z.array(documentTypeSchema),
  /** Required documents not uploaded yet. */
  missingDocuments: z.array(documentTypeSchema),
  /** No store cover photo yet: required before submitting (6 Dec 2026). */
  coverMissing: z.boolean(),
  /** True when the profile, cover photo and documents are complete and the status allows submitting. */
  canSubmit: z.boolean(),
  /**
   * Verified sellers only: a replaced document or new company details are
   * waiting for Muhrak's review. The seller stays verified meanwhile.
   */
  updatePending: z.boolean(),
});
export type Verification = z.infer<typeof verificationSchema>;

/**
 * New company name, country or VAT status asked for by a VERIFIED seller
 * (21 Nov 2026): reviewed by Muhrak; the approved values stay in force
 * until then. "rejected" stays visible (with the reason) until the seller
 * changes the details again.
 */
export const sellerProfileUpdateSchema = z.object({
  id: z.string().uuid(),
  companyName: z.string(),
  country: gccCountrySchema,
  vatRegistered: z.boolean(),
  status: documentStatusSchema,
  rejectionReason: z.string().nullable(),
  submittedAt: z.string(),
});
export type SellerProfileUpdate = z.infer<typeof sellerProfileUpdateSchema>;

/** GET /v1/seller/profile and the result of every seller write. */
export const sellerAccountSchema = z.object({
  /** The details in force (what buyers see). */
  profile: sellerProfileSchema.nullable(),
  /** The documents in force. */
  documents: z.array(sellerDocumentSchema),
  verification: verificationSchema,
  /** Verified sellers: replaced documents under review, or not accepted (one per type at most). */
  documentUpdates: z.array(sellerDocumentSchema),
  /** Verified sellers: new company details under review, or not accepted. */
  profileUpdate: sellerProfileUpdateSchema.nullable(),
});
export type SellerAccount = z.infer<typeof sellerAccountSchema>;
