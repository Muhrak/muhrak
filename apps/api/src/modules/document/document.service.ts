import {
  STORE_DOCUMENT_MAX_PER_SELLER,
  STORE_DOCUMENT_MAX_PRODUCTS,
  type FileLink,
  type PublicStoreDocument,
  type PublicStoreDocumentListResponse,
  type PublicStoreDocumentQuery,
  type StoreDocument,
  type StoreDocumentData,
  type StoreDocumentListResponse,
  type StoreDocumentUpdateData,
} from "../../schemas";
import type { StoreDocumentRow } from "../../db/schema";
import { badRequest, notFound } from "../../shared/errors";
import { getOwnedProductNames, isPublishedProductOf } from "../catalog";
import { isSellerVerified } from "../seller";
import { attachUploadsInTx, getStoreDocumentLink, getUploads } from "../upload";
import * as repo from "./document.repository";

/**
 * Document module (8 Dec 2026): the store's PUBLIC documents (Data Room).
 *
 * Kept apart from verification documents in every layer: own tables, own
 * upload purpose (`store_document`, PDF only, checked from the file's bytes),
 * own storage folder, own routes. Every public answer is built from
 * `store_documents` rows only, and the file link is made by
 * `getStoreDocumentLink`, which refuses any upload that is not a store
 * document. A verification file can never come out of here.
 *
 * Sellers act only on their own documents and link only their own
 * products; someone else's document looks like one that does not exist.
 * Buyers see documents only of live (verified, not suspended) stores, and on
 * a product page only for a published product of that store.
 */

/** A download link works this long; each click asks for a fresh one. */
export const STORE_DOCUMENT_LINK_SECONDS = 5 * 60;

const NOT_FOUND = "Document not found";

