import { BanIcon, CircleCheckIcon, ClockIcon, type IconComponent, PackageCheckIcon, PackageIcon, PackageXIcon, RotateIcon, ShieldCheckIcon, ThumbsUpIcon, TruckIcon, WalletIcon } from "@/components/icons/status-icons";
import type { AdminOrderEvent, OrderStatus, ResolveOutcome } from "@/schemas";
import type { Tone } from "../sellers/parts";

/**
 * Order status as an admin reads it. Colours as on the buyer and seller
 * sides: blue = in progress, green = done, red = refused or cancelled, grey = closed
 * (orange is kept for what needs the admin: a problem report, a review).
 */
export const ADMIN_ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone; icon: IconComponent }> = {
  placed: { label: "Waiting for seller", tone: "info", icon: ClockIcon },
  confirmed: { label: "Confirmed", tone: "info", icon: ThumbsUpIcon },
  awaiting_payment: { label: "Awaiting payment", tone: "info", icon: WalletIcon },
  paid: { label: "Paid", tone: "info", icon: ShieldCheckIcon },
  packed: { label: "Packed", tone: "info", icon: PackageIcon },
  shipped: { label: "Shipped", tone: "info", icon: TruckIcon },
  delivered: { label: "Delivered", tone: "success", icon: PackageCheckIcon },
  completed: { label: "Completed", tone: "success", icon: CircleCheckIcon },
  cancelled: { label: "Cancelled", tone: "danger", icon: BanIcon },
  refused: { label: "Refused", tone: "danger", icon: PackageXIcon },
  refunded: { label: "Refunded", tone: "muted", icon: RotateIcon },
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
