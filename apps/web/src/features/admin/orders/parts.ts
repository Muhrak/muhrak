import type { AdminOrderEvent, OrderStatus, ResolveOutcome } from "@/schemas";
import type { Tone } from "../sellers/parts";

/** Order status as an admin reads it. */
export const ADMIN_ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone }> = {
  placed: { label: "Waiting for seller", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "neutral" },
  awaiting_payment: { label: "Awaiting payment", tone: "warning" },
  paid: { label: "Paid", tone: "neutral" },
  packed: { label: "Packed", tone: "neutral" },
  shipped: { label: "Shipped", tone: "neutral" },
  delivered: { label: "Delivered", tone: "success" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "danger" },
  refused: { label: "Refused", tone: "danger" },
  refunded: { label: "Refunded", tone: "danger" },
};

export const ACTOR_LABEL: Record<AdminOrderEvent["actor"], string> = {
  buyer: "Buyer",
  seller: "Seller",
  admin: "Admin",
  system: "Muhrak (automatic)",
};

export const OUTCOME: Record<ResolveOutcome, { label: string; hint: string }> = {
  complete: { label: "Complete the order", hint: "The parts are fine or the issue is sorted. The order completes now." },
  cancel: { label: "Cancel the order", hint: "The deal is off (parts returned, nothing owed). The order is cancelled." },
  continue: { label: "Close and carry on", hint: "The problem is sorted but the order goes on. A delivered order completes by itself again after 3 days." },
};

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Muscat" });
}
