import { randomUUID } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import {
  MANAGED_IMAGE_MAX_BYTES,
  MANAGED_IMAGE_TYPES,
  UPLOAD_RULES,
  type CreateUploadInput,
  type CreateUploadResponse,
  type FileLink,
  type Role,
  type Upload,
  type UploadContentType,
  type UploadPurpose,
} from "../../schemas";
import type { UploadRow } from "../../db/schema";
import { badRequest, forbidden, notFound } from "../../shared/errors";
import { logger } from "../../shared/logger";
import { hit, tooManyRequests, type Limit } from "../../shared/rate-limit";
import { PhotoRejected, processCover, processLogo, processProductPhoto } from "./photo";
import * as repo from "./upload.repository";
import { getStorage } from "./storage";

/** Product photos never change once written (new photo = new key): cache them for a year. */
const PUBLIC_PHOTO_CACHE = "public, max-age=31536000, immutable";

/** Where a logo's cleaned copy lives (public: store pages show it). */
export function logoKey(uploadId: string): string {
  return `public/logos/${uploadId}.webp`;
}

/** Where a store cover photo's cleaned copy lives (public: the Sellers directory shows it). */
export function coverKey(uploadId: string): string {
  return `public/covers/${uploadId}.webp`;
}

/** Where a buyer's part photo's cleaned copy lives: private (`files/`), never public. */
export function partPhotoKey(uploadId: string): string {
  return `files/part_photo/${uploadId}.webp`;
}

/** Where a chat photo's cleaned copy lives (Day 10): private (`files/`), never public. */
export function chatPhotoKey(uploadId: string): string {
  return `files/chat_photo/${uploadId}.webp`;
}

/** Private files the API wrote itself: never cached by browsers or proxies. */
const PRIVATE_FILE_CACHE = "private, no-store";

/** Where a product photo's cleaned copies live. Random upload id only: nothing the user typed. */
export function productPhotoKeys(uploadId: string): { large: string; thumb: string } {
  return { large: `public/products/${uploadId}.webp`, thumb: `public/products/${uploadId}-thumb.webp` };
}

/**
 * Upload module: business rules for files.
 *
 * Nothing the browser says about a file is trusted. The signed link fixes
 * the size and type, and after the upload the API reads the stored bytes to
 * check the real type before the file can be used anywhere.
 */

/** Which accounts may upload for which purpose. */
const PURPOSE_ROLES: Record<UploadPurpose, Role[]> = {
  seller_logo: ["seller"],
  seller_cover: ["seller"],
  seller_document: ["seller"],
  product_photo: ["seller"],
  part_photo: ["buyer"],
  // Both sides of a chat send photos; each upload is then tied to one conversation by the chat module.
  chat_photo: ["buyer", "seller"],
  // Public Data Room PDFs (8 Dec 2026): copied as checked to files/store_document/, served by the document module only.
  store_document: ["seller"],
};

const EXTENSION: Record<UploadContentType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** The signed PUT link works this long. */
export const UPLOAD_LINK_SECONDS = 5 * 60;
/** An upload must be completed within this time of being started. */
export const UPLOAD_COMPLETE_WINDOW_MS = 60 * 60_000;
/** file-type needs at most this many bytes to recognise a format. */
const SNIFF_BYTES = 4100;

/** Started uploads per user per hour (each one is a signed link to our bucket). */
export const UPLOAD_START_LIMIT: Limit = { name: "upload-start:user", max: 40, windowMs: 60 * 60_000 };

export function pendingKey(uploadId: string): string {
  return `pending/${uploadId}`;
}

function toUpload(row: UploadRow): Upload {
  return {
    id: row.id,
    // Rows can only be created with a current purpose (see PURPOSE_ROLES).
    purpose: row.purpose as UploadPurpose,
    contentType: row.contentType as UploadContentType,
    sizeBytes: row.sizeBytes,
    status: row.status,
  };
}

