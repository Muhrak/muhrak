"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { formatMoney, type Money, type SellerSalesRange, type SellerSalesSummary } from "@/schemas";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useSellerSales } from "./api";

/**
 * The seller's sales and money on the Seller Centre dashboard (developer
 * request, 6 Dec 2026). Every number comes from the server
 * (GET /v1/seller/orders/summary): only this seller's orders, whole baisa,
 * Oman days. Cash on delivery: money counts once the order is delivered and
 * the cash received.
 *
 * - A range switch (30 days, 90 days, 12 months).
 * - Four number tiles: received (with the change against the period
 *   before), orders delivered, average order, delivered rate.
 * - One bar chart of money received per day, week or month (one series in
 *   the side's colour, rounded tops, a 2 px gap, the value on hover or
 *   focus, a table for screen readers).
 * - Where the money goes (VAT, Muhrak's fee, what you keep) and the money
 *   still to come from open orders.
 */

const RANGES: { id: SellerSalesRange; label: string; previous: string; unit: string }[] = [
  { id: "30d", label: "30 days", previous: "previous 30 days", unit: "day" },
  { id: "90d", label: "90 days", previous: "previous 90 days", unit: "week" },
  { id: "12m", label: "12 months", previous: "previous 12 months", unit: "month" },
];

const panel = "rounded-[24px] bg-panel shadow-raised";

