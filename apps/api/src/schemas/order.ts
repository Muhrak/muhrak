import { z } from "zod";
import { moneySchema } from "./money-schema";

/**
 * Orders and payments (Day 12, 22 Nov 2026). The buyer confirms a valid
 * quotation and pays Muhrak through the payment gateway; Muhrak pays the
 * seller after delivery (payment rules in docs/PLAN.md).
 *
 * - The amounts are the quotation's, copied by the SERVER when the order is
 *   made. The client never sends an amount.
 * - The order is live only once the gateway's signed webhook confirms the
 *   payment. The browser's return from the checkout page only shows
 *   "checking payment".
 * - Delivery city and country are the quotation's (its shipping was priced
 *   for them); the buyer adds the recipient, phone and street address. The
 *   seller sees these only once they confirm (cash) or the order is paid (online).
 *
 * Cash on delivery (Day 13, 29 Nov 2026; the launch method, developer
 * decision 28 Nov): the buyer pays the seller in cash when the parts arrive.
 * Muhrak takes no payment; the seller sees the address once they confirm.
 *
 * Lifecycle (ORDER_TRANSITIONS in order.service.ts, one place):
 *   cash:   placed -> confirmed -> packed -> shipped -> delivered -> completed
 *           placed -> cancelled  (seller declines, buyer cancels, or the seller does not answer in time)
 *           confirmed, packed -> cancelled (buyer cancels before shipping)
 *           shipped -> refused (buyer refused at the door, Day 14)
 *   online (phase 2, off at launch):
 *           awaiting_payment -> paid -> packed -> shipped -> delivered -> completed
 *           awaiting_payment -> cancelled  (buyer cancels, or the time to pay ends)
 *           paid … delivered -> refunded   (admin)
 */

export const ORDER_LIMITS = {
  /** Hours the buyer has to pay after confirming (developer default, 22 Nov 2026). */
  paymentHours: 24,
  /** Cash orders: hours the seller has to confirm or decline before the order is cancelled (default, 29 Nov 2026). */
  sellerConfirmHours: 48,
  /** Days after "delivered" before the order completes by itself, unless the buyer reports a problem (decision 9, default). */
  autoCompleteDays: 3,
} as const;

export const orderStatusSchema = z.enum(["placed", "confirmed", "awaiting_payment", "paid", "packed", "shipped", "delivered", "completed", "cancelled", "refused", "refunded"]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

/** "cash_on_delivery" at launch; "online" is phase 2 (refused while no gateway is switched on). */
export const paymentMethodSchema = z.enum(["cash_on_delivery", "online"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  placed: "Placed",
  confirmed: "Confirmed",
  refused: "Refused at delivery",
  awaiting_payment: "Awaiting payment",
  paid: "Paid",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export const paymentStatusSchema = z.enum(["pending", "succeeded", "failed", "expired", "refunded", "partially_refunded"]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

/** Plain single-line text: no control characters. */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only");

const optionalLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^\p{Cc}]*$/u, "Use plain text only")
    .nullable()
    .transform((value) => (value ? value : null));

/** Where the parts go. City and country come from the quotation, not from here. */
export const deliveryAddressInputSchema = z.object({
  recipientName: line(2, 80),
  /** A phone number the courier can call: digits with an optional +, spaces, dashes or brackets. */
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ()-]{6,19}$/, "Enter a phone number, e.g. +968 9123 4567")
    .refine((value) => value.replace(/\D/g, "").length >= 7, "Enter a phone number, e.g. +968 9123 4567"),
  /** Building, street, area. */
  addressLine: line(5, 200),
  /** Landmark or delivery instructions. */
  notes: optionalLine(300),
});
export type DeliveryAddressInput = z.infer<typeof deliveryAddressInputSchema>;

/**
 * POST /v1/buyer/orders. `orderKey` is made by the browser when the confirm
 * page opens: confirming twice returns the first order. `addressId` is one
 * of the buyer's saved delivery addresses (10 Dec 2026); the server copies
 * that address into the order, so the client never sends the address text.
 */
