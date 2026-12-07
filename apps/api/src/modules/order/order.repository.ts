import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "../../db/client";
import { orderEvents, orders, type OrderRow } from "../../db/schema";
import type { OrderStatus } from "../../schemas";

/** Repository layer: database queries only (the orders and order_events tables). No business rules. */

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}

export type NewOrder = Omit<typeof orders.$inferInsert, "id" | "number" | "paidAt" | "confirmedAt" | "cancelledAt" | "cancelledBy" | "cancelReason" | "createdAt" | "updatedAt"> & {
  status: OrderStatus;
  at: Date;
};

export async function findOrder(id: string, tx?: Tx): Promise<OrderRow | undefined> {
  const rows = await (tx ?? db).select().from(orders).where(eq(orders.id, id)).limit(1);
  return rows[0];
}

/** The buyer's order made with this form key (double submit), inside or outside a transaction. */
export async function findByKey(buyerUserId: string, orderKey: string, tx?: Tx): Promise<OrderRow | undefined> {
  const rows = await (tx ?? db)
    .select()
    .from(orders)
    .where(and(eq(orders.buyerUserId, buyerUserId), eq(orders.orderKey, orderKey)))
    .limit(1);
  return rows[0];
}

/** The live (not cancelled) order of a quotation, if any. */
export async function findLiveForQuotation(quotationId: string, tx?: Tx): Promise<OrderRow | undefined> {
  const rows = await (tx ?? db)
    .select()
    .from(orders)
    .where(and(eq(orders.quotationId, quotationId), sql`${orders.status} <> 'cancelled'`))
    .limit(1);
  return rows[0];
}

/** Undefined when the form key was already used (a twin submit raced in). */
export async function insertOrder(tx: Tx, values: NewOrder): Promise<OrderRow | undefined> {
  const { at, ...fields } = values;
  const rows = await tx
    .insert(orders)
    .values({ ...fields, createdAt: at, updatedAt: at })
    .onConflictDoNothing({ target: [orders.buyerUserId, orders.orderKey] })
    .returning();
  return rows[0];
}

export async function insertEvent(
  tx: Tx,
  input: {
    orderId: string;
    from: OrderStatus | null;
    to: OrderStatus;
    actor: "buyer" | "seller" | "admin" | "system";
    actorUserId: string | null;
    note?: string | null;
    internal?: boolean;
    at: Date;
  },
): Promise<void> {
  await tx.insert(orderEvents).values({
    orderId: input.orderId,
    fromStatus: input.from,
    toStatus: input.to,
    actor: input.actor,
    actorUserId: input.actorUserId,
    note: input.note ?? null,
    internal: input.internal ?? false,
    createdAt: input.at,
  });
}

/** Awaiting payment -> paid (only the payment webhook does this). The UPDATE locks the row until the transaction ends. */
export async function markPaid(tx: Tx, input: { id: string; at: Date }): Promise<OrderRow | undefined> {
  const rows = await tx
    .update(orders)
    .set({ status: "paid", paidAt: input.at, updatedAt: input.at })
    .where(and(eq(orders.id, input.id), eq(orders.status, "awaiting_payment")))
    .returning();
  return rows[0];
}

/** Read an order and lock its row until the transaction ends (status changes read, check, then update). */
export async function lockOrder(tx: Tx, id: string): Promise<OrderRow | undefined> {
  const rows = await tx.select().from(orders).where(eq(orders.id, id)).for("update").limit(1);
  return rows[0];
}

/** Placed -> confirmed (cash order, the seller confirms). Conditional on the status the caller checked. */
export async function confirm(tx: Tx, input: { id: string; at: Date }): Promise<OrderRow | undefined> {
  const rows = await tx
    .update(orders)
    .set({ status: "confirmed", confirmedAt: input.at, sellerRespondBy: null, updatedAt: input.at })
    .where(and(eq(orders.id, input.id), eq(orders.status, "placed")))
    .returning();
  return rows[0];
}

/** Fields a fulfilment step may set (Day 14). */
export type StepFields = Partial<
  Pick<OrderRow, "packedAt" | "shippedAt" | "courier" | "trackingNumber" | "deliveredAt" | "completeAfter" | "completedAt" | "completedBy" | "refusedAt" | "refuseReason">
>;

/** One fulfilment step: `from` -> `to`, setting its fields. Conditional on the status the caller checked (row locked). */
export async function advance(tx: Tx, input: { id: string; from: OrderStatus; to: OrderStatus; fields: StepFields; at: Date }): Promise<OrderRow | undefined> {
  const rows = await tx
    .update(orders)
    .set({ ...input.fields, status: input.to, updatedAt: input.at })
    .where(and(eq(orders.id, input.id), eq(orders.status, input.from)))
    .returning();
  return rows[0];
}

