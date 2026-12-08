"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { authedRequest } from "@/features/auth/authed-request";
import type { PortalSide } from "@/features/auth/paths";
import { useSession } from "@/features/auth/session";
import { ringBell } from "@/features/chat/bell";
import { showPopup } from "@/features/chat/popup";
import { formatMoney, ORDER_LIMITS, orderListResponseSchema, type Order } from "@/schemas";
import { ordersKey } from "./api";

/**
 * Order alerts (developer request, 8 Dec 2026): while a Buyer or Seller
 * Centre tab is open (also in the background), the newest 20 orders are
 * read every 20 seconds. When one changes because of the OTHER side (a new
 * order for the seller; confirmed, shipped, delivered or declined for the
 * buyer; cancellations, receipts and problem reports), the bell rings, the
 * order pages refresh, and a toast (tab in front) or a system pop-up (tab in
 * the background, popup.ts) says what happened. A person's own actions never
 * alert them. The first read after the tab opens only notes the state.
 * Each side reads only its own orders with its own session (isolation).
 */

const WATCH_MS = 20_000;

type Alert = { title: string; body: string };

/** What changed, worded for this side, or null when nothing the other side did. */
function alertFor(side: PortalSide, before: Order | undefined, now: Order): Alert | null {
  const ref = now.reference;
  if (side === "seller") {
    if (!before) {
      return now.status === "placed"
        ? { title: `New order ${ref}`, body: `${now.buyer.name} · ${formatMoney(now.total)} in cash on delivery. Confirm it within ${ORDER_LIMITS.sellerConfirmHours} hours.` }
        : now.status === "paid"
          ? { title: `New paid order ${ref}`, body: `${now.buyer.name} · ${formatMoney(now.total)}` }
          : null;
    }
    if (!before.problemReportedAt && now.problemReportedAt) return { title: `Problem reported on ${ref}`, body: clip(now.problemNote ?? "The buyer reported a problem.") };
    if (!before.problemResolvedAt && now.problemResolvedAt) return { title: `Muhrak closed the problem on ${ref}`, body: clip(now.problemResolution ?? "") };
    if (before.status === now.status) return null;
    if (now.status === "paid") return { title: `Order ${ref} paid`, body: "Please prepare the order." };
    if (now.status === "cancelled") {
      if (now.cancelledBy === "buyer") return { title: `Order ${ref} cancelled`, body: "The buyer cancelled it." };
      if (now.cancelledBy === "admin") return { title: `Order ${ref} cancelled by Muhrak`, body: clip(now.cancelReason ?? "") };
      if (now.cancelledBy === "system") return { title: `Order ${ref} cancelled`, body: "It was not confirmed in time." };
      return null;
    }
    if (now.status === "completed") {
      if (now.completedBy === "buyer") return { title: `Order ${ref} received`, body: "The buyer confirmed they received the parts." };
      if (now.completedBy === "system") return { title: `Order ${ref} completed`, body: "No problem was reported." };
      if (now.completedBy === "admin") return { title: `Order ${ref} completed by Muhrak`, body: "" };
    }
    return null;
  }

  // Buyer: the buyer places orders themselves, so a new one never alerts.
  if (!before) return null;
  if (!before.problemResolvedAt && now.problemResolvedAt) return { title: `Muhrak closed your problem report on ${ref}`, body: clip(now.problemResolution ?? "") };
  if (before.status === now.status) return null;
  const seller = now.seller.companyName;
  switch (now.status) {
    case "confirmed":
      return { title: `Order ${ref} confirmed`, body: `${seller} confirmed your order.` };
    case "packed":
      return { title: `Order ${ref} packed`, body: `${seller} packed your order.` };
    case "shipped":
      return { title: `Order ${ref} is on the way`, body: `${seller} shipped your order.` };
    case "delivered":
      return { title: `Order ${ref} delivered`, body: "Did you receive the parts? Confirm it, or report a problem." };
    case "refused":
      return { title: `Order ${ref} marked refused`, body: `${seller} says the parts were refused at delivery.` };
    case "cancelled":
      if (now.cancelledBy === "seller") return { title: `Order ${ref} declined`, body: clip(`${seller}: ${now.cancelReason ?? "declined the order."}`) };
      if (now.cancelledBy === "system") return { title: `Order ${ref} cancelled`, body: `${seller} did not confirm it in time.` };
      if (now.cancelledBy === "admin") return { title: `Order ${ref} cancelled by Muhrak`, body: clip(now.cancelReason ?? "") };
      return null;
    case "completed":
      if (now.completedBy === "system") return { title: `Order ${ref} completed`, body: "No problem was reported." };
      if (now.completedBy === "admin") return { title: `Order ${ref} completed by Muhrak`, body: "" };
      return null;
    default:
      return null;
  }
}