function publicFields(row: StoreDocumentRow): PublicStoreDocument {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    language: row.language,
    sizeBytes: row.fileSizeBytes,
    fileName: row.originalFilename,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The seller's rows with their linked products (names from the catalog). */
async function withProducts(sellerUserId: string, rows: StoreDocumentRow[]): Promise<StoreDocument[]> {
  const links = await repo.findLinks(rows.map((row) => row.id));
  const names = await getOwnedProductNames(
    sellerUserId,
    links.map((link) => link.productId),
  );
  return rows.map((row) => ({
    ...publicFields(row),
    products: links
      .filter((link) => link.documentId === row.id && names.has(link.productId))
      .map((link) => ({ id: link.productId, name: names.get(link.productId)! }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/** Refuse the whole request unless every product id is this seller's own product. */
async function checkOwnProducts(sellerUserId: string, productIds: string[]): Promise<void> {
  if (productIds.length === 0) return;
  const owned = await getOwnedProductNames(sellerUserId, productIds);
  if (productIds.some((id) => !owned.has(id))) throw badRequest("A product could not be found. Refresh the page and try again.");
}

// ---------------------------------------------------------------- seller

export async function listOwn(sellerUserId: string): Promise<StoreDocumentListResponse> {
  const rows = await repo.listBySeller(sellerUserId);
  return { items: await withProducts(sellerUserId, rows), max: STORE_DOCUMENT_MAX_PER_SELLER };
}

export async function getOwn(sellerUserId: string, id: string): Promise<StoreDocument> {
  const row = await repo.findOwned(sellerUserId, id);
  if (!row) throw notFound(NOT_FOUND);
  return (await withProducts(sellerUserId, [row]))[0]!;
}

export async function create(sellerUserId: string, input: StoreDocumentData, now = new Date()): Promise<StoreDocument> {
  await checkOwnProducts(sellerUserId, input.productIds);
  const row = await repo.transaction(async (tx) => {
    await repo.lockSeller(tx, sellerUserId);
    if ((await repo.countBySeller(tx, sellerUserId)) >= STORE_DOCUMENT_MAX_PER_SELLER) {
      throw badRequest(`You can keep up to ${STORE_DOCUMENT_MAX_PER_SELLER} documents. Delete one to add another.`);
    }
    // Only the caller's own, ready, unused upload of purpose `store_document` (so never a verification file).
    await attachUploadsInTx(tx, sellerUserId, [input.uploadId], "store_document", now);
    const [upload] = await getUploads([input.uploadId]);
    if (!upload || upload.purpose !== "store_document" || upload.contentType !== "application/pdf") {
      throw badRequest("This file cannot be used. Please upload it again.");
    }
    const created = await repo.insertDocument(tx, {
      sellerUserId,
      uploadId: input.uploadId,
      title: input.title,
      type: input.type,
      language: input.language,
      fileSizeBytes: upload.sizeBytes,
      originalFilename: input.fileName,
    });
    await repo.replaceLinks(tx, created.id, input.productIds);
    return created;
  });
  return (await withProducts(sellerUserId, [row]))[0]!;
}

export async function update(sellerUserId: string, id: string, input: StoreDocumentUpdateData, now = new Date()): Promise<StoreDocument> {
  if (input.productIds) await checkOwnProducts(sellerUserId, input.productIds);
  const row = await repo.transaction(async (tx) => {
    const updated = await repo.updateOwned(tx, sellerUserId, id, { title: input.title, type: input.type, language: input.language }, now);
    if (!updated) throw notFound(NOT_FOUND);
    if (input.productIds) await repo.replaceLinks(tx, id, input.productIds);
    return updated;
  });
  return (await withProducts(sellerUserId, [row]))[0]!;
}

/**
 * Delete a document and its links. The file stays in private storage but no
 * link to it is ever made again (the API cannot delete from the bucket).
 */
export async function remove(sellerUserId: string, id: string): Promise<void> {
  const row = await repo.deleteOwned(sellerUserId, id);
  if (!row) throw notFound(NOT_FOUND);
}

/** Link one of the seller's documents to one of their products (Edit product page). Safe to repeat. */
export async function link(sellerUserId: string, id: string, productId: string, now = new Date()): Promise<StoreDocument> {
  await checkOwnProducts(sellerUserId, [productId]);
  const row = await repo.transaction(async (tx) => {
    const document = await repo.findOwned(sellerUserId, id, tx);
    if (!document) throw notFound(NOT_FOUND);
    if ((await repo.countLinks(tx, id)) >= STORE_DOCUMENT_MAX_PRODUCTS) {
      throw badRequest(`A document can be linked to at most ${STORE_DOCUMENT_MAX_PRODUCTS} products.`);
    }
    await repo.addLink(tx, id, productId);
    await repo.touch(tx, id, now);
    return document;
  });
  return (await withProducts(sellerUserId, [row]))[0]!;
}

/** Unlink a document from a product. The document and its file stay. Safe to repeat. */
export async function unlink(sellerUserId: string, id: string, productId: string, now = new Date()): Promise<StoreDocument> {
  const row = await repo.transaction(async (tx) => {
    const document = await repo.findOwned(sellerUserId, id, tx);
    if (!document) throw notFound(NOT_FOUND);
    if (await repo.removeLink(tx, id, productId)) await repo.touch(tx, id, now);
    return document;
  });
  return (await withProducts(sellerUserId, [row]))[0]!;
}

// ---------------------------------------------------------------- public

async function requireLiveStore(sellerUserId: string): Promise<void> {
  if (!(await isSellerVerified(sellerUserId))) throw notFound("Seller not found");
}

/** A live store's documents (Data Room tab), optionally of one type. */
export async function listForStore(sellerUserId: string, query: PublicStoreDocumentQuery): Promise<PublicStoreDocumentListResponse> {
  await requireLiveStore(sellerUserId);
  const [rows, types] = await Promise.all([repo.listBySeller(sellerUserId, query.type), repo.listTypesBySeller(sellerUserId)]);
  return { items: rows.map(publicFields), types };
}

/** Documents linked to a published product of a live store. */
export async function listForProduct(sellerUserId: string, productId: string): Promise<PublicStoreDocumentListResponse> {
  await requireLiveStore(sellerUserId);
  if (!(await isPublishedProductOf(sellerUserId, productId))) throw notFound("Product not found");
  const rows = await repo.listBySellerAndProduct(sellerUserId, productId);
  return { items: rows.map(publicFields), types: [...new Set(rows.map((row) => row.type))] };
}

/** A short-lived link that opens one of a live store's documents. */
export async function getPublicFileLink(sellerUserId: string, id: string): Promise<FileLink> {
  await requireLiveStore(sellerUserId);
  const row = await repo.findOwned(sellerUserId, id);
  if (!row) throw notFound(NOT_FOUND);
  return getStoreDocumentLink(row.uploadId, row.originalFilename, STORE_DOCUMENT_LINK_SECONDS);
}

/** The seller's own preview of one of their documents (Seller Centre), store live or not. */
export async function getOwnFileLink(sellerUserId: string, id: string): Promise<FileLink> {
  const row = await repo.findOwned(sellerUserId, id);
  if (!row) throw notFound(NOT_FOUND);
  return getStoreDocumentLink(row.uploadId, row.originalFilename, STORE_DOCUMENT_LINK_SECONDS);
}