/** The buyer reports a problem: noted once, and auto-complete stops. The status does not change. */
export async function markProblem(tx: Tx, input: { id: string; note: string; at: Date }): Promise<OrderRow | undefined> {
  const rows = await tx
    .update(orders)
    .set({ problemReportedAt: input.at, problemNote: input.note, completeAfter: null, updatedAt: input.at })
    .where(and(eq(orders.id, input.id), sql`${orders.problemReportedAt} is null`))
    .returning();
  return rows[0];
}

/** Delivered orders past their auto-complete time with no problem -> completed, a batch at a time (SKIP LOCKED). */
export async function completeDue(tx: Tx, input: { now: Date; limit: number }): Promise<OrderRow[]> {
  const result = await tx.execute(sql`
    update ${orders} set status = 'completed', completed_at = ${input.now}, completed_by = 'system', complete_after = null, updated_at = ${input.now}
    where id in (
      select id from ${orders}
      where complete_after is not null and complete_after <= ${input.now} and status = 'delivered' and problem_reported_at is null
      order by complete_after
      limit ${input.limit}
      for update skip locked
    )
    returning id
  `);
  const ids = (result.rows as { id: string }[]).map((row) => row.id);
  if (ids.length === 0) return [];
  return tx.select().from(orders).where(inArray(orders.id, ids));
}

/** Any allowed status -> cancelled, recording who and why. Conditional on the status the caller checked. */
export async function cancel(tx: Tx, input: { id: string; from: OrderStatus; by: "buyer" | "seller" | "system" | "admin"; reason: string; at: Date }): Promise<OrderRow | undefined> {
  const rows = await tx
    .update(orders)
    .set({ status: "cancelled", cancelledAt: input.at, cancelledBy: input.by, cancelReason: input.reason, sellerRespondBy: null, updatedAt: input.at })
    .where(and(eq(orders.id, input.id), eq(orders.status, input.from)))
    .returning();
  return rows[0];
}

/** What the lapse sweep needs to release the quotation and tell both sides. */
export interface LapsedOrder {
  id: string;
  quotationId: string;
  number: number;
  buyerUserId: string;
  sellerUserId: string;
  buyerName: string;
  sellerCompanyName: string;
  totalAmount: number;
  deliveryDays: number;
}

/** Cash orders the seller did not answer in time -> cancelled, a batch at a time (SKIP LOCKED: safe with several API copies). */
export async function cancelUnanswered(tx: Tx, input: { now: Date; reason: string; limit: number }): Promise<LapsedOrder[]> {
  const result = await tx.execute(sql`
    update ${orders} set status = 'cancelled', cancelled_at = ${input.now}, cancelled_by = 'system', cancel_reason = ${input.reason},
      seller_respond_by = null, updated_at = ${input.now}
    where id in (
      select id from ${orders}
      where seller_respond_by is not null and seller_respond_by <= ${input.now} and status = 'placed'
      order by seller_respond_by
      limit ${input.limit}
      for update skip locked
    )
    returning id, quotation_id, number, buyer_user_id, seller_user_id, buyer_name, seller_company_name, total_amount, delivery_days
  `);
  type Raw = {
    id: string;
    quotation_id: string;
    number: number;
    buyer_user_id: string;
    seller_user_id: string;
    buyer_name: string;
    seller_company_name: string;
    total_amount: string | number;
    delivery_days: number;
  };
  return (result.rows as Raw[]).map((row) => ({
    id: row.id,
    quotationId: row.quotation_id,
    number: Number(row.number),
    buyerUserId: row.buyer_user_id,
    sellerUserId: row.seller_user_id,
    buyerName: row.buyer_name,
    sellerCompanyName: row.seller_company_name,
    totalAmount: Number(row.total_amount),
    deliveryDays: Number(row.delivery_days),
  }));
}

/** Unpaid orders past their time -> cancelled, a batch at a time. Safe with several API copies (SKIP LOCKED). */
export async function cancelDue(tx: Tx, input: { now: Date; reason: string; limit: number }): Promise<{ id: string; quotationId: string }[]> {
  const result = await tx.execute(sql`
    update ${orders} set status = 'cancelled', cancelled_at = ${input.now}, cancelled_by = 'system', cancel_reason = ${input.reason}, updated_at = ${input.now}
    where id in (
      select id from ${orders}
      where status = 'awaiting_payment' and payment_due_at <= ${input.now}
      order by payment_due_at
      limit ${input.limit}
      for update skip locked
    )
    returning id, quotation_id
  `);
  return (result.rows as { id: string; quotation_id: string }[]).map((row) => ({ id: row.id, quotationId: row.quotation_id }));
}

