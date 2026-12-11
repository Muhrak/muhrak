import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db/client";
import { manufacturerImports, type ManufacturerImportRow } from "../../db/schema";

/** Manufacturers module: database queries only (its own table, manufacturer_imports). */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

/** Serialise work on one import key until the transaction ends (two tabs importing the same file). */
export async function lockImportKey(tx: Tx, importKey: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`manufacturer-import:${importKey}`}))`);
}

export async function findImport(importKey: string, ex: Tx | typeof db = db): Promise<ManufacturerImportRow | undefined> {
  const rows = await ex.select().from(manufacturerImports).where(eq(manufacturerImports.importKey, importKey)).limit(1);
  return rows[0];
}

export async function insertImport(tx: Tx, values: typeof manufacturerImports.$inferInsert): Promise<void> {
  await tx.insert(manufacturerImports).values(values);
}

/** The manufacturer's own import key (null when it was added by hand). */
export async function findManufacturerKeys(manufacturerUserIds: string[]): Promise<Map<string, string>> {
  if (manufacturerUserIds.length === 0) return new Map();
  const rows = await db
    .select({ key: manufacturerImports.importKey, id: manufacturerImports.manufacturerUserId })
    .from(manufacturerImports)
    .where(and(eq(manufacturerImports.kind, "manufacturer"), inArray(manufacturerImports.manufacturerUserId, manufacturerUserIds)));
  return new Map(rows.map((row) => [row.id, row.key]));
}

/** Import keys of the products already created for this manufacturer. */
export async function findProductKeys(manufacturerUserId: string): Promise<string[]> {
  const rows = await db
    .select({ key: manufacturerImports.importKey })
    .from(manufacturerImports)
    .where(and(eq(manufacturerImports.manufacturerUserId, manufacturerUserId), eq(manufacturerImports.kind, "product")));
  return rows.map((row) => row.key);
}