export const orderCreateSchema = z.object({
  quotationId: z.string().uuid(),
  orderKey: z.string().uuid(),
  addressId: z.string().uuid(),
  paymentMethod: paymentMethodSchema.default("cash_on_delivery"),
});
export type OrderCreateInput = z.infer<typeof orderCreateSchema>;

/** POST /v1/seller/orders/:id/ship: courier and tracking number, both optional. */
export const orderShipSchema = z.object({
  courier: optionalLine(60).default(null),
  trackingNumber: optionalLine(60).default(null),
});
export type OrderShipInput = z.infer<typeof orderShipSchema>;

/** POST /v1/seller/orders/:id/refuse: the buyer refused the parts at the door; the seller says what happened. */
export const orderRefuseSchema = z.object({ reason: line(3, 300) });
export type OrderRefuseInput = z.infer<typeof orderRefuseSchema>;

/** POST /v1/buyer/orders/:id/problem: what is wrong (the seller and Muhrak see it). */
export const orderProblemSchema = z.object({ note: line(10, 1000) });
export type OrderProblemInput = z.infer<typeof orderProblemSchema>;

/** POST /v1/seller/orders/:id/decline: the seller says why (the buyer sees it). */
export const orderDeclineSchema = z.object({ reason: line(3, 300) });
export type OrderDeclineInput = z.infer<typeof orderDeclineSchema>;

/** GET /v1/{buyer|seller}/orders: newest first. */
export const orderListQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

export const orderDeliverySchema = z.object({
  recipientName: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  notes: z.string().nullable(),
  city: z.string(),
  countryName: z.string(),
});

/**
 * An order as its buyer or seller sees it. `delivery` is null for the
 * seller until they confirm a cash order (or an online order is paid). The seller's payout share is only on the
 * seller's side (`sellerAmount`, after Muhrak's fee).
 */
