"use client";

import { BanIcon, CircleCheckIcon, ClockIcon, type IconComponent, PackageCheckIcon, PackageIcon, PackageXIcon, RotateIcon, ShieldCheckIcon, ThumbsUpIcon, TruckIcon, WalletIcon } from "@/components/icons/status-icons";
import { formatMoney, type Order, type OrderStatus } from "@/schemas";
import type { PortalSide } from "@/features/auth/paths";
import type { BadgeTone } from "@/components/ui/badge";

/** Order screens (Day 12): small shared pieces. Every number comes from the API. */

type Tone = "new" | "neutral" | "done" | "closed";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Muscat" });
const dateTimeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Muscat" });
export const orderDate = (iso: string) => dateFormat.format(new Date(iso));
export const orderDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

/** What each side needs to hear about the status. */
export function orderStatus(status: OrderStatus, side: PortalSide): { label: string; tone: Tone; icon: IconComponent; mark: BadgeTone } {
  switch (status) {
    case "placed":
      return { label: side === "seller" ? "New · to confirm" : "Waiting for the seller", tone: side === "seller" ? "new" : "neutral", icon: ClockIcon, mark: side === "seller" ? "success" : "info" };
    case "confirmed":
      return { label: side === "seller" ? "Confirmed · to pack" : "Confirmed", tone: "done", icon: ThumbsUpIcon, mark: side === "seller" ? "success" : "info" };
    case "refused":
      return { label: "Refused at delivery", tone: "closed", icon: PackageXIcon, mark: "danger" };
    case "awaiting_payment":
      return { label: side === "buyer" ? "To pay" : "Awaiting payment", tone: side === "buyer" ? "new" : "neutral", icon: WalletIcon, mark: side === "buyer" ? "success" : "info" };
    case "paid":
      return { label: side === "seller" ? "Paid · to pack" : "Paid", tone: "done", icon: ShieldCheckIcon, mark: side === "seller" ? "success" : "info" };
    case "packed":
      return { label: side === "seller" ? "Packed · to ship" : "Packed", tone: "done", icon: PackageIcon, mark: side === "seller" ? "success" : "info" };
    case "shipped":
      return { label: side === "seller" ? "Shipped · to deliver" : "On its way", tone: side === "seller" ? "new" : "done", icon: TruckIcon, mark: side === "seller" ? "success" : "info" };
    case "delivered":
      return { label: side === "buyer" ? "Delivered · confirm" : "Delivered", tone: side === "buyer" ? "new" : "done", icon: PackageCheckIcon, mark: side === "buyer" ? "success" : "info" };
    case "completed":
      return { label: "Completed", tone: "closed", icon: CircleCheckIcon, mark: "success" };
    case "cancelled":
      return { label: "Cancelled", tone: "closed", icon: BanIcon, mark: "danger" };
    case "refunded":
      return { label: "Refunded", tone: "closed", icon: RotateIcon, mark: "muted" };
  }
}

/**
 * Items, shipping, VAT, total. Cash orders: the buyer pays the seller the
 * total in cash; no commission for now (29 Nov 2026). Only when an order
 * carries a fee (online, phase 2) does the seller also see Muhrak's fee
 * and their share.
 */
export function OrderAmounts({ order }: { order: Order }) {
  const cash = order.paymentMethod === "cash_on_delivery";
  const rows: [string, string][] = [
    ["Items", formatMoney(order.subtotal)],
    ["Shipping", order.shipping.amountMinor === 0 ? "Free" : formatMoney(order.shipping)],
    [order.vatRateBp > 0 ? `VAT ${order.vatRateBp / 100}%` : "VAT", order.vatRateBp > 0 ? formatMoney(order.vat) : "Not charged"],
  ];
  return (
    <dl className="flex w-full flex-col gap-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-text-muted">{label}</dt>
          <dd className="shrink-0 whitespace-nowrap text-text-strong tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-line pt-2.5 text-base">
        <dt className="font-medium text-text-strong">{order.sellerAmount ? (cash ? "Buyer pays you in cash" : "Buyer pays") : cash ? "Total, in cash on delivery" : "Total"}</dt>
        <dd className="shrink-0 whitespace-nowrap font-semibold text-text-strong tabular-nums">{formatMoney(order.total)}</dd>
      </div>
      {!cash && order.platformFee && order.platformFee.amountMinor > 0 && order.sellerAmount ? (
        <>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Muhrak fee</dt>
            <dd className="shrink-0 whitespace-nowrap text-text-strong tabular-nums">− {formatMoney(order.platformFee)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-base">
            <dt className="font-medium text-text-strong">You receive</dt>
            <dd className="shrink-0 whitespace-nowrap font-semibold text-text-strong tabular-nums">{formatMoney(order.sellerAmount)}</dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}