export async function createUpload(user: { userId: string; role: Role }, input: CreateUploadInput, now = new Date()): Promise<CreateUploadResponse> {
  if (!PURPOSE_ROLES[input.purpose].includes(user.role)) {
    throw forbidden("You cannot upload this kind of file");
  }
  const rules = UPLOAD_RULES[input.purpose];
  if (!rules.types.includes(input.contentType)) {
    throw badRequest("This file type is not allowed here");
  }
  if (input.sizeBytes > rules.maxBytes) {
    throw badRequest(`The file is too large. The limit is ${Math.round(rules.maxBytes / (1024 * 1024))} MB.`);
  }
  const limit = await hit(UPLOAD_START_LIMIT, user.userId);
  if (!limit.allowed) throw tooManyRequests(limit.retryAfterMs, "Too many uploads. Please wait and try again.");

  const storage = getStorage();
  const id = randomUUID();
  // Random names only: nothing the user typed ends up in a storage key.
  const row = await repo.insertUpload({
    id,
    ownerUserId: user.userId,
    purpose: input.purpose,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    // Product photos are re-encoded into the public folder; everything else is copied as checked.
    storageKey:
      input.purpose === "product_photo"
        ? productPhotoKeys(id).large
        : input.purpose === "part_photo"
          ? partPhotoKey(id)
          : input.purpose === "chat_photo"
            ? chatPhotoKey(id)
            : input.purpose === "seller_logo"
              ? logoKey(id)
              : input.purpose === "seller_cover"
                ? coverKey(id)
                : `files/${input.purpose}/${id}.${EXTENSION[input.contentType]}`,
  });
  const link = await storage.createUploadUrl(pendingKey(row.id), { contentType: row.contentType, sizeBytes: row.sizeBytes }, UPLOAD_LINK_SECONDS);
  return {
    uploadId: row.id,
    uploadUrl: link.url,
    headers: link.headers,
    expiresAt: new Date(now.getTime() + UPLOAD_LINK_SECONDS * 1000).toISOString(),
  };
}

/**
 * Check the stored file and accept it. Safe to call twice (a retry after a
 * network error gets the same answer).
 */
