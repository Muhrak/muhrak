import { z } from "zod";

/**
 * Store documents (8 Dec 2026): PUBLIC PDFs a seller shares with buyers
 * (catalogues, manuals, certificates, warranty terms), shown in the store's
 * Data Room tab and on the product pages they are linked to.
 *
 * NOT the verification documents (CR, VAT, owner ID, bank proof): those are
 * private, live in another table (`seller_documents`), another upload purpose
 * (`seller_document`) and another storage folder, and are never returned by
 * any of these endpoints.
 */

export const STORE_DOCUMENT_TYPES = ["catalogue", "manual", "certificate", "warranty", "other"] as const;
export const storeDocumentTypeSchema = z.enum(STORE_DOCUMENT_TYPES);
export type StoreDocumentType = z.infer<typeof storeDocumentTypeSchema>;

export const STORE_DOCUMENT_TYPE_LABELS: Record<StoreDocumentType, string> = {
  catalogue: "Catalogue",
  manual: "Manual",
  certificate: "Certificate",
  warranty: "Warranty",
  other: "Other",
};

export const STORE_DOCUMENT_LANGUAGES = ["en", "ar", "other"] as const;
export const storeDocumentLanguageSchema = z.enum(STORE_DOCUMENT_LANGUAGES);
export type StoreDocumentLanguage = z.infer<typeof storeDocumentLanguageSchema>;

export const STORE_DOCUMENT_LANGUAGE_LABELS: Record<StoreDocumentLanguage, string> = {
  en: "English",
  ar: "Arabic",
  other: "Other",
};

/** At most this many documents per seller. */
export const STORE_DOCUMENT_MAX_PER_SELLER = 50;
/** At most this many products linked to one document. */
export const STORE_DOCUMENT_MAX_PRODUCTS = 200;
export const STORE_DOCUMENT_TITLE_MAX = 120;
const FILE_NAME_MAX = 200;

export const storeDocumentTitleSchema = z
  .string()
  .trim()
  .min(1, "Enter a title")
  .max(STORE_DOCUMENT_TITLE_MAX, `Keep the title under ${STORE_DOCUMENT_TITLE_MAX} characters`)
  .regex(/^[^\p{Cc}]*$/u, "Use plain text only");

/**
 * The name of the file on the seller's computer, kept only to show it and to
 * name the download. Never used as a storage key. Folders, quotes and
 * control characters are dropped; anything left empty becomes "document.pdf".
 */
export const storeDocumentFileNameSchema = z
  .string()
  .max(FILE_NAME_MAX * 2)
  .transform((value) => {
    const base = value.split(/[\\/]/).pop() ?? "";
    const clean = base
      .replace(/[\p{Cc}"*<>?|:;]/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, FILE_NAME_MAX);
    if (clean === "" || clean.startsWith(".")) return "document.pdf";
    return /\.pdf$/i.test(clean) ? clean : `${clean.slice(0, FILE_NAME_MAX - 4)}.pdf`;
  });

/** Product ids to link, without repeats. */
const productIdsSchema = z
  .array(z.string().uuid())
  .max(STORE_DOCUMENT_MAX_PRODUCTS, `Link at most ${STORE_DOCUMENT_MAX_PRODUCTS} products`)
  .transform((ids) => [...new Set(ids)]);

export const storeDocumentInputSchema = z.object({
  /** A ready upload of purpose `store_document` (PDF, checked from its bytes). */
  uploadId: z.string().uuid(),
  title: storeDocumentTitleSchema,
  type: storeDocumentTypeSchema,
  language: storeDocumentLanguageSchema,
  fileName: storeDocumentFileNameSchema.default("document.pdf"),
  productIds: productIdsSchema.default([]),
});
export type StoreDocumentInput = z.input<typeof storeDocumentInputSchema>;
export type StoreDocumentData = z.output<typeof storeDocumentInputSchema>;

export const storeDocumentUpdateSchema = z
  .object({
    title: storeDocumentTitleSchema.optional(),
    type: storeDocumentTypeSchema.optional(),
    language: storeDocumentLanguageSchema.optional(),
    /** The full new list of linked products (replaces the old one). */
    productIds: productIdsSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), "Nothing to change");
export type StoreDocumentUpdate = z.input<typeof storeDocumentUpdateSchema>;
export type StoreDocumentUpdateData = z.output<typeof storeDocumentUpdateSchema>;

const documentFields = {
  id: z.string().uuid(),
  title: z.string(),
  type: storeDocumentTypeSchema,
  language: storeDocumentLanguageSchema,
  sizeBytes: z.number().int(),
  fileName: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
};

/** The seller's own view: with the products the document is linked to. */
export const storeDocumentSchema = z.object({
  ...documentFields,
  products: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
});
export type StoreDocument = z.infer<typeof storeDocumentSchema>;

/** The seller's documents, newest first. Never more than STORE_DOCUMENT_MAX_PER_SELLER. */
export const storeDocumentListResponseSchema = z.object({
  items: z.array(storeDocumentSchema),
  max: z.number().int(),
});
export type StoreDocumentListResponse = z.infer<typeof storeDocumentListResponseSchema>;

export const storeDocumentResponseSchema = z.object({ document: storeDocumentSchema });
export type StoreDocumentResponse = z.infer<typeof storeDocumentResponseSchema>;

/** What buyers see: no product list, nothing private. */
export const publicStoreDocumentSchema = z.object(documentFields);
export type PublicStoreDocument = z.infer<typeof publicStoreDocumentSchema>;

export const publicStoreDocumentQuerySchema = z.object({ type: storeDocumentTypeSchema.optional() });
export type PublicStoreDocumentQuery = z.infer<typeof publicStoreDocumentQuerySchema>;

/**
 * A store's (or a product's) documents, newest first, each file once. A store
 * has at most STORE_DOCUMENT_MAX_PER_SELLER, so the list is bounded.
 * `types` lists the types the store has (for the filter), whatever `type` was asked.
 */
export const publicStoreDocumentListResponseSchema = z.object({
  items: z.array(publicStoreDocumentSchema),
  types: z.array(storeDocumentTypeSchema),
});
export type PublicStoreDocumentListResponse = z.infer<typeof publicStoreDocumentListResponseSchema>;
