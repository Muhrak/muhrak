import {
  formatMoney,
  GCC_COUNTRY_NAMES,
  ORDER_LIMITS,
  type AdminCancelOrderInput,
  type AdminOrderDetail,
  type AdminOrderList,
  type AdminOrderListQuery,
  type AdminOrderNoteInput,
  type AdminOrderStats,
  type AdminResolveProblemInput,
  type ResolveOutcome,
  type DeliveryAddressInput,
  type GccCountry,
  type Order,
  type OrderCreateInput,
  type OrderListQuery,
  type OrderListResponse,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type SellerSalesRange,
  type SellerSalesSummary,
} from "../../schemas";
import type { OrderRow } from "../../db/schema";
import { env } from "../../config/env";
import { badRequest, conflict, notFound } from "../../shared/errors";
import { logger } from "../../shared/logger";
import { recordAudit } from "../audit";
import { confirmPassword, getAddressForOrder, getAdminContacts, getUsersByIds, isUserSuspended } from "../auth";
import { sendOrderUpdateEmail } from "../notification";
import { acceptQuoteForOrder, getQuoteForOrder, getQuoteReferences, releaseQuoteForOrder, withdrawQuoteForOrder } from "../quotation";
import { lockRfqForOrder } from "../rfq";
import * as repo from "./order.repository";

/**
 * Orders. Day 12 (22 Nov 2026): the buyer confirms a valid quotation.
 * Day 13 (29 Nov 2026, developer decision 28 Nov): the launch method is CASH
 * ON DELIVERY: the order starts "placed", the seller confirms or declines it
 * (48 h, then it lapses), the buyer pays the seller in cash when the parts
 * arrive ("Cash on delivery rules", docs/PLAN.md). Online payment through
 * the gateway (Day 12 foundation) is phase 2 and refused while
 * PAYMENT_PROVIDER=none.
 *
 * Rules:
 * - Only the quotation's own buyer can order it, only while it is active and
 *   still valid, and only one live order per quotation (unique index too).
 *   Confirming locks the request row, as sending a quotation does, so an
 *   order and a revised quotation happen one after the other.
 * - Amounts are copied from the quotation on the server. Cash orders carry
 *   no commission (developer decision, 29 Nov 2026: none for now, maybe
 *   later); online orders (phase 2) take PLATFORM_FEE_BP of the items
 *   subtotal (half up) from the seller's share. The client never sends an
 *   amount.
 * - The same form key returns the first order (double submit).
 * - Status changes follow ORDER_TRANSITIONS only, as conditional updates,
 *   each with a row in order_events (append-only).
 * - Only the payment webhook marks an order paid (markOrderPaid, called by
 *   the payment module in its transaction).
 * - The seller sees the delivery address only once they confirm a cash
 *   order (or an online order is paid).
 * - Orders are never deleted.
 */

const NOT_FOUND = "Order not found";
const QUOTE_NOT_FOUND = "Quotation not found";
const HOUR_MS = 3_600_000;

/** The one place that says which status changes are allowed, and who may make them. */
export const ORDER_TRANSITIONS = {
  // Cash on delivery (Day 13).
  /** The seller accepts a cash order. */
  confirm: { by: "seller", from: ["placed"], to: "confirmed" },
  /** The seller turns a cash order down, with a reason (its quotation is withdrawn). */
  decline: { by: "seller", from: ["placed"], to: "cancelled" },
  /** The seller did not answer in time (the sweep; the quotation is valid again). */
  lapse: { by: "system", from: ["placed"], to: "cancelled" },
  /** The buyer cancels: an online order before paying, a cash order before it ships. */
  cancel: { by: "buyer", from: ["awaiting_payment", "placed", "confirmed", "packed"], to: "cancelled" },
  // Online payment (phase 2).
  /** The gateway's signed webhook confirmed the payment (markOrderPaid). */
  pay: { by: "system", from: ["awaiting_payment"], to: "paid" },
  /** The time to pay ended (the unpaid-order sweep). */
  expire: { by: "system", from: ["awaiting_payment"], to: "cancelled" },
  // Fulfilment (Day 14).
  pack: { by: "seller", from: ["paid", "confirmed"], to: "packed" },
  /** The seller may ship straight after confirming (packing is optional). */
  ship: { by: "seller", from: ["paid", "confirmed", "packed"], to: "shipped" },
  /** Cash: the seller delivered and received the cash. */
  deliver: { by: "seller", from: ["shipped"], to: "delivered" },
  /** Cash: the buyer refused the parts at the door. */
  refuse: { by: "seller", from: ["shipped"], to: "refused" },
  /** The buyer confirms they received the parts. */
  receive: { by: "buyer", from: ["delivered"], to: "completed" },
  /** No problem reported within the auto-complete time (the sweep). */
  complete: { by: "system", from: ["delivered"], to: "completed" },
  /** Online refunds (phase 2). */
  refund: { by: "admin", from: ["paid", "packed", "shipped", "delivered"], to: "refunded" },
  // Admin "Orders" (29 Nov 2026).
  /**
   * Muhrak cancels a running order (e.g. a suspended seller). A delivered
   * order only while its problem report is open; never a paid online order
   * (that needs a refund, phase 2).
   */
  adminCancel: { by: "admin", from: ["awaiting_payment", "placed", "confirmed", "packed", "shipped", "delivered"], to: "cancelled" },
  /** Muhrak closes a problem report on a delivered order in the seller's favour. */
  adminComplete: { by: "admin", from: ["delivered"], to: "completed" },
} as const satisfies Record<string, { by: "buyer" | "seller" | "admin" | "system"; from: readonly OrderStatus[]; to: OrderStatus }>;

export const CANCEL_REASONS = {
  buyer: "Cancelled by the buyer",
  expired: `Not paid within ${ORDER_LIMITS.paymentHours} hours`,
  unanswered: `The seller did not confirm within ${ORDER_LIMITS.sellerConfirmHours} hours`,
} as const;

const allowedFrom = (transition: { from: readonly OrderStatus[] }, status: OrderStatus) => transition.from.includes(status);

// ---------------------------------------------------------------- amounts

/** Muhrak's fee in whole baisa: feeBp of the items subtotal, rounded half up. BigInt, so nothing loses precision. */
export function computePlatformFee(subtotalAmount: number, feeBp: number): number {
  if (!Number.isSafeInteger(subtotalAmount) || subtotalAmount <= 0) throw new Error("Subtotal must be a positive whole amount");
  if (!Number.isInteger(feeBp) || feeBp < 0 || feeBp > 3000) throw new Error("Fee rate out of range");
  return Number((BigInt(subtotalAmount) * BigInt(feeBp) + 5000n) / 10000n);
}

// ---------------------------------------------------------------- payment summary (set by the payment module)

export type PaymentSummary = { status: PaymentStatus; updatedAt: Date };
type PaymentSummaryLookup = (orderIds: string[]) => Promise<Map<string, PaymentSummary>>;