function clip(text: string): string {
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

/** The parts of an order whose change may alert. */
function fingerprint(order: Order): string {
  return [order.status, order.problemReportedAt ?? "", order.problemResolvedAt ?? ""].join("|");
}

/** The newest 20 orders, read every 20 s (one request per tab: the alerts and the sidebar badge share it). */
function useOrderWatch(side: PortalSide) {
  const session = useSession(side);
  const userId = session?.user.id;
  return useQuery({
    queryKey: [...ordersKey(side, userId), "watch"],
    queryFn: () => authedRequest(side, `/v1/${side}/orders?limit=20`, orderListResponseSchema),
    enabled: Boolean(userId),
    refetchInterval: WATCH_MS,
    refetchIntervalInBackground: true,
  });
}

/**
 * Orders waiting for this person, for the sidebar badge (developer request,
 * 8 Dec 2026): seller, new orders to confirm; buyer, delivered orders to
 * confirm receipt (or report a problem). The badge goes when they act.
 */
export function useOrdersWaiting(side: PortalSide): number {
  const items = useOrderWatch(side).data?.items ?? [];
  return items.filter((order) =>
    side === "seller" ? order.status === "placed" || order.status === "paid" : order.status === "delivered" && !order.problemReportedAt,
  ).length;
}

export function OrderAlerts({ side }: { side: PortalSide }) {
  const session = useSession(side);
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const known = useRef<Map<string, Order> | null>(null);
  const watch = useOrderWatch(side);

  // A different account on this side: start again from its own orders.
  useEffect(() => {
    known.current = null;
  }, [userId]);

  useEffect(() => {
    const items = watch.data?.items;
    if (!items) return;
    const before = known.current;
    known.current = new Map(items.map((order) => [order.id, order]));
    if (!before) return; // first read: note the state only

    let changed = false;
    const alerts: { alert: Alert; order: Order }[] = [];
    for (const order of items) {
      const old = before.get(order.id);
      if (old && fingerprint(old) === fingerprint(order)) continue;
      changed = true;
      const alert = alertFor(side, old, order);
      if (alert) alerts.push({ alert, order });
    }
    if (!changed) return;

    // Lists, details and dashboard cards show the new state (the watch itself is up to date).
    void queryClient.invalidateQueries({
      queryKey: ordersKey(side, userId),
      predicate: (query) => query.queryKey[3] !== "watch",
    });
    if (alerts.length === 0) return;

    ringBell("order");
    const inFront = document.visibilityState === "visible" && document.hasFocus();
    for (const { alert, order } of alerts.slice(0, 3)) {
      const open = () => router.push(`/${side}/orders?id=${encodeURIComponent(order.id)}`);
      if (inFront) toast.info(alert.body ? `${alert.title}. ${alert.body}` : alert.title);
      else showPopup({ title: alert.title, body: alert.body, tag: `order-${order.id}`, open });
    }
  }, [watch.data, side, userId, queryClient, router, toast]);

  return null;
}