export interface ListCursor {
  at: Date;
  id: string;
}

/** One page of a buyer's or seller's orders, newest first (keyset; orders_buyer_created_idx / orders_seller_created_idx). */
export async function listFor(input: { side: "buyer" | "seller"; userId: string; cursor: ListCursor | null; limit: number }): Promise<OrderRow[]> {
  const owner = input.side === "buyer" ? orders.buyerUserId : orders.sellerUserId;
  return db
    .select()
    .from(orders)
    .where(and(eq(owner, input.userId), input.cursor ? sql`(${orders.createdAt}, ${orders.id}) < (${input.cursor.at}, ${input.cursor.id})` : undefined))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(input.limit);
}

/** The buyer's newest order (for the address on the next one). */
export async function latestForBuyer(buyerUserId: string): Promise<OrderRow | undefined> {
  const rows = await db.select().from(orders).where(eq(orders.buyerUserId, buyerUserId)).orderBy(desc(orders.createdAt), desc(orders.id)).limit(1);
  return rows[0];
}

export async function findMany(ids: string[]): Promise<OrderRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(orders).where(inArray(orders.id, ids));
}

/** Orders where the user is the buyer or the seller: all, and those not finished (orders_buyer/seller_created_idx). */
export async function countForUser(userId: string, openStatuses: OrderRow["status"][]): Promise<{ total: number; open: number }> {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      open: sql<number>`count(*) filter (where ${inArray(orders.status, openStatuses)})::int`,
    })
    .from(orders)
    .where(or(eq(orders.buyerUserId, userId), eq(orders.sellerUserId, userId)));
  return rows[0] ?? { total: 0, open: 0 };
}

// ---------------------------------------------------------------- admin "Orders" (29 Nov 2026)

export type AdminView = "all" | "attention" | "awaiting_seller" | "in_progress" | "completed" | "closed";
const IN_PROGRESS: OrderStatus[] = ["confirmed", "packed", "shipped", "delivered", "awaiting_payment", "paid"];
const CLOSED: OrderStatus[] = ["cancelled", "refused", "refunded"];

function viewWhere(view: AdminView) {
  switch (view) {
    case "attention":
      return sql`${orders.problemReportedAt} is not null and ${orders.problemResolvedAt} is null`;
    case "awaiting_seller":
      return eq(orders.status, "placed");
    case "in_progress":
      return inArray(orders.status, IN_PROGRESS);
    case "completed":
      return eq(orders.status, "completed");
    case "closed":
      return inArray(orders.status, CLOSED);
    default:
      return undefined;
  }
}

