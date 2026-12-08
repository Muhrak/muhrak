import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "../../db/client";
import { storeDocumentProducts, storeDocuments, type StoreDocumentRow } from "../../db/schema";
import type { StoreDocumentLanguage, StoreDocumentType } from "../../schemas";

/**
 * Document module: database queries only, on its own two tables
 * (`store_documents`, `store_document_products`). Never the verification
 * table `seller_documents`.
 */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

/**
 * Serialise one seller's document writes for the rest of the transaction, so
 * two uploads at the same moment cannot both pass the 50-document limit.
 */
export async function lockSeller(tx: Tx, sellerUserId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`store-documents:${sellerUserId}`}, 0))`);
}

export async function countBySeller(tx: Tx, sellerUserId: string): Promise<number> {
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(storeDocuments)
    .where(eq(storeDocuments.sellerUserId, sellerUserId));
  return rows[0]?.count ?? 0;
}

export async function insertDocument(
  tx: Tx,
  values: {
    sellerUserId: string;
    uploadId: string;
    title: string;
    type: StoreDocumentType;
    language: StoreDocumentLanguage;
    fileSizeBytes: number;
    originalFilename: string;
  },
): Promise<StoreDocumentRow> {
  const rows = await tx.insert(storeDocuments).values(values).returning();
  return rows[0]!;
}

/** One document, only if it is this seller's (someone else's looks like none). */
export async function findOwned(sellerUserId: string, id: string, tx: Tx | typeof db = db): Promise<StoreDocumentRow | undefined> {
  const rows = await tx
    .select()
    .from(storeDocuments)
    .where(and(eq(storeDocuments.id, id), eq(storeDocuments.sellerUserId, sellerUserId)))
    .limit(1);
  return rows[0];
}

export async function updateOwned(
  tx: Tx,
  sellerUserId: string,
  id: string,
  fields: { title?: string; type?: StoreDocumentType; language?: StoreDocumentLanguage },
  at: Date,
): Promise<StoreDocumentRow | undefined> {
  const rows = await tx
    .update(storeDocuments)
    .set({ ...fields, updatedAt: at })
    .where(and(eq(storeDocuments.id, id), eq(storeDocuments.sellerUserId, sellerUserId)))
    .returning();
  return rows[0];
}

export async function deleteOwned(sellerUserId: string, id: string): Promise<StoreDocumentRow | undefined> {
  // Links go with it (ON DELETE CASCADE).
  const rows = await db
    .delete(storeDocuments)
    .where(and(eq(storeDocuments.id, id), eq(storeDocuments.sellerUserId, sellerUserId)))
    .returning();
  return rows[0];
}

/** A seller's documents, newest first (at most 50 exist). */
export async function listBySeller(sellerUserId: string, type?: StoreDocumentType): Promise<StoreDocumentRow[]> {
  return db
    .select()
    .from(storeDocuments)
    .where(type ? and(eq(storeDocuments.sellerUserId, sellerUserId), eq(storeDocuments.type, type)) : eq(storeDocuments.sellerUserId, sellerUserId))
    .orderBy(desc(storeDocuments.createdAt), desc(storeDocuments.id))
    .limit(100);
}

/** The types a seller's documents have (for the store page filter). */
export async function listTypesBySeller(sellerUserId: string): Promise<StoreDocumentType[]> {
  const rows = await db
    .selectDistinct({ type: storeDocuments.type })
    .from(storeDocuments)
    .where(eq(storeDocuments.sellerUserId, sellerUserId));
  return rows.map((row) => row.type);
}

/** A seller's documents linked to one product, newest first, each once. */
export async function listBySellerAndProduct(sellerUserId: string, productId: string): Promise<StoreDocumentRow[]> {
  const rows = await db
    .select({ document: storeDocuments })
    .from(storeDocumentProducts)
    .innerJoin(storeDocuments, eq(storeDocuments.id, storeDocumentProducts.documentId))
    .where(and(eq(storeDocumentProducts.productId, productId), eq(storeDocuments.sellerUserId, sellerUserId)))
    .orderBy(desc(storeDocuments.createdAt), desc(storeDocuments.id))
    .limit(100);
  return rows.map((row) => row.document);
}

/** Linked product ids per document. */
export async function findLinks(documentIds: string[]): Promise<{ documentId: string; productId: string }[]> {
  if (documentIds.length === 0) return [];
  return db
    .select({ documentId: storeDocumentProducts.documentId, productId: storeDocumentProducts.productId })
    .from(storeDocumentProducts)
    .where(inArray(storeDocumentProducts.documentId, documentIds));
}

/** Make the document's links exactly `productIds` (ownership already checked by the service). */
export async function replaceLinks(tx: Tx, documentId: string, productIds: string[]): Promise<void> {
  await tx
    .delete(storeDocumentProducts)
    .where(
      productIds.length === 0
        ? eq(storeDocumentProducts.documentId, documentId)
        : and(eq(storeDocumentProducts.documentId, documentId), notInArray(storeDocumentProducts.productId, productIds)),
    );
  if (productIds.length > 0) {
    await tx
      .insert(storeDocumentProducts)
      .values(productIds.map((productId) => ({ documentId, productId })))
      .onConflictDoNothing();
  }
}

export async function addLink(tx: Tx, documentId: string, productId: string): Promise<void> {
  await tx.insert(storeDocumentProducts).values({ documentId, productId }).onConflictDoNothing();
}

export async function removeLink(tx: Tx, documentId: string, productId: string): Promise<boolean> {
  const rows = await tx
    .delete(storeDocumentProducts)
    .where(and(eq(storeDocumentProducts.documentId, documentId), eq(storeDocumentProducts.productId, productId)))
    .returning({ documentId: storeDocumentProducts.documentId });
  return rows.length > 0;
}

export async function countLinks(tx: Tx, documentId: string): Promise<number> {
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(storeDocumentProducts)
    .where(eq(storeDocumentProducts.documentId, documentId));
  return rows[0]?.count ?? 0;
}

export async function touch(tx: Tx, documentId: string, at: Date): Promise<void> {
  await tx.update(storeDocuments).set({ updatedAt: at }).where(eq(storeDocuments.id, documentId));
}