/**
 * The payment module depends on this one (it marks orders paid), so this
 * module cannot import it back. It registers how to read the latest payment
 * of each order instead (payment/index.ts).
 */
let paymentSummaries: PaymentSummaryLookup = async () => new Map();

export function setPaymentSummaryLookup(lookup: PaymentSummaryLookup): void {
  paymentSummaries = lookup;
}

// ---------------------------------------------------------------- mapping

export function reference(number: number): string {
  return `OR-${number}`;
}

export type OrderSide = "buyer" | "seller";
/** Who reads an order: one of its sides, or an admin (sees everything). */
type OrderReader = OrderSide | "admin";

const countryName = (code: string) => GCC_COUNTRY_NAMES[code as GccCountry] ?? code;
const money = (amountMinor: number) => ({ amountMinor, currency: "OMR" as const });
const iso = (date: Date | null) => date?.toISOString() ?? null;

/** The seller sees where to deliver only once they confirm a cash order (or an online order is paid). */
function deliveryVisible(row: OrderRow, side: OrderReader): boolean {
  return side !== "seller" || row.paidAt !== null || row.confirmedAt !== null;
}

async function toOrders(rows: OrderRow[], side: OrderReader): Promise<Order[]> {
  const [quotes, payments] = await Promise.all([getQuoteReferences(rows.map((row) => row.quotationId)), paymentSummaries(rows.map((row) => row.id))]);
  return rows.map((row) => {
    const payment = payments.get(row.id);
    return {
      id: row.id,
      reference: reference(row.number),
      status: row.status,
      paymentMethod: row.paymentMethod as PaymentMethod,
      quotationId: row.quotationId,
      quotationReference: quotes.get(row.quotationId) ?? "",
      rfqId: row.rfqId,
      seller: { id: row.sellerUserId, companyName: row.sellerCompanyName },
      buyer: { name: row.buyerName },
      subtotal: money(row.subtotalAmount),
      shipping: money(row.shippingAmount),
      vatRateBp: row.vatRateBp,
      vat: money(row.vatAmount),
      total: money(row.totalAmount),
      sellerAmount: side !== "buyer" ? money(row.sellerAmount) : null,
      platformFee: side !== "buyer" ? money(row.platformFeeAmount) : null,
      deliveryDays: row.deliveryDays,
      delivery: deliveryVisible(row, side)
        ? {
            recipientName: row.recipientName,
            phone: row.recipientPhone,
            addressLine: row.addressLine,
            notes: row.deliveryNotes,
            city: row.deliveryCity,
            countryName: countryName(row.deliveryCountry),
          }
        : null,
      paymentDueAt: row.status === "awaiting_payment" ? iso(row.paymentDueAt) : null,
      sellerRespondBy: row.status === "placed" ? iso(row.sellerRespondBy) : null,
      confirmedAt: iso(row.confirmedAt),
      packedAt: iso(row.packedAt),
      shippedAt: iso(row.shippedAt),
      courier: row.courier,
      trackingNumber: row.trackingNumber,
      deliveredAt: iso(row.deliveredAt),
      completeAfter: row.status === "delivered" ? iso(row.completeAfter) : null,
      completedAt: iso(row.completedAt),
      completedBy: (row.completedBy as "buyer" | "system" | "admin" | null) ?? null,
      refusedAt: iso(row.refusedAt),
      refuseReason: row.refuseReason,
      problemReportedAt: iso(row.problemReportedAt),
      problemNote: row.problemNote,
      problemResolvedAt: iso(row.problemResolvedAt),
      problemResolution: row.problemResolution,
      payment: payment ? { status: payment.status, updatedAt: payment.updatedAt.toISOString() } : null,
      paidAt: iso(row.paidAt),
      cancelledAt: iso(row.cancelledAt),
      cancelledBy: (row.cancelledBy as "buyer" | "seller" | "system" | "admin" | null) ?? null,
      cancelReason: row.cancelReason,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

async function one(row: OrderRow, side: OrderReader): Promise<Order> {
  const [order] = await toOrders([row], side);
  if (!order) throw new Error("Order mapping failed");
  return order;
}

// ---------------------------------------------------------------- emails (cash orders, Day 13)

type OrderNews =
  | "placed"
  | "confirmed"
  | "declined"
  | "cancelled"
  | "lapsed"
  | "shipped"
  | "delivered"
  | "refused"
  | "completed"
  | "problem"
  | "admin_cancelled"
  | "resolved";
type NewsOrder = Pick<OrderRow, "id" | "number" | "buyerUserId" | "sellerUserId" | "buyerName" | "sellerCompanyName" | "totalAmount" | "deliveryDays"> & {
  sellerRespondBy?: Date | null;
  cancelReason?: string | null;
  courier?: string | null;
  trackingNumber?: string | null;
  refuseReason?: string | null;
  problemNote?: string | null;
  problemResolution?: string | null;
};

/** The extra line an email carries: the decline reason, the courier and tracking, the refusal or the problem. */
function newsDetail(order: NewsOrder, kind: OrderNews): string | null {
  switch (kind) {
    case "declined":
      return order.cancelReason ?? null;
    case "shipped":
      return [order.courier, order.trackingNumber ? `tracking ${order.trackingNumber}` : null].filter(Boolean).join(", ") || null;
    case "refused":
      return order.refuseReason ?? null;
    case "problem":
      return order.problemNote ?? null;
    case "admin_cancelled":
      return order.cancelReason ?? null;
    case "resolved":
      return order.problemResolution ?? null;
    default:
      return null;
  }
}

const respondByFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Muscat" });

/**
 * Queue the email about a cash order for one side, in the transaction that
 * makes the change (no email without the change; the dedupe key stops a
 * second one). An account that no longer exists gets nothing.
 */
async function notifyOrder(tx: repo.Tx, order: NewsOrder, kind: OrderNews, side: OrderSide): Promise<void> {
  const userId = side === "buyer" ? order.buyerUserId : order.sellerUserId;
  const user = (await getUsersByIds([userId])).find((candidate) => candidate.id === userId && candidate.role === side);
  if (!user) {
    logger.warn({ orderId: order.id, kind, side }, "Order email skipped: account not found");
    return;
  }
  await sendOrderUpdateEmail(
    {
      to: user.email,
      side,
      kind,
      fullName: user.fullName,
      orderId: order.id,
      orderReference: reference(order.number),
      counterpartName: side === "buyer" ? order.sellerCompanyName : order.buyerName,
      total: formatMoney(money(order.totalAmount)),
      deliveryDays: order.deliveryDays,
      respondBy: order.sellerRespondBy ? `${respondByFormat.format(order.sellerRespondBy)} (Oman time)` : null,
      reason: newsDetail(order, kind),
    },
    tx,
  );
}

/** A reported problem: every admin is told too (Muhrak follows up; Day 15 admin pages). */
async function notifyAdmins(tx: repo.Tx, order: NewsOrder): Promise<void> {
  const admins = await getAdminContacts();
  for (const admin of admins) {
    await sendOrderUpdateEmail(
      {
        to: admin.email,
        side: "admin",
        kind: "problem",
        fullName: admin.fullName,
        orderId: order.id,
        orderReference: reference(order.number),
        counterpartName: `${order.buyerName} (buyer) and ${order.sellerCompanyName} (seller)`,
        total: formatMoney(money(order.totalAmount)),
        deliveryDays: order.deliveryDays,
        respondBy: null,
        reason: order.problemNote ?? null,
      },
      tx,
    );
  }
  if (admins.length === 0) logger.warn({ orderId: order.id }, "Problem reported but there is no admin account to alert");
}

// ---------------------------------------------------------------- buyer: confirm an order

/** Thrown inside the order transaction to undo it (the form key was used for another quotation). */
class KeyRace extends Error {}

export async function createOrder(buyerUserId: string, input: OrderCreateInput, now = new Date()): Promise<{ order: Order; created: boolean }> {
  // Same form sent again (double click, retry after a lost answer): the first order.
  const repeat = await repo.findByKey(buyerUserId, input.orderKey);
  if (repeat) return { order: await sameForm(repeat, input), created: false };

  const quote = await getQuoteForOrder(input.quotationId, now);
  if (!quote || quote.buyerUserId !== buyerUserId) throw notFound(QUOTE_NOT_FOUND);
  if (quote.status !== "active") {
    // Day 17: a twin of this submit (double click) may have just placed the order and accepted the quotation.
    const twin = await repo.findByKey(buyerUserId, input.orderKey);
    if (twin) return { order: await sameForm(twin, input), created: false };
    throw conflict(await notOrderableMessage(quote.status, quote.id));
  }
  // A suspended seller's quotation cannot be ordered (Day 17): they could not confirm or deliver it.
  if (await isUserSuspended(quote.sellerUserId)) throw conflict("This seller is not available on Muhrak right now, so their quotation cannot be confirmed.");

  const [buyer] = (await getUsersByIds([buyerUserId])).filter((user) => user.role === "buyer");
  if (!buyer) throw notFound(QUOTE_NOT_FOUND);

  // One of the buyer's own saved addresses (10 Dec 2026); another buyer's id finds nothing.
  const address = await getAddressForOrder(buyerUserId, input.addressId);
  if (!address) throw badRequest("Choose one of your saved delivery addresses.");
  if (address.status === "phone_not_verified") throw badRequest("Verify the mobile number of this address first. You can do it from the address card.");
  const delivery = address.delivery;

  // Online payment is phase 2: refused while no gateway is switched on.
  const cash = input.paymentMethod === "cash_on_delivery";
  if (!cash && env.PAYMENT_PROVIDER === "none") throw conflict("Online payment is not available yet. Choose cash on delivery.");

  // No commission on cash orders for now (developer decision, 29 Nov 2026).
  const feeBp = cash ? 0 : env.PLATFORM_FEE_BP;
  const platformFee = computePlatformFee(quote.subtotalAmount, feeBp);
  const firstStatus: OrderStatus = cash ? "placed" : "awaiting_payment";

  let result: { row: OrderRow; created: boolean } | undefined;
  try {
    result = await repo.inTransaction(async (tx) => {
      // Locks the request row: a quotation being revised at the same moment waits for this (or this for it).
      const rfqStatus = await lockRfqForOrder(tx, { rfqId: quote.rfqId, buyerUserId });
      if (rfqStatus === undefined) throw notFound(QUOTE_NOT_FOUND);

      // A twin of this submit finished while we waited for the lock: return it, change nothing
      // (checked before the request's status, which the twin may just have changed).
      const twin = await repo.findByKey(buyerUserId, input.orderKey, tx);
      if (twin && twin.quotationId !== quote.id) throw new KeyRace();
      if (twin) return { row: twin, created: false };
      if (rfqStatus !== "quoted") throw conflict("This request is closed, so its quotation can no longer be confirmed.");

      // Active and still valid -> accepted, in this transaction (fails if it was just revised, withdrawn or expired).
      if (!(await acceptQuoteForOrder(tx, { quotationId: quote.id, buyerUserId, at: now }))) return undefined;

      const row = await repo.insertOrder(tx, {
        buyerUserId,
        sellerUserId: quote.sellerUserId,
        rfqId: quote.rfqId,
        quotationId: quote.id,
        orderKey: input.orderKey,
        status: firstStatus,
        paymentMethod: input.paymentMethod,
        currency: quote.currency,
        subtotalAmount: quote.subtotalAmount,
        shippingAmount: quote.shippingAmount,
        vatRateBp: quote.vatRateBp,
        vatAmount: quote.vatAmount,
        totalAmount: quote.totalAmount,
        platformFeeBp: feeBp,
        platformFeeAmount: platformFee,
        sellerAmount: quote.totalAmount - platformFee,
        deliveryDays: quote.deliveryDays,
        sellerCompanyName: quote.sellerCompanyName,
        buyerName: buyer.fullName,
        recipientName: delivery.recipientName,
        recipientPhone: delivery.phone,
        addressLine: delivery.addressLine,
        deliveryNotes: delivery.notes,
        deliveryCity: quote.deliveryCity,
        deliveryCountry: quote.deliveryCountry,
        paymentDueAt: cash ? null : new Date(now.getTime() + ORDER_LIMITS.paymentHours * HOUR_MS),
        sellerRespondBy: cash ? new Date(now.getTime() + ORDER_LIMITS.sellerConfirmHours * HOUR_MS) : null,
        at: now,
      });
      if (!row) throw new KeyRace();
      await repo.insertEvent(tx, { orderId: row.id, from: null, to: firstStatus, actor: "buyer", actorUserId: buyerUserId, at: now });
      if (cash) await notifyOrder(tx, row, "placed", "seller");
      return { row, created: true };
    });
  } catch (error) {
    if (!(error instanceof KeyRace)) throw error;
    const raced = await repo.findByKey(buyerUserId, input.orderKey);
    if (raced) return { order: await sameForm(raced, input), created: false };
    throw error;
  }

  if (!result) {
    const latest = await getQuoteForOrder(quote.id, now);
    throw conflict(latest && latest.status !== "active" ? await notOrderableMessage(latest.status, quote.id) : "This quotation was just changed. Reload to see its current state.");
  }
  if (!result.created) return { order: await sameForm(result.row, input), created: false };

  logger.info({ orderId: result.row.id, quoteId: quote.id, paymentMethod: input.paymentMethod }, "Order placed");
  return { order: await one(result.row, "buyer"), created: true };
}

/** A form key reused for a different quotation is a client bug or tampering, not a repeat. */
async function sameForm(row: OrderRow, input: OrderCreateInput): Promise<Order> {
  if (row.quotationId !== input.quotationId) throw badRequest("This form was already used for another order. Reload the page and try again.");
  return one(row, "buyer");
}

async function notOrderableMessage(status: string, quotationId: string): Promise<string> {
  switch (status) {
    case "accepted": {
      const live = await repo.findLiveForQuotation(quotationId);
      return live ? `You already confirmed this quotation as order ${reference(live.number)}. Open it from Orders.` : "This quotation was already confirmed.";
    }
    case "expired":
      return "This quotation has expired. Ask the seller in chat for a new one.";
    case "withdrawn":
      return "The seller withdrew this quotation. Ask the seller in chat for a new one.";
    case "superseded":
      return "The seller sent a newer quotation. Confirm the newest one instead.";
    default:
      return "This quotation can no longer be confirmed.";
  }
}

// ---------------------------------------------------------------- status changes (buyer and seller)

/**
 * Lock the order, check it belongs to this user and that `transition` is
 * allowed from its current status, then apply `change` in the same
 * transaction. `changed: false` returns the current row when the change
 * does not apply (the caller words the answer).
 */
async function changeStatus(
  side: OrderSide,
  userId: string,
  id: string,
  transition: { from: readonly OrderStatus[] },
  change: (tx: repo.Tx, row: OrderRow) => Promise<OrderRow | undefined>,
): Promise<{ row: OrderRow; changed: boolean }> {
  const result = await repo.inTransaction(async (tx) => {
    const row = await repo.lockOrder(tx, id);
    if (!row || ownerOf(row, side) !== userId) return undefined;
    if (!allowedFrom(transition, row.status)) return { row, changed: false };
    const updated = await change(tx, row);
    if (!updated) throw new Error("Order changed while locked");
    return { row: updated, changed: true };
  });
  if (!result) throw notFound(NOT_FOUND);
  return result;
}

/** The buyer cancels: an online order before paying, a cash order before it ships. Its quotation is valid again. */
export async function cancelOrder(buyerUserId: string, id: string, now = new Date()): Promise<Order> {
  const t = ORDER_TRANSITIONS.cancel;
  const { row, changed } = await changeStatus("buyer", buyerUserId, id, t, async (tx, current) => {
    const cancelled = await repo.cancel(tx, { id, from: current.status, by: "buyer", reason: CANCEL_REASONS.buyer, at: now });
    if (!cancelled) return undefined;
    await releaseQuoteForOrder(tx, { quotationId: cancelled.quotationId, at: now });
    await repo.insertEvent(tx, { orderId: id, from: current.status, to: t.to, actor: "buyer", actorUserId: buyerUserId, at: now });
    if (cancelled.paymentMethod === "cash_on_delivery") await notifyOrder(tx, cancelled, "cancelled", "seller");
    return cancelled;
  });
  if (!changed) {
    if (row.status === "cancelled" && row.cancelledBy === "buyer") return one(row, "buyer"); // double click: same answer
    throw conflict(cannotCancelMessage(row));
  }
  logger.info({ orderId: id }, "Order cancelled by the buyer");
  return one(row, "buyer");
}

function cannotCancelMessage(row: OrderRow): string {
  switch (row.status) {
    case "cancelled":
      return row.cancelledBy === "seller" ? "The seller already declined this order." : "This order is already cancelled.";
    case "shipped":
      return "This order has already shipped, so it can no longer be cancelled.";
    case "paid":
      return "This order is already paid, so it cannot be cancelled here.";
    default:
      return "This order can no longer be cancelled.";
  }
}

/** The seller accepts a placed cash order. From now on they see the delivery address. */
export async function confirmOrder(sellerUserId: string, id: string, now = new Date()): Promise<Order> {
  const t = ORDER_TRANSITIONS.confirm;
  const { row, changed } = await changeStatus("seller", sellerUserId, id, t, async (tx) => {
    const confirmed = await repo.confirm(tx, { id, at: now });
    if (!confirmed) return undefined;
    await repo.insertEvent(tx, { orderId: id, from: "placed", to: t.to, actor: "seller", actorUserId: sellerUserId, at: now });
    await notifyOrder(tx, confirmed, "confirmed", "buyer");
    return confirmed;
  });
  if (!changed) {
    if (row.confirmedAt !== null && row.status !== "cancelled") return one(row, "seller"); // already confirmed (double click)
    throw conflict(sellerCannotAnswerMessage(row));
  }
  logger.info({ orderId: id }, "Cash order confirmed by the seller");
  return one(row, "seller");
}

/** The seller turns a placed cash order down, saying why. Its quotation is withdrawn, so the buyer cannot simply order it again. */
export async function declineOrder(sellerUserId: string, id: string, reason: string, now = new Date()): Promise<Order> {
  const t = ORDER_TRANSITIONS.decline;
  const { row, changed } = await changeStatus("seller", sellerUserId, id, t, async (tx, current) => {
    const cancelled = await repo.cancel(tx, { id, from: current.status, by: "seller", reason, at: now });
    if (!cancelled) return undefined;
    await withdrawQuoteForOrder(tx, { quotationId: cancelled.quotationId, at: now });
    await repo.insertEvent(tx, { orderId: id, from: current.status, to: t.to, actor: "seller", actorUserId: sellerUserId, note: reason, at: now });
    await notifyOrder(tx, cancelled, "declined", "buyer");
    return cancelled;
  });
  if (!changed) {
    if (row.status === "cancelled" && row.cancelledBy === "seller") return one(row, "seller"); // double click
    throw conflict(sellerCannotAnswerMessage(row));
  }
  logger.info({ orderId: id }, "Cash order declined by the seller");
  return one(row, "seller");
}

function sellerCannotAnswerMessage(row: OrderRow): string {
  if (row.status === "cancelled") {
    if (row.cancelledBy === "buyer") return "The buyer cancelled this order.";
    if (row.cancelledBy === "system") return "This order was cancelled because it was not confirmed in time.";
    return "This order is already cancelled.";
  }
  if (row.paymentMethod !== "cash_on_delivery") return "This order is paid online; there is nothing to confirm.";
  return "This order was already answered. Reload to see its current state.";
}

// ---------------------------------------------------------------- fulfilment (Day 14)

const DAY_MS = 86_400_000;

/**
 * One seller step: lock the order, check the transition, apply it with its
 * fields, log the event and queue the email, all in one transaction. A
 * repeated click on a step already done answers with the order unchanged.
 */
async function sellerStep(
  sellerUserId: string,
  id: string,
  t: { from: readonly OrderStatus[]; to: OrderStatus },
  fields: (current: OrderRow) => repo.StepFields,
  news: { kind: OrderNews; note?: string | null } | null,
  now: Date,
): Promise<Order> {
  const { row, changed } = await changeStatus("seller", sellerUserId, id, t, async (tx, current) => {
    if (current.paymentMethod !== "cash_on_delivery" && t.to === "delivered") return undefined;
    const updated = await repo.advance(tx, { id, from: current.status, to: t.to, fields: fields(current), at: now });
    if (!updated) return undefined;
    await repo.insertEvent(tx, { orderId: id, from: current.status, to: t.to, actor: "seller", actorUserId: sellerUserId, note: news?.note ?? null, at: now });
    if (news) await notifyOrder(tx, updated, news.kind, "buyer");
    return updated;
  });
  if (!changed) {
    if (row.status === t.to) return one(row, "seller"); // double click
    throw conflict(stepRefusedMessage(row, t.to));
  }
  logger.info({ orderId: id, to: t.to }, "Order step by the seller");
  return one(row, "seller");
}

function stepRefusedMessage(row: OrderRow, to: OrderStatus): string {
  if (row.status === "cancelled") return row.cancelledBy === "buyer" ? "The buyer cancelled this order." : "This order is cancelled.";
  if (row.status === "placed") return "Confirm the order first.";
  if (to === "packed" || to === "shipped") return row.status === "shipped" ? "This order has already shipped." : "This order is past that step.";
  if (to === "delivered" || to === "refused") return row.status === "shipped" ? "This order was just changed. Reload to see it." : "Mark the order as shipped first.";
  return "This step is not possible now. Reload to see the order.";
}

/** Seller: the parts are packed. */
export function packOrder(sellerUserId: string, id: string, now = new Date()): Promise<Order> {
  return sellerStep(sellerUserId, id, ORDER_TRANSITIONS.pack, () => ({ packedAt: now }), null, now);
}

/** Seller: the parts are on their way (courier and tracking number optional). The buyer is emailed. */
export function shipOrder(sellerUserId: string, id: string, input: { courier: string | null; trackingNumber: string | null }, now = new Date()): Promise<Order> {
  return sellerStep(
    sellerUserId,
    id,
    ORDER_TRANSITIONS.ship,
    () => ({ shippedAt: now, courier: input.courier, trackingNumber: input.trackingNumber }),
    { kind: "shipped" },
    now,
  );
}

/**
 * Seller (cash orders): delivered and the cash received. The order completes
 * by itself after ORDER_LIMITS.autoCompleteDays unless the buyer reports a
 * problem first; the buyer is emailed to confirm or report.
 */
export function deliverOrder(sellerUserId: string, id: string, now = new Date()): Promise<Order> {
  return sellerStep(
    sellerUserId,
    id,
    ORDER_TRANSITIONS.deliver,
    (current) => ({ deliveredAt: now, completeAfter: current.problemReportedAt ? null : new Date(now.getTime() + ORDER_LIMITS.autoCompleteDays * DAY_MS) }),
    { kind: "delivered", note: "Delivered and cash received" },
    now,
  );
}

/** Seller (cash orders): the buyer refused the parts at the door. The buyer is emailed. */
export function refuseOrder(sellerUserId: string, id: string, reason: string, now = new Date()): Promise<Order> {
  return sellerStep(sellerUserId, id, ORDER_TRANSITIONS.refuse, () => ({ refusedAt: now, refuseReason: reason }), { kind: "refused", note: reason }, now);
}

/** Buyer: received the parts. The order is complete; the seller is emailed. */
export async function receiveOrder(buyerUserId: string, id: string, now = new Date()): Promise<Order> {
  const t = ORDER_TRANSITIONS.receive;
  const { row, changed } = await changeStatus("buyer", buyerUserId, id, t, async (tx, current) => {
    // An open problem report is closed by Muhrak (resolveProblem), not by the buyer.
    if (problemOpen(current)) throw conflict("Muhrak is looking into the problem you reported and will close it with you.");
    const updated = await repo.advance(tx, { id, from: current.status, to: t.to, fields: { completedAt: now, completedBy: "buyer", completeAfter: null }, at: now });
    if (!updated) return undefined;
    await repo.insertEvent(tx, { orderId: id, from: current.status, to: t.to, actor: "buyer", actorUserId: buyerUserId, note: "Received", at: now });
    await notifyOrder(tx, updated, "completed", "seller");
    return updated;
  });
  if (!changed) {
    if (row.status === "completed") return one(row, "buyer"); // double click, or it completed by itself
    throw conflict(row.status === "shipped" ? "The seller has not marked this order delivered yet." : "This order cannot be confirmed now.");
  }
  logger.info({ orderId: id }, "Order received by the buyer");
  return one(row, "buyer");
}

/**
 * Buyer: something is wrong (not arrived, wrong or damaged part). Allowed
 * once, while shipped or delivered. Stops auto-complete; the seller and
 * every admin are emailed (Muhrak follows up).
 */
export async function reportProblem(buyerUserId: string, id: string, note: string, now = new Date()): Promise<Order> {
  const result = await repo.inTransaction(async (tx) => {
    const current = await repo.lockOrder(tx, id);
    if (!current || current.buyerUserId !== buyerUserId) return undefined;
    if (current.problemReportedAt) return { row: current, changed: false };
    if (current.status !== "shipped" && current.status !== "delivered") return { row: current, changed: false };
    const updated = await repo.markProblem(tx, { id, note, at: now });
    if (!updated) throw new Error("Order changed while locked");
    await repo.insertEvent(tx, { orderId: id, from: current.status, to: current.status, actor: "buyer", actorUserId: buyerUserId, note: `Problem reported: ${note}`, at: now });
    await notifyOrder(tx, updated, "problem", "seller");
    await notifyAdmins(tx, updated);
    return { row: updated, changed: true };
  });
  if (!result) throw notFound(NOT_FOUND);
  if (!result.changed) {
    if (result.row.problemReportedAt) return one(result.row, "buyer"); // already reported: same answer
    throw conflict(result.row.status === "completed" ? "This order is complete. Contact Muhrak if something is wrong." : "A problem can be reported once the order has shipped.");
  }
  logger.warn({ orderId: id }, "Problem reported on an order");
  return one(result.row, "buyer");
}

/** Delivered orders with no problem reported after the auto-complete time: completed, the seller emailed. Safe with several API copies. */
export async function completeDueOrders(now = new Date()): Promise<number> {
  const t = ORDER_TRANSITIONS.complete;
  let total = 0;
  for (;;) {
    const count = await repo.inTransaction(async (tx) => {
      const done = await repo.completeDue(tx, { now, limit: 100 });
      for (const order of done) {
        await repo.insertEvent(tx, { orderId: order.id, from: t.from[0], to: t.to, actor: "system", actorUserId: null, note: "Completed automatically", at: now });
        await notifyOrder(tx, order, "completed", "seller");
      }
      return done.length;
    });
    total += count;
    if (count < 100) return total;
  }
}

// ---------------------------------------------------------------- reading (buyer and seller)

function ownerOf(row: OrderRow, side: OrderSide): string {
  return side === "buyer" ? row.buyerUserId : row.sellerUserId;
}

export async function getOrder(side: OrderSide, userId: string, id: string): Promise<Order> {
  const row = await repo.findOrder(id);
  if (!row || ownerOf(row, side) !== userId) throw notFound(NOT_FOUND);
  return one(row, side);
}

export async function listOrders(side: OrderSide, userId: string, query: OrderListQuery): Promise<OrderListResponse> {
  const rows = await repo.listFor({ side, userId, cursor: decodeCursor(query.cursor), limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return { items: await toOrders(page, side), nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null };
}

/** The buyer's last delivery address, to fill in the next order. */
export async function getLastDelivery(buyerUserId: string): Promise<DeliveryAddressInput | null> {
  const row = await repo.latestForBuyer(buyerUserId);
  if (!row) return null;
  return { recipientName: row.recipientName, phone: row.recipientPhone, addressLine: row.addressLine, notes: row.deliveryNotes };
}

// ---------------------------------------------------------------- for the payment module

export type OrderTx = repo.Tx;

export interface OrderForPayment {
  id: string;
  reference: string;
  buyerUserId: string;
  sellerUserId: string;
  status: OrderStatus;
  currency: "OMR";
  totalAmount: number;
  platformFeeAmount: number;
  sellerAmount: number;
  paymentMethod: PaymentMethod;
  /** Online orders only. */
  paymentDueAt: Date | null;
}

function forPayment(row: OrderRow): OrderForPayment {
  return {
    id: row.id,
    reference: reference(row.number),
    buyerUserId: row.buyerUserId,
    sellerUserId: row.sellerUserId,
    status: row.status,
    currency: "OMR",
    totalAmount: row.totalAmount,
    platformFeeAmount: row.platformFeeAmount,
    sellerAmount: row.sellerAmount,
    paymentMethod: row.paymentMethod as PaymentMethod,
    paymentDueAt: row.paymentDueAt,
  };
}

export async function getOrderForPayment(id: string): Promise<OrderForPayment | undefined> {
  const row = await repo.findOrder(id);
  return row ? forPayment(row) : undefined;
}

/**
 * ORDER_TRANSITIONS.pay, in the payment webhook's transaction: awaiting
 * payment -> paid. Returns the order when it was marked now; undefined when
 * it is not awaiting payment (cancelled, or already paid by another payment).
 */
export async function markOrderPaid(tx: repo.Tx, input: { orderId: string; at: Date }): Promise<OrderForPayment | undefined> {
  const row = await repo.markPaid(tx, { id: input.orderId, at: input.at });
  if (!row) return undefined;
  const t = ORDER_TRANSITIONS.pay;
  await repo.insertEvent(tx, { orderId: row.id, from: t.from[0], to: t.to, actor: "system", actorUserId: null, note: "Payment confirmed by the gateway", at: input.at });
  return forPayment(row);
}

// ---------------------------------------------------------------- expiry (background worker)

/** Cancel unpaid orders past their time and make their quotations valid again. Safe with several API copies. */
export async function expireUnpaidOrders(now = new Date()): Promise<number> {
  const t = ORDER_TRANSITIONS.expire;
  let total = 0;
  for (;;) {
    const count = await repo.inTransaction(async (tx) => {
      const due = await repo.cancelDue(tx, { now, reason: CANCEL_REASONS.expired, limit: 100 });
      for (const order of due) {
        await releaseQuoteForOrder(tx, { quotationId: order.quotationId, at: now });
        await repo.insertEvent(tx, { orderId: order.id, from: t.from[0], to: t.to, actor: "system", actorUserId: null, note: CANCEL_REASONS.expired, at: now });
      }
      return due.length;
    });
    total += count;
    if (count < 100) return total;
  }
}

/** Cancel cash orders the seller did not confirm in time; their quotations are valid again. Safe with several API copies. */
export async function cancelUnansweredOrders(now = new Date()): Promise<number> {
  const t = ORDER_TRANSITIONS.lapse;
  let total = 0;
  for (;;) {
    const count = await repo.inTransaction(async (tx) => {
      const due = await repo.cancelUnanswered(tx, { now, reason: CANCEL_REASONS.unanswered, limit: 100 });
      for (const order of due) {
        await releaseQuoteForOrder(tx, { quotationId: order.quotationId, at: now });
        await repo.insertEvent(tx, { orderId: order.id, from: t.from[0], to: t.to, actor: "system", actorUserId: null, note: CANCEL_REASONS.unanswered, at: now });
        await notifyOrder(tx, order, "lapsed", "buyer");
        await notifyOrder(tx, order, "lapsed", "seller");
      }
      return due.length;
    });
    total += count;
    if (count < 100) return total;
  }
}

// ---------------------------------------------------------------- helpers

function encodeCursor(row: OrderRow): string {
  return Buffer.from(JSON.stringify([row.createdAt.toISOString(), row.id])).toString("base64url");
}

function decodeCursor(cursor: string | undefined): repo.ListCursor | null {
  if (!cursor) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [unknown, unknown];
    const date = typeof at === "string" ? new Date(at) : null;
    if (!date || Number.isNaN(date.getTime()) || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("bad");
    return { at: date, id };
  } catch {
    throw badRequest("This page link is not valid. Go back to the first page.");
  }
}

/** Orders not finished yet (an admin checks these before suspending someone). */
const OPEN_STATUSES: OrderStatus[] = ["placed", "confirmed", "packed", "shipped", "delivered", "awaiting_payment", "paid"];

/** For the admin "Users" page: how many orders the user has, and how many are still running. */
export function countOrdersForUser(userId: string): Promise<{ total: number; open: number }> {
  return repo.countForUser(userId, OPEN_STATUSES);
}

// ---------------------------------------------------------------- admin "Orders" (29 Nov 2026)

export interface AdminActor {
  userId: string;
  ip: string | null;
}

function encodeAdminCursor(row: OrderRow): string {
  return encodeCursor(row);
}

/** "OR-1001", "or1001" or "1001" -> 1001. */
function orderNumberFrom(text: string): number | undefined {
  const match = /^(?:or-?)?(\d{1,9})$/i.exec(text.trim());
  return match ? Number(match[1]) : undefined;
}

export async function listOrdersForAdmin(query: AdminOrderListQuery): Promise<AdminOrderList> {
  const number = query.q ? orderNumberFrom(query.q) : undefined;
  const pattern = query.q && number === undefined ? `%${query.q.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : undefined;
  const rows = await repo.listForAdmin({ view: query.view, number, pattern, cursor: decodeCursor(query.cursor), limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      reference: reference(row.number),
      status: row.status,
      paymentMethod: row.paymentMethod as PaymentMethod,
      buyerName: row.buyerName,
      sellerCompanyName: row.sellerCompanyName,
      total: money(row.totalAmount),
      problemOpen: row.problemReportedAt !== null && row.problemResolvedAt === null,
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor: rows.length > query.limit && last ? encodeAdminCursor(last) : null,
  };
}

export async function getOrderStatsForAdmin(now = new Date()): Promise<AdminOrderStats> {
  const stats = await repo.statsForAdmin(new Date(now.getTime() - 7 * 86_400_000));
  const value = Number(stats.completedValue);
  return { ...stats, completedValue: money(Number.isSafeInteger(value) ? value : 0) };
}

const problemOpen = (row: OrderRow) => row.problemReportedAt !== null && row.problemResolvedAt === null;
const paidOnline = (row: OrderRow) => row.paymentMethod === "online" && row.paidAt !== null;

/** Why an admin may not cancel this order now, or null when they may. */
function adminCancelRefusal(row: OrderRow): string | null {
  if (!allowedFrom(ORDER_TRANSITIONS.adminCancel, row.status)) return "This order is already finished, so it cannot be cancelled.";
  if (paidOnline(row)) return "This order was paid online. It needs a refund, which comes with online payments.";
  if (row.status === "delivered" && !problemOpen(row)) return "This order was delivered and paid in cash. Cancel it only through an open problem report.";
  return null;
}

/** The ways an open problem report may be closed, for the order's status now. */
function resolveOutcomes(row: OrderRow): ResolveOutcome[] {
  if (!problemOpen(row)) return [];
  const outcomes: ResolveOutcome[] = [];
  if (allowedFrom(ORDER_TRANSITIONS.adminComplete, row.status)) outcomes.push("complete");
  if (adminCancelRefusal(row) === null) outcomes.push("cancel");
  outcomes.push("continue");
  return outcomes;
}

export async function getOrderForAdmin(id: string): Promise<AdminOrderDetail> {
  const row = await repo.findOrder(id);
  if (!row) throw notFound(NOT_FOUND);
  const [order, events] = await Promise.all([one(row, "admin"), repo.findEvents(id)]);
  const peopleIds = [row.buyerUserId, row.sellerUserId, ...(row.problemResolvedBy ? [row.problemResolvedBy] : []), ...events.flatMap((event) => (event.actorUserId ? [event.actorUserId] : []))];
  const people = new Map((await getUsersByIds(peopleIds)).map((user) => [user.id, user]));
  return {
    order,
    buyer: { id: row.buyerUserId, name: row.buyerName, email: people.get(row.buyerUserId)?.email ?? null },
    seller: { id: row.sellerUserId, companyName: row.sellerCompanyName, email: people.get(row.sellerUserId)?.email ?? null },
    problem:
      row.problemReportedAt && row.problemNote
        ? {
            reportedAt: row.problemReportedAt.toISOString(),
            note: row.problemNote,
            resolvedAt: iso(row.problemResolvedAt),
            resolution: row.problemResolution,
            resolvedByName: row.problemResolvedBy ? (people.get(row.problemResolvedBy)?.fullName ?? "An admin") : null,
          }
        : null,
    events: events.map((event) => ({
      from: event.fromStatus,
      to: event.toStatus,
      actor: event.actor as "buyer" | "seller" | "admin" | "system",
      actorName: event.actorUserId ? (people.get(event.actorUserId)?.fullName ?? null) : null,
      note: event.note,
      internal: event.internal,
      createdAt: event.createdAt.toISOString(),
    })),
    actions: { cancel: adminCancelRefusal(row) === null, resolve: resolveOutcomes(row) },
  };
}

/** Lock the order for an admin change; the caller checks and writes in the same transaction. */
async function withLockedOrder<T>(id: string, work: (tx: repo.Tx, row: OrderRow) => Promise<T>): Promise<T> {
  return repo.inTransaction(async (tx) => {
    const row = await repo.lockOrder(tx, id);
    if (!row) throw notFound(NOT_FOUND);
    return work(tx, row);
  });
}

/** Cancel with the admin as the one who did it; the quotation is withdrawn (not re-orderable). */
async function cancelAsAdmin(tx: repo.Tx, actor: AdminActor, row: OrderRow, reason: string, now: Date): Promise<OrderRow> {
  const cancelled = await repo.cancel(tx, { id: row.id, from: row.status, by: "admin", reason, at: now });
  if (!cancelled) throw new Error("Order changed while locked");
  await withdrawQuoteForOrder(tx, { quotationId: cancelled.quotationId, at: now });
  await repo.insertEvent(tx, { orderId: row.id, from: row.status, to: "cancelled", actor: "admin", actorUserId: actor.userId, note: reason, at: now });
  return cancelled;
}

/**
 * Muhrak cancels an order (the admin's password again, a reason both
 * sides read). Running orders only; a delivered order only through its
 * open problem report; never a paid online order.
 */
export async function adminCancelOrder(actor: AdminActor, id: string, input: AdminCancelOrderInput, now = new Date()): Promise<AdminOrderDetail> {
  await confirmPassword(actor.userId, input.password, "admin");
  await withLockedOrder(id, async (tx, row) => {
    const refusal = adminCancelRefusal(row);
    if (refusal) throw conflict(refusal);
    let cancelled = await cancelAsAdmin(tx, actor, row, input.reason, now);
    // An open problem report is closed by the cancellation.
    if (problemOpen(row)) cancelled = (await repo.resolveProblem(tx, { id, by: actor.userId, note: `Order cancelled: ${input.reason}`, at: now, completeAfter: null })) ?? cancelled;
    await recordAudit({ actorUserId: actor.userId, action: "order.cancelled_by_admin", entityType: "order", entityId: id, details: { reason: input.reason, from: row.status }, ip: actor.ip }, tx);
    await notifyOrder(tx, cancelled, "admin_cancelled", "buyer");
    await notifyOrder(tx, cancelled, "admin_cancelled", "seller");
  });
  logger.warn({ orderId: id, adminId: actor.userId }, "Order cancelled by an admin");
  return getOrderForAdmin(id);
}

const OUTCOME_TEXT: Record<ResolveOutcome, string> = {
  complete: "The order is complete.",
  cancel: "The order is cancelled.",
  continue: "The order carries on.",
};

/** Close a problem report: complete the order, cancel it, or let it carry on. Both sides are emailed the note. */
export async function resolveOrderProblem(actor: AdminActor, id: string, input: AdminResolveProblemInput, now = new Date()): Promise<AdminOrderDetail> {
  await confirmPassword(actor.userId, input.password, "admin");
  await withLockedOrder(id, async (tx, row) => {
    if (!problemOpen(row)) throw conflict(row.problemReportedAt ? "This problem report is already resolved." : "No problem was reported on this order.");
    if (!resolveOutcomes(row).includes(input.outcome)) throw conflict("That decision does not fit this order's status now. Reload the page.");
    const resolution = `${OUTCOME_TEXT[input.outcome]} ${input.note}`;
    let updated: OrderRow | undefined;
    if (input.outcome === "complete") {
      const t = ORDER_TRANSITIONS.adminComplete;
      const completed = await repo.advance(tx, { id, from: row.status, to: t.to, fields: { completedAt: now, completedBy: "admin", completeAfter: null }, at: now });
      if (!completed) throw new Error("Order changed while locked");
      await repo.insertEvent(tx, { orderId: id, from: row.status, to: t.to, actor: "admin", actorUserId: actor.userId, note: `Problem resolved: ${input.note}`, at: now });
      updated = await repo.resolveProblem(tx, { id, by: actor.userId, note: resolution, at: now });
    } else if (input.outcome === "cancel") {
      await cancelAsAdmin(tx, actor, row, `Problem resolved: ${input.note}`, now);
      updated = await repo.resolveProblem(tx, { id, by: actor.userId, note: resolution, at: now, completeAfter: null });
    } else {
      // Carry on: a delivered order completes by itself again after the usual days.
      const completeAfter = row.status === "delivered" ? new Date(now.getTime() + ORDER_LIMITS.autoCompleteDays * 86_400_000) : undefined;
      updated = await repo.resolveProblem(tx, { id, by: actor.userId, note: resolution, at: now, completeAfter });
      await repo.insertEvent(tx, { orderId: id, from: row.status, to: row.status, actor: "admin", actorUserId: actor.userId, note: `Problem resolved: ${input.note}`, at: now });
    }
    if (!updated) throw new Error("Order changed while locked");
    await recordAudit({ actorUserId: actor.userId, action: "order.problem_resolved", entityType: "order", entityId: id, details: { outcome: input.outcome, note: input.note, from: row.status }, ip: actor.ip }, tx);
    await notifyOrder(tx, updated, "resolved", "buyer");
    await notifyOrder(tx, updated, "resolved", "seller");
  });
  logger.info({ orderId: id, adminId: actor.userId, outcome: input.outcome }, "Order problem resolved by an admin");
  return getOrderForAdmin(id);
}

/** An internal note on the order's history: admins only, never emailed or shown to the buyer or seller. */
export async function addOrderNoteForAdmin(actor: AdminActor, id: string, input: AdminOrderNoteInput, now = new Date()): Promise<AdminOrderDetail> {
  await withLockedOrder(id, async (tx, row) => {
    await repo.insertEvent(tx, { orderId: id, from: row.status, to: row.status, actor: "admin", actorUserId: actor.userId, note: input.note, internal: true, at: now });
  });
  return getOrderForAdmin(id);
}

// ---------------------------------------------------------------- seller sales summary

/**
 * The seller's sales and money for the dashboard (developer request, 6 Dec
 * 2026). Only the signed-in seller's own orders: the id comes from the
 * login (the route), never from the request. All sums are whole baisa,
 * added up by the database and checked here; only OMR for now (every
 * quotation is in OMR), so amounts in different currencies are never mixed.
 */
const SALES_CURRENCY = "OMR";
/** Oman time: UTC+4 all year (no daylight saving). */
const OMAN_OFFSET_MS = 4 * 3_600_000;

/** The Oman calendar day of a moment, YYYY-MM-DD. */
export function omanDay(at: Date): string {
  return new Date(at.getTime() + OMAN_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The moment an Oman day starts. */
function omanDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - OMAN_OFFSET_MS);
}

/**
 * The periods of the chart, oldest first, as their first Oman day:
 * 30 days (one per day, today last), 90 days (13 weeks of 7 days ending
 * today) or 12 months (this month and the 11 before). `from` is when the
 * first one starts.
 */
export function salesPeriods(range: SellerSalesRange, now: Date): { from: Date; starts: string[] } {
  const today = omanDay(now);
  let starts: string[];
  if (range === "30d") {
    starts = Array.from({ length: 30 }, (_, index) => addDays(today, index - 29));
  } else if (range === "90d") {
    const first = addDays(today, -90);
    starts = Array.from({ length: 13 }, (_, index) => addDays(first, index * 7));
  } else {
    const [year, month] = today.split("-").map(Number) as [number, number];
    starts = Array.from({ length: 12 }, (_, index) => {
      const date = new Date(Date.UTC(year, month - 1 - 11 + index, 1));
      return date.toISOString().slice(0, 10);
    });
  }
  return { from: omanDayStart(starts[0]!), starts };
}

/** A database sum (bigint as text) as a whole number of baisa; refuses anything that is not exact. */
function minorUnits(text: string | null | undefined): number {
  const value = Number(text ?? "0");
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("sales sum out of range");
  return value;
}

export async function getSellerSalesSummary(sellerUserId: string, range: SellerSalesRange, now = new Date()): Promise<SellerSalesSummary> {
  const { from, starts } = salesPeriods(range, now);
  // The same length of time just before, for "compared with the previous ...".
  const previousFrom = new Date(from.getTime() - (now.getTime() - from.getTime()));
  const [days, previousDays, open, outcomes] = await Promise.all([
    repo.sellerReceivedByDay({ sellerUserId, currency: SALES_CURRENCY, from, to: now }),
    repo.sellerReceivedByDay({ sellerUserId, currency: SALES_CURRENCY, from: previousFrom, to: from }),
    repo.sellerOpenOrders({ sellerUserId, currency: SALES_CURRENCY }),
    repo.sellerOutcomes({ sellerUserId, from, to: now }),
  ]);

  const series = starts.map((start) => ({ start, received: 0, orders: 0 }));
  let total = 0;
  let vat = 0;
  let fees = 0;
  let kept = 0;
  let count = 0;
  for (const day of days) {
    const dayTotal = minorUnits(day.total);
    total += dayTotal;
    vat += minorUnits(day.vat);
    fees += minorUnits(day.fees);
    kept += minorUnits(day.kept);
    count += day.orders;
    // The period holding this day: the last one starting on or before it.
    let index = series.length - 1;
    while (index > 0 && series[index]!.start > day.day) index -= 1;
    series[index]!.received += dayTotal;
    series[index]!.orders += day.orders;
  }
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(kept)) throw new Error("sales sum out of range");
  const previousTotal = previousDays.reduce((sum, day) => sum + minorUnits(day.total), 0);
  const ended = outcomes.delivered + outcomes.cancelled + outcomes.refused + outcomes.refunded;

  return {
    range,
    from: from.toISOString(),
    to: now.toISOString(),
    received: {
      total: money(total),
      beforeVat: money(total - vat),
      vat: money(vat),
      muhrakFees: money(fees),
      youKeep: money(kept),
      orders: count,
      averageOrder: count > 0 ? money(Math.floor(total / count)) : null,
      previousTotal: money(previousTotal),
    },
    open: {
      toConfirm: { orders: open.toConfirm, value: money(minorUnits(open.toConfirmValue)) },
      inProgress: { orders: open.onTheWay, value: money(minorUnits(open.onTheWayValue)) },
      openProblems: open.openProblems,
    },
    outcomes: {
      placed: outcomes.placed,
      delivered: outcomes.delivered,
      cancelled: outcomes.cancelled,
      refused: outcomes.refused,
      successRate: ended > 0 ? Math.round((outcomes.delivered * 100) / ended) : null,
    },
    series: series.map((period) => ({ start: period.start, received: money(period.received), orders: period.orders })),
  };
}
