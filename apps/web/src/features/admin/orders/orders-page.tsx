"use client";

import { formatMoney, type AdminOrderView } from "@/schemas";
import { CircleAlert, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { focusRing, formatDate, Panel, StatusChip } from "../sellers/parts";
import { useOrderList, useOrderStats } from "./api";
import { ADMIN_ORDER_STATUS } from "./parts";

/**
 * Admin "Orders" (29 Nov 2026): every order on Muhrak. KPIs, views (needs
 * attention = problem reports waiting), search by order number, buyer or
 * seller, and the detail page to resolve problems or cancel.
 */
export function OrdersPage() {
  return (
    <>
      <div className="flex flex-col gap-2 leading-[normal]">
        <h1 className="text-[28px] font-medium tracking-[-0.02em] text-text-strong sm:text-[40px]">Orders</h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="text-base text-text-muted">Every order on Muhrak. Buyers pay sellers in cash on delivery.</p>
          <span className="flex h-6 items-center gap-1.5 rounded-full bg-sidebar-bg px-2.5 text-[13px] font-medium text-white">
            <span aria-hidden className="size-1.5 rounded-full bg-admin-orange" />
            Admin
          </span>
        </div>
      </div>
      <Kpis />
      <AllOrders />
    </>
  );
}

function Kpis() {
  const stats = useOrderStats().data;
  const cards = [
    { label: "Total orders", value: stats?.total, note: stats ? `${stats.newThisWeek} new this week` : "" },
    { label: "In progress", value: stats ? stats.awaitingSeller + stats.inProgress : undefined, note: stats ? `${stats.awaitingSeller} waiting for the seller` : "" },
    { label: "Need attention", value: stats?.openProblems, note: "Problem reports to resolve", alert: (stats?.openProblems ?? 0) > 0 },
    { label: "Completed", value: stats?.completed, note: stats ? `${formatMoney(stats.completedValue)} in completed orders` : "" },
  ];
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <div key={card.label} className="flex flex-col gap-1.5 rounded-[24px] bg-panel px-[26px] py-[22px] leading-[normal]">
          <p className="flex items-center gap-1.5 text-[15px] text-text-body">
            {card.label}
            {card.alert ? <CircleAlert aria-hidden className="size-4 text-admin-orange" /> : null}
          </p>
          <p className={cn("text-[46px] font-light tracking-[-0.02em]", card.alert ? "text-admin-orange" : "text-text-strong")}>{card.value ?? "–"}</p>
          <p className="min-h-4 text-[13px] text-text-subtle">{card.note}</p>
        </div>
      ))}
    </div>
  );
}

const VIEWS: { label: string; view: AdminOrderView }[] = [
  { label: "All", view: "all" },
  { label: "Needs attention", view: "attention" },
  { label: "Waiting for seller", view: "awaiting_seller" },
  { label: "In progress", view: "in_progress" },
  { label: "Completed", view: "completed" },
  { label: "Cancelled", view: "closed" },
];

function AllOrders() {
  const [view, setView] = useState<AdminOrderView>("all");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const router = useRouter();
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useOrderList(view, q);
  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Panel label="All orders" className="gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl leading-[normal] font-medium text-text-strong">All orders</h2>
        <div role="tablist" aria-label="Filter orders" className="flex flex-wrap gap-1 rounded-full bg-surface p-1">
          {VIEWS.map((item) => (
            <button
              key={item.view}
              type="button"
              role="tab"
              aria-selected={view === item.view}
              onClick={() => setView(item.view)}
              className={cn(
                "rounded-full px-3.5 py-1.5 text-[13px] font-medium",
                view === item.view ? "bg-sidebar-bg text-white" : "text-text-muted hover:text-text-strong",
                focusRing,
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <label className="relative flex items-center">
        <span className="sr-only">Search orders</span>
        <Search aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-text-subtle" />
        <input
          type="search"
          value={text}
          maxLength={120}
          onChange={(event) => setText(event.target.value)}
          placeholder="Order number (OR-1001), buyer or seller"
          className={cn("h-10 w-full rounded-full border border-line bg-panel pr-4 pl-10 text-sm text-text-strong placeholder:text-text-subtle", focusRing)}
        />
      </label>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left leading-[normal]">
          <thead>
            <tr className="text-xs font-medium tracking-[0.06em] text-text-subtle uppercase">
              <th className="pb-2.5 font-medium">Order</th>
              <th className="pb-2.5 font-medium">Buyer</th>
              <th className="pb-2.5 font-medium">Seller</th>
              <th className="pb-2.5 text-right font-medium">Total</th>
              <th className="pb-2.5 pl-6 font-medium">Status</th>
              <th className="pb-2.5 font-medium">Placed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((order) => (
              <tr
                key={order.id}
                onClick={() => router.push(`/admin/orders/${order.id}`)}
                className="h-14 cursor-pointer border-t border-line text-sm text-text-body hover:bg-surface/60"
              >
                <td className="py-2 pr-4">
                  <Link href={`/admin/orders/${order.id}`} className={cn("flex items-center gap-2 rounded-sm font-medium text-text-strong", focusRing)}>
                    {order.reference}
                    {order.problemOpen ? (
                      <span className="flex items-center gap-1 rounded-full bg-admin-orange/12 px-2 py-0.5 text-[11px] font-medium text-admin-orange">
                        <CircleAlert aria-hidden className="size-3" />
                        Problem
                      </span>
                    ) : null}
                  </Link>
                </td>
                <td className="max-w-[180px] truncate pr-4">{order.buyerName}</td>
                <td className="max-w-[200px] truncate pr-4">{order.sellerCompanyName}</td>
                <td className="pr-4 text-right whitespace-nowrap text-text-strong tabular-nums">{formatMoney(order.total)}</td>
                <td className="pr-4 pl-6">
                  <StatusChip tone={ADMIN_ORDER_STATUS[order.status].tone}>{ADMIN_ORDER_STATUS[order.status].label}</StatusChip>
                </td>
                <td className="whitespace-nowrap text-text-subtle">{formatDate(order.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isPending ? <Spinner className="py-10" /> : null}
        {list.isError ? (
          <p role="alert" className="py-6 text-sm text-destructive">
            Could not load orders. Reload the page.
          </p>
        ) : null}
        {!list.isPending && !list.isError && rows.length === 0 ? (
          <p className="py-6 text-sm text-text-muted">
            {q ? "No orders match this search." : view === "attention" ? "No problem reports waiting. All clear." : "No orders here yet."}
          </p>
        ) : null}
      </div>
      {list.hasNextPage ? (
        <button
          type="button"
          onClick={() => list.fetchNextPage()}
          disabled={list.isFetchingNextPage}
          className={cn("mt-1 h-9 self-center rounded-full border border-black/30 px-4 text-[13px] font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
        >
          {list.isFetchingNextPage ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </Panel>
  );
}
