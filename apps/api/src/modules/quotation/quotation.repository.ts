import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db/client";
import { quotationItems, quotations, type QuotationItemRow, type QuotationRow } from "../../db/schema";
import type { QuoteStatus } from "../../schemas";

/** Repository layer: database queries only (the quotations and quotation_items tables). No business rules. */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

export type NewQuotation = Omit<typeof quotations.$inferInsert, "id" | "number" | "status" | "closedAt" | "createdAt" | "updatedAt"> & { at: Date };
export type NewQuotationItem = Omit<typeof quotationItems.$inferInsert, "quotationId">;

export async function findQuote(id: string): Promise<QuotationRow | undefined> {
  const rows = await db.select().from(quotations).where(eq(quotations.id, id)).limit(1);
  return rows[0];
}

/** The seller's quotation made with this form key (double submit), inside or outside a transaction. */
export async function findByKey(sellerUserId: string, quoteKey: string, tx?: Tx): Promise<QuotationRow | undefined> {
  const rows = await (tx ?? db)
    .select()
    .from(quotations)
    .where(and(eq(quotations.sellerUserId, sellerUserId), eq(quotations.quoteKey, quoteKey)))
    .limit(1);
  return rows[0];
}

export async function countForRfq(tx: Tx, rfqId: string): Promise<number> {
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(quotations)
    .where(eq(quotations.rfqId, rfqId));
  return rows[0]?.count ?? 0;
}

/** The request's active quotation becomes "superseded" (a revision replaces it). Returns its id, if there was one. */
export async function supersedeActive(tx: Tx, rfqId: string, at: Date): Promise<string | undefined> {
  const rows = await tx
    .update(quotations)
    .set({ status: "superseded", closedAt: at, updatedAt: at })
    .where(and(eq(quotations.rfqId, rfqId), eq(quotations.status, "active")))
    .returning({ id: quotations.id });
  return rows[0]?.id;
}

/** Undefined when the form key was already used (another request raced with the same key). */
export async function insertQuote(tx: Tx, values: NewQuotation): Promise<QuotationRow | undefined> {
  const { at, ...fields } = values;
  const rows = await tx
    .insert(quotations)
    .values({ ...fields, createdAt: at, updatedAt: at })
    .onConflictDoNothing({ target: [quotations.sellerUserId, quotations.quoteKey] })
    .returning();
  return rows[0];
}

export async function insertItems(tx: Tx, quotationId: string, items: NewQuotationItem[]): Promise<void> {
  await tx.insert(quotationItems).values(items.map((item) => ({ ...item, quotationId })));
}

/** Items of these quotations, in order. */
export async function listItems(quotationIds: string[]): Promise<QuotationItemRow[]> {
  if (quotationIds.length === 0) return [];
  return db
    .select()
    .from(quotationItems)
    .where(inArray(quotationItems.quotationId, quotationIds))
    .orderBy(asc(quotationItems.quotationId), asc(quotationItems.position));
}

export interface ListCursor {
  at: Date;
  id: string;
}

/** One page of a request's quotations, newest first (keyset; quotations_rfq_created_idx). */
export async function listForRfq(input: { rfqId: string; cursor: ListCursor | null; limit: number }): Promise<QuotationRow[]> {
  return db
    .select()
    .from(quotations)
    .where(
      and(
        eq(quotations.rfqId, input.rfqId),
        input.cursor ? sql`(${quotations.createdAt}, ${quotations.id}) < (${input.cursor.at}, ${input.cursor.id})` : undefined,
      ),
    )
    .orderBy(desc(quotations.createdAt), desc(quotations.id))
    .limit(input.limit);
}

/**
 * Move a quotation between statuses: only from an allowed status, only for
 * its seller, and only while it is still valid. One conditional update, so a
 * double click or two tabs cannot apply it twice.
 */