export async function completeUpload(userId: string, uploadId: string, now = new Date()): Promise<Upload> {
  const row = await repo.findUpload(uploadId);
  // Someone else's upload looks exactly like one that does not exist.
  if (!row || row.ownerUserId !== userId) throw notFound("Upload not found");
  if (row.status === "ready") return toUpload(row);
  if (row.status === "rejected") throw badRequest("This file was not accepted. Please upload it again.");
  if (now.getTime() - row.createdAt.getTime() > UPLOAD_COMPLETE_WINDOW_MS) {
    throw badRequest("This upload has expired. Please upload the file again.");
  }

  const storage = getStorage();
  const source = pendingKey(row.id);
  const stored = await storage.stat(source);
  if (!stored) throw badRequest("The file has not arrived yet. Please upload it again.");

  const reject = async (reason: string, message: string) => {
    await repo.markRejected(row.id, reason);
    logger.warn({ uploadId: row.id, userId, reason }, "Upload rejected");
    return badRequest(message);
  };

  if (stored.sizeBytes !== row.sizeBytes) {
    throw await reject(`size ${stored.sizeBytes} != ${row.sizeBytes}`, "The file is not the expected size. Please upload it again.");
  }
  // The real type, from the file's bytes. A renamed file is caught here.
  const head = await storage.readStart(source, stored.etag, Math.min(SNIFF_BYTES, row.sizeBytes));
  const detected = await fileTypeFromBuffer(head);
  if (detected?.mime !== row.contentType) {
    throw await reject(
      `type ${detected?.mime ?? "unknown"} != ${row.contentType}`,
      "This file is not a valid PDF, JPG, PNG or WebP. Please choose another file.",
    );
  }

  if (row.purpose === "seller_logo") {
    // Logos are public on store pages: re-encode, never publish the uploaded bytes.
    try {
      const logo = await processLogo(await storage.read(source, stored.etag));
      await storage.put(logoKey(row.id), logo, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
    } catch (error) {
      if (error instanceof PhotoRejected) throw await reject(error.message, error.userMessage);
      throw error;
    }
  } else if (row.purpose === "seller_cover") {
    // Public on the directory: shape checked, re-encoded, never the uploaded bytes.
    try {
      const cover = await processCover(await storage.read(source, stored.etag));
      await storage.put(coverKey(row.id), cover, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
    } catch (error) {
      if (error instanceof PhotoRejected) throw await reject(error.message, error.userMessage);
      throw error;
    }
  } else if (row.purpose === "product_photo") {
    // Re-encode exactly the version we checked: metadata gone, safe pixels only; a plain coloured
    // background becomes white (platform rule, 7 Dec 2026). Buyers' and chat photos are not changed.
    try {
      const photo = await processProductPhoto(await storage.read(source, stored.etag), { whiteBackground: true });
      const keys = productPhotoKeys(row.id);
      await storage.put(keys.thumb, photo.thumb, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
      await storage.put(keys.large, photo.large, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
    } catch (error) {
      if (error instanceof PhotoRejected) throw await reject(error.message, error.userMessage);
      throw error;
    }
  } else if (row.purpose === "part_photo" || row.purpose === "chat_photo") {
    // A buyer's photo for photo search, or a photo sent in a chat: cleaned the
    // same way (GPS and other metadata gone), but written to the PRIVATE folder only.
    try {
      const photo = await processProductPhoto(await storage.read(source, stored.etag));
      await storage.put(row.purpose === "part_photo" ? partPhotoKey(row.id) : chatPhotoKey(row.id), photo.large, {
        contentType: "image/webp",
        cacheControl: PRIVATE_FILE_CACHE,
      });
    } catch (error) {
      if (error instanceof PhotoRejected) throw await reject(error.message, error.userMessage);
      throw error;
    }
  } else {
    // Copy exactly the version we checked: if the file was replaced in the
    // meantime, the copy fails instead of accepting unchecked content.
    await storage.copy(source, row.storageKey, stored.etag, row.contentType);
  }
  const ready = (await repo.markReady(row.id)) ?? (await repo.findUpload(row.id));
  if (!ready || ready.status !== "ready") throw badRequest("This file was not accepted. Please upload it again.");
  return toUpload(ready);
}

/**
 * For other modules: attach a ready upload to one of their records. Only the
 * owner can attach it, only for the purpose it was made for, and only once.
 */
export async function attachUpload(userId: string, uploadId: string, purpose: UploadPurpose): Promise<Upload> {
  const row = await repo.attach(uploadId, userId, purpose);
  if (!row) throw badRequest("This file cannot be used. Please upload it again.");
  return toUpload(row);
}

/**
 * For other modules, inside THEIR transaction: attach several of the caller's
 * own ready uploads of one purpose at once. Throws (so the transaction rolls
 * back) unless every one could be attached: someone else's file, another
 * purpose, a file still being checked or one already used elsewhere.
 */
export async function attachUploadsInTx(tx: repo.Tx, userId: string, uploadIds: string[], purpose: UploadPurpose, at = new Date()): Promise<void> {
  const attached = await repo.attachMany(tx, uploadIds, userId, purpose, at);
  if (attached !== uploadIds.length) {
    throw badRequest(purpose === "store_document" ? "This file cannot be used. Please upload it again." : "A photo cannot be used. Please upload it again.");
  }
}

/**
 * For other modules: the public URLs of ready product photos (after they
 * checked the product may be shown). Unknown or not-ready ids are left out.
 */
export async function getProductPhotoUrls(uploadIds: string[]): Promise<Map<string, { url: string; thumbUrl: string }>> {
  const rows = await repo.findUploads(uploadIds);
  const result = new Map<string, { url: string; thumbUrl: string }>();
  if (rows.length === 0) return result;
  const storage = getStorage();
  for (const row of rows) {
    if (row.purpose !== "product_photo" || row.status !== "ready") continue;
    const keys = productPhotoKeys(row.id);
    result.set(row.id, { url: storage.publicUrl(keys.large), thumbUrl: storage.publicUrl(keys.thumb) });
  }
  return result;
}

/**
 * For other modules (public store pages): public URLs of ready seller logos.
 * Logos uploaded before 14 Nov 2026 were stored privately and never
 * re-encoded; the first time one is needed it is cleaned and moved to the
 * public folder (once; safe if two requests do it at the same time). A logo
 * that cannot be processed is simply left out (the page shows initials).
 */
export async function getPublicLogoUrls(uploadIds: string[]): Promise<Map<string, string>> {
  const rows = await repo.findUploads(uploadIds);
  const result = new Map<string, string>();
  if (rows.length === 0) return result;
  const storage = getStorage();
  for (const row of rows) {
    if (row.purpose !== "seller_logo" || row.status !== "ready") continue;
    if (!row.storageKey.startsWith("public/")) {
      try {
        const stored = await storage.stat(row.storageKey);
        if (!stored) continue;
        const logo = await processLogo(await storage.read(row.storageKey, stored.etag));
        await storage.put(logoKey(row.id), logo, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
        await repo.updateStorageKey(row.id, logoKey(row.id));
      } catch (error) {
        logger.warn({ uploadId: row.id, err: { message: (error as Error).message } }, "Could not publish an older logo");
        continue;
      }
    }
    result.set(row.id, storage.publicUrl(logoKey(row.id)));
  }
  return result;
}

/**
 * For other modules (public store pages, after they checked the seller may
 * be shown): public URLs of ready store cover photos. Unknown, not-ready or
 * other-purpose ids are left out (the card falls back to the logo tile).
 */
export async function getPublicCoverUrls(uploadIds: string[]): Promise<Map<string, string>> {
  const rows = await repo.findUploads(uploadIds);
  const result = new Map<string, string>();
  if (rows.length === 0) return result;
  const storage = getStorage();
  for (const row of rows) {
    if (row.purpose === "seller_cover" && row.status === "ready") result.set(row.id, storage.publicUrl(coverKey(row.id)));
  }
  return result;
}

/** Upload purposes whose photos may be sent to the AI: sellers' product photos, buyers' part photos (Day 8). */
export type AiPhotoPurpose = "product_photo" | "part_photo";
const AI_PHOTO_PURPOSES: UploadPurpose[] = ["product_photo", "part_photo"];

/** The cleaned copy the AI reads (and the buyer sees): never the raw upload. */
function cleanedPhotoKey(row: UploadRow): string {
  return row.purpose === "part_photo" ? partPhotoKey(row.id) : productPhotoKeys(row.id).large;
}

/**
 * For the AI module: the caller's own ready photo of the given purpose
 * (each side may only send its own kind). Someone else's upload, another
 * purpose or a file still being checked looks like one that does not exist.
 */
export async function getOwnedPhotoForAi(userId: string, uploadId: string, purpose: AiPhotoPurpose): Promise<Upload> {
  const row = await repo.findUpload(uploadId);
  if (!row || row.ownerUserId !== userId || row.status !== "ready" || row.purpose !== purpose) {
    throw notFound("Photo not found");
  }
  return toUpload(row);
}

/**
 * For the AI module, AFTER it checked the caller owns the identification:
 * a short-lived link to the cleaned copy of the caller's own part photo.
 */
export async function getOwnedPartPhotoLink(userId: string, uploadId: string, expiresInSeconds: number, now = new Date()): Promise<FileLink> {
  const row = await repo.findUpload(uploadId);
  if (!row || row.ownerUserId !== userId || row.status !== "ready" || row.purpose !== "part_photo") {
    throw notFound("Photo not found");
  }
  const url = await getStorage().createDownloadUrl(
    partPhotoKey(row.id),
    { contentType: "image/webp", fileName: "part-photo.webp" },
    expiresInSeconds,
  );
  return { url, expiresAt: new Date(now.getTime() + expiresInSeconds * 1000).toISOString() };
}

/**
 * For the AI module (background job): the bytes of the CLEANED copy of a
 * ready photo (re-encoded WebP, no metadata such as GPS), never the raw upload.
 */
export async function readPhotoForAi(uploadId: string): Promise<{ bytes: Uint8Array; contentType: "image/webp" }> {
  const row = await repo.findUpload(uploadId);
  if (!row || row.status !== "ready" || !AI_PHOTO_PURPOSES.includes(row.purpose as UploadPurpose)) {
    throw new Error(`Upload ${uploadId} is not a ready photo`);
  }
  const storage = getStorage();
  const key = cleanedPhotoKey(row);
  const stored = await storage.stat(key);
  if (!stored) throw new Error(`Cleaned photo for upload ${uploadId} is missing`);
  return { bytes: await storage.read(key, stored.etag), contentType: "image/webp" };
}

/** For other modules: facts about uploads they already reference. */
export async function getUploads(uploadIds: string[]): Promise<Upload[]> {
  return (await repo.findUploads(uploadIds)).map(toUpload);
}

/** Where store documents (public Data Room PDFs) live: their own folder, never the verification one. */
export const STORE_DOCUMENT_PREFIX = "files/store_document/";

/**
 * For the document module (public Data Room, 8 Dec 2026): a short-lived link
 * that opens a STORE document inline. Refuses anything else, whatever the
 * caller passes: a verification file (purpose `seller_document`) or any other
 * upload is a 404 here, so no public endpoint can ever serve one.
 */
export async function getStoreDocumentLink(uploadId: string, fileName: string, expiresInSeconds: number, now = new Date()): Promise<FileLink> {
  const row = await repo.findUpload(uploadId);
  if (!row || row.status !== "ready" || row.purpose !== "store_document" || row.contentType !== "application/pdf" || !row.storageKey.startsWith(STORE_DOCUMENT_PREFIX)) {
    throw notFound("File not found");
  }
  const url = await getStorage().createDownloadUrl(row.storageKey, { contentType: "application/pdf", fileName, disposition: "inline" }, expiresInSeconds);
  return { url, expiresAt: new Date(now.getTime() + expiresInSeconds * 1000).toISOString() };
}

/**
 * For other modules, AFTER they have checked the caller may see the record
 * this file belongs to: a short-lived link to view it.
 */
export async function getDownloadLink(uploadId: string, expiresInSeconds: number, now = new Date()): Promise<FileLink> {
  const row = await repo.findUpload(uploadId);
  if (!row || row.status !== "ready") throw notFound("File not found");
  const url = await getStorage().createDownloadUrl(
    row.storageKey,
    // Re-encoded images are WebP whatever was uploaded.
    { contentType: row.storageKey.endsWith(".webp") ? "image/webp" : row.contentType, fileName: row.storageKey.split("/").pop() ?? "file" },
    expiresInSeconds,
  );
  return { url, expiresAt: new Date(now.getTime() + expiresInSeconds * 1000).toISOString() };
}

// ---------------------------------------------------------------- admin-managed manufacturers (11 Dec 2026)

/**
 * An image an ADMIN sent for a Muhrak-managed manufacturer (logo or product
 * photo, admin console). Same checks as a browser upload: the real type from
 * the bytes, the size, then re-encoded (metadata gone, safe pixels only; a
 * plain product background becomes white) into the public folder. Saved as
 * a ready upload owned by the manufacturer's account, so the seller and
 * catalog modules attach it exactly like a seller's own.
 */
export async function importManagedImage(ownerUserId: string, purpose: "seller_logo" | "product_photo", bytes: Uint8Array): Promise<Upload> {
  if (bytes.length === 0) throw badRequest("The image is empty.");
  if (bytes.length > MANAGED_IMAGE_MAX_BYTES) throw badRequest(`The image is too large. The limit is ${MANAGED_IMAGE_MAX_BYTES / (1024 * 1024)} MB.`);
  const detected = await fileTypeFromBuffer(bytes.subarray(0, SNIFF_BYTES));
  const contentType = MANAGED_IMAGE_TYPES.find((type) => type === detected?.mime);
  if (!contentType) throw badRequest("This file is not a valid JPG, PNG or WebP image.");

  const id = randomUUID();
  const storage = getStorage();
  try {
    if (purpose === "seller_logo") {
      await storage.put(logoKey(id), await processLogo(bytes), { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
    } else {
      const photo = await processProductPhoto(bytes, { whiteBackground: true });
      const keys = productPhotoKeys(id);
      await storage.put(keys.thumb, photo.thumb, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
      await storage.put(keys.large, photo.large, { contentType: "image/webp", cacheControl: PUBLIC_PHOTO_CACHE });
    }
  } catch (error) {
    if (error instanceof PhotoRejected) throw badRequest(error.userMessage);
    throw error;
  }
  const row = await repo.insertUpload({
    id,
    ownerUserId,
    purpose,
    contentType,
    sizeBytes: bytes.length,
    storageKey: purpose === "seller_logo" ? logoKey(id) : productPhotoKeys(id).large,
    status: "ready",
    completedAt: new Date(),
  });
  return toUpload(row);
}
