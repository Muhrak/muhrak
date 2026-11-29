import { z } from "zod";
import { moneySchema } from "./money-schema";
import { orderSchema, orderStatusSchema, paymentMethodSchema } from "./order";

/**
 * Admin console "Orders" (29 Nov 2026): every order on Muhrak.
 *
 * The admin follows orders, closes problem reports and, when needed,
 * cancels an order. Every change asks for the admin's password again,
 * needs a note both sides read, is written to the order's history and
 * the audit log, and emails the buyer and the seller. Internal notes are
 * for admins only. Muhrak never moves money here (cash on delivery).
 */

/** List views: attention = problem reports not resolved yet. */
export const adminOrderViewSchema = z.enum(["all", "attention", "awaiting_seller", "in_progress", "completed", "closed"]);
export type AdminOrderView = z.infer<typeof adminOrderViewSchema>;

/** GET /v1/admin/orders?q=&view=&cursor=&limit= (newest first). `q`: an order number (OR-1001 or 1001), a buyer name or a seller company. */
export const adminOrderListQuerySchema = z.object({
  q: z.string().trim().max(120).optional().transform((value) => (value ? value : undefined)),
  view: adminOrderViewSchema.default("all"),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export const adminOrderSummarySchema = z.object({
  id: z.string().uuid(),
  reference: z.string(),
  status: orderStatusSchema,
  paymentMethod: paymentMethodSchema,
  buyerName: z.string(),
  sellerCompanyName: z.string(),
  total: moneySchema,
  /** A problem report waiting for an admin. */
  problemOpen: z.boolean(),
  createdAt: z.string(),
});
export type AdminOrderSummary = z.infer<typeof adminOrderSummarySchema>;

export const adminOrderListSchema = z.object({
  items: z.array(adminOrderSummarySchema),
  nextCursor: z.string().nullable(),
});
export type AdminOrderList = z.infer<typeof adminOrderListSchema>;

/** GET /v1/admin/orders/stats */
export const adminOrderStatsSchema = z.object({
  total: z.number().int(),
  /** Placed, waiting for the seller to confirm. */
  awaitingSeller: z.number().int(),
  /** Confirmed, packed, shipped or delivered (and online: awaiting payment or paid). */
  inProgress: z.number().int(),
  openProblems: z.number().int(),
  completed: z.number().int(),
  /** Cancelled, refused or refunded. */
  closed: z.number().int(),
  /** Value of completed orders (what buyers paid sellers). */
  completedValue: moneySchema,
  newThisWeek: z.number().int(),
});
export type AdminOrderStats = z.infer<typeof adminOrderStatsSchema>;

export const adminOrderEventSchema = z.object({
  from: orderStatusSchema.nullable(),
  to: orderStatusSchema,
  actor: z.enum(["buyer", "seller", "admin", "system"]),
  /** The person, when known. */
  actorName: z.string().nullable(),
  note: z.string().nullable(),
  /** An admin's internal note (never shown to the buyer or the seller). */
  internal: z.boolean(),
  createdAt: z.string(),
});
export type AdminOrderEvent = z.infer<typeof adminOrderEventSchema>;

export const resolveOutcomeSchema = z.enum(["complete", "cancel", "continue"]);
export type ResolveOutcome = z.infer<typeof resolveOutcomeSchema>;

/** GET /v1/admin/orders/:id */
export const adminOrderDetailSchema = z.object({
  /** The whole order as the seller would see it (delivery address, amounts). */
  order: orderSchema,
  buyer: z.object({ id: z.string().uuid(), name: z.string(), email: z.string().nullable() }),
  seller: z.object({ id: z.string().uuid(), companyName: z.string(), email: z.string().nullable() }),
  problem: z
    .object({
      reportedAt: z.string(),
      note: z.string(),
      resolvedAt: z.string().nullable(),
      resolution: z.string().nullable(),
      resolvedByName: z.string().nullable(),
    })
    .nullable(),
  /** Every status change and note, oldest first. */
  events: z.array(adminOrderEventSchema),
  /** What an admin may do now (the API checks again). */
  actions: z.object({
    cancel: z.boolean(),
    resolve: z.array(resolveOutcomeSchema),
  }),
});
export type AdminOrderDetail = z.infer<typeof adminOrderDetailSchema>;

/** Plain text: no control characters other than line breaks, no invisible direction overrides. */
function isPlainText(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0)!;
    if (code === 10) continue;
    if (code < 32 || (code >= 0x7f && code <= 0x9f)) return false;
    if (code === 0x2028 || code === 0x2029 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069)) return false;
  }
  return true;
}
const note = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `Write at least ${min} characters`)
    .max(max, `Keep it under ${max} characters`)
    .refine(isPlainText, "Use plain text only");
const confirmPasswordSchema = z.string().min(1, "Enter your password").max(200);

/** POST /v1/admin/orders/:id/cancel: the reason goes to the buyer and the seller. */
export const adminCancelOrderSchema = z.object({ reason: note(10, 500), password: confirmPasswordSchema });
export type AdminCancelOrderInput = z.infer<typeof adminCancelOrderSchema>;

/**
 * POST /v1/admin/orders/:id/resolve: close a problem report.
 * - complete: the order is done (delivered orders only)
 * - cancel:   the order is cancelled (the parts go back, nothing is owed)
 * - continue: the problem is closed and the order carries on (a delivered order completes by itself again)
 */
export const adminResolveProblemSchema = z.object({ outcome: resolveOutcomeSchema, note: note(10, 1000), password: confirmPasswordSchema });
export type AdminResolveProblemInput = z.infer<typeof adminResolveProblemSchema>;

/** POST /v1/admin/orders/:id/notes: an internal note on the order's history (admins only). */
export const adminOrderNoteSchema = z.object({ note: note(3, 1000) });
export type AdminOrderNoteInput = z.infer<typeof adminOrderNoteSchema>;