export async function transition(input: { id: string; sellerUserId: string; from: QuoteStatus[]; to: QuoteStatus; at: Date }): Promise<QuotationRow | undefined> {
  const rows = await db
    .update(quotations)
    .set({ status: input.to, closedAt: input.at, updatedAt: input.at })
    .where(
      and(
        eq(quotations.id, input.id),
        eq(quotations.sellerUserId, input.sellerUserId),
        inArray(quotations.status, input.from),
        sql`${quotations.validUntil} > ${input.at}`,
      ),
    )
    .returning();
  return rows[0];
}

/** Close active quotations past their validity (the expiry sweep). Returns how many. */
export async function expireDue(now: Date, limit: number): Promise<number> {
  const result = await db.execute(sql`
    update ${quotations} set status = 'expired', closed_at = ${now}, updated_at = ${now}
    where id in (
      select id from ${quotations}
      where status = 'active' and valid_until <= ${now}
      order by valid_until
      limit ${limit}
      for update skip locked
    )
  `);
  return result.rowCount ?? 0;
}

/**
 * The buyer confirms an order (Day 12): active and still valid -> accepted,
 * for this buyer only, in the order's transaction. One conditional update,
 * so a revision or withdrawal racing with it cannot both succeed.
 */
export async function accept(tx: Tx, input: { id: string; buyerUserId: string; at: Date }): Promise<QuotationRow | undefined> {
  const rows = await tx
    .update(quotations)
    .set({ status: "accepted", closedAt: input.at, updatedAt: input.at })
    .where(
      and(
        eq(quotations.id, input.id),
        eq(quotations.buyerUserId, input.buyerUserId),
        eq(quotations.status, "active"),
        sql`${quotations.validUntil} > ${input.at}`,
      ),
    )
    .returning();
  return rows[0];
}

/**
 * Its order was cancelled before payment: accepted -> active again while it
 * is still valid (and the request has no other active quotation), otherwise
 * -> expired. Returns the new status, or undefined when it was not accepted.
 */
export async function release(tx: Tx, input: { id: string; at: Date }): Promise<"active" | "expired" | undefined> {
  const at = sql`${input.at.toISOString()}::timestamptz`;
  const reopen = sql`q.valid_until > ${at} and not exists (select 1 from ${quotations} o where o.rfq_id = q.rfq_id and o.status = 'active' and o.id <> q.id)`;
  const result = await tx.execute(sql`
    update ${quotations} q set
      status = case when ${reopen} then 'active'::quotation_status else 'expired'::quotation_status end,
      closed_at = case when ${reopen} then null::timestamptz else ${at} end,
      updated_at = ${at}
    where q.id = ${input.id}::uuid and q.status = 'accepted'
    returning q.status
  `);
  const row = result.rows[0] as { status?: string } | undefined;
  return row?.status === "active" || row?.status === "expired" ? row.status : undefined;
}

/** Its cash order was declined by the seller: accepted -> withdrawn (the seller does not stand by it any more). */
export async function withdrawAccepted(tx: Tx, input: { id: string; at: Date }): Promise<boolean> {
  const rows = await tx
    .update(quotations)
    .set({ status: "withdrawn", closedAt: input.at, updatedAt: input.at })
    .where(and(eq(quotations.id, input.id), eq(quotations.status, "accepted")))
    .returning({ id: quotations.id });
  return rows.length === 1;
}

/** True while the request has an accepted quotation (an order awaiting payment or paid). */
export async function hasAccepted(tx: Tx, rfqId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: quotations.id })
    .from(quotations)
    .where(and(eq(quotations.rfqId, rfqId), eq(quotations.status, "accepted")))
    .limit(1);
  return rows.length > 0;
}

/** Numbers of these quotations (for order lists). */
export async function findNumbers(ids: string[]): Promise<{ id: string; number: number }[]> {
  if (ids.length === 0) return [];
  return db.select({ id: quotations.id, number: quotations.number }).from(quotations).where(inArray(quotations.id, ids));
}