/** Every order, newest first (orders_created_idx), by view and search: an order number, or a LIKE pattern on buyer name or seller company. */
export async function listForAdmin(input: {
  view: AdminView;
  number?: number;
  pattern?: string;
  cursor: ListCursor | null;
  limit: number;
}): Promise<OrderRow[]> {
  return db
    .select()
    .from(orders)
    .where(
      and(
        viewWhere(input.view),
        input.number !== undefined || input.pattern
          ? or(
              input.number !== undefined ? eq(orders.number, input.number) : undefined,
              input.pattern ? ilike(orders.buyerName, input.pattern) : undefined,
              input.pattern ? ilike(orders.sellerCompanyName, input.pattern) : undefined,
            )
          : undefined,
        input.cursor ? sql`(${orders.createdAt}, ${orders.id}) < (${input.cursor.at}, ${input.cursor.id})` : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(input.limit);
}

export async function statsForAdmin(since: Date) {
  const rows = await db
    .select({
      total: sql<number>`count(*)::int`,
      awaitingSeller: sql<number>`count(*) filter (where ${orders.status} = 'placed')::int`,
      inProgress: sql<number>`count(*) filter (where ${inArray(orders.status, IN_PROGRESS)})::int`,
      openProblems: sql<number>`count(*) filter (where ${orders.problemReportedAt} is not null and ${orders.problemResolvedAt} is null)::int`,
      completed: sql<number>`count(*) filter (where ${orders.status} = 'completed')::int`,
      closed: sql<number>`count(*) filter (where ${inArray(orders.status, CLOSED)})::int`,
      // bigint sum as text, so no precision is lost on the way to JavaScript.
      completedValue: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} = 'completed'), 0)::text`,
      newThisWeek: sql<number>`count(*) filter (where ${orders.createdAt} >= ${since})::int`,
    })
    .from(orders);
  return rows[0]!;
}

/** The order's whole history, oldest first (order_events_order_idx). */
export async function findEvents(orderId: string) {
  return db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt), asc(orderEvents.id));
}

/** Close the problem report (row locked by the caller). `completeAfter`: restart auto-complete (a delivered order carrying on). */
export async function resolveProblem(
  tx: Tx,
  input: { id: string; by: string; note: string; at: Date; completeAfter?: Date | null },
): Promise<OrderRow | undefined> {
  const rows = await tx
    .update(orders)
    .set({
      problemResolvedAt: input.at,
      problemResolvedBy: input.by,
      problemResolution: input.note,
      ...(input.completeAfter !== undefined ? { completeAfter: input.completeAfter } : {}),
      updatedAt: input.at,
    })
    .where(and(eq(orders.id, input.id), sql`${orders.problemReportedAt} is not null and ${orders.problemResolvedAt} is null`))
    .returning();
  return rows[0];
}

// ---------------------------------------------------------------- seller sales summary (one seller's own orders)

/** Orders whose money has come in: delivered (cash on delivery: cash received) or completed. */
const RECEIVED: OrderStatus[] = ["delivered", "completed"];
/** Confirmed and on their way: money still to come. */
const ON_THE_WAY: OrderStatus[] = ["confirmed", "awaiting_payment", "paid", "packed", "shipped"];
const receivedAt = sql`coalesce(${orders.deliveredAt}, ${orders.completedAt})`;
/** The day it came in, in Oman time (UTC+4, no daylight saving). */
const receivedDay = sql<string>`to_char(${receivedAt} at time zone 'Asia/Muscat', 'YYYY-MM-DD')`;

/** Received money per Oman day for one seller and currency, in [from, to). Sums are bigint as text, so nothing is lost. */
export async function sellerReceivedByDay(input: { sellerUserId: string; currency: string; from: Date; to: Date }) {
  return db
    .select({
      day: receivedDay,
      orders: sql<number>`count(*)::int`,
      total: sql<string>`sum(${orders.totalAmount})::text`,
      vat: sql<string>`sum(${orders.vatAmount})::text`,
      fees: sql<string>`sum(${orders.platformFeeAmount})::text`,
      kept: sql<string>`sum(${orders.sellerAmount})::text`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.sellerUserId, input.sellerUserId),
        eq(orders.currency, input.currency),
        inArray(orders.status, RECEIVED),
        sql`${receivedAt} >= ${input.from}`,
        sql`${receivedAt} < ${input.to}`,
      ),
    )
    .groupBy(receivedDay)
    .orderBy(receivedDay);
}

/** The seller's unfinished orders now (any date): waiting to be confirmed, and on their way; open problems. */
export async function sellerOpenOrders(input: { sellerUserId: string; currency: string }) {
  const rows = await db
    .select({
      toConfirm: sql<number>`count(*) filter (where ${orders.status} = 'placed')::int`,
      toConfirmValue: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} = 'placed'), 0)::text`,
      onTheWay: sql<number>`count(*) filter (where ${inArray(orders.status, ON_THE_WAY)})::int`,
      onTheWayValue: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${inArray(orders.status, ON_THE_WAY)}), 0)::text`,
      openProblems: sql<number>`count(*) filter (where ${orders.problemReportedAt} is not null and ${orders.problemResolvedAt} is null)::int`,
    })
    .from(orders)
    .where(and(eq(orders.sellerUserId, input.sellerUserId), eq(orders.currency, input.currency)));
  return rows[0]!;
}

/** The seller's orders placed in [from, to), counted by how they stand now (orders_seller_created_idx). */
export async function sellerOutcomes(input: { sellerUserId: string; from: Date; to: Date }) {
  const rows = await db
    .select({
      placed: sql<number>`count(*)::int`,
      delivered: sql<number>`count(*) filter (where ${inArray(orders.status, RECEIVED)})::int`,
      cancelled: sql<number>`count(*) filter (where ${orders.status} = 'cancelled')::int`,
      refused: sql<number>`count(*) filter (where ${orders.status} = 'refused')::int`,
      refunded: sql<number>`count(*) filter (where ${orders.status} = 'refunded')::int`,
    })
    .from(orders)
    .where(and(eq(orders.sellerUserId, input.sellerUserId), sql`${orders.createdAt} >= ${input.from}`, sql`${orders.createdAt} < ${input.to}`));
  return rows[0]!;
}
