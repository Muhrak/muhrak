"use client";

import Link from "next/link";
import { Icon } from "@/components/layout/icon";
import { useCurrentUser } from "@/features/auth/hooks";
import { useOrders } from "@/features/order/api";
import { orderDate, orderStatus } from "@/features/order/parts";
import { useBuyerRfqsPreview } from "@/features/rfq/api";
import { formatMoney, type OrderStatus } from "@/schemas";
import { buyerStatus, quantityLabel, statusIcon } from "@/features/rfq/parts";
import { EmptyPanel, ListPanel, ListRow, OutlinePillLink, PanelRow, SolidPillLink, StatCards } from "./parts";
import { StatusIcon } from "@/components/ui/status-icon";
import { AiLogo } from "@/features/ai/ai-mark";
import { NotificationBellButton } from "@/features/chat/notification-toggle";

/**
 * Figma "Buyer – Dashboard" converted to the light theme of
 * "Seller – Dashboard (Light)": white cards on grey, the Muhrak AI card as
 * the black highlight card. Open requests, quotes received and the newest
 * requests come from the buyer's own quote requests (19 Nov 2026); "My
 * orders" and "Orders in progress" from the buyer's orders, cancelled ones
 * included as history (29 Nov 2026).
 */

/** Orders that are still going somewhere (not finished, cancelled, refused or refunded). */
const IN_PROGRESS: ReadonlySet<OrderStatus> = new Set(["placed", "confirmed", "awaiting_payment", "paid", "packed", "shipped", "delivered"]);
const ORDERS_SHOWN = 5;
export function BuyerDashboard() {
  const user = useCurrentUser("buyer");
  const rfqs = useBuyerRfqsPreview();
  const orders = useOrders("buyer");
  if (!user) return null;

  const firstPage = orders.data?.pages[0];
  const recentOrders = firstPage?.items.slice(0, ORDERS_SHOWN) ?? [];
  const inProgressCount = firstPage?.items.filter((order) => IN_PROGRESS.has(order.status)).length ?? 0;
  // Counted on the newest 20; if all of them are in progress and there are more, say so.
  const atLeast = Boolean(firstPage?.nextCursor) && inProgressCount === firstPage?.items.length;

  const open = rfqs.data?.counts.open ?? 0;
  const quoted = rfqs.data?.counts.quoted ?? 0;

  return (
    // Desktop: the whole dashboard fits one screen, no page scroll (developer request, 21 Nov 2026).
    // The main area has 30 px above and 28 px below; the panels at the bottom take what is left.
    <div className="flex flex-1 flex-col gap-5 lg:h-[calc((100dvh-24px-var(--pile,0px))/0.85-58px)] lg:max-h-[calc((100dvh-24px-var(--pile,0px))/0.85-58px)] lg:min-h-[600px]">
      {/* Welcome card and Muhrak AI card side by side (developer request, 17 Nov 2026). */}
      <div className="grid shrink-0 gap-5 lg:grid-cols-2">
        <section aria-label="Your account" className="relative flex flex-col justify-between gap-6 rounded-[24px] bg-panel shadow-raised px-5 py-6 sm:px-7">
          {/* Notifications on/off (developer request, 10 Dec 2026). */}
          <NotificationBellButton className="absolute top-5 right-5" />
          <div className="flex min-w-0 flex-col gap-2.5 pr-14 leading-[normal]">
            <h1 className="text-[24px] font-medium tracking-[-0.02em] break-words text-text-strong sm:text-[28px]">Welcome back, {user.fullName}</h1>
            <p className="truncate text-base text-text-muted">{user.email}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <OutlinePillLink href="/sellers">Browse sellers</OutlinePillLink>
            <SolidPillLink href="/ai">Ask Muhrak AI</SolidPillLink>
          </div>
        </section>
        <MuhrakAiCard />
      </div>
      <StatCards
        fit
        stats={[
          { label: "Open requests", value: open, note: open > 0 ? "Waiting for a seller's reply" : "No requests waiting" },
          {
            label: "Orders in progress",
            value: inProgressCount,
            note: atLeast ? `${inProgressCount} or more on the way` : inProgressCount > 0 ? "Placed, confirmed or on the way" : "Nothing on the way",
          },
          { label: "Quotes received", value: quoted, note: quoted > 0 ? "Sellers replied with a price" : "Quotes from sellers show here" },
        ]}
      />
      <PanelRow fit>
        {rfqs.data && rfqs.data.items.length > 0 ? (
          <ListPanel fit title="My requests" link={{ href: "/buyer/requests", label: "View all" }}>
            {rfqs.data.items.map((rfq) => {
              const status = buyerStatus(rfq.status);
              return (
                <ListRow
                  key={rfq.id}
                  href={`/buyer/requests?id=${encodeURIComponent(rfq.id)}`}
                  photo={rfq.product?.photoUrl ?? null}
                  title={rfq.partName}
                  meta={`${rfq.reference} · ${rfq.seller.companyName} · ${quantityLabel(rfq.quantity, rfq.unit)}`}
                  side={<StatusIcon status={statusIcon(status)} />}
                />
              );
            })}
          </ListPanel>
        ) : (
          <EmptyPanel
            fit
            title="My requests"
            link={{ href: "/buyer/requests", label: "View all" }}
            icon="empty-message"
            emptyTitle="No requests yet"
            emptyText="Snap a photo of a part to get quotes from sellers."
          />
        )}
        {recentOrders.length > 0 ? (
          <ListPanel fit title="My orders" link={{ href: "/buyer/orders", label: "View all" }}>
            {recentOrders.map((order) => {
              const status = orderStatus(order.status, "buyer");
              return (
                <ListRow
                  key={order.id}
                  href={`/buyer/orders?id=${encodeURIComponent(order.id)}`}
                  photo={null}
                  title={`${order.reference} · ${order.seller.companyName}`}
                  meta={`${formatMoney(order.total)} · ${orderDate(order.createdAt)}`}
                  side={<StatusIcon status={statusIcon(status)} />}
                />
              );
            })}
          </ListPanel>
        ) : (
          <EmptyPanel
            fit
            title="My orders"
            link={{ href: "/buyer/orders", label: "View all" }}
            icon="empty-box"
            emptyTitle="No orders yet"
            emptyText="Orders you confirm with a seller show up here."
          />
        )}
      </PanelRow>
    </div>
  );
}

function MuhrakAiCard() {
  return (
    <section aria-label="Muhrak AI" className="flex flex-col gap-5 rounded-[24px] bg-feature px-5 py-6 sm:px-7">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          {/* The Muhrak AI identity (7 Dec 2026): the dot mark and "muhrak ai", as on the Muhrak AI page, white on this dark card. */}
          <p className="leading-[normal]">
            <AiLogo className="text-[15px] text-white" />
          </p>
          <h2 className="text-[22px] leading-[normal] font-medium text-white sm:text-[28px]">Not sure what it’s called? Snap it.</h2>
        </div>
        <p className="text-sm leading-[normal] text-feature-muted">No searches yet</p>
      </div>
      <Link
        href="/ai"
        className="flex items-center gap-4 rounded-[16px] border border-dashed border-white/14 bg-white/6 px-6 py-[22px] text-white outline-none transition-colors hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/40"
      >
        <Icon name="upload" className="size-[22px]" />
        <span className="flex min-w-0 flex-col gap-1 leading-[normal]">
          <span className="text-base">Drop a photo of the part or browse</span>
          <span className="text-[13px] text-feature-muted">JPG or PNG. Muhrak AI finds the part and the sellers who stock it.</span>
        </span>
      </Link>
    </section>
  );
}
