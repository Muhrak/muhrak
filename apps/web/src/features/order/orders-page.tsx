"use client";

import { ArrowLeft, CheckCircle2, CircleAlert, Clock, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { formatMoney, ORDER_LIMITS, orderDeclineSchema, orderProblemSchema, orderRefuseSchema, type Order } from "@/schemas";
import type { PortalSide } from "@/features/auth/paths";
import { RfqChip, statusIcon } from "@/features/rfq/parts";
import { focusRing } from "@/features/seller/parts";
import { WorkspacePanel, WorkspaceSplit } from "@/components/layout/workspace";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { startPayment, useBuyerStep, useCancelOrder, useConfirmOrder, useDeclineOrder, useOrder, useOrders, useSellerStep } from "./api";
import { OrderAmounts, orderDate, orderDateTime, orderStatus } from "./parts";
import { StatusIcon } from "@/components/ui/status-icon";

/**
 * Orders for the buyer and the seller: one full-height panel like the
 * Messenger, list on the left and the order on the right.
 *
 * Cash on delivery (Day 13, the launch method): the seller confirms or
 * declines a new order within 48 hours; the buyer can cancel until it ships
 * and pays the seller in cash when the parts arrive.
 *
 * Online payment (Day 12, phase 2, off at launch): the buyer pays here; after
 * the gateway the buyer comes back with `checking=1` and the page waits for
 * the gateway's confirmation (only the signed webhook marks an order paid).
 */
export function OrdersPage({ side }: { side: PortalSide }) {
  const params = useSearchParams();
  const router = useRouter();
  const idParam = params.get("id");
  const checking = params.get("checking") === "1";
  const list = useOrders(side);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const activeId = idParam ?? items[0]?.id ?? null;

  const go = (id: string | null) => router.replace(id ? `/${side}/orders?id=${encodeURIComponent(id)}` : `/${side}/orders`, { scroll: false });

  return (
    <WorkspacePanel
      side={side}
      title="Orders"
      description={side === "buyer" ? "Your orders. You pay the seller in cash on delivery." : `Orders from buyers. Confirm new ones within ${ORDER_LIMITS.sellerConfirmHours} hours.`}
    >
      <WorkspaceSplit
        showDetail={Boolean(idParam)}
        list={
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {list.isPending ? (
              <Spinner label="Loading orders" className="py-10" />
            ) : list.isError ? (
              <p role="alert" className="px-4 py-10 text-center text-sm text-destructive">
                Could not load orders. Reload the page to try again.
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-text-muted">
                {side === "buyer" ? "No orders yet. Confirm a quotation from Inquiries & RFQs to order it." : "No orders yet. They appear here when a buyer confirms your quotation."}
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {items.map((order) => (
                  <li key={order.id}>
                    <OrderRow side={side} order={order} active={order.id === activeId} onOpen={() => go(order.id)} />
                  </li>
                ))}
              </ul>
            )}
            {list.hasNextPage ? (
              <button
                type="button"
                onClick={() => void list.fetchNextPage()}
                disabled={list.isFetchingNextPage}
                className={cn("mx-auto my-2 flex h-9 items-center rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
              >
                {list.isFetchingNextPage ? "Loading…" : "Show more"}
              </button>
            ) : null}
          </div>
        }
        detail={
          activeId ? (
            <OrderDetail key={activeId} side={side} id={activeId} checking={checking && activeId === idParam} onBack={() => go(null)} />
          ) : (
            <div className="flex h-full min-h-[240px] items-center justify-center p-8 text-center text-sm text-text-muted">Your orders appear here.</div>
          )
        }
      />
    </WorkspacePanel>
  );
}

function OrderRow({ side, order, active, onOpen }: { side: PortalSide; order: Order; active: boolean; onOpen: () => void }) {
  const status = orderStatus(order.status, side);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={cn("flex w-full items-center gap-3 rounded-[14px] px-3 py-3 text-left hover:bg-surface", active && "bg-surface", focusRing)}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1 leading-[normal]">
        <span className="truncate text-[15px] font-medium text-text-strong">
          {order.reference} · {side === "buyer" ? order.seller.companyName : order.buyer.name}
        </span>
        <span className="truncate text-xs text-text-subtle">
          {formatMoney(order.total)} · {orderDate(order.createdAt)}
        </span>
      </span>
      {side === "buyer" ? <StatusIcon status={statusIcon(status)} /> : <RfqChip tone={status.tone}>{status.label}</RfqChip>}
    </button>
  );
}

function OrderDetail({ side, id, checking, onBack }: { side: PortalSide; id: string; checking: boolean; onBack: () => void }) {
  const query = useOrder(side, id, { checking });
  const order = query.data;
  if (query.isPending) return <Spinner className="h-full min-h-[240px]" />;
  if (!order) {
    return (
      <div className="flex flex-col items-center gap-3 p-8 text-center">
        <p className="text-[15px] text-text-muted">This order could not be found.</p>
        <button type="button" onClick={onBack} className={cn("text-sm font-medium text-text-strong underline", focusRing)}>
          Back to your orders
        </button>
      </div>
    );
  }
  const status = orderStatus(order.status, side);
  const requestHref = side === "buyer" ? `/buyer/requests?id=${encodeURIComponent(order.rfqId)}` : `/seller/rfq-inbox?id=${encodeURIComponent(order.rfqId)}`;

  return (
    <article className="flex flex-col gap-5 p-5 sm:p-6">
      <button type="button" onClick={onBack} className={cn("flex w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-text-muted hover:text-text-strong lg:hidden", focusRing)}>
        <ArrowLeft aria-hidden className="size-4" />
        All orders
      </button>

      <header className="flex flex-col gap-2.5 leading-[normal]">
        <span className="flex">
          {side === "buyer" ? <StatusIcon status={statusIcon(status)} withLabel /> : <RfqChip tone={status.tone}>{status.label}</RfqChip>}
        </span>
        <h2 className="text-xl font-medium tracking-[-0.01em] text-text-strong sm:text-[22px]">Order {order.reference}</h2>
        <p className="text-[13px] text-text-subtle">
          {side === "buyer" ? `From ${order.seller.companyName}` : `For ${order.buyer.name}`} · Ordered {orderDate(order.createdAt)} · Quotation {order.quotationReference}
          {order.paymentMethod === "cash_on_delivery" ? " · Cash on delivery" : ""}
        </p>
      </header>

      {side === "buyer" ? <BuyerState order={order} checking={checking} /> : <SellerState order={order} />}

      {order.paymentMethod === "cash_on_delivery" ? <Timeline order={order} /> : null}

      <section aria-label="Amounts" className="flex flex-col gap-3 rounded-[20px] border border-line p-4 sm:p-5">
        <OrderAmounts order={order} />
        <p className="text-[13px] text-text-muted">
          Delivery within {order.deliveryDays} day{order.deliveryDays === 1 ? "" : "s"} after {order.paymentMethod === "cash_on_delivery" ? "the seller confirms" : "payment"}.
        </p>
      </section>

      <section aria-label="Delivery" className="flex flex-col gap-2">
        <p className="text-sm font-medium text-text-strong">Deliver to</p>
        {order.delivery ? (
          <div className="flex flex-col gap-0.5 text-[15px] leading-[1.5] break-words text-text-body">
            <span className="text-text-strong">{order.delivery.recipientName}</span>
            <span>{order.delivery.phone}</span>
            <span>{order.delivery.addressLine}</span>
            <span>
              {order.delivery.city}, {order.delivery.countryName}
            </span>
            {order.delivery.notes ? <span className="text-text-muted">{order.delivery.notes}</span> : null}
          </div>
        ) : (
          <p className="text-sm text-text-muted">
            {order.paymentMethod === "cash_on_delivery" ? "The buyer\u2019s address and phone appear here once you confirm the order." : "The buyer\u2019s address and phone appear here once the order is paid."}
          </p>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        <Link href={requestHref} className={cn("rounded-full border border-line px-4 py-2 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
          View quotation {order.quotationReference}
        </Link>
        <Link
          href={`/${side}/messages?rfq=${encodeURIComponent(order.rfqId)}`}
          className={cn("rounded-full border border-line px-4 py-2 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}
        >
          Open chat
        </Link>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- buyer

function Notice({ tone, title, children }: { tone: "info" | "wait" | "success" | "error"; title: string; children?: ReactNode }) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "error" ? CircleAlert : tone === "wait" ? Clock : Loader2;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex gap-3 rounded-[16px] p-4",
        tone === "success" ? "bg-success/12" : tone === "error" ? "bg-destructive/8" : "bg-surface",
      )}
    >
      <Icon
        aria-hidden
        className={cn("mt-0.5 size-5 shrink-0", tone === "info" && "animate-spin text-text-muted", tone === "wait" && "text-text-muted", tone === "success" && "text-success", tone === "error" && "text-destructive")}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-[15px] font-medium text-text-strong">{title}</p>
        {children}
      </div>
    </div>
  );
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** The buyer's problem report, and Muhrak's decision once an admin resolved it. */
function ProblemNotice({ order, side }: { order: Order; side: PortalSide }) {
  if (!order.problemReportedAt) return null;
  if (order.problemResolvedAt) {
    return (
      <Notice tone="success" title="Muhrak resolved the problem.">
        <p className="text-sm break-words text-text-body">{order.problemResolution}</p>
        <p className="text-[13px] break-words text-text-muted">Reported: {order.problemNote}</p>
      </Notice>
    );
  }
  return (
    <Notice tone="error" title={side === "buyer" ? "You reported a problem. Muhrak will follow up." : "The buyer reported a problem. Muhrak will follow up."}>
      <p className="text-sm break-words text-text-body">{order.problemNote}</p>
    </Notice>
  );
}

/** Why a cash order was cancelled, worded for the side reading it. */
function cancelledText(order: Order, side: PortalSide): { title: string; detail: string } {
  switch (order.cancelledBy) {
    case "admin":
      return { title: "Muhrak cancelled this order.", detail: `Reason: ${order.cancelReason ?? "not given"}.${side === "buyer" ? " Do not pay for it." : " Do not send the parts."}` };
    case "seller":
      return side === "buyer"
        ? { title: `${order.seller.companyName} declined this order.`, detail: `Reason: ${order.cancelReason ?? "not given"}. Ask the seller in chat for a new quotation.` }
        : { title: "You declined this order.", detail: `Reason: ${order.cancelReason ?? "not given"}.` };
    case "system":
      return side === "buyer"
        ? { title: "The seller did not confirm in time, so the order was cancelled.", detail: "You can confirm the quotation again while it is valid." }
        : { title: `Cancelled: not confirmed within ${ORDER_LIMITS.sellerConfirmHours} hours.`, detail: "The buyer can order this quotation again while it is valid." };
    default:
      return side === "buyer"
        ? { title: "You cancelled this order.", detail: "You can confirm the quotation again while it is valid." }
        : { title: "The buyer cancelled this order.", detail: "Nothing to send." };
  }
}

function BuyerState({ order, checking }: { order: Order; checking: boolean }) {
  if (order.paymentMethod === "cash_on_delivery") return <BuyerCashState order={order} />;
  if (order.status === "awaiting_payment") {
    const failed = order.payment?.status === "failed";
    if (checking && !failed) return <CheckingPayment />;
    return (
      <>
        {failed ? <Notice tone="error" title="The payment did not go through. No money was taken; you can try again." /> : null}
        <PayBox order={order} />
      </>
    );
  }
  if (order.status === "cancelled") {
    return (
      <Notice tone="error" title="This order was cancelled.">
        <p className="text-sm text-text-body">{order.cancelReason ?? ""}. The quotation can be confirmed again while it is valid.</p>
      </Notice>
    );
  }
  if (order.status === "refunded") return <Notice tone="info" title="This order was refunded." />;
  return (
    <Notice tone="success" title={`Paid${order.paidAt ? ` on ${orderDate(order.paidAt)}` : ""}. Thank you.`}>
      <p className="text-sm text-text-body">
        {order.seller.companyName} will prepare your order and deliver within {order.deliveryDays} day{order.deliveryDays === 1 ? "" : "s"}. Muhrak holds the payment and pays the seller
        only after you receive it.
      </p>
    </Notice>
  );
}

/** Back from the gateway: wait for its signed confirmation (polled every 2 s by useOrder). */
function CheckingPayment() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 30_000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <Notice tone="info" title="Checking your payment…">
      <p className="text-sm text-text-body">
        {slow ? "This is taking longer than usual. You can leave this page; the order updates as soon as the payment is confirmed." : "This usually takes a few seconds. Please keep this page open."}
      </p>
    </Notice>
  );
}

function PayBox({ order }: { order: Order }) {
  const toast = useToast();
  const [paying, setPaying] = useState(false);

  async function pay() {
    setPaying(true);
    try {
      const { checkoutUrl } = await startPayment(order.id);
      window.location.assign(checkoutUrl);
    } catch (error) {
      setPaying(false);
      toast.error(error instanceof ApiError ? error.message : "The payment page could not be opened. Please try again.");
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1 leading-[normal]">
          <p className="text-[15px] font-medium text-text-strong">Pay {formatMoney(order.total)} to start your order</p>
          <p className="text-[13px] text-text-muted">
            {order.paymentDueAt ? `Pay by ${orderDateTime(order.paymentDueAt)}, or the order is cancelled. ` : ""}You pay Muhrak; the seller is paid after delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void pay()}
          disabled={paying}
          className={cn("flex h-11 items-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
        >
          {paying ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {paying ? "Opening payment…" : `Pay ${formatMoney(order.total)}`}
        </button>
      </div>
      <CancelControl order={order} embedded />
    </div>
  );
}

function BuyerCashState({ order }: { order: Order }) {
  const cash = formatMoney(order.total);
  const problem = order.problemReportedAt ? <ProblemNotice order={order} side="buyer" /> : null;
  // A problem waiting for Muhrak: the order's other boxes wait too.
  const open = Boolean(order.problemReportedAt && !order.problemResolvedAt);
  switch (order.status) {
    case "placed":
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="wait" title={`Waiting for ${order.seller.companyName} to confirm.`}>
            <p className="text-sm text-text-body">
              {order.sellerRespondBy ? `They have until ${orderDateTime(order.sellerRespondBy)}. ` : ""}You pay {cash} in cash when the parts arrive. Nothing to pay now.
            </p>
          </Notice>
          <CancelControl order={order} />
        </div>
      );
    case "confirmed":
    case "packed":
      return (
        <div className="flex flex-col gap-3">
          <Notice tone="success" title={order.status === "packed" ? `${order.seller.companyName} packed your order.` : `${order.seller.companyName} confirmed your order.`}>
            <p className="text-sm text-text-body">
              Delivery within {days(order.deliveryDays)}. Have {cash} ready in cash for the delivery.
            </p>
          </Notice>
          <CancelControl order={order} />
        </div>
      );
    case "shipped":
      return (
        <div className="flex flex-col gap-3">
          {problem}
          {open ? null : (
            <Notice tone="success" title={`On its way. Pay ${cash} in cash when it arrives.`}>
              {order.courier || order.trackingNumber ? <p className="text-sm text-text-body">{shippingLine(order)}</p> : null}
            </Notice>
          )}
          {order.problemReportedAt ? null : <ProblemControl order={order} />}
        </div>
      );
    case "delivered":
      return open ? (
        problem
      ) : (
        <div className="flex flex-col gap-3">
          {problem}
          <ReceiveBox order={order} />
        </div>
      );
    case "completed":
      return (
        <div className="flex flex-col gap-3">
          {problem}
          <Notice tone="success" title="Order complete. Thank you for ordering on Muhrak." />
        </div>
      );
    case "cancelled": {
      const text = cancelledText(order, "buyer");
      return (
        <div className="flex flex-col gap-3">
          {problem}
          <Notice tone="error" title={text.title}>
            <p className="text-sm text-text-body">{text.detail}</p>
          </Notice>
        </div>
      );
    }
    case "refused":
      return (
        <Notice tone="error" title="The seller marked this order as refused at delivery.">
          <p className="text-sm break-words text-text-body">
            {order.refuseReason ? `Their note: ${order.refuseReason}. ` : ""}If that is not right, contact Muhrak.
          </p>
        </Notice>
      );
    default:
      return null;
  }
}

const shippingLine = (order: Order) => [order.courier, order.trackingNumber ? `tracking ${order.trackingNumber}` : null].filter(Boolean).join(" · ");

/** Buyer, delivered: confirm receipt (completes the order) or report a problem. */
function ReceiveBox({ order }: { order: Order }) {
  const toast = useToast();
  const step = useBuyerStep();
  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-1 leading-[normal]">
        <p className="text-[15px] font-medium text-text-strong">Did you receive the parts?</p>
        <p className="text-[13px] text-text-muted">
          {order.seller.companyName} marked the order delivered and the cash received.{" "}
          {order.completeAfter ? `It completes by itself on ${orderDateTime(order.completeAfter)} unless you report a problem.` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={step.isPending}
          onClick={() =>
            step.mutate(
              { id: order.id, step: "receive" },
              {
                onSuccess: () => toast.success("Thank you. The order is complete."),
                onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not confirm. Please try again."),
              },
            )
          }
          className={cn("flex h-11 items-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
        >
          {step.isPending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          Confirm receipt
        </button>
      </div>
      <ProblemControl order={order} embedded />
    </div>
  );
}

/** Buyer: report a problem (once), with a note the seller and Muhrak read. */
function ProblemControl({ order, embedded = false }: { order: Order; embedded?: boolean }) {
  const toast = useToast();
  const step = useBuyerStep();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={cn("w-fit rounded-sm text-sm font-medium text-text-muted hover:text-text-strong", focusRing)}>
        Report a problem
      </button>
    );
  }
  function send() {
    const parsed = orderProblemSchema.safeParse({ note });
    if (!parsed.success) {
      setError("Tell us what is wrong in a few words (10 to 1000 characters).");
      return;
    }
    setError(null);
    step.mutate(
      { id: order.id, step: "problem", note: parsed.data.note },
      {
        onSuccess: () => toast.success("Problem reported. Muhrak and the seller have been told."),
        onError: (failure) => toast.error(failure instanceof ApiError ? failure.message : "Could not send. Please try again."),
      },
    );
  }
  return (
    <div className={cn("flex flex-col gap-2", embedded ? "border-t border-line pt-3" : "rounded-[16px] border border-line p-3")}>
      <label htmlFor="problem-note" className="text-sm font-medium text-text-strong">
        What is wrong?
      </label>
      <textarea
        id="problem-note"
        rows={3}
        maxLength={1000}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="E.g. not arrived, wrong part, damaged"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "problem-note-error" : undefined}
        className={cn("w-full resize-none rounded-[12px] border border-line bg-panel px-3 py-2 text-[15px] text-text-strong outline-none placeholder:text-text-subtle aria-invalid:border-destructive", focusRing)}
      />
      {error ? (
        <p id="problem-note-error" className="text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={step.isPending}
          onClick={send}
          className={cn("h-9 rounded-full bg-[#0c0c0d] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
        >
          {step.isPending ? "Sending…" : "Send report"}
        </button>
        <button type="button" disabled={step.isPending} onClick={() => setOpen(false)} className={cn("h-9 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
          Back
        </button>
      </div>
    </div>
  );
}

/** Buyer: cancel with a second click to confirm. Cash orders until they ship; online orders before paying. */
function CancelControl({ order, embedded = false }: { order: Order; embedded?: boolean }) {
  const toast = useToast();
  const cancel = useCancelOrder();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={cn("w-fit rounded-sm text-sm font-medium text-text-muted hover:text-text-strong", focusRing)}>
        Cancel order
      </button>
    );
  }
  return (
    <div className={cn("flex flex-wrap items-center gap-2", embedded ? "border-t border-line pt-3" : "rounded-[16px] border border-line p-3")}>
      <p className="min-w-0 flex-1 text-sm text-text-body">Cancel this order? The quotation stays available while it is valid.</p>
      <button
        type="button"
        disabled={cancel.isPending}
        onClick={() =>
          cancel.mutate(order.id, {
            onSuccess: () => toast.success("Order cancelled."),
            onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not cancel. Please try again."),
            onSettled: () => setAsking(false),
          })
        }
        className={cn("h-9 rounded-full bg-[#0c0c0d] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
      >
        {cancel.isPending ? "Cancelling…" : "Yes, cancel"}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={cn("h-9 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
        Keep it
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- seller

function SellerState({ order }: { order: Order }) {
  if (order.paymentMethod === "cash_on_delivery") return <SellerCashState order={order} />;
  if (order.status === "awaiting_payment") {
    return (
      <Notice tone="info" title="Waiting for the buyer to pay.">
        <p className="text-sm text-text-body">Do not send anything yet. You will see the delivery address once Muhrak confirms the payment.</p>
      </Notice>
    );
  }
  if (order.status === "cancelled") return <Notice tone="error" title={`Cancelled: ${order.cancelReason ?? "not paid"}.`} />;
  if (order.status === "paid") {
    return (
      <Notice tone="success" title={`Paid${order.paidAt ? ` on ${orderDate(order.paidAt)}` : ""}. Please prepare the order.`}>
        <p className="text-sm text-text-body">
          Deliver within {order.deliveryDays} day{order.deliveryDays === 1 ? "" : "s"}. Muhrak pays you {order.sellerAmount ? formatMoney(order.sellerAmount) : ""} after the buyer receives it.
        </p>
      </Notice>
    );
  }
  return null;
}

function SellerCashState({ order }: { order: Order }) {
  const problem = order.problemReportedAt ? <ProblemNotice order={order} side="seller" /> : null;
  const open = Boolean(order.problemReportedAt && !order.problemResolvedAt);
  switch (order.status) {
    case "placed":
      return <SellerAnswer order={order} />;
    case "confirmed":
    case "packed":
      return <ShipBox order={order} />;
    case "shipped":
      return (
        <div className="flex flex-col gap-3">
          {problem}
          <DeliverBox order={order} />
        </div>
      );
    case "delivered":
      return open ? (
        problem
      ) : (
        <div className="flex flex-col gap-3">
          {problem}
          <Notice tone="success" title="Delivered and cash received.">
            <p className="text-sm text-text-body">
              {order.completeAfter ? `The order completes on ${orderDateTime(order.completeAfter)} unless the buyer reports a problem.` : "Waiting for the buyer to confirm."}
            </p>
          </Notice>
        </div>
      );
    case "completed":
      return (
        <div className="flex flex-col gap-3">
          {problem}
          <Notice tone="success" title="Order complete." />
        </div>
      );
    case "cancelled": {
      const text = cancelledText(order, "seller");
      return (
        <div className="flex flex-col gap-3">
          {problem}
          <Notice tone="error" title={text.title}>
            <p className="text-sm text-text-body">{text.detail}</p>
          </Notice>
        </div>
      );
    }
    case "refused":
      return (
        <Notice tone="error" title="Marked as refused at delivery.">
          {order.refuseReason ? <p className="text-sm break-words text-text-body">{order.refuseReason}</p> : null}
        </Notice>
      );
    default:
      return null;
  }
}

/** Seller, confirmed or packed: mark packed (optional), then shipped with an optional courier and tracking number. */
function ShipBox({ order }: { order: Order }) {
  const toast = useToast();
  const step = useSellerStep();
  const [shipping, setShipping] = useState(false);
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const fail = (error: unknown) => toast.error(error instanceof ApiError ? error.message : "Could not save. Please try again.");
  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-1 leading-[normal]">
        <p className="text-[15px] font-medium text-text-strong">{order.status === "packed" ? "Packed. Ship it when it leaves." : "Prepare the parts, then ship."}</p>
        <p className="text-[13px] text-text-muted">
          Deliver within {days(order.deliveryDays)} and collect {formatMoney(order.total)} in cash. The buyer can cancel until you mark it shipped.
        </p>
      </div>
      {shipping ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium text-text-strong">
              Courier <span className="text-[12px] font-normal text-text-muted">Optional</span>
              <input value={courier} maxLength={60} onChange={(event) => setCourier(event.target.value)} placeholder="E.g. Aramex, own driver" className={cn("h-10 rounded-[12px] border border-line bg-panel px-3 text-[15px] font-normal outline-none", focusRing)} />
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium text-text-strong">
              Tracking number <span className="text-[12px] font-normal text-text-muted">Optional</span>
              <input value={tracking} maxLength={60} onChange={(event) => setTracking(event.target.value)} className={cn("h-10 rounded-[12px] border border-line bg-panel px-3 text-[15px] font-normal outline-none", focusRing)} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={step.isPending}
              onClick={() =>
                step.mutate(
                  { id: order.id, step: "ship", body: { courier: courier.trim() || null, trackingNumber: tracking.trim() || null } },
                  { onSuccess: () => toast.success("Marked shipped. The buyer has been told."), onError: fail },
                )
              }
              className={cn("h-9 rounded-full bg-[#0c0c0d] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
            >
              {step.isPending ? "Saving…" : "Mark shipped"}
            </button>
            <button type="button" disabled={step.isPending} onClick={() => setShipping(false)} className={cn("h-9 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={step.isPending}
            onClick={() => setShipping(true)}
            className={cn("flex h-11 items-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
          >
            Mark shipped
          </button>
          {order.status === "confirmed" ? (
            <button
              type="button"
              disabled={step.isPending}
              onClick={() => step.mutate({ id: order.id, step: "pack" }, { onSuccess: () => toast.success("Marked packed."), onError: fail })}
              className={cn("h-11 rounded-full border border-line px-5 text-sm font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
            >
              {step.isPending ? "Saving…" : "Mark packed"}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Seller, shipped: delivered and the cash received (asked twice), or the buyer refused (with a note). */
function DeliverBox({ order }: { order: Order }) {
  const toast = useToast();
  const step = useSellerStep();
  const [mode, setMode] = useState<"idle" | "deliver" | "refuse">("idle");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fail = (failure: unknown) => toast.error(failure instanceof ApiError ? failure.message : "Could not save. Please try again.");
  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-1 leading-[normal]">
        <p className="text-[15px] font-medium text-text-strong">On its way{order.courier || order.trackingNumber ? ` · ${shippingLine(order)}` : ""}</p>
        <p className="text-[13px] text-text-muted">When it is delivered, collect {formatMoney(order.total)} in cash, then mark it here.</p>
      </div>
      {mode === "deliver" ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <p className="min-w-0 flex-1 text-sm text-text-body">Did you deliver the parts and receive {formatMoney(order.total)} in cash?</p>
          <button
            type="button"
            disabled={step.isPending}
            onClick={() => step.mutate({ id: order.id, step: "deliver" }, { onSuccess: () => toast.success("Marked delivered. The buyer has been told."), onError: fail })}
            className={cn("h-9 rounded-full bg-[#0c0c0d] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
          >
            {step.isPending ? "Saving…" : "Yes, delivered and paid"}
          </button>
          <button type="button" disabled={step.isPending} onClick={() => setMode("idle")} className={cn("h-9 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
            Back
          </button>
        </div>
      ) : mode === "refuse" ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <label htmlFor="refuse-reason" className="text-sm font-medium text-text-strong">
            What happened at the door?
          </label>
          <textarea
            id="refuse-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="E.g. buyer refused the parts, not at the address"
            aria-invalid={error ? true : undefined}
            className={cn("w-full resize-none rounded-[12px] border border-line bg-panel px-3 py-2 text-[15px] text-text-strong outline-none placeholder:text-text-subtle aria-invalid:border-destructive", focusRing)}
          />
          {error ? <p className="text-[13px] text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={step.isPending}
              onClick={() => {
                const parsed = orderRefuseSchema.safeParse({ reason });
                if (!parsed.success) {
                  setError("Write a short note the buyer will see (3 to 300 characters).");
                  return;
                }
                setError(null);
                step.mutate({ id: order.id, step: "refuse", body: { reason: parsed.data.reason } }, { onSuccess: () => toast.success("Marked as refused."), onError: fail });
              }}
              className={cn("h-9 rounded-full bg-[#0c0c0d] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
            >
              {step.isPending ? "Saving…" : "Mark refused"}
            </button>
            <button type="button" disabled={step.isPending} onClick={() => setMode("idle")} className={cn("h-9 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode("deliver")}
            className={cn("flex h-11 items-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90", focusRing)}
          >
            Delivered and cash received
          </button>
          <button type="button" onClick={() => setMode("refuse")} className={cn("h-11 rounded-full border border-line px-5 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}>
            Buyer refused
          </button>
        </div>
      )}
    </div>
  );
}

/** The order's steps so far, with their times (cash orders). */
function Timeline({ order }: { order: Order }) {
  type Step = { label: string; at: string | null; note?: string };
  const steps: Step[] = [
    { label: "Placed", at: order.createdAt },
    { label: "Confirmed by the seller", at: order.confirmedAt },
    ...(order.packedAt ? [{ label: "Packed", at: order.packedAt }] : []),
    { label: "Shipped", at: order.shippedAt, note: order.courier || order.trackingNumber ? shippingLine(order) : undefined },
    { label: "Delivered and paid in cash", at: order.deliveredAt },
    { label: "Completed", at: order.completedAt },
  ];
  const ended: Step | null =
    order.status === "cancelled" ? { label: order.cancelledBy === "admin" ? "Cancelled by Muhrak" : "Cancelled", at: order.cancelledAt } : order.status === "refused" ? { label: "Refused at delivery", at: order.refusedAt } : null;
  const shown: Step[] = ended ? [...steps.filter((item) => item.at), ended] : steps;
  return (
    <section aria-label="Order timeline" className="flex flex-col gap-2">
      <p className="text-sm font-medium text-text-strong">Timeline</p>
      <ol className="flex flex-col">
        {shown.map((item, index) => {
          const done = Boolean(item.at);
          return (
            <li key={item.label} className="relative flex gap-3 pb-3 last:pb-0">
              {index < shown.length - 1 ? <span aria-hidden className="absolute top-4 left-[5px] h-full w-px bg-line" /> : null}
              <span aria-hidden className={cn("relative mt-1 size-[11px] shrink-0 rounded-full", done ? "bg-text-strong" : "border border-line bg-panel")} />
              <span className="flex min-w-0 flex-col leading-[1.35]">
                <span className={cn("text-sm", done ? "text-text-strong" : "text-text-muted")}>{item.label}</span>
                {item.at ? <span className="text-[12px] text-text-muted">{orderDateTime(item.at)}{item.note ? ` · ${item.note}` : ""}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Seller: a new cash order. Confirm it, or decline it with a reason the buyer will read. */
function SellerAnswer({ order }: { order: Order }) {
  const toast = useToast();
  const confirm = useConfirmOrder();
  const decline = useDeclineOrder();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const busy = confirm.isPending || decline.isPending;

  function sendDecline() {
    const parsed = orderDeclineSchema.safeParse({ reason });
    if (!parsed.success) {
      setReasonError("Write a short reason the buyer will see (3 to 300 characters).");
      return;
    }
    setReasonError(null);
    decline.mutate(
      { id: order.id, reason: parsed.data.reason },
      {
        onSuccess: () => toast.success("Order declined. The buyer has been told why."),
        onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not decline. Please try again."),
      },
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-[20px] bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-1 leading-[normal]">
        <p className="text-[15px] font-medium text-text-strong">New order: confirm it if you can supply it</p>
        <p className="text-[13px] text-text-muted">
          {order.sellerRespondBy ? `Answer by ${orderDateTime(order.sellerRespondBy)}, or it is cancelled. ` : ""}The buyer pays you {formatMoney(order.total)} in cash on delivery. You see the address once you confirm.
        </p>
      </div>
      {declining ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <label htmlFor="decline-reason" className="text-sm font-medium text-text-strong">
            Why are you declining?
          </label>
          <textarea
            id="decline-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="E.g. out of stock, cannot deliver to this city"
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? "decline-reason-error" : undefined}
            className={cn("w-full resize-none rounded-[12px] border border-line bg-panel px-3 py-2 text-[15px] text-text-strong outline-none placeholder:text-text-subtle aria-invalid:border-destructive", focusRing)}
          />
          {reasonError ? (
            <p id="decline-reason-error" className="text-[13px] text-destructive">
              {reasonError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={sendDecline}
              className={cn("h-9 rounded-full bg-[#0c0c0d] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
            >
              {decline.isPending ? "Declining…" : "Decline order"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDeclining(false);
                setReasonError(null);
              }}
              className={cn("h-9 rounded-full border border-line px-4 text-sm font-medium text-text-strong hover:bg-black/4", focusRing)}
            >
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              confirm.mutate(order.id, {
                onSuccess: () => toast.success("Order confirmed. The buyer has been told."),
                onError: (error) => toast.error(error instanceof ApiError ? error.message : "Could not confirm. Please try again."),
              })
            }
            className={cn("flex h-11 items-center gap-2 rounded-full bg-side-accent px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
          >
            {confirm.isPending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {confirm.isPending ? "Confirming…" : "Confirm order"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setDeclining(true)}
            className={cn("h-11 rounded-full border border-line px-5 text-sm font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
          >
            Decline
          </button>
        </div>
      )}
    </div>
  );
}