export const orderSchema = z.object({
  id: z.string().uuid(),
  /** Human reference, e.g. "OR-1001". */
  reference: z.string(),
  status: orderStatusSchema,
  paymentMethod: paymentMethodSchema,
  quotationId: z.string().uuid(),
  quotationReference: z.string(),
  rfqId: z.string().uuid(),
  seller: z.object({ id: z.string().uuid(), companyName: z.string() }),
  buyer: z.object({ name: z.string() }),
  subtotal: moneySchema,
  shipping: moneySchema,
  vatRateBp: z.number().int(),
  vat: moneySchema,
  total: moneySchema,
  /** Seller side only: what Muhrak pays the seller after delivery (total minus Muhrak's fee). */
  sellerAmount: moneySchema.nullable(),
  /** Seller side only: Muhrak's fee. */
  platformFee: moneySchema.nullable(),
  deliveryDays: z.number().int(),
  delivery: orderDeliverySchema.nullable(),
  /** While awaiting payment (online): when the order is cancelled if not paid. */
  paymentDueAt: z.string().nullable(),
  /** While placed (cash): when the order is cancelled if the seller has not answered. */
  sellerRespondBy: z.string().nullable(),
  confirmedAt: z.string().nullable(),
  // Fulfilment (Day 14): when each step happened, for the timeline.
  packedAt: z.string().nullable(),
  shippedAt: z.string().nullable(),
  courier: z.string().nullable(),
  trackingNumber: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  /** While delivered with no problem reported: when the order completes by itself. */
  completeAfter: z.string().nullable(),
  completedAt: z.string().nullable(),
  /** Who completed it: the buyer (received), the system (no problem reported in time) or Muhrak (problem closed). */
  completedBy: z.enum(["buyer", "system", "admin"]).nullable(),
  refusedAt: z.string().nullable(),
  refuseReason: z.string().nullable(),
  problemReportedAt: z.string().nullable(),
  problemNote: z.string().nullable(),
  /** Muhrak closed the problem report: when, and the note both sides read. */
  problemResolvedAt: z.string().nullable(),
  problemResolution: z.string().nullable(),
  /** The latest payment attempt, if any. */
  payment: z.object({ status: paymentStatusSchema, updatedAt: z.string() }).nullable(),
  paidAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelledBy: z.enum(["buyer", "seller", "system", "admin"]).nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type Order = z.infer<typeof orderSchema>;

export const orderResponseSchema = z.object({ order: orderSchema });
export type OrderResponse = z.infer<typeof orderResponseSchema>;

export const orderListResponseSchema = z.object({
  items: z.array(orderSchema),
  nextCursor: z.string().nullable(),
});
export type OrderListResponse = z.infer<typeof orderListResponseSchema>;

/** GET /v1/buyer/orders/last-delivery: the buyer's last address, to fill in the confirm page. */
export const lastDeliveryResponseSchema = z.object({ delivery: deliveryAddressInputSchema.nullable() });
export type LastDeliveryResponse = z.infer<typeof lastDeliveryResponseSchema>;

/** POST /v1/buyer/orders/:id/pay: where to send the buyer to pay (the gateway's hosted page). */
export const payStartResponseSchema = z.object({ paymentId: z.string().uuid(), checkoutUrl: z.string().url() });
export type PayStartResponse = z.infer<typeof payStartResponseSchema>;

/** POST /v1/buyer/payments/:id/test-complete: only with the fake (test) gateway. */
export const testPaymentCompleteSchema = z.object({ outcome: z.enum(["succeeded", "failed"]) });
export type TestPaymentComplete = z.infer<typeof testPaymentCompleteSchema>;

// ---------------------------------------------------------------- seller sales summary

/**
 * GET /v1/seller/orders/summary (developer request, 6 Dec 2026): the seller's
 * own sales and money, for the Seller Centre dashboard. Everything is worked
 * out on the server from the seller's orders (the seller comes from the
 * login, never from the request); amounts are whole baisa with currency.
 *
 * - Received: delivered or completed orders, by the day they were delivered
 *   (cash on delivery: the day the seller got the cash), in Oman time.
 * - Open: orders not finished yet, whatever their date (what is still to come).
 * - Outcomes: orders placed in the range, by how they ended so far.
 */
export const sellerSalesRangeSchema = z.enum(["30d", "90d", "12m"]);
export type SellerSalesRange = z.infer<typeof sellerSalesRangeSchema>;

export const sellerSalesQuerySchema = z.object({ range: sellerSalesRangeSchema.default("30d") });
export type SellerSalesQuery = z.infer<typeof sellerSalesQuerySchema>;

export const sellerSalesSummarySchema = z.object({
  range: sellerSalesRangeSchema,
  /** The range: from the start of its first day (Oman time) to now. */
  from: z.string(),
  to: z.string(),
  received: z.object({
    /** What buyers paid for delivered orders (items + delivery + VAT). */
    total: moneySchema,
    /** Items and delivery, without VAT. */
    beforeVat: moneySchema,
    vat: moneySchema,
    /** Muhrak's fee on these orders (none for now). */
    muhrakFees: moneySchema,
    /** What the seller keeps: the total less Muhrak's fee. */
    youKeep: moneySchema,
    orders: z.number().int(),
    /** Total / orders, rounded down to the baisa; null with no orders. */
    averageOrder: moneySchema.nullable(),
    /** The same length of time just before, for comparison. */
    previousTotal: moneySchema,
  }),
  open: z.object({
    /** Placed, waiting for the seller to confirm. */
    toConfirm: z.object({ orders: z.number().int(), value: moneySchema }),
    /** Confirmed, packed or shipped: cash still to come. */
    inProgress: z.object({ orders: z.number().int(), value: moneySchema }),
    /** Delivered orders with a problem the buyer reported, not resolved yet. */
    openProblems: z.number().int(),
  }),
  outcomes: z.object({
    placed: z.number().int(),
    delivered: z.number().int(),
    cancelled: z.number().int(),
    refused: z.number().int(),
    /** Delivered / (delivered + cancelled + refused + refunded), in whole percent; null when none has ended. */
    successRate: z.number().int().nullable(),
  }),
  /** Received per day (30 days), week (90 days) or month (12 months), oldest first, empty periods included. */
  series: z.array(
    z.object({
      /** First day of the period, YYYY-MM-DD (Oman time). */
      start: z.string(),
      received: moneySchema,
      orders: z.number().int(),
    }),
  ),
});
export type SellerSalesSummary = z.infer<typeof sellerSalesSummarySchema>;
