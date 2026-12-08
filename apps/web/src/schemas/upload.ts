import { z } from "zod";

/**
 * File uploads go straight from the browser to private storage:
 *
 * 1. POST /v1/uploads           → the API checks type and size, returns a
 *                                  short-lived signed PUT link.
 * 2. PUT <uploadUrl>             → the browser sends the file to storage.
 * 3. POST /v1/uploads/:id/complete → the API reads the stored file, checks
 *                                  its real size and type (from its bytes,
 *                                  not its name), and only then accepts it.
 *
 * An upload is then attached to one record (a logo, a document) by the
 * module that owns that record. It can be attached once, by its owner only.
 */

/**
 * part_photo (Day 8): a BUYER's photo of the part they need, for Muhrak AI
 * photo search. Private: re-encoded (metadata dropped) and kept under
 * `files/`, seen only by its owner through short-lived links.
 */
/** chat_photo (Day 10): a photo sent in a buyer–seller chat. Private, cleaned, like part_photo. */
/**
 * seller_cover (6 Dec 2026, developer request): the store's cover photo on
 * the Sellers directory card, behind the logo. Required before verification.
 * Must have the card's shape (SELLER_COVER); public once re-encoded.
 */
/**
 * store_document (8 Dec 2026): a PUBLIC PDF for the store's Data Room
 * (catalogue, manual, certificate, warranty). PDF only. Kept apart from
 * seller_document (PRIVATE verification files): own purpose, own folder
 * (`files/store_document/`), own table.
 */
export const uploadPurposeSchema = z.enum(["seller_logo", "seller_cover", "seller_document", "product_photo", "part_photo", "chat_photo", "store_document"]);
export type UploadPurpose = z.infer<typeof uploadPurposeSchema>;

export const uploadContentTypeSchema = z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export type UploadContentType = z.infer<typeof uploadContentTypeSchema>;

const MB = 1024 * 1024;

/** What each purpose accepts. The API enforces this; the web app uses it to warn early. */
export const UPLOAD_RULES: Record<UploadPurpose, { types: UploadContentType[]; maxBytes: number }> = {
  seller_logo: { types: ["image/png", "image/jpeg"], maxBytes: 2 * MB },
  // The web app frames the photo to SELLER_COVER first; the API checks the shape again.
  seller_cover: { types: ["image/jpeg", "image/png", "image/webp"], maxBytes: 5 * MB },
  seller_document: { types: ["application/pdf", "image/png", "image/jpeg"], maxBytes: 10 * MB },
  // Re-encoded by the API (metadata stripped, resized) before buyers can see it.
  product_photo: { types: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB },
  // Re-encoded too, but kept private (only the buyer who took it sees it).
  part_photo: { types: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB },
  chat_photo: { types: ["image/jpeg", "image/png", "image/webp"], maxBytes: 10 * MB },
  store_document: { types: ["application/pdf"], maxBytes: 10 * MB },
};

/**
 * The store cover photo has the directory card's shape: 3:2 landscape.
 * Stored as exactly width × height; a photo smaller than min* would look
 * blurry on the card and is refused. `ratioTolerance` allows rounding by
 * one or two pixels when a browser frames the photo.
 */
export const SELLER_COVER = { width: 1200, height: 800, minWidth: 900, minHeight: 600, ratioTolerance: 0.02 } as const;

export const createUploadSchema = z.object({
  purpose: uploadPurposeSchema,
  contentType: uploadContentTypeSchema,
  /** Exact size of the file in bytes. The signed link only accepts a body of this size. */
  sizeBytes: z.number().int().positive().max(10 * MB),
});
export type CreateUploadInput = z.infer<typeof createUploadSchema>;

export const createUploadResponseSchema = z.object({
  uploadId: z.string().uuid(),
  /** PUT the file here with exactly these headers. */
  uploadUrl: z.string().url(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string(),
});
export type CreateUploadResponse = z.infer<typeof createUploadResponseSchema>;

export const uploadSchema = z.object({
  id: z.string().uuid(),
  purpose: uploadPurposeSchema,
  contentType: uploadContentTypeSchema,
  sizeBytes: z.number().int(),
  status: z.enum(["pending", "ready", "rejected"]),
});
export type Upload = z.infer<typeof uploadSchema>;

export const completeUploadResponseSchema = z.object({ upload: uploadSchema });
export type CompleteUploadResponse = z.infer<typeof completeUploadResponseSchema>;

/** A short-lived link to view a private file. */
export const fileLinkSchema = z.object({
  url: z.string().url(),
  expiresAt: z.string(),
});
export type FileLink = z.infer<typeof fileLinkSchema>;