export function SellerSales() {
  const [range, setRange] = useState<SellerSalesRange>("30d");
  const sales = useSellerSales(range);
  const meta = RANGES.find((item) => item.id === range)!;

  return (
    <section aria-labelledby="sales-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="sales-title" className="flex-1 text-[22px] leading-[normal] font-medium tracking-[-0.01em] text-text-strong">
          Sales
        </h2>
        <div role="group" aria-label="Period" className="flex rounded-full bg-black/[0.05] p-1">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              onClick={() => setRange(item.id)}
              className={cn(
                "h-8 rounded-full px-3.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-side-accent/30",
                range === item.id ? "bg-panel text-text-strong shadow-[0_1px_3px_rgba(10,11,18,0.12)]" : "text-text-muted hover:text-text-strong",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {sales.isPending ? (
        <div className={cn(panel, "py-16")}>
          <Spinner label="Loading sales" />
        </div>
      ) : sales.isError ? (
        <p role="alert" className={cn(panel, "px-6 py-5 text-sm text-destructive")}>
          Could not load your sales. Reload the page to try again.
        </p>
      ) : (
        <SalesView data={sales.data} meta={meta} />
      )}
    </section>
  );
}

function SalesView({ data, meta }: { data: SellerSalesSummary; meta: (typeof RANGES)[number] }) {
  const { received, open, outcomes } = data;
  const ended = outcomes.delivered + outcomes.cancelled + outcomes.refused;
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Received" value={formatMoney(received.total)} note={<Change now={received.total} before={received.previousTotal} previous={meta.previous} />} />
        <Tile label="Orders delivered" value={received.orders.toLocaleString("en-US")} note={`Cash received in the last ${meta.label}`} />
        <Tile label="Average order" value={received.averageOrder ? formatMoney(received.averageOrder) : "–"} note="Received ÷ orders delivered" />
        <Tile
          label="Delivered rate"
          value={outcomes.successRate === null ? "–" : `${outcomes.successRate}%`}
          note={
            ended > 0
              ? `${outcomes.delivered} of ${ended} finished orders delivered`
              : outcomes.placed > 0
                ? `${outcomes.placed} ${outcomes.placed === 1 ? "order" : "orders"} still open`
                : "No orders in this period"
          }
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section aria-label="Money received over time" className={cn(panel, "flex min-w-0 flex-col gap-4 px-6 py-[22px]")}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="flex-1 text-xl leading-[normal] font-medium tracking-[-0.01em] text-text-strong">Received per {meta.unit}</h3>
            <p className="text-sm text-text-muted">Delivered orders, Oman time</p>
          </div>
          <BarChart series={data.series} range={data.range} />
        </section>

        <section aria-label="Where the money goes" className={cn(panel, "flex flex-col gap-5 px-6 py-[22px]")}>
          <div className="flex flex-col gap-1">
            <h3 className="text-xl leading-[normal] font-medium tracking-[-0.01em] text-text-strong">Where the money goes</h3>
            <p className="text-sm text-text-muted">Last {meta.label}</p>
          </div>
          <dl className="flex flex-col">
            <MoneyLine label="Paid by buyers" value={received.total} strong />
            <MoneyLine label="Items and delivery" value={received.beforeVat} indent />
            <MoneyLine label="VAT collected" value={received.vat} indent />
            <MoneyLine label="Muhrak fee" value={received.muhrakFees} note={received.muhrakFees.amountMinor === 0 ? "No fee for now" : undefined} />
            <MoneyLine label="You keep" value={received.youKeep} strong />
          </dl>

          <div className="flex flex-col gap-1 border-t border-line pt-4">
            <h4 className="text-[15px] font-medium text-text-strong">Still to come</h4>
            <dl className="flex flex-col">
              <MoneyLine label={`To confirm · ${countLabel(open.toConfirm.orders)}`} value={open.toConfirm.value} />
              <MoneyLine label={`Confirmed, on the way · ${countLabel(open.inProgress.orders)}`} value={open.inProgress.value} />
            </dl>
            {open.openProblems > 0 ? (
              <Link href="/seller/orders" className="mt-1 w-fit rounded-sm text-sm font-medium text-destructive underline-offset-2 hover:underline">
                {open.openProblems === 1 ? "1 order has a problem reported" : `${open.openProblems} orders have a problem reported`}
              </Link>
            ) : null}
          </div>
        </section>
      </div>
    </>
  );
}

function countLabel(count: number) {
  return `${count} ${count === 1 ? "order" : "orders"}`;
}

function Tile({ label, value, note }: { label: string; value: string; note: ReactNode }) {
  return (
    <div className={cn(panel, "flex min-w-0 flex-col gap-1 px-6 py-[22px] leading-[normal]")}>
      <p className="text-[15px] font-medium text-text-body">{label}</p>
      <p className="truncate text-[32px] font-light tracking-[-0.02em] text-text-strong tabular-nums">{value}</p>
      <div className="min-h-5 text-sm text-text-subtle">{note}</div>
    </div>
  );
}

/** "+12% vs the previous 30 days", in words and colour (never colour alone). */
function Change({ now, before, previous }: { now: Money; before: Money; previous: string }) {
  if (before.amountMinor === 0) return <>{now.amountMinor > 0 ? `Nothing in the ${previous}` : "No sales yet"}</>;
  const change = Math.round(((now.amountMinor - before.amountMinor) * 100) / before.amountMinor);
  return (
    <span>
      <span className={cn("font-medium", change > 0 ? "text-[#15803d]" : change < 0 ? "text-destructive" : "text-text-body")}>
        {change > 0 ? "Up" : change < 0 ? "Down" : "Same as"} {change === 0 ? "" : `${Math.abs(change)}%`}
      </span>{" "}
      {change === 0 ? `the ${previous}` : `on the ${previous}`}
    </span>
  );
}

function MoneyLine({ label, value, note, strong = false, indent = false }: { label: string; value: Money; note?: string; strong?: boolean; indent?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-3 py-1.5 text-sm", indent && "pl-4")}>
      <dt className={cn("min-w-0 flex-1", strong ? "font-medium text-text-strong" : "text-text-muted")}>
        {label}
        {note ? <span className="ml-2 text-[12px] text-text-subtle">{note}</span> : null}
      </dt>
      <dd className={cn("shrink-0 tabular-nums", strong ? "font-medium text-text-strong" : "text-text-body")}>{formatMoney(value)}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- chart

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function periodLabel(start: string, range: SellerSalesRange, long = false): string {
  const [year, month, day] = start.split("-").map(Number) as [number, number, number];
  if (range === "12m") return long ? `${MONTHS[month - 1]} ${year}` : MONTHS[month - 1]!;
  if (range === "90d") return long ? `Week of ${day} ${MONTHS[month - 1]}` : `${day} ${MONTHS[month - 1]}`;
  return `${day} ${MONTHS[month - 1]}`;
}

/** A round top for the axis: 1, 2 or 5 times a power of ten, so the gridlines read easily. */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 5, 10]) if (step * power >= value) return step * power;
  return 10 * power;
}

function BarChart({ series, range }: { series: SellerSalesSummary["series"]; range: SellerSalesRange }) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const currency = series[0]?.received.currency ?? "OMR";
  const max = niceMax(Math.max(...series.map((period) => period.received.amountMinor)));
  const empty = series.every((period) => period.received.amountMinor === 0);
  // Label every bar when there are few (12 months, 13 weeks); every 5th day for 30 days.
  const labelEvery = series.length > 15 ? 5 : 1;
  const gridlines = [1, 0.5, 0];

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex h-[220px] gap-3">
        {/* The axis: three recessive values on the left. */}
        <div aria-hidden className="flex w-[84px] shrink-0 flex-col justify-between pb-6 text-right text-[11px] text-text-subtle tabular-nums">
          {gridlines.map((part) => (
            <span key={part} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
              {formatMoney({ amountMinor: Math.round(max * part), currency })}
            </span>
          ))}
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="relative flex-1">
            {gridlines.map((part) => (
              <span key={part} aria-hidden className="absolute inset-x-0 border-t border-line/70" style={{ top: `${(1 - part) * 100}%` }} />
            ))}
            {empty ? <p className="absolute inset-0 flex items-center justify-center text-sm text-text-muted">No delivered orders in this period yet.</p> : null}
            {/* One series: bars in the side's colour, a 2 px gap between them, rounded tops anchored to the baseline. */}
            <div className="absolute inset-0 flex items-end gap-[2px]" onMouseLeave={() => setActive(null)} aria-describedby={tableId}>
              {series.map((period, index) => {
                const amount = period.received.amountMinor;
                const height = amount > 0 ? Math.max((amount / max) * 100, 1.5) : 0;
                return (
                  <button
                    key={period.start}
                    type="button"
                    aria-label={`${periodLabel(period.start, range, true)}: ${formatMoney(period.received)}, ${countLabel(period.orders)}`}
                    onMouseEnter={() => setActive(index)}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive(null)}
                    className="group relative flex h-full min-w-0 flex-1 items-end rounded-t-[4px] outline-none focus-visible:bg-side-accent/8"
                  >
                    <span
                      className={cn("block w-full rounded-t-[4px] bg-side-accent transition-opacity", active !== null && active !== index && "opacity-45")}
                      style={{ height: `${height}%` }}
                    />
                  </button>
                );
              })}
            </div>
            {active !== null ? <Tooltip period={series[active]!} range={range} index={active} count={series.length} /> : null}
          </div>
          <div aria-hidden className="flex h-6 items-end gap-[2px] text-[11px] text-text-subtle">
            {series.map((period, index) => (
              <span key={period.start} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
                {index % labelEvery === 0 || index === series.length - 1 ? periodLabel(period.start, range) : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <table id={tableId} className="sr-only">
        <caption>Money received per period</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">Received</th>
            <th scope="col">Orders</th>
          </tr>
        </thead>
        <tbody>
          {series.map((period) => (
            <tr key={period.start}>
              <th scope="row">{periodLabel(period.start, range, true)}</th>
              <td>{formatMoney(period.received)}</td>
              <td>{period.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Tooltip({ period, range, index, count }: { period: SellerSalesSummary["series"][number]; range: SellerSalesRange; index: number; count: number }) {
  const left = ((index + 0.5) / count) * 100;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-2 z-10 flex -translate-x-1/2 flex-col gap-0.5 rounded-[12px] bg-ink px-3 py-2 text-[12px] leading-snug whitespace-nowrap text-white shadow-[0_10px_24px_-10px_rgba(10,11,18,0.5)]"
      style={{ left: `clamp(70px, ${left}%, calc(100% - 70px))` }}
    >
      <span className="text-white/70">{periodLabel(period.start, range, true)}</span>
      <span className="font-medium tabular-nums">{formatMoney(period.received)}</span>
      <span className="text-white/70">{countLabel(period.orders)}</span>
    </div>
  );
}
